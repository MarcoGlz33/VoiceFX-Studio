'use strict';

// The AI edition's pure parts (src/js/ai-core.js): FFT, resampling, DeepFilterNet3's spectra, Whisper's features,
// decoding rules and word timing, English pronunciation for Kokoro, captions. Tests that need the downloaded model
// files (tokenizer, dictionaries, g2p network) run when the models folder is found (tools/get-ai-models.js).

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

require('../src/js/ai-core.js');
const AI = globalThis.VFX.defineAI({});

// The models folder: VFX_AI_MODELS, or ai-models/ in this checkout or a folder above it (a worktree)
function modelsDir() {
  if (process.env.VFX_AI_MODELS) return process.env.VFX_AI_MODELS;
  let dir = path.join(__dirname, '..');
  for (let i = 0; i < 5; i++) {
    const p = path.join(dir, 'ai-models');
    if (fs.existsSync(path.join(p, 'README.txt'))) return p;
    dir = path.dirname(dir);
  }
  return null;
}
const MODELS = modelsDir();
const json = (rel) => JSON.parse(fs.readFileSync(path.join(MODELS, rel), 'utf8'));
const needModels = { skip: MODELS ? false : 'no ai-models folder (node tools/get-ai-models.js)' };

const rms = (x, a = 0, b = x.length) => { let s = 0; for (let i = a; i < b; i++) s += x[i] * x[i]; return Math.sqrt(s / Math.max(1, b - a)); };
const db = (x) => 20 * Math.log10(Math.max(1e-12, x));
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

test('mixed-radix FFT matches a plain DFT (960 and 400 points) and the real FFT inverts', () => {
  for (const n of [960, 400, 30]) {
    const r = rng(n);
    const xr = new Float64Array(n).map(() => r() - 0.5);
    const xi = new Float64Array(n).map(() => r() - 0.5);
    const yr = new Float64Array(n);
    const yi = new Float64Array(n);
    AI.fft(xr, xi, yr, yi);
    let err = 0;
    for (let k = 0; k < n; k += Math.max(1, n >> 5)) {
      let sr = 0, si = 0;
      for (let j = 0; j < n; j++) {
        const a = (-2 * Math.PI * j * k) / n;
        sr += xr[j] * Math.cos(a) - xi[j] * Math.sin(a);
        si += xr[j] * Math.sin(a) + xi[j] * Math.cos(a);
      }
      err = Math.max(err, Math.abs(sr - yr[k]), Math.abs(si - yi[k]));
    }
    assert.ok(err < 1e-9, `DFT error ${err} at n=${n}`);
    const f = AI.realFFT(n);
    const re = new Float64Array(n / 2 + 1);
    const im = new Float64Array(n / 2 + 1);
    const back = new Float64Array(n);
    f.forward(xr, re, im);
    f.inverse(re, im, back);
    for (let j = 0; j < n; j++) assert.ok(Math.abs(back[j] / n - xr[j]) < 1e-9, 'inverse');
  }
});

test('resampling keeps a tone and its level, and drops what the new rate cannot hold', () => {
  const sine = (f, sr, sec) => Float32Array.from({ length: Math.round(sr * sec) }, (_, i) => 0.5 * Math.sin((2 * Math.PI * f * i) / sr));
  const x = sine(1000, 44100, 1);
  const up = AI.resample(x, 44100, 48000);
  assert.equal(up.length, 48000);
  const ref = sine(1000, 48000, 1);
  let e = 0;
  for (let i = 2000; i < 46000; i++) e += (up[i] - ref[i]) ** 2;
  assert.ok(db(Math.sqrt(e / 44000) / rms(ref)) < -70, 'a 1 kHz tone survives 44.1 -> 48 kHz');
  const back = AI.resample(up, 48000, 44100);
  assert.equal(back.length, 44100);
  let e2 = 0;
  for (let i = 2000; i < 42000; i++) e2 += (back[i] - x[i]) ** 2;
  assert.ok(db(Math.sqrt(e2 / 40000) / rms(x)) < -60, 'and comes back');
  // 48 -> 16 kHz: 6 kHz passes, 9 kHz (above the new Nyquist) is gone
  const pass = AI.resample(sine(6000, 48000, 0.5), 48000, 16000);
  const stop = AI.resample(sine(9000, 48000, 0.5), 48000, 16000);
  assert.ok(Math.abs(db(rms(pass, 500, 7500) / (0.5 / Math.SQRT2))) < 0.2, 'passband level');
  assert.ok(db(rms(stop, 500, 7500) / (0.5 / Math.SQRT2)) < -60, 'stopband');
  // DC stays DC
  const dc = AI.resample(new Float32Array(24000).fill(0.25), 24000, 44100);
  assert.ok(Math.abs(dc[20000] - 0.25) < 1e-6);
});

