'use strict';
// Sound "fingerprint" analysis used to match procedural scenes to real reference recordings.
//
//   node tools/sound-analysis.js <a.wav> [b.wav]     print the fingerprint of a, or compare a (reference) with b
//
// Fingerprint (all levels in dB):
//   bands      long-term level of 32 log-spaced bands (40 Hz - 18 kHz), relative to the loudest band
//   envStd     how much each band's level fluctuates over time (std of the band envelope)
//   envSkew    skewness of each band envelope (> 0 = sparse spikes on a quieter bed, e.g. rain drops)
//   mod        per band group (8 groups of 4 bands): share of envelope fluctuation in each modulation
//              octave 0.25-0.5 ... 32-64 Hz (slow swells vs. fast flicker)
//   bandCorr   mean correlation between neighbouring band envelopes (broadband events vs. independent noise)
//   stereo     per band group: correlation of left and right
//   tones      steady sinusoidal peaks standing out of the noise floor (motor whine, hum)
//   onsetRate  transient onsets per second
//   peak999Db  99.9th-percentile sample level relative to RMS (how spiky the waveform is)
// Decoding uses ffmpeg (C:/ffmpeg or PATH) so any format works; everything is analysed at 44.1 kHz.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

require('../src/js/dsp.js');
const DSP = globalThis.VFX.DSP;

const SR = 44100;
const N = 1024;
const HOP = 256;
const FRAME_RATE = SR / HOP;
const NUM_BANDS = 32;
const GROUPS = 8;
const MOD_EDGES = [0.25, 0.5, 1, 2, 4, 8, 16, 32, 64];

function findFfmpeg() {
  for (const p of ['C:/ffmpeg/ffmpeg.exe', 'C:/ffmpeg/bin/ffmpeg.exe', 'ffmpeg']) {
    try {
      if (p.includes('/') && !fs.existsSync(p)) continue;
      execFileSync(p, ['-version'], { stdio: 'ignore' });
      return p;
    } catch (_) {}
  }
  throw new Error('ffmpeg not found');
}

// Decode any audio file to stereo Float32 at 44.1 kHz. opts: { start, duration } in seconds.
function loadAudio(file, opts) {
  opts = opts || {};
  const tmp = path.join(os.tmpdir(), 'vfx-an-' + process.pid + '-' + Date.now() + '.f32');
  const args = ['-v', 'error', '-y'];
  if (opts.start) args.push('-ss', String(opts.start));
  if (opts.duration) args.push('-t', String(opts.duration));
  args.push('-i', file, '-f', 'f32le', '-ac', '2', '-ar', String(SR), tmp);
  execFileSync(findFfmpeg(), args);
  const buf = fs.readFileSync(tmp);
  fs.unlinkSync(tmp);
  const all = new Float32Array(buf.buffer, buf.byteOffset, buf.length / 4);
  const n = all.length / 2;
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    L[i] = all[2 * i];
    R[i] = all[2 * i + 1];
  }
  return [L, R];
}

function bandEdges() {
  const lo = 40;
  const hi = 18000;
  const edges = [];
  for (let b = 0; b <= NUM_BANDS; b++) edges.push(lo * Math.pow(hi / lo, b / NUM_BANDS));
  return edges;
}
const EDGES = bandEdges();
const BAND_BINS = EDGES.slice(0, -1).map((f, b) => {
  const k0 = Math.max(1, Math.round((f * N) / SR));
  const k1 = Math.max(k0 + 1, Math.round((EDGES[b + 1] * N) / SR));
  return [k0, Math.min(N / 2, k1)];
});

function stats(arr) {
  let m = 0;
  for (const v of arr) m += v;
  m /= arr.length;
  let v2 = 0;
  let v3 = 0;
  for (const v of arr) {
    const d = v - m;
    v2 += d * d;
    v3 += d * d * d;
  }
  v2 /= arr.length;
  v3 /= arr.length;
  const sd = Math.sqrt(v2);
  return { mean: m, std: sd, skew: sd > 1e-9 ? v3 / (sd * sd * sd) : 0 };
}

function corr(a, b) {
  const sa = stats(a);
  const sb = stats(b);
  if (sa.std < 1e-9 || sb.std < 1e-9) return 0;
  let c = 0;
  for (let i = 0; i < a.length; i++) c += (a[i] - sa.mean) * (b[i] - sb.mean);
  return c / (a.length * sa.std * sb.std);
}

