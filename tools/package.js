'use strict';

// Release package: dist/VoiceFX-<version>.zip with both editions, the third-party notices and the licence texts,
// and dist/SHA256SUMS.txt for the two HTML files and the zip. Mail and chat services often refuse a 16 MB .html
// attachment; a .zip goes through (and deflate makes the Full edition about a quarter smaller), and the checksums
// let whoever receives it check the copy.
//
// usage: node build.js && node tools/package.js
//
// The zip is the same bytes on every run for the same files (fixed time stamps, fixed order).

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

// CRC-32 of the zip format (zlib.crc32 only exists from Node 22.2)
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// [{ name, bytes }] -> a zip archive (deflate, or stored when that is smaller), time stamps 1980-01-01 00:00
function zip(files) {
  const DOS_TIME = 0;
  const DOS_DATE = (0 << 9) | (1 << 5) | 1;
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const f of files) {
    const name = Buffer.from(f.name, 'utf8');
    const data = Buffer.from(f.bytes);
    const deflated = zlib.deflateRawSync(data, { level: 9 });
    const stored = deflated.length >= data.length;
    const body = stored ? data : deflated;
    const crc = crc32(data);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(20, 4);              // version needed
    head.writeUInt16LE(0x0800, 6);          // UTF-8 names
    head.writeUInt16LE(stored ? 0 : 8, 8);  // method
    head.writeUInt16LE(DOS_TIME, 10);
    head.writeUInt16LE(DOS_DATE, 12);
    head.writeUInt32LE(crc, 14);
    head.writeUInt32LE(body.length, 18);
    head.writeUInt32LE(data.length, 22);
    head.writeUInt16LE(name.length, 26);
    head.writeUInt16LE(0, 28);
    locals.push(head, name, body);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);           // made by
    central.writeUInt16LE(20, 6);           // version needed
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(stored ? 0 : 8, 10);
    central.writeUInt16LE(DOS_TIME, 12);
    central.writeUInt16LE(DOS_DATE, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);
    offset += head.length + name.length + body.length;
  }
  const dir = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat(locals.concat([dir, end]));
}

function sha256(bytes) {
  return crypto.createHash('sha256').update(bytes).digest('hex');
}

// The AI edition's own package: its file, the tool that downloads its models, the notices and licences, and how to
// start (it is far bigger than a mail attachment, so it stays out of the Lite / Full zip)
function aiReadme(version) {
  return [
    'Voice FX Studio ' + version + ', AI edition',
    '',
    '1. Get the AI models once (about 1.9 GB; needs Node.js 22 or newer and the internet):',
    '     node tools/get-ai-models.js',
    '   They go into the ai-models folder next to this file, and every file is checked against tools/ai-models.json.',
    '2. Open VoiceFX-AI.html in Chrome or Edge (double-click it).',
    '3. Source tab, AI models: Choose folder... and pick the ai-models folder.',
    '',
    'The models run on this computer: Clean up on the processor, transcripts and voices from text on the graphics card',
    '(WebGPU) when there is one. Nothing is uploaded. Licences: THIRD_PARTY_NOTICES.md.',
    '',
  ].join('\r\n');
}

function main() {
  require(path.join(ROOT, 'src/js/store.js'));
  const version = globalThis.VFX.APP_VERSION;
  const read = (parts) => parts.map(([name, file]) => {
    if (typeof file !== 'string') return { name, bytes: file };
    if (!fs.existsSync(file)) throw new Error('Missing ' + path.relative(ROOT, file) + ' (run node build.js first)');
    return { name, bytes: fs.readFileSync(file) };
  });
  const licences = [
    ['LICENSE', path.join(ROOT, 'LICENSE')],
    ['THIRD_PARTY_NOTICES.md', path.join(ROOT, 'THIRD_PARTY_NOTICES.md')],
    ['licenses/LGPL-3.0.txt', path.join(ROOT, 'src/licenses/LGPL-3.0.txt')],
    ['licenses/GPL-3.0.txt', path.join(ROOT, 'src/licenses/GPL-3.0.txt')],
  ];
  const files = read([
    ['VoiceFX.html', path.join(DIST, 'VoiceFX.html')],
    ['VoiceFX-Full.html', path.join(DIST, 'VoiceFX-Full.html')],
  ].concat(licences));
  const zipName = 'VoiceFX-' + version + '.zip';
  const archive = zip(files);
  fs.writeFileSync(path.join(DIST, zipName), archive);
  const sums = [
    sha256(files[0].bytes) + '  VoiceFX.html',
    sha256(files[1].bytes) + '  VoiceFX-Full.html',
    sha256(archive) + '  ' + zipName,
  ];
  const mb = (n) => (n / 1048576).toFixed(1) + ' MB';
  const made = ['dist\\' + zipName + ' (' + mb(archive.length) + ')'];
  const aiHtml = path.join(DIST, 'VoiceFX-AI.html');
  if (fs.existsSync(aiHtml)) {
    const aiFiles = read([
      ['VoiceFX-AI.html', aiHtml],
      ['README-AI.txt', Buffer.from(aiReadme(version), 'utf8')],
      ['tools/get-ai-models.js', path.join(ROOT, 'tools/get-ai-models.js')],
      ['tools/ai-models.json', path.join(ROOT, 'tools/ai-models.json')],
      ['licenses/ONNX-Runtime-MIT.txt', path.join(ROOT, 'src/vendor/onnxruntime-web/LICENSE')],
    ].concat(licences));
    const aiZipName = 'VoiceFX-AI-' + version + '.zip';
    const aiArchive = zip(aiFiles);
    fs.writeFileSync(path.join(DIST, aiZipName), aiArchive);
    sums.push(sha256(aiFiles[0].bytes) + '  VoiceFX-AI.html', sha256(aiArchive) + '  ' + aiZipName);
    made.push('dist\\' + aiZipName + ' (' + mb(aiArchive.length) + ')');
  }
  fs.writeFileSync(path.join(DIST, 'SHA256SUMS.txt'), sums.join('\n') + '\n');
  console.log('Packaged ' + made.join(', ') + ' and dist\\SHA256SUMS.txt');
}

if (require.main === module) main();

module.exports = { zip, crc32 };
