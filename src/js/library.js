(function (root) {
  'use strict';

  // Real-recording sound library (Full edition only).
  //
  // build.js --full embeds the MP3s from src/sounds/ as VFX.SOUND_LIBRARY:
  //   { sounds: { 'scene:rain': { mode, split, burst, within, between, mime, data: base64 }, ... }, credits: [...] }
  // In the Lite edition VFX.SOUND_LIBRARY is absent and everything falls back to the procedural sounds.
  //
  // Scenes are levelled to the same RMS as the procedural scenes (so preset levels stay right) and made
  // as long as needed: 'loop' = seamless equal-power crossfaded loop; 'events' = the clip is split into
  // single events (barks, rings, ...) that are re-sequenced in bursts with random gaps, so a short clip
  // does not audibly repeat. Stingers are mixed to mono at the procedural stingers' peak level.

  const VFX = (root.VFX = root.VFX || {});

  const SCENE_RMS = 0.12;
  const SCENE_PEAK = 0.88;
  const STINGER_PEAK = 0.82;

  const decoded = new Map(); // key -> Promise<Float32Array[]>
  const failed = new Set();

  function entry(kind, id) {
    const lib = VFX.SOUND_LIBRARY;
    return (lib && lib.sounds && id && lib.sounds[kind + ':' + id]) || null;
  }

  function hashId(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  }

  function decode(kind, id, sr) {
    const key = kind + ':' + id;
    if (decoded.has(key)) return decoded.get(key);
    const e = entry(kind, id);
    const p = (async function () {
      const bin = atob(e.data);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const ctx = new OfflineAudioContext(2, 1, sr);
      const buf = await ctx.decodeAudioData(bytes.buffer);
      const chs = [];
      for (let c = 0; c < buf.numberOfChannels; c++) chs.push(new Float32Array(buf.getChannelData(c)));
      return chs;
    })();
    p.catch(function () { failed.add(key); decoded.delete(key); });
    decoded.set(key, p);
    return p;
  }

  // The part of a recording that loops best (a clip that starts quieter than it ends would jump in level at every
  // repeat): around the seam, the two seconds before the crossfade (the end of one copy) and after it (the start
  // of the next) at the same level, and the two crossfaded stretches alike; kept as long as possible (at least
  // 60 %). Returns { start, end, xf } in samples (xf: the crossfade to loop it with).
  function bestLoopWindow(chs, sr) {
    const n = chs[0].length;
    const hop = Math.round(0.25 * sr);
    const frames = Math.floor(n / hop);
    if (frames < 16) return { start: 0, end: n, xf: Math.round(Math.min(sr, n / 4)) };
    const lv = new Float64Array(frames);
    for (let f = 0; f < frames; f++) {
      let e = 0;
      for (let c = 0; c < chs.length; c++) {
        const x = chs[c];
        for (let i = f * hop; i < (f + 1) * hop; i++) e += x[i] * x[i];
      }
      lv[f] = e / (hop * chs.length);
    }
    const W = Math.min(8, Math.floor(frames / 4));    // two seconds next to the seam
    const X = Math.max(1, Math.min(8, Math.floor(frames / 10))); // the crossfade: two seconds, or a tenth
    const level = function (f0, len) {
      let e = 0;
      for (let f = f0; f < f0 + len; f++) e += lv[f];
      return 10 * Math.log10(e / len + 1e-12);
    };
    const cost = function (s, e) {
      return Math.abs(level(s + X, W) - level(e - X - W, W)) + 0.5 * Math.abs(level(s, X) - level(e - X, X)) +
        0.1 * ((frames - (e - s)) * 0.25); // a slightly worse match for a longer window is fine: 0.1 dB per lost second
    };
    const minLen = Math.max(Math.ceil(frames * 0.6), 2 * (X + W));
    let best = [0, frames];
    let bestCost = cost(0, frames);
    for (let s = 0; s + minLen <= frames; s++) {
      for (let e = frames; e - s >= minLen; e--) {
        const c = cost(s, e);
        if (c < bestCost) {
          bestCost = c;
          best = [s, e];
        }
      }
    }
    return { start: best[0] * hop, end: Math.min(n, best[1] * hop), xf: X * hop };
  }

  // Seamless loop to `len` samples: copies overlap by `xf` with an equal-power crossfade
  function loopTo(ch, len, xf) {
    const out = new Float32Array(len);
    const n = ch.length;
    xf = Math.max(0, Math.min(xf, Math.floor(n / 4)));
    const period = n - xf;
    for (let start = 0; start < len; start += period) {
      for (let i = 0; i < n && start + i < len; i++) {
        let g = 1;
        if (start > 0 && i < xf) g = Math.sin((0.5 * Math.PI * i) / xf);
        if (i >= n - xf && start + period < len) g *= Math.cos((0.5 * Math.PI * (i - (n - xf))) / xf); // a next copy follows
        out[start + i] += ch[i] * g;
      }
    }
    return out;
  }

  // Split a clip into events: runs of 20 ms frames within 30 dB of the loudest frame, merged across
  // silences shorter than `split` seconds; 30 ms of pre-roll and 150 ms of tail are kept.
  function splitEvents(chs, sr, split) {
    const hop = Math.round(0.02 * sr);
    const n = chs[0].length;
    const frames = Math.ceil(n / hop);
    const db = new Float32Array(frames);
    let top = -200;
    for (let f = 0; f < frames; f++) {
      let e = 0;
      for (let i = f * hop; i < Math.min(n, (f + 1) * hop); i++) {
        for (let c = 0; c < chs.length; c++) e += chs[c][i] * chs[c][i];
      }
      db[f] = 10 * Math.log10(e / (hop * chs.length) + 1e-12);
      if (db[f] > top) top = db[f];
    }
    const thr = top - 30;
    const maxGap = Math.max(1, Math.round(split / 0.02));
    const events = [];
    let f = 0;
    while (f < frames) {
      if (db[f] < thr) { f++; continue; }
      let end = f;
      let g = f;
      while (g < frames && g - end <= maxGap) {
        if (db[g] >= thr) end = g;
        g++;
      }
      const a = Math.max(0, f * hop - Math.round(0.03 * sr));
      const b = Math.min(n, (end + 1) * hop + Math.round(0.15 * sr));
      if (b - a > 0.08 * sr) events.push([a, b]);
      f = end + 1;
    }
    return events.length ? events : [[0, n]];
  }

  // Re-sequence events into `len` samples: bursts of burst[0..1] events, within / between = silence (s)
  function sequenceEvents(chs, sr, len, cfg, rand) {
    const events = splitEvents(chs, sr, cfg.split || 0.3);
    const outs = [new Float32Array(len), new Float32Array(len)];
    const range = function (r, d) { return (r && r.length === 2) ? r[0] + rand() * (r[1] - r[0]) : d; };
    let t = Math.round((0.1 + rand() * 0.3) * sr);
    let last = -1;
    while (t < len) {
      const size = Math.round(range(cfg.burst, 1));
      for (let k = 0; k < Math.max(1, size) && t < len; k++) {
        let pick = Math.floor(rand() * events.length);
        if (events.length > 1 && pick === last) pick = (pick + 1) % events.length;
        last = pick;
        const ev = events[pick];
        const gain = Math.pow(10, ((rand() * 2 - 1) * 1.5) / 20);
        for (let c = 0; c < 2; c++) {
          const src = chs[Math.min(c, chs.length - 1)];
          for (let i = ev[0]; i < ev[1] && t + i - ev[0] < len; i++) outs[c][t + i - ev[0]] += src[i] * gain;
        }
        t += ev[1] - ev[0];
        if (k < size - 1) t += Math.round(range(cfg.within, 0.3) * sr);
      }
      t += Math.round(range(cfg.between, 2) * sr);
    }
    return outs;
  }

  function levelScene(chs) {
    let s = 0;
    let peak = 0;
    const n = chs[0].length;
    for (let c = 0; c < chs.length; c++) {
      for (let i = 0; i < n; i++) {
        s += chs[c][i] * chs[c][i];
        const a = Math.abs(chs[c][i]);
        if (a > peak) peak = a;
      }
    }
    const rms = Math.sqrt(s / (n * chs.length));
    if (rms < 1e-7) return chs;
    const g = SCENE_RMS / rms;
    if (peak * g <= SCENE_PEAK) {
      for (let c = 0; c < chs.length; c++) for (let i = 0; i < n; i++) chs[c][i] *= g;
      return chs;
    }
    // Spiky recordings (crackles, rain drops, thunder): capping the gain by the single loudest peak would
    // leave them far quieter than the other sounds at the same slider level. Cap by the 99.9th-percentile
    // peak instead and round off the rarer, taller transients with a soft limiter (~0.1-1% of samples).
    const step = Math.max(1, Math.floor(n / 50000));
    const sample = [];
    for (let i = 0; i < n; i += step) {
      let a = 0;
      for (let c = 0; c < chs.length; c++) a = Math.max(a, Math.abs(chs[c][i]));
      sample.push(a);
    }
    sample.sort(function (x, y) { return x - y; });
    const p999 = sample[Math.min(sample.length - 1, Math.floor(sample.length * 0.999))] || peak;
    const gSoft = Math.min(g, SCENE_PEAK / p999);
    const knee = SCENE_PEAK * 0.6;
    const room = SCENE_PEAK - knee;
    for (let c = 0; c < chs.length; c++) {
      for (let i = 0; i < n; i++) {
        const v = chs[c][i] * gSoft;
        const a = Math.abs(v);
        chs[c][i] = a <= knee ? v : Math.sign(v) * (knee + room * Math.tanh((a - knee) / room));
      }
    }
    return chs;
  }

  VFX.Library = {
    isFull: function () { return Boolean(VFX.SOUND_LIBRARY && VFX.SOUND_LIBRARY.sounds); },
    has: function (kind, id) { return Boolean(entry(kind, id)) && !failed.has(kind + ':' + id); },
    // 'recording' when a real recording is used for this sound, else 'synth'
    source: function (kind, id) { return this.has(kind, id) ? 'recording' : 'synth'; },
    credits: function () { return (VFX.SOUND_LIBRARY && VFX.SOUND_LIBRARY.credits) || []; },

    scene: async function (id, sr, seconds) {
      const e = entry('scene', id);
      const chs = await decode('scene', id, sr);
      const len = Math.max(1, Math.round(seconds * sr));
      let out;
      if (e.mode === 'events') {
        out = sequenceEvents(chs, sr, len, e, VFX.DSP.rng(hashId('scene:' + id)));
      } else {
        // The best-matching loop window, with a longer crossfade (2 s, or a tenth of the clip)
        const w = bestLoopWindow(chs, sr);
        out = [0, 1].map(function (c) { return loopTo(chs[Math.min(c, chs.length - 1)].subarray(w.start, w.end), len, w.xf); });
      }
      return levelScene(out);
    },

    stinger: async function (id, sr) {
      const chs = await decode('stinger', id, sr);
      const n = chs[0].length;
      const mono = new Float32Array(n);
      let peak = 0;
      for (let i = 0; i < n; i++) {
        let v = 0;
        for (let c = 0; c < chs.length; c++) v += chs[c][i];
        mono[i] = v / chs.length;
        peak = Math.max(peak, Math.abs(mono[i]));
      }
      if (peak > 1e-7) for (let i = 0; i < n; i++) mono[i] *= STINGER_PEAK / peak;
      return mono;
    },

    // exposed for unit tests
    _loopTo: loopTo,
    _bestLoopWindow: bestLoopWindow,
    _splitEvents: splitEvents,
    _sequenceEvents: sequenceEvents,
  };

  if (typeof module === 'object' && module.exports) {
    module.exports = VFX;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : window));
