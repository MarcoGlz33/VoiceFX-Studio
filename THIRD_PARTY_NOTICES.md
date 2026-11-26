# Third-Party Software Notices

Voice FX Studio includes the following third-party open-source software components (ONNX Runtime Web only in the AI
edition):

---

## lamejs v1.2.1

- **Location**: `src/vendor/lame.all.js` (and inlined in `dist/VoiceFX.html` within `<script id="lamejs-lgpl-block" data-library="lamejs" data-version="1.2.1" data-license="LGPL-3.0">`)
- **Upstream**: https://github.com/zhuker/lamejs (JavaScript port of the LAME MP3 encoder by The LAME Project)
- **License**: GNU Lesser General Public License v3.0 (LGPL-3.0)

### LGPL-3.0 Relinking / Replacement Notice

In accordance with the GNU Lesser General Public License v3.0 (LGPL-3.0):
1. `src/vendor/lame.all.js` is distributed unmodified in source form.
2. In the bundled single-file distribution `dist/VoiceFX.html`, `lamejs` is isolated within its own clearly marked `<script id="lamejs-lgpl-block">` element between `BEGIN THIRD-PARTY LIBRARY: lamejs 1.2.1` and `END THIRD-PARTY LIBRARY: lamejs 1.2.1` HTML comments.
3. Users may inspect, modify, or replace the `lamejs` library either by replacing `src/vendor/lame.all.js` and running `node build.js`, or by directly editing the `<script id="lamejs-lgpl-block">` block inside `dist/VoiceFX.html` with any compatible version exposing `lamejs.Mp3Encoder`.

---

## ONNX Runtime Web v1.31.1 (AI edition)

- **Location**: `src/vendor/onnxruntime-web/` (`ort.webgpu.bundle.min.mjs` and `ort-wasm-simd-threaded.asyncify.wasm`, unmodified), inlined in `dist/VoiceFX-AI.html` between `BEGIN THIRD-PARTY LIBRARY: ONNX Runtime Web` and `END THIRD-PARTY LIBRARY: ONNX Runtime Web`: the module as text in `<script type="text/plain" id="vfx-ort-runtime">`, the WebAssembly deflated and base64-encoded in `<script type="text/plain" id="vfx-ort-wasm">`
- **Upstream**: https://github.com/microsoft/onnxruntime (npm package `onnxruntime-web`)
- **License**: MIT, Copyright (c) Microsoft Corporation (`src/vendor/onnxruntime-web/LICENSE`)

## AI models (AI edition; not in any built file)

The AI edition reads these models from a folder on the user's computer (`tools/get-ai-models.js` downloads them; every
file, its source, commit, size and hash is in `tools/ai-models.json`). None of them is in the built files.