test('DeepFilterNet3 spectra: bands as libDF, the STFT reconstructs, an identity mask and filter change nothing', () => {
  const cfg = AI.dfn.config('[df]\nsr = 48000\nfft_size = 960\nhop_size = 480\nnb_erb = 32\nnb_df = 96\nnorm_tau = 1\nmin_nb_erb_freqs = 2\ndf_order = 5\ndf_lookahead = 2\n[deepfilternet]\nconv_lookahead = 2\n');
  assert.deepEqual([cfg.fftSize, cfg.hopSize, cfg.nbErb, cfg.nbDf, cfg.dfOrder, cfg.dfLookahead, cfg.convLookahead], [960, 480, 32, 96, 5, 2, 2]);
  const w = AI.dfn.erbWidths(48000, 960, 32, 2);
  assert.equal(w.reduce((a, b) => a + b, 0), 481);
  assert.ok(w.every((x) => x >= 2), 'at least 2 bins per band');
  assert.ok(w[31] > w[0] * 10, 'high bands are wide');
  assert.equal(AI.dfn.normAlpha(48000, 480, 1), 0.99);
  const r = rng(7);
  const x = Float32Array.from({ length: 48000 }, (_, i) => 0.3 * Math.sin(i * 0.05) + 0.1 * (r() - 0.5));
  const spec = AI.dfn.analyze(x, cfg);
  assert.equal(spec.F, 481);
  assert.equal(spec.T, Math.ceil((48000 + 960) / 480));
  const y = AI.dfn.synthesize(spec, cfg);
  assert.equal(y.length, x.length);
  let err = 0;
  for (let i = 0; i < x.length; i++) err = Math.max(err, Math.abs(y[i] - x[i]));
  assert.ok(err < 1e-5, 'perfect reconstruction: ' + err);
  // mask 1 everywhere, the deep filter passing the frame itself through: the same signal
  const mask = new Float32Array(spec.T * 32).fill(1);
  const coefs = new Float32Array(spec.T * 96 * 10);
  for (let t = 0; t < spec.T; t++) for (let f = 0; f < 96; f++) coefs[(t * 96 + f) * 10 + 2 * (5 - 1 - 2)] = 1;
  const z = AI.dfn.synthesize(AI.dfn.apply(spec, mask, coefs, cfg, w, 0), cfg);
  let err2 = 0;
  for (let i = 0; i < x.length; i++) err2 = Math.max(err2, Math.abs(z[i] - x[i]));
  assert.ok(err2 < 1e-5, 'identity: ' + err2);
  // A mask of 0 with an attenuation limit of 12 dB keeps a quarter of the signal
  const zero = AI.dfn.synthesize(AI.dfn.apply(spec, new Float32Array(spec.T * 32), new Float32Array(coefs.length), cfg, w, Math.pow(10, -12 / 20)), cfg);
  assert.ok(Math.abs(db(rms(zero, 4800, 43200) / rms(x, 4800, 43200)) + 12) < 0.1, 'attenuation limit');
  // features: shapes and the lookahead (the last two frames are empty)
  const feat = AI.dfn.features(spec, cfg);
  assert.equal(feat.erb.length, spec.T * 32);
  assert.equal(feat.cplx.length, 2 * spec.T * 96);
  assert.ok(feat.erb.slice((spec.T - 2) * 32).every((v) => v === 0));
  assert.ok(Number.isFinite(feat.erb[0]) && Math.abs(feat.erb[100 * 32 + 5]) < 3);
  assert.deepEqual(AI.dfn.chunks(2500, 1000, 300), [{ start: 0, from: 0, to: 1000 }, { start: 700, from: 1000, to: 2000 }, { start: 1700, from: 2000, to: 2500 }]);
});

