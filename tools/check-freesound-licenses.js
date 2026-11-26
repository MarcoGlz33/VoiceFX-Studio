'use strict';
// Reads the license of every Freesound file in sounds-inbox/ from its public sound page.
//
//   node tools/check-freesound-licenses.js
//
// Freesound names downloads "<id>__<uploader>__<title>.<ext>"; for each file this fetches
// https://freesound.org/s/<id>/ (one request every 2.5 s; no search or API use, which Freesound's
// robots.txt disallows) and writes sounds-inbox/licenses.json:
//   { "<file name>": { id, uploader, title, license, licenseUrl, page, folder } }

const fs = require('node:fs');
const path = require('node:path');

const INBOX = path.join(__dirname, '..', 'sounds-inbox');
const UA = 'VoiceFXStudio-license-check/1.0 (checking licenses of files a user downloaded)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>');

async function main() {
  const outFile = path.join(INBOX, 'licenses.json');
  const known = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, 'utf8')) : {};
  for (const folder of fs.readdirSync(INBOX)) {
    const dir = path.join(INBOX, folder);
    if (!fs.statSync(dir).isDirectory() || folder.startsWith('_')) continue;
    for (const file of fs.readdirSync(dir)) {
      const m = file.match(/^(\d+)__([^_].*?)__(.+)\.[A-Za-z0-9]+$/);
      if (!m) { console.log(`?? ${folder}/${file}: not a Freesound file name`); continue; }
      if (known[file] && known[file].license) { known[file].folder = folder; continue; }
      const r = await fetch(`https://freesound.org/s/${m[1]}/`, { headers: { 'User-Agent': UA } });
      const html = await r.text();
      const lic = html.match(/title="Go to the full license text" href="([^"]+)"[^>]*>([^<]+)<\/a>/);
      const title = html.match(/<title>\s*Freesound - ([^<]+?) by [^<]+<\/title>/) || html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
      known[file] = {
        id: Number(m[1]),
        uploader: m[2],
        title: title ? decode(title[1].replace(/<[^>]+>/g, '').trim()) : m[3],
        license: lic ? decode(lic[2].trim()) : null,
        licenseUrl: lic ? lic[1] : null,
        page: r.url,
        folder,
      };
      console.log(`${(known[file].license || 'UNKNOWN').padEnd(34)} ${folder.padEnd(30)} ${file}`);
      await sleep(2500);
    }
  }
  fs.writeFileSync(outFile, JSON.stringify(known, null, 2) + '\n');
  console.log(`\nSaved ${Object.keys(known).length} entries to sounds-inbox/licenses.json`);
}

main().catch((e) => { console.error(e); process.exit(1); });
