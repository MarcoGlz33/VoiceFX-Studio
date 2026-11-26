'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');

const ROOT = __dirname;
const SRC_DIR = path.join(ROOT, 'src');
const DIST_DIR = path.join(ROOT, 'dist');
const OUT_FILE = path.join(DIST_DIR, 'VoiceFX.html'); // Lite: procedural sounds only
const FULL_FILE = path.join(DIST_DIR, 'VoiceFX-Full.html'); // Full: + real recordings from src/sounds
const AI_FILE = path.join(DIST_DIR, 'VoiceFX-AI.html'); // AI: Full + AI cleanup, transcripts, voices from text
const SOUNDS_DIR = path.join(SRC_DIR, 'sounds');

// The AI edition's runtime (src/vendor/onnxruntime-web, unmodified) and its own scripts, which load before app.js
const AI_RUNTIME = { name: 'ONNX Runtime Web', version: '1.31.1', module: 'ort.webgpu.bundle.min.mjs', wasm: 'ort-wasm-simd-threaded.asyncify.wasm' };
const AI_SCRIPTS = ['js/ai-core.js', 'js/ai-worker.js', 'js/ai.js'];

// The AI edition's extra blocks: ONNX Runtime Web as inert text (the AI worker imports it from a blob: URL), its
// WebAssembly deflated + base64 (handed to the runtime, never fetched), and the model files' pinned sizes and credits
// (tools/ai-models.json). The models themselves stay in their folder.
function aiRuntimeBlock() {
  const dir = path.join(SRC_DIR, 'vendor', 'onnxruntime-web');
  const esm = readText(path.join(dir, AI_RUNTIME.module)).replace(/\n\/\/# sourceMappingURL=[^\n]*\s*$/, '\n');
  assertInlineSafe(AI_RUNTIME.module, esm);
  if (esm.indexOf('<!--') !== -1) throw new Error(AI_RUNTIME.module + ' contains "<!--" and cannot sit in a script element');
  const wasm = zlib.deflateRawSync(fs.readFileSync(path.join(dir, AI_RUNTIME.wasm)), { level: 9 });
  const manifest = JSON.parse(readText(path.join(ROOT, 'tools', 'ai-models.json')));
  const sizes = {};
  const credits = [];
  manifest.models.forEach((m) => {
    m.files.forEach((f) => { if (!f.extract) sizes[m.folder + '/' + f.to] = f.size; });
    credits.push({ name: m.name, use: m.use, license: m.license, source: m.source, credit: m.credit });
  });
  return [
    '  <!-- =====================================================================',
    `       BEGIN THIRD-PARTY LIBRARY: ${AI_RUNTIME.name} ${AI_RUNTIME.version} (MIT, Microsoft Corporation)`,
    '       Unmodified module (as text) and its WebAssembly (deflated, base64). AI edition only.',
    '       ===================================================================== -->',
    `  <script type="text/plain" id="vfx-ort-runtime" data-library="onnxruntime-web" data-version="${AI_RUNTIME.version}" data-license="MIT">${esm}</script>`,
    `  <script type="text/plain" id="vfx-ort-wasm" data-file="${AI_RUNTIME.wasm}" data-encoding="deflate-raw+base64">${wasm.toString('base64')}</script>`,
    `  <!-- END THIRD-PARTY LIBRARY: ${AI_RUNTIME.name} -->`,
    '  <script id="vfx-ai-files">',
    'window.VFX = window.VFX || {};',
    'window.VFX.AI_FILES = ' + scriptSafeJson(sizes) + ';',
    'window.VFX.AI_CREDITS = ' + scriptSafeJson(credits) + ';',
    '  </script>',
    '',
  ].join('\n');
}

// <script> that embeds the real-recording library (MP3s as base64 + credits) for the Full edition
function soundLibraryScript() {
  const libFile = path.join(SOUNDS_DIR, 'library.json');
  if (!fs.existsSync(libFile)) return null;
  const lib = JSON.parse(fs.readFileSync(libFile, 'utf8'));
  const sounds = {};
  const credits = [];
  for (const e of lib.sounds) {
    const data = fs.readFileSync(path.join(SOUNDS_DIR, e.file)).toString('base64');
    const { credit, file, ...play } = e;
    sounds[e.kind + ':' + e.id] = Object.assign(play, { mime: 'audio/mpeg', data });
    credits.push(Object.assign({ kind: e.kind, id: e.id }, credit));
  }
  return [
    '  <!-- Real recordings (CC0 / public domain / CC BY, see THIRD_PARTY_NOTICES.md); Full edition only -->',
    '  <script id="vfx-sound-library">',
    'window.VFX = window.VFX || {};',
    'window.VFX.SOUND_LIBRARY = ' + scriptSafeJson({ sounds, credits }) + ';',
    '  </script>',
    '',
  ].join('\n');
}

// A source file with LF line endings, whatever the checkout uses (core.autocrlf), so a build is byte-for-byte
// the same on every machine
function readText(file) {
  return fs.readFileSync(file, 'utf8').replace(/\r\n?/g, '\n');
}

// JSON that can sit inside a <script> element ("</script>" or "<!--" in a credit would end it early)
function scriptSafeJson(value) {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

// Inlined code must not contain "</script" (it would close the script element in the middle)
function assertInlineSafe(name, code) {
  if (/<\/script/i.test(code)) throw new Error(name + ' contains "</script" and cannot be inlined');
}

// Text shown as is inside a <template> (licences, notices)
function escapeHtml(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// The licence texts the app shows in About: lamejs is LGPL-3.0, which is a set of permissions on top of the
// GPL-3.0, so both texts travel with the file; plus the third-party notices (recordings and their credits)
function licenseTemplates(ai) {
  const items = [
    ['license-project', path.join(ROOT, 'LICENSE')],
    ['license-lgpl', path.join(SRC_DIR, 'licenses', 'LGPL-3.0.txt')],
    ['license-gpl', path.join(SRC_DIR, 'licenses', 'GPL-3.0.txt')],
    ['license-notices', path.join(ROOT, 'THIRD_PARTY_NOTICES.md')],
  ];
  if (ai) items.push(['license-ort', path.join(SRC_DIR, 'vendor', 'onnxruntime-web', 'LICENSE')]);
  return [
    '  <!-- Licence texts and third-party notices (shown in About & licenses) -->',
    ...items.map(([id, file]) => `  <template id="${id}">${escapeHtml(readText(file))}</template>`),
    '',
  ].join('\n');
}

function buildHtml(libraryScript, ai) {
  const indexHtml = readText(path.join(SRC_DIR, 'index.html'));
  const stylesCss = readText(path.join(SRC_DIR, 'styles.css'));
  const lameJs = readText(path.join(SRC_DIR, 'vendor', 'lame.all.js'));

  const appScripts = [
    'js/dsp.js',
    'js/scenes.js',
    'js/worker.js',
    'js/presets.js',
    'js/library.js',
    'js/loudness.js',
    'js/engine.js',
    'js/recorder.js',
    'js/store.js',
  ].concat(ai ? AI_SCRIPTS : [], ['js/app.js']);

  assertInlineSafe('vendor/lame.all.js', lameJs);
  const combinedAppJs = appScripts
    .map((rel) => {
      const code = readText(path.join(SRC_DIR, rel));
      assertInlineSafe(rel, code);
      // A script that does not compile would stop the whole bundle (every script shares one <script>): fail the
      // build instead, with the file and line
      new vm.Script(code, { filename: rel });
      return `/* === ${rel} === */\n${code}`;
    })
    .join('\n\n');

  // 1. Inline styles.css
  let html = indexHtml.replace(
    /<link\s+rel="stylesheet"\s+href="styles\.css"\s*\/?>/i,
    () => `<style>\n${stylesCss}\n</style>`
  );

  // 2. Replace script tags with clearly marked LGPL lamejs block + application bundle block
  const scriptBlockRegex = /\s*<script\s+src="vendor\/lame\.all\.js"><\/script>[\s\S]*?<script\s+src="js\/app\.js"><\/script>/i;
  if (!scriptBlockRegex.test(html)) {
    throw new Error('Could not locate expected <script> block in src/index.html');
  }

  const inlinedScripts = [
    '  <!-- =====================================================================',
    '       BEGIN THIRD-PARTY LIBRARY: lamejs 1.2.1 (LGPL-3.0)',
    '       Unmodified vendor block; may be replaced by the user per LGPL-3.0.',
    '       ===================================================================== -->',
    '  <script id="lamejs-lgpl-block" data-library="lamejs" data-version="1.2.1" data-license="LGPL-3.0">',
    lameJs,
    '  </script>',
    '  <!-- END THIRD-PARTY LIBRARY: lamejs 1.2.1 -->',
    '',
    libraryScript || '',
    ai ? aiRuntimeBlock() : '',
    '  <script id="vfx-app-bundle">',
    combinedAppJs,
    '  </script>',
  ].join('\n');

  html = html.replace(scriptBlockRegex, () => '\n' + inlinedScripts);

  // 3. A Content-Security-Policy for the built file (src/index.html loads its parts as files, so it has none):
  //    no network at all (connect-src 'none'); scripts and styles only inline, the worker from a blob: URL and
  //    the audio worklet from a data: URL. A new kind of resource has to be allowed here. The AI edition also
  //    compiles WebAssembly (ONNX Runtime): 'wasm-unsafe-eval', and nothing else more.
  const csp = [
    "default-src 'none'",
    ai ? "script-src 'unsafe-inline' 'wasm-unsafe-eval' blob: data:" : "script-src 'unsafe-inline' blob: data:",
    'worker-src blob:',
    "style-src 'unsafe-inline'",
    'img-src data: blob:',
    'media-src data: blob:',
    "connect-src 'none'",
    "font-src 'none'",
    "object-src 'none'",
    "frame-src 'none'",
    "form-action 'none'",
    "base-uri 'none'",
  ].join('; ');
  if (!/<meta charset="UTF-8">/i.test(html)) throw new Error('No <meta charset="UTF-8"> in src/index.html');
  html = html.replace(/<meta charset="UTF-8">/i, (m) => m + '\n  <meta http-equiv="Content-Security-Policy" content="' + csp + '">');

  if (!/<\/body>/i.test(html)) throw new Error('No </body> in src/index.html');
  return html.replace(/<\/body>/i, () => licenseTemplates(ai) + '</body>');
}

function build() {
  fs.mkdirSync(DIST_DIR, { recursive: true });
  fs.writeFileSync(OUT_FILE, buildHtml(null), 'utf8');
  console.log(`Built ${path.relative(ROOT, OUT_FILE)} (${fs.statSync(OUT_FILE).size.toLocaleString()} bytes, Lite)`);
  const lib = soundLibraryScript();
  if (lib) {
    fs.writeFileSync(FULL_FILE, buildHtml(lib), 'utf8');
    console.log(`Built ${path.relative(ROOT, FULL_FILE)} (${fs.statSync(FULL_FILE).size.toLocaleString()} bytes, Full: real recordings)`);
    fs.writeFileSync(AI_FILE, buildHtml(lib, true), 'utf8');
    console.log(`Built ${path.relative(ROOT, AI_FILE)} (${fs.statSync(AI_FILE).size.toLocaleString()} bytes, AI: Full + AI models from a folder)`);
  } else {
    console.log('Skipped the Full and AI editions: no src/sounds/library.json (run node tools/build-sound-library.js)');
  }
}

if (require.main === module) {
  build();
}

module.exports = { build, OUT_FILE, FULL_FILE, AI_FILE };