test('DeepFilterNet3 settings built in are the model\'s own config.ini (the app cannot read .ini files from a picked folder)', needModels, () => {
  const fromFile = AI.dfn.config(fs.readFileSync(path.join(MODELS, 'cleanup', 'config.ini'), 'utf8'));
  assert.deepEqual(AI.dfn.config(''), fromFile);
});

test('Whisper features: mel filters, and a tone lands in its mel band; silence pads the 30 s window', () => {
  const filters = AI.whisper.melFilters(128, 400, 16000);
  assert.equal(filters.length, 128 * 201);
  // the triangle of band m peaks between its edges; the bank covers up to 8 kHz
  const peakBin = (m) => { let b = 0; for (let k = 0; k < 201; k++) if (filters[m * 201 + k] > filters[m * 201 + b]) b = k; return b; };
  assert.ok(peakBin(127) > peakBin(64) && peakBin(64) > peakBin(10));
  const tone = Float32Array.from({ length: 16000 }, (_, i) => 0.3 * Math.sin((2 * Math.PI * 1000 * i) / 16000));
  const mel = AI.whisper.logMel(tone, 128, filters);
  assert.equal(mel.length, 128 * 3000);
  let best = 0;
  for (let m = 0; m < 128; m++) if (mel[m * 3000 + 50] > mel[best * 3000 + 50]) best = m;
  const centre = (m) => peakBin(m) * 40;
  assert.ok(Math.abs(centre(best) - 1000) <= 80, 'the 1 kHz band: ' + centre(best));
  // after the tone (1 s): the floor, max - 8 (in log10), rescaled
  assert.ok(Math.abs(mel[best * 3000 + 2500] - mel[3 * 3000 + 2500]) < 1e-6);
  assert.ok(mel[best * 3000 + 50] - mel[best * 3000 + 2500] > 1.5);
});

test('Whisper decoding rules: timestamps first, in pairs, never backwards', () => {
  const tk = { eot: 50257, tsBegin: 50365, suppress: [1, 2], beginSuppress: [220, 50257], maxInitialTs: 50 };
  const V = 51866;
  const flat = () => new Float32Array(V).fill(0);
  // first step: only timestamps up to 1.00 s
  let l = AI.whisper.applyRules(flat(), [], tk);
  assert.equal(l[100], -Infinity);
  assert.equal(l[tk.tsBegin + 50], 0);
  assert.equal(l[tk.tsBegin + 51], -Infinity);
  // after <|0.00|> a word must follow
  l = AI.whisper.applyRules(flat(), [tk.tsBegin], tk);
  assert.equal(l[tk.tsBegin + 10], -Infinity);
  // after a word, a timestamp may come but not one before the last
  const words = flat();
  words[500] = 10;
  l = AI.whisper.applyRules(words, [tk.tsBegin + 20, 500], tk);
  assert.equal(l[tk.tsBegin + 19], -Infinity);
  assert.equal(l[500], 10);
  // a closing timestamp (after a word): the next must be a timestamp or the end, not a word
  const ending = flat();
  ending[tk.eot] = 10;
  l = AI.whisper.applyRules(ending, [tk.tsBegin, 500, tk.tsBegin + 30], tk);
  assert.equal(l[500], -Infinity);
  assert.equal(l[tk.eot], 10);
  assert.equal(l[tk.tsBegin + 30], 0, 'the same timestamp opens the next segment');
  assert.equal(l[tk.tsBegin + 29], -Infinity);
  // when the timestamps together outweigh every text token, a timestamp it is (the end token too is text here)
  l = AI.whisper.applyRules(flat(), [tk.tsBegin, 500, tk.tsBegin + 30], tk);
  assert.equal(l[tk.eot], -Infinity);
  // segments: <0.00> a b <1.00><1.00> c <2.50> -> two segments; a single closing timestamp: seek the whole window
  const T = (s) => tk.tsBegin + Math.round(s / 0.02);
  const r = AI.whisper.windowSegments([T(0), 10, 11, T(1), T(1), 12, T(2.5)], tk, 30, 3000);
  assert.deepEqual(r.segments.map((s) => [s.start, s.end, s.tokens]), [[30, 31, [10, 11]], [31, 32.5, [12]]]);
  assert.equal(r.seek, 3000);
  const r2 = AI.whisper.windowSegments([T(0), 10, T(1), T(1), 12], tk, 0, 3000);
  assert.equal(r2.seek, 100, 'an unfinished segment: start the next window at its timestamp');
  assert.ok(AI.whisper.looksRepetitive('and then and then and then and then and then we went home'));
  assert.ok(!AI.whisper.looksRepetitive('this is a perfectly normal sentence with no loops in it at all'));
});

