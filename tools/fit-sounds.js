'use strict';
// Fit procedural event sounds in src/js/scenes.js (e.g. the dog's barks) to real reference recordings
// listed in tools/references.json.
//
//   node tools/fit-sounds.js [scene ...]     fit all references (or only the named scenes)
//
// Downloads any missing reference into refs/ (git-ignored), measures it with tools/sound-analysis.js,
// then repeatedly synthesizes / measures / adjusts until the procedural version's fingerprint matches,
// and writes the fitted parameters into the generated blocks of src/js/scenes.js. The recordings
// themselves never ship: only a few hundred numbers per sound end up in the app.

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const A = require('./sound-analysis.js');

const ROOT = path.join(__dirname, '..');
const SCENES_FILE = path.join(ROOT, 'src/js/scenes.js');
const UA = 'Mozilla/5.0 (compatible; VoiceFXStudio-asset-research/1.0)';

function loadScenes() {
  // Fresh copy of the scene module (it re-reads the spec blocks we may have just rewritten)
  delete require.cache[require.resolve('../src/js/scenes.js')];
  require('../src/js/scenes.js');
  return globalThis.VFX.SC;
}

function ensureReference(ref) {
  const file = path.join(ROOT, ref.file);
  if (fs.existsSync(file)) return file;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  console.log(`  downloading ${ref.download}`);
  execFileSync('curl', ['-s', '-f', '-L', '-m', '300', '-A', UA, '-o', file, ref.download]);
  return file;
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---- Event sounds (e.g. dog barks): find each event in the reference and store, per 5.8 ms frame,
// its pitch, voicing and 32-band spectral shape. scenes.js rebuilds events from these frames.
const EV_HOP = 256;

function frameF0(x, centre, sr) {
  const W = 2048;
  const M = 4096;
  const re = new Float64Array(M);
  const im = new Float64Array(M);
  let mean = 0;
  for (let i = 0; i < W; i++) mean += x[Math.max(0, Math.min(x.length - 1, centre - W / 2 + i))] || 0;
  mean /= W;
  for (let i = 0; i < W; i++) {
    const v = (x[centre - W / 2 + i] || 0) - mean;
    re[i] = v * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (W - 1)));
  }
  const DSP = globalThis.VFX.DSP;
  DSP.fft(re, im);
  const mag = new Float64Array(M / 2);
  for (let k = 0; k < M / 2; k++) mag[k] = Math.sqrt(re[k] * re[k] + im[k] * im[k]);
  // Pitch by subharmonic summation: a candidate f0 scores the (log) energy at its first 8 harmonics.
  // The true fundamental collects all of them; its 2nd harmonic only every other one (no octave errors).
  const at = (hz) => {
    const p = (hz * M) / sr;
    const k = Math.floor(p);
    if (k + 1 >= M / 2) return 0;
    return mag[k] * (1 - (p - k)) + mag[k + 1] * (p - k);
  };
  let bestF = 0;
  let bestS = -Infinity;
  for (let f0 = 80; f0 <= 600; f0 += 1) {
    let s = 0;
    for (let h = 1; h <= 8; h++) s += Math.pow(0.86, h - 1) * Math.log(1e-9 + at(f0 * h));
    if (s > bestS) { bestS = s; bestF = f0; }
  }
  // Voicing from the normalized autocorrelation at that period
  for (let k = 0; k < M; k++) {
    re[k] = k < M / 2 ? mag[k] * mag[k] : 0;
    im[k] = 0;
  }
  for (let k = 1; k < M / 2; k++) re[M - k] = re[k];
  DSP.ifft(re, im);
  const r0 = re[0] || 1e-12;
  const lag = Math.round(sr / bestF);
  let rv = 0;
  for (let l = lag - 2; l <= lag + 2; l++) rv = Math.max(rv, (re[l] / r0) * (W / (W - l)));
  return { f0: bestF, voicing: clamp((rv - 0.3) / 0.5, 0, 1) };
}

function median5(arr) {
  return arr.map((_, i) => {
    const w = arr.slice(Math.max(0, i - 2), i + 3).filter((v) => v > 0).sort((a, b) => a - b);
    return w.length ? w[Math.floor(w.length / 2)] : 0;
  });
}

