(function (root) {
  'use strict';

  const VFX = (root.VFX = root.VFX || {});

  function defineDSP(DSP) {
    DSP.SR = 44100;

    // Seeded PRNG (mulberry32) -> returns () => [0, 1)
    DSP.rng = function rng(seed) {
      let a = (seed >>> 0) || 0x12345678;
      return function () {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    };

    // Cached radix-2 FFT tables by N
    const fftCache = new Map();
    function getFftTables(N) {
      let tab = fftCache.get(N);
      if (tab) return tab;
      if ((N & (N - 1)) !== 0 || N < 2) {
        throw new Error('FFT length must be a power of 2: ' + N);
      }
      const bits = Math.round(Math.log2(N));
      const rev = new Int32Array(N);
      for (let i = 0; i < N; i++) {
        let x = i;
        let r = 0;
        for (let b = 0; b < bits; b++) {
          r = (r << 1) | (x & 1);
          x >>= 1;
        }
        rev[i] = r;
      }
      const cos = new Float64Array(N);
      const sin = new Float64Array(N);
      for (let half = 1; half < N; half <<= 1) {
        const angleStep = -Math.PI / half;
        for (let k = 0; k < half; k++) {
          const a = angleStep * k;
          cos[half + k] = Math.cos(a);
          sin[half + k] = Math.sin(a);
        }
      }
      tab = { rev, cos, sin };
      fftCache.set(N, tab);
      return tab;
    }

    // In-place radix-2 Cooley-Tukey FFT
    DSP.fft = function fft(re, im) {
      const N = re.length;
      if (N <= 1) return;
      const { rev, cos, sin } = getFftTables(N);
      for (let i = 0; i < N; i++) {
        const j = rev[i];
        if (i < j) {
          const tr = re[i]; re[i] = re[j]; re[j] = tr;
          const ti = im[i]; im[i] = im[j]; im[j] = ti;
        }
      }
      for (let half = 1; half < N; half <<= 1) {
        const step = half << 1;
        for (let i = 0; i < N; i += step) {
          for (let k = 0; k < half; k++) {
            const wr = cos[half + k];
            const wi = sin[half + k];
            const j = i + k;
            const j2 = j + half;
            const tr = wr * re[j2] - wi * im[j2];
            const ti = wr * im[j2] + wi * re[j2];
            re[j2] = re[j] - tr;
            im[j2] = im[j] - ti;
            re[j] += tr;
            im[j] += ti;
          }
        }
      }
    };

    // In-place inverse FFT
    DSP.ifft = function ifft(re, im) {
      const N = re.length;
      if (N <= 1) return;
      for (let i = 0; i < N; i++) im[i] = -im[i];
      DSP.fft(re, im);
      const invN = 1 / N;
      for (let i = 0; i < N; i++) {
        re[i] *= invN;
        im[i] = -im[i] * invN;
      }
    };

    function computeRms(buf) {
      if (!buf || buf.length === 0) return 0;
      let sum = 0;
      for (let i = 0; i < buf.length; i++) {
        const v = buf[i];
        sum += v * v;
      }
      return Math.sqrt(sum / buf.length);
    }

    function makeHann(N) {
      const w = new Float64Array(N);
      for (let n = 0; n < N; n++) {
        w[n] = 0.5 * (1 - Math.cos((2 * Math.PI * n) / N));
      }
      return w;
    }

    // Pitch track of a voice: f0 in Hz (0 = unvoiced) every `hop` input samples, frame i centred at
    // offset + i * hop. Normalized autocorrelation (divided by the window's own autocorrelation) of a copy
    // decimated to ~11 kHz, 60-500 Hz, 46 ms frames; the shortest lag within 12% of the best peak wins (no
    // octave-down errors); quiet frames and jumps of more than an octave are dropped; 5-frame median.
    // median: median f0 of the voiced frames (0 when fewer than 5 are voiced).
    // Mains hum in a recording: 50 or 60 Hz when that line stands well above its neighbours (a pure tone, not
    // the voice's broad low end); 0 when there is none. Goertzel power over the whole signal.
    function detectHum(x, sr) {
      const blockSize = Math.round(sr * 0.5);
      const n = Math.min(x.length, Math.round(sr * 20));
      const off = Math.floor((x.length - n) / 2);
      const numBlocks = Math.floor(n / blockSize);
      if (numBlocks < 2) return 0;

      const blockPower = function (f, start) {
        const w = (2 * Math.PI * f) / sr;
        const c = 2 * Math.cos(w);
        let s1 = 0, s2 = 0;
        for (let i = start; i < start + blockSize; i++) {
          const s0 = x[i] + c * s1 - s2;
          s2 = s1;
          s1 = s0;
        }
        return (s1 * s1 + s2 * s2 - c * s1 * s2) / (blockSize * blockSize);
      };

      const avgPower = function (f) {
        let sum = 0;
        for (let b = 0; b < numBlocks; b++) sum += blockPower(f, off + b * blockSize);
        return sum / numBlocks;
      };

      let bestNominal = 0;
      let bestRatio = 0;
      const mains = [50, 60];
      for (let m = 0; m < mains.length; m++) {
        const f = mains[m];
        const line = avgPower(f);
        const around = (avgPower(f - 5) + avgPower(f + 5) + avgPower(f - 8) + avgPower(f + 8)) / 4;
        const ratio = line / Math.max(1e-30, around);
        if (ratio > bestRatio) {
          bestRatio = ratio;
          bestNominal = f;
        }
      }
      if (bestRatio <= 8) return 0;

      let bestF = bestNominal;
      let maxP = -1;
      for (let delta = -8; delta <= 8; delta++) {
        const fCand = bestNominal + delta * 0.1;
        const p = avgPower(fCand);
        if (p > maxP) {
          maxP = p;
          bestF = fCand;
        }
      }
      return bestF;
    }

    // A copy of x with narrow notches at f, 2f and 3f (the hum and its first harmonics).
    // Point-reflection pad on the input eliminates filter startup ringing on early syllables.
    function notchHum(x, sr, f) {
      if (x.length < 2) return Float32Array.from(x);
      const pad = Math.min(x.length - 1, Math.round(0.4 * sr));
      const ext = new Float32Array(pad + x.length);
      const x0 = x[0];
      for (let i = 0; i < pad; i++) ext[pad - 1 - i] = 2 * x0 - x[i + 1];
      ext.set(x, pad);

      for (let k = 1; k <= 3; k++) {
        const w0 = (2 * Math.PI * f * k) / sr;
        const alpha = Math.sin(w0) / (2 * 30);
        const cos = Math.cos(w0);
        const a0 = 1 + alpha;
        const b0 = 1 / a0, b1 = (-2 * cos) / a0, b2 = 1 / a0, a1 = (-2 * cos) / a0, a2 = (1 - alpha) / a0;
        let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
        for (let i = 0; i < ext.length; i++) {
          const xi = ext[i];
          const o = b0 * xi + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
          x2 = x1; x1 = xi; y2 = y1; y1 = o;
          ext[i] = o;
        }
      }
      return ext.subarray(pad);
    }

    DSP.trackPitch = function trackPitch(x, sr) {
      sr = sr || DSP.SR;
      const hum = detectHum(x, sr);
      if (hum) x = notchHum(x, sr, hum);
      const D = Math.max(1, Math.round(sr / 11025));
      const dsr = sr / D;
      const len = Math.floor(x.length / D);
      const y = new Float64Array(len);
      for (let i = 0; i < len; i++) {
        let s = 0;
        let n = 0;
        const c = i * D;
        for (let j = c - D; j < c + D; j++) {
          if (j >= 0 && j < x.length) {
            s += x[j];
            n++;
          }
        }
        y[i] = n ? s / n : 0;
      }
            // 70 Hz 2nd-order high-pass to remove sub-bass rumble and room resonance
      {
        const w0 = (2 * Math.PI * 70) / dsr;
        const cos = Math.cos(w0);
        const alpha = Math.sin(w0) / (2 * 0.707);
        const a0 = 1 + alpha;
        const b0 = (1 + cos) / (2 * a0);
        const b1 = -(1 + cos) / a0;
        const b2 = (1 + cos) / (2 * a0);
        const a1 = (-2 * cos) / a0;
        const a2 = (1 - alpha) / a0;
        let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
        for (let i = 0; i < len; i++) {
          const xi = y[i];
          const yi = b0 * xi + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
          x2 = x1; x1 = xi; y2 = y1; y1 = yi;
          y[i] = yi;
        }
      }
      const W = Math.round(0.046 * dsr);
      const hopD = Math.max(1, Math.round(0.0116 * dsr));
      let NF = 1;
      while (NF < 2 * W) NF <<= 1;
      const minLag = Math.max(2, Math.floor(dsr / 880));
      const maxLag = Math.min(W - 2, Math.ceil(dsr / 60));
      const win = makeHann(W);
      const re = new Float64Array(NF);
      const im = new Float64Array(NF);
      for (let n = 0; n < W; n++) re[n] = win[n];
      DSP.fft(re, im);
      for (let k = 0; k < NF; k++) {
        re[k] = re[k] * re[k] + im[k] * im[k];
        im[k] = 0;
      }
      DSP.ifft(re, im);
      const wAc = new Float64Array(maxLag + 2);
      for (let l = 0; l <= maxLag + 1; l++) wAc[l] = re[l] / re[0];

      const frames = len >= W ? Math.floor((len - W) / hopD) + 1 : 0;
      const raw = new Float32Array(frames);
      const conf = new Float32Array(frames);
      const energy = new Float64Array(frames);
      const nacf = new Float64Array(maxLag + 2);
      let maxE = 0;
      for (let f = 0; f < frames; f++) {
        const pos = f * hopD;
        let mean = 0;
        for (let n = 0; n < W; n++) mean += y[pos + n];
        mean /= W;
        re.fill(0);
        im.fill(0);
        let e = 0;
        for (let n = 0; n < W; n++) {
          const v = (y[pos + n] - mean) * win[n];
          re[n] = v;
          e += v * v;
        }
        energy[f] = e;
        if (e > maxE) maxE = e;
        if (e < 1e-12) continue;
        DSP.fft(re, im);
        for (let k = 0; k < NF; k++) {
          re[k] = re[k] * re[k] + im[k] * im[k];
          im[k] = 0;
        }
        DSP.ifft(re, im);
        const r0 = re[0];
        for (let l = minLag - 1; l <= maxLag + 1; l++) nacf[l] = re[l] / r0 / Math.max(0.05, wAc[l]);
        let best = -1;
        let bestLag = 0;
        for (let l = minLag; l <= maxLag; l++) {
          if (nacf[l] > best) {
            best = nacf[l];
            bestLag = l;
          }
        }
        for (let l = minLag; l < bestLag; l++) {
          if (nacf[l] >= 0.88 * best && nacf[l] >= nacf[l - 1] && nacf[l] >= nacf[l + 1]) {
            const k = Math.round(bestLag / l);
            if (k >= 2 && Math.abs(bestLag - k * l) <= Math.max(2, Math.round(0.08 * bestLag))) {
              bestLag = l;
              best = nacf[l];
              break;
            }
          }
        }
        if (best < 0.5) continue;
        const a = nacf[bestLag - 1];
        const b = nacf[bestLag];
        const c = nacf[bestLag + 1];
        const den = a - 2 * b + c;
        const sh = Math.abs(den) > 1e-12 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / den)) : 0;
        raw[f] = dsr / (bestLag + sh);
        conf[f] = best;
      }

      const gate = maxE * 1e-4; // -40 dB re the loudest frame
      const medGate = maxE * 0.015; // -18 dB re loudest frame so background hum/reverb in pauses cannot skew median
      for (let f = 0; f < frames; f++) {
        if (energy[f] < gate) raw[f] = 0;
      }
      const f0 = new Float32Array(frames);
      const near = [];
      for (let f = 0; f < frames; f++) {
        if (!raw[f]) continue;
        near.length = 0;
        for (let d = -2; d <= 2; d++) {
          const g = f + d;
          if (g >= 0 && g < frames && raw[g]) near.push(raw[g]);
        }
        near.sort(function (p, q) { return p - q; });
        f0[f] = near[near.length >> 1];
      }
      const voiced = [];
      for (let f = 0; f < frames; f++) if (f0[f] && energy[f] >= medGate && conf[f] >= 0.55) voiced.push(f0[f]);
      if (voiced.length < 5) {
        voiced.length = 0;
        for (let f = 0; f < frames; f++) if (f0[f]) voiced.push(f0[f]);
      }
      voiced.sort(function (p, q) { return p - q; });
      const median = voiced.length >= 5 ? voiced[voiced.length >> 1] : 0;
      if (median) {
        for (let f = 0; f < frames; f++) {
          if (f0[f] && Math.abs(Math.log2(f0[f] / median)) > 1) f0[f] = 0;
        }
      }
      return { hop: hopD * D, offset: Math.round((W * D) / 2), f0: f0, median: median };
    };

    // Melody scaling around the voice's median pitch, as a semitone offset per pitch-track frame:
    // k = 0 flattens the voice to a monotone, 1 leaves it, 2 doubles every rise and fall. Frames further
    // than 10 semitones from the median are treated as tracking errors; unvoiced gaps are bridged linearly.
    function intonationCurve(track, k, median) {
      const n = track.f0.length;
      const med = median > 0 ? median : track.median;
      if (!med || n === 0) return null;
      const medSt = 12 * Math.log2(med);
      const off = new Float32Array(n);
      let last = -1;
      for (let i = 0; i < n; i++) {
        if (!(track.f0[i] > 0)) continue;
        const d = 12 * Math.log2(track.f0[i]) - medSt;
        if (Math.abs(d) > 10) continue;
        const v = Math.max(-12, Math.min(12, (k - 1) * Math.max(-8, Math.min(8, d))));
        off[i] = v;
        if (last === -1) {
          for (let j = 0; j < i; j++) off[j] = v;
        } else if (i - last > 1) {
          const a = off[last];
          for (let j = last + 1; j < i; j++) off[j] = a + ((v - a) * (j - last)) / (i - last);
        }
        last = i;
      }
      if (last === -1) return null;
      for (let j = last + 1; j < n; j++) off[j] = off[last];
      const sm = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        let s = 0;
        let c = 0;
        for (let d = -2; d <= 2; d++) {
          const g = i + d;
          if (g >= 0 && g < n) {
            s += off[g];
            c++;
          }
        }
        sm[i] = s / c;
      }
      return sm;
    }

    // Value of a per-track-frame curve at an input sample index (linear interpolation)
    function curveAt(curve, track, sample) {
      const pos = (sample - track.offset) / track.hop;
      if (pos <= 0) return curve[0];
      const i = Math.floor(pos);
      if (i >= curve.length - 1) return curve[curve.length - 1];
      const fr = pos - i;
      return curve[i] * (1 - fr) + curve[i + 1] * fr;
    }

    // Measure input speaker's pitch spread and vocal-tract formant balance so human target voices
    // adapt cleanly to any input speaker (deep bass, natural baritone, theatrical high male, or female).
    function analyzeVoicedTract(x, sr, track) {
      let sd = 2.5;
      if (track && track.f0.length) {
        const st = [];
        for (let i = 0; i < track.f0.length; i++) {
          if (track.f0[i] > 50) st.push(12 * Math.log2(track.f0[i]));
        }
        if (st.length > 2) {
          let sum = 0;
          for (let i = 0; i < st.length; i++) sum += st[i];
          const mean = sum / st.length;
          let sq = 0;
          for (let i = 0; i < st.length; i++) sq += (st[i] - mean) * (st[i] - mean);
          sd = Math.sqrt(sq / st.length);
        }
      }
      const N = 1024;
      const halfN = N >> 1;
      const hop = 512;
      const win = makeHann(N);
      const binHz = sr / N;
      const re = new Float64Array(N);
      const im = new Float64Array(N);
      let numF = 0;
      let denF = 0;
      let eLowMid = 0;
      let eUpperMid = 0;
      for (let pos = 0; pos + N <= x.length; pos += hop) {
        let f0 = 150;
        if (track && track.f0.length) {
          const idx = Math.round((pos + halfN - track.offset) / track.hop);
          if (idx < 0 || idx >= track.f0.length || !(track.f0[idx] > 50)) continue;
          f0 = track.f0[idx];
        }
        for (let n = 0; n < N; n++) {
          re[n] = x[pos + n] * win[n];
          im[n] = 0;
        }
        DSP.fft(re, im);
        for (let k = 1; k <= halfN; k++) {
          const f = k * binHz;
          const p = re[k] * re[k] + im[k] * im[k];
          if (f >= 300 && f <= 1350) eLowMid += p;
          else if (f > 1350 && f <= 3400) eUpperMid += p;
          if (f >= Math.max(350, f0 * 1.6) && f <= 3400) {
            const w = Math.pow(p, 0.25);
            numF += f * w;
            denF += w;
          }
        }
      }
      const fCentroid = denF > 0 ? numF / denF : 1550;
      const upperShare = (eUpperMid + 1e-12) / (eLowMid + eUpperMid + 1e-12);
      return { sd: sd, fCentroid: fCentroid, upperShare: upperShare };
    }

    // Stage 1 for Human Target Voices: Zero-Phase Vocal-Tract Filter (shifts formants F1-F3 and adjusts
    // anatomical chest/glottal spectral balance with zero phase distortion so glottal pulses stay intact).
    function zeroPhaseVocalTractFilter(x, sr, rf, genderShift, crossGender, tractInfo) {
      if (Math.abs(rf - 1) < 1e-4 && Math.abs(genderShift) < 1e-4) return new Float32Array(x);
      const N = 1024;
      const halfN = N >> 1;
      const hop = 256;
      const mask = N - 1;
      const win = makeHann(N);
      const binHz = sr / N;
      const lifterCut = Math.max(16, Math.min(96, Math.round(sr / 950)));

      const pad = N;
      const xPad = new Float32Array(x.length + pad * 2);
      xPad.set(x, pad);
      const yPad = new Float64Array(xPad.length + N);
      const wSum = new Float64Array(xPad.length + N);

      const re = new Float64Array(N);
      const im = new Float64Array(N);
      const cepRe = new Float64Array(N);
      const cepIm = new Float64Array(N);
      const env = new Float64Array(halfN + 1);

      const envWarpLUT = new Float64Array(halfN + 1);
      const glottalTiltLUT = new Float64Array(halfN + 1);

      const darkTractBoost = (genderShift > 0 && tractInfo && tractInfo.upperShare < 0.055)
        ? Math.min(1.0, (0.055 - tractInfo.upperShare) * 28)
        : 0;

      for (let k = 0; k <= halfN; k++) {
        const f = k * binHz;
        let w = 1.0;
        if (f < 180) {
          w = 0.25 + 0.75 * Math.max(0, (f - 60) / 120);
        } else if (f > 3200) {
          w = 0.28 + 0.72 * Math.exp(-(f - 3200) / 2000);
        }
        const localRf = Math.pow(rf, w);
        envWarpLUT[k] = k / localRf;

        let db = 0;
        if (genderShift > 0) {
          const upAmt = 0.5 * genderShift + 0.5 * Math.max(0, crossGender) + 0.45 * darkTractBoost;
          if (f >= 60 && f <= 480) {
            db -= 4.5 * upAmt * Math.sin(Math.PI * Math.max(0, Math.min(1, (f - 60) / 420)));
          }
          if (f > 480 && f <= 1050 && darkTractBoost > 0) {
            db -= 3.2 * darkTractBoost * Math.sin(Math.PI * (f - 480) / 570);
          }
          if (f >= 1500 && f <= 5000) {
            db += 2.8 * upAmt * Math.sin(Math.PI * Math.max(0, Math.min(1, (f - 1500) / 3500)));
          }
        } else if (genderShift < 0) {
          const dnAmt = 0.5 * (-genderShift) + 0.5 * Math.max(0, -crossGender);
          if (f >= 65 && f <= 190) {
            db += 2.4 * dnAmt * Math.sin(Math.PI * (f - 65) / 125);
          } else if (f > 230 && f < 580) {
            db -= 4.2 * dnAmt * Math.sin(Math.PI * (f - 230) / 350);
          } else if (f >= 1300 && f <= 3600) {
            db += 3.4 * dnAmt * Math.sin(Math.PI * (f - 1300) / 2300);
          }
        }
        glottalTiltLUT[k] = Math.pow(10, db / 20);
      }

      const kSplit = Math.round(2400 / binHz);
      for (let pos = 0; pos + N <= xPad.length; pos += hop) {
        for (let n = 0; n < N; n++) {
          re[(n + halfN) & mask] = xPad[pos + n] * win[n];
          im[(n + halfN) & mask] = 0;
        }
        DSP.fft(re, im);

        let eLow = 0;
        let eHigh = 0;
        for (let k = 0; k <= halfN; k++) {
          const p2 = re[k] * re[k] + im[k] * im[k];
          if (k < kSplit) eLow += p2; else eHigh += p2;
          const lm = 0.5 * Math.log(p2 + 1e-16);
          cepRe[k] = lm;
          cepIm[k] = 0;
          if (k > 0 && k < halfN) {
            cepRe[N - k] = lm;
            cepIm[N - k] = 0;
          }
        }
        if (eLow + eHigh < 1e-12) continue;

        DSP.ifft(cepRe, cepIm);
        const taperLen = 8;
        for (let q = lifterCut - taperLen; q <= halfN; q++) {
          const w = q < lifterCut ? 0.5 * (1 + Math.cos((Math.PI * (q - (lifterCut - taperLen))) / taperLen)) : 0;
          cepRe[q] *= w;
          cepIm[q] = 0;
          if (q > 0 && q < halfN) {
            cepRe[N - q] *= w;
            cepIm[N - q] = 0;
          }
        }
        DSP.fft(cepRe, cepIm);
        for (let k = 0; k <= halfN; k++) env[k] = Math.exp(cepRe[k]);

        const hfRatio = eHigh / (eLow + eHigh + 1e-12);
        const vWeight = hfRatio > 0.35 ? Math.max(0, 1 - (hfRatio - 0.35) * 2.2) : 1.0;

        for (let k = 0; k <= halfN; k++) {
          const envVoicedK = envWarpLUT[k];
          const envUnvoicedK = k / Math.pow(rf, 0.28);
          const envK = vWeight * envVoicedK + (1 - vWeight) * envUnvoicedK;
          let eTarget = 0;
          if (envK <= halfN) {
            const e0 = envK | 0;
            const ef = envK - e0;
            const e1 = e0 < halfN ? e0 + 1 : halfN;
            eTarget = env[e0] * (1 - ef) + env[e1] * ef;
          } else {
            eTarget = env[halfN] * Math.exp(-(envK - halfN) * 0.03);
          }
          eTarget *= (vWeight * glottalTiltLUT[k] + (1 - vWeight) * 1.0);
          const gain = Math.max(0.12, Math.min(6.0, eTarget / (env[k] + 1e-8)));
          re[k] *= gain;
          im[k] *= gain;
          if (k > 0 && k < halfN) {
            re[N - k] *= gain;
            im[N - k] *= gain;
          }
        }
        im[0] = 0;
        im[halfN] = 0;
        DSP.ifft(re, im);

        for (let n = 0; n < N; n++) {
          const w = win[n];
          yPad[pos + n] += re[(n + halfN) & mask] * w;
          wSum[pos + n] += w * w;
        }
      }

      const out = new Float32Array(x.length);
      for (let i = 0; i < x.length; i++) {
        const ws = wSum[i + pad];
        out[i] = ws > 1e-6 ? yPad[i + pad] / ws : 0;
      }
      return out;
    }

    // Stage 2 for Human Target Voices: Epoch-Synchronized TD-PSOLA (repositions time-domain glottal
    // closure pulses at the target pitch period while leaving unvoiced consonants untouched).
    function tdPsolaPitchShift(x, sr, track, pitchStFn, speed) {
      const nIn = x.length;
      const outLen = Math.max(1, Math.round(nIn / speed));
      const f0At = function (sample) {
        if (!track || !track.f0.length) return 0;
        const idx = Math.round((sample - track.offset) / track.hop);
        if (idx < 0 || idx >= track.f0.length) return 0;
        return track.f0[idx];
      };

      const marks = [];
      const defaultPeriod = Math.round(0.010 * sr);
      let pos = Math.round(0.005 * sr);

      while (pos < nIn - defaultPeriod) {
        const f0 = f0At(pos);
        const voiced = f0 > 50;
        // periods for 55-900 Hz: the pitch tracker reads up to 880 Hz, so a high voice keeps its own period
        const P = voiced ? Math.max(Math.round(sr / 900), Math.min(Math.round(sr / 55), Math.round(sr / f0))) : defaultPeriod;

        if (!voiced) {
          marks.push({ pos: pos, P: P, voiced: false });
          pos += P;
        } else {
          const prev = marks.length > 0 ? marks[marks.length - 1] : null;
          if (!prev || !prev.voiced) {
            let bestIdx = pos;
            let bestVal = -1;
            const lo = Math.max(0, pos - (P >> 1));
            const hi = Math.min(nIn - 1, pos + (P >> 1));
            for (let i = lo; i <= hi; i++) {
              const v = x[i];
              if (v > bestVal) {
                bestVal = v;
                bestIdx = i;
              }
            }
            marks.push({ pos: bestIdx, P: sr / f0, voiced: true });
            pos = Math.round(bestIdx + P);
          } else {
            // The previous mark may sit between samples: correlate around its nearest sample, then carry its
            // fraction (and the parabola's) over, so marks follow the true period instead of whole samples
            const prevI = Math.round(prev.pos);
            const expected = Math.round(prevI + P);
            const searchRadius = Math.max(3, Math.round(P * 0.20));
            const lo = Math.max(prevI + Math.round(P * 0.65), expected - searchRadius);
            const hi = Math.min(nIn - P - 1, expected + searchRadius);
            const halfWin = Math.min(Math.round(prev.P) >> 1, P >> 1, 160);
            let bestIdx = Math.min(nIn - 1, expected);
            let bestScore = -Infinity;
            const corrAt = function (cand) {
              let corr = 0;
              for (let k = -halfWin; k <= halfWin; k += 2) {
                corr += x[prevI + k] * x[cand + k];
              }
              return corr;
            };
            const scoreAt = function (cand) {
              const distPen = 1 - 0.18 * Math.pow((cand - expected) / searchRadius, 2);
              return corrAt(cand) * distPen + 0.04 * x[cand];
            };
            for (let cand = lo; cand <= hi; cand += 1) {
              const score = scoreAt(cand);
              if (score > bestScore) {
                bestScore = score;
                bestIdx = cand;
              }
            }
            let frac = 0;
            if (bestIdx > lo && bestIdx < hi) {
              const a = corrAt(bestIdx - 1);
              const b = corrAt(bestIdx);
              const c = corrAt(bestIdx + 1);
              const den = a - 2 * b + c;
              if (den < 0) frac = Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / den));
            }
            const exact = prev.pos + (bestIdx + frac - prevI);
            const actualP = Math.max(sr / 900, Math.min(sr / 55, exact - prev.pos));
            marks.push({ pos: exact, P: actualP, voiced: true });
            pos = Math.round(exact + P);
          }
        }
      }

      if (marks.length === 0) return new Float32Array(x);

      const y = new Float64Array(outLen);
      const wSum = new Float64Array(outLen);
      // A grain (Hann, left / right half-spans) of x around input sample c, added at the exact output position
      // s: x is read at c + (n - s) with cubic interpolation, so the periods do not land up to half a sample
      // off (that jitter is noise in the upper harmonics)
      const addGrain = function (c, s, left, right, Pin, Pout) {
        const n0 = Math.max(0, Math.ceil(s - left));
        const n1 = Math.min(outLen - 1, Math.floor(s + right));
        const isDown = Pout && Pin && Pout > 1.5 * Pin;
        const decayStart = isDown ? 0.72 * Pin : Infinity;
        const decaySpan = isDown ? 0.40 * Pin : 1;
        for (let n = n0; n <= n1; n++) {
          const k = n - s;
          let p;
          let damp = 1.0;
          if (k > decayStart) {
            // past the formant decay: read back and forth over its last decaySpan (a triangle: no jumps, which
            // were fizz above 9 kHz), fading from where it starts (no step)
            const extra = k - decayStart;
            const ph = extra % (2 * decaySpan);
            p = c + decayStart - (ph < decaySpan ? ph : 2 * decaySpan - ph);
            damp = Math.max(0.35, Math.exp(-extra / (Pin * 1.2)));
          } else {
            p = c + k;
          }
          const i0 = Math.floor(p);
          if (i0 < 0 || i0 >= nIn) continue;
          const t = p - i0;
          const xm1 = i0 > 0 ? x[i0 - 1] : 0;
          const x0 = x[i0];
          const x1 = i0 + 1 < nIn ? x[i0 + 1] : 0;
          const x2 = i0 + 2 < nIn ? x[i0 + 2] : 0;
          const v = (x0 + 0.5 * t * (x1 - xm1 + t * (2 * xm1 - 5 * x0 + 4 * x1 - x2 + t * (3 * (x0 - x1) + x2 - xm1)))) * damp;
          const w = 0.5 * (1 + Math.cos((Math.PI * k) / (k < 0 ? left : right)));
          y[n] += v * w;
          wSum[n] += w;
        }
      };
      let posS = marks[0].pos / speed;
      let mIdx = 0;

      while (posS < outLen) {
        const posA = posS * speed;
        while (mIdx + 1 < marks.length && Math.abs(marks[mIdx + 1].pos - posA) <= Math.abs(marks[mIdx].pos - posA)) {
          mIdx++;
        }
        const mk = marks[mIdx];
        const st = pitchStFn(posS, posA);
        const rm = Math.pow(2, st / 12);

        if (!mk.voiced || Math.abs(rm - 1) < 1e-4) {
          const P = Math.round(mk.P);
          // unvoiced (noise) grains stay whole-sample copies: no interpolation dulling the consonants
          addGrain(mk.pos, mk.voiced ? posS : Math.round(posS), P, P);
          posS += mk.P; // output samples: grains of half-width P overlap 50 % when P apart (P / speed left holes when slowed down)
        } else {
          const Pin = Math.round(mk.P);
          const Pout = Math.max(sr / 550, Math.min(sr / 50, mk.P / rm));
          const LLeft = Pin;
          const LRight = Pout > 1.5 * Pin ? Math.round(Pout * 0.85) : Pin;
          addGrain(mk.pos, posS, LLeft, LRight, Pin, Pout);
          posS += Pout;
        }
      }

      // A DC blocker (one pole at 15 Hz): grains of the folded tail all lean the same way, which left an offset
      // (output mean -19 dB re its RMS on a downshifted vowel; it cost about 11 dB of HNR)
      const out = new Float32Array(outLen);
      const R = Math.exp((-2 * Math.PI * 15) / sr);
      let xPrev = 0;
      let yPrev = 0;
      for (let i = 0; i < outLen; i++) {
        const v = wSum[i] > 1.0 ? y[i] / wSum[i] : (wSum[i] > 1e-4 ? y[i] / Math.max(0.85, wSum[i]) : y[i]);
        yPrev = v - xPrev + R * yPrev;
        xPrev = v;
        out[i] = yPrev;
      }
      return out;
    }

    // Phase-vocoder + formant shifting + robot + whisper + bitcrush. Expression controls on top: exPitch
    // (semitones added to pitch), pace (x speed), intonation (melody range, see intonationCurve), tremor
    // (shaky voice: irregular 3-8 Hz pitch wobble plus a little level wobble), breath (added to whisper);
    // targetPitch (Hz, >= 50 = on) shifts the voice's median pitch to that value whatever the input, and
    // formantFollow moves the formants by that fraction of the shift (a different-sized throat).
    DSP.processVoice = function processVoice(x, sr, p) {
      sr = sr || DSP.SR;
      if (!x || x.length === 0) return new Float32Array(0);
      const cfg = Object.assign({
        pitch: 0,
        formant: 0,
        speed: 1,
        vibratoRate: 5,
        vibratoDepth: 0,
        robot: 0,
        robotPitch: 110,
        whisper: 0,
        crushBits: 16,
        crushRate: 1,
        exPitch: 0,
        pace: 1,
        intonation: 1,
        tremor: 0,
        breath: 0,
        targetPitch: 0,
        formantFollow: 0,
      }, p || {});

      const intonationIn = Number(cfg.intonation);
      const intonation = Number.isFinite(intonationIn) ? Math.max(0, Math.min(3, intonationIn)) : 1;
      const tremor = Math.max(0, Math.min(1, Number(cfg.tremor) || 0));
      const targetPitch = Number(cfg.targetPitch) >= 50 ? Math.min(600, Number(cfg.targetPitch)) : 0;
      const formantFollow = Math.max(0, Math.min(1, Number(cfg.formantFollow) || 0));
      // The pitch track is only needed to reshape the melody or to aim at a target pitch
      // refMedian: the whole recording's median pitch, when x is only a piece of it (a part-time layer)
      const refMedian = Number(cfg.refMedian) > 0 ? Number(cfg.refMedian) : 0;
      const track = (Math.abs(intonation - 1) > 1e-6 || targetPitch > 0) ? DSP.trackPitch(x, sr) : null;
      const median = refMedian || (track ? track.median : 0);
      const tractInfo = (targetPitch > 0 && track) ? analyzeVoicedTract(x, sr, track) : null;
      const effIntonation = (targetPitch > 0 && tractInfo && Math.abs(intonation - 1) < 1e-6 && tractInfo.sd > 3.3)
        ? Math.max(0.68, 3.1 / tractInfo.sd)
        : intonation;
      const intoCurve = track && Math.abs(effIntonation - 1) > 1e-6 ? intonationCurve(track, effIntonation, median) : null;
      const autoShift = track && targetPitch > 0 && median > 0
        ? Math.max(-24, Math.min(24, 12 * Math.log2(targetPitch / median)))
        : 0;
      let autoFormant = formantFollow * autoShift;
      if (targetPitch > 0) {
        autoFormant = Math.max(-3.6, Math.min(3.8, autoFormant));
        if (targetPitch >= 165 && formantFollow > 0 && tractInfo && tractInfo.fCentroid < 1545) {
          const deficitSt = Math.max(0, Math.min(2.2, 1.35 * 12 * Math.log2(1560 / tractInfo.fCentroid)));
          autoFormant = Math.max(autoFormant, deficitSt + 0.15 * Math.max(0, autoShift));
        }
      }

      const pitch = Math.max(-36, Math.min(36, (Number(cfg.pitch) || 0) + (Number(cfg.exPitch) || 0) + autoShift));
      const formant = Math.max(-12, Math.min(12, (Number(cfg.formant) || 0) + autoFormant));
      const speed = Math.max(0.25, Math.min(4, (Number(cfg.speed) || 1) * (Number(cfg.pace) || 1)));
      const vibratoRate = Math.max(0.1, Number(cfg.vibratoRate) || 5);
      const vibratoDepth = Math.max(0, Number(cfg.vibratoDepth) || 0);
      const robot = Math.max(0, Math.min(1, Number(cfg.robot) || 0));
      const robotPitch = Math.max(30, Math.min(500, Number(cfg.robotPitch) || 110));
      const whisper = Math.max(0, Math.min(1, (Number(cfg.whisper) || 0) + (Number(cfg.breath) || 0)));
      const crushBits = Math.max(2, Math.min(16, Number(cfg.crushBits) || 16));
      const crushRate = Math.max(1, Math.min(64, Math.round(Number(cfg.crushRate) || 1)));

      const isPvNeutral =
        Math.abs(pitch) < 1e-6 &&
        Math.abs(formant) < 1e-6 &&
        Math.abs(speed - 1) < 1e-6 &&
        vibratoDepth < 1e-6 &&
        tremor < 1e-6 &&
        !intoCurve;
      const isRobotNeutral = robot < 1e-6;
      const isWhisperNeutral = whisper < 1e-6;
      const isCrushNeutral = crushBits >= 16 && crushRate <= 1;

      if (isPvNeutral && isRobotNeutral && isWhisperNeutral && isCrushNeutral) {
        return new Float32Array(x);
      }

      const inRms = computeRms(x);
      let cur = new Float32Array(x);

      // 1. Main pitch/formant/time-stretch pass:
      //    - When targetPitch > 0 (human target voices), use Zero-Phase Vocal-Tract Filter + Epoch-Locked TD-PSOLA
      //      so glottal closure impulses remain 100% phase-coherent with zero vocoder warble.
      //    - Otherwise use the STFT phase vocoder.
      if (!isPvNeutral && targetPitch > 0 && track) {
        const rf = Math.pow(2, formant / 12);
        const genderShift = formantFollow > 0 ? Math.max(-1, Math.min(1, (targetPitch - 150) / 65)) : 0;
        const crossGender = formantFollow > 0 ? Math.max(-1, Math.min(1, autoShift / 8)) : 0;
        const twoPi = 2 * Math.PI;
        const vtOut = zeroPhaseVocalTractFilter(cur, sr, rf, genderShift, crossGender, tractInfo);
        const pvOut = tdPsolaPitchShift(vtOut, sr, track, function (posS, posA) {
          const tSec = Math.max(0, posS / sr);
          const vibSt = vibratoDepth > 0 ? vibratoDepth * Math.sin(twoPi * vibratoRate * tSec) : 0;
          const tremSt = tremor > 0
            ? tremor * 1.5 * (0.55 * Math.sin(twoPi * 5.3 * tSec) + 0.3 * Math.sin(twoPi * 7.7 * tSec + 1.3) + 0.15 * Math.sin(twoPi * 3.1 * tSec + 2.1))
            : 0;
          const intoSt = intoCurve ? curveAt(intoCurve, track, posA) : 0;
          return pitch + vibSt + tremSt + intoSt;
        }, speed);
        const outLen = pvOut.length;
        if (tremor > 0) {
          for (let i = 0; i < outLen; i++) {
            pvOut[i] *= 1 + 0.2 * tremor * Math.sin(twoPi * 5.3 * (i / sr) + 0.6);
          }
        }
        const pvRms = computeRms(pvOut);
        if (inRms > 1e-5 && pvRms > 1e-6) {
          const gain = Math.max(0.5, Math.min(2.0, inRms / pvRms));
          for (let i = 0; i < outLen; i++) pvOut[i] *= gain;
        }
        cur = pvOut;
      } else if (!isPvNeutral) {
        const N = 2048;
        const halfN = N >> 1;
        // Synthesis hop: 384 (the window overlaps 5.3 times; at N / 4 a pitch shift up smeared the harmonics:
        // steady-vowel HNR +4 st 27.5 dB, +12 st 18 dB), smaller when speeding up so the analysis hop (Hs x speed)
        // stays at 384 too. A longer analysis hop makes the phase unwrapping ambiguous (HNR 12 dB at 2x).
        const Hs = speed > 1 ? Math.max(96, Math.round(384 / speed)) : 384;
        const win = makeHann(N);
        const mask = N - 1;

        const outLen = Math.max(1, Math.round(cur.length / speed));
        const pad = N;
        const xPad = new Float32Array(cur.length + pad * 2);
        xPad.set(cur, pad);

        const outPadLen = outLen + pad * 2 + N;
        const yPad = new Float64Array(outPadLen);
        const wSum = new Float64Array(outPadLen);

        const re = new Float64Array(N);
        const im = new Float64Array(N);
        const cepRe = new Float64Array(N);
        const cepIm = new Float64Array(N);

        const mag = new Float64Array(halfN + 1);
        const pha = new Float64Array(halfN + 1);
        const prevPha = new Float64Array(halfN + 1);
        const sumPha = new Float64Array(halfN + 1);
        const instFreq = new Float64Array(halfN + 1);
        const env = new Float64Array(halfN + 1);
        const fine = new Float64Array(halfN + 1);
        const newMag = new Float64Array(halfN + 1);
        const newFreq = new Float64Array(halfN + 1);
        const prevMag = new Float64Array(halfN + 1);
        let prevEnergy = 0;
        let prevFlux = 0;

        const lifterCut = Math.max(16, Math.min(128, Math.round(sr / 1000)));
        const rf = Math.pow(2, formant / 12);
        const twoPi = 2 * Math.PI;
        const omegaBin = twoPi / N;
        const phasePreserve = Math.abs(pitch) < 1e-6 && Math.abs(speed - 1) < 1e-6 && vibratoDepth < 1e-6 &&
          tremor < 1e-6 && !intoCurve;

        const totalFrames = Math.ceil((outLen + pad) / Hs) + 1;
        let prevPosA = 0;

        for (let m = 0; m < totalFrames; m++) {
          const posS = m * Hs;
          // Analysis frame centred on the input time of the synthesis frame's centre (output centre x speed),
          // so a change of speed keeps every sound at t / speed (it used to land up to 23 ms off)
          const posA = Math.round((posS - halfN) * speed + halfN);
          const dA = m === 0 ? Hs : (posA - prevPosA);
          prevPosA = posA;

          if (posA + N > xPad.length && posS >= outLen + pad) break;

          // Zero-phase centered windowing (swap halves so window peak is at index 0)
          for (let n = 0; n < N; n++) {
            const idx = posA + n;
            const s = idx >= 0 && idx < xPad.length ? xPad[idx] : 0;
            re[(n + halfN) & mask] = s * win[n];
            im[(n + halfN) & mask] = 0;
          }

          DSP.fft(re, im);

          // Magnitude, phase, and true frequency per bin
          for (let k = 0; k <= halfN; k++) {
            const r = re[k];
            const i = im[k];
            const mg = Math.hypot(r, i);
            const ph = Math.atan2(i, r);
            mag[k] = mg;
            pha[k] = ph;

            const expected = omegaBin * k * dA;
            let dp = (ph - prevPha[k]) - expected;
            dp -= twoPi * Math.round(dp / twoPi);
            const trueOmega = omegaBin * k + (dA > 0 ? dp / dA : 0);
            instFreq[k] = trueOmega;
            prevPha[k] = ph;
          }

          // Cepstral liftering for spectral envelope
          for (let k = 0; k <= halfN; k++) {
            const lm = Math.log(mag[k] + 1e-8);
            cepRe[k] = lm;
            cepIm[k] = 0;
            if (k > 0 && k < halfN) {
              cepRe[N - k] = lm;
              cepIm[N - k] = 0;
            }
          }
          DSP.ifft(cepRe, cepIm);

          // Low-quefrency lifter with cosine taper over last 8 bins
          const taperLen = 8;
          for (let q = lifterCut - taperLen; q <= halfN; q++) {
            let w = 0;
            if (q < lifterCut) {
              w = 0.5 * (1 + Math.cos((Math.PI * (q - (lifterCut - taperLen))) / taperLen));
            }
            cepRe[q] *= w;
            cepIm[q] = 0;
            if (q > 0 && q < halfN) {
              cepRe[N - q] *= w;
              cepIm[N - q] = 0;
            }
          }
          DSP.fft(cepRe, cepIm);

          for (let k = 0; k <= halfN; k++) {
            const ev = Math.exp(cepRe[k]);
            env[k] = ev;
            fine[k] = mag[k] / (ev + 1e-9);
          }

          // Pitch ratio at frame m: shift + vibrato + tremor + melody reshaping (at this frame's input time)
          const tSec = Math.max(0, (posS - pad) / sr);
          const vibSt = vibratoDepth > 0 ? vibratoDepth * Math.sin(twoPi * vibratoRate * tSec) : 0;
          const tremSt = tremor > 0
            ? tremor * 1.5 * (0.55 * Math.sin(twoPi * 5.3 * tSec) + 0.3 * Math.sin(twoPi * 7.7 * tSec + 1.3) + 0.15 * Math.sin(twoPi * 3.1 * tSec + 2.1))
            : 0;
          const intoSt = intoCurve ? curveAt(intoCurve, track, posA + halfN - pad) : 0;
          const rm = Math.pow(2, (pitch + vibSt + tremSt + intoSt) / 12);

          // Resample fine structure by rm and envelope by rf
          for (let k = 0; k <= halfN; k++) {
            const srcK = k / rm;
            const envK = k / rf;
            if (srcK <= halfN) {
              const k0 = srcK | 0;
              const frac = srcK - k0;
              const k1 = k0 < halfN ? k0 + 1 : halfN;
              const fVal = fine[k0] * (1 - frac) + fine[k1] * frac;

              let eVal = 0;
              if (envK <= halfN) {
                const e0 = envK | 0;
                const ef = envK - e0;
                const e1 = e0 < halfN ? e0 + 1 : halfN;
                eVal = env[e0] * (1 - ef) + env[e1] * ef;
              } else {
                eVal = env[halfN] * Math.exp(-(envK - halfN) * 0.03);
              }
              newMag[k] = fVal * eVal;

              const kNear = Math.min(halfN, Math.round(srcK));
              newFreq[k] = instFreq[kNear] * rm;
            } else {
              newMag[k] = 0;
              newFreq[k] = omegaBin * k;
            }
          }

          // Transient detection: onset flux and energy jump
          let frameE = 0;
          let flux = 0;
          for (let k = 0; k <= halfN; k++) {
            const mg = mag[k];
            frameE += mg * mg;
            const diff = mg - prevMag[k];
            if (diff > 0) flux += diff;
            prevMag[k] = mg;
          }
          const isTransient = m > 0 && ((frameE > 5.0 * (prevEnergy + 1e-6) && frameE > 1e-4) || (flux > 8.0 && flux > 3.0 * (prevFlux + 1e-6)));
          prevEnergy = frameE;
          prevFlux = flux;

          // Identity phase locking around spectral peaks (Laroche & Dolson 1999)
          const peakAt = new Int32Array(halfN + 1);
          const peaks = [];
          for (let k = 1; k < halfN; k++) {
            if (newMag[k] > newMag[k - 1] && newMag[k] >= newMag[k + 1] && newMag[k] > 1e-5) {
              peaks.push(k);
            }
          }
          if (peaks.length === 0) {
            for (let k = 0; k <= halfN; k++) peakAt[k] = k;
          } else {
            let pIdx = 0;
            let valley = 0;
            for (let k = 0; k <= halfN; k++) {
              if (pIdx + 1 < peaks.length) {
                const pCurr = peaks[pIdx];
                const pNext = peaks[pIdx + 1];
                if (k >= pCurr && k < pNext) {
                  if (valley <= pCurr) {
                    let minVal = Infinity, minK = pCurr;
                    for (let q = pCurr; q <= pNext; q++) {
                      if (newMag[q] < minVal) { minVal = newMag[q]; minK = q; }
                    }
                    valley = minK;
                  }
                  if (k >= valley) pIdx++;
                }
              }
              peakAt[k] = peaks[pIdx];
            }
          }

          // Advance peak phases first
          for (let i = 0; i < peaks.length; i++) {
            const p = peaks[i];
            const srcP = Math.min(halfN, Math.round(p / rm));
            if (phasePreserve || isTransient || m === 0) {
              sumPha[p] = pha[srcP];
            } else {
              sumPha[p] += newFreq[p] * Hs;
            }
          }

          // Reconstruct complex spectrum with phase locking
          for (let k = 0; k <= halfN; k++) {
            let phOut;
            const srcK = Math.min(halfN, Math.round(k / rm));
            if (phasePreserve) {
              phOut = pha[k];
            } else if (m === 0 || isTransient) {
              phOut = pha[srcK];
              sumPha[k] = phOut;
            } else if (peaks.length > 0) {
              const p = peakAt[k];
              const srcP = Math.min(halfN, Math.round(p / rm));
              const deltaPha = pha[srcK] - pha[srcP];
              phOut = sumPha[p] + deltaPha;
              sumPha[k] = phOut;
            } else {
              sumPha[k] += newFreq[k] * Hs;
              phOut = sumPha[k];
            }
            const mg = newMag[k];
            const cr = mg * Math.cos(phOut);
            const ci = mg * Math.sin(phOut);
            re[k] = cr;
            im[k] = ci;
            if (k > 0 && k < halfN) {
              re[N - k] = cr;
              im[N - k] = -ci;
            }
          }
          im[0] = 0;
          im[halfN] = 0;

          DSP.ifft(re, im);

          // Un-center and overlap-add
          for (let n = 0; n < N; n++) {
            const outIdx = posS + n;
            if (outIdx < outPadLen) {
              const w = win[n];
              yPad[outIdx] += re[(n + halfN) & mask] * w;
              wSum[outIdx] += w * w;
            }
          }
        }

        const pvOut = new Float32Array(outLen);
        for (let i = 0; i < outLen; i++) {
          const idx = i + pad;
          const ws = wSum[idx];
          pvOut[i] = ws > 1e-6 ? yPad[idx] / ws : 0;
        }

        // A shaky voice also wobbles a little in level, in step with the pitch tremor
        if (tremor > 0) {
          for (let i = 0; i < outLen; i++) {
            pvOut[i] *= 1 + 0.2 * tremor * Math.sin(twoPi * 5.3 * (i / sr) + 0.6);
          }
        }

        // Match RMS to input (clamped +-6 dB = 0.5 .. 2.0)
        const pvRms = computeRms(pvOut);
        if (inRms > 1e-5 && pvRms > 1e-6) {
          const gain = Math.max(0.5, Math.min(2.0, inRms / pvRms));
          for (let i = 0; i < outLen; i++) pvOut[i] *= gain;
        }
        cur = pvOut;
      }

      // 2. Robot pass (zero-phase circularly centered OLA at hop = round(sr / robotPitch))
      if (!isRobotNeutral) {
        const N = 1024;
        const halfN = N >> 1;
        const mask = N - 1;
        const hop = Math.max(16, Math.min(512, Math.round(sr / robotPitch)));
        const win = makeHann(N);

        const pad = halfN;
        const xPad = new Float32Array(cur.length + pad * 2);
        xPad.set(cur, pad);

        const yPad = new Float64Array(xPad.length + N);
        const wSum = new Float64Array(xPad.length + N);
        const re = new Float64Array(N);
        const im = new Float64Array(N);

        for (let pos = 0; pos + N <= xPad.length; pos += hop) {
          for (let n = 0; n < N; n++) {
            re[(n + halfN) & mask] = xPad[pos + n] * win[n];
            im[(n + halfN) & mask] = 0;
          }
          DSP.fft(re, im);
          for (let k = 0; k < N; k++) {
            re[k] = Math.hypot(re[k], im[k]);
            im[k] = 0;
          }
          DSP.ifft(re, im);
          for (let n = 0; n < N; n++) {
            const w = win[n];
            yPad[pos + n] += re[(n + halfN) & mask] * w;
            wSum[pos + n] += w * w;
          }
        }

        const robOut = new Float32Array(cur.length);
        for (let i = 0; i < cur.length; i++) {
          const idx = i + pad;
          robOut[i] = wSum[idx] > 1e-6 ? yPad[idx] / wSum[idx] : 0;
        }
        const curRms = computeRms(cur);
        const robRms = computeRms(robOut);
        const gain = (curRms > 1e-5 && robRms > 1e-6) ? Math.max(0.5, Math.min(2.5, curRms / robRms)) : 1;
        const dry = 1 - robot;
        for (let i = 0; i < cur.length; i++) {
          cur[i] = dry * cur[i] + robot * (robOut[i] * gain);
        }
      }

      // 3. Whisper pass: noise-excited vocoder. A real whisper has no pitch: it is turbulent breath noise
      //    shaped by the mouth. Per frame (N=1024, hop=256) the voice's spectral envelope is extracted via
      //    ERB-band power integration (bridging across pitch harmonics in power before taking square root,
      //    avoiding cepstral log-of-nulls warble and ultrasonic cliff ringing), gently compressed to match
      //    open-glottis formant damping, smoothed across +-2 frames to eliminate glottal-period flutter,
      //    and imposed on ONE continuous noise signal so inter-frame phases remain coherent.
      if (!isWhisperNeutral) {
        const N = 1024;
        const halfN = N >> 1;
        const hop = 256;
        const win = makeHann(N);
        const rand = DSP.rng(0x57485350);

        // Whisper colour: dB added to the voice's envelope at 1/3-octave centres 125 * 2^(i/3) Hz
        // (125 Hz ... 10 kHz), rolling off below 125 Hz and above 10 kHz. Models open-glottis tracheal
        // damping below 1 kHz, airy vocal-tract turbulence across 1.5-4.5 kHz, and natural breath rolloff.
        const WHISPER_COLOUR = [
          -31.5, -28.5, -25.2, -22.5, -19.2, -15.8, -12.7, -9.7, -6.5, -3.2,
          0.0, 2.3, 4.3, 5.5, 5.8, 5.2, 3.6, 0.6, -4.0, -9.8,
        ];
        const colourTable = (Array.isArray(cfg.whisperColour) && cfg.whisperColour.length === WHISPER_COLOUR.length)
          ? cfg.whisperColour : WHISPER_COLOUR;
        const lastC = colourTable.length - 1;
        const binHz = sr / N;
        const colourLUT = new Float64Array(halfN + 1);
        const narrowLo = new Int32Array(halfN + 1);
        const narrowHi = new Int32Array(halfN + 1);
        // Formant raise per bin: low formants rise ~15% in open-glottis whispers
        const srcBin = new Float64Array(halfN + 1);
        for (let k = 1; k <= halfN; k++) {
          const f = k * binHz;
          const pos = 3 * Math.log2(f / 125);
          let db;
          if (pos <= 0) {
            db = colourTable[0] + 4 * pos;
          } else if (pos >= lastC) {
            db = colourTable[lastC] - 3 * (pos - lastC);
          } else {
            const i = Math.floor(pos);
            db = colourTable[i] + (colourTable[i + 1] - colourTable[i]) * (pos - i);
          }
          colourLUT[k] = Math.pow(10, db / 20);
          const erb = 24.7 * (4.37 * (f / 1000) + 1);
          const bwN = Math.max(150, 0.85 * erb);
          narrowLo[k] = Math.max(1, Math.floor((f - bwN) / binHz));
          narrowHi[k] = Math.min(halfN, Math.ceil((f + bwN) / binHz));
          srcBin[k] = Math.min(halfN, k / (1 + 0.15 * Math.exp(-f / 1100)));
        }

        const pad = halfN;
        const xPad = new Float32Array(cur.length + pad * 2);
        xPad.set(cur, pad);
        const noise = new Float32Array(xPad.length);
        for (let i = 0; i < noise.length; i++) noise[i] = rand() * 2 - 1;

        const numFrames = Math.max(0, Math.floor((xPad.length - N) / hop) + 1);
        const yPad = new Float64Array(xPad.length + N);
        const wSum = new Float64Array(xPad.length + N);
        const re = new Float64Array(N);
        const im = new Float64Array(N);
        const prefPow = new Float64Array(halfN + 2);
        const envNarrow = new Float64Array(halfN + 1);
        const envHistory = new Float32Array(numFrames * (halfN + 1));
        const postRmsArr = new Float32Array(numFrames);

        const k200 = Math.max(1, Math.round(200 / binHz));
        const k5000 = Math.min(halfN, Math.round(5000 / binHz));
        const normFactor = 1 / Math.sqrt(N * 0.125);
        const floorScale = Math.pow(0.03, 0.66 - 1.0);

        for (let fIdx = 0; fIdx < numFrames; fIdx++) {
          const pos = fIdx * hop;
          for (let n = 0; n < N; n++) {
            re[n] = xPad[pos + n] * win[n];
            im[n] = 0;
          }
          DSP.fft(re, im);

          prefPow[0] = 0;
          let speechPow = 0;
          for (let k = 0; k <= halfN; k++) {
            const p = re[k] * re[k] + im[k] * im[k];
            prefPow[k + 1] = prefPow[k] + p;
            if (k >= k200 && k <= k5000) speechPow += p;
          }
          const speechRms = Math.sqrt(speechPow / Math.max(1, k5000 - k200 + 1)) * normFactor;

          for (let k = 1; k <= halfN; k++) {
            const nLo = narrowLo[k];
            const nHi = narrowHi[k];
            envNarrow[k] = Math.sqrt((prefPow[nHi + 1] - prefPow[nLo]) / (nHi - nLo + 1)) * normFactor;
          }

          const baseOff = fIdx * (halfN + 1);
          let postSq = 0;
          for (let k = 1; k <= halfN; k++) {
            const src = srcBin[k];
            const k0 = Math.max(1, Math.floor(src));
            const k1 = Math.min(halfN, k0 + 1);
            const eN = envNarrow[k0] + (envNarrow[k1] - envNarrow[k0]) * (src - k0);

            let shaped = eN;
            if (speechRms > 1e-6 && eN > 1e-8) {
              const rel = eN / speechRms;
              shaped = rel > 0.03 ? speechRms * Math.pow(rel, 0.66) : eN * floorScale;
            }
            const e = shaped * colourLUT[k];
            envHistory[baseOff + k] = e;
            postSq += e * e;
          }
          postRmsArr[fIdx] = Math.sqrt(postSq / halfN);
        }

        const activeRms = [];
        for (let fIdx = 0; fIdx < numFrames; fIdx++) {
          if (postRmsArr[fIdx] > 1e-4) activeRms.push(postRmsArr[fIdx]);
        }
        activeRms.sort((a, b) => a - b);
        const kneeRms = activeRms.length > 0 ? activeRms[Math.floor(activeRms.length * 0.50)] : 0.01;

        for (let fIdx = 0; fIdx < numFrames; fIdx++) {
          const pos = fIdx * hop;
          for (let n = 0; n < N; n++) {
            re[n] = noise[pos + n] * win[n];
            im[n] = 0;
          }
          DSP.fft(re, im);
          re[0] = 0;
          im[0] = 0;

          let smoothRms = 0;
          let wTot = 0;
          for (let df = -2; df <= 2; df++) {
            const nf = Math.min(numFrames - 1, Math.max(0, fIdx + df));
            const w = 3 - Math.abs(df);
            smoothRms += postRmsArr[nf] * w;
            wTot += w;
          }
          smoothRms /= wTot;

          let compGain = 1.0;
          if (smoothRms > kneeRms && kneeRms > 1e-7) {
            compGain = Math.pow(kneeRms / smoothRms, 0.55);
          }

          for (let k = 1; k <= halfN; k++) {
            let eSum = 0;
            for (let df = -2; df <= 2; df++) {
              const nf = Math.min(numFrames - 1, Math.max(0, fIdx + df));
              const w = 3 - Math.abs(df);
              eSum += envHistory[nf * (halfN + 1) + k] * w;
            }
            const g = (eSum / wTot) * compGain;
            re[k] *= g;
            im[k] *= g;
            if (k < halfN) {
              re[N - k] = re[k];
              im[N - k] = -im[k];
            }
          }
          DSP.ifft(re, im);
          for (let n = 0; n < N; n++) {
            const w = win[n];
            yPad[pos + n] += re[n] * w;
            wSum[pos + n] += w * w;
          }
        }

        const whOut = new Float32Array(cur.length);
        for (let i = 0; i < cur.length; i++) {
          const idx = i + pad;
          whOut[i] = wSum[idx] > 1e-6 ? yPad[idx] / wSum[idx] : 0;
        }
        const curRms = computeRms(cur);
        const whRms = computeRms(whOut);
        const gain = (curRms > 1e-5 && whRms > 1e-6) ? Math.max(0.5, Math.min(2.5, curRms / whRms)) : 1;
        const dry = 1 - whisper;
        for (let i = 0; i < cur.length; i++) {
          cur[i] = dry * cur[i] + whisper * (whOut[i] * gain);
        }
      }

      // 4. Bitcrush pass (sample-and-hold by crushRate, quantize to crushBits)
      if (!isCrushNeutral) {
        const steps = crushBits < 16 ? Math.pow(2, crushBits - 1) : 0;
        let held = 0;
        for (let i = 0; i < cur.length; i++) {
          if (i % crushRate === 0) {
            held = cur[i];
            if (steps > 0) {
              held = Math.round(held * steps) / steps;
            }
          }
          cur[i] = held;
        }
      }

      // 5. Final safety peak limit <= 1.0
      let peak = 0;
      for (let i = 0; i < cur.length; i++) {
        const a = Math.abs(cur[i]);
        if (a > peak) peak = a;
      }
      if (peak > 1.0) {
        const inv = 1.0 / peak;
        for (let i = 0; i < cur.length; i++) cur[i] *= inv;
      }

      return cur;
    };

    // Procedural stereo Reverb Impulse Responses
    const IR_SPECS = {
      room:      { dur: 0.45, rt60: 0.38, damp: 0.35, pre: 0.006, early: [[0.008, 0.5, -0.3], [0.014, 0.4, 0.35], [0.021, 0.3, -0.2]] },
      bathroom:  { dur: 0.65, rt60: 0.52, damp: 0.12, pre: 0.003, flutter: 0.011, early: [[0.004, 0.65, -0.4], [0.009, 0.55, 0.45], [0.015, 0.45, -0.3]] },
      car:       { dur: 0.22, rt60: 0.15, damp: 0.60, pre: 0.002, early: [[0.003, 0.6, -0.5], [0.006, 0.5, 0.5], [0.010, 0.3, 0.1]] },
      hall:      { dur: 1.60, rt60: 1.45, damp: 0.28, pre: 0.018, attack: 0.03, early: [[0.022, 0.4, -0.5], [0.035, 0.35, 0.45], [0.051, 0.28, -0.25]] },
      cathedral: { dur: 3.00, rt60: 2.75, damp: 0.32, pre: 0.030, attack: 0.07, early: [[0.038, 0.35, -0.6], [0.062, 0.30, 0.55], [0.095, 0.25, -0.35]] },
      cave:      { dur: 2.60, rt60: 2.30, damp: 0.48, pre: 0.025, early: [[0.045, 0.55, -0.65], [0.095, 0.48, 0.6], [0.165, 0.38, -0.4], [0.240, 0.28, 0.35]] },
      stadium:   { dur: 2.20, rt60: 1.90, damp: 0.38, pre: 0.035, early: [[0.075, 0.60, -0.5], [0.145, 0.50, 0.55], [0.220, 0.38, -0.45], [0.310, 0.26, 0.4]] },
      hangar:    { dur: 2.40, rt60: 2.15, damp: 0.20, pre: 0.022, flutter: 0.029, early: [[0.030, 0.5, -0.55], [0.058, 0.42, 0.5], [0.092, 0.35, -0.4]] },
      plate:     { dur: 1.35, rt60: 1.20, damp: 0.10, pre: 0.001, early: [[0.004, 0.4, -0.4], [0.009, 0.35, 0.4]] },
      spring:    { dur: 1.10, rt60: 0.90, damp: 0.22, pre: 0.002, spring: true, early: [[0.012, 0.5, -0.2], [0.027, 0.42, 0.2], [0.041, 0.32, -0.15]] },
      closet:    { dur: 0.18, rt60: 0.12, damp: 0.72, pre: 0.001, early: [[0.002, 0.55, -0.35], [0.004, 0.45, 0.35], [0.007, 0.25, -0.15]] },
      booth:     { dur: 0.28, rt60: 0.20, damp: 0.14, pre: 0.002, flutter: 0.005, early: [[0.003, 0.7, -0.45], [0.005, 0.6, 0.45], [0.009, 0.4, -0.3]] },
      stairwell: { dur: 1.45, rt60: 1.30, damp: 0.16, pre: 0.010, flutter: 0.018, early: [[0.012, 0.6, -0.5], [0.025, 0.52, 0.5], [0.041, 0.42, -0.4], [0.060, 0.32, 0.35]] },
      tunnel:    { dur: 2.10, rt60: 1.85, damp: 0.26, pre: 0.016, flutter: 0.024, early: [[0.020, 0.58, -0.6], [0.044, 0.48, 0.6], [0.078, 0.38, -0.5], [0.120, 0.30, 0.45]] },
      chamber:   { dur: 1.25, rt60: 1.10, damp: 0.18, pre: 0.012, attack: 0.012, early: [[0.015, 0.48, -0.45], [0.026, 0.42, 0.45], [0.039, 0.34, -0.3]] },
      cistern:   { dur: 3.40, rt60: 3.10, damp: 0.22, pre: 0.028, attack: 0.05, flutter: 0.034, early: [[0.035, 0.5, -0.6], [0.068, 0.44, 0.58], [0.112, 0.36, -0.45], [0.175, 0.28, 0.4]] },
      forest:    { dur: 1.80, rt60: 1.50, damp: 0.52, pre: 0.040, attack: 0.04, early: [[0.065, 0.45, -0.65], [0.130, 0.40, 0.65], [0.210, 0.32, -0.5], [0.310, 0.22, 0.45]] },
      bucket:    { dur: 0.38, rt60: 0.28, damp: 0.08, pre: 0.001, flutter: 0.003, spring: true, early: [[0.002, 0.75, -0.3], [0.005, 0.65, 0.3], [0.008, 0.50, -0.25]] },
    };

    DSP.makeIR = function makeIR(sr, type, seed) {
      sr = sr || DSP.SR;
      if (!type || type === 'none' || !IR_SPECS[type]) {
        const zL = new Float32Array(64);
        const zR = new Float32Array(64);
        zL[0] = 1;
        zR[0] = 1;
        return [zL, zR];
      }
      const spec = IR_SPECS[type];
      const len = Math.max(64, Math.round(spec.dur * sr));
      const L = new Float32Array(len);
      const R = new Float32Array(len);
      const rand = DSP.rng((seed || 1001) ^ type.length);

      const preSamples = Math.round((spec.pre || 0) * sr);
      const attackSamples = Math.max(1, Math.round((spec.attack || 0.004) * sr));
      const decayRate = Math.log(1000) / Math.max(0.05, spec.rt60);

      let lpL = 0;
      let lpR = 0;
      const flutterPeriod = spec.flutter ? Math.max(8, Math.round(spec.flutter * sr)) : 0;

      for (let i = preSamples; i < len; i++) {
        const rel = i - preSamples;
        const t = rel / sr;
        let env = Math.exp(-decayRate * t);
        if (rel < attackSamples) {
          env *= rel / attackSamples;
        }
        if (flutterPeriod > 0) {
          env *= 1 + 0.35 * Math.cos((2 * Math.PI * rel) / flutterPeriod);
        }

        let nL = (rand() * 2 - 1) * env;
        let nR = (rand() * 2 - 1) * env;

        if (spec.spring) {
          // Dispersive spring metallic chirp modulation
          const chirp = Math.sin(2 * Math.PI * (1200 * t + 280 * Math.sqrt(t))) * Math.exp(-t * 4.5);
          const bouncePeriod = Math.round(0.028 * sr);
          if (rel % bouncePeriod < 4) {
            nL += 0.6 * env * (rand() * 2 - 1);
            nR += 0.6 * env * (rand() * 2 - 1);
          }
          nL += 0.18 * chirp * env;
          nR -= 0.18 * chirp * env;
        }

        // Progressive high-frequency damping
        const dampCoeff = Math.min(0.92, spec.damp + 0.35 * (t / spec.dur));
        lpL = lpL * dampCoeff + nL * (1 - dampCoeff);
        lpR = lpR * dampCoeff + nR * (1 - dampCoeff);
        L[i] = lpL;
        R[i] = lpR;
      }

      // Add early reflections
      if (spec.early) {
        for (let e = 0; e < spec.early.length; e++) {
          const [delaySec, gain, pan] = spec.early[e];
          const idx = Math.round(delaySec * sr);
          if (idx > 0 && idx < len) {
            const gL = gain * Math.sqrt(0.5 * (1 - pan));
            const gR = gain * Math.sqrt(0.5 * (1 + pan));
            L[idx] += gL;
            R[idx] += gR;
          }
        }
      }

      // Smooth fade-out over final 20ms and normalize energy
      const fadeLen = Math.min(Math.round(0.02 * sr), len >> 2);
      for (let i = 0; i < fadeLen; i++) {
        const w = i / fadeLen;
        L[len - 1 - i] *= w;
        R[len - 1 - i] *= w;
      }

      let peak = 0;
      let sumSq = 0;
      for (let i = 0; i < len; i++) {
        const aL = Math.abs(L[i]);
        const aR = Math.abs(R[i]);
        if (aL > peak) peak = aL;
        if (aR > peak) peak = aR;
        sumSq += L[i] * L[i] + R[i] * R[i];
      }
      // Target consistent loudness across IR lengths while keeping peak <= 0.85
      const rmsNorm = sumSq > 1e-9 ? 0.35 / Math.sqrt(sumSq / sr) : 1;
      const scale = Math.min(rmsNorm, peak > 1e-9 ? 0.85 / peak : 1);
      for (let i = 0; i < len; i++) {
        L[i] *= scale;
        R[i] *= scale;
      }
      return [L, R];
    };

    // Voice envelope for background ducking (0..1 per hop; attack ~50ms, release ~400ms)
    DSP.voiceEnvelope = function voiceEnvelope(x, sr, hopSec) {
      sr = sr || DSP.SR;
      hopSec = hopSec || 0.02;
      if (!x || x.length === 0) return new Float32Array(0);
      const hop = Math.max(1, Math.round(sr * hopSec));
      const numHops = Math.max(1, Math.ceil(x.length / hop));
      const raw = new Float32Array(numHops);

      let maxRms = 0;
      for (let h = 0; h < numHops; h++) {
        const start = h * hop;
        const end = Math.min(x.length, start + hop);
        let sum = 0;
        for (let i = start; i < end; i++) {
          const v = x[i];
          sum += v * v;
        }
        const rms = Math.sqrt(sum / Math.max(1, end - start));
        raw[h] = rms;
        if (rms > maxRms) maxRms = rms;
      }

      const env = new Float32Array(numHops);
      if (maxRms < 1e-5) return env;

      const gate = maxRms * 0.08;
      const ref = maxRms * 0.55;
      const att = 1 - Math.exp(-hopSec / 0.05);
      const rel = 1 - Math.exp(-hopSec / 0.40);

      let cur = 0;
      for (let h = 0; h < numHops; h++) {
        const r = raw[h];
        const target = r <= gate ? 0 : Math.min(1, (r - gate) / Math.max(1e-6, ref - gate));
        const coeff = target > cur ? att : rel;
        cur += (target - cur) * coeff;
        env[h] = Math.max(0, Math.min(1, cur));
      }
      return env;
    };

    // 16-bit PCM RIFF WAV encoder
    // PCM WAV, 16-bit (with TPDF dither, so quiet fades keep their low-level detail instead of a stepped
    // distortion) or 24-bit
    DSP.encodeWav = function encodeWav(channels, sr, bits) {
      sr = sr || DSP.SR;
      bits = bits === 24 ? 24 : 16;
      const chList = Array.isArray(channels) && channels.length > 0 ? channels : [new Float32Array(0)];
      const numCh = chList.length;
      const numSamples = chList[0].length;
      const bytesPerSample = bits / 8;
      const blockAlign = numCh * bytesPerSample;
      const dataSize = numSamples * blockAlign;
      const buf = new ArrayBuffer(44 + dataSize);
      const view = new DataView(buf);

      function writeStr(offset, s) {
        for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
      }

      writeStr(0, 'RIFF');
      view.setUint32(4, 36 + dataSize, true);
      writeStr(8, 'WAVE');
      writeStr(12, 'fmt ');
      view.setUint32(16, 16, true);
      view.setUint16(20, 1, true); // PCM
      view.setUint16(22, numCh, true);
      view.setUint32(24, sr, true);
      view.setUint32(28, sr * blockAlign, true);
      view.setUint16(32, blockAlign, true);
      view.setUint16(34, bits, true);
      writeStr(36, 'data');
      view.setUint32(40, dataSize, true);

      let offset = 44;
      if (bits === 24) {
        for (let i = 0; i < numSamples; i++) {
          for (let c = 0; c < numCh; c++) {
            const s = Math.max(-1, Math.min(1, chList[c][i] || 0));
            let pcm = Math.round(s * 8388607);
            if (pcm < 0) pcm += 16777216;
            view.setUint8(offset, pcm & 255);
            view.setUint8(offset + 1, (pcm >> 8) & 255);
            view.setUint8(offset + 2, (pcm >> 16) & 255);
            offset += 3;
          }
        }
        return new Uint8Array(buf);
      }
      // TPDF dither: two uniform randoms of one LSB, from a fixed seed (the same file every time)
      let seed = 22222;
      const rnd = function () {
        seed = (seed * 16807) % 2147483647;
        return seed / 2147483647;
      };
      for (let i = 0; i < numSamples; i++) {
        for (let c = 0; c < numCh; c++) {
          const s = Math.max(-1, Math.min(1, chList[c][i] || 0));
          const d = rnd() - rnd();
          const pcm = Math.max(-32768, Math.min(32767, Math.round(s * 32767 + d)));
          view.setInt16(offset, pcm, true);
          offset += 2;
        }
      }
      return new Uint8Array(buf);
    };

    // CBR MP3 encoder via lamejs
    DSP.encodeMp3 = function encodeMp3(channels, sr, kbps, lamejsLib, onProgress) {
      sr = sr || DSP.SR;
      kbps = kbps || 192;
      const lib = lamejsLib || (typeof lamejs !== 'undefined' ? lamejs : null);
      if (!lib || !lib.Mp3Encoder) {
        throw new Error('lamejs.Mp3Encoder is not available');
      }
      const chList = Array.isArray(channels) && channels.length > 0 ? channels : [new Float32Array(0)];
      const numCh = chList.length >= 2 ? 2 : 1;
      const len = chList[0].length;

      function floatToInt16(f32) {
        const out = new Int16Array(f32.length);
        for (let i = 0; i < f32.length; i++) {
          const s = Math.max(-1, Math.min(1, f32[i] || 0));
          out[i] = s < 0 ? Math.round(s * 32768) : Math.round(s * 32767);
        }
        return out;
      }

      const left16 = floatToInt16(chList[0]);
      const right16 = numCh === 2 ? floatToInt16(chList[1]) : null;
      const encoder = new lib.Mp3Encoder(numCh, sr, kbps);
      const chunkSize = 1152;
      const chunks = [];
      let totalBytes = 0;
      let lastReport = 0;

      for (let i = 0; i < len; i += chunkSize) {
        const lSub = left16.subarray(i, i + chunkSize);
        let mp3buf;
        if (numCh === 2) {
          const rSub = right16.subarray(i, i + chunkSize);
          mp3buf = encoder.encodeBuffer(lSub, rSub);
        } else {
          mp3buf = encoder.encodeBuffer(lSub);
        }
        if (mp3buf && mp3buf.length > 0) {
          const u8 = new Uint8Array(mp3buf.buffer, mp3buf.byteOffset, mp3buf.byteLength);
          chunks.push(new Uint8Array(u8));
          totalBytes += u8.byteLength;
        }
        if (onProgress && len > 0) {
          const prog = Math.min(1, (i + chunkSize) / len);
          if (prog - lastReport >= 0.05 || prog === 1) {
            lastReport = prog;
            onProgress(prog);
          }
        }
      }

      const tail = encoder.flush();
      if (tail && tail.length > 0) {
        const u8 = new Uint8Array(tail.buffer, tail.byteOffset, tail.byteLength);
        chunks.push(new Uint8Array(u8));
        totalBytes += u8.byteLength;
      }
      if (onProgress) onProgress(1);

      const out = new Uint8Array(totalBytes);
      let pos = 0;
      for (let c = 0; c < chunks.length; c++) {
        out.set(chunks[c], pos);
        pos += chunks[c].byteLength;
      }
      const info = lameInfoFrame(out, len, 576);
      if (!info) return out;
      const tagged = new Uint8Array(info.length + out.length);
      tagged.set(info, 0);
      tagged.set(out, info.length);
      return tagged;
    };

    // An "Info" frame (the Xing / LAME tag) to go in front of the MP3 frames: decoders that read it (ffmpeg, so
    // Chrome and Edge, and most players) drop LAME's encoder delay (576 samples) and the padding of the last
    // frame, so the MP3 decodes to the mix sample for sample (it decoded 25 ms late and up to 1,600 samples
    // longer than the WAV). lamejs writes none and its wrapper stays unmodified, so the tag is made here.
    // audio: MPEG-1 Layer III frames (no CRC), samples: per channel. null when the frames are not as expected.
    function lameInfoFrame(audio, samples, encDelay) {
      const BR = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
      const RATES = [44100, 48000, 32000, 0];
      const headerAt = function (o) {
        if (o + 4 > audio.length || audio[o] !== 0xff || audio[o + 1] !== 0xfb) return null;
        const br = BR[audio[o + 2] >> 4];
        const sr = RATES[(audio[o + 2] >> 2) & 3];
        if (!br || !sr) return null;
        return { br: br, sr: sr, len: Math.floor((144000 * br) / sr) + ((audio[o + 2] >> 1) & 1), mono: (audio[o + 3] >> 6) === 3 };
      };
      const first = headerAt(0);
      if (!first) return null;
      let frames = 0;
      let o = 0;
      while (o < audio.length) {
        const h = headerAt(o);
        if (!h) return null;
        frames++;
        o += h.len;
      }
      if (o !== audio.length) return null;
      const endPad = frames * 1152 - encDelay - samples;
      if (endPad < 0 || endPad > 4095) return null;

      // CRC-16 (polynomial 0x8005, reflected, start 0), as LAME computes its tag and music CRCs
      const table = new Uint16Array(256);
      for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xa001 : c >>> 1;
        table[n] = c;
      }
      const crc16 = function (bytes, from, to) {
        let c = 0;
        for (let i = from; i < to; i++) c = (c >>> 8) ^ table[(c ^ bytes[i]) & 0xff];
        return c;
      };

      const minSize = first.mono ? 177 : 192;
      let tagBr = first.br;
      let tagBrIdx = audio[2] >> 4;
      if (Math.floor((144000 * tagBr) / first.sr) < minSize) {
        tagBrIdx = -1;
        for (let idx = 1; idx < BR.length; idx++) {
          if (BR[idx] && Math.floor((144000 * BR[idx]) / first.sr) >= minSize) {
            tagBrIdx = idx;
            tagBr = BR[idx];
            break;
          }
        }
        if (tagBrIdx === -1) return null;
      }
      const size = Math.floor((144000 * tagBr) / first.sr);
      const tag = new Uint8Array(size);
      tag[0] = 0xff;
      tag[1] = 0xfb;
      tag[2] = (tagBrIdx << 4) | (audio[2] & 0x0d);
      tag[3] = audio[3];
      let p = 4 + (first.mono ? 17 : 32); // after the (empty) side information
      const put = function (v, n) {
        for (let k = n - 1; k >= 0; k--) tag[p++] = (v >>> (8 * k)) & 0xff;
      };
      put(0x496e666f, 4);                 // "Info": constant bitrate
      put(0x0f, 4);                       // frames, bytes, TOC and quality follow
      put(frames, 4);                     // audio frames (this one not counted)
      put(size + audio.length, 4);        // bytes, this frame included
      for (let i = 0; i < 100; i++) tag[p++] = Math.floor((i * 256) / 100); // TOC of a constant bitrate
      put(0, 4);                          // quality
      const version = 'LAME3.98r';        // what lamejs is a port of
      for (let i = 0; i < 9; i++) tag[p++] = version.charCodeAt(i);
      tag[p++] = 0x01;                    // tag revision 0, constant bitrate
      tag[p++] = 0;                       // lowpass: not given
      p += 8;                             // replay gain: none
      tag[p++] = 0;                       // encoding flags, ATH type
      tag[p++] = Math.min(255, first.br);
      put((encDelay << 12) | endPad, 3);  // the samples a decoder drops at the start and the end
      tag[p++] = (first.sr === 44100 ? 0x40 : first.sr === 48000 ? 0x80 : 0) | (first.mono ? 0 : 0x04);
      tag[p++] = 0;                       // MP3 gain
      p += 2;                             // preset, surround: none
      put(size + audio.length, 4);        // music length, this frame included
      put(crc16(audio, 0, audio.length), 2);
      put(crc16(tag, 0, p), 2);           // the tag's own CRC, over everything before it
      return tag;
    }
  }

  VFX.defineDSP = defineDSP;
  VFX.DSP = VFX.DSP || {};
  defineDSP(VFX.DSP);

  if (typeof module === 'object' && module.exports) {
    module.exports = VFX;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : window));