test('word timing: DTW follows the attention, words get start and end times', () => {
  // 4 rows: start-of-transcript (sotLen 1 here), no-timestamps, two text tokens, end; attention walks the frames
  const rows = 5, cols = 1500, frames = 100;
  const heads = [new Float32Array(rows * cols)];
  const centre = [0, 10, 30, 70, 95];
  for (let r = 0; r < rows; r++) for (let c = 0; c < frames; c++) heads[0][r * cols + c] = Math.exp(-((c - centre[r]) ** 2) / 50);
  const w = AI.whisper.wordTimes(heads, rows, cols, frames, [[1], [2]], 7, 1);
  assert.equal(w.length, 2);
  assert.ok(w[0].start < w[1].start && w[0].end <= w[1].start + 1e-9 && w[1].end > w[1].start);
  const path = AI.whisper.dtw(Float32Array.from([0, 1, 1, 1, 0, 1, 1, 1, 0]), 3, 3);
  assert.deepEqual([path.rows, path.cols], [[0, 1, 2], [0, 1, 2]]);
  const merged = AI.whisper.mergePunctuation([{ text: ' Hello', start: 0, end: 1 }, { text: ',', start: 1, end: 1.1 }, { text: ' "', start: 1.2, end: 1.3 }, { text: 'world', start: 1.3, end: 2 }]);
  assert.deepEqual(merged.map((x) => x.text), [' Hello,', ' "world']);
});

test('Whisper tokenizer: text round-trips, words group on spaces', needModels, () => {
  const added = json('whisper-large-v3-turbo/added_tokens.json');
  const tok = AI.whisper.tokenizer(json('whisper-large-v3-turbo/vocab.json'), added, json('whisper-large-v3-turbo/tokenizer.json').model.merges);
  assert.deepEqual(tok.encode(' the'), [264]);
  const text = ' Hello world, this is Voice FX Studio. Ça marche très bien!';
  const ids = tok.encode(text);
  assert.equal(tok.decode(ids), text);
  const sp = tok.splitWords(ids, false);
  assert.equal(sp.words.join(''), text);
  assert.deepEqual(sp.words.slice(0, 4), [' Hello', ' world', ',', ' this']);
  const gen = json('whisper-large-v3-turbo/generation_config.json');
  const tk = AI.whisper.specialTokens(gen, added);
  assert.deepEqual([tk.eot, tk.sot, tk.transcribe, tk.noTimestamps, tk.noSpeech, tk.tsBegin, tk.prev], [50257, 50258, 50360, 50364, 50363, 50365, 50362]);
  assert.equal(tk.alignmentHeads.length, 6);
  assert.equal(tok.decode([tk.sot, 264, tk.eot]), ' the', 'special tokens are not text');
});

test('English for Kokoro: numbers and symbols as words', () => {
  const n = AI.speech.normalize;
  assert.equal(n('I have 3 cats and 1,250 dollars.'), 'I have three cats and one thousand two hundred fifty dollars.');
  assert.equal(n('It costs $5.50, or 20% off.'), 'It costs five dollars and fifty cents, or twenty percent off.');
  assert.equal(n('Meet Dr. Smith at 3:30 on the 21st, in 1999.'), 'Meet doctor Smith at three thirty on the twenty-first, in nineteen ninety-nine.');
  assert.equal(n('Pi is 3.14 and -2 is negative; 2024 & 2005.'), 'Pi is three point one four and minus two is negative; twenty twenty-four and two thousand five.');
  assert.deepEqual(AI.speech.tokens('Hello, well-known "world"!').map((t) => t.word || t.punct), ['Hello', ',', 'well-known', '"', 'world', '"', '!']);
});

