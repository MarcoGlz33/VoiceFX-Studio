(function (root) {
  'use strict';

  // Loudness (ITU-R BS.1770-4 / EBU R128): K-weighted, gated integrated loudness in LUFS, sample and true
  // peak; and the look-ahead true-peak limiter that ends the master bus (an AudioWorklet in the browser, the
  // same code in plain JS where worklets are not available).
  const VFX = (root.VFX = root.VFX || {});

  // RBJ biquad coefficients (normalized by a0)
  function biquad(type, f0, gainDb, q, sr) {
    const w0 = (2 * Math.PI * f0) / sr;
    const cos = Math.cos(w0);
    const alpha = Math.sin(w0) / (2 * q);
    let b0, b1, b2, a0, a1, a2;
    if (type === 'highshelf') {
      const A = Math.pow(10, gainDb / 40);
      const sq = 2 * Math.sqrt(A) * alpha;
      b0 = A * ((A + 1) + (A - 1) * cos + sq);
      b1 = -2 * A * ((A - 1) + (A + 1) * cos);
      b2 = A * ((A + 1) + (A - 1) * cos - sq);
      a0 = (A + 1) - (A - 1) * cos + sq;
      a1 = 2 * ((A - 1) - (A + 1) * cos);
      a2 = (A + 1) - (A - 1) * cos - sq;
    } else {
      b0 = (1 + cos) / 2;
      b1 = -(1 + cos);
      b2 = (1 + cos) / 2;
      a0 = 1 + alpha;
      a1 = -2 * cos;
      a2 = 1 - alpha;
    }
    return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
  }

  // The K-weighting filter pair: a high shelf (+4 dB above ~1.5 kHz, the head) and a high-pass (~38 Hz)
  function kWeighting(sr) {
    return [biquad('highshelf', 1500, 4, 1 / Math.sqrt(2), sr), biquad('highpass', 38, 0, 0.5, sr)];
  }

  // Integrated loudness of one or more channels (Float32Arrays of equal length, weight 1 each: mono or L/R).
  // Returns { lufs, blocks } (lufs = -Infinity for silence). Memory: one value per 100 ms, not a filtered copy.
  function integrated(channels, sr) {
    const chans = (Array.isArray(channels) ? channels : [channels]).filter(function (c) { return c && c.length; });
    if (!chans.length) return { lufs: -Infinity, blocks: 0 };
    const n = chans[0].length;
    const hop = Math.max(1, Math.round(0.1 * sr));
    const nb = Math.ceil(n / hop);
    const bins = new Float64Array(nb);
    const f = kWeighting(sr);
    for (let c = 0; c < chans.length; c++) {
      const x = chans[c];
      const s = f[0];
      const h = f[1];
      // shelf: input history sx1 / sx2, output history sy1 / sy2; the high-pass reads the shelf output, so its
      // input history is sy1 / sy2 (before they move on) and its own output history hy1 / hy2
      let sx1 = 0, sx2 = 0, sy1 = 0, sy2 = 0, hy1 = 0, hy2 = 0;
      for (let i = 0; i < n; i++) {
        const xi = x[i];
        const y = s.b0 * xi + s.b1 * sx1 + s.b2 * sx2 - s.a1 * sy1 - s.a2 * sy2;
        const z = h.b0 * y + h.b1 * sy1 + h.b2 * sy2 - h.a1 * hy1 - h.a2 * hy2;
        sx2 = sx1; sx1 = xi; sy2 = sy1; sy1 = y; hy2 = hy1; hy1 = z;
        bins[(i / hop) | 0] += z * z;
      }
    }
    // 400 ms blocks with 75 % overlap = 4 bins; a signal shorter than one block is one block
    const per = 4;
    const blocks = [];
    if (nb < per) {
      let sum = 0;
      for (let j = 0; j < nb; j++) sum += bins[j];
      blocks.push(sum / n);
    } else {
      for (let j = 0; j + per <= nb; j++) {
        const len = Math.min(n, (j + per) * hop) - j * hop;
        blocks.push((bins[j] + bins[j + 1] + bins[j + 2] + bins[j + 3]) / len);
      }
    }
    const lk = function (z) { return -0.691 + 10 * Math.log10(z); };
    let sum = 0, count = 0;
    for (let j = 0; j < blocks.length; j++) {
      if (blocks[j] > 0 && lk(blocks[j]) > -70) {
        sum += blocks[j];
        count++;
      }
    }
    if (!count) return { lufs: -Infinity, blocks: blocks.length };
    const rel = lk(sum / count) - 10;
    let sum2 = 0, count2 = 0;
    for (let j = 0; j < blocks.length; j++) {
      if (blocks[j] > 0 && lk(blocks[j]) > -70 && lk(blocks[j]) > rel) {
        sum2 += blocks[j];
        count2++;
      }
    }
    return { lufs: count2 ? lk(sum2 / count2) : -Infinity, blocks: blocks.length };
  }

  function samplePeak(channels) {
    let p = 0;
    const chans = Array.isArray(channels) ? channels : [channels];
    for (let c = 0; c < chans.length; c++) {
      const x = chans[c];
      for (let i = 0; i < x.length; i++) {
        const a = x[i] < 0 ? -x[i] : x[i];
        if (a > p) p = a;
      }
    }
    return p;
  }

  // True peak (4x oversampled, BS.1770 annex 2): 4 phases of a 12-tap windowed-sinc interpolator
  const TP_TAPS = (function () {
    const taps = 12;
    const phases = [];
    for (let ph = 1; ph < 4; ph++) {
      const frac = ph / 4;
      const h = new Float64Array(taps);
      let sum = 0;
      for (let k = 0; k < taps; k++) {
        const t = k - (taps / 2 - 1) - frac;
        const sinc = t === 0 ? 1 : Math.sin(Math.PI * t) / (Math.PI * t);
        const win = 0.5 + 0.5 * Math.cos((Math.PI * t) / (taps / 2 + 1));
        h[k] = sinc * win;
        sum += h[k];
      }
      for (let k = 0; k < taps; k++) h[k] /= sum;
      phases.push(h);
    }
    return phases;
  })();

  function truePeak(channels) {
    let p = 0;
    const chans = Array.isArray(channels) ? channels : [channels];
    for (let c = 0; c < chans.length; c++) {
      const x = chans[c];
      const n = x.length;
      for (let i = 0; i < n; i++) {
        const a = x[i] < 0 ? -x[i] : x[i];
        if (a > p) p = a;
        // Between x[i] and x[i + 1] only where it could matter (cheap skip of quiet parts)
        if (a < p * 0.5 && (i + 1 >= n || Math.abs(x[i + 1]) < p * 0.5)) continue;
        for (let ph = 0; ph < 3; ph++) {
          const h = TP_TAPS[ph];
          let v = 0;
          for (let k = 0; k < 12; k++) {
            const j = i - 5 + k;
            if (j >= 0 && j < n) v += h[k] * x[j];
          }
          const av = v < 0 ? -v : v;
          if (av > p) p = av;
        }
      }
    }
    return p;
  }

  function toDb(lin) {
    return lin > 0 ? 20 * Math.log10(lin) : -Infinity;
  }

  // Look-ahead true-peak limiter, self-contained (its source also runs inside the AudioWorklet):
  // the required gain for every sample (its own peak and the inter-sample peaks next to it) is held over the
  // look-ahead window, smoothed with a moving average over the same window, so the gain is already down when
  // the peak leaves the delay line; it then recovers with the release time. Stereo-linked.
  // opts: { ceiling (linear, default -1 dBTP), lookahead (s, 3 ms), release (s, 60 ms), channels (2) }
  function createLimiterCore(sr, opts) {
    opts = opts || {};
    const ceiling = opts.ceiling > 0 ? opts.ceiling : 0.8912509381337456;
    const L = Math.max(8, Math.round((opts.lookahead || 0.003) * sr));
    const W = L + 3;              // hold of the required gain (covers the inter-sample estimate's lag)
    const D = L + 1;              // delay of the audio
    const C = opts.channels || 2;
    const rel = Math.exp(-1 / ((opts.release || 0.06) * sr));
    const delay = [];
    const hist = [];
    for (let c = 0; c < C; c++) {
      delay.push(new Float32Array(D));
      hist.push(new Float64Array(3));
    }
    let dPos = 0;
    // Sliding minimum over W samples (monotonic deque in two ring buffers)
    const qIdx = new Float64Array(W + 2);
    const qVal = new Float64Array(W + 2);
    let qHead = 0, qLen = 0;
    const box = new Float64Array(L).fill(1);
    let boxPos = 0, boxSum = L;
    let gain = 1;
    let t = 0;
    let reduction = 1;            // the lowest gain since the last read (for a meter)
    function cr(p0, p1, p2, p3, x) {
      return p1 + 0.5 * x * (p2 - p0 + x * (2 * p0 - 5 * p1 + 4 * p2 - p3 + x * (3 * (p1 - p2) + p3 - p0)));
    }
    function process(inputs, outputs, n) {
      for (let i = 0; i < n; i++) {
        let peak = 0;
        for (let c = 0; c < C; c++) {
          const src = inputs[c] || inputs[0];
          const x = src ? src[i] : 0;
          const h = hist[c];
          const ax = x < 0 ? -x : x;
          if (ax > peak) peak = ax;
          // Inter-sample peaks between the previous two samples (Catmull-Rom at 1/4, 1/2, 3/4)
          for (let k = 1; k <= 3; k++) {
            const v = cr(h[0], h[1], h[2], x, k / 4);
            const av = v < 0 ? -v : v;
            if (av > peak) peak = av;
          }
          h[0] = h[1]; h[1] = h[2]; h[2] = x;
        }
        const req = peak > ceiling ? ceiling / peak : 1;
        // push req into the sliding minimum, drop what left the window
        while (qLen > 0 && qVal[(qHead + qLen - 1) % (W + 2)] >= req) qLen--;
        qIdx[(qHead + qLen) % (W + 2)] = t;
        qVal[(qHead + qLen) % (W + 2)] = req;
        qLen++;
        while (qIdx[qHead] <= t - W) {
          qHead = (qHead + 1) % (W + 2);
          qLen--;
        }
        const m = qVal[qHead];
        boxSum += m - box[boxPos];
        box[boxPos] = m;
        boxPos = (boxPos + 1) % L;
        const s = boxSum / L;
        gain = s < gain ? s : s + (gain - s) * rel;
        if (gain < reduction) reduction = gain;
        for (let c = 0; c < C; c++) {
          const src = inputs[c] || inputs[0];
          const x = src ? src[i] : 0;
          const d = delay[c];
          let y = d[dPos] * gain;
          d[dPos] = x;
          // last resort (the gain is already low enough; this only catches rounding)
          if (y > ceiling) y = ceiling;
          else if (y < -ceiling) y = -ceiling;
          if (outputs[c]) outputs[c][i] = y;
        }
        dPos = (dPos + 1) % D;
        t++;
      }
    }
    return {
      process: process,
      latency: D,
      readReduction: function () { const r = reduction; reduction = 1; return r; },
    };
  }

  // Soft gate (downward expander) for one channel, self-contained (its source runs in the AudioWorklet too):
  // under the threshold the signal goes down gradually, by the whole `range` dB once it is 6 dB under it, so the
  // room noise between words stays down when a compressor after it lifts quiet parts. Looks 5 ms ahead (open when
  // a syllable starts), opens in 2 ms, holds 40 ms, closes over 120 ms. range = 0: a plain 5 ms delay.
  function createExpanderCore(sr, opts) {
    opts = opts || {};
    const thr = Math.pow(10, (opts.thresholdDb === undefined ? -42 : opts.thresholdDb) / 20);
    const L = Math.max(1, Math.round(0.005 * sr));
    const delay = new Float32Array(L);
    let dPos = 0;
    const det = Math.exp(-1 / (0.01 * sr));     // 10 ms RMS detector
    const open = Math.exp(-1 / (0.002 * sr));
    const close = Math.exp(-1 / (0.12 * sr));
    const holdN = Math.round(0.04 * sr);
    let ms = 0;
    let g = 1;
    let hold = 0;
    function process(input, output, n, rangeAt) {
      for (let i = 0; i < n; i++) {
        const x = input ? input[i] : 0;
        ms = det * ms + (1 - det) * x * x;
        const level = Math.sqrt(ms);
        const range = rangeAt(i);
        let target = 1;
        if (range > 0.01 && level < thr) {
          const under = 20 * Math.log10(thr / Math.max(level, 1e-9));
          target = Math.pow(10, (-range * Math.min(1, under / 6)) / 20);
        }
        if (target >= g) {
          g = open * g + (1 - open) * target;
          hold = holdN;
        } else if (hold > 0) {
          hold--;
        } else {
          g = close * g + (1 - close) * target;
        }
        const y = delay[dPos] * g;
        delay[dPos] = x;
        dPos = (dPos + 1) % L;
        if (output) output[i] = y;
      }
    }
    return { process: process, latency: L };
  }

  // Source of the AudioWorklet module (loaded from a data: URL: blob: URLs are refused on file://)
  function limiterWorkletSource() {
    return 'const createLimiterCore = ' + createLimiterCore.toString() + ';\n' +
      'const createExpanderCore = ' + createExpanderCore.toString() + ';\n' +
      'class VfxExpander extends AudioWorkletProcessor {\n' +
      '  static get parameterDescriptors() { return [{ name: "range", defaultValue: 0, minValue: 0, maxValue: 24, automationRate: "k-rate" }]; }\n' +
      '  constructor(options) {\n' +
      '    super();\n' +
      '    this.core = createExpanderCore(sampleRate, (options && options.processorOptions) || {});\n' +
      '    this.quiet = 0;\n' +
      '  }\n' +
      '  process(inputs, outputs, parameters) {\n' +
      '    const input = inputs[0] || [];\n' +
      '    const out = outputs[0];\n' +
      '    const n = out && out[0] ? out[0].length : 128;\n' +
      '    if (!input.length) {\n' +
      '      this.quiet += n;\n' +
      '      if (this.quiet > sampleRate) return false;\n' +
      '    } else {\n' +
      '      this.quiet = 0;\n' +
      '    }\n' +
      '    const range = parameters.range;\n' +
      '    this.core.process(input[0], out[0], n, function (i) { return range.length > 1 ? range[i] : range[0]; });\n' +
      '    for (let c = 1; c < out.length; c++) out[c].set(out[0]);\n' +
      '    return true;\n' +
      '  }\n' +
      '}\n' +
      'registerProcessor("vfx-expander", VfxExpander);\n' +
      'class VfxLimiter extends AudioWorkletProcessor {\n' +
      '  constructor(options) {\n' +
      '    super();\n' +
      '    this.core = createLimiterCore(sampleRate, (options && options.processorOptions) || {});\n' +
      '    this.quiet = 0;\n' +
      '  }\n' +
      '  process(inputs, outputs) {\n' +
      '    const input = inputs[0] || [];\n' +
      '    const output = outputs[0];\n' +
      '    const n = output && output[0] ? output[0].length : 128;\n' +
      '    if (!input.length) {\n' +
      '      this.quiet += n;\n' +
      '      if (this.quiet > sampleRate) return false;\n' +
      '    } else {\n' +
      '      this.quiet = 0;\n' +
      '    }\n' +
      '    this.core.process(input, output, n);\n' +
      '    return true;\n' +
      '  }\n' +
      '}\n' +
      'registerProcessor("vfx-limiter", VfxLimiter);\n';
  }

  // The limiter run over whole rendered channels (the export), after an optional gain, with the latency taken
  // out: the output lines up with the input. Works in blocks, so the only new memory is the output.
  function limitChannels(channels, sr, opts) {
    opts = opts || {};
    const n = channels[0].length;
    const C = channels.length;
    const gain = opts.gain === undefined ? 1 : opts.gain;
    const core = createLimiterCore(sr, Object.assign({}, opts, { channels: C }));
    const pad = core.latency;
    const outs = channels.map(function () { return new Float32Array(n); });
    const B = 4096;
    const ins = [];
    const tmp = [];
    for (let c = 0; c < C; c++) {
      ins.push(new Float32Array(B));
      tmp.push(new Float32Array(B));
    }
    // Input positions 0 .. n + pad - 1 (zeros after the end); output position k is input k - pad
    for (let start = 0; start < n + pad; start += B) {
      const len = Math.min(B, n + pad - start);
      for (let c = 0; c < C; c++) {
        const src = channels[c];
        const buf = ins[c];
        for (let i = 0; i < len; i++) {
          const j = start + i;
          buf[i] = j < n ? src[j] * gain : 0;
        }
      }
      core.process(ins, tmp, len);
      for (let c = 0; c < C; c++) {
        const o = outs[c];
        const t = tmp[c];
        for (let i = 0; i < len; i++) {
          const k = start + i - pad;
          if (k >= 0 && k < n) o[k] = t[i];
        }
      }
    }
    return outs;
  }

  VFX.Loudness = {
    integrated: integrated,
    samplePeak: samplePeak,
    truePeak: truePeak,
    toDb: toDb,
    createLimiterCore: createLimiterCore,
    createExpanderCore: createExpanderCore,
    limiterWorkletSource: limiterWorkletSource,
    limitChannels: limitChannels,
    CEILING_DB: -1,
  };

  if (typeof module === 'object' && module.exports) {
    module.exports = VFX;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : window));
