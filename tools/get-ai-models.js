'use strict';

// Downloads the AI edition's models (tools/ai-models.json) into one folder and checks every file against the
// size and hash pinned there (sha256 for Git LFS files, the git blob sha1 for the rest). A file that is already
// there and checks out is skipped; a broken download resumes. The app itself never downloads anything: it reads
// this folder once the user picks it (VoiceFX-AI.html, AI models folder).
//
// usage: node tools/get-ai-models.js [folder] [--only cleanup,whisper,kokoro,lexicon,g2p]
//        (folder defaults to ai-models/ next to this repository's build.js)

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const MANIFEST = require('./ai-models.json');

const mb = (n) => (n / 1048576).toFixed(1) + ' MB';

// The hash the manifest pins, of a file on disk
function fileHash(file, entry) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash(entry.sha256 ? 'sha256' : 'sha1');
    if (!entry.sha256) h.update('blob ' + fs.statSync(file).size + '\0');
    fs.createReadStream(file).on('data', (d) => h.update(d)).on('end', () => resolve(h.digest('hex'))).on('error', reject);
  });
}

async function verified(file, entry) {
  if (!fs.existsSync(file) || fs.statSync(file).size !== entry.size) return false;
  return (await fileHash(file, entry)) === (entry.sha256 || entry.gitSha1);
}

async function download(entry, dest) {
  const part = dest + '.part';
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  for (let attempt = 1; attempt <= 4; attempt++) {
    let have = fs.existsSync(part) ? fs.statSync(part).size : 0;
    if (have > entry.size) { fs.rmSync(part); have = 0; }
    try {
      const headers = { 'User-Agent': 'voicefx-get-ai-models' };
      if (have > 0 && have < entry.size) headers.Range = 'bytes=' + have + '-';
      const res = await fetch(entry.url, { headers, redirect: 'follow' });
      if (!(res.status === 200 || res.status === 206)) throw new Error('HTTP ' + res.status);
      if (res.status === 200) have = 0;
      const out = fs.createWriteStream(part, { flags: have ? 'a' : 'w' });
      let got = have;
      let shown = Date.now();
      const t0 = Date.now();
      for await (const chunk of res.body) {
        if (!out.write(chunk)) await new Promise((r) => out.once('drain', r));
        got += chunk.length;
        if (Date.now() - shown > 5000 && entry.size > 20e6) {
          shown = Date.now();
          const rate = (got - have) / Math.max(0.001, (Date.now() - t0) / 1000);
          console.log('    ' + mb(got) + ' of ' + mb(entry.size) + ' (' + mb(rate) + '/s)');
        }
      }
      await new Promise((r, j) => out.end((e) => (e ? j(e) : r())));
      if (!(await verified(part, entry))) {
        fs.rmSync(part);
        throw new Error('size or hash does not match the manifest');
      }
      fs.renameSync(part, dest);
      return;
    } catch (e) {
      console.log('    attempt ' + attempt + ' failed: ' + e.message);
      if (attempt === 4) throw e;
      await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
  }
}

// A .tar.gz -> its files, written next to it without the archive's folders (the model's files have different names)
function extractTarGz(archive, intoDir) {
  const tar = zlib.gunzipSync(fs.readFileSync(archive));
  const names = [];
  let longName = null;
  for (let off = 0; off + 512 <= tar.length;) {
    const head = tar.subarray(off, off + 512);
    if (head.every((b) => b === 0)) break;
    const str = (a, b) => head.subarray(a, b).toString('utf8').replace(/\0.*$/s, '');
    const size = parseInt(str(124, 136).trim() || '0', 8);
    const type = String.fromCharCode(head[156] || 48);
    let name = longName || ((str(345, 500) ? str(345, 500) + '/' : '') + str(0, 100));
    longName = null;
    const body = tar.subarray(off + 512, off + 512 + size);
    off += 512 + Math.ceil(size / 512) * 512;
    if (type === 'L') { longName = body.toString('utf8').replace(/\0.*$/s, ''); continue; }
    if (type !== '0' && type !== '\0') continue;
    const base = name.split('/').filter((p) => p && p !== '.' && p !== '..').pop();
    if (!base) continue;
    fs.writeFileSync(path.join(intoDir, base), body);
    names.push(base);
  }
  return names;
}

async function main() {
  const args = process.argv.slice(2);
  const onlyAt = args.indexOf('--only');
  const only = onlyAt >= 0 ? args.splice(onlyAt, 2)[1].split(',') : null;
  const folder = path.resolve(args[0] || path.join(ROOT, 'ai-models'));
  fs.mkdirSync(folder, { recursive: true });
  const models = MANIFEST.models.filter((m) => !only || only.includes(m.id));
  const total = models.reduce((s, m) => s + m.files.reduce((a, f) => a + f.size, 0), 0);
  console.log('AI models into ' + folder + ' (' + mb(total) + ' in all)');
  for (const m of models) {
    console.log(m.name + ' (' + m.license + ')');
    for (const f of m.files) {
      const dest = path.join(folder, m.folder, ...f.to.split('/'));
      if (await verified(dest, f)) {
        console.log('  ok    ' + f.to);
      } else {
        console.log('  get   ' + f.to + ' (' + mb(f.size) + ')');
        await download(f, dest);
      }
      if (f.extract) console.log('        unpacked: ' + extractTarGz(dest, path.dirname(dest)).join(', '));
    }
  }
  // What is in the folder and where it came from (the app shows these credits)
  const credits = MANIFEST.models.map((m) => '- ' + m.name + ': ' + m.use + '. ' + m.credit + '. Source: ' + m.source + ' (commit ' + m.commit + ')');
  fs.writeFileSync(path.join(folder, 'README.txt'),
    'Voice FX Studio AI models\r\n\r\nPick this folder in VoiceFX-AI.html (AI models folder). Made by tools/get-ai-models.js; every file\r\nwas checked against tools/ai-models.json.\r\n\r\n' + credits.join('\r\n') + '\r\n');
  console.log('Done: ' + folder);
}

main().catch((e) => { console.error('Failed: ' + e.message); process.exit(1); });