// Power share of x (frame-rate series) in each modulation octave
function modulationProfile(x) {
  let n = 1;
  while (n < x.length) n <<= 1;
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  const s = stats(x);
  for (let i = 0; i < x.length; i++) re[i] = (x[i] - s.mean) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (x.length - 1)));
  DSP.fft(re, im);
  const out = new Array(MOD_EDGES.length - 1).fill(0);
  let tot = 0;
  for (let k = 1; k < n / 2; k++) {
    const f = (k * FRAME_RATE) / n;
    const p = re[k] * re[k] + im[k] * im[k];
    for (let m = 0; m < out.length; m++) {
      if (f >= MOD_EDGES[m] && f < MOD_EDGES[m + 1]) { out[m] += p; tot += p; break; }
    }
  }
  return out.map((p) => (tot > 0 ? p / tot : 0));
}

function analyze(L, R) {
  const frames = Math.floor((L.length - N) / HOP);
  if (frames < 8) throw new Error('clip too short to analyze');
  const win = new Float64Array(N);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1));
  const env = Array.from({ length: NUM_BANDS }, () => new Float64Array(frames));
  const cross = new Float64Array(GROUPS);
  const pl = new Float64Array(GROUPS);
  const pr = new Float64Array(GROUPS);
  const fineN = 8192;
  const fine = new Float64Array(fineN / 2);
  let fineCount = 0;
  const reL = new Float64Array(N);
  const imL = new Float64Array(N);
  const reR = new Float64Array(N);
  const imR = new Float64Array(N);
  const flux = new Float64Array(frames);
  let prevMag = null;

  for (let f = 0; f < frames; f++) {
    const s = f * HOP;
    for (let i = 0; i < N; i++) {
      reL[i] = L[s + i] * win[i]; imL[i] = 0;
      reR[i] = R[s + i] * win[i]; imR[i] = 0;
    }
    DSP.fft(reL, imL);
    DSP.fft(reR, imR);
    const mag = new Float64Array(N / 2);
    for (let k = 1; k < N / 2; k++) {
      mag[k] = Math.sqrt(0.5 * (reL[k] * reL[k] + imL[k] * imL[k] + reR[k] * reR[k] + imR[k] * imR[k]));
    }
    for (let b = 0; b < NUM_BANDS; b++) {
      const [k0, k1] = BAND_BINS[b];
      let p = 0;
      for (let k = k0; k < k1; k++) {
        p += mag[k] * mag[k];
        const g = Math.floor(b / (NUM_BANDS / GROUPS));
        cross[g] += reL[k] * reR[k] + imL[k] * imR[k];
        pl[g] += reL[k] * reL[k] + imL[k] * imL[k];
        pr[g] += reR[k] * reR[k] + imR[k] * imR[k];
      }
      env[b][f] = 10 * Math.log10(p / (k1 - k0) + 1e-12);
    }
    if (prevMag) {
      let fl = 0;
      for (let k = 1; k < N / 2; k++) fl += Math.max(0, Math.log(mag[k] + 1e-9) - Math.log(prevMag[k] + 1e-9));
      flux[f] = fl;
    }
    prevMag = mag;
  }

  // Fine long-term spectrum for tonal peaks (every 4th 8192 block)
  const fre = new Float64Array(fineN);
  const fim = new Float64Array(fineN);
  for (let s = 0; s + fineN < L.length; s += fineN * 2) {
    for (let i = 0; i < fineN; i++) {
      fre[i] = 0.5 * (L[s + i] + R[s + i]) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (fineN - 1)));
      fim[i] = 0;
    }
    DSP.fft(fre, fim);
    for (let k = 0; k < fineN / 2; k++) fine[k] += fre[k] * fre[k] + fim[k] * fim[k];
    fineCount++;
  }
  const fineDb = Array.from(fine, (p) => 10 * Math.log10(p / Math.max(1, fineCount) + 1e-12));
  const tones = [];
  for (let k = Math.round((60 * fineN) / SR); k < Math.round((12000 * fineN) / SR); k++) {
    const lo = Math.max(1, k - 40);
    const hi = Math.min(fineN / 2 - 1, k + 40);
    const nb = fineDb.slice(lo, hi).sort((a, b) => a - b);
    const floor = nb[Math.floor(nb.length / 2)];
    if (fineDb[k] > fineDb[k - 1] && fineDb[k] >= fineDb[k + 1] && fineDb[k] - floor > 8) {
      tones.push({ freq: Math.round((k * SR) / fineN), above: +(fineDb[k] - floor).toFixed(1), level: fineDb[k] });
    }
  }
  tones.sort((a, b) => b.above - a.above);

  const bandsAbs = env.map((e) => 10 * Math.log10(e.reduce((a, v) => a + Math.pow(10, v / 10), 0) / e.length));
  const top = Math.max(...bandsAbs);
  const envStats = env.map((e) => stats(e));
  const mod = [];
  const bandCorrs = [];
  for (let g = 0; g < GROUPS; g++) {
    const per = NUM_BANDS / GROUPS;
    const prof = new Array(MOD_EDGES.length - 1).fill(0);
    for (let b = g * per; b < (g + 1) * per; b++) {
      modulationProfile(env[b]).forEach((v, i) => { prof[i] += v / per; });
    }
    mod.push(prof.map((v) => +v.toFixed(3)));
  }
  for (let b = 0; b + 1 < NUM_BANDS; b++) bandCorrs.push(corr(env[b], env[b + 1]));

  // Onsets: spectral-flux peaks above median + 3 * MAD, at least 50 ms apart
  const fl = Array.from(flux).sort((a, b) => a - b);
  const med = fl[Math.floor(fl.length / 2)];
  const mad = Array.from(flux, (v) => Math.abs(v - med)).sort((a, b) => a - b)[Math.floor(fl.length / 2)];
  let onsets = 0;
  let last = -1e9;
  for (let f = 1; f + 1 < frames; f++) {
    if (flux[f] > med + 3 * mad && flux[f] >= flux[f - 1] && flux[f] >= flux[f + 1] && f - last > 0.05 * FRAME_RATE) {
      onsets++;
      last = f;
    }
  }

  let sumSq = 0;
  let peak = 0;
  for (let i = 0; i < L.length; i++) {
    sumSq += L[i] * L[i] + R[i] * R[i];
    peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  }
  // Robust peakiness: 99.9th percentile of |sample| relative to RMS (one stray bump cannot move it much)
  const absS = new Float32Array(Math.ceil(L.length / 2));
  for (let i = 0, j = 0; i < L.length; i += 2, j++) absS[j] = Math.max(Math.abs(L[i]), Math.abs(R[i]));
  absS.sort();
  const p999 = absS[Math.min(absS.length - 1, Math.floor(absS.length * 0.999))];
  return {
    seconds: +(L.length / SR).toFixed(2),
    peak999Db: +(20 * Math.log10(p999 / Math.sqrt(sumSq / (2 * L.length)) + 1e-12)).toFixed(1),
    rmsDb: +(10 * Math.log10(sumSq / (2 * L.length))).toFixed(1),
    crestDb: +(20 * Math.log10(peak / Math.sqrt(sumSq / (2 * L.length)))).toFixed(1),
    bandFreqs: EDGES.slice(0, -1).map((f, b) => Math.round(Math.sqrt(f * EDGES[b + 1]))),
    bands: bandsAbs.map((v) => +(v - top).toFixed(1)),
    envStd: envStats.map((s) => +s.std.toFixed(2)),
    envSkew: envStats.map((s) => +s.skew.toFixed(2)),
    mod,
    bandCorr: +(bandCorrs.reduce((a, v) => a + v, 0) / bandCorrs.length).toFixed(3),
    stereo: Array.from(cross, (c, g) => +(c / Math.sqrt(pl[g] * pr[g] + 1e-20)).toFixed(3)),
    tones: tones.slice(0, 10),
    onsetRate: +(onsets / (L.length / SR)).toFixed(2),
  };
}

