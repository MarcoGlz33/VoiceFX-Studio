(function (root) {
  'use strict';

  const VFX = (root.VFX = root.VFX || {});

  // The AI worker (AI edition): ONNX Runtime Web runs the models here, on the graphics card (WebGPU) or on the
  // processor (WebAssembly), away from the page. It is made from aiWorkerMain.toString() and defineAI.toString()
  // (src/js/ai.js), so nothing in it may refer to anything outside its own body.
  //
  // Messages in: { type: 'runtime', esm, wasm } (ONNX Runtime's module text and its deflated WebAssembly), { type:
  // 'files', files: { path: File } } (from the AI models folder), and jobs { id, type: 'clean' | 'transcribe' | 'speak'
  // | 'gpu' | 'release', ... }. Out: { id, progress, note } while a job runs, then { id, ok, result } or { id, ok:
  // false, error }. Jobs run one at a time.
  function aiWorkerMain(self, AI) {
    let ort = null;
    let runtime = null;
    const files = {};
    const sessions = {};
    const cache = {};
    let gpu = null;          // null: not checked yet; false: none; { description, ... }

    function send(msg, transfer) { self.postMessage(msg, transfer || []); }

    async function loadOrt() {
      if (ort) return ort;
      if (!runtime) throw new Error('The AI runtime is missing from this file.');
      const packed = runtime.wasm;
      const wasm = await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
      const url = URL.createObjectURL(new Blob([runtime.esm], { type: 'text/javascript' }));
      const mod = await import(url);
      mod.env.wasm.wasmBinary = wasm;
      mod.env.wasm.numThreads = 1;
      mod.env.wasm.proxy = false;
      mod.env.logLevel = 'error';
      runtime = null;
      ort = mod;
      return ort;
    }

    async function checkGpu() {
      if (gpu !== null) return gpu;
      gpu = false;
      try {
        const nav = self.navigator;
        if (nav && nav.gpu) {
          const ad = await nav.gpu.requestAdapter({ powerPreference: 'high-performance' });
          if (ad) {
            const info = ad.info || {};
            gpu = {
              vendor: info.vendor || '',
              architecture: info.architecture || '',
              description: info.description || '',
              f16: ad.features.has('shader-f16'),
              fallback: Boolean(info.isFallbackAdapter || ad.isFallbackAdapter),
            };
            if (gpu.fallback) gpu = false;
          }
        }
      } catch (_) {
        gpu = false;
      }
      return gpu;
    }

    function file(path) {
      const f = files[path];
      if (!f) throw new Error('This file is missing from the AI models folder: ' + path);
      return f;
    }
    async function bytes(path) { return new Uint8Array(await file(path).arrayBuffer()); }
    async function text(path) { return file(path).text(); }
    async function json(path) {
      const key = 'json:' + path;
      if (!cache[key]) cache[key] = JSON.parse(await text(path));
      return cache[key];
    }
    function session(name, path, ep, opts) {
      if (!sessions[name]) {
        sessions[name] = (async function () {
          const o = await loadOrt();
          const model = await bytes(path);
          return o.InferenceSession.create(model, Object.assign({ executionProviders: [ep], graphOptimizationLevel: 'all' }, opts || {}));
        })();
        sessions[name].catch(function () { delete sessions[name]; });
      }
      return sessions[name];
    }
    async function release(prefix) {
      const names = Object.keys(sessions).filter(function (n) { return !prefix || n.indexOf(prefix) === 0; });
      for (let i = 0; i < names.length; i++) {
        try { const s = await sessions[names[i]]; await s.release(); } catch (_) {}
        delete sessions[names[i]];
      }
    }
    function dispose(t) {
      if (t && t.location === 'gpu-buffer' && typeof t.dispose === 'function') {
        try { t.dispose(); } catch (_) {}
      }
    }

    // ---------------------------------------------------------------------------------------------------------
    // Cleanup: DeepFilterNet3 on the processor (small and fast; no GPU needed). strength: how many dB it may take
    // out at most (100: all it can).
    // ---------------------------------------------------------------------------------------------------------
    async function clean(msg, progress) {
      // DeepFilterNet3's settings: config.ini when it came (files chosen with the file input), else the same values
      // built in (a picked folder cannot read .ini files)
      const cfg = AI.dfn.config(files['cleanup/config.ini'] ? await text('cleanup/config.ini') : '');
      const enc = await session('dfn-enc', 'cleanup/enc.onnx', 'wasm');
      const erbDec = await session('dfn-erb', 'cleanup/erb_dec.onnx', 'wasm');
      const dfDec = await session('dfn-df', 'cleanup/df_dec.onnx', 'wasm');
      progress(0.02, 'Preparing');
      const x = AI.resample(msg.audio, msg.sr, cfg.sr);
      const spec = AI.dfn.analyze(x, cfg);
      const feat = AI.dfn.features(spec, cfg);
      const T = spec.T;
      const nE = cfg.nbErb;
      const nD = cfg.nbDf;
      const per = nD * cfg.dfOrder * 2;
      const mask = new Float32Array(T * nE);
      const coefs = new Float32Array(T * per);
      const chunks = AI.dfn.chunks(T, 1000, 300);
      for (let k = 0; k < chunks.length; k++) {
        const c = chunks[k];
        const S = c.to - c.start;
        const fe = feat.erb.slice(c.start * nE, c.to * nE);
        const fs = new Float32Array(2 * S * nD);
        fs.set(feat.cplx.subarray(c.start * nD, c.to * nD), 0);
        fs.set(feat.cplx.subarray((T + c.start) * nD, (T + c.to) * nD), S * nD);
        const eo = await enc.run({
          feat_erb: new ort.Tensor('float32', fe, [1, 1, S, nE]),
          feat_spec: new ort.Tensor('float32', fs, [1, 2, S, nD]),
        });
        const m = (await erbDec.run({ emb: eo.emb, e3: eo.e3, e2: eo.e2, e1: eo.e1, e0: eo.e0 })).m;
        const co = (await dfDec.run({ emb: eo.emb, c0: eo.c0 })).coefs;
        const skip = c.from - c.start;
        mask.set(m.data.subarray(skip * nE, S * nE), c.from * nE);
        coefs.set(co.data.subarray(skip * per, S * per), c.from * per);
        progress(0.05 + (0.85 * (k + 1)) / chunks.length, 'Cleaning up');
      }
      const strength = Number(msg.strength) || 100;
      const lim = strength >= 100 ? 0 : Math.pow(10, -strength / 20);
      const y = AI.dfn.synthesize(AI.dfn.apply(spec, mask, coefs, cfg, feat.widths, lim), cfg);
      progress(0.95, 'Finishing');
      const back = AI.resample(y, cfg.sr, msg.sr);
      const audio = new Float32Array(msg.audio.length);
      audio.set(back.subarray(0, Math.min(back.length, audio.length)));
      return { audio: audio };
    }

    // ---------------------------------------------------------------------------------------------------------
    // Transcripts: Whisper large-v3-turbo. 30 s windows as OpenAI's transcribe() (timestamp tokens, seeking to the
    // last full segment), a higher temperature when a window loops or is unsure, words timed from the alignment
    // heads' cross-attention.
    // ---------------------------------------------------------------------------------------------------------
    const WDIR = 'whisper-large-v3-turbo/';
    const FILLER_PROMPT = " Umm, let me think like, hmm... Okay, here's what I'm, like, thinking.";
    async function whisperParts() {
      if (cache.whisper) return cache.whisper;
      const gen = await json(WDIR + 'generation_config.json');
      const added = await json(WDIR + 'added_tokens.json');
      const cfg = await json(WDIR + 'config.json');
      const tok = AI.whisper.tokenizer(await json(WDIR + 'vocab.json'), added, (await json(WDIR + 'tokenizer.json')).model.merges);
      const tk = AI.whisper.specialTokens(gen, added);
      const g = await checkGpu();
      const ep = g ? 'webgpu' : 'wasm';
      const layers = cfg.decoder_layers;
      const presents = [];
      const decPresents = [];
      for (let l = 0; l < layers; l++) {
        ['decoder', 'encoder'].forEach(function (kind) {
          ['key', 'value'].forEach(function (kv) {
            const n = 'present.' + l + '.' + kind + '.' + kv;
            presents.push(n);
            if (kind === 'decoder') decPresents.push(n);
          });
        });
      }
      const where = {};
      presents.forEach(function (n) { where[n] = ep === 'webgpu' ? 'gpu-buffer' : 'cpu'; });
      const encoder = await session('w-enc', WDIR + 'onnx/encoder_model_fp16.onnx', ep, { preferredOutputLocation: ep === 'webgpu' ? 'gpu-buffer' : 'cpu' });
      const decoder = await session('w-dec', WDIR + 'onnx/decoder_model_merged_fp16.onnx', ep, { preferredOutputLocation: where });
      const headLayers = [];
      tk.alignmentHeads.forEach(function (h) { if (headLayers.indexOf(h[0]) === -1) headLayers.push(h[0]); });
      cache.whisper = {
        gen: gen, cfg: cfg, tok: tok, tk: tk, ep: ep, encoder: encoder, decoder: decoder, presents: presents, decPresents: decPresents,
        heads: cfg.decoder_attention_heads, headDim: cfg.d_model / cfg.decoder_attention_heads, layers: layers,
        nMels: cfg.num_mel_bins, vocab: cfg.vocab_size, headLayers: headLayers,
        filters: AI.whisper.melFilters(cfg.num_mel_bins, AI.whisper.N_FFT, AI.whisper.SR),
        prompt: tok.encode(FILLER_PROMPT),
      };
      return cache.whisper;
    }

    function idsTensor(ids) {
      const a = new BigInt64Array(ids.length);
      for (let i = 0; i < ids.length; i++) a[i] = BigInt(ids[i]);
      return new ort.Tensor('int64', a, [1, ids.length]);
    }
    // One decoder run. past: the previous run's presents (null: the first run, which also fills the encoder's
    // keys and values). fetch: the outputs wanted.
    async function decoderRun(P, ids, past, enc, fetch) {
      const feeds = {
        input_ids: idsTensor(ids),
        encoder_hidden_states: enc,
        use_cache_branch: new ort.Tensor('bool', new Uint8Array([past ? 1 : 0]), [1]),
      };
      for (let l = 0; l < P.layers; l++) {
        ['decoder', 'encoder'].forEach(function (kind) {
          ['key', 'value'].forEach(function (kv) {
            const name = 'past_key_values.' + l + '.' + kind + '.' + kv;
            feeds[name] = past ? past['present.' + l + '.' + kind + '.' + kv] : new ort.Tensor('float32', new Float32Array(0), [1, P.heads, 0, P.headDim]);
          });
        });
      }
      return P.decoder.run(feeds, fetch);
    }

    function lastRow(t) {
      const V = t.dims[t.dims.length - 1];
      const L = t.dims[t.dims.length - 2];
      return Float32Array.from(t.data.subarray((L - 1) * V, L * V));
    }

    async function detectLanguage(P, enc) {
      const out = await decoderRun(P, [P.tk.sot], null, enc, ['logits']);
      const row = lastRow(out.logits);
      let best = null;
      let bestV = -Infinity;
      Object.keys(P.tk.langToId).forEach(function (k) {
        const v = row[P.tk.langToId[k]];
        if (v > bestV) { bestV = v; best = k; }
      });
      return best ? best.replace(/^<\|/, '').replace(/\|>$/, '') : 'en';
    }

    // Seeded random numbers for sampling at a temperature (the same audio gives the same transcript)
    function rng(seed) {
      let a = seed >>> 0;
      return function () {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }

    async function decodeWindow(P, enc, lang, prompt, temperature, seed) {
      const tk = P.tk;
      const langId = P.tk.langToId['<|' + lang + '|>'];
      const sotSeq = [tk.sot, langId !== undefined ? langId : P.tk.langToId['<|en|>'], tk.transcribe];
      const init = prompt && prompt.length ? [tk.prev].concat(prompt, sotSeq) : sotSeq;
      const sotIndex = init.indexOf(tk.sot);
      let out = await decoderRun(P, init, null, enc, ['logits'].concat(P.presents));
      const V = out.logits.dims[2];
      const noSpeech = AI.whisper.probOf(out.logits.data, sotIndex * V, V, tk.noSpeech);
      let logits = lastRow(out.logits);
      const past = {};
      P.presents.forEach(function (n) { past[n] = out[n]; });
      const sampled = [];
      const probs = [];
      let sum = 0;
      const rand = temperature > 0 ? rng(seed) : null;
      try {
        for (let i = 0; i < 224; i++) {
          AI.whisper.applyRules(logits, sampled, tk);
          const pk = AI.whisper.pick(logits, temperature, rand);
          sum += pk.logprob;
          if (pk.id === tk.eot) break;
          sampled.push(pk.id);
          probs.push(Math.exp(pk.logprob));
          out = await decoderRun(P, [pk.id], past, enc, ['logits'].concat(P.decPresents));
          P.decPresents.forEach(function (n) { dispose(past[n]); past[n] = out[n]; });
          logits = lastRow(out.logits);
        }
      } finally {
        P.presents.forEach(function (n) { dispose(past[n]); });
      }
      const textIds = sampled.filter(function (t) { return t < tk.eot; });
      return { tokens: sampled, probs: probs, avgLogprob: sum / (sampled.length + 1), noSpeech: noSpeech, text: P.tok.decode(textIds) };
    }

    // Words of a window's segments, timed by the alignment heads (one decoder pass over the text without timestamps)
    async function windowWords(P, enc, lang, segs, probsOf, offset, segFrames, lastSpeech) {
      const tk = P.tk;
      const textTokens = [];
      segs.forEach(function (s) { s.tokens.forEach(function (t) { textTokens.push(t); }); });
      if (!textTokens.length) return [];
      const langId = P.tk.langToId['<|' + lang + '|>'];
      const sotSeq = [tk.sot, langId !== undefined ? langId : P.tk.langToId['<|en|>'], tk.transcribe];
      const ids = sotSeq.concat([tk.noTimestamps], textTokens, [tk.eot]);
      const names = P.headLayers.map(function (l) { return 'cross_attentions.' + l; });
      const out = await decoderRun(P, ids, null, enc, names);
      const rows = ids.length;
      const heads = P.tk.alignmentHeads.map(function (h) {
        const t = out['cross_attentions.' + h[0]];
        const cols = t.dims[3];
        const H = t.dims[1];
        const base = h[1] * rows * cols;
        if (h[1] >= H) throw new Error('alignment head out of range');
        return { data: t.data.subarray(base, base + rows * cols), cols: cols };
      });
      const cols = heads[0].cols;
      const split = P.tok.splitWords(textTokens, AI.whisper.NO_SPACE_LANGS.indexOf(lang) !== -1);
      const times = AI.whisper.wordTimes(heads.map(function (h) { return h.data; }), rows, cols, Math.ceil(segFrames / 2), split.groups, P.cfg.median_filter_width || 7, sotSeq.length);
      let k = 0;
      let words = split.words.map(function (w, i) {
        const n = split.groups[i].length;
        const p = probsOf.slice(k, k + n);
        k += n;
        return { text: w, start: times[i].start, end: times[i].end, tokens: split.groups[i], prob: p.length ? p.reduce(function (a, b) { return a + b; }, 0) / p.length : 0 };
      });
      // OpenAI's fixes: no word longer than twice the median at a sentence boundary, punctuation onto its word
      const durs = words.map(function (w) { return w.end - w.start; }).filter(function (d) { return d > 0; }).sort(function (a, b) { return a - b; });
      const median = Math.min(0.7, durs.length ? durs[Math.floor(durs.length / 2)] : 0);
      const maxDur = median * 2;
      const ends = '.。!！?？';
      if (durs.length) {
        for (let i = 1; i < words.length; i++) {
          if (words[i].end - words[i].start > maxDur) {
            if (ends.indexOf(words[i].text.trim()) !== -1 && words[i].text.trim()) words[i].end = words[i].start + maxDur;
            else if (ends.indexOf(words[i - 1].text.trim()) !== -1 && words[i - 1].text.trim()) words[i].start = words[i].end - maxDur;
          }
        }
      }
      words = AI.whisper.mergePunctuation(words);
      words.forEach(function (w) { w.start += offset; w.end += offset; });
      // each segment's words: the first and last kept inside the segment (OpenAI's segment-boundary fixes)
      const out2 = [];
      let wi = 0;
      segs.forEach(function (s) {
        let saved = 0;
        const list = [];
        while (wi < words.length && saved < s.tokens.length) {
          if (words[wi].text.trim()) list.push(words[wi]);
          saved += words[wi].tokens.length;
          wi++;
        }
        if (list.length) {
          if (list[0].end - lastSpeech > median * 4 && list[0].end - list[0].start > maxDur) list[0].start = Math.max(0, list[0].end - maxDur);
          if (s.start < list[0].end && s.start - 0.5 > list[0].start) list[0].start = Math.max(0, Math.min(list[0].end - median, s.start));
          const last = list[list.length - 1];
          if (s.end > last.start && s.end + 0.5 < last.end) last.end = Math.max(last.start + median, s.end);
          lastSpeech = Math.max(lastSpeech, last.end);
        }
        list.forEach(function (w) { out2.push(w); });
      });
      return out2;
    }

    async function transcribe(msg, progress) {
      progress(0.01, 'Loading Whisper');
      const P = await whisperParts();
      const audio = AI.resample(msg.audio, msg.sr, AI.whisper.SR);
      const HOP = AI.whisper.HOP;
      const contentFrames = Math.ceil(audio.length / HOP);
      let seek = 0;
      let lang = msg.language || null;
      const words = [];
      const segments = [];
      let lastSpeech = 0;
      const prompt = msg.fillers === false ? [] : P.prompt;
      while (seek < contentFrames) {
        const segFrames = Math.min(AI.whisper.N_FRAMES, contentFrames - seek);
        const piece = audio.subarray(seek * HOP, Math.min(audio.length, (seek + segFrames) * HOP));
        const offset = (seek * HOP) / AI.whisper.SR;
        let energy = 0;
        for (let i = 0; i < piece.length; i++) energy += piece[i] * piece[i];
        if (Math.sqrt(energy / Math.max(1, piece.length)) < 3e-4) {
          seek += segFrames;
          continue;
        }
        const mel = AI.whisper.logMel(piece, P.nMels, P.filters);
        const encOut = await P.encoder.run({ input_features: new ort.Tensor('float32', mel, [1, P.nMels, AI.whisper.N_FRAMES]) });
        const enc = encOut.last_hidden_state;
        try {
          if (!lang) lang = await detectLanguage(P, enc);
          let result = null;
          const temps = [0, 0.2, 0.4, 0.6, 0.8];
          for (let ti = 0; ti < temps.length; ti++) {
            result = await decodeWindow(P, enc, lang, prompt, temps[ti], seek + 1);
            const unsure = result.avgLogprob < -1 && !(result.noSpeech > 0.6);
            if (!AI.whisper.looksRepetitive(result.text) && !unsure) break;
          }
          if (result.noSpeech > 0.6 && result.avgLogprob < -1) {
            seek += segFrames;
          } else {
            const ws = AI.whisper.windowSegments(result.tokens, P.tk, offset, segFrames);
            // token probabilities in text order (timestamps left out)
            const textProbs = [];
            result.tokens.forEach(function (t, i) { if (t < P.tk.eot) textProbs.push(result.probs[i]); });
            const segWords = await windowWords(P, enc, lang, ws.segments, textProbs, offset, segFrames, lastSpeech);
            segWords.forEach(function (w) {
              words.push({ text: w.text, start: Math.round(w.start * 1000) / 1000, end: Math.round(w.end * 1000) / 1000, prob: Math.round(w.prob * 1000) / 1000 });
              lastSpeech = Math.max(lastSpeech, w.end);
            });
            ws.segments.forEach(function (s) { segments.push({ start: s.start, end: s.end, text: P.tok.decode(s.tokens).trim() }); });
            seek += ws.seek;
          }
        } finally {
          dispose(enc);
        }
        progress(Math.min(0.99, seek / contentFrames), 'Transcribing');
      }
      return { language: lang || 'en', words: words, segments: segments, model: 'whisper-large-v3-turbo' };
    }

    // ---------------------------------------------------------------------------------------------------------
    // Voices from text: Kokoro-82M on the graphics card; English through the misaki dictionaries and g2p_en
    // ---------------------------------------------------------------------------------------------------------
    const KDIR = 'kokoro-82m/';
    async function speak(msg, progress) {
      if (!/^[ab][fm]_[a-z]+$/.test(String(msg.voice || ''))) throw new Error('Unknown voice ' + msg.voice);
      const british = msg.voice.charAt(0) === 'b';
      const key = british ? 'gb' : 'us';
      progress(0.02, 'Reading the dictionaries');
      if (!cache['lex:' + key]) cache['lex:' + key] = AI.speech.lexicon(await json('pronunciation/' + key + '_gold.json'), await json('pronunciation/' + key + '_silver.json'), british);
      if (!cache.g2p) cache.g2p = AI.speech.g2pNet(AI.speech.npz(await bytes('pronunciation/checkpoint20.npz')));
      const vocab = (await json(KDIR + 'tokenizer.json')).model.vocab;
      const vkey = 'voice:' + msg.voice;
      if (!cache[vkey]) {
        const b = await bytes(KDIR + 'voices/' + msg.voice + '.bin');
        cache[vkey] = new Float32Array(b.buffer, b.byteOffset, Math.floor(b.byteLength / 4));
      }
      progress(0.08, 'Loading the voice model');
      const g = await checkGpu();
      const model = await session('kokoro', KDIR + 'onnx/model.onnx', g ? 'webgpu' : 'wasm');
      const ph = AI.speech.phonemize(msg.text, { lex: cache['lex:' + key], net: cache.g2p, british: british });
      if (!ph) throw new Error('There is nothing to say in that text.');
      const pieces = AI.speech.chunks(ph, 400);
      const SR = 24000;
      const gap = Math.round(0.12 * SR);
      const parts = [];
      let total = 0;
      const speed = Math.max(0.5, Math.min(2, Number(msg.speed) || 1));
      for (let k = 0; k < pieces.length; k++) {
        const ids = AI.speech.ids(pieces[k], vocab);
        const style = AI.speech.style(cache[vkey], ids.length - 2);
        const out = await model.run({
          input_ids: new ort.Tensor('int64', ids, [1, ids.length]),
          style: new ort.Tensor('float32', style, [1, 256]),
          speed: new ort.Tensor('float32', new Float32Array([speed]), [1]),
        });
        const wav = Float32Array.from(out.waveform.data);
        parts.push(wav);
        total += wav.length + (k ? gap : 0);
        progress(0.1 + (0.85 * (k + 1)) / pieces.length, 'Speaking');
      }
      const joined = new Float32Array(total);
      let at = 0;
      parts.forEach(function (p, k) {
        if (k) at += gap;
        joined.set(p, at);
        at += p.length;
      });
      const audio = AI.resample(joined, SR, msg.sr);
      return { audio: audio, phonemes: ph };
    }

    let queue = Promise.resolve();
    self.onmessage = function (ev) {
      const msg = ev.data || {};
      if (msg.type === 'runtime') {
        runtime = { esm: msg.esm, wasm: msg.wasm };
        return;
      }
      if (msg.type === 'files') {
        Object.keys(msg.files || {}).forEach(function (k) { files[k] = msg.files[k]; });
        return;
      }
      const id = msg.id;
      const progress = function (p, note) { send({ id: id, progress: p, note: note || '' }); };
      queue = queue.then(async function () {
        try {
          let result;
          let transfer = [];
          if (msg.type === 'clean') {
            result = await clean(msg, progress);
            transfer = [result.audio.buffer];
          } else if (msg.type === 'transcribe') {
            result = await transcribe(msg, progress);
          } else if (msg.type === 'speak') {
            result = await speak(msg, progress);
            transfer = [result.audio.buffer];
          } else if (msg.type === 'gpu') {
            result = await checkGpu();
          } else if (msg.type === 'release') {
            await release(msg.what || '');
            if (!msg.what || msg.what === 'w-') delete cache.whisper;
            result = true;
          } else {
            throw new Error('Unknown AI job: ' + msg.type);
          }
          send({ id: id, ok: true, result: result }, transfer);
        } catch (err) {
          send({ id: id, ok: false, error: (err && err.message) ? err.message : String(err) });
        }
      });
    };
  }

  VFX.aiWorkerMain = aiWorkerMain;

  if (typeof module === 'object' && module.exports) {
    module.exports = VFX;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : window));
