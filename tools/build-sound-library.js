'use strict';
// Builds the real-recording library for the Full edition.
//
//   node tools/build-sound-library.js [id ...]
//
// For every entry in tools/sound-library.json (or only the given ids):
//   1. checks the source page states the expected license (BigSoundBank: "CC0"; Commons: license from the API)
//   2. downloads the original into refs/ (git-ignored) if missing
//   3. cuts start..start+duration with ffmpeg, adds tiny edge fades, encodes 44.1 kHz MP3
//      (stereo 96 kbps, mono 64 kbps) to src/sounds/<kind>/<id>.mp3
// and writes src/sounds/library.json (playback settings + credits) for build.js --full.

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'src', 'sounds');
const UA = 'Mozilla/5.0 (compatible; VoiceFXStudio-asset-research/1.0)';
// Wikimedia asks for a descriptive, non-browser User-Agent (browser-like ones are throttled harder)
const WIKI_UA = 'VoiceFXStudio-asset-research/1.0 (internal offline tool)';
const FFMPEG = ['C:/ffmpeg/ffmpeg.exe', 'C:/ffmpeg/bin/ffmpeg.exe'].find((p) => fs.existsSync(p)) || 'ffmpeg';
const FFPROBE = ['C:/ffmpeg/ffprobe.exe', 'C:/ffmpeg/bin/ffprobe.exe'].find((p) => fs.existsSync(p)) || 'ffprobe';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const ua = /wiki(media|pedia)\.org/.test(url) ? WIKI_UA : UA;
    const r = await fetch(url, { headers: { 'User-Agent': ua } });
    if (r.status === 429 || r.status === 503) { await sleep(5000 * (attempt + 1)); continue; }
    return r;
  }
  throw new Error('rate limited: ' + url);
}

// BigSoundBank: confirm the sound page exists and says CC0; find the right page by title if the slug is wrong
async function checkBigSoundBank(s) {
  const num = (s.download.match(/\/(\d{4})\.wav$/) || [])[1];
  let page = s.page;
  let r = await get(page);
  if (r.status !== 200) {
    const html = await (await get('https://bigsoundbank.com/search?q=' + encodeURIComponent(s.title))).text();
    const m = html.match(new RegExp(`href='(/[^']+-s${num}\\.html)'`));
    if (!m) throw new Error(`${s.id}: page not found for #${num}`);
    page = 'https://bigsoundbank.com' + m[1];
    r = await get(page);
  }
  const html = await r.text();
  // The page's License section reads: <h2>License</h2><p><strong>CC0 (public domain): Free and royalty-free
  if (!/>License<\/h2>\s*<p[^>]*>\s*<strong>CC0 \(public domain\)/i.test(html)) throw new Error(`${s.id}: ${page} does not state a CC0 license`);
  return page;
}

async function checkCommons(s) {
  const title = decodeURIComponent(s.page.split('/wiki/')[1]);
  const url = 'https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url|extmetadata'
    + '&iiextmetadatafilter=LicenseShortName&titles=' + encodeURIComponent(title);
  const j = await (await get(url)).json();
  const p = Object.values(j.query.pages)[0];
  const lic = p.imageinfo[0].extmetadata.LicenseShortName.value;
  if (lic.replace(/\s+/g, ' ').toLowerCase() !== s.license.toLowerCase()) {
    throw new Error(`${s.id}: Commons says "${lic}", manifest says "${s.license}"`);
  }
  return s.page;
}

// Freesound files the user downloaded into sounds-inbox/: license as read from the sound's page by
// tools/check-freesound-licenses.js (sounds-inbox/licenses.json). NonCommercial is never accepted.
const FREESOUND_LICENSES = { 'Creative Commons 0': 'CC0 1.0', 'Attribution 4.0': 'CC BY 4.0', 'Attribution 3.0': 'CC BY 3.0' };
function checkFreesoundLocal(s) {
  const licFile = path.join(ROOT, 'sounds-inbox', 'licenses.json');
  const known = fs.existsSync(licFile) ? JSON.parse(fs.readFileSync(licFile, 'utf8')) : {};
  const info = known[path.basename(s.file)];
  if (!info) throw new Error(`${s.id}: no license on record for ${s.file} (run node tools/check-freesound-licenses.js)`);
  const lic = FREESOUND_LICENSES[info.license];
  if (!lic) throw new Error(`${s.id}: Freesound license "${info.license}" is not allowed (only CC0 / Attribution)`);
  if (lic !== s.license) throw new Error(`${s.id}: Freesound page says "${info.license}" (${lic}), manifest says "${s.license}"`);
  return info.page;
}

// Start/end (s) of the n-th sound event in a file: 10 ms frames within 35 dB of the loudest one, gaps
// shorter than `split` s merged, plus the decay tail until the level is 50 dB down (or the next event).
function findEvent(file, n, split) {
  const A = require('./sound-analysis.js');
  const [L, R] = A.loadAudio(file);
  const hop = Math.round(0.01 * A.SR);
  const db = [];
  for (let s = 0; s < L.length; s += hop) {
    let e = 0;
    for (let i = s; i < Math.min(L.length, s + hop); i++) e += L[i] * L[i] + R[i] * R[i];
    db.push(10 * Math.log10(e / (2 * hop) + 1e-12));
  }
  const top = Math.max(...db);
  const events = [];
  let f = 0;
  while (f < db.length) {
    if (db[f] < top - 35) { f++; continue; }
    let end = f;
    for (let g = f; g < db.length && g - end <= Math.round(split / 0.01); g++) if (db[g] >= top - 35) end = g;
    events.push([f, end]);
    f = end + 1;
  }
  const ev = events[n];
  if (!ev) throw new Error(`${file}: only ${events.length} events, wanted #${n}`);
  const next = events[n + 1] ? events[n + 1][0] : db.length;
  let tail = ev[1];
  while (tail + 1 < next && db[tail + 1] > top - 50) tail++;
  return { start: Math.max(0, ev[0] * 0.01 - 0.01), end: Math.min(next * 0.01, (tail + 1) * 0.01 + 0.02), count: events.length };
}