// Distances between a reference fingerprint and a candidate (lower = closer)
function compare(ref, cand) {
  const rms = (a, b) => Math.sqrt(a.reduce((s, v, i) => s + (v - b[i]) * (v - b[i]), 0) / a.length);
  // Ignore bands where the reference is > 60 dB down (empty), they are just noise floor
  const live = ref.bands.map((v) => v > -60);
  const pick = (arr) => arr.filter((_, i) => live[i]);
  const flatMod = (m) => m.reduce((a, r) => a.concat(r), []);
  return {
    spectrumDb: +rms(pick(ref.bands), pick(cand.bands)).toFixed(2),
    envStdDb: +rms(pick(ref.envStd), pick(cand.envStd)).toFixed(2),
    envSkew: +rms(pick(ref.envSkew), pick(cand.envSkew)).toFixed(2),
    modShare: +rms(flatMod(ref.mod), flatMod(cand.mod)).toFixed(3),
    bandCorr: +Math.abs(ref.bandCorr - cand.bandCorr).toFixed(3),
    stereo: +rms(ref.stereo, cand.stereo).toFixed(3),
    onsetRate: +(cand.onsetRate - ref.onsetRate).toFixed(2),
  };
}

module.exports = { SR, N, HOP, FRAME_RATE, NUM_BANDS, GROUPS, MOD_EDGES, EDGES, loadAudio, analyze, compare };

if (require.main === module) {
  const [a, b] = process.argv.slice(2);
  if (!a) {
    console.error('usage: node tools/sound-analysis.js <reference> [candidate]');
    process.exit(1);
  }
  const fa = analyze(...loadAudio(a));
  if (!b) {
    console.log(JSON.stringify(fa, null, 1));
  } else {
    const fb = analyze(...loadAudio(b));
    console.log(JSON.stringify(compare(fa, fb)));
  }
}