function analyzeEvents(L, R) {
  const sr = A.SR;
  const x = new Float32Array(L.length);
  for (let i = 0; i < x.length; i++) x[i] = 0.5 * (L[i] + R[i]);
  const N = A.N;
  const frames = Math.floor((x.length - N) / EV_HOP);
  const DSP = globalThis.VFX.DSP;
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  const bandDb = [];
  const energy = new Float64Array(frames);
  for (let f = 0; f < frames; f++) {
    for (let i = 0; i < N; i++) {
      re[i] = x[f * EV_HOP + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)));
      im[i] = 0;
    }
    DSP.fft(re, im);
    const row = [];
    let e = 0;
    for (let b = 0; b < A.NUM_BANDS; b++) {
      const k0 = Math.max(1, Math.round((A.EDGES[b] * N) / sr));
      const k1 = Math.max(k0 + 1, Math.min(N / 2, Math.round((A.EDGES[b + 1] * N) / sr)));
      let p = 0;
      for (let k = k0; k < k1; k++) p += re[k] * re[k] + im[k] * im[k];
      e += p;
      row.push(10 * Math.log10(p / (k1 - k0) + 1e-12));
    }
    bandDb.push(row);
    energy[f] = 10 * Math.log10(e + 1e-12);
  }
  const top = Math.max(...energy);
  // Active frames: within 38 dB of the loudest frame; merge gaps up to 4 frames; keep events >= 10 frames
  const active = Array.from(energy, (e) => e > top - 38);
  const events = [];
  let f = 0;
  while (f < frames) {
    if (!active[f]) { f++; continue; }
    let end = f;
    let gap = 0;
    let g = f;
    while (g < frames && gap <= 4) {
      if (active[g]) { end = g; gap = 0; } else gap++;
      g++;
    }
    if (end - f + 1 >= 10) events.push({ start: f, end });
    f = end + 1;
  }
  const out = [];
  for (const ev of events) {
    let evMax = -1e9;
    for (let k = ev.start; k <= ev.end; k++) evMax = Math.max(evMax, ...bandDb[k]);
    const pitch = [];
    for (let k = ev.start; k <= ev.end; k++) pitch.push(frameF0(x, k * EV_HOP + N / 2, sr));
    const f0s = median5(pitch.map((p) => (p.voicing > 0.05 ? p.f0 : 0)));
    const bytes = [];
    for (let k = ev.start; k <= ev.end; k++) {
      const p = pitch[k - ev.start];
      const f0 = f0s[k - ev.start];
      bytes.push(p.voicing > 0.05 && f0 > 0 ? clamp(Math.round(f0 / 4), 1, 255) : 0);
      bytes.push(Math.round(p.voicing * 255));
      for (let b = 0; b < A.NUM_BANDS; b++) bytes.push(clamp(Math.round(evMax - bandDb[k][b]), 0, 255));
    }
    let peakE = -1e9;
    for (let k = ev.start; k <= ev.end; k++) peakE = Math.max(peakE, energy[k]);
    out.push({
      t: +((ev.start * EV_HOP) / sr).toFixed(3),
      g: +(peakE - top).toFixed(1),
      d: Buffer.from(bytes).toString('base64'),
    });
  }
  // Rhythm: onset-to-onset intervals; > 0.8 s starts a new burst
  const ioi = [];
  for (let i = 1; i < out.length; i++) ioi.push(+(out[i].t - out[i - 1].t).toFixed(3));
  const within = ioi.filter((v) => v <= 0.8);
  const between = ioi.filter((v) => v > 0.8);
  const sizes = [];
  let size = 1;
  for (const v of ioi) {
    if (v <= 0.8) size++;
    else { sizes.push(size); size = 1; }
  }
  sizes.push(size);
  return {
    hop: EV_HOP,
    bandsPerFrame: A.NUM_BANDS,
    events: out.map((e) => ({ g: e.g, d: e.d })),
    within: within.length ? within : [0.35],
    between: between.length ? between : [2.0],
    sizes,
  };
}

function writeBlock(name, constName, obj, comment) {
  const src = fs.readFileSync(SCENES_FILE, 'utf8');
  const begin = `/* ${name}:BEGIN */`;
  const end = `/* ${name}:END */`;
  const a = src.indexOf(begin);
  const b = src.indexOf(end);
  if (a < 0 || b < a) throw new Error(`block ${name} not found in scenes.js`);
  const indent = '    ';
  const lines = [`const ${constName} = {`];
  for (const [k, v] of Object.entries(obj)) {
    if (comment && comment[k]) lines.push(`  // ${comment[k]}`);
    lines.push(`  '${k}': ${JSON.stringify(v)},`);
  }
  lines.push('};');
  const body = lines.map((l) => indent + l).join('\n');
  fs.writeFileSync(SCENES_FILE, src.slice(0, a + begin.length) + '\n' + body + '\n' + indent + src.slice(b), 'utf8');
}

function readBlock(SC, key) {
  return Object.assign({}, SC[key] || {});
}

async function main() {
  const only = process.argv.slice(2);
  const refs = JSON.parse(fs.readFileSync(path.join(__dirname, 'references.json'), 'utf8')).references
    .filter((r) => only.length === 0 || only.includes(r.scene));
  const allRefs = JSON.parse(fs.readFileSync(path.join(__dirname, 'references.json'), 'utf8')).references;
  const comments = {};
  for (const r of allRefs) comments[r.scene] = `${r.scene}: from ${r.source} "${r.title}" (${r.license}) ${r.page}`;
  let SC = loadScenes();
  const eventSets = readBlock(SC, 'EVENT_SETS');
  let wroteEvents = false;
  for (const ref of refs) {
    console.log(`== ${ref.scene} <- ${ref.source} "${ref.title}" (${ref.license})`);
    const file = ensureReference(ref);
    const audio = A.loadAudio(file, { start: ref.start, duration: ref.duration });
    if (ref.type === 'events') {
      const set = analyzeEvents(...audio);
      eventSets[ref.scene] = set;
      wroteEvents = true;
      const bytes = set.events.reduce((a, e) => a + e.d.length, 0);
      console.log(`  ${set.events.length} events, ${bytes} base64 chars, burst sizes ${set.sizes.join(',')}, within ${set.within.join(',')} s, between ${set.between.join(',')} s`);
    }
  }
  if (wroteEvents) writeBlock('EVENT_SETS', 'EVENT_SETS', eventSets, comments);
  SC = loadScenes();
  console.log(`Event sets in scenes.js: ${Object.keys(SC.EVENT_SETS).join(', ')}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