function refPath(s) {
  if (s.file) return path.join(ROOT, s.file);
  if (s.source === 'BigSoundBank') return path.join(ROOT, 'refs', 'bsb', path.basename(s.download));
  return path.join(ROOT, 'refs', 'commons', decodeURIComponent(path.basename(s.download)).replace(/[^A-Za-z0-9._-]+/g, '_'));
}

function probe(file) {
  const out = execFileSync(FFPROBE, ['-v', 'error', '-show_entries', 'stream=channels:format=duration', '-of', 'json', file], { encoding: 'utf8' });
  const j = JSON.parse(out);
  return { channels: j.streams[0].channels, duration: Number(j.format.duration) };
}

async function main() {
  const only = process.argv.slice(2);
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, 'sound-library.json'), 'utf8'));
  const libFile = path.join(OUT_DIR, 'library.json');
  const prev = fs.existsSync(libFile) ? JSON.parse(fs.readFileSync(libFile, 'utf8')).sounds : [];
  const byKey = new Map(prev.map((e) => [e.kind + ':' + e.id, e]));
  let total = 0;

  for (const s of manifest.sounds) {
    if (only.length && !only.includes(s.id)) continue;
    const src = refPath(s);
    const existing = byKey.get(s.kind + ':' + s.id);
    let page;
    if (s.file) {
      page = checkFreesoundLocal(s);
    } else if (fs.existsSync(src) && existing && existing.credit && existing.credit.page) {
      page = existing.credit.page;
    } else {
      page = s.source === 'BigSoundBank' ? await checkBigSoundBank(s) : await checkCommons(s);
    }
    if (s.file && !fs.existsSync(src)) throw new Error(`${s.id}: ${s.file} not found`);
    if (s.event !== undefined) {
      const ev = findEvent(src, s.event, s.split || 0.12);
      s.start = +ev.start.toFixed(3);
      s.duration = +(ev.end - ev.start).toFixed(3);
    }
    if (!fs.existsSync(src)) {
      fs.mkdirSync(path.dirname(src), { recursive: true });
      const r = await get(s.download);
      if (r.status !== 200) throw new Error(`${s.id}: download failed ${r.status}`);
      fs.writeFileSync(src, Buffer.from(await r.arrayBuffer()));
      await sleep(1000);
    }
    const info = probe(src);
    const start = s.start || 0;
    const dur = Math.min(s.duration || info.duration, Math.max(0.5, info.duration - start));
    const mono = s.channels === 1 || info.channels === 1;
    const fadeIn = s.fadeIn || 0.01;
    const fadeOut = s.fadeOut || 0.01;
    const filters = [];
    if (s.filter) filters.push(s.filter);
    filters.push(`afade=t=in:d=${fadeIn}`);
    if (s.filter && /silenceremove/.test(s.filter)) {
      filters.push(`areverse,afade=t=in:d=${fadeOut},areverse`);
    } else {
      filters.push(`afade=t=out:st=${Math.max(0, dur - fadeOut).toFixed(3)}:d=${fadeOut}`);
    }
    const out = path.join(OUT_DIR, s.kind, s.id + '.mp3');
    fs.mkdirSync(path.dirname(out), { recursive: true });
    execFileSync(FFMPEG, ['-v', 'error', '-y', '-ss', String(start), '-t', dur.toFixed(3), '-i', src,
      '-af', filters.join(','), '-ac', mono ? '1' : '2', '-ar', '44100',
      '-map_metadata', '-1', '-id3v2_version', '0', '-c:a', 'libmp3lame', '-b:a', mono ? '64k' : '96k', out]);
    const bytes = fs.statSync(out).size;
    total += bytes;
    const entry = {
      kind: s.kind,
      id: s.id,
      file: `${s.kind}/${s.id}.mp3`,
      mode: s.mode || (s.kind === 'stinger' ? 'once' : 'loop'),
      ...(s.mode === 'events' ? { split: s.split, burst: s.burst, within: s.within, between: s.between } : {}),
      credit: { title: s.title, author: s.author, source: s.source, license: s.license, page },
    };
    byKey.set(s.kind + ':' + s.id, entry);
    console.log(`${(s.kind + ' ' + s.id).padEnd(28)} ${dur.toFixed(1).padStart(5)} s ${mono ? 'mono  ' : 'stereo'} ${String(Math.round(bytes / 1024)).padStart(5)} KB  ${s.license}  ${page}`);
  }
  const sounds = Array.from(byKey.values()).sort((a, b) => (a.kind + a.id).localeCompare(b.kind + b.id));
  fs.writeFileSync(libFile, JSON.stringify({ sounds }, null, 2) + '\n');
  const all = sounds.reduce((a, e) => a + fs.statSync(path.join(OUT_DIR, e.file)).size, 0);
  console.log(`\n${sounds.length} sounds in src/sounds/library.json, ${(all / 1048576).toFixed(2)} MB of MP3 (this run: ${(total / 1048576).toFixed(2)} MB)`);
}

main().catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