| Model | Used for | Authors | License |
|---|---|---|---|
| [DeepFilterNet3](https://github.com/Rikorose/DeepFilterNet) | Clean up | Hendrik Schröter, Tobias Rosenkranz, Alberto N. Escalante-B., Andreas Maier | MIT OR Apache-2.0 |
| [Whisper large-v3-turbo](https://huggingface.co/openai/whisper-large-v3-turbo) (ONNX: [onnx-community](https://huggingface.co/onnx-community/whisper-large-v3-turbo_timestamped)) | Transcripts | OpenAI; ONNX conversion by Hugging Face | MIT |
| [Kokoro-82M v1.0](https://huggingface.co/hexgrad/Kokoro-82M) (ONNX: [onnx-community](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX)) | Voices from text | hexgrad; ONNX conversion by Hugging Face | Apache-2.0 |
| [misaki](https://github.com/hexgrad/misaki) English dictionaries (`us_gold`, `us_silver`, `gb_gold`, `gb_silver`) | How the voices say words | hexgrad | Apache-2.0 |
| [g2p_en](https://github.com/Kyubyong/g2p) (`checkpoint20.npz`) | Words the dictionaries do not have | Kyubyong Park, Jongseok Kim | Apache-2.0 |

The pronunciation for Kokoro deliberately avoids espeak-ng (GPL-3.0), which Kokoro's usual JavaScript package uses: the
code in `src/js/ai-core.js` reads the misaki dictionaries and runs the g2p_en network itself.

---

## Sound recordings

### Full edition (`dist/VoiceFX-Full.html`)

The Full edition embeds the real recordings below (trimmed and re-encoded to MP3; files in `src/sounds/`, list in
`tools/sound-library.json`). Licenses: CC0 1.0 and public domain need no attribution (credit given with thanks);
CC BY requires the attribution shown here, which the app also shows in its About dialog. The Lite edition
(`dist/VoiceFX.html`) contains none of these recordings.

| App sound | Recording | Author | Source | License |
|---|---|---|---|---|
| scene `airplane-cabin` | [Plane Landing](https://freesound.org/people/courter/sounds/447826/) | courter | Freesound | CC0 1.0 |
| scene `airport-runway` | [Start einer Airbus A320 (Air Berlin)](https://commons.wikimedia.org/wiki/File:Start_einer_Airbus_A320_(Air_Berlin).ogg) | Huhu Uet | Wikimedia Commons | CC BY 3.0 |
| scene `airport-terminal` | [Sound inside Tocumen airport in Panama](https://commons.wikimedia.org/wiki/File:Sound_inside_Tocumen_airport_in_Panama.flac) | Wilfredor | Wikimedia Commons | CC0 |
| scene `cafe` | [Coffee Shop at the Capucins](https://bigsoundbank.com/coffee-shop-at-the-capucins-s2561.html) | Joseph SARDIN | BigSoundBank | CC0 1.0 |
| scene `campfire` | [Fire, Foley](https://bigsoundbank.com/fire-foley-s3322.html) | Joseph SARDIN | BigSoundBank | CC0 1.0 |
| scene `city-street` | [Little Parisian Street](https://bigsoundbank.com/little-parisian-street-s1713.html) | Joseph SARDIN | BigSoundBank | CC0 1.0 |
| scene `clock-ticking` | [WWS Wall clock with weight ticking](https://commons.wikimedia.org/wiki/File:WWS_Wallclockwithweightticking.ogg) (low rumble below 120 Hz filtered out) | Work With Sounds / Technical Museum of Slovenia | Wikimedia Commons | CC BY 4.0 |
| scene `command-center` | [Command Center (Loopable)](https://freesound.org/people/running_skyward/sounds/871950/) | running_skyward | Freesound | CC BY 4.0 |
| scene `concert` | [distant concert, traffic, city hum in city center Vilnius Lithuania](https://freesound.org/people/sodassounds/sounds/393336/) | sodassounds | Freesound | CC0 1.0 |
| scene `construction` | [Busy Construction Interior Tall Building](https://freesound.org/people/ABouch/sounds/181185/) | abouch | Freesound | CC0 1.0 |
| scene `crowd-chatter` | [Walla Group: Averages Discussions](https://bigsoundbank.com/walla-group-averages-discussions-s0684.html) | Joseph SARDIN | BigSoundBank | CC0 1.0 |
| scene `dog-barking` | [Barking Dog Inside](https://bigsoundbank.com/barking-dog-inside-s0112.html) | Joseph SARDIN | BigSoundBank | CC0 1.0 |
| scene `fan` | [Fan (Gravity Sound)](https://commons.wikimedia.org/wiki/File:Fan_(Gravity_Sound).wav) | Gravity Sound | Wikimedia Commons | CC BY 4.0 |
| scene `forest` | [Forest](https://bigsoundbank.com/forest-s0100.html) | Joseph SARDIN | BigSoundBank | CC0 1.0 |
| scene `heart-monitor` | [67 Hz electrocardiogram](https://bigsoundbank.com/67-hz-electrocardiogram-s0456.html) | Joseph SARDIN | BigSoundBank | CC0 1.0 |
| scene `helicopter` | [Two helicopters flying](https://bigsoundbank.com/two-helicopters-flying-s0861.html) | Joseph SARDIN | BigSoundBank | CC0 1.0 |
| scene `hospital-hallway` | [Motherhood: Corridor](https://bigsoundbank.com/motherhood-corridor-s0874.html) | Joseph SARDIN | BigSoundBank | CC0 1.0 |
| scene `keyboard-typing` | [Quick Keyboard](https://bigsoundbank.com/quick-keyboard-s1734.html) | Joseph SARDIN | BigSoundBank | CC0 1.0 |
| scene `living-room-tv` | [22. Washing dishes, heard from living room, Hercule Poirot in tv](https://freesound.org/people/mathiaslyhne1/sounds/760987/) (faint TV audio in the background) | mathiaslyhne1 | Freesound | CC0 1.0 |
| scene `night` | [Evening in Gironde, France](https://bigsoundbank.com/evening-in-gironde-france-s1066.html) | Joseph SARDIN | BigSoundBank | CC0 1.0 |
| scene `ocean` | [Small Waves Facing the Ocean](https://bigsoundbank.com/small-waves-facing-the-ocean-s1046.html) | Joseph SARDIN | BigSoundBank | CC0 1.0 |
| scene `phone-ringing` | [Landline Ringtone](https://bigsoundbank.com/landline-ringtone-s0063.html) | Joseph SARDIN | BigSoundBank | CC0 1.0 |
| scene `rain` | [Summer Rain on Terrace](https://bigsoundbank.com/summer-rain-on-terrace-s1019.html) | Joseph SARDIN | BigSoundBank | CC0 1.0 |
| scene `restaurant` | [Restaurant](https://bigsoundbank.com/restaurant-s0624.html) | Joseph SARDIN | BigSoundBank | CC0 1.0 |
| scene `siren` | [Whelen](https://commons.wikimedia.org/wiki/File:Whelen.ogg) | Heggyhomolit | Wikimedia Commons | CC0 |
| scene `stadium` | [WWS Football Austria vs. Sweden](https://commons.wikimedia.org/wiki/File:WWS_FootballAustriavs.Sweden.ogg) | Work With Sounds / Torsten Nilsson | Wikimedia Commons | CC BY 4.0 |
| scene `thunderstorm` | [rbh-thunder-storm](https://commons.wikimedia.org/wiki/File:Rhumphries_-_rbh-thunder-storm.ogg) | RHumphries | Wikimedia Commons | CC BY 3.0 |
| scene `train` | [Eurostar car](https://bigsoundbank.com/eurostar-car-s0635.html) | Joseph SARDIN | BigSoundBank | CC0 1.0 |
| scene `underwater` | [Underwater](https://bigsoundbank.com/underwater-s3430.html) | Joseph SARDIN | BigSoundBank | CC0 1.0 |
| scene `vacuum` | [Carpet vacuum cleaner](https://bigsoundbank.com/carpet-vacuum-cleaner-s2695.html) | Joseph SARDIN | BigSoundBank | CC0 1.0 |
| scene `wind` | [Strong Wind in a Village](https://bigsoundbank.com/strong-wind-in-a-village-s0625.html) | Joseph SARDIN | BigSoundBank | CC0 1.0 |
| stinger `air-horn` | [Truck Horn](https://bigsoundbank.com/truck-horn-s2721.html) | Joseph SARDIN | BigSoundBank | CC0 1.0 |
| stinger `applause` | [Applause: 600 People](https://bigsoundbank.com/applause-600-people-s0021.html) | Joseph SARDIN | BigSoundBank | CC0 1.0 |
| stinger `pa-chime` | [Moscow Metro Station/Escalator PA chime](https://freesound.org/people/chungus43A/sounds/720566/) | chungus43a | Freesound | CC0 1.0 |
| stinger `phone-hangup` | [Dial Tone, Call Ends](https://bigsoundbank.com/dial-tone-call-ends-s2645.html) | Joseph SARDIN | BigSoundBank | CC0 1.0 |
| stinger `phone-pickup` | [phone pickup hangup](https://freesound.org/people/kyles/sounds/637750/) | kyles | Freesound | CC0 1.0 |
| stinger `record-scratch` | [Record Needle Scratches](https://freesound.org/people/mikala_oidua/sounds/346817/) | mikala_oidua | Freesound | CC0 1.0 |
| stinger `roger` | [Radio Roger](https://freesound.org/people/areniporgen/sounds/700160/) | areniporgen | Freesound | CC0 1.0 |
| stinger `slide-whistle` | [slide_whistle_up_down_slow_01](https://freesound.org/people/joedeshon/sounds/79685/) | joedeshon | Freesound | CC BY 4.0 |
| stinger `trailer-boom` | [Stingers and Stabs 002](https://freesound.org/people/OverlookHotelRecords/sounds/840805/) | overlookhotelrecords | Freesound | CC0 1.0 |

Additional sounds: Joseph SARDIN - BigSoundBank.com (https://bigsoundbank.com).

### Used for measurement only (not distributed)

These recordings were only measured; just a few derived numbers end up in the code.

- Dog bark (both editions): BigSoundBank #0112 "Barking Dog Inside" by Joseph SARDIN (CC0 1.0); per-frame pitch and
  spectral shape of its barks are stored in `src/js/scenes.js` (`tools/fit-sounds.js`, `tools/references.json`).
- Whisper effect tone curve (`src/js/dsp.js`), fitted to the long-term spectrum of:
  - ["20070121.whispering.01.wav"](https://freesound.org/people/dobroide/sounds/29654/) by dobroide (CC BY 4.0)
  - ["1 to 10 - female - whisper - tape recorder"](https://freesound.org/people/Valerie-Vivegnis/sounds/838061/) by Valerie-Vivegnis (CC BY 4.0)
  - ["theres no time"](https://freesound.org/people/capturedlv/sounds/346869/) by capturedlv (CC0 1.0)
  - test voices: four readings of Keats' "Fragment of an Ode to Maia" from LibriVox (public domain,
    https://archive.org/details/fragment_of_an_ode_to_maia_2102.poem_librivox) and Windows text-to-speech.
