(function (root) {
  'use strict';

  const VFX = (root.VFX = root.VFX || {});

  // The AI edition's pure parts: the signal processing around the models (DeepFilterNet3's spectra, Whisper's
  // log-mel features), Whisper's decoding rules and word timing, English pronunciation for the text-to-speech
  // voices, and captions. No ONNX Runtime and no DOM in here, so it is tested in Node. The AI worker is made from
  // defineAI.toString(): nothing in it may refer to anything outside its own body.
  function defineAI(AI) {
    AI = AI || {};

    // ---------------------------------------------------------------------------------------------------------
    // FFT of any size made of 2, 3 and 5 (DeepFilterNet3 uses 960 points, Whisper 400): forward, unscaled
    // ---------------------------------------------------------------------------------------------------------
    const fftPlans = {};
    function fftPlan(n) {
      if (fftPlans[n]) return fftPlans[n];
      const factors = [];
      let m = n;
      [4, 2, 3, 5].forEach(function (f) { while (m % f === 0) { factors.push(f); m /= f; } });
      if (m !== 1) throw new Error('FFT size ' + n + ' is not made of 2, 3 and 5');
      const c = new Float64Array(n);
      const s = new Float64Array(n);
      for (let k = 0; k < n; k++) {
        c[k] = Math.cos((2 * Math.PI * k) / n);
        s[k] = -Math.sin((2 * Math.PI * k) / n);
      }
      fftPlans[n] = { n: n, factors: factors, c: c, s: s, tr: new Float64Array(5), ti: new Float64Array(5) };
      return fftPlans[n];
    }
    // y[yo .. yo + n) = DFT of x[xo + j * xs] (j < n); recursive mixed radix, decimation in time
    function fftRec(P, n, fi, xr, xi, xo, xs, yr, yi, yo) {
      const N = P.n;
      const c = P.c;
      const s = P.s;
      const p = P.factors[fi];
      const m = n / p;
      const wp = N / p;
      if (m === 1) {
        for (let r = 0; r < p; r++) {
          let sr = 0;
          let si = 0;
          for (let q = 0; q < p; q++) {
            const t = ((q * r) % p) * wp;
            const a = xr[xo + q * xs];
            const b = xi[xo + q * xs];
            sr += a * c[t] - b * s[t];
            si += a * s[t] + b * c[t];
          }
          yr[yo + r] = sr;
          yi[yo + r] = si;
        }
        return;
      }
      for (let q = 0; q < p; q++) fftRec(P, m, fi + 1, xr, xi, xo + q * xs, xs * p, yr, yi, yo + q * m);
      const step = N / n;
      const tr = P.tr;
      const ti = P.ti;
      for (let k = 0; k < m; k++) {
        for (let q = 0; q < p; q++) {
          const idx = yo + q * m + k;
          const t = (q * k * step) % N;
          const a = yr[idx];
          const b = yi[idx];
          tr[q] = a * c[t] - b * s[t];
          ti[q] = a * s[t] + b * c[t];
        }
        for (let r = 0; r < p; r++) {
          let sr = 0;
          let si = 0;
          for (let q = 0; q < p; q++) {
            const t = ((q * r) % p) * wp;
            sr += tr[q] * c[t] - ti[q] * s[t];
            si += tr[q] * s[t] + ti[q] * c[t];
          }
          yr[yo + r * m + k] = sr;
          yi[yo + r * m + k] = si;
        }
      }
    }
    // Complex DFT: (xr, xi) -> (yr, yi); x and y are different arrays of the same length
    AI.fft = function fft(xr, xi, yr, yi) {
      const P = fftPlan(xr.length);
      fftRec(P, P.n, 0, xr, xi, 0, 1, yr, yi, 0);
    };
    // A real FFT of size n with its own scratch: forward(frame) -> bins 0..n/2; inverse(bins) -> sum over the whole
    // (Hermitian) spectrum of X[k] e^(+2 pi i jk / n), unscaled (as realfft / libDF)
    function realFFT(n) {
      const P = fftPlan(n);
      const xr = new Float64Array(n);
      const xi = new Float64Array(n);
      const yr = new Float64Array(n);
      const yi = new Float64Array(n);
      const h = n / 2;
      return {
        n: n,
        forward: function (frame, re, im) {
          for (let i = 0; i < n; i++) { xr[i] = frame[i]; xi[i] = 0; }
          fftRec(P, n, 0, xr, xi, 0, 1, yr, yi, 0);
          for (let k = 0; k <= h; k++) { re[k] = yr[k]; im[k] = yi[k]; }
        },
        inverse: function (re, im, out, reOff) {
          const o = reOff || 0;
          for (let k = 0; k <= h; k++) { xr[k] = re[o + k]; xi[k] = -im[o + k]; }
          for (let k = h + 1; k < n; k++) { xr[k] = re[o + n - k]; xi[k] = im[o + n - k]; }
          fftRec(P, n, 0, xr, xi, 0, 1, yr, yi, 0);
          for (let i = 0; i < n; i++) out[i] = yr[i];
        },
      };
    }
    AI.realFFT = realFFT;

    // ---------------------------------------------------------------------------------------------------------
    // Resampling: Kaiser-windowed sinc, polyphase (the models want 48 kHz, 16 kHz; Kokoro speaks at 24 kHz)
    // ---------------------------------------------------------------------------------------------------------
    function gcd(a, b) {
      a = Math.round(a);
      b = Math.round(b);
      while (b) { const t = a % b; a = b; b = t; }
      return a;
    }
    function besselI0(x) {
      let sum = 1;
      let term = 1;
      for (let k = 1; k < 60; k++) {
        term *= (x / (2 * k)) * (x / (2 * k));
        sum += term;
        if (term < 1e-12 * sum) break;
      }
      return sum;
    }
    const resampleTables = {};
    AI.resample = function resample(x, from, to) {
      from = Math.round(from);
      to = Math.round(to);
      if (from === to) return Float32Array.from(x);
      const g = gcd(from, to);
      const L = to / g;           // output j sits at input position j * M / L
      const M = from / g;
      const fc = Math.min(1, to / from) * 0.95;
      const K = Math.ceil(24 / fc);
      const taps = 2 * K;
      const key = from + '>' + to;
      let table = resampleTables[key];
      if (!table) {
        const beta = 8.6;
        const i0b = besselI0(beta);
        table = new Float32Array(L * taps);
        for (let ph = 0; ph < L; ph++) {
          const frac = ph / L;
          let sum = 0;
          for (let u = 0; u < taps; u++) {
            const t = frac + (K - 1 - u);
            const a = t / K;
            const w = Math.abs(a) >= 1 ? 0 : besselI0(beta * Math.sqrt(1 - a * a)) / i0b;
            const xx = fc * t;
            const sinc = Math.abs(xx) < 1e-9 ? 1 : Math.sin(Math.PI * xx) / (Math.PI * xx);
            const v = fc * sinc * w;
            table[ph * taps + u] = v;
            sum += v;
          }
          if (sum !== 0) for (let u = 0; u < taps; u++) table[ph * taps + u] /= sum;
        }
        resampleTables[key] = table;
      }
      const n = Math.floor((x.length * L) / M);
      const out = new Float32Array(n);
      const len = x.length;
      for (let j = 0; j < n; j++) {
        const num = j * M;
        const i0 = Math.floor(num / L);
        const row = (num - i0 * L) * taps;
        const base = i0 - K + 1;
        let acc = 0;
        if (base >= 0 && base + taps <= len) {
          for (let u = 0; u < taps; u++) acc += x[base + u] * table[row + u];
        } else {
          for (let u = 0; u < taps; u++) {
            const k = base + u;
            if (k >= 0 && k < len) acc += x[k] * table[row + u];
          }
        }
        out[j] = acc;
      }
      return out;
    };

    // ---------------------------------------------------------------------------------------------------------
    // DeepFilterNet3 (AI cleanup). The ONNX graphs are the encoder and the two decoders; everything around them is
    // here, as libDF (the authors' Rust code) and df/enhance.py do it: a 48 kHz STFT (960-point Vorbis window, hop
    // 480), ERB band energies and normalized low bins as features, then the ERB gains on every bin and the deep
    // filter (5 frames, 2 ahead) on the low 96 bins, and the inverse STFT.
    // ---------------------------------------------------------------------------------------------------------
    const DFN = {};
    AI.dfn = DFN;

    // config.ini -> the numbers the processing needs
    DFN.config = function config(ini) {
      const v = {};
      let section = '';
      String(ini || '').split(/\r?\n/).forEach(function (line) {
        const sec = /^\s*\[([^\]]+)\]/.exec(line);
        if (sec) { section = sec[1].trim(); return; }
        const kv = /^\s*([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
        if (kv && (section === 'df' || section === 'deepfilternet')) v[kv[1]] = kv[2];
      });
      const num = function (k, d) { const x = Number(v[k]); return Number.isFinite(x) ? x : d; };
      return {
        sr: num('sr', 48000),
        fftSize: num('fft_size', 960),
        hopSize: num('hop_size', 480),
        nbErb: num('nb_erb', 32),
        nbDf: num('nb_df', 96),
        normTau: num('norm_tau', 1),
        minNbErbFreqs: num('min_nb_erb_freqs', 2),
        dfOrder: num('df_order', 5),
        dfLookahead: num('df_lookahead', 2),
        convLookahead: num('conv_lookahead', 2),
      };
    };

    // Bins per ERB band (libDF erb_fb), in f32 as libDF computes it
    DFN.erbWidths = function erbWidths(sr, fftSize, nbBands, minNbFreqs) {
      const f32 = Math.fround;
      const freq2erb = function (f) { return f32(9.265 * Math.log1p(f32(f / f32(24.7 * 9.265)))); };
      const erb2freq = function (e) { return f32(f32(24.7 * 9.265) * f32(Math.exp(f32(e / 9.265)) - 1)); };
      const nyq = Math.floor(sr / 2);
      const freqWidth = f32(sr / fftSize);
      const erbLow = freq2erb(0);
      const erbHigh = freq2erb(nyq);
      const step = f32(f32(erbHigh - erbLow) / nbBands);
      const erb = new Array(nbBands).fill(0);
      let prevFreq = 0;
      let freqOver = 0;
      for (let i = 1; i <= nbBands; i++) {
        const f = erb2freq(f32(erbLow + f32(i * step)));
        const fb = Math.round(f32(f / freqWidth));
        let nb = fb - prevFreq - freqOver;
        if (nb < minNbFreqs) {
          freqOver = minNbFreqs - nb;
          nb = minNbFreqs;
        } else {
          freqOver = 0;
        }
        erb[i - 1] = nb;
        prevFreq = fb;
      }
      erb[nbBands - 1] += 1;
      const tooLarge = erb.reduce(function (a, b) { return a + b; }, 0) - (fftSize / 2 + 1);
      if (tooLarge > 0) erb[nbBands - 1] -= tooLarge;
      return erb;
    };

    // Smoothing of the running feature normalization (libDF calc_norm_alpha): 0.99 for 10 ms hops and tau 1 s
    DFN.normAlpha = function normAlpha(sr, hop, tau) {
      const alpha = Math.exp(-(hop / sr) / tau);
      let a = 1;
      let precision = 3;
      while (a >= 1) {
        const p = Math.pow(10, precision);
        a = Math.round(alpha * p) / p;
        precision++;
      }
      return a;
    };

    DFN.vorbis = function vorbis(n) {
      const w = new Float64Array(n);
      const h = n / 2;
      for (let i = 0; i < n; i++) {
        const s = Math.sin((0.5 * Math.PI * (i + 0.5)) / h);
        w[i] = Math.sin(0.5 * Math.PI * s * s);
      }
      return w;
    };

    // STFT of a 48 kHz signal, padded at the end by one window (taken off again in synthesize)
    DFN.analyze = function analyze(x, cfg) {
      const N = cfg.fftSize;
      const H = cfg.hopSize;
      const F = N / 2 + 1;
      const total = x.length + N;
      const T = Math.ceil(total / H);
      const win = DFN.vorbis(N);
      const wnorm = 1 / ((N * N) / (2 * H));
      const fft = realFFT(N);
      const re = new Float32Array(T * F);
      const im = new Float32Array(T * F);
      const frame = new Float64Array(N);
      const fr = new Float64Array(F);
      const fi = new Float64Array(F);
      const O = N - H;
      const mem = new Float64Array(O);
      const cur = new Float64Array(H);
      for (let t = 0; t < T; t++) {
        for (let i = 0; i < H; i++) {
          const s = t * H + i;
          cur[i] = s < x.length ? x[s] : 0;
        }
        for (let i = 0; i < O; i++) frame[i] = mem[i] * win[i];
        for (let i = 0; i < H; i++) frame[O + i] = cur[i] * win[O + i];
        // the last O samples of [mem, cur] are the next frame's start
        if (O > H) {
          mem.copyWithin(0, H);
          for (let i = 0; i < H; i++) mem[O - H + i] = cur[i];
        } else {
          for (let i = 0; i < O; i++) mem[i] = cur[H - O + i];
        }
        fft.forward(frame, fr, fi);
        const off = t * F;
        for (let k = 0; k < F; k++) {
          re[off + k] = fr[k] * wnorm;
          im[off + k] = fi[k] * wnorm;
        }
      }
      return { T: T, F: F, re: re, im: im, length: x.length };
    };

    // The model's inputs: ERB energies (dB, mean-normalized, / 40) and the low bins normalized to unit level, with
    // the conv lookahead (features of frame t + L at t)
    DFN.features = function features(spec, cfg) {
      const T = spec.T;
      const F = spec.F;
      const nbErb = cfg.nbErb;
      const nbDf = cfg.nbDf;
      const widths = DFN.erbWidths(cfg.sr, cfg.fftSize, nbErb, cfg.minNbErbFreqs);
      const alpha = DFN.normAlpha(cfg.sr, cfg.hopSize, cfg.normTau);
      const erb = new Float32Array(T * nbErb);
      const cplx = new Float32Array(2 * T * nbDf);
      const meanState = new Float64Array(nbErb);
      const unitState = new Float64Array(nbDf);
      for (let b = 0; b < nbErb; b++) meanState[b] = -60 + (b * (-90 + 60)) / (nbErb - 1);
      for (let f = 0; f < nbDf; f++) unitState[f] = 0.001 + (f * (0.0001 - 0.001)) / (nbDf - 1);
      const L = Math.max(0, cfg.convLookahead | 0);
      for (let t = 0; t < T; t++) {
        const off = t * F;
        const dst = t - L;
        let bin = 0;
        for (let b = 0; b < nbErb; b++) {
          let acc = 0;
          for (let j = 0; j < widths[b]; j++) {
            const r = spec.re[off + bin + j];
            const i = spec.im[off + bin + j];
            acc += r * r + i * i;
          }
          bin += widths[b];
          const db = 10 * Math.log10(acc / widths[b] + 1e-10);
          meanState[b] = db * (1 - alpha) + meanState[b] * alpha;
          if (dst >= 0) erb[dst * nbErb + b] = (db - meanState[b]) / 40;
        }
        for (let f = 0; f < nbDf; f++) {
          const r = spec.re[off + f];
          const i = spec.im[off + f];
          unitState[f] = Math.sqrt(r * r + i * i) * (1 - alpha) + unitState[f] * alpha;
          if (dst >= 0) {
            const d = Math.sqrt(unitState[f]);
            cplx[dst * nbDf + f] = r / d;
            cplx[(T + dst) * nbDf + f] = i / d;
          }
        }
      }
      return { erb: erb, cplx: cplx, T: T, widths: widths };
    };

    // Frame ranges for running the model in pieces: [from, to) is kept, start..from only warms its state up
    DFN.chunks = function chunks(T, size, warm) {
      const out = [];
      for (let from = 0; from < T; from += size) {
        out.push({ start: Math.max(0, from - warm), from: from, to: Math.min(T, from + size) });
      }
      return out;
    };

    // The enhanced spectrum: ERB gains on every bin, the deep filter on the low bins (from the unmasked
    // spectrum, frames t - (order - 1 - lookahead) .. t + lookahead), and the attenuation limit `lim` (0: all the
    // model takes out; 10^(-dB / 20): keep that much of the original)
    DFN.apply = function apply(spec, mask, coefs, cfg, widths, lim) {
      const T = spec.T;
      const F = spec.F;
      const nbErb = cfg.nbErb;
      const nbDf = cfg.nbDf;
      const order = cfg.dfOrder;
      const la = cfg.dfLookahead;
      const re = new Float32Array(T * F);
      const im = new Float32Array(T * F);
      const bandOf = new Int32Array(F);
      let bin = 0;
      for (let b = 0; b < widths.length; b++) for (let j = 0; j < widths[b]; j++) bandOf[bin++] = b;
      const keep = Math.max(0, Math.min(1, lim || 0));
      for (let t = 0; t < T; t++) {
        const off = t * F;
        for (let f = nbDf; f < F; f++) {
          const g = mask[t * nbErb + bandOf[f]];
          re[off + f] = spec.re[off + f] * g;
          im[off + f] = spec.im[off + f] * g;
        }
        for (let f = 0; f < nbDf; f++) {
          let yr = 0;
          let yi = 0;
          const cOff = (t * nbDf + f) * order * 2;
          for (let n = 0; n < order; n++) {
            const tt = t - (order - 1 - la) + n;
            if (tt < 0 || tt >= T) continue;
            const xr = spec.re[tt * F + f];
            const xi = spec.im[tt * F + f];
            const cr = coefs[cOff + 2 * n];
            const ci = coefs[cOff + 2 * n + 1];
            yr += xr * cr - xi * ci;
            yi += xr * ci + xi * cr;
          }
          re[off + f] = yr;
          im[off + f] = yi;
        }
        if (keep > 0) {
          for (let f = 0; f < F; f++) {
            re[off + f] = spec.re[off + f] * keep + re[off + f] * (1 - keep);
            im[off + f] = spec.im[off + f] * keep + im[off + f] * (1 - keep);
          }
        }
      }
      return { T: T, F: F, re: re, im: im, length: spec.length };
    };

    // Inverse STFT (overlap-add with the same window), the analysis delay (window - hop) taken off
    DFN.synthesize = function synthesize(spec, cfg) {
      const N = cfg.fftSize;
      const H = cfg.hopSize;
      const T = spec.T;
      const F = spec.F;
      const win = DFN.vorbis(N);
      const fft = realFFT(N);
      const O = N - H;
      const out = new Float32Array(T * H);
      const mem = new Float64Array(O);
      const buf = new Float64Array(N);
      for (let t = 0; t < T; t++) {
        fft.inverse(spec.re, spec.im, buf, t * F);
        for (let i = 0; i < N; i++) buf[i] *= win[i];
        for (let i = 0; i < H; i++) out[t * H + i] = buf[i] + (i < O ? mem[i] : 0);
        if (O > H) {
          mem.copyWithin(0, H);
          for (let i = 0; i < O - H; i++) mem[i] += buf[H + i];
          for (let i = O - H; i < O; i++) mem[i] = buf[H + i];
        } else {
          for (let i = 0; i < O; i++) mem[i] = buf[H + i];
        }
      }
      const d = O;
      const n = spec.length;
      return out.slice(d, d + n);
    };

    // ---------------------------------------------------------------------------------------------------------
    // Whisper: log-mel features, byte-level BPE, the decoding rules (OpenAI's ApplyTimestampRules and token
    // suppression), and word timing from cross-attention (median filter + DTW, as OpenAI's timing.py)
    // ---------------------------------------------------------------------------------------------------------
    const W = {};
    AI.whisper = W;
    W.N_FFT = 400;
    W.HOP = 160;
    W.SR = 16000;
    W.N_SAMPLES = 480000;   // 30 s
    W.N_FRAMES = 3000;

    // Slaney mel filters (librosa / Hugging Face's WhisperFeatureExtractor): nMels rows of nFft / 2 + 1 weights
    W.melFilters = function melFilters(nMels, nFft, sr) {
      const fsp = 200 / 3;
      const minLogHz = 1000;
      const minLogMel = minLogHz / fsp;
      const logstep = Math.log(6.4) / 27;
      const hzToMel = function (f) { return f >= minLogHz ? minLogMel + Math.log(f / minLogHz) / logstep : f / fsp; };
      const melToHz = function (m) { return m >= minLogMel ? minLogHz * Math.exp(logstep * (m - minLogMel)) : fsp * m; };
      const nFreq = nFft / 2 + 1;
      const fftFreqs = new Float64Array(nFreq);
      for (let k = 0; k < nFreq; k++) fftFreqs[k] = (k * (sr / 2)) / (nFreq - 1);
      const melMax = hzToMel(sr / 2);
      const pts = new Float64Array(nMels + 2);
      for (let i = 0; i < nMels + 2; i++) pts[i] = melToHz((i * melMax) / (nMels + 1));
      const out = new Float32Array(nMels * nFreq);
      for (let m = 0; m < nMels; m++) {
        const enorm = 2 / (pts[m + 2] - pts[m]);
        for (let k = 0; k < nFreq; k++) {
          const lower = (fftFreqs[k] - pts[m]) / (pts[m + 1] - pts[m]);
          const upper = (pts[m + 2] - fftFreqs[k]) / (pts[m + 2] - pts[m + 1]);
          out[m * nFreq + k] = Math.max(0, Math.min(lower, upper)) * enorm;
        }
      }
      return out;
    };

    // Log-mel features of up to 30 s of 16 kHz audio (the rest silence): nMels x 3000, row-major, as the encoder takes
    W.logMel = function logMel(audio, nMels, filters) {
      const N_FFT = W.N_FFT;
      const HOP = W.HOP;
      const NS = W.N_SAMPLES;
      const FR = W.N_FRAMES;
      const nFreq = N_FFT / 2 + 1;
      const pad = N_FFT / 2;
      const len = Math.min(audio.length, NS);
      const x = new Float64Array(NS + 2 * pad);
      for (let i = 0; i < len; i++) x[pad + i] = audio[i];
      // reflect padding (centered frames)
      for (let i = 1; i <= pad; i++) {
        x[pad - i] = x[pad + i];
        x[pad + NS - 1 + i] = x[pad + NS - 1 - i];
      }
      const win = new Float64Array(N_FFT);
      for (let i = 0; i < N_FFT; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N_FFT);
      const fft = realFFT(N_FFT);
      const frame = new Float64Array(N_FFT);
      const re = new Float64Array(nFreq);
      const im = new Float64Array(nFreq);
      const power = new Float64Array(nFreq);
      const out = new Float32Array(nMels * FR);
      let max = -Infinity;
      for (let t = 0; t < FR; t++) {
        const o = t * HOP;
        let silent = true;
        for (let i = 0; i < N_FFT; i++) {
          const v = x[o + i];
          frame[i] = v * win[i];
          if (v !== 0) silent = false;
        }
        if (silent) {
          power.fill(0);
        } else {
          fft.forward(frame, re, im);
          for (let k = 0; k < nFreq; k++) power[k] = re[k] * re[k] + im[k] * im[k];
        }
        for (let m = 0; m < nMels; m++) {
          let acc = 0;
          const row = m * nFreq;
          for (let k = 0; k < nFreq; k++) acc += filters[row + k] * power[k];
          const v = Math.log10(Math.max(acc, 1e-10));
          out[m * FR + t] = v;
          if (v > max) max = v;
        }
      }
      const floor = max - 8;
      for (let i = 0; i < out.length; i++) out[i] = (Math.max(out[i], floor) + 4) / 4;
      return out;
    };

    // Byte-level BPE (GPT-2's, which Whisper uses): decode ids to text, encode text to ids (for a prompt), and
    // group tokens into words as OpenAI does (on spaces, or on whole characters for languages without spaces)
    W.tokenizer = function tokenizer(vocab, added, merges) {
      const bs = [];
      for (let b = 33; b <= 126; b++) bs.push(b);
      for (let b = 161; b <= 172; b++) bs.push(b);
      for (let b = 174; b <= 255; b++) bs.push(b);
      const cs = bs.slice();
      let extra = 0;
      for (let b = 0; b < 256; b++) {
        if (bs.indexOf(b) === -1) {
          bs.push(b);
          cs.push(256 + extra);
          extra++;
        }
      }
      const byteToChar = new Array(256);
      const charToByte = new Map();
      for (let i = 0; i < bs.length; i++) {
        byteToChar[bs[i]] = String.fromCharCode(cs[i]);
        charToByte.set(String.fromCharCode(cs[i]), bs[i]);
      }
      const idToToken = [];
      Object.keys(vocab).forEach(function (k) { idToToken[vocab[k]] = k; });
      Object.keys(added || {}).forEach(function (k) { idToToken[added[k]] = k; });
      const specialFrom = Object.keys(added || {}).reduce(function (m, k) { return Math.min(m, added[k]); }, Infinity);
      const utf8 = new TextDecoder('utf-8');
      const enc = new TextEncoder();
      function bytesOf(ids) {
        const out = [];
        for (let i = 0; i < ids.length; i++) {
          const id = ids[i];
          if (id >= specialFrom) continue;
          const tok = idToToken[id];
          if (tok === undefined) continue;
          for (const ch of tok) {
            const b = charToByte.get(ch);
            if (b !== undefined) out.push(b);
          }
        }
        return new Uint8Array(out);
      }
      function decode(ids) { return utf8.decode(bytesOf(ids)); }
      let ranks = null;
      function bpe(word) {
        if (!ranks) {
          ranks = new Map();
          (merges || []).forEach(function (m, i) { ranks.set(Array.isArray(m) ? m.join(' ') : m, i); });
        }
        const parts = Array.from(word);
        while (parts.length > 1) {
          let best = -1;
          let bestRank = Infinity;
          for (let i = 0; i < parts.length - 1; i++) {
            const r = ranks.get(parts[i] + ' ' + parts[i + 1]);
            if (r !== undefined && r < bestRank) { bestRank = r; best = i; }
          }
          if (best < 0) break;
          parts.splice(best, 2, parts[best] + parts[best + 1]);
        }
        return parts;
      }
      const pre = /'s|'t|'re|'ve|'m|'ll|'d| ?\p{L}+| ?\p{N}+| ?[^\s\p{L}\p{N}]+|\s+(?!\S)|\s+/gu;
      function encode(text) {
        const ids = [];
        const pieces = String(text).match(pre) || [];
        for (let p = 0; p < pieces.length; p++) {
          const bytes = enc.encode(pieces[p]);
          let s = '';
          for (let i = 0; i < bytes.length; i++) s += byteToChar[bytes[i]];
          const toks = bpe(s);
          for (let i = 0; i < toks.length; i++) if (vocab[toks[i]] !== undefined) ids.push(vocab[toks[i]]);
        }
        return ids;
      }
      // OpenAI split_tokens_on_unicode: the shortest runs of tokens that decode to whole characters
      function splitUnicode(ids) {
        const words = [];
        const groups = [];
        let current = [];
        for (let i = 0; i < ids.length; i++) {
          current.push(ids[i]);
          const text = decode(current);
          if (text.indexOf('�') === -1 || ids[i] >= specialFrom) {
            words.push(text);
            groups.push(current);
            current = [];
          }
        }
        if (current.length) { words.push(decode(current)); groups.push(current); }
        return { words: words, groups: groups };
      }
      const PUNCT = '!"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~';
      // OpenAI split_tokens_on_spaces (languages without spaces: whole characters)
      function splitWords(ids, noSpaces) {
        const u = splitUnicode(ids);
        if (noSpaces) return u;
        const words = [];
        const groups = [];
        for (let i = 0; i < u.words.length; i++) {
          const sub = u.words[i];
          const special = u.groups[i][0] >= specialFrom;
          const withSpace = sub.charAt(0) === ' ';
          const trimmed = sub.trim();
          const punctuation = trimmed.length > 0 && Array.from(trimmed).every(function (ch) { return PUNCT.indexOf(ch) !== -1; });
          if (special || withSpace || punctuation || words.length === 0) {
            words.push(sub);
            groups.push(u.groups[i].slice());
          } else {
            words[words.length - 1] += sub;
            groups[groups.length - 1] = groups[groups.length - 1].concat(u.groups[i]);
          }
        }
        return { words: words, groups: groups };
      }
      return { decode: decode, encode: encode, splitWords: splitWords, token: function (id) { return idToToken[id]; }, specialFrom: specialFrom };
    };

    // Languages written without spaces between words (word timing splits them on characters)
    W.NO_SPACE_LANGS = ['zh', 'ja', 'th', 'lo', 'my', 'yue'];

    // The token ids decoding needs, from generation_config.json and added_tokens.json
    W.specialTokens = function specialTokens(gen, added) {
      const eot = gen.eos_token_id;
      const tsBegin = added['<|0.00|>'];
      return {
        eot: eot,
        sot: gen.decoder_start_token_id,
        prev: gen.prev_sot_token_id,
        transcribe: gen.task_to_id.transcribe,
        noTimestamps: gen.no_timestamps_token_id,
        noSpeech: added['<|nospeech|>'] !== undefined ? added['<|nospeech|>'] : added['<|nocaptions|>'],
        tsBegin: tsBegin,
        tsEnd: added['<|30.00|>'],
        suppress: (gen.suppress_tokens || []).slice(),
        beginSuppress: (gen.begin_suppress_tokens || []).slice(),
        maxInitialTs: gen.max_initial_timestamp_index !== undefined ? gen.max_initial_timestamp_index : 50,
        langToId: gen.lang_to_id || {},
        alignmentHeads: gen.alignment_heads || [],
      };
    };

    // OpenAI's logit filters for a step: suppressed tokens, special tokens other than the end and timestamps, the
    // timestamp rules (pairs, never going back, an early first timestamp, a timestamp when they are likelier than any
    // word). `sampled`: the tokens sampled after the prompt so far. Changes `logits` in place.
    W.applyRules = function applyRules(logits, sampled, tk) {
      const NEG = -Infinity;
      for (let i = 0; i < tk.suppress.length; i++) logits[tk.suppress[i]] = NEG;
      for (let id = tk.eot + 1; id < tk.tsBegin; id++) logits[id] = NEG;
      if (sampled.length === 0) for (let i = 0; i < tk.beginSuppress.length; i++) logits[tk.beginSuppress[i]] = NEG;
      const n = sampled.length;
      const last = n >= 1 && sampled[n - 1] >= tk.tsBegin;
      const penultimate = n < 2 || sampled[n - 2] >= tk.tsBegin;
      if (last) {
        if (penultimate) {
          for (let id = tk.tsBegin; id < logits.length; id++) logits[id] = NEG;
        } else {
          for (let id = 0; id < tk.eot; id++) logits[id] = NEG;
        }
      }
      let lastTs = -1;
      for (let i = n - 1; i >= 0; i--) if (sampled[i] >= tk.tsBegin) { lastTs = sampled[i]; break; }
      if (lastTs >= 0) {
        const upTo = last && !penultimate ? lastTs : lastTs + 1;
        for (let id = tk.tsBegin; id < upTo; id++) logits[id] = NEG;
      }
      if (n === 0) {
        for (let id = 0; id < tk.tsBegin; id++) logits[id] = NEG;
        const lastAllowed = tk.tsBegin + tk.maxInitialTs;
        for (let id = lastAllowed + 1; id < logits.length; id++) logits[id] = NEG;
      }
      // a timestamp when the timestamps together are likelier than any single text token
      let max = NEG;
      for (let i = 0; i < logits.length; i++) if (logits[i] > max) max = logits[i];
      if (max === NEG) return logits;
      let sumAll = 0;
      for (let i = 0; i < logits.length; i++) if (logits[i] !== NEG) sumAll += Math.exp(logits[i] - max);
      const logZ = max + Math.log(sumAll);
      let tsSum = 0;
      for (let id = tk.tsBegin; id < logits.length; id++) if (logits[id] !== NEG) tsSum += Math.exp(logits[id] - max);
      const tsLogprob = tsSum > 0 ? max + Math.log(tsSum) - logZ : NEG;
      let maxText = NEG;
      for (let id = 0; id < tk.tsBegin; id++) if (logits[id] > maxText) maxText = logits[id];
      if (tsLogprob > maxText - logZ) for (let id = 0; id < tk.tsBegin; id++) logits[id] = NEG;
      return logits;
    };

    // log-softmax value of `id`, and the argmax (greedy) or a sample at `temperature` (rand: () => [0, 1))
    W.pick = function pick(logits, temperature, rand) {
      let max = -Infinity;
      let arg = 0;
      for (let i = 0; i < logits.length; i++) if (logits[i] > max) { max = logits[i]; arg = i; }
      let sum = 0;
      for (let i = 0; i < logits.length; i++) if (logits[i] !== -Infinity) sum += Math.exp(logits[i] - max);
      const logZ = max + Math.log(sum);
      let id = arg;
      if (temperature > 0 && rand) {
        let z = 0;
        const t = temperature;
        for (let i = 0; i < logits.length; i++) if (logits[i] !== -Infinity) z += Math.exp((logits[i] - max) / t);
        let u = rand() * z;
        for (let i = 0; i < logits.length; i++) {
          if (logits[i] === -Infinity) continue;
          u -= Math.exp((logits[i] - max) / t);
          if (u <= 0) { id = i; break; }
        }
      }
      return { id: id, logprob: logits[id] - logZ };
    };

    // Probability of `id` among all logits (no-speech probability at the start-of-transcript position)
    W.probOf = function probOf(logits, offset, size, id) {
      let max = -Infinity;
      for (let i = 0; i < size; i++) if (logits[offset + i] > max) max = logits[offset + i];
      let sum = 0;
      for (let i = 0; i < size; i++) sum += Math.exp(logits[offset + i] - max);
      return Math.exp(logits[offset + id] - max) / sum;
    };

    // OpenAI's long-form step: the segments of a decoded 30 s window and how far to move on (in 10 ms mel frames).
    // tokens: sampled tokens (end token removed); offset: the window's start (s); size: mel frames of real audio
    W.windowSegments = function windowSegments(tokens, tk, offset, size) {
      const isTs = tokens.map(function (t) { return t >= tk.tsBegin; });
      const n = tokens.length;
      const singleEnding = n >= 2 && !isTs[n - 2] && isTs[n - 1];
      const consecutive = [];
      for (let i = 1; i < n; i++) if (isTs[i - 1] && isTs[i]) consecutive.push(i);
      const segments = [];
      let seek = size;
      if (consecutive.length > 0) {
        const slices = consecutive.slice();
        if (singleEnding) slices.push(n);
        let lastSlice = 0;
        for (let s = 0; s < slices.length; s++) {
          const part = tokens.slice(lastSlice, slices[s]);
          const start = (part[0] - tk.tsBegin) * 0.02;
          const end = (part[part.length - 1] - tk.tsBegin) * 0.02;
          segments.push({ start: offset + start, end: offset + end, tokens: part.filter(function (t) { return t < tk.tsBegin; }) });
          lastSlice = slices[s];
        }
        if (!singleEnding) seek = (tokens[lastSlice - 1] - tk.tsBegin) * 2;
      } else {
        let dur = (size * W.HOP) / W.SR;
        const ts = tokens.filter(function (t) { return t >= tk.tsBegin; });
        if (ts.length && ts[ts.length - 1] !== tk.tsBegin) dur = (ts[ts.length - 1] - tk.tsBegin) * 0.02;
        segments.push({ start: offset, end: offset + dur, tokens: tokens.filter(function (t) { return t < tk.tsBegin; }) });
      }
      return { segments: segments.filter(function (s) { return s.tokens.length > 0 && s.end > s.start; }), seek: Math.max(1, Math.round(seek)) };
    };

    // Dynamic time warping over a cost matrix (rows x cols, row-major): the path's row and column indices
    W.dtw = function dtw(x, N, M) {
      const cost = new Float64Array((N + 1) * (M + 1)).fill(Infinity);
      const trace = new Int8Array((N + 1) * (M + 1)).fill(-1);
      const w = M + 1;
      cost[0] = 0;
      for (let j = 1; j <= M; j++) {
        for (let i = 1; i <= N; i++) {
          const c0 = cost[(i - 1) * w + j - 1];
          const c1 = cost[(i - 1) * w + j];
          const c2 = cost[i * w + j - 1];
          let c;
          let t;
          if (c0 < c1 && c0 < c2) { c = c0; t = 0; } else if (c1 < c0 && c1 < c2) { c = c1; t = 1; } else { c = c2; t = 2; }
          cost[i * w + j] = x[(i - 1) * M + j - 1] + c;
          trace[i * w + j] = t;
        }
      }
      for (let j = 0; j <= M; j++) trace[j] = 2;
      for (let i = 0; i <= N; i++) trace[i * w] = 1;
      let i = N;
      let j = M;
      const rows = [];
      const cols = [];
      while (i > 0 || j > 0) {
        rows.push(i - 1);
        cols.push(j - 1);
        const t = trace[i * w + j];
        if (t === 0) { i--; j--; } else if (t === 1) { i--; } else if (t === 2) { j--; } else { throw new Error('DTW trace'); }
      }
      rows.reverse();
      cols.reverse();
      return { rows: rows, cols: cols };
    };

    // Median filter along each row (reflect padding), as Hugging Face's _median_filter
    W.medianFilter = function medianFilter(x, rows, cols, width) {
      const pad = Math.floor(width / 2);
      if (cols <= pad) return x;
      const out = new Float32Array(x.length);
      const win = new Float64Array(width);
      for (let r = 0; r < rows; r++) {
        const o = r * cols;
        for (let c = 0; c < cols; c++) {
          for (let k = 0; k < width; k++) {
            let idx = c - pad + k;
            if (idx < 0) idx = -idx;
            if (idx >= cols) idx = 2 * (cols - 1) - idx;
            win[k] = x[o + idx];
          }
          win.sort();
          out[o + c] = win[pad];
        }
      }
      return out;
    };

    // Word start / end times (s from the window start) from the alignment heads' cross-attention.
    // heads: one Float32Array per head, tokens x 1500 (all rows of the alignment pass: start-of-transcript, language,
    // task, no-timestamps, the text tokens, the end token); nFrames: encoder frames that hold audio (20 ms each);
    // groups: the text tokens per word (splitWords). As OpenAI's find_alignment.
    W.wordTimes = function wordTimes(heads, rows, cols, nFrames, groups, medianWidth, sotLen) {
      const F = Math.max(1, Math.min(cols, nFrames));
      const avg = new Float32Array(rows * F);
      for (let h = 0; h < heads.length; h++) {
        const m = new Float32Array(rows * F);
        for (let r = 0; r < rows; r++) for (let c = 0; c < F; c++) m[r * F + c] = heads[h][r * cols + c];
        // standardize each frame over the tokens
        for (let c = 0; c < F; c++) {
          let mean = 0;
          for (let r = 0; r < rows; r++) mean += m[r * F + c];
          mean /= rows;
          let v = 0;
          for (let r = 0; r < rows; r++) { const d = m[r * F + c] - mean; v += d * d; }
          const sd = Math.sqrt(v / rows) || 1;
          for (let r = 0; r < rows; r++) m[r * F + c] = (m[r * F + c] - mean) / sd;
        }
        const f = W.medianFilter(m, rows, F, medianWidth || 7);
        for (let i = 0; i < f.length; i++) avg[i] += f[i] / heads.length;
      }
      // rows sotLen .. rows - 1 (the no-timestamps row and the text tokens; not the end token)
      const first = sotLen;
      const n = rows - 1 - first;
      const cost = new Float32Array(n * F);
      for (let r = 0; r < n; r++) for (let c = 0; c < F; c++) cost[r * F + c] = -avg[(first + r) * F + c];
      const path = W.dtw(cost, n, F);
      const jumps = [];
      for (let k = 0; k < path.rows.length; k++) if (k === 0 || path.rows[k] !== path.rows[k - 1]) jumps.push(path.cols[k] * 0.02);
      const out = [];
      let b = 0;
      for (let w = 0; w < groups.length; w++) {
        const e = b + groups[w].length;
        const start = jumps[Math.min(b, jumps.length - 1)];
        const end = jumps[Math.min(e, jumps.length - 1)];
        out.push({ start: start, end: Math.max(start, end) });
        b = e;
      }
      return out;
    };

    // OpenAI's merge_punctuations: opening marks join the next word, closing marks the previous one
    W.mergePunctuation = function mergePunctuation(words) {
      const prepend = '"\'“¿([{-';
      const append = '"\'.。,，!！?？:：”)]}、';
      const out = words.map(function (w) { return Object.assign({}, w); });
      for (let i = out.length - 2; i >= 0; i--) {
        const w = out[i];
        const t = w.text.trim();
        if (w.text.charAt(0) === ' ' && t.length && prepend.indexOf(t) !== -1) {
          out[i + 1].text = w.text + out[i + 1].text;
          out[i + 1].start = Math.min(w.start, out[i + 1].start);
          out[i + 1].tokens = (w.tokens || []).concat(out[i + 1].tokens || []);
          out.splice(i, 1);
        }
      }
      for (let i = 1; i < out.length; i++) {
        const w = out[i];
        const t = w.text;
        if (t.length && t.charAt(0) !== ' ' && append.indexOf(t.trim()) !== -1 && t.trim().length > 0) {
          const prev = out[i - 1];
          prev.text += w.text;
          prev.end = Math.max(prev.end, w.end);
          prev.tokens = (prev.tokens || []).concat(w.tokens || []);
          out.splice(i, 1);
          i--;
        }
      }
      return out;
    };

    // Runaway output (a loop of the same words): worth decoding again at a higher temperature
    W.looksRepetitive = function looksRepetitive(text) {
      const words = String(text).toLowerCase().split(/\s+/).filter(Boolean);
      if (words.length < 8) return false;
      for (let n = 1; n <= 6; n++) {
        let run = 1;
        for (let i = n; i + n <= words.length; i += n) {
          const same = words.slice(i, i + n).join(' ') === words.slice(i - n, i).join(' ');
          run = same ? run + 1 : 1;
          if (run >= (n === 1 ? 6 : 4)) return true;
        }
      }
      return false;
    };

    // ---------------------------------------------------------------------------------------------------------
    // English pronunciation for Kokoro: number and symbol words, the misaki dictionaries (gold, then silver,
    // with misaki's -s / -ed / -ing rules), the g2p_en network for words the dictionaries lack, Kokoro's phoneme ids
    // ---------------------------------------------------------------------------------------------------------
    const S = {};
    AI.speech = S;

    const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
      'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
    const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
    function under1000(n) {
      const parts = [];
      if (n >= 100) {
        parts.push(ONES[Math.floor(n / 100)] + ' hundred');
        n %= 100;
      }
      if (n >= 20) parts.push(TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : ''));
      else if (n > 0 || !parts.length) parts.push(ONES[n]);
      return parts.join(' ');
    }
    S.numberWords = function numberWords(n) {
      n = Math.floor(Math.abs(n));
      if (n === 0) return 'zero';
      const scales = [[1e12, 'trillion'], [1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']];
      const parts = [];
      for (let i = 0; i < scales.length; i++) {
        if (n >= scales[i][0]) {
          parts.push(under1000(Math.floor(n / scales[i][0])) + ' ' + scales[i][1]);
          n %= scales[i][0];
        }
      }
      if (n > 0) parts.push(under1000(n));
      return parts.join(' ');
    };
    function yearWords(y) {
      if (y >= 2000 && y < 2010) return y === 2000 ? 'two thousand' : 'two thousand ' + ONES[y - 2000];
      const hi = Math.floor(y / 100);
      const lo = y % 100;
      if (lo === 0) return under1000(hi) + ' hundred';
      return under1000(hi) + ' ' + (lo < 10 ? 'oh ' + ONES[lo] : under1000(lo));
    }
    const ORD = { one: 'first', two: 'second', three: 'third', five: 'fifth', eight: 'eighth', nine: 'ninth', twelve: 'twelfth' };
    function ordinalWords(n) {
      const w = S.numberWords(n);
      const m = /([a-z]+)$/.exec(w);
      const last = m[1];
      let ord;
      if (ORD[last]) ord = ORD[last];
      else if (/y$/.test(last)) ord = last.replace(/y$/, 'ieth');
      else ord = last + 'th';
      return w.slice(0, w.length - last.length) + ord;
    }
    function decimalWords(s) {
      const parts = s.split('.');
      const whole = S.numberWords(Number(parts[0] || 0));
      return whole + ' point ' + parts[1].split('').map(function (d) { return ONES[Number(d)]; }).join(' ');
    }
    const ABBREV = { 'mr.': 'mister', 'mrs.': 'missus', 'ms.': 'miz', 'dr.': 'doctor', 'st.': 'saint', 'jr.': 'junior',
      'sr.': 'senior', 'vs.': 'versus', 'etc.': 'et cetera', 'e.g.': 'for example', 'i.e.': 'that is', 'prof.': 'professor',
      'approx.': 'approximately', 'no.': 'number', 'mt.': 'mount', 'ft.': 'feet', 'km.': 'kilometers' };
    const CURRENCY = { '$': ['dollar', 'dollars', 'cent', 'cents'], '£': ['pound', 'pounds', 'penny', 'pence'], '€': ['euro', 'euros', 'cent', 'cents'] };

    // Text a voice can read: numbers, money, times, percentages, ordinals, years and common abbreviations as words
    S.normalize = function normalize(text) {
      let t = String(text || '').replace(/\r\n?/g, '\n').replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim();
      t = t.replace(/\b(Mr|Mrs|Ms|Dr|St|Jr|Sr|vs|etc|Prof|approx|No|Mt|Ft|Km)\.(?=\s|$|,)/gi, function (m) { return ABBREV[m.toLowerCase()] || m; });
      t = t.replace(/\b(e\.g\.|i\.e\.)/gi, function (m) { return ABBREV[m.toLowerCase()]; });
      t = t.replace(/([$£€])(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?/g, function (m, sym, whole, cents) {
        const names = CURRENCY[sym];
        const w = Number(whole.replace(/,/g, ''));
        let s = S.numberWords(w) + ' ' + (w === 1 ? names[0] : names[1]);
        if (cents && Number(cents) > 0) {
          const c = Number(cents.length === 1 ? cents + '0' : cents);
          s += ' and ' + S.numberWords(c) + ' ' + (c === 1 ? names[2] : names[3]);
        }
        return s;
      });
      t = t.replace(/(\d+(?:\.\d+)?)\s?%/g, function (m, n) { return (n.indexOf('.') !== -1 ? decimalWords(n) : S.numberWords(Number(n))) + ' percent'; });
      t = t.replace(/\b(\d{1,2}):(\d{2})\b/g, function (m, h, mm) {
        const mi = Number(mm);
        return S.numberWords(Number(h)) + (mi === 0 ? " o'clock" : ' ' + (mi < 10 ? 'oh ' + ONES[mi] : S.numberWords(mi)));
      });
      t = t.replace(/\b(\d+)(st|nd|rd|th)\b/gi, function (m, n) { return ordinalWords(Number(n)); });
      // a bare four-digit number from 1100 to 2099 is read as a year ("1,250" with its comma is not)
      t = t.replace(/(^|[^\d,.])(1[1-9]\d\d|20\d\d)\b(?![.,]\d)/g, function (m, pre, y) { return pre + yearWords(Number(y)); });
      t = t.replace(/(\d),(?=\d{3}\b)/g, '$1');
      t = t.replace(/-?\d+\.\d+/g, function (m) { return (m.charAt(0) === '-' ? 'minus ' : '') + decimalWords(m.replace('-', '')); });
      t = t.replace(/(^|[\s(])-(\d)/g, '$1minus $2');
      t = t.replace(/\d+/g, function (m) { return S.numberWords(Number(m)); });
      t = t.replace(/&/g, ' and ').replace(/\+/g, ' plus ').replace(/=/g, ' equals ').replace(/@/g, ' at ').replace(/#/g, ' number ');
      return t.replace(/\s+/g, ' ').trim();
    };

    // Words and punctuation, in order: [{ word } | { punct }]
    S.tokens = function tokens(text) {
      const out = [];
      const re = /[A-Za-zÀ-ɏ]+(?:['’][A-Za-z]+)*(?:-[A-Za-z]+)*|[.,!?;:—…"“”()]|--|-/g;
      let m;
      while ((m = re.exec(text))) {
        const s = m[0];
        if (/^[A-Za-zÀ-ɏ]/.test(s)) out.push({ word: s });
        else if (s === '--') out.push({ punct: '—' });
        else if (s === '-') out.push({ punct: ' ' });
        else out.push({ punct: s });
      }
      return out;
    };

    const US_TAUS = 'AIOWYiuæɑəɛɪɹʊʌ';
    // A pronunciation dictionary (misaki's gold and silver JSON, US or GB) with misaki's suffix rules
    S.lexicon = function lexicon(gold, silver, british) {
      function entry(word) {
        let v = gold[word];
        if (v === undefined || v === null) v = silver ? silver[word] : undefined;
        if (v === undefined || v === null) return null;
        if (typeof v === 'object') {
          v = v.DEFAULT || v.None || Object.keys(v).map(function (k) { return v[k]; }).find(Boolean) || null;
        }
        return v || null;
      }
      function known(word) { return entry(word) !== null || entry(word.toLowerCase()) !== null; }
      function plain(word) {
        const lower = word.toLowerCase();
        return entry(word) || entry(lower) || entry(lower.charAt(0).toUpperCase() + lower.slice(1));
      }
      const iVowel = british ? 'ɪ' : 'ᵻ';
      function sfx(stem) {
        if (!stem) return null;
        const last = stem.charAt(stem.length - 1);
        if ('ptkfθ'.indexOf(last) !== -1) return stem + 's';
        if ('szʃʒʧʤ'.indexOf(last) !== -1) return stem + iVowel + 'z';
        return stem + 'z';
      }
      function ed(stem) {
        if (!stem) return null;
        const last = stem.charAt(stem.length - 1);
        if ('pkfθʃsʧ'.indexOf(last) !== -1) return stem + 't';
        if (last === 'd') return stem + iVowel + 'd';
        if (last !== 't') return stem + 'd';
        if (british || stem.length < 2) return stem + 'ɪd';
        if (US_TAUS.indexOf(stem.charAt(stem.length - 2)) !== -1) return stem.slice(0, -1) + 'ɾᵻd';
        return stem + 'ᵻd';
      }
      function ing(stem) {
        if (!stem) return null;
        if (!british && stem.length > 1 && stem.charAt(stem.length - 1) === 't' && US_TAUS.indexOf(stem.charAt(stem.length - 2)) !== -1) return stem.slice(0, -1) + 'ɾɪŋ';
        return stem + 'ɪŋ';
      }
      function lookup(word) {
        let p = plain(word);
        if (p) return p;
        const w = word.toLowerCase();
        if (/'s$/.test(w) && known(w.slice(0, -2))) return sfx(plain(w.slice(0, -2)));
        if (w.length >= 3 && /s$/.test(w)) {
          if (!/ss$/.test(w) && known(w.slice(0, -1))) return sfx(plain(w.slice(0, -1)));
          if (w.length > 4 && /es$/.test(w) && !/ies$/.test(w) && known(w.slice(0, -2))) return sfx(plain(w.slice(0, -2)));
          if (w.length > 4 && /ies$/.test(w) && known(w.slice(0, -3) + 'y')) return sfx(plain(w.slice(0, -3) + 'y'));
        }
        if (w.length >= 4 && /d$/.test(w)) {
          if (!/dd$/.test(w) && known(w.slice(0, -1))) return ed(plain(w.slice(0, -1)));
          if (w.length > 4 && /ed$/.test(w) && !/eed$/.test(w) && known(w.slice(0, -2))) return ed(plain(w.slice(0, -2)));
        }
        if (w.length >= 5 && /ing$/.test(w)) {
          if (w.length > 5 && known(w.slice(0, -3))) return ing(plain(w.slice(0, -3)));
          if (known(w.slice(0, -3) + 'e')) return ing(plain(w.slice(0, -3) + 'e'));
          if (w.length > 5 && /([bcdgklmnprstvxz])\1ing$|cking$/.test(w) && known(w.slice(0, -4))) return ing(plain(w.slice(0, -4)));
        }
        if (/-/.test(w)) {
          const parts = w.split('-').map(function (x) { return x ? lookup(x) : ''; });
          if (parts.every(function (x) { return x !== null; })) return parts.filter(Boolean).join(' ');
        }
        p = null;
        return p;
      }
      return { lookup: lookup, entry: entry };
    };

    // NumPy .npz (a zip of .npy files, stored): name -> { shape, data: Float32Array }
    S.npz = function npz(bytes) {
      const u8 = bytes instanceof Uint8Array ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength) : new Uint8Array(bytes);
      const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
      const out = {};
      let off = 0;
      while (off + 30 <= u8.length && dv.getUint32(off, true) === 0x04034b50) {
        const method = dv.getUint16(off + 8, true);
        const size = dv.getUint32(off + 18, true);
        const nl = dv.getUint16(off + 26, true);
        const xl = dv.getUint16(off + 28, true);
        let name = '';
        for (let i = 0; i < nl; i++) name += String.fromCharCode(u8[off + 30 + i]);
        const data = off + 30 + nl + xl;
        if (method !== 0) throw new Error('compressed .npz entries are not supported (' + name + ')');
        const hl = dv.getUint16(data + 8, true);
        let header = '';
        for (let i = 0; i < hl; i++) header += String.fromCharCode(u8[data + 10 + i]);
        if (!/'descr':\s*'<f4'/.test(header) || /'fortran_order':\s*True/.test(header)) throw new Error('unexpected .npy layout in ' + name);
        const shape = (/'shape':\s*\(([^)]*)\)/.exec(header)[1] || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean).map(Number);
        const count = shape.reduce(function (a, b) { return a * b; }, 1);
        const start = data + 10 + hl;
        const values = new Float32Array(count);
        new Uint8Array(values.buffer).set(u8.subarray(start, start + count * 4));
        out[name.replace(/\.npy$/, '')] = { shape: shape, data: values };
        off = data + size;
      }
      return out;
    };

    const G2P_GRAPHEMES = ['<pad>', '<unk>', '</s>'].concat('abcdefghijklmnopqrstuvwxyz'.split(''));
    const G2P_PHONEMES = ['<pad>', '<unk>', '<s>', '</s>', 'AA0', 'AA1', 'AA2', 'AE0', 'AE1', 'AE2', 'AH0', 'AH1', 'AH2', 'AO0',
      'AO1', 'AO2', 'AW0', 'AW1', 'AW2', 'AY0', 'AY1', 'AY2', 'B', 'CH', 'D', 'DH', 'EH0', 'EH1', 'EH2', 'ER0', 'ER1', 'ER2', 'EY0',
      'EY1', 'EY2', 'F', 'G', 'HH', 'IH0', 'IH1', 'IH2', 'IY0', 'IY1', 'IY2', 'JH', 'K', 'L', 'M', 'N', 'NG', 'OW0', 'OW1', 'OW2',
      'OY0', 'OY1', 'OY2', 'P', 'R', 'S', 'SH', 'T', 'TH', 'UH0', 'UH1', 'UH2', 'UW', 'UW0', 'UW1', 'UW2', 'V', 'W', 'Y', 'Z', 'ZH'];
    // g2p_en's sequence-to-sequence GRU (checkpoint20.npz) for words no dictionary has: letters -> ARPAbet
    S.g2pNet = function g2pNet(vars) {
      const get = function (k) { return vars[k].data; };
      const H = vars.enc_w_hh.shape[1];
      const E = vars.enc_emb.shape[1];
      const encEmb = get('enc_emb');
      const decEmb = get('dec_emb');
      const P = { enc: [get('enc_w_ih'), get('enc_w_hh'), get('enc_b_ih'), get('enc_b_hh')], dec: [get('dec_w_ih'), get('dec_w_hh'), get('dec_b_ih'), get('dec_b_hh')] };
      const fcW = get('fc_w');
      const fcB = get('fc_b');
      const nOut = vars.fc_b.shape[0];
      const gi = new Float64Array(3 * H);
      const gh = new Float64Array(3 * H);
      function cell(x, xOff, h, w) {
        const wih = w[0];
        const whh = w[1];
        const bih = w[2];
        const bhh = w[3];
        for (let r = 0; r < 3 * H; r++) {
          let a = bih[r];
          for (let k = 0; k < E; k++) a += wih[r * E + k] * x[xOff + k];
          gi[r] = a;
          let b = bhh[r];
          for (let k = 0; k < H; k++) b += whh[r * H + k] * h[k];
          gh[r] = b;
        }
        const next = new Float64Array(H);
        for (let k = 0; k < H; k++) {
          const r = 1 / (1 + Math.exp(-(gi[k] + gh[k])));
          const z = 1 / (1 + Math.exp(-(gi[H + k] + gh[H + k])));
          const n = Math.tanh(gi[2 * H + k] + r * gh[2 * H + k]);
          next[k] = (1 - z) * n + z * h[k];
        }
        return next;
      }
      function predict(word) {
        const chars = word.toLowerCase().split('').map(function (ch) { const i = G2P_GRAPHEMES.indexOf(ch); return i === -1 ? 1 : i; });
        chars.push(2);
        let h = new Float64Array(H);
        for (let t = 0; t < chars.length; t++) h = cell(encEmb, chars[t] * E, h, P.enc);
        let prev = 2;
        const out = [];
        for (let step = 0; step < 20; step++) {
          h = cell(decEmb, prev * E, h, P.dec);
          let best = 0;
          let bestV = -Infinity;
          for (let o = 0; o < nOut; o++) {
            let v = fcB[o];
            for (let k = 0; k < H; k++) v += fcW[o * H + k] * h[k];
            if (v > bestV) { bestV = v; best = o; }
          }
          if (best === 3) break;
          out.push(G2P_PHONEMES[best] || '<unk>');
          prev = best;
        }
        return out.filter(function (p) { return p.charAt(0) !== '<'; });
      }
      return { predict: predict };
    };

    // ARPAbet (with stress digits) -> misaki's phoneme letters (the dictionaries' style: the stress mark goes right
    // before its vowel)
    const ARPA_V_US = { AA: 'ɑ', AE: 'æ', AH: 'ʌ', AO: 'ɔ', AW: 'W', AY: 'I', EH: 'ɛ', ER: 'ɜɹ', EY: 'A', IH: 'ɪ', IY: 'i', OW: 'O', OY: 'Y', UH: 'ʊ', UW: 'u' };
    const ARPA_V_GB = { AA: 'ɑː', AE: 'æ', AH: 'ʌ', AO: 'ɔː', AW: 'W', AY: 'I', EH: 'ɛ', ER: 'ɜː', EY: 'A', IH: 'ɪ', IY: 'iː', OW: 'Q', OY: 'Y', UH: 'ʊ', UW: 'uː' };
    const ARPA_C = { B: 'b', CH: 'ʧ', D: 'd', DH: 'ð', F: 'f', G: 'ɡ', HH: 'h', JH: 'ʤ', K: 'k', L: 'l', M: 'm', N: 'n', NG: 'ŋ', P: 'p',
      R: 'ɹ', S: 's', SH: 'ʃ', T: 't', TH: 'θ', V: 'v', W: 'w', Y: 'j', Z: 'z', ZH: 'ʒ' };
    S.arpaToMisaki = function arpaToMisaki(arpa, british) {
      const V = british ? ARPA_V_GB : ARPA_V_US;
      let out = '';
      for (let i = 0; i < arpa.length; i++) {
        const m = /^([A-Z]+)([012])?$/.exec(arpa[i]);
        if (!m) continue;
        const base = m[1];
        const stress = m[2];
        if (V[base]) {
          let v = V[base];
          if (stress === '0' || stress === undefined) {
            if (base === 'AH') v = 'ə';
            else if (base === 'ER') v = british ? 'ə' : 'əɹ';
          }
          out += (stress === '1' ? 'ˈ' : stress === '2' ? 'ˌ' : '') + v;
        } else if (ARPA_C[base]) {
          out += ARPA_C[base];
        }
      }
      return out;
    };

    // Spelled-out letters (an unknown all-capitals word, or when nothing else works)
    const LETTERS_US = { a: 'ˈA', b: 'bˈi', c: 'sˈi', d: 'dˈi', e: 'ˈi', f: 'ˈɛf', g: 'ʤˈi', h: 'ˈAʧ', i: 'ˈI', j: 'ʤˈA', k: 'kˈA', l: 'ˈɛl', m: 'ˈɛm', n: 'ˈɛn',
      o: 'ˈO', p: 'pˈi', q: 'kjˈu', r: 'ˈɑɹ', s: 'ˈɛs', t: 'tˈi', u: 'jˈu', v: 'vˈi', w: 'dˈʌbᵊlju', x: 'ˈɛks', y: 'wˈI', z: 'zˈi' };
    function spell(word, british) {
      return word.toLowerCase().split('').map(function (ch) {
        const p = LETTERS_US[ch];
        if (!p) return '';
        return british ? p.replace(/O/g, 'Q').replace(/ɑɹ/g, 'ɑː').replace(/^zˈi$/, 'zˈɛd') : p;
      }).filter(Boolean).join(' ');
    }

    // Text -> Kokoro phonemes. ctx: { lex, net, british }
    S.phonemize = function phonemize(text, ctx) {
      const toks = S.tokens(S.normalize(text));
      const parts = [];
      for (let i = 0; i < toks.length; i++) {
        const t = toks[i];
        if (t.punct !== undefined) {
          if (t.punct === ' ') { parts.push({ space: true }); continue; }
          parts.push({ punct: t.punct });
          continue;
        }
        const w = t.word;
        const lower = w.toLowerCase();
        let ph = null;
        const next = toks.slice(i + 1).find(function (x) { return x.word; });
        if (lower === 'the') {
          ph = next && /^[aeiou]/i.test(next.word) ? 'ði' : 'ðə';
        } else if (lower === 'a' && next && (w === 'a' || i === 0 || (toks[i - 1] && toks[i - 1].punct))) {
          ph = 'ɐ';
        } else if (ctx.lex) {
          ph = ctx.lex.lookup(w);
        }
        if (!ph && /^[A-Z]{2,5}$/.test(w)) ph = spell(w, ctx.british);
        if (!ph && ctx.net) {
          const arpa = w.split(/['-]/).filter(Boolean).map(function (x) { return S.arpaToMisaki(ctx.net.predict(x), ctx.british); }).filter(Boolean);
          if (arpa.length) ph = arpa.join(' ');
        }
        if (!ph) ph = spell(w, ctx.british);
        parts.push({ word: ph });
      }
      let out = '';
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        if (p.word !== undefined) {
          if (out && !/[ (“"]$/.test(out)) out += ' ';
          out += p.word;
        } else if (p.space) {
          if (out && !/ $/.test(out)) out += ' ';
        } else if ('(“'.indexOf(p.punct) !== -1) {
          if (out && !/ $/.test(out)) out += ' ';
          out += p.punct;
        } else if (p.punct === '"') {
          const opening = !out || / $/.test(out) || (parts[i + 1] && parts[i + 1].word !== undefined && (i === 0 || parts[i - 1].word === undefined));
          if (opening && out && !/ $/.test(out)) out += ' ';
          out += p.punct;
        } else {
          out = out.replace(/ $/, '') + p.punct;
        }
      }
      return out.replace(/\s+/g, ' ').trim();
    };

    // Phonemes in pieces Kokoro can say at once (its context holds 510 symbols): at sentence ends, else at commas,
    // else at spaces
    S.chunks = function chunks(ph, max) {
      max = max || 400;
      const out = [];
      const sentences = ph.match(/[^.!?…]+[.!?…]*[”"]?\s*/g) || [];
      let cur = '';
      const flush = function () { if (cur.trim()) out.push(cur.trim()); cur = ''; };
      sentences.forEach(function (s) {
        if ((cur + s).length <= max) { cur += s; return; }
        flush();
        if (s.length <= max) { cur = s; return; }
        const bits = s.split(/(?<=[,;:—])\s*/);
        bits.forEach(function (b) {
          if ((cur + ' ' + b).length <= max) { cur = cur ? cur + ' ' + b : b; return; }
          flush();
          while (b.length > max) {
            let cut = b.lastIndexOf(' ', max);
            if (cut <= 0) cut = max;
            out.push(b.slice(0, cut).trim());
            b = b.slice(cut);
          }
          cur = b;
        });
      });
      flush();
      return out;
    };

    // Kokoro's input ids: the phonemes it knows, between two pad symbols ($ = 0)
    S.ids = function ids(ph, vocab) {
      const list = [0];
      for (const ch of ph) if (vocab[ch] !== undefined) list.push(vocab[ch]);
      list.push(0);
      const out = new BigInt64Array(list.length);
      for (let i = 0; i < list.length; i++) out[i] = BigInt(list[i]);
      return out;
    };

    // A voice file holds a style vector per input length (510 x 256): the one for this many phonemes
    S.style = function style(voice, nTokens) {
      const dim = 256;
      const rows = Math.floor(voice.length / dim);
      const idx = Math.max(0, Math.min(rows - 1, nTokens));
      return voice.slice(idx * dim, idx * dim + dim);
    };

    // ---------------------------------------------------------------------------------------------------------
    // Captions (SubRip .srt, WebVTT .vtt) from timed words
    // ---------------------------------------------------------------------------------------------------------
    const C = {};
    AI.captions = C;
    // Cues from words [{ text, start, end }] in time order: a new cue after a pause, a sentence end (once the cue has
    // some length), or when it would get too long; each cue in at most two lines
    C.cues = function cues(words, opts) {
      opts = opts || {};
      const maxChars = opts.maxChars || 84;
      const maxDur = opts.maxDur || 6;
      const pause = opts.pause || 0.7;
      const out = [];
      let cur = null;
      const flush = function () {
        if (cur && cur.words.length) out.push({ start: cur.start, end: cur.end, text: C.wrap(cur.words.join(' '), opts.lineChars || 42) });
        cur = null;
      };
      for (let i = 0; i < words.length; i++) {
        const w = words[i];
        const text = String(w.text || '').trim();
        if (!text) continue;
        if (cur) {
          const len = cur.words.join(' ').length + 1 + text.length;
          const gap = w.start - cur.end;
          const ended = /[.!?…]["”']?$/.test(cur.words[cur.words.length - 1]);
          if (gap > pause || len > maxChars || w.end - cur.start > maxDur || (ended && cur.words.join(' ').length > 24) || (w.speaker !== cur.speaker)) flush();
        }
        if (!cur) cur = { start: w.start, end: w.end, words: [], speaker: w.speaker };
        if (!cur.words.length && w.speaker) cur.words.push(w.speaker + ':');
        cur.words.push(text);
        cur.end = Math.max(cur.end, w.end);
      }
      flush();
      // a cue shows at least 0.6 s and never runs into the next one
      for (let i = 0; i < out.length; i++) {
        const next = out[i + 1];
        let end = Math.max(out[i].end, out[i].start + 0.6);
        if (next && end > next.start) end = Math.max(out[i].start + 0.05, next.start);
        out[i].end = end;
      }
      return out;
    };
    // Two balanced lines when the text is longer than one
    C.wrap = function wrap(text, lineChars) {
      if (text.length <= lineChars) return text;
      const mid = text.length / 2;
      let best = -1;
      for (let i = 0; i < text.length; i++) {
        if (text.charAt(i) !== ' ') continue;
        if (best === -1 || Math.abs(i - mid) < Math.abs(best - mid)) best = i;
      }
      return best === -1 ? text : text.slice(0, best) + '\n' + text.slice(best + 1);
    };
    C.time = function time(sec, sep) {
      const ms = Math.max(0, Math.round(sec * 1000));
      const h = Math.floor(ms / 3600000);
      const m = Math.floor((ms % 3600000) / 60000);
      const s = Math.floor((ms % 60000) / 1000);
      const r = ms % 1000;
      const two = function (n) { return (n < 10 ? '0' : '') + n; };
      return two(h) + ':' + two(m) + ':' + two(s) + sep + (r < 10 ? '00' : r < 100 ? '0' : '') + r;
    };
    C.srt = function srt(list) {
      return list.map(function (c, i) { return (i + 1) + '\n' + C.time(c.start, ',') + ' --> ' + C.time(c.end, ',') + '\n' + c.text + '\n'; }).join('\n');
    };
    C.vtt = function vtt(list) {
      return 'WEBVTT\n\n' + list.map(function (c) { return C.time(c.start, '.') + ' --> ' + C.time(c.end, '.') + '\n' + c.text + '\n'; }).join('\n');
    };

    return AI;
  }

  VFX.defineAI = defineAI;

  if (typeof module === 'object' && module.exports) {
    module.exports = VFX;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : window));
