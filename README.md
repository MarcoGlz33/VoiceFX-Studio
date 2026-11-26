# Voice FX Studio

An offline voice editor by **Marco Gonzalez**. Record a voice or import a clip,
change its character and expression, mix in ambience and stingers, then export
the result as MP3 or WAV. No account, server, or cloud processing.

## Choose an edition

Download a ZIP from **Releases**, extract it, and double-click the HTML file in
Chrome or Edge. Choose **Sample voice** to try the editor without using a mic.

| Edition | Open | What you get |
| --- | --- | --- |
| Lite | `VoiceFX.html` | The complete effects editor; all ambience and stingers are synthesized. |
| Full | `VoiceFX-Full.html` | Lite plus 40 embedded sound recordings; no sound downloads. |
| AI | `VoiceFX-AI.html` | Full plus noise cleanup, editable word-level transcripts, captions, and text-to-speech. |

Lite and Full share one ZIP. The separate AI ZIP includes a model downloader,
not the model weights. For AI, run `node tools/get-ai-models.js` once from the
extracted ZIP folder (Node.js 22+, internet access, about 1.9 GB). You can
also transfer that folder from another machine. In the editor, select
**Source > AI models > Choose folder** and pick `ai-models`. Transcription and
text-to-speech use WebGPU when available; cleanup runs on the CPU.

## Your recordings

The editor processes audio locally and makes no network requests. Sessions,
autosave, presets, and settings are kept in browser storage. **About > Your
data** lets you clear them. Exported audio, captions, presets, and
`.vfxsession` files are yours to keep or share; a session file includes its
recordings.

## Build from source

With Node.js 22 or newer, no `npm install` is needed:

```sh
node build.js
node --test tests/
node tools/package.js
```

`dist/` contains the three standalone HTML files, two release ZIPs, and
`SHA256SUMS.txt`. To exercise the built pages on Windows, run
`node tests/e2e.js` from PowerShell with Chrome, Edge and `ffprobe` installed.
`node tests/e2e-ai.js` additionally needs the local models folder and WebGPU.

## License

Original Voice FX Studio code is licensed under the [MIT License](LICENSE).
The encoder, AI runtime, recordings and separately downloaded models retain
their own licenses; see [third-party notices and credits](THIRD_PARTY_NOTICES.md).
