'use strict';

// End-to-end test of the AI edition (dist/VoiceFX-AI.html) in headless Chrome and Edge, opened from disk, with the
// real models (tools/get-ai-models.js) on the graphics card:
//   a voice made from text (Kokoro) is transcribed back (Whisper) and must match; cutting two words from the
//   transcript cuts them from the voice; captions of the mix; a noisy recording is cleaned up (DeepFilterNet3) and
//   must come out cleaner; undo; nothing is fetched and the page reports no errors.
// Skips when the models folder is missing.
//
// usage: node tests/e2e-ai.js   (on Windows from PowerShell: headless Edge exits silently under Git Bash)
//        VFX_AI_MODELS=<folder> to point at the models

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { launch, findBrowser } = require('./cdp.js');
const { build, AI_FILE } = require('../build.js');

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

function allFiles(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...allFiles(p));
    else if (!/\.(tar\.gz|part)$/.test(e.name)) out.push(p);
  }
  return out;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(page, expr, ms = 30000) {
  const t0 = Date.now();
  for (;;) {
    if (await page.eval(expr).catch(() => false)) return;
    if (Date.now() - t0 > ms) throw new Error('timeout waiting for ' + expr);
    await sleep(100);
  }
}

// Word error rate (edit distance over words)
function wer(ref, hyp) {
  const d = Array.from({ length: ref.length + 1 }, (_, i) => [i].concat(new Array(hyp.length).fill(0)));
  for (let j = 1; j <= hyp.length; j++) d[0][j] = j;
  for (let i = 1; i <= ref.length; i++) {
    for (let j = 1; j <= hyp.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (ref[i - 1] === hyp[j - 1] ? 0 : 1));
  }
  return d[ref.length][hyp.length] / ref.length;
}
const words = (s) => s.toLowerCase().replace(/[^a-z' ]+/g, ' ').split(/\s+/).filter(Boolean);

const TEXT = 'The quick brown fox jumps over the lazy dog. Voice FX Studio runs entirely on this computer.';

async function run(browserName) {
  if (!findBrowser(browserName)) {
    console.log(`[SKIP] ${browserName} not installed`);
    return;
  }
  console.log(`[E2E-AI] ${browserName}`);
  const downloadDir = fs.mkdtempSync(path.join(os.tmpdir(), `vfx-ai-${browserName}-`));
  const browser = await launch({ browser: browserName, args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream'] });
  try {
    const page = await browser.openPage(pathToFileURL(AI_FILE).href, { downloadDir });
    await page.setViewport(1440, 920);
    await waitFor(page, 'Boolean(window.VFX && window.VFX.app && window.VFX.app.engine.getVoice(0) && window.VFX.app.engine.getVoice(0).hasAudio)');

    // 1. The AI edition shows its controls
    const ui = await page.eval(`(() => ({
      badge: document.getElementById('edition-badge').textContent.trim(),
      tools: !document.getElementById('ai-tools').hidden,
      tts: !document.getElementById('btn-tts').hidden,
      captions: !document.getElementById('btn-captions-srt').hidden,
      hooks: Boolean(window.VFX.app.ai),
      csp: document.querySelector('meta[http-equiv="Content-Security-Policy"]').content,
    }))()`);
    assert.equal(ui.badge, 'AI edition');
    assert.ok(ui.tools && ui.tts && ui.captions && ui.hooks, 'AI controls shown');
    assert.match(ui.csp, /'wasm-unsafe-eval'/);
    assert.match(ui.csp, /connect-src 'none'/);

    // 2. The models, chosen as files (as "Choose the files instead" does)
    const doc = await browser.send('DOM.getDocument', {}, page.sessionId);
    const { nodeId } = await browser.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#ai-files-input' }, page.sessionId);
    await browser.send('DOM.setFileInputFiles', { nodeId, files: allFiles(MODELS) }, page.sessionId);
    const ready = await page.eval(`window.VFX.app.ai.useFiles(document.getElementById('ai-files-input').files)`);
    assert.deepEqual(ready, { cleanup: true, whisper: true, kokoro: true }, 'every feature finds its files');
    const gpu = await page.eval(`window.VFX.app.ai.gpu()`);
    assert.ok(gpu && !gpu.fallback, 'a real graphics card through WebGPU: ' + JSON.stringify(gpu));
    console.log(`  GPU: ${gpu.vendor} ${gpu.architecture} ${gpu.description}`.trim());

    // 3. A voice from text (Kokoro on the GPU)
    let t0 = Date.now();
    const vi = await page.eval(`window.VFX.app.ai.speak(${JSON.stringify(TEXT)}, 'af_heart', 1)`);
    const speakSec = (Date.now() - t0) / 1000;
    assert.ok(vi >= 0, 'a voice was made');
    const made = await page.eval(`(() => {
      const app = window.VFX.app;
      const i = app.getActiveVoice();
      const info = app.engine.getVoice(i);
      let s = 0;
      for (let k = 0; k < info.raw.length; k++) s += info.raw[k] * info.raw[k];
      const st = document.getElementById('source-info').textContent;
      return { i, n: app.engine.voiceCount(), dur: info.raw.length / 44100, rms: Math.sqrt(s / info.raw.length), source: st };
    })()`);
    assert.ok(made.dur > 4 && made.dur < 12, 'speech length ' + made.dur);
    assert.ok(made.rms > 0.01, 'not silent: ' + made.rms);
    assert.match(made.source, /Voice from text · Heart/);
    console.log(`  Kokoro: ${made.dur.toFixed(1)} s of speech in ${speakSec.toFixed(1)} s (first run, model load included)`);

    // 4. Transcribed back (Whisper on the GPU)
    t0 = Date.now();
    assert.equal(await page.eval(`window.VFX.app.ai.transcribe()`), true);
    const trSec = (Date.now() - t0) / 1000;
    const tr = await page.eval(`window.VFX.app.engine.getVoice(window.VFX.app.getActiveVoice()).transcript`);
    const heard = tr.words.map((w) => w.text).join('');
    const rate = wer(words(TEXT), words(heard));
    console.log(`  Whisper: "${heard.trim()}" (${tr.language}, WER ${(rate * 100).toFixed(0)} %, ${trSec.toFixed(1)} s)`);
    assert.equal(tr.language, 'en');
    assert.ok(rate <= 0.15, 'Whisper hears what Kokoro said (WER ' + rate + ')');
    for (let k = 1; k < tr.words.length; k++) assert.ok(tr.words[k].start >= tr.words[k - 1].start - 1e-6, 'word times in order');
    assert.ok(tr.words[tr.words.length - 1].end <= made.dur + 0.05, 'words inside the recording');
    assert.ok(tr.words[0].start < 1.0, 'speech starts early');

    // 5. Cutting "brown fox" from the transcript cuts it from the voice
    const iBrown = tr.words.findIndex((w) => /brown/i.test(w.text));
    const iFox = tr.words.findIndex((w) => /fox/i.test(w.text));
    assert.ok(iBrown > 0 && iFox === iBrown + 1, 'found "brown fox"');
    const before = await page.eval(`window.VFX.app.engine.getTimeline().voices[${made.i}].voiceDur`);
    await page.eval(`window.VFX.app.ai.selectWords(${iBrown}, ${iFox})`);
    assert.equal(await page.eval(`window.VFX.app.ai.cutSelection()`), true);
    const after = await page.eval(`(() => ({ dur: window.VFX.app.engine.getTimeline().voices[${made.i}].voiceDur, text: window.VFX.app.ai.heardText(), clips: window.VFX.app.getClips(${made.i}).length, cut: document.querySelectorAll('#transcript-words .tw.cut').length }))()`);
    const gone = tr.words[iFox + 1].start - tr.words[iBrown].start;
    assert.ok(!/brown|fox/i.test(after.text), 'the words are gone: ' + after.text);
    assert.ok(/quick jumps/i.test(after.text), 'and the rest closes up: ' + after.text);
    assert.equal(after.clips, 2);
    assert.equal(after.cut, 2, 'two words shown as cut');
    assert.ok(Math.abs(before - after.dur - gone) < 0.12, `the voice is shorter by the words and their pause (${(before - after.dur).toFixed(3)} vs ${gone.toFixed(3)})`);

    // 6. Captions of the mix: the words that play, timed to the timeline
    const srt = await page.eval(`window.VFX.app.ai.captions('srt')`);
    assert.match(srt, /^1\n\d\d:\d\d:\d\d,\d\d\d --> \d\d:\d\d:\d\d,\d\d\d\n/);
    assert.ok(/quick/i.test(srt) && !/brown/i.test(srt), 'captions follow the cut');
    const vtt = await page.eval(`window.VFX.app.ai.captions('vtt')`);
    assert.ok(vtt.startsWith('WEBVTT\n\n'));
    const wordAt = await page.eval(`window.VFX.app.ai.wordTime(${iFox + 1})`);
    const clip2 = await page.eval(`window.VFX.app.engine.getVoice(${made.i}).clips[1]`);
    const vt = await page.eval(`window.VFX.app.engine.getTimeline().voices[${made.i}]`);
    assert.ok(Math.abs(wordAt - (vt.voiceStart + clip2.rel)) < 0.1, '"jumps" now starts where the second clip does');

    // 7. Undo puts the words back
    await page.eval(`(async () => { document.getElementById('btn-undo').click(); await new Promise((r) => setTimeout(r, 400)); })()`);
    const undone = await page.eval(`window.VFX.app.ai.heardText()`);
    assert.ok(/brown fox/i.test(undone), 'undo brings the words back: ' + undone);

    // 8. Cleanup: the speech with noise added comes out much closer to the speech
    const snr = await page.eval(`(async () => {
      const app = window.VFX.app;
      const clean = Float32Array.from(app.engine.getVoice(${made.i}).raw);
      let a = 12345;
      const rand = () => { a = (a * 1103515245 + 12345) >>> 0; return a / 4294967296; };
      const noisy = new Float32Array(clean.length);
      let hum = 0;
      for (let k = 0; k < clean.length; k++) {
        hum += 2 * Math.PI * 120 / 44100;
        noisy[k] = clean[k] + 0.06 * (rand() - 0.5) + 0.02 * Math.sin(hum);
      }
      await app.addVoice();
      await app.loadAudioSamples(noisy, 'Noisy test');
      const j = app.getActiveVoice();
      // scale-invariant signal-to-distortion ratio against the speech (dB)
      const sisdr = (y) => {
        let cy = 0, cc = 0;
        for (let k = 0; k < y.length; k++) { cy += clean[k] * y[k]; cc += clean[k] * clean[k]; }
        const al = cy / cc;
        let s = 0, e = 0;
        for (let k = 0; k < y.length; k++) { const t = al * clean[k]; s += t * t; e += (y[k] - t) * (y[k] - t); }
        return 10 * Math.log10(s / e);
      };
      const t0 = performance.now();
      const ok = await app.ai.clean(100);
      const ms = performance.now() - t0;
      const out = app.engine.getVoice(j).raw;
      const res = { ok, before: sisdr(noisy), after: sisdr(out), ms, label: document.getElementById('source-info').textContent };
      document.getElementById('btn-undo').click();
      await new Promise((r) => setTimeout(r, 400));
      res.undone = sisdr(app.engine.getVoice(j).raw);
      return res;
    })()`);
    console.log(`  DeepFilterNet3: SI-SDR ${snr.before.toFixed(1)} dB -> ${snr.after.toFixed(1)} dB (${(snr.ms / 1000).toFixed(1)} s)`);
    assert.equal(snr.ok, true);
    assert.ok(snr.after - snr.before > 8, 'cleanup removes the noise');
    assert.match(snr.label, /cleaned up/);
    assert.ok(Math.abs(snr.undone - snr.before) < 0.01, 'undo brings the noisy recording back');

    // 9. Offline: only the file itself and its own blob:/data: URLs; no page errors
    const outside = page.requests.filter((u) => !/^(file|blob|data):/.test(u));
    assert.deepEqual(outside, [], 'nothing fetched from anywhere');
    const errors = page.logs.filter((l) => l.type === 'exception' || (l.type === 'error' && !/onnxruntime|VerifyEachNode/.test(l.text)));
    assert.deepEqual(errors, [], 'no page errors');
    console.log(`[PASS] ${browserName}`);
  } finally {
    await browser.close();
    fs.rmSync(downloadDir, { recursive: true, force: true });
  }
}

// Drops a folder from disk on the page: the page gets a real folder handle, as "Choose folder…" gives (with the
// browser's own rules for what a picked folder may read: Chrome and Edge refuse .ini names, for one)
async function dropFolder(browser, page, dir) {
  await page.eval(`(() => {
    window.__dropped = new Promise((res, rej) => {
      const over = (e) => e.preventDefault();
      const drop = async (e) => {
        e.preventDefault();
        e.stopPropagation();
        document.removeEventListener('dragover', over, true);
        document.removeEventListener('drop', drop, true);
        try { res(await e.dataTransfer.items[0].getAsFileSystemHandle()); } catch (err) { rej(err); }
      };
      document.addEventListener('dragover', over, true);
      document.addEventListener('drop', drop, true);
    });
    return true;
  })()`);
  const data = { items: [], files: [dir], dragOperationsMask: 1 };
  for (const type of ['dragEnter', 'dragOver', 'drop']) await browser.send('Input.dispatchDragEvent', { type, x: 300, y: 300, data }, page.sessionId);
}

// The models folder on disk through a real folder handle, on file://: the folder that holds ai-models and ai-models
// itself; every file every feature needs must be readable that way, and a cleanup runs through it
async function runRealFolder(browserName) {
  if (!findBrowser(browserName)) return;
  console.log(`[E2E-AI] ${browserName}: the models folder on disk, picked`);
  const browser = await launch({ browser: browserName, args: ['--autoplay-policy=no-user-gesture-required'] });
  try {
    const page = await browser.openPage(pathToFileURL(AI_FILE).href);
    await waitFor(page, 'Boolean(window.VFX && window.VFX.app && window.VFX.app.engine.getVoice(0) && window.VFX.app.engine.getVoice(0).hasAudio)');
    const use = async (dir) => {
      await dropFolder(browser, page, dir);
      return page.eval(`(async () => { const h = await window.__dropped; const ready = await window.VFX.app.ai.useFolder(h); return { ready, panel: window.VFX.app.ai.panel() }; })()`);
    };
    const holder = path.dirname(MODELS);
    const a = await use(holder);
    assert.deepEqual(a.ready, { cleanup: true, whisper: true, kokoro: true }, 'every feature from the folder that holds ai-models: ' + JSON.stringify(a.panel));
    assert.equal(a.panel.folder, path.basename(holder) + ' › ' + path.basename(MODELS));
    const b = await use(MODELS);
    assert.deepEqual(b.ready, { cleanup: true, whisper: true, kokoro: true }, 'every feature from ai-models: ' + JSON.stringify(b.panel));
    assert.equal(b.panel.hint, '');
    assert.equal(await page.eval(`window.VFX.app.ai.clean(100)`), true, 'clean up through the picked folder');
    console.log(`[PASS] ${browserName}: the models folder on disk, picked (${path.basename(holder)} and ${path.basename(MODELS)})`);
  } finally {
    await browser.close();
  }
}

// The AI edition served over http://127.0.0.1: a page opened from disk has no storage of its own to make folders in,
// and the folder picker cannot be driven, so real folder handles for the "Choose folder…" path come from the
// browser's own private storage here
function serve(file) {
  const http = require('node:http');
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      if (req.url.split('?')[0] === '/VoiceFX-AI.html') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        fs.createReadStream(file).pipe(res);
      } else {
        res.writeHead(404);
        res.end();
      }
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

// "Choose folder…" with a real folder: the models found from the folder that holds ai-models, from ai-models, from
// inside one model folder; a folder without models says so; the folder picked last time comes back after a reload
async function runPickedFolder(browserName) {
  if (!findBrowser(browserName)) return;
  console.log(`[E2E-AI] ${browserName}: a picked folder`);
  const server = await serve(AI_FILE);
  const url = 'http://127.0.0.1:' + server.address().port + '/VoiceFX-AI.html';
  const browser = await launch({ browser: browserName, args: ['--autoplay-policy=no-user-gesture-required'] });
  const ready = 'Boolean(window.VFX && window.VFX.app && window.VFX.app.engine.getVoice(0) && window.VFX.app.engine.getVoice(0).hasAudio)';
  try {
    let page = await browser.openPage(url);
    await waitFor(page, ready);
    // the cleanup model's files as folders in the browser's own storage: holder/ai-models/cleanup, and an empty folder
    const doc = await browser.send('DOM.getDocument', {}, page.sessionId);
    const { nodeId } = await browser.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#ai-files-input' }, page.sessionId);
    await browser.send('DOM.setFileInputFiles', { nodeId, files: ['enc.onnx', 'erb_dec.onnx', 'df_dec.onnx', 'config.ini'].map((f) => path.join(MODELS, 'cleanup', f)) }, page.sessionId);
    await page.eval(`(async () => {
      const root = await navigator.storage.getDirectory();
      for await (const e of root.values()) await root.removeEntry(e.name, { recursive: true });
      const cleanup = await (await (await root.getDirectoryHandle('holder', { create: true })).getDirectoryHandle('ai-models', { create: true })).getDirectoryHandle('cleanup', { create: true });
      for (const f of document.getElementById('ai-files-input').files) {
        const w = await (await cleanup.getFileHandle(f.name, { create: true })).createWritable();
        await w.write(f);
        await w.close();
      }
      await root.getDirectoryHandle('nothing-here', { create: true });
    })()`);
    const pick = (expr) => page.eval(`(async () => {
      const root = await navigator.storage.getDirectory();
      const ready = await window.VFX.app.ai.useFolder(${expr});
      return { ready, panel: window.VFX.app.ai.panel() };
    })()`);

    // the folder that holds ai-models (the easy slip): found inside it; the missing ones say which file
    const a = await pick(`await root.getDirectoryHandle('holder')`);
    assert.deepEqual(a.ready, { cleanup: true, whisper: false, kokoro: false });
    assert.equal(a.panel.folder, 'holder › ai-models');
    assert.equal(a.panel.features[0], 'Cleanup: ready');
    assert.equal(a.panel.features[1], 'Transcripts: encoder_model_fp16.onnx not found');
    assert.match(a.panel.hint, /get-ai-models\.js again/);
    // and a cleanup reads its models through that folder
    assert.equal(await page.eval(`window.VFX.app.ai.clean(100)`), true, 'clean up through a picked folder');

    // the cleanup folder itself: cleanup works, the others ask for the folder that holds it
    const b = await pick(`await (await (await root.getDirectoryHandle('holder')).getDirectoryHandle('ai-models')).getDirectoryHandle('cleanup')`);
    assert.deepEqual(b.ready, { cleanup: true, whisper: false, kokoro: false });
    assert.equal(b.panel.features[1], 'Transcripts: not in this folder');
    assert.match(b.panel.hint, /one of the model folders/);

    // a folder without models
    const c = await pick(`await root.getDirectoryHandle('nothing-here')`);
    assert.deepEqual(c.ready, { cleanup: false, whisper: false, kokoro: false });
    assert.equal(c.panel.features[0], 'Cleanup: not in this folder');
    assert.match(c.panel.hint, /no AI models in "nothing-here"/);

    // remembered: the folder picked last time comes back when the app opens again
    await page.eval(`(async () => { const root = await navigator.storage.getDirectory(); await window.VFX.PrefStore.set('aiFolder', await root.getDirectoryHandle('holder')); })()`);
    page = await browser.openPage(url);
    await waitFor(page, ready);
    await waitFor(page, `window.VFX.app.ai.panel().features[0] === 'Cleanup: ready'`, 15000);
    assert.equal(await page.eval(`window.VFX.app.ai.panel().folder`), 'holder › ai-models');
    console.log(`[PASS] ${browserName}: a picked folder (above ai-models, inside it, without models, after a reload)`);
  } finally {
    await browser.close();
    server.close();
  }
}

(async () => {
  if (!MODELS) {
    console.log('[SKIP] no ai-models folder (node tools/get-ai-models.js)');
    return;
  }
  build();
  for (const b of process.argv.slice(2).length ? process.argv.slice(2) : ['chrome', 'edge']) {
    await runRealFolder(b);
    await runPickedFolder(b);
    await run(b);
  }
  console.log('AI edition: all end-to-end checks passed');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
