# Voice FX Studio

Turn a line of dialogue into an airport announcement, a walkie-talkie exchange,
or a whisper in a crowded room. Voice FX Studio is an offline editor for
building scenes around a voice: record a take, shape how it sounds, place it
on a timeline, and export the mix as MP3 or WAV.

**[Download Voice FX Studio](https://github.com/MarcoGlz33/VoiceFX-Studio/releases/latest)** · [Choose an edition](#choose-an-edition) · [Make your first mix](#make-your-first-mix)

![The Full edition with Airport PA System selected: a sample voice on the timeline, one background sound, and the announcement's filter controls.](docs/airport-pa.png)

*One sample voice, one preset: Airport PA System adds the three-note chime, a loudspeaker filter, and terminal ambience.*

## Choose an edition

**Start with Full** if you want the recorded sounds. Download and extract the
ZIP, then double-click the HTML file in Chrome or Edge. There's no installer,
and you don't need Node.js to run the editor.

| Edition | Why pick it? | File to open |
| --- | --- | --- |
| **Lite** | Smallest file. Same editor and voice effects as Full; all ambience and stingers are synthesized. | `VoiceFX.html` |
| **Full** | Adds 40 embedded recordings for sounds like rain, crowd chatter, and a ringing phone. No sound downloads. | `VoiceFX-Full.html` |
| **AI** | Everything in Full, plus voice cleanup, word-level transcript editing, captions, and text-to-speech. Requires local models for the AI tools. | `VoiceFX-AI.html` |

[Download Lite + Full (ZIP)](https://github.com/MarcoGlz33/VoiceFX-Studio/releases/download/v1.2.1/VoiceFX-1.2.1.zip) · [Download AI (ZIP)](https://github.com/MarcoGlz33/VoiceFX-Studio/releases/download/v1.2.1/VoiceFX-AI-1.2.1.zip)

## Make your first mix

Try the airport announcement pictured above. No microphone is needed.

1. **Start with a take.** Open the studio and press **Space** to hear the built-in sample voice. To use your own line, press **Record** or choose **Import file** in the **Source** tab.
2. **Put it over the PA.** Open **Effect** and select **Airport PA System**. Press **Space** again: you'll hear the chime before the voice and the terminal behind it. Switch between **Original** and **Processed** to compare.
3. **Make it yours.** Open **Background** to lower the terminal noise, or try an **Expression** to change the delivery. To turn the announcement into a conversation, choose **Add voice** and drag the second clip to where it should answer.
4. **Keep the result.** Choose MP3 or WAV in **Output**, then **Export**. To keep editing later, save a **session**; to reuse the same effects with a different recording, save a **preset** instead.

## Using the AI tools

The AI edition runs its models on your computer. **Clean up** reduces noise
and room echo. **Transcribe** lets you select words and remove the matching
audio, or export captions. **Voice from text** turns a typed line into a new
voice on the timeline, ready for the same effects as a recorded take.

**One-time setup:** the AI ZIP includes a downloader, not the models. With
Node.js 22+ and internet access, run `node tools/get-ai-models.js` from the
extracted ZIP folder (about 1.9 GB). In **Source > AI models > Choose folder**,
select `ai-models`. For an offline machine, copy the model folder over instead.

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

---

Voice FX Studio by Marco Gonzalez · [MIT license for the original code](LICENSE) · [Third-party licenses and sound credits](THIRD_PARTY_NOTICES.md)