test('English for Kokoro: the dictionaries, their suffix rules and the network for unknown words', needModels, () => {
  const lex = AI.speech.lexicon(json('pronunciation/us_gold.json'), json('pronunciation/us_silver.json'), false);
  const npz = AI.speech.npz(fs.readFileSync(path.join(MODELS, 'pronunciation/checkpoint20.npz')));
  const net = AI.speech.g2pNet(npz);
  assert.equal(lex.lookup('hello'), 'həlˈO');
  assert.equal(lex.lookup('Hello'), 'həlˈO');
  assert.equal(lex.lookup('walked'), 'wˈɔkt');
  assert.ok(/^kˈæts$/.test(lex.lookup('cats')));
  // the network says a word as the dictionary does, in the dictionary's letters
  assert.deepEqual(net.predict('world'), ['W', 'ER1', 'L', 'D']);
  assert.equal(AI.speech.arpaToMisaki(net.predict('world'), false), lex.lookup('world'));
  assert.deepEqual(net.predict('cat'), ['K', 'AE1', 'T']);
  // a made-up word gets a pronunciation from the network
  const ph = AI.speech.phonemize('The blorvex walked to Paris.', { lex: lex, net: net, british: false });
  assert.match(ph, /^ðə \S+ wˈɔkt tə? ?\S* ?pˈɛɹəs\.$|^ðə \S+ wˈɔkt \S+ pˈɛɹəs\.$/);
  assert.equal(AI.speech.phonemize('Hello, world!', { lex: lex, net: net, british: false }), 'həlˈO, wˈɜɹld!');
  const vocab = json('kokoro-82m/tokenizer.json').model.vocab;
  const ids = AI.speech.ids('həlˈO, wˈɜɹld!', vocab);
  assert.equal(ids[0], 0n);
  assert.equal(ids[ids.length - 1], 0n);
  assert.equal(ids.length, 'həlˈO, wˈɜɹld!'.length + 2);
  // British dictionary
  const gb = AI.speech.lexicon(json('pronunciation/gb_gold.json'), json('pronunciation/gb_silver.json'), true);
  assert.equal(AI.speech.phonemize('Hello', { lex: gb, net: net, british: true }), 'həlˈQ');
});

test('Kokoro pieces: long text splits at sentences, then commas, under the limit; the style row follows the length', () => {
  const s = 'ðɪs ɪz ə sˈɛntəns. ' .repeat(40) + 'ænd ə lˈɔŋ wˈʌn, wɪð kˈɑməz, ' .repeat(30);
  const parts = AI.speech.chunks(s, 200);
  assert.ok(parts.length > 3);
  assert.ok(parts.every((p) => p.length <= 200));
  assert.equal(parts.join(' ').replace(/\s+/g, ' '), s.trim().replace(/\s+/g, ' '));
  const voice = Float32Array.from({ length: 510 * 256 }, (_, i) => Math.floor(i / 256));
  assert.equal(AI.speech.style(voice, 12)[0], 12);
  assert.equal(AI.speech.style(voice, 9999)[0], 509);
});

test('captions: cues break at pauses and sentence ends, SRT and WebVTT times', () => {
  const words = [
    { text: 'Hello', start: 0.5, end: 0.9 }, { text: 'there.', start: 0.95, end: 1.3 },
    { text: 'This', start: 2.5, end: 2.7 }, { text: 'is', start: 2.75, end: 2.85 }, { text: 'a', start: 2.9, end: 2.95 }, { text: 'test.', start: 3.0, end: 3.4 },
  ];
  const cues = AI.captions.cues(words);
  assert.deepEqual(cues.map((c) => c.text), ['Hello there.', 'This is a test.']);
  assert.equal(AI.captions.srt(cues), '1\n00:00:00,500 --> 00:00:01,300\nHello there.\n\n2\n00:00:02,500 --> 00:00:03,400\nThis is a test.\n');
  assert.ok(AI.captions.vtt(cues).startsWith('WEBVTT\n\n00:00:00.500 --> 00:00:01.300\nHello there.\n'));
  assert.equal(AI.captions.time(3725.0456, ','), '01:02:05,046');
  assert.equal(AI.captions.wrap('one two three four five six seven eight nine ten eleven twelve', 30), 'one two three four five six seven\neight nine ten eleven twelve');
  // two speakers: a new cue per speaker, with the name
  const two = AI.captions.cues([{ text: 'Hi', start: 0, end: 0.3, speaker: 'Ana' }, { text: 'Hey', start: 0.35, end: 0.6, speaker: 'Ben' }]);
  assert.deepEqual(two.map((c) => c.text), ['Ana: Hi', 'Ben: Hey']);
});
