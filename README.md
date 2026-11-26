# Voice FX Studio

A voice editor that runs offline in the browser. Record or import a voice,
change it with effects, place it over background sounds, and export the result
as MP3 or WAV. It runs locally with no server and no upload: the whole app is
one HTML file you open in Chrome or Edge.

**[Download Voice FX Studio](https://github.com/MarcoGlz33/VoiceFX-Studio/releases/latest)** · [What it does](#what-it-does) · [Choose an edition](#choose-an-edition) · [Make your first mix](#make-your-first-mix)

![The Full edition: two voices on the timeline and some of the background sounds.](docs/studio-overview.png)

*Two voices on the timeline, with Coffee Shop and Rainy Day playing underneath.*

## What it does

- **Voice and character:** male and female target voices, cartoons and
  creatures, animals, pitch, formant, speed, vibrato, robot, whisper,
  bitcrusher.
- **Expression:** emotions (sad, yelling, excited, whispering, calm, ...),
  pitch and pace, breathiness, shakiness. Can apply to the whole voice or a
  part of it.
- **Effects:** radios and broadcasts (walkie-talkie, police dispatch, air
  traffic control, mission control), phones and calls, microphones and
  devices (USB mic, laptop mic, VHS camcorder, smart speaker), PA systems
  (airport, subway, supermarket), old media (gramophone, wax cylinder,
  cassette).
- **Space:** reverbs and echoes — cathedral, bathroom, car, hangar, cavern,
  phone booth, and more.
- **Backgrounds:** up to 10 sounds at once, with levels, fades, and ducking
  under the voice. Places like coffee shop, ocean beach, thunderstorm,
  stadium crowd, passenger train, subway platform, hospital hallway, office,
  forest, campfire, plus extra sounds like a dog barking, keyboard typing,
  phone ringing, a siren, a heart monitor, a ticking clock.
- **Timeline:** stack up to 6 voices, move and trim their clips, split and
  copy them. Voices can be somewhere else: another room, another place.
- **Export:** MP3 (128–320 kbps) or WAV (16/24-bit), stereo or mono, 44.1 or
  48 kHz, loudness matched to −14 / −16 / −19 / −23 LUFS. Export the mix, one
  voice, or everything as a ZIP.
- **Sessions and presets:** save a session (with its recordings) or a
  settings preset, share presets as files.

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

No microphone is needed — the app loads a sample voice so you can try
everything right away.

1. **Start with a take.** Press **Space** to hear the sample voice, press
   **Record** to use your own, or drop an audio file on the window.
2. **Stack layers.** Pick a **Character** or **Expression**, an **Effect**, a
   **Space**, and any **Background** sounds. Press **Space** to listen, and
   switch between **Original** and **Processed** to compare.
3. **Adjust.** Every layer's settings are on the right. Drag an effect's bar
   on the timeline to make it apply to part of the voice only. **Add voice**
   puts a second person on the timeline, and can put them somewhere else.
4. **Keep the result.** Choose MP3 or WAV in **Output**, then **Export**.
   Save a **session** to keep editing later, or a **preset** to reuse the
   same settings on a different recording.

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
