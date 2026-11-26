'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { execFileSync } = require('node:child_process');
const { launch, findBrowser } = require('./cdp.js');
const { build, OUT_FILE, FULL_FILE } = require('../build.js');

const FFPROBE_CANDIDATES = [
  'C:/ffmpeg/ffprobe.exe',
  'C:/ffmpeg/bin/ffprobe.exe',
  'ffprobe',
];

function findFfprobe() {
  for (const p of FFPROBE_CANDIDATES) {
    try {
      if (p.includes('/') && !fs.existsSync(p)) continue;
      execFileSync(p, ['-version'], { stdio: 'ignore' });
      return p;
    } catch (_) {}
  }
  return null;
}

const FFPROBE = findFfprobe();

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// 16-bit PCM WAV -> { sr, channels, data: [Float32Array per channel] }
function readWav(buf) {
  assert.equal(buf.toString('ascii', 0, 4), 'RIFF');
  let pos = 12;
  let fmt = null;
  while (pos + 8 <= buf.length) {
    const id = buf.toString('ascii', pos, pos + 4);
    const size = buf.readUInt32LE(pos + 4);
    if (id === 'fmt ') fmt = { channels: buf.readUInt16LE(pos + 10), sr: buf.readUInt32LE(pos + 12), bits: buf.readUInt16LE(pos + 22) };
    if (id === 'data') {
      assert.ok(fmt && fmt.bits === 16);
      const frames = Math.floor(size / (2 * fmt.channels));
      const data = Array.from({ length: fmt.channels }, () => new Float32Array(frames));
      for (let i = 0; i < frames; i++) {
        for (let c = 0; c < fmt.channels; c++) data[c][i] = buf.readInt16LE(pos + 8 + 2 * (i * fmt.channels + c)) / 32768;
      }
      return { sr: fmt.sr, channels: fmt.channels, data };
    }
    pos += 8 + size + (size & 1);
  }
  throw new Error('no data chunk');
}

// RMS of channel 0 between two times (s)
function rmsBetween(wav, t0, t1) {
  const x = wav.data[0];
  const a = Math.max(0, Math.floor(t0 * wav.sr));
  const b = Math.min(x.length, Math.floor(t1 * wav.sr));
  let s = 0;
  for (let i = a; i < b; i++) s += x[i] * x[i];
  return Math.sqrt(s / Math.max(1, b - a));
}

// Entries of a stored .zip: [{ name, data }]
function readZip(buf) {
  const eocd = buf.length - 22;
  assert.equal(buf.readUInt32LE(eocd), 0x06054b50, 'zip end record');
  const n = buf.readUInt16LE(eocd + 10);
  let cd = buf.readUInt32LE(eocd + 16);
  const out = [];
  for (let i = 0; i < n; i++) {
    assert.equal(buf.readUInt32LE(cd), 0x02014b50);
    const nameLen = buf.readUInt16LE(cd + 28);
    const name = buf.toString('utf8', cd + 46, cd + 46 + nameLen);
    const local = buf.readUInt32LE(cd + 42);
    const size = buf.readUInt32LE(local + 18);
    const lnameLen = buf.readUInt16LE(local + 26);
    const data = buf.subarray(local + 30 + lnameLen, local + 30 + lnameLen + size);
    assert.equal(buf.readUInt32LE(local + 14), require('node:zlib').crc32(data), `${name} CRC`);
    out.push({ name, data });
    cd += 46 + nameLen;
  }
  return out;
}

async function runBrowserSuite(browserName) {
  const exe = findBrowser(browserName);
  if (!exe) {
    console.log(`[SKIP] ${browserName} not installed`);
    return;
  }
  console.log(`[E2E] Testing ${browserName} (${exe})...`);

  const downloadDir = fs.mkdtempSync(path.join(os.tmpdir(), `vfx-dl-${browserName}-`));
  const browser = await launch({
    browser: browserName,
    args: [
      '--no-sandbox',
      '--disable-gpu',
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      '--autoplay-policy=no-user-gesture-required',
    ],
  });

  try {
    const fileUrl = pathToFileURL(OUT_FILE).href;
    const page = await browser.openPage(fileUrl, { downloadDir });
    await page.setViewport(1440, 920);

    // Wait for initial sample voice processing to settle
    await sleep(600);

    // 1. Check no exceptions or error logs
    const exceptions = page.logs.filter((l) => l.type === 'exception' || l.type === 'error');
    assert.equal(exceptions.length, 0, `Unexpected page errors in ${browserName}: ${JSON.stringify(exceptions)}`);

    // 2. Verify UI elements and offline badge
    const uiState = await page.eval(`(() => ({
      title: document.title,
      badge: document.getElementById('offline-badge')?.textContent?.trim(),
      presetCount: window.VFX?.PRESETS?.length || 0,
      paramCount: window.VFX?.PARAMS?.length || 0,
      cardCount: ['character', 'expression', 'effect', 'space', 'background'].reduce((n, t) => { window.VFX.app.showTab(t); return n + document.querySelectorAll('.preset-card').length; }, 0),
      tabs: Array.from(document.querySelectorAll('.layer-tab')).map(t => t.dataset.tab),
      missingControls: window.VFX.PARAMS.filter(p => p.kind !== 'export' && !document.getElementById('ctrl-' + p.id)).map(p => p.id),
      hasSampleAudio: (window.VFX?.app?.engine?.getRawAudio()?.length || 0) > 44100,
      browserNote: document.getElementById('browser-note').hidden ? '' : document.getElementById('browser-note-text').textContent,
      exportLabels: [document.getElementById('label-export').textContent, document.getElementById('label-export-card').textContent],
    }))()`);

    assert.equal(uiState.title, 'Voice FX Studio');
    assert.ok(uiState.badge.includes('100% offline'));
    assert.ok(uiState.presetCount >= 50);
    assert.equal(uiState.cardCount, uiState.presetCount);
    assert.deepEqual(uiState.tabs, ['source', 'character', 'expression', 'effect', 'space', 'background', 'output']);
    assert.deepEqual(uiState.missingControls, [], 'every setting has a control in one of the tabs');
    assert.equal(uiState.hasSampleAudio, true);
    assert.equal(uiState.browserNote, '', 'no browser warning in Chrome / Edge');
    assert.deepEqual(uiState.exportLabels, ['Export MP3', 'Export MP3'], 'one wording for export');

    // The built file allows no network at all: its Content-Security-Policy refuses even a fetch of a data: URL
    const netBlocked = await page.eval(`(async () => {
      try {
        await fetch('data:text/plain,x');
        return false;
      } catch (_) {
        return Boolean(document.querySelector('meta[http-equiv="Content-Security-Policy"]'));
      }
    })()`);
    assert.equal(netBlocked, true, 'connect-src none in the built file');

    // 3. Test category tab filtering and double-click slider reset
    const filterResult = await page.eval(`(async () => {
      window.VFX.app.showTab('character');
      const animalsTab = Array.from(document.querySelectorAll('.tab-btn')).find(b => b.dataset.category === 'Animals');
      animalsTab.click();
      const animalCards = document.querySelectorAll('.preset-card').length;
      const allTab = Array.from(document.querySelectorAll('.tab-btn')).find(b => b.dataset.category === 'All');
      allTab.click();

      // Change pitch slider then double-click to reset
      const pitchSlider = document.getElementById('ctrl-pitch');
      pitchSlider.value = '10';
      pitchSlider.dispatchEvent(new Event('input'));
      const afterSlide = window.VFX.app.engine.params.pitch;
      pitchSlider.dispatchEvent(new MouseEvent('dblclick'));
      const afterReset = window.VFX.app.engine.params.pitch;
      return { animalCards, afterSlide, afterReset };
    })()`);
    assert.equal(filterResult.animalCards, 34);
    assert.equal(filterResult.afterSlide, 10);
    assert.equal(filterResult.afterReset, 0);

    // 4. Test Microphone Recording on file:// (with fake media stream)
    await page.eval(`(() => { document.getElementById('btn-record').click(); })()`);
    await sleep(750);
    const isRec = await page.eval(`window.VFX.app.recorder.isRecording()`);
    assert.equal(isRec, true, 'Recorder should be active after clicking #btn-record');

    await page.eval(`(() => { document.getElementById('btn-record').click(); })()`);
    await sleep(800);
    const recLen = await page.eval(`window.VFX.app.engine.getRawAudio()?.length || 0`);
    assert.ok(recLen > 15000, `Expected recorded audio samples > 15000, got ${recLen}`);

    // Reload clean Sample Voice for deterministic export checks
    await page.eval(`window.VFX.app.loadAudioSamples(window.VFX.Recorder.generateDemoVoice(44100), 'Sample Voice')`);
    await sleep(400);

    // 5. Test Custom Preset save/apply/delete in localStorage
    const customCheck = await page.eval(`(async () => {
      await window.VFX.app.applyPresetById('chipmunk');
      const input = document.getElementById('custom-preset-name');
      input.value = 'Coworker Test Preset';
      document.getElementById('btn-save-preset').click();
      const savedCount = JSON.parse(localStorage.getItem('vfx_custom_presets_v1') || '[]').length;
      document.getElementById('btn-reset').click();
      // Apply saved custom preset
      const item = document.querySelector('.custom-preset-item-name');
      item.click();
      const appliedPitch = window.VFX.app.engine.params.pitch;
      const savedLayers = JSON.parse(localStorage.getItem('vfx_custom_presets_v1') || '[]')[0].layers;
      return { savedCount, appliedPitch, savedLayers, restoredLayers: window.VFX.app.getLayers() };
    })()`);
    assert.equal(customCheck.savedCount, 1);
    assert.equal(customCheck.appliedPitch, 9);
    assert.equal(customCheck.savedLayers.character, 'chipmunk');
    assert.equal(customCheck.restoredLayers.character, 'chipmunk');

    // 5b. Imported preset JSON with bad values must be clamped / rejected, not passed to the DSP
    const badImport = await page.eval(`(async () => {
      localStorage.setItem('vfx_custom_presets_v1', JSON.stringify([
        { name: 'Broken Import', params: { pitch: 1000, echoFeedback: 5, scene: 'bogus-scene', reverbType: 'nope', bgVol: 'loud' } },
      ]));
      window.VFX.app.renderCustomPresets();
      document.querySelector('.custom-preset-item-name').click();
      await new Promise(r => setTimeout(r, 300));
      const p = window.VFX.app.engine.params;
      const out = { pitch: p.pitch, echoFeedback: p.echoFeedback, scene: p.scene, reverbType: p.reverbType, bgVol: p.bgVol };
      localStorage.removeItem('vfx_custom_presets_v1');
      window.VFX.app.renderCustomPresets();
      return out;
    })()`);
    assert.deepEqual(badImport, { pitch: 24, echoFeedback: 0.9, scene: 'none', reverbType: 'none', bgVol: 0.4 });

    // 5c. Space must still toggle playback after a slider has focus; Stop must detach the output so
    //     echo/reverb tails stop ringing (previously they kept playing after Stop).
    const kb = await page.eval(`(async () => {
      await window.VFX.app.resetAll();
      await window.VFX.app.applyPresetById('stadium-announcer'); // long echo + reverb
      const slider = document.getElementById('ctrl-pitch');
      slider.focus();
      slider.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true }));
      await new Promise(r => setTimeout(r, 800));
      const playingAfterSpace = window.VFX.app.engine.isPlaying();
      let disconnects = 0;
      const orig = AudioNode.prototype.disconnect;
      AudioNode.prototype.disconnect = function () { disconnects++; return orig.apply(this, arguments); };
      window.VFX.app.engine.stop();
      // Stop fades the output out over 15 ms (no click), then detaches it
      await new Promise(r => setTimeout(r, 150));
      AudioNode.prototype.disconnect = orig;
      return { playingAfterSpace, disconnects, playingAfterStop: window.VFX.app.engine.isPlaying() };
    })()`);
    assert.equal(kb.playingAfterSpace, true, 'Space should start playback even when a slider has focus');
    assert.ok(kb.disconnects >= 1, 'Stop should disconnect the output graph');
    assert.equal(kb.playingAfterStop, false);

    // 5c2. Stages at rest (drive, effort, the gate) are left out of the graph; dragging one off rest while playing
    //      builds it once, early in the drag (the values must not keep pushing the rebuild back), and playback
    //      goes on
    const wake = await page.eval(`(async () => {
      const app = window.VFX.app;
      const eng = app.engine;
      await app.resetAll();
      const made = [];
      const proto = BaseAudioContext.prototype;
      const orig = proto.createWaveShaper;
      proto.createWaveShaper = function () { const n = orig.apply(this, arguments); made.push({ n: n, t: performance.now() }); return n; };
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      try {
        await eng.play();
        await wait(500);
        const atRest = made.length;
        // A slider drag: a new value every 30 ms for 0.6 s
        const t0 = performance.now();
        for (let k = 1; k <= 20; k++) {
          eng.setParam('drive', k * 0.035);
          await wait(30);
        }
        const dragMs = Math.round(performance.now() - t0);
        await wait(400);
        const driven = made.filter((m) => m.n.oversample === '4x');
        return { atRest, dragMs, builtAfterMs: driven.length ? Math.round(driven[0].t - t0) : null, driven: driven.length, playing: eng.isPlaying() };
      } finally {
        proto.createWaveShaper = orig;
        eng.stop();
        await app.resetAll();
      }
    })()`);
    assert.equal(wake.atRest, 0, 'no shaper while drive and effort are at rest');
    assert.equal(wake.driven, 1, 'one rebuild for the whole drag');
    assert.ok(wake.builtAfterMs !== null && wake.builtAfterMs < wake.dragMs / 2, `the drive stage is built early in the drag (${wake.builtAfterMs} ms into ${wake.dragMs} ms)`);
    assert.equal(wake.playing, true, 'playback goes on after the rebuild');

    // 5d. Layers stack: cards from different layers combine; swapping one layer keeps the others; a slider
    //     tweak survives until the layer that owns it changes; clicking an active card removes it; changing
    //     only the background must not re-run the (slow) worker voice pass.
    const layered = await page.eval(`(async () => {
      const app = window.VFX.app;
      const eng = app.engine;
      const wait = (ms) => new Promise(r => setTimeout(r, ms));
      await app.resetAll();
      const card = (id) => {
        app.showTab(window.VFX.presetLayer(window.VFX.findPreset(id)));
        Array.from(document.querySelectorAll('.tab-btn')).find(b => b.dataset.category === 'All').click();
        return document.querySelector('.preset-card[data-preset-id="' + id + '"]');
      };
      const tabValue = (t) => document.querySelector('.layer-tab[data-tab="' + t + '"] .tab-value').textContent;
      const activeCards = () => ['character', 'effect', 'space', 'background'].reduce((n, t) => { app.showTab(t); return n + document.querySelectorAll('.preset-card.active').length; }, 0);
      const pick = (keys) => Object.fromEntries(keys.map(k => [k, eng.params[k]]));
      let voiceCalls = 0;
      const origCall = window.VFX.call;
      window.VFX.call = function (type) { if (type === 'voice') voiceCalls++; return origCall.apply(this, arguments); };

      card('chipmunk').click();
      card('walkie-talkie').click();
      card('cathedral').click();
      card('scene-rain').click();
      await wait(500);
      const stack = {
        layers: app.getLayers(),
        params: pick(['pitch', 'lowCut', 'midGain', 'startStinger', 'reverbType', 'scene']),
        activeCards: activeCards(),
        filledSlots: document.querySelectorAll('.layer-tab.filled:not([data-tab="source"]):not([data-tab="output"])').length,
        slotText: ['character', 'effect', 'space', 'background'].map(tabValue),
        sliderPitch: document.getElementById('ctrl-pitch').value,
        selectScene: document.getElementById('ctrl-scene').value,
      };

      const bg = document.getElementById('ctrl-bgVol');
      bg.value = '0.8';
      bg.dispatchEvent(new Event('input'));
      voiceCalls = 0;
      card('robot').click();
      await wait(400);
      const swapped = {
        layers: app.getLayers(),
        params: pick(['pitch', 'robot', 'lowCut', 'reverbType', 'scene', 'bgVol']),
        tweakNoteVisible: !document.querySelector('.layer-tab[data-tab="background"] .tab-badge').hidden,
        voiceCalls,
      };

      // Background stacks: Beach and Dog are added as sounds 2 and 3 (rain and its level tweak stay put);
      // adding sounds must not re-run the voice pass
      voiceCalls = 0;
      card('scene-beach').click();
      card('sound-dog').click();
      await wait(500);
      const mixerRows = () => Array.from(document.querySelectorAll('#sound-mixer .sound-row.playing'));
      const bgAdded = {
        params: pick(['scene', 'bgVol', 'scene2', 'bgVol2', 'scene3', 'bgVol3']),
        voiceCalls,
        mixer: mixerRows().map(r => r.querySelector('.sound-name').textContent),
        bgSlotText: tabValue('background'),
      };
      // Mixer level slider drives that sound's level and the matching big slider
      const dogLevel = mixerRows()[2].querySelector('.sound-level');
      dogLevel.value = '0.7';
      dogLevel.dispatchEvent(new Event('input'));
      const dogLevelSync = { param: eng.params.bgVol3, bigSlider: document.getElementById('ctrl-bgVol3').value };
      // Clicking Rain again removes sound 1 only (its level tweak goes with it); the mixer x removes the dog
      card('scene-rain').click();
      await wait(300);
      mixerRows().find(r => r.querySelector('.sound-name').textContent === 'Dog Barking').querySelector('.sound-remove').click();
      await wait(400);
      const bgRemoved = { params: pick(['scene', 'bgVol', 'scene2', 'scene3']), mixer: mixerRows().length };

      card('scene-beach').click();
      document.querySelector('#insp-effect .layer-remove').click();
      await wait(400);
      const removed = {
        layers: app.getLayers(),
        params: pick(['scene', 'scene2', 'lowCut', 'startStinger', 'robot']),
        mixerHidden: mixerRows().length === 0 && tabValue('background') === 'None',
      };

      // A sound that comes with another layer (Mission Control's command-center hum) keeps playing when a
      // background sound is added; its mixer x silences it
      await app.resetAll();
      await app.applyPresetById('mission-control');
      card('sound-dog').click();
      await wait(400);
      const incidental = {
        params: pick(['scene', 'scene2']),
        mixer: mixerRows().map(r => [r.querySelector('.sound-name').textContent, r.querySelector('.sound-name').classList.contains('inherited')]),
      };
      mixerRows()[0].querySelector('.sound-remove').click();
      await wait(300);
      incidental.after = pick(['scene', 'scene2']);

      // At most 10 background sounds; of the empty slots only one shows, to add the next sound
      await app.resetAll();
      const emptyRowsShown = Array.from(document.querySelectorAll('#sound-mixer .sound-row')).filter(r => !r.hidden && !r.classList.contains('playing')).length;
      ['scene-rain', 'sound-dog', 'sound-fan', 'scene-wind', 'sound-siren', 'sound-helicopter', 'sound-vacuum', 'sound-typing',
        'sound-hvac-roar', 'sound-pump-drone', 'sound-fan-hum'].forEach(id => card(id).click());
      const limitStatus = document.getElementById('status-text').textContent; // before renders report "Ready"
      await wait(500);
      const limit = { background: app.getLayers().background, status: limitStatus, emptyRowsShown,
        rowsShownFull: Array.from(document.querySelectorAll('#sound-mixer .sound-row')).filter(r => !r.hidden).length };

      document.getElementById('tab-space').click();
      const spaceTab = app.getActiveTab();
      const spaceCards = Array.from(document.querySelectorAll('.preset-card'));
      const onlySpaceCards = spaceCards.length > 0 && spaceCards.every(c => c.dataset.layer === 'space');
      window.VFX.call = origCall;
      await app.resetAll();
      return { stack, swapped, bgAdded, dogLevelSync, bgRemoved, removed, incidental, limit, spaceTab, onlySpaceCards };
    })()`);
    assert.deepEqual(layered.stack.layers, { character: 'chipmunk', expression: null, effect: 'walkie-talkie', space: 'cathedral', background: ['scene-rain', null, null, null, null, null, null, null, null, null] });
    assert.deepEqual(layered.stack.params, { pitch: 9, lowCut: 520, midGain: 10, startStinger: 'squelch', reverbType: 'cathedral', scene: 'rain' });
    assert.equal(layered.stack.activeCards, 4);
    assert.equal(layered.stack.filledSlots, 4);
    assert.deepEqual(layered.stack.slotText, ['Chipmunk', 'Walkie-Talkie', 'Grand Cathedral', 'Rainy Day']);
    assert.equal(layered.stack.sliderPitch, '9');
    assert.equal(layered.stack.selectScene, 'rain');
    assert.equal(layered.swapped.layers.character, 'robot');
    assert.deepEqual(layered.swapped.params, { pitch: 0, robot: 1, lowCut: 520, reverbType: 'cathedral', scene: 'rain', bgVol: 0.8 });
    assert.equal(layered.swapped.tweakNoteVisible, true);
    assert.ok(layered.swapped.voiceCalls >= 1, 'Changing the character must re-render the voice');
    assert.deepEqual(layered.bgAdded.params, { scene: 'rain', bgVol: 0.8, scene2: 'ocean', bgVol2: 0.45, scene3: 'dog-barking', bgVol3: 0.3 });
    assert.equal(layered.bgAdded.voiceCalls, 0, 'Changing only the background must not re-render the voice');
    assert.deepEqual(layered.bgAdded.mixer, ['Rainy Day', 'Ocean Beach', 'Dog Barking']);
    assert.equal(layered.bgAdded.bgSlotText, '3 of 10 sounds');
    assert.deepEqual(layered.dogLevelSync, { param: 0.7, bigSlider: '0.7' });
    assert.deepEqual(layered.bgRemoved.params, { scene: 'none', bgVol: 0.4, scene2: 'ocean', scene3: 'none' });
    assert.equal(layered.bgRemoved.mixer, 1);
    assert.deepEqual(layered.removed.layers, { character: 'robot', expression: null, effect: null, space: 'cathedral', background: [null, null, null, null, null, null, null, null, null, null] });
    assert.deepEqual(layered.removed.params, { scene: 'none', scene2: 'none', lowCut: 20, startStinger: 'none', robot: 1 });
    assert.equal(layered.removed.mixerHidden, true);
    assert.deepEqual(layered.incidental.params, { scene: 'command-center', scene2: 'dog-barking' });
    assert.deepEqual(layered.incidental.mixer, [['Command Center', true], ['Dog Barking', false]]);
    assert.deepEqual(layered.incidental.after, { scene: 'none', scene2: 'dog-barking' });
    assert.deepEqual(layered.limit.background, ['scene-rain', 'sound-dog', 'sound-fan', 'scene-wind', 'sound-siren', 'sound-helicopter',
      'sound-vacuum', 'sound-typing', 'sound-hvac-roar', 'sound-pump-drone']);
    assert.ok(layered.limit.status.includes('already has 10 sounds'), `Expected 10-sound limit message, got: ${layered.limit.status}`);
    assert.equal(layered.limit.emptyRowsShown, 1, 'an empty background shows one row to add a sound');
    assert.equal(layered.limit.rowsShownFull, 10, 'ten sounds, no empty row');
    assert.equal(layered.spaceTab, 'space');
    assert.equal(layered.onlySpaceCards, true);

    // 5e. Settings panel: a hand-changed value is marked (blue dot + tick at the preset value) and counted
    //     on its tab; "Reset my changes" goes back to the preset; settings that do nothing are marked off;
    //     frequency sliders are logarithmic.
    const marks = await page.eval(`(async () => {
      const app = window.VFX.app;
      await app.resetAll();
      await app.setLayers({ effect: 'walkie-talkie' });
      app.showTab('effect');
      const row = (id) => document.querySelector('.param-row[data-param="' + id + '"]');
      const presetStatic = app.engine.params.static;
      const stat = document.getElementById('ctrl-static');
      stat.value = '0.5';
      stat.dispatchEvent(new Event('input'));
      const changed = {
        mine: row('static').classList.contains('mine'),
        tick: !row('static').querySelector('.tick').hidden,
        badge: document.querySelector('.layer-tab[data-tab="effect"] .tab-badge').textContent,
        allMine: document.querySelectorAll('.param-row.mine').length,
        robotPitchOff: row('robotPitch').classList.contains('off'),
        ringFreqOff: row('ringFreq').classList.contains('off'),
      };
      document.querySelector('#insp-effect .layer-reset').click();
      await new Promise(r => setTimeout(r, 200));
      const afterReset = { back: app.engine.params.static === presetStatic, mine: row('static').classList.contains('mine') };
      const lc = document.getElementById('ctrl-lowCut');
      const lcPos = Number(lc.value);
      lc.value = '500';
      lc.dispatchEvent(new Event('input'));
      const lowCutAtMiddle = app.engine.params.lowCut;
      await app.resetAll();
      return { changed, afterReset, lcMax: Number(lc.max), lcPos, lowCutAtMiddle };
    })()`);
    assert.deepEqual(marks.changed, { mine: true, tick: true, badge: '1', allMine: 1, robotPitchOff: true, ringFreqOff: true });
    assert.deepEqual(marks.afterReset, { back: true, mine: false });
    assert.equal(marks.lcMax, 1000);
    assert.ok(marks.lcPos > 600 && marks.lcPos < 800, `520 Hz sits about 70% along a log slider, got ${marks.lcPos}`);
    assert.equal(marks.lowCutAtMiddle, 200, 'the middle of the 20-2000 Hz log slider is 200 Hz');

    // 5f. Stacked voices: a second voice plays at the same time with its own recording, Character and
    //     Effect; Space and Background are shared; a mic take goes into the selected voice.
    const voices = await page.eval(`(async () => {
      const app = window.VFX.app;
      const eng = app.engine;
      const wait = (ms) => new Promise(r => setTimeout(r, ms));
      const tabValue = (t) => document.querySelector('.layer-tab[data-tab="' + t + '"] .tab-value').textContent;
      await app.resetAll();
      await app.applyPresetById('chipmunk');
      const v1Len = eng.getVoice(0).raw.length;
      await app.addVoice();
      const added = {
        count: eng.voiceCount(), active: app.getActiveVoice(), lanes: document.querySelectorAll('.tl-lane').length,
        tab: app.getActiveTab(), hasAudio: app.getVoices()[1].hasAudio, sourceTitle: document.getElementById('source-title').textContent,
        tabMeta: document.querySelector('.layer-tab[data-tab="character"] .tab-meta').textContent,
        spaceMeta: document.querySelector('.layer-tab[data-tab="space"] .tab-meta').textContent,
      };
      // A mic take goes into the selected voice (Voice 2), Voice 1 keeps its sample voice
      document.getElementById('btn-record').click();
      await wait(700);
      document.getElementById('btn-record').click();
      await wait(900);
      const rec = { v2: eng.getVoice(1).raw ? eng.getVoice(1).raw.length : 0, v1Same: eng.getVoice(0).raw.length === v1Len };
      // ...then its own sample speaker, for a deterministic mix
      document.getElementById('btn-demo-voice').click();
      await wait(600);
      await app.applyPresetById('robot');
      await app.applyPresetById('walkie-talkie');
      // Space and Background picked while Voice 2 is selected apply to both voices
      await app.applyPresetById('small-room');
      await app.applyPresetById('scene-rain');
      await wait(300);
      const both = (k) => [eng.voiceParams(0)[k], eng.voiceParams(1)[k]];
      const params = { pitch: both('pitch'), robot: both('robot'), lowCut: both('lowCut'), reverbType: both('reverbType'), scene: both('scene') };
      // A voice slider changes only the selected voice; a Space slider changes both
      const pitch = document.getElementById('ctrl-pitch');
      pitch.value = '-5';
      pitch.dispatchEvent(new Event('input'));
      const rmix = document.getElementById('ctrl-reverbMix');
      rmix.value = '0.6';
      rmix.dispatchEvent(new Event('input'));
      await wait(400);
      const tweaked = { pitch: both('pitch'), reverbMix: both('reverbMix'), v2Tweaks: app.getVoices()[1].tweaks };
      const v2Tabs = ['character', 'effect', 'space', 'background'].map(tabValue);
      app.selectVoice(0);
      const v1Tabs = ['character', 'effect', 'space', 'background'].map(tabValue);
      const v1Pitch = document.getElementById('ctrl-pitch').value;
      const lanesSel = Array.from(document.querySelectorAll('.tl-lane')).map(l => l.classList.contains('sel'));
      const exportRows = document.querySelectorAll('#voice-export-list .ve-row').length;
      // Voice 2 starts 2 s after Voice 1
      await app.setVoiceStart(1, 2);
      await wait(200);
      const tl = eng.getTimeline();
      return {
        added, rec, params, tweaked, v2Tabs, v1Tabs, v1Pitch, lanesSel, exportRows,
        roomType: window.VFX.findPreset('small-room').params.reverbType,
        robotName: window.VFX.findPreset('robot').name,
        walkieLowCut: window.VFX.findPreset('walkie-talkie').params.lowCut,
        names: app.getVoices().map(v => v.name),
        offsets: [tl.voices[0].startStingerOffset, tl.voices[1].startStingerOffset],
        ends: [tl.voices[0].blockEnd, tl.voices[1].blockEnd], total: tl.total,
      };
    })()`);
    assert.deepEqual(voices.added, { count: 2, active: 1, lanes: 2, tab: 'source', hasAudio: false, sourceTitle: 'Voice 2', tabMeta: 'Voice 2', spaceMeta: 'All voices' });
    assert.ok(voices.rec.v2 > 15000, `mic take should land in Voice 2, got ${voices.rec.v2} samples`);
    assert.equal(voices.rec.v1Same, true, 'Voice 1 keeps its audio');
    assert.deepEqual(voices.params, {
      pitch: [9, 0], robot: [0, 1], lowCut: [20, voices.walkieLowCut],
      reverbType: [voices.roomType, voices.roomType], scene: ['rain', 'rain'],
    });
    assert.deepEqual(voices.tweaked.pitch, [9, -5]);
    assert.deepEqual(voices.tweaked.reverbMix, [0.6, 0.6]);
    assert.deepEqual(voices.tweaked.v2Tweaks, { pitch: -5 }, 'only voice settings are kept per voice');
    assert.deepEqual(voices.v2Tabs.slice(0, 2), [voices.robotName, 'Walkie-Talkie']);
    assert.deepEqual(voices.v1Tabs.slice(0, 2), ['Chipmunk', 'From Chipmunk']);
    assert.deepEqual(voices.v1Tabs.slice(2), voices.v2Tabs.slice(2), 'Space and Background tabs are shared');
    assert.equal(voices.v1Pitch, '9');
    assert.deepEqual(voices.lanesSel, [true, false]);
    assert.equal(voices.exportRows, 2);
    assert.deepEqual(voices.names, ['Voice 1', 'Voice 2']);
    assert.ok(Math.abs(voices.offsets[1] - voices.offsets[0] - 2) < 1e-6, `Voice 2 block starts 2 s after Voice 1: ${voices.offsets}`);
    assert.ok(voices.total > voices.ends[1], 'the mix lasts until Voice 2 is done');
    fs.mkdirSync(path.join(__dirname, '..', 'demo'), { recursive: true });
    await page.screenshot(path.join(__dirname, '..', 'demo', `ui_voices_${browserName}.png`));

    // 5g. Drag Voice 2 along the timeline, mute, duplicate; export the mix, the mix with Voice 2 muted,
    //     Voice 1 on its own, and everything as a .zip. Before Voice 2 starts, the mix with and without it
    //     must be identical sample for sample; inside its block they must differ.
    const voiceExports = await page.eval(`(async () => {
      const app = window.VFX.app;
      const eng = app.engine;
      const wait = (ms) => new Promise(r => setTimeout(r, ms));
      const b64 = (bytes) => btoa(Array.from(bytes, b => String.fromCharCode(b)).join(''));
      const lane = document.querySelectorAll('.tl-lane')[1].querySelector('canvas');
      const rect = lane.getBoundingClientRect();
      const tl0 = eng.getTimeline();
      const vt = tl0.voices[1];
      const x0 = rect.left + ((vt.voiceStart + vt.voiceDur / 2) / tl0.total) * rect.width;
      const y = rect.top + rect.height / 2;
      const pe = (type, x) => new PointerEvent(type, { clientX: x, clientY: y, pointerId: 7, button: 0, bubbles: true });
      lane.dispatchEvent(pe('pointerdown', x0));
      lane.dispatchEvent(pe('pointermove', x0 + 40));
      lane.dispatchEvent(pe('pointermove', x0 + 90));
      lane.dispatchEvent(pe('pointerup', x0 + 90));
      await wait(400);
      const drag = { at: app.getVoices()[1].at, expected: 2 + (90 / rect.width) * tl0.total, active: app.getActiveVoice() };
      await app.setVoiceStart(1, 2);

      // Exports: WAV stereo, loudness off (so the two mixes can be compared sample for sample)
      document.getElementById('export-format').value = 'wav';
      document.getElementById('export-format').dispatchEvent(new Event('change'));
      document.getElementById('export-channels').value = 'stereo';
      document.getElementById('export-channels').dispatchEvent(new Event('change'));
      const norm = document.getElementById('export-loudness');
      norm.value = 'off';
      norm.dispatchEvent(new Event('change'));
      const tl = eng.getTimeline();
      const mixRes = await app.exportNow();
      await app.setVoiceMuted(1, true);
      const muted = { lane: document.querySelectorAll('.tl-lane.muted').length, total: eng.getTimeline().total };
      const mutedRes = await app.exportNow();
      await app.setVoiceMuted(1, false);
      const soloRes = await app.exportVoice(0);
      const zip = await app.exportAll();

      // Duplicate Voice 1: same recording and layers, selected; then remove it again
      app.selectVoice(0);
      await app.duplicateVoice();
      const dup = { count: eng.voiceCount(), active: app.getActiveVoice(), voices: app.getVoices().map(v => [v.name, v.layers.character, v.at]) };
      await app.removeVoice(1);

      norm.checked = true;
      norm.dispatchEvent(new Event('change'));
      return {
        drag, muted, dup, total: tl.total, v2Start: tl.voices[1].startStingerOffset, v1: tl.voices[0],
        mix: { duration: mixRes.duration, fileName: mixRes.fileName, b64: b64(mixRes.bytes) },
        mutedMix: { duration: mutedRes.duration, b64: b64(mutedRes.bytes) },
        solo: { duration: soloRes.duration, fileName: soloRes.fileName, b64: b64(soloRes.bytes) },
        zip: { fileName: zip.fileName, files: zip.files, b64: b64(zip.bytes) },
        afterDup: app.getVoices().map(v => v.name),
      };
    })()`);
    assert.ok(Math.abs(voiceExports.drag.at - voiceExports.drag.expected) < 0.05, `drag moved Voice 2 to ${voiceExports.drag.at}, expected ${voiceExports.drag.expected}`);
    assert.equal(voiceExports.drag.active, 1, 'dragging a voice selects it');
    assert.equal(voiceExports.muted.lane, 1);
    assert.ok(Math.abs(voiceExports.muted.total - voiceExports.total) < 1e-6, 'muting keeps the timeline length');
    assert.deepEqual(voiceExports.dup, { count: 3, active: 1, voices: [['Voice 1', 'chipmunk', 0], ['Voice 3', 'chipmunk', 0], ['Voice 2', 'robot', 2]] });
    assert.deepEqual(voiceExports.afterDup, ['Voice 1', 'Voice 2']);
    assert.equal(voiceExports.mix.fileName, 'voice-fx-mix.wav');
    assert.equal(voiceExports.solo.fileName, 'voice-fx-mix-voice-1.wav');
    assert.ok(Math.abs(voiceExports.mix.duration - voiceExports.total) < 1e-6);

    const mixWav = readWav(Buffer.from(voiceExports.mix.b64, 'base64'));
    const mutedWav = readWav(Buffer.from(voiceExports.mutedMix.b64, 'base64'));
    const soloWav = readWav(Buffer.from(voiceExports.solo.b64, 'base64'));
    assert.equal(mixWav.channels, 2);
    assert.ok(Math.abs(mixWav.data[0].length / 44100 - voiceExports.total) < 0.01);
    assert.equal(mixWav.data[0].length, mutedWav.data[0].length, 'a muted voice still counts for the length');
    const diff = (t0, t1) => {
      const a = Math.floor(t0 * 44100);
      const b = Math.floor(t1 * 44100);
      let s = 0;
      for (let i = a; i < b; i++) s += (mixWav.data[0][i] - mutedWav.data[0][i]) ** 2;
      return Math.sqrt(s / (b - a));
    };
    const before = diff(0, voiceExports.v2Start - 0.01);
    const during = diff(voiceExports.v2Start + 0.3, voiceExports.v2Start + 2.3);
    assert.ok(before < 1e-4, `mix must not change before Voice 2 starts (difference ${before})`);
    assert.ok(during > 0.01, `Voice 2 must be in the mix at its own time (difference ${during})`);
    // The rain is in the mix before anyone talks, but a voice on its own has no background and starts at 0
    assert.ok(rmsBetween(mixWav, 0.05, voiceExports.v1.startStingerOffset - 0.05) > 0.003, 'background pre-roll in the mix');
    assert.ok(rmsBetween(soloWav, 0, 0.04) < 0.002, 'no background in a voice exported on its own');
    assert.ok(rmsBetween(soloWav, 0.3, 2.3) > 0.01, 'the voice itself is there');
    const soloExpected = voiceExports.v1.blockEnd - voiceExports.v1.startStingerOffset + voiceExports.v1.tail;
    assert.ok(Math.abs(voiceExports.solo.duration - soloExpected) < 1e-6, `voice file is just that voice: ${voiceExports.solo.duration} vs ${soloExpected}`);

    const zipEntries = readZip(Buffer.from(voiceExports.zip.b64, 'base64'));
    assert.equal(voiceExports.zip.fileName, 'voice-fx-mix.zip');
    assert.deepEqual(zipEntries.map(e => e.name), ['voice-fx-mix.wav', 'voice-fx-mix-voice-1.wav', 'voice-fx-mix-voice-2.wav']);
    assert.deepEqual(zipEntries.map(e => e.name), voiceExports.zip.files);
    for (const e of zipEntries) assert.equal(e.data.toString('ascii', 0, 4), 'RIFF', `${e.name} is a WAV`);
    if (FFPROBE) {
      const f = path.join(downloadDir, 'zip_voice_2.wav');
      fs.writeFileSync(f, zipEntries[2].data);
      const meta = JSON.parse(execFileSync(FFPROBE, ['-v', 'error', '-show_entries', 'stream=codec_name,channels:format=duration', '-of', 'json', f], { encoding: 'utf8' }));
      assert.equal(meta.streams[0].codec_name, 'pcm_s16le');
      assert.ok(Number(meta.format.duration) > 2.5);
    }

    // Back to one voice for the single-voice checks below
    const single = await page.eval(`(async () => {
      await window.VFX.app.removeVoice(1);
      await window.VFX.app.resetAll();
      return { count: window.VFX.app.engine.voiceCount(), lanes: document.querySelectorAll('.tl-lane').length, title: document.getElementById('source-title').textContent };
    })()`);
    assert.deepEqual(single, { count: 1, lanes: 1, title: 'Your voice' });

    // 5h. Voices + expression + new sounds: Man, Deep (a target pitch) + Yelling stack; switching the voice keeps
    //     the expression; the effort setting reads "Loud 95%"; hospital room + heart monitor + crowd play together
    const expr = await page.eval(`(async () => {
      const app = window.VFX.app;
      const p = () => app.engine.params;
      const tabValue = (t) => document.querySelector('.layer-tab[data-tab="' + t + '"] .tab-value').textContent;
      await app.resetAll();
      await app.setLayers({ character: 'voice-man-deep', expression: 'expr-yelling', background: ['scene-hospital-room', 'sound-heart-monitor', 'sound-crowd-chatter'] });
      const first = { targetPitch: p().targetPitch, exPitch: p().exPitch, effort: p().effort, intonation: p().intonation, scenes: [p().scene, p().scene2, p().scene3] };
      app.showTab('expression');
      const cards = document.querySelectorAll('.preset-card').length;
      const chips = Array.from(document.querySelectorAll('#preset-tabs .tab-btn')).map(b => b.dataset.category);
      const effortText = document.getElementById('val-effort').textContent.replace(/\\s+/g, ' ').trim();
      app.showTab('character');
      Array.from(document.querySelectorAll('.tab-btn')).find(b => b.dataset.category === 'All').click();
      document.querySelector('.preset-card[data-preset-id="voice-woman-bright"]').click();
      await new Promise(r => setTimeout(r, 400));
      const swapped = { character: app.getLayers().character, expression: app.getLayers().expression, targetPitch: p().targetPitch, exPitch: p().exPitch };
      const tabs = ['character', 'expression'].map(tabValue);
      const chain = Array.from(document.querySelectorAll('#chain-flow .chip')).map(c => c.textContent);
      const pickHasHospital = Array.from(document.getElementById('ctrl-scene4').options).some(o => o.value === 'hospital-hallway');
      document.getElementById('export-format').value = 'wav';
      document.getElementById('export-format').dispatchEvent(new Event('change'));
      const res = await app.exportNow();
      await app.resetAll();
      return { first, cards, chips, effortText, swapped, tabs, chain, pickHasHospital, duration: res.duration, bytes: res.bytes.byteLength };
    })()`);
    assert.deepEqual(expr.first, { targetPitch: 92, exPitch: 3.5, effort: 0.95, intonation: 1.35, scenes: ['hospital-room', 'heart-monitor', 'crowd-chatter'] });
    assert.ok(expr.cards >= 20, `expression cards: ${expr.cards}`);
    assert.deepEqual(expr.chips, ['All', 'Emotions', 'Pitch & Pace']);
    assert.equal(expr.effortText, 'Loud 95 %');
    assert.deepEqual(expr.swapped, { character: 'voice-woman-bright', expression: 'expr-yelling', targetPitch: 235, exPitch: 3.5 });
    assert.deepEqual(expr.tabs, ['Woman, Bright', 'Yelling']);
    assert.ok(expr.chain.includes('Yelling') && expr.chain.includes('Woman, Bright'), `chain: ${expr.chain}`);
    assert.equal(expr.pickHasHospital, true, 'new sounds are in the background picker');
    assert.ok(expr.duration > 4 && expr.bytes > 100000, `export ${expr.duration} s`);

    // 5i. Part-time layers: Yelling only from 1 s to 2 s of the sample voice, set through the When box. Before
    //     the range the export equals the plain voice sample for sample; inside it the voice yells.
    const part = await page.eval(`(async () => {
      const app = window.VFX.app;
      const eng = app.engine;
      const wait = (ms) => new Promise(r => setTimeout(r, ms));
      const b64 = (bytes) => btoa(Array.from(bytes, b => String.fromCharCode(b)).join(''));
      const set = (id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('change')); };
      await app.resetAll();
      set('export-format', 'wav');
      set('export-channels', 'stereo');
      const norm = document.getElementById('export-loudness');
      norm.value = 'off';
      norm.dispatchEvent(new Event('change'));
      const plain = await app.exportNow();
      await app.applyPresetById('expr-yelling');
      app.showTab('expression');
      const box = document.querySelector('#insp-expression .when');
      const visible = !box.hidden;
      box.querySelectorAll('.when-seg button')[1].click();
      await wait(400);
      const nums = box.querySelectorAll('.when-num');
      nums[0].value = '1';
      nums[0].dispatchEvent(new Event('change'));
      await wait(300);
      nums[1].value = '2';
      nums[1].dispatchEvent(new Event('change'));
      await wait(600);
      const info = {
        ranges: app.getVoices()[0].ranges,
        segments: eng.getVoice(0).segments,
        tab: document.querySelector('.layer-tab[data-tab="expression"] .tab-value').textContent,
        rangeShown: !box.querySelector('.when-range').hidden,
      };
      const ranged = await app.exportNow();
      await eng.seek(eng.voiceToTimeline(0, 1.5));
      box.querySelectorAll('.when-btns button')[0].click();
      await wait(500);
      info.afterStart = app.getVoices()[0].ranges.expression;
      box.querySelectorAll('.when-seg button')[0].click();
      await wait(400);
      info.whole = { ranges: app.getVoices()[0].ranges, segments: eng.getVoice(0).segments };
      norm.checked = true;
      norm.dispatchEvent(new Event('change'));
      await app.resetAll();
      return { visible, info, plain: b64(plain.bytes), ranged: b64(ranged.bytes) };
    })()`);
    assert.equal(part.visible, true, 'the When box shows once the layer has a preset');
    assert.deepEqual(part.info.ranges, { expression: { from: 1, to: 2 } });
    assert.deepEqual(part.info.segments.map((s) => [s.from, s.to]), [[0, 1], [1, 2], [2, 2.8]]);
    assert.equal(part.info.tab, 'Yelling · 1–2 s');
    assert.equal(part.info.rangeShown, true);
    assert.deepEqual(part.info.afterStart, { from: 1.5, to: 2 }, 'Start at playhead');
    assert.deepEqual(part.info.whole, { ranges: {}, segments: null }, 'Whole voice again');
    const plainWav = readWav(Buffer.from(part.plain, 'base64'));
    const rangedWav = readWav(Buffer.from(part.ranged, 'base64'));
    const rmsDiff = (t0, t1) => {
      let s = 0;
      const a = Math.floor(t0 * 44100);
      const b = Math.floor(t1 * 44100);
      for (let i = a; i < b; i++) s += (plainWav.data[0][i] - rangedWav.data[0][i]) ** 2;
      return Math.sqrt(s / (b - a));
    };
    assert.ok(rmsDiff(0, 0.95) < 1e-4, `untouched before the range (${rmsDiff(0, 0.95)})`);
    assert.ok(rmsDiff(1.1, 1.8) > 0.01, `yelling inside the range (${rmsDiff(1.1, 1.8)})`);

    // 5j. Effect bars under the clip, a voice in a place of its own, reorder by grip, sessions (in the browser and
    //     as a file) and a whole-combo preset
    const ws = await page.eval(`(async () => {
      const app = window.VFX.app;
      const eng = app.engine;
      const wait = (ms) => new Promise(r => setTimeout(r, ms));
      const pe = (el, type, x, y) => el.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerId: 11, button: 0, bubbles: true }));
      const snap = () => JSON.stringify(app.getVoices().map(v => [v.name, v.layers, v.ranges, v.ownPlace, v.place, v.at]));
      await app.resetAll();

      // Drag the right end of the Yelling bar (under the clip) to 1.5 s
      await app.applyPresetById('expr-yelling');
      await wait(300);
      const lane0 = document.querySelectorAll('.tl-lane')[0];
      const canvas = lane0.querySelector('canvas');
      const rect = canvas.getBoundingClientRect();
      const tl = eng.getTimeline();
      const vt = tl.voices[0];
      const barY = rect.top + 48 + 8;
      const xEnd = rect.left + (vt.voiceEnd / tl.total) * rect.width;
      const xTo = rect.left + (eng.voiceToTimeline(0, 1.5) / tl.total) * rect.width;
      const laneH = lane0.getBoundingClientRect().height;
      pe(canvas, 'pointerdown', xEnd - 2, barY);
      pe(canvas, 'pointermove', xEnd - 25, barY);
      pe(canvas, 'pointermove', xTo, barY);
      pe(canvas, 'pointerup', xTo, barY);
      await wait(700);
      const bar = { laneH, range: app.getVoices()[0].ranges.expression, segments: eng.getVoice(0).segments.length };

      // Voice 2 on the phone from an airport (a place of its own); Voice 1 in the shared living room
      await app.addVoice();
      document.getElementById('btn-demo-voice').click();
      await wait(600);
      await app.applyPresetById('scene-living-room');
      await app.setVoicePlace(true);
      await app.applyPresetById('scene-airport-taxiway');
      await app.applyPresetById('telephone');
      await wait(300);
      app.showTab('background');
      const places = {
        scenes: [eng.voiceParams(0).scene, eng.voiceParams(1).scene],
        own: app.getVoices().map(v => v.ownPlace),
        meta: document.querySelector('.layer-tab[data-tab="background"] .tab-meta').textContent,
        whereShown: !document.querySelector('#insp-background .when').hidden,
        ownPostRoll: eng.getTimeline().voices[1].ownPostRoll > 0,
      };

      // Drag Voice 2's grip above Voice 1
      const lanes = document.querySelectorAll('.tl-lane');
      const grip = lanes[1].querySelector('.tl-grip');
      const top = lanes[0].getBoundingClientRect().top;
      const g = grip.getBoundingClientRect();
      pe(grip, 'pointerdown', g.left + 5, g.top + 5);
      pe(grip, 'pointermove', g.left + 5, top + 4);
      pe(grip, 'pointerup', g.left + 5, top + 4);
      await wait(700);
      const order = { names: app.getVoices().map(v => v.name), active: app.getActiveVoice(), sharedScene: eng.voiceParams(1).scene };

      // Session in the browser: save, wipe, open
      const before = snap();
      const lens = [eng.getVoice(0).raw.length, eng.getVoice(1).raw.length];
      await app.saveSession('E2E session');
      const listed = (await app.listSessions()).map(s => s.name);
      await app.removeVoice(1);
      await app.resetAll();
      const reopened = await app.openSession('E2E session');
      await wait(300);
      const session = { listed, reopened, same: snap() === before, lens: [eng.getVoice(0).raw.length, eng.getVoice(1).raw.length], title: document.getElementById('mix-title').textContent };
      session.lensSame = session.lens[0] === lens[0] && session.lens[1] === lens[1];

      // The same session as a file
      const text = await app.saveSessionFile().text();
      await app.resetAll();
      await app.removeVoice(1);
      session.fromFile = await app.openSessionText(text);
      session.sameFile = snap() === before;
      await app.deleteSession('E2E session');
      session.left = (await app.listSessions()).length;

      // A whole combo as a preset: both voices' effects and places come back after Reset all
      const comboKey = () => JSON.stringify(app.getVoices().map(v => [v.name, v.layers, v.ownPlace, v.place]));
      const comboBefore = comboKey();
      document.getElementById('custom-preset-name').value = 'E2E combo';
      document.getElementById('btn-save-preset').click();
      const saved = JSON.parse(localStorage.getItem('vfx_custom_presets_v1') || '[]').find(p => p.name === 'E2E combo');
      await app.resetAll();
      const cleared = comboKey() !== comboBefore;
      document.querySelector('.custom-preset-item[data-custom-name="E2E combo"] .custom-preset-item-name').click();
      await wait(600);
      const combo = { voices: saved && saved.voices ? saved.voices.length : 0, cleared, back: comboKey() === comboBefore };
      localStorage.removeItem('vfx_custom_presets_v1');
      app.renderCustomPresets();

      await app.removeVoice(1);
      await app.resetAll();
      return { bar, places, order, session, combo, count: eng.voiceCount() };
    })()`);
    assert.ok(ws.bar.laneH >= 68, `the lane grows to show the effect bar (${ws.bar.laneH} px)`);
    assert.deepEqual(ws.bar.range, { from: 0, to: 1.5 }, 'dragging the bar end sets the range');
    assert.equal(ws.bar.segments, 2);
    assert.deepEqual(ws.places.scenes, ['living-room-tv', 'airport-taxiway'], 'each voice hears its own place');
    assert.deepEqual(ws.places.own, [false, true]);
    assert.equal(ws.places.meta, 'Voice 2 only');
    assert.equal(ws.places.whereShown, true);
    assert.equal(ws.places.ownPostRoll, true, 'the own bed rings on after the voice');
    assert.deepEqual(ws.order, { names: ['Voice 2', 'Voice 1'], active: 0, sharedScene: 'living-room-tv' });
    assert.deepEqual(ws.session.listed, ['E2E session']);
    assert.equal(ws.session.reopened, true);
    assert.equal(ws.session.same, true, 'the session comes back exactly');
    assert.equal(ws.session.lensSame, true, 'with its recordings');
    assert.equal(ws.session.title, 'E2E session');
    assert.equal(ws.session.fromFile, true);
    assert.equal(ws.session.sameFile, true, 'the session file comes back exactly');
    assert.equal(ws.session.left, 0);
    assert.deepEqual(ws.combo, { voices: 2, cleared: true, back: true });
    assert.equal(ws.count, 1);

    // 5j1. A session keeps its presets as saved: a built-in preset retuned since (as a newer version of the app
    //      would) does not change how the session sounds; its card says so, and a click takes the current version
    const kept = await page.eval(`(async () => {
      const app = window.VFX.app;
      const eng = app.engine;
      const wait = (ms) => new Promise(r => setTimeout(r, ms));
      await app.resetAll();
      await app.applyPresetById('telephone');
      await wait(300);
      const savedCut = eng.voiceParams(0).highCut;
      await app.saveSession('E2E kept');
      const tel = window.VFX.findPreset('telephone');
      const orig = Object.assign({}, tel.params);
      tel.params.highCut = orig.highCut + 1000;
      try {
        await app.resetAll();
        await app.openSession('E2E kept');
        await wait(300);
        app.showTab('effect');
        const card = () => document.querySelector('.preset-card[data-preset-id="telephone"]');
        const out = {
          savedCut,
          reopenedCut: eng.voiceParams(0).highCut,
          marked: card().classList.contains('saved-version'),
          badge: (card().querySelector('.saved-badge') || {}).textContent || '',
          status: document.getElementById('status-text').textContent,
        };
        card().click();
        await wait(500);
        out.currentCut = eng.voiceParams(0).highCut;
        out.markedAfter = card().classList.contains('saved-version');
        out.activeAfter = card().classList.contains('active');
        return out;
      } finally {
        Object.keys(tel.params).forEach((k) => delete tel.params[k]);
        Object.assign(tel.params, orig);
        await app.deleteSession('E2E kept');
        await app.resetAll();
      }
    })()`);
    assert.equal(kept.reopenedCut, kept.savedCut, 'the reopened session keeps the preset as it was saved');
    assert.equal(kept.marked, true, 'its card is marked');
    assert.equal(kept.badge, 'Saved version');
    assert.ok(/Landline Telephone has changed since it was saved/.test(kept.status), kept.status);
    assert.equal(kept.currentCut, kept.savedCut + 1000, 'a click on the card takes the current version');
    assert.equal(kept.markedAfter, false);
    assert.equal(kept.activeAfter, true, 'and keeps it selected');

    // 5j1b. A combo preset (several voices) keeps its presets as saved too
    const keptCombo = await page.eval(`(async () => {
      const app = window.VFX.app;
      const eng = app.engine;
      const wait = (ms) => new Promise(r => setTimeout(r, ms));
      await app.resetAll();
      await app.applyPresetById('telephone');
      await app.addVoice();
      document.getElementById('btn-demo-voice').click();
      await wait(600);
      await app.applyPresetById('megaphone');
      await wait(300);
      const savedCut = eng.voiceParams(0).highCut;
      document.getElementById('custom-preset-name').value = 'E2E kept combo';
      document.getElementById('btn-save-preset').click();
      const tel = window.VFX.findPreset('telephone');
      const orig = Object.assign({}, tel.params);
      tel.params.highCut = orig.highCut + 1000;
      try {
        await app.resetAll();
        document.querySelector('.custom-preset-item[data-custom-name="E2E kept combo"] .custom-preset-item-name').click();
        await wait(700);
        return { savedCut, cut: eng.voiceParams(0).highCut, status: document.getElementById('status-text').textContent };
      } finally {
        Object.keys(tel.params).forEach((k) => delete tel.params[k]);
        Object.assign(tel.params, orig);
        localStorage.removeItem('vfx_custom_presets_v1');
        app.renderCustomPresets();
        await app.removeVoice(1);
        await app.resetAll();
      }
    })()`);
    assert.equal(keptCombo.cut, keptCombo.savedCut, 'a combo preset keeps its presets as saved');
    assert.ok(/changed since this preset was saved/.test(keptCombo.status), keptCombo.status);

    // 5j2. Licences: the LGPL-3.0 and GPL-3.0 texts and the third-party notices ship inside the file
    const lic = await page.eval(`(async () => {
      document.getElementById('btn-about').click();
      const show = (id) => { document.querySelector('[data-license="' + id + '"]').click(); return document.getElementById('license-text').textContent; };
      const lgpl = show('license-lgpl');
      const gpl = show('license-gpl');
      const notices = show('license-notices');
      show('license-notices');
      const hiddenAgain = document.getElementById('license-text').hidden;
      document.getElementById('btn-close-about').click();
      return { lgpl: /GNU LESSER GENERAL PUBLIC LICENSE\\s+Version 3/.test(lgpl), gpl: /GNU GENERAL PUBLIC LICENSE\\s+Version 3/.test(gpl) && gpl.length > 30000, notices: /lamejs/.test(notices), hiddenAgain };
    })()`);
    assert.deepEqual(lic, { lgpl: true, gpl: true, notices: true, hiddenAgain: true });

    // 5k. Undo / redo: a preset, a slider drag (one step), a removed voice with its recording, Reset all from its
    //     toast, a replaced recording. A presets file with broken voices is refused without breaking the page.
    const hist = await page.eval(`(async () => {
      const app = window.VFX.app;
      const eng = app.engine;
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      await app.resetAll();
      await app.settle();
      const r = {};
      await app.applyPresetById('robot');
      await app.settle();
      await app.undo();
      r.undone = app.getLayers().character;
      await app.redo();
      r.redone = app.getLayers().character;
      const before = app.historySize().undo;
      for (let i = 1; i <= 8; i++) app.setParam('pitch', -i);
      await wait(600);
      await app.settle();
      r.dragSteps = app.historySize().undo - before;
      await app.undo();
      r.pitchBack = eng.params.pitch !== -8;
      await app.addVoice();
      document.getElementById('btn-demo-voice').click();
      await wait(700);
      const len = eng.getVoice(1).raw.length;
      await app.settle();
      await app.removeVoice(1);
      await app.settle();
      await app.undo();
      r.voiceBack = eng.voiceCount() === 2 && eng.getVoice(1).raw.length === len;
      document.getElementById('btn-reset').click();
      await wait(400);
      r.resetToast = document.getElementById('toast-text').textContent;
      document.getElementById('toast-action').click();
      await wait(900);
      r.afterToastUndo = app.getVoices()[0].layers.character;
      app.selectVoice(0);
      const a = new Float32Array(44100).map((_, i) => 0.2 * Math.sin(i / 17));
      await app.loadAudioSamples(a, 'Mic recording');
      await app.settle();
      await app.loadAudioSamples(new Float32Array(22050).fill(0.1), 'Mic recording');
      r.replaceToast = document.getElementById('toast-text').textContent;
      await app.undo();
      r.recordingBack = eng.getVoice(0).raw.length === a.length;
      // The presets file that used to break the app on every launch
      localStorage.setItem('vfx_custom_presets_v1', JSON.stringify([{ name: 'x', params: {}, voices: [null, null] }]));
      app.renderCustomPresets();
      r.brokenListed = document.querySelectorAll('.custom-preset-item').length;
      localStorage.removeItem('vfx_custom_presets_v1');
      app.renderCustomPresets();
      await app.removeVoice(1);
      await app.resetAll();
      await app.settle();
      return r;
    })()`);
    assert.equal(hist.undone, null, 'undo takes the preset out');
    assert.equal(hist.redone, 'robot', 'redo puts it back');
    assert.equal(hist.dragSteps, 1, 'a slider drag is one undo step');
    assert.equal(hist.pitchBack, true);
    assert.equal(hist.voiceBack, true, 'a removed voice comes back with its recording');
    assert.match(hist.resetToast, /dry recording/);
    assert.equal(hist.afterToastUndo, 'robot', 'Undo in the Reset all toast');
    assert.match(hist.replaceToast, /Replaced/);
    assert.equal(hist.recordingBack, true, 'a replaced recording comes back');
    assert.equal(hist.brokenListed, 1, 'the broken preset is listed (as a plain preset), the page keeps working');

    // 5l. Keyboard and editing: a value typed into a setting, Cancel during an export, Home / End on the layer tabs,
    //     the ruler as a playhead slider, a clip moved with the arrow keys, focus kept when lanes are rebuilt
    const ux = await page.eval(`(async () => {
      const app = window.VFX.app;
      const eng = app.engine;
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const r = {};
      app.showTab('character');
      await wait(150);
      document.getElementById('val-pitch').click();
      const box = document.querySelector('.param-edit');
      box.value = '-5';
      box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await wait(250);
      r.typed = eng.params.pitch;
      const p = app.exportNow().then(() => 'done', (e) => e.name);
      document.querySelector('#export-inline .export-cancel').click();
      r.cancel = await p;
      r.buttonsBack = !document.getElementById('btn-export').disabled;
      const tab = document.getElementById('tab-character');
      tab.focus();
      tab.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
      await wait(100);
      r.homeTab = app.getActiveTab();
      const ruler = document.getElementById('tl-ruler');
      ruler.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      await wait(100);
      r.seek = Math.round(eng.getCurrentTime() * 10) / 10;
      eng.stop();
      await app.addVoice();
      document.getElementById('btn-demo-voice').click();
      await wait(700);
      document.querySelectorAll('.tl-canvas')[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true }));
      await wait(300);
      r.clipAt = eng.getVoice(1).at;
      const grip = document.querySelectorAll('.tl-grip')[1];
      grip.focus();
      grip.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
      await wait(500);
      r.focusKept = document.activeElement === document.querySelectorAll('.tl-grip')[0];
      await app.removeVoice(0);
      await app.resetAll();
      return r;
    })()`);
    assert.deepEqual(ux, { typed: -5, cancel: 'AbortError', buttonsBack: true, homeTab: 'source', seek: 1, clipAt: 1, focusKept: true });

    // 5m. The trim handles on the Source waveform drag: the start handle to a quarter of the recording, then a
    //     click near the end moves the end handle there
    const trimDrag = await page.eval(`(async () => {
      const app = window.VFX.app;
      const eng = app.engine;
      await app.resetAll();
      app.showTab('source');
      await new Promise((r) => setTimeout(r, 200));
      const c = document.getElementById('source-wave');
      const r = c.getBoundingClientRect();
      const dur = eng.getRawAudio().length / eng.SR;
      const pe = (type, x) => c.dispatchEvent(new PointerEvent(type, { clientX: r.left + x, clientY: r.top + r.height / 2, pointerId: 7, button: 0, bubbles: true }));
      pe('pointerdown', 2);
      pe('pointermove', r.width * 0.5);
      pe('pointermove', r.width * 0.25);
      pe('pointerup', r.width * 0.25);
      const start = eng.getTrim().start;
      pe('pointerdown', r.width * 0.8);
      pe('pointerup', r.width * 0.8);
      const end = eng.getTrim().end;
      const s = document.getElementById('trim-start');
      const e = document.getElementById('trim-end');
      s.value = '0';
      e.value = e.max;
      s.dispatchEvent(new Event('input'));
      await new Promise((res) => setTimeout(res, 300));
      return { dur, start, end, back: eng.getTrim().start };
    })()`);
    assert.ok(Math.abs(trimDrag.start - trimDrag.dur * 0.25) < 0.05, `start handle dragged to ${trimDrag.start} of ${trimDrag.dur} s`);
    assert.ok(Math.abs(trimDrag.end - trimDrag.dur * 0.8) < 0.05, `end handle moved to ${trimDrag.end} of ${trimDrag.dur} s`);
    assert.equal(trimDrag.back, 0);

    // 5n. A voice cut into pieces by a part-time layer takes effect and room settings (its pieces kept the values
    //     of their first render: Low cut, Drive, a Space preset or Reverb mix changed nothing there)
    const seg = await page.eval(`(async () => {
      const app = window.VFX.app;
      const eng = app.engine;
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('change')); };
      const typeInto = (id, v) => { const el = document.getElementById('ctrl-' + id); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
      const before = { format: document.getElementById('export-format').value, channels: document.getElementById('export-channels').value, loudness: document.getElementById('export-loudness').value };
      set('export-format', 'wav');
      set('export-channels', 'mono');
      set('export-loudness', 'off');
      const render = async () => {
        await wait(700);
        const res = await app.exportNow();
        const ab = res.bytes.buffer.slice(res.bytes.byteOffset, res.bytes.byteOffset + res.bytes.byteLength);
        return (await new OfflineAudioContext(1, 1, 44100).decodeAudioData(ab)).getChannelData(0);
      };
      const diffDb = (a, b) => {
        let d = 0, e = 0;
        for (let i = 0; i < Math.min(a.length, b.length); i++) { d += (a[i] - b[i]) ** 2; e += a[i] * a[i]; }
        return 10 * Math.log10(d / e + 1e-30);
      };
      try {
        await app.resetAll();
        await app.applyPresetById('expr-yelling');
        await app.setLayerRange('expression', 1, 2);
        const dry = await render();
        await app.applyPresetById('cathedral');
        const room = await render();
        typeInto('lowCut', 900);
        const cut = await render();
        return { segs: (eng.getVoice(0).segments || []).length, roomLonger: room.length > dry.length, cutDb: diffDb(room, cut) };
      } finally {
        set('export-format', before.format);
        set('export-channels', before.channels);
        set('export-loudness', before.loudness);
        await app.resetAll();
      }
    })()`);
    assert.ok(seg.segs >= 2, `the part-time layer cuts the voice into pieces (${seg.segs})`);
    assert.equal(seg.roomLonger, true, 'a Space preset reaches the voice (its reverb tail lengthens the mix)');
    assert.ok(seg.cutDb > -40, `Low cut changes the voice (${seg.cutDb.toFixed(1)} dB difference)`);

    // 6. Apply 'mission-control' preset (voice + quindar stingers + command-center scene) and export MP3
    const mp3Export = await page.eval(`(async () => {
      await window.VFX.app.resetAll();
      await window.VFX.app.applyPresetById('mission-control');
      document.getElementById('export-format').value = 'mp3';
      document.getElementById('export-format').dispatchEvent(new Event('change'));
      document.getElementById('export-bitrate').value = '192';
      document.getElementById('export-bitrate').dispatchEvent(new Event('change'));
      document.getElementById('export-channels').value = 'stereo';
      document.getElementById('export-channels').dispatchEvent(new Event('change'));
      const res = await window.VFX.app.exportNow();
      return {
        format: res.format,
        duration: res.duration,
        channels: res.channels,
        byteLength: res.bytes.byteLength,
        b64: btoa( Array.from(res.bytes, b => String.fromCharCode(b)).join('') ),
      };
    })()`);

    assert.equal(mp3Export.format, 'mp3');
    assert.equal(mp3Export.channels, 2);
    assert.ok(mp3Export.duration > 4.0, `Expected mission-control mix duration > 4s, got ${mp3Export.duration}`);
    assert.ok(mp3Export.byteLength > 50000);

    // 7. Export WAV (mono) of a layered mix: Monster voice + Cheap USB Mic + living room with TV + dog + fan
    const wavExport = await page.eval(`(async () => {
      await window.VFX.app.resetAll();
      await window.VFX.app.setLayers({ character: 'monster', effect: 'cheap-mic', background: ['scene-living-room', 'sound-dog', 'sound-fan'] });
      const p = window.VFX.app.engine.params;
      const mix = {
        pitch: p.pitch, ringMix: p.ringMix, lowCut: p.lowCut, hiss: p.hiss, bgTone: p.bgTone, reverbType: p.reverbType,
        sounds: [p.scene, p.scene2, p.scene3, p.scene4],
        mixerRows: document.querySelectorAll('#sound-mixer .sound-row.playing').length,
      };
      // Empty Space slot must say the monster's cave reverb comes from the Character layer
      mix.spaceSlot = document.querySelector('.layer-tab[data-tab="space"] .tab-value').textContent;
      // ...and the reverb setting in the Space tab names where its value comes from
      mix.reverbFrom = document.querySelector('.param-row[data-param="reverbType"] .param-from').textContent;
      document.getElementById('export-format').value = 'wav';
      document.getElementById('export-format').dispatchEvent(new Event('change'));
      document.getElementById('export-channels').value = 'mono';
      document.getElementById('export-channels').dispatchEvent(new Event('change'));
      const res = await window.VFX.app.exportNow();
      return {
        mix,
        format: res.format,
        duration: res.duration,
        channels: res.channels,
        byteLength: res.bytes.byteLength,
        b64: btoa( Array.from(res.bytes, b => String.fromCharCode(b)).join('') ),
      };
    })()`);

    assert.deepEqual(wavExport.mix, {
      pitch: -12, ringMix: 0.35, lowCut: 160, hiss: 0.12, bgTone: 1, reverbType: 'cave',
      sounds: ['living-room-tv', 'dog-barking', 'fan', 'none'], mixerRows: 3, spaceSlot: 'From Cave Monster', reverbFrom: 'from Cave Monster',
    });
    assert.ok(wavExport.duration > 4.5, `Expected layered mix with background pre/post-roll > 4.5s, got ${wavExport.duration}`);
    assert.equal(wavExport.format, 'wav');
    assert.equal(wavExport.channels, 1);
    assert.ok(wavExport.byteLength > 100000);

    // Validate exported MP3 and WAV with ffprobe
    if (FFPROBE) {
      const mp3File = path.join(downloadDir, 'verified_mission_control.mp3');
      const wavFile = path.join(downloadDir, 'verified_layered.wav');
      fs.writeFileSync(mp3File, Buffer.from(mp3Export.b64, 'base64'));
      fs.writeFileSync(wavFile, Buffer.from(wavExport.b64, 'base64'));

      const mp3Meta = JSON.parse(execFileSync(FFPROBE, [
        '-v', 'error', '-show_entries', 'stream=codec_name,sample_rate,channels,bit_rate:format=duration', '-of', 'json', mp3File,
      ], { encoding: 'utf8' }));
      assert.equal(mp3Meta.streams[0].codec_name, 'mp3');
      assert.equal(Number(mp3Meta.streams[0].sample_rate), 44100);
      assert.equal(mp3Meta.streams[0].channels, 2);
      assert.ok(Number(mp3Meta.format.duration) > 4.0);

      const wavMeta = JSON.parse(execFileSync(FFPROBE, [
        '-v', 'error', '-show_entries', 'stream=codec_name,sample_rate,channels:format=duration', '-of', 'json', wavFile,
      ], { encoding: 'utf8' }));
      assert.equal(wavMeta.streams[0].codec_name, 'pcm_s16le');
      assert.equal(Number(wavMeta.streams[0].sample_rate), 44100);
      assert.equal(wavMeta.streams[0].channels, 1);
      assert.ok(Number(wavMeta.format.duration) > 4.5);

      // 7b. The same mix at 48 kHz (video) in 24-bit, stereo: the right format, the same length
      const hd = await page.eval(`(async () => {
        const set = (id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('change')); };
        set('export-channels', 'stereo');
        set('export-rate', '48000');
        set('export-bits', '24');
        const res = await window.VFX.app.exportNow();
        set('export-rate', '44100');
        set('export-bits', '16');
        let bin = '';
        for (let i = 0; i < res.bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, res.bytes.subarray(i, i + 0x8000));
        return { b64: btoa(bin), duration: res.duration, rate: res.sampleRate, peak: res.loudness ? res.loudness.truePeakDb : null };
      })()`);
      const hdFile = path.join(downloadDir, 'verified_48k_24bit.wav');
      fs.writeFileSync(hdFile, Buffer.from(hd.b64, 'base64'));
      const hdMeta = JSON.parse(execFileSync(FFPROBE, [
        '-v', 'error', '-show_entries', 'stream=codec_name,sample_rate,channels,bits_per_sample:format=duration', '-of', 'json', hdFile,
      ], { encoding: 'utf8' }));
      assert.equal(hdMeta.streams[0].codec_name, 'pcm_s24le');
      assert.equal(Number(hdMeta.streams[0].sample_rate), 48000);
      assert.equal(hdMeta.streams[0].channels, 2);
      assert.ok(Math.abs(Number(hdMeta.format.duration) - wavExport.duration) < 0.05, `48 kHz export lasts ${hdMeta.format.duration} s, 44.1 kHz ${wavExport.duration} s`);
      assert.equal(hd.rate, 48000);
      assert.ok(hd.peak <= -0.95, 'the limiter holds at 48 kHz too: ' + hd.peak);

      // 7c. The MP3 of a mix decodes to exactly the mix's length (its Info frame gives the encoder delay and the
      //     padding; without it the browser decoded 1,105 samples late and up to two frames longer)
      const gapless = await page.eval(`(async () => {
        const set = (id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('change')); };
        const before = document.getElementById('export-format').value;
        set('export-format', 'mp3');
        const res = await window.VFX.app.exportNow();
        set('export-format', before);
        const ab = res.bytes.buffer.slice(res.bytes.byteOffset, res.bytes.byteOffset + res.bytes.byteLength);
        const buf = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(ab);
        return { decoded: buf.length, expected: Math.ceil(res.duration * 44100) };
      })()`);
      assert.ok(Math.abs(gapless.decoded - gapless.expected) <= 1, `the MP3 decodes to ${gapless.decoded} samples, the mix has ${gapless.expected}`);
    }

    // 7d. The industrial plant's five layers stack as Extra Sounds (one per sound slot) and export from the browser's
    //     worker: they play on their own in the post-roll, and the mix does not clip. Each sound shows only its own
    //     settings under its level, and a new value (busier clanks, no alarm, faster breathing) reaches the export.
    const plant = await page.eval(`(async () => {
      const app = window.VFX.app;
      const set = (id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('change')); };
      await app.resetAll();
      await app.setLayers({ background: ['sound-hvac-roar', 'sound-pump-drone', 'sound-fan-hum', 'sound-process', 'sound-respirator'] });
      app.showTab('background');
      const shown = [0, 1, 2, 3, 4].map((k) => Array.from(document.querySelectorAll('#sound-mixer .sound-row[data-slot="' + k + '"] .sound-ctl'))
        .filter((r) => !r.hidden).map((r) => r.dataset.param));
      set('ctrl-bgBusy4', '30');
      set('ctrl-bgAlarm4', '0');
      set('ctrl-bgBreath5', '20');
      const p = app.engine.params;
      const settings = { busy: p.bgBusy4, alarm: p.bgAlarm4, breath: p.bgBreath5,
        shownAs: ['val-bgBusy4', 'val-bgAlarm4', 'val-bgBreath5'].map((id) => document.getElementById(id).textContent) };
      const sounds = [p.scene, p.scene2, p.scene3, p.scene4, p.scene5];
      set('export-format', 'wav');
      set('export-channels', 'stereo');
      const res = await app.exportNow();
      let bin = '';
      for (let i = 0; i < res.bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, res.bytes.subarray(i, i + 0x8000));
      return { sounds, shown, settings, postRoll: p.postRoll, fadeOut: p.fadeOut, duration: res.duration, b64: btoa(bin) };
    })()`);
    assert.deepEqual(plant.sounds, ['hvac-roar', 'pump-drone', 'fan-hum', 'process-sounds', 'respirator']);
    assert.deepEqual(plant.shown, [[], [], [], ['bgBusy4', 'bgAlarm4'], ['bgBreath5']], 'each sound shows only its own settings');
    assert.deepEqual(plant.settings, { busy: 30, alarm: 0, breath: 20, shownAs: ['30/min', 'Off', '20/min'] });
    const plantWav = readWav(Buffer.from(plant.b64, 'base64'));
    const bedsOnly = rmsBetween(plantWav, plant.duration - plant.postRoll + 0.1, plant.duration - plant.fadeOut);
    assert.ok(bedsOnly > 0.003, `the plant sounds play in the post-roll (RMS ${bedsOnly.toFixed(4)})`);
    let plantPeak = 0;
    for (const ch of plantWav.data) for (let i = 0; i < ch.length; i++) plantPeak = Math.max(plantPeak, Math.abs(ch[i]));
    assert.ok(plantPeak < 0.99, `no clipping (${plantPeak.toFixed(3)})`);

    // 7e. Save to: Chrome and Edge offer the folder picker on a file:// page; a picked folder gets the export (a
    //     stand-in folder here: a headless browser cannot show the picker), and "Use downloads" goes back
    const saveTo = await page.eval(`(async () => {
      const app = window.VFX.app;
      const real = { secure: window.isSecureContext, picker: typeof window.showDirectoryPicker };
      app.showTab('output');
      const pick = document.getElementById('export-folder-pick');
      const nameEl = document.getElementById('export-folder-name');
      const resetEl = document.getElementById('export-folder-reset');
      const before = { pick: !pick.hidden, name: nameEl.textContent, reset: !resetEl.hidden };
      const files = [];
      window.showDirectoryPicker = async () => ({
        kind: 'directory',
        name: 'E2E exports',
        queryPermission: async () => 'granted',
        requestPermission: async () => 'granted',
        getFileHandle: async (name) => ({
          createWritable: async () => {
            const parts = [];
            return {
              write: async (b) => { parts.push(b); },
              abort: async () => {},
              close: async () => { files.push({ name, size: (await new Blob(parts).arrayBuffer()).byteLength }); },
            };
          },
        }),
      });
      pick.click();
      await new Promise((r) => setTimeout(r, 300));
      const chosen = { name: nameEl.textContent, reset: !resetEl.hidden, pick: pick.textContent, app: app.saveFolderName() };
      const res = await app.exportNow();
      resetEl.click();
      const after = { name: nameEl.textContent, reset: !resetEl.hidden, app: app.saveFolderName() };
      return { real, before, chosen, savedIn: res.savedIn, fileName: res.fileName, bytes: res.bytes.byteLength, files, after,
        status: document.getElementById('export-inline-text').textContent };
    })()`);
    assert.deepEqual(saveTo.real, { secure: true, picker: 'function' }, `${browserName} offers the folder picker on file://`);
    assert.deepEqual(saveTo.before, { pick: true, name: "Your browser's download folder", reset: false });
    assert.deepEqual(saveTo.chosen, { name: 'E2E exports', reset: true, pick: 'Change…', app: 'E2E exports' });
    assert.equal(saveTo.savedIn, 'E2E exports');
    assert.deepEqual(saveTo.files, [{ name: saveTo.fileName, size: saveTo.bytes }], 'the export went into the folder, whole');
    assert.match(saveTo.status, /^Saved .+ in "E2E exports"/);
    assert.deepEqual(saveTo.after, { name: "Your browser's download folder", reset: false, app: null });

    // 7f. A stereo export's measurement serves a mono preview too: after it, Channels -> Mono plays at the level a
    //     fresh measurement gives (the export left the mono peak at 0 dB: "loudest peak" previewed at -1 dB)
    const monoAfter = await page.eval(`(async () => {
      const app = window.VFX.app;
      const eng = app.engine;
      const set = (id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('change')); };
      set('export-loudness', 'peak');
      set('export-channels', 'stereo');
      await app.exportNow();
      set('export-channels', 'mono');
      const fromExport = 20 * Math.log10(eng.getPreviewLevel());
      await eng.measureLoudness();
      const measured = 20 * Math.log10(eng.getPreviewLevel());
      set('export-channels', 'stereo');
      set('export-loudness', '-16');
      return { fromExport, measured };
    })()`);
    assert.ok(Math.abs(monoAfter.fromExport - monoAfter.measured) < 0.1, `mono preview after a stereo export: ${monoAfter.fromExport.toFixed(2)} dB, measured ${monoAfter.measured.toFixed(2)} dB`);

    // 7g. Clips on the timeline: a split exports as before; the second part moved 1.5 s later leaves silence and plays
    //     there; copy / paste, delete and undo; dragging a clip's end trims it; a session keeps the clips
    const clipRun = await page.eval(`(async () => {
      const app = window.VFX.app;
      const eng = app.engine;
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('change')); };
      const b64 = (res) => { let bin = ''; for (let i = 0; i < res.bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, res.bytes.subarray(i, i + 0x8000)); return btoa(bin); };
      await app.resetAll();
      set('export-format', 'wav');
      set('export-channels', 'mono');
      set('export-loudness', 'off');
      const plain = await app.exportNow();
      const vt0 = eng.getTimeline().voices[0];
      const cut = vt0.voiceStart + vt0.voiceDur / 2;
      eng.seek(cut);
      const splitOk = await app.splitAtPlayhead();
      const afterSplit = { clips: app.getClips(0).length, note: !document.getElementById('clips-note').hidden, selected: app.getSelectedClip(),
        tools: ['btn-clip-split', 'btn-clip-copy', 'btn-clip-paste', 'btn-clip-delete'].map((id) => document.getElementById(id).disabled) };
      const split = await app.exportNow();
      const list = app.getClips(0);
      await app.moveClip(0, 1, list[1].at + 1.5);
      const moved = await app.exportNow();
      // Copy the first part, paste it 1 s after the voice ends, delete it, undo the delete
      app.selectClip(0, 0);
      app.copyClip();
      eng.seek(eng.getTimeline().voices[0].voiceEnd + 1);
      await app.pasteClip();
      const pasted = { clips: app.getClips(0).length, selected: app.getSelectedClip() };
      await app.deleteClip();
      const deleted = app.getClips(0).length;
      await app.undo();
      await wait(300);
      const undone = app.getClips(0).length;
      // Drag the first clip's end 30 px to the left: it ends earlier
      const lane = document.querySelectorAll('.tl-lane canvas')[0];
      const r = lane.getBoundingClientRect();
      const tl = eng.getTimeline();
      const c0 = eng.getVoice(0).clips[0];
      const xEnd = r.left + ((tl.voices[0].voiceStart + c0.rel + c0.oB - c0.oA) / tl.total) * r.width;
      const pe = (type, x) => lane.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: r.top + 20, pointerId: 13, button: 0, bubbles: true }));
      const to0 = app.getClips(0)[0].to;
      pe('pointerdown', xEnd - 1);
      pe('pointermove', xEnd - 12);
      pe('pointermove', xEnd - 30);
      pe('pointerup', xEnd - 30);
      await wait(400);
      const trimmed = { before: to0, after: app.getClips(0)[0].to, expected: to0 - (29 / r.width) * tl.total };
      // A session keeps them; Back to one clip
      const keep = JSON.stringify(app.getClips(0));
      await app.saveSession('E2E clips');
      await app.resetClips();
      const reset = app.getClips(0).length;
      await app.openSession('E2E clips');
      await wait(300);
      const reopened = JSON.stringify(app.getClips(0)) === keep;
      await app.deleteSession('E2E clips');
      await app.resetClips();
      set('export-loudness', '-16');
      set('export-channels', 'stereo');
      return { splitOk, afterSplit, cut, pasted, deleted, undone, trimmed, reset, reopened,
        plain: b64(plain), split: b64(split), moved: b64(moved), plainDur: plain.duration, movedDur: moved.duration, half: vt0.voiceDur / 2 };
    })()`);
    assert.equal(clipRun.splitOk, true);
    assert.deepEqual(clipRun.afterSplit, { clips: 2, note: true, selected: { voice: 0, k: 1 }, tools: [false, false, true, false] }, 'split: two clips, the second selected, the Source tab says so');
    {
      const wPlain = readWav(Buffer.from(clipRun.plain, 'base64')).data[0];
      const wSplit = readWav(Buffer.from(clipRun.split, 'base64')).data[0];
      const wMoved = readWav(Buffer.from(clipRun.moved, 'base64')).data[0];
      const srE = 44100;
      let diff = 0;
      let energy = 0;
      for (let i = 0; i < Math.min(wPlain.length, wSplit.length); i++) {
        diff += (wPlain[i] - wSplit[i]) ** 2;
        energy += wPlain[i] ** 2;
      }
      assert.equal(wSplit.length, wPlain.length, 'a split keeps the length');
      assert.ok(10 * Math.log10(diff / energy) < -60, `a split sounds as before: difference ${(10 * Math.log10(diff / energy)).toFixed(1)} dB`);
      assert.ok(Math.abs(clipRun.movedDur - clipRun.plainDur - 1.5) < 0.02, `moved 1.5 s later: ${clipRun.plainDur} -> ${clipRun.movedDur} s`);
      // In the gap: silence; after it: the second half, as it was, 1.5 s later
      const gap = (() => { let e = 0; const a = Math.round((clipRun.cut + 0.2) * srE); const b = Math.round((clipRun.cut + 1.3) * srE); for (let i = a; i < b; i++) e += wMoved[i] ** 2; return Math.sqrt(e / (b - a)); })();
      assert.ok(gap < 1e-3, `silence where the second half was: RMS ${gap.toExponential(2)}`);
      let xy = 0;
      let xx = 0;
      let yy = 0;
      for (let i = Math.round((clipRun.cut + 0.1) * srE); i < Math.round((clipRun.cut + clipRun.half - 0.1) * srE); i++) {
        const p = wPlain[i];
        const m = wMoved[i + Math.round(1.5 * srE)];
        xy += p * m;
        xx += p * p;
        yy += m * m;
      }
      assert.ok(xy / Math.sqrt(xx * yy) > 0.99, `the moved half plays 1.5 s later, unchanged (correlation ${(xy / Math.sqrt(xx * yy)).toFixed(4)})`);
    }
    assert.deepEqual(clipRun.pasted, { clips: 3, selected: { voice: 0, k: 2 } }, 'pasted after the end, selected');
    assert.equal(clipRun.deleted, 2);
    assert.equal(clipRun.undone, 3, 'undo brings the deleted clip back');
    assert.ok(clipRun.trimmed.after < clipRun.trimmed.before - 0.05 && Math.abs(clipRun.trimmed.after - clipRun.trimmed.expected) < 0.05, `dragging the end trims: ${JSON.stringify(clipRun.trimmed)}`);
    assert.equal(clipRun.reset, 1, 'Back to one clip');
    assert.equal(clipRun.reopened, true, 'a session keeps the clips');

    // Save screenshot in demo/ for visual verification
    const demoDir = path.join(__dirname, '..', 'demo');
    fs.mkdirSync(demoDir, { recursive: true });
    await page.screenshot(path.join(demoDir, `ui_${browserName}.png`));

    const finalErrors = page.logs.filter((l) => l.type === 'exception' || l.type === 'error');
    assert.equal(finalErrors.length, 0, `Unexpected errors at end of ${browserName} run: ${JSON.stringify(finalErrors)}`);

    // 8. Autosave: unsaved work survives a reload and is offered back (recordings included)
    const saved = await page.eval(`(async () => {
      const app = window.VFX.app;
      await app.applyPresetById('chipmunk');
      await app.addVoice();
      document.getElementById('btn-demo-voice').click();
      await new Promise((r) => setTimeout(r, 700));
      await app.applyPresetById('voice-woman-warm');
      await app.settle();
      const eng = app.engine;
      return { safe: app.workIsSafe(), lens: [eng.getVoice(0).raw.length, eng.getVoice(1).raw.length] };
    })()`);
    assert.equal(saved.safe, true, 'the autosave is up to date');
    await page.eval('setTimeout(() => location.reload(), 20); true');
    await sleep(2500);
    const back = await page.eval(`(async () => {
      const app = window.VFX.app;
      const offered = app.hasRecovered() && !document.getElementById('toast').hidden;
      await app.restoreRecovered();
      const eng = app.engine;
      return { offered, voices: app.getVoices().map((v) => v.layers.character), lens: [0, 1].map((i) => eng.getVoice(i) && eng.getVoice(i).raw ? eng.getVoice(i).raw.length : 0) };
    })()`);
    assert.equal(back.offered, true, 'unsaved work is offered after a reload');
    assert.deepEqual(back.voices, ['chipmunk', 'voice-woman-warm']);
    assert.deepEqual(back.lens, saved.lens, 'with both recordings');
    const reloadErrors = page.logs.filter((l) => l.type === 'exception' || l.type === 'error');
    assert.equal(reloadErrors.length, 0, `Unexpected errors after the reload: ${JSON.stringify(reloadErrors)}`);
    // Nothing the app needs was refused by its Content-Security-Policy (worker, worklet, scripts); only the
    // test's own fetch above is
    const refused = page.logs.filter((l) => /Content Security Policy|Refused to/i.test(l.text || '') && !/data:text\/plain,x/.test(l.text || ''));
    assert.deepEqual(refused, [], `Refused by the Content-Security-Policy in ${browserName}: ${JSON.stringify(refused)}`);

    // Offline guarantee: the page must never request anything except local file/blob/data URLs
    const external = page.requests.filter((u) => !/^(file:|blob:|data:|about:)/i.test(u));
    assert.deepEqual(external, [], `Unexpected network requests in ${browserName}: ${JSON.stringify(external)}`);
    console.log(`[INFO] ${browserName}: ${page.requests.length} requests observed, all local (file:/blob:/data:).`);
    console.log(`[PASS] ${browserName}: UI, mic recording, presets, layer stacking, OfflineAudioContext render, MP3 & WAV export verified.`);
  } finally {
    await browser.close();
    fs.rmSync(downloadDir, { recursive: true, force: true });
  }
}

// Full edition: real recordings embedded as MP3; every one must decode in the browser, be credited, and
// play through the same graph (export validated with ffprobe), still with zero network requests.
async function runFullEditionSuite(browserName) {
  if (!fs.existsSync(FULL_FILE)) {
    console.log('[SKIP] Full edition not built (no src/sounds/library.json)');
    return;
  }
  const exe = findBrowser(browserName);
  if (!exe) return;
  const downloadDir = fs.mkdtempSync(path.join(os.tmpdir(), `vfx-full-${browserName}-`));
  const browser = await launch({ browser: browserName, args: ['--no-sandbox', '--disable-gpu', '--autoplay-policy=no-user-gesture-required'] });
  try {
    const page = await browser.openPage(pathToFileURL(FULL_FILE).href, { downloadDir });
    await page.setViewport(1440, 920);
    await sleep(800);

    const lib = await page.eval(`(async () => {
      const L = window.VFX.Library;
      const ids = Object.keys(window.VFX.SOUND_LIBRARY.sounds);
      const decoded = [];
      for (const key of ids) {
        const [kind, id] = key.split(':');
        if (kind === 'scene') {
          const ch = await L.scene(id, 44100, 4);
          let s = 0, nan = false;
          for (let i = 0; i < ch[0].length; i++) { s += ch[0][i] * ch[0][i] + ch[1][i] * ch[1][i]; if (Number.isNaN(ch[0][i])) nan = true; }
          decoded.push({ key, len: ch[0].length, rms: Math.sqrt(s / (2 * ch[0].length)), nan });
        } else {
          const m = await L.stinger(id, 44100);
          let peak = 0;
          for (const v of m) peak = Math.max(peak, Math.abs(v));
          decoded.push({ key, len: m.length, peak });
        }
      }
      return {
        full: L.isFull(),
        count: ids.length,
        credits: L.credits().length,
        creditItems: document.querySelectorAll('#sound-credits-list li').length,
        licenseLinks: Array.from(document.querySelectorAll('#sound-credits-list li')).filter((li) => li.querySelector('a[href^="https://creativecommons.org/"]') && /re-encoded/.test(li.textContent)).length,
        badgeVisible: !document.getElementById('edition-badge').hidden,
        rainSource: L.source('scene', 'rain'),
        officeSource: L.source('scene', 'office'),
        decoded,
      };
    })()`);
    assert.equal(lib.full, true);
    assert.ok(lib.count >= 20, `expected >= 20 recordings, got ${lib.count}`);
    assert.equal(lib.credits, lib.count);
    assert.equal(lib.creditItems, lib.count, 'every recording is credited in About');
    assert.equal(lib.licenseLinks, lib.count, 'every credit links its licence and says the clip was changed');
    assert.equal(lib.badgeVisible, true);
    assert.equal(lib.rainSource, 'recording');
    assert.equal(lib.officeSource, 'synth', 'sounds without a recording fall back to synthesis');
    for (const d of lib.decoded) {
      if (d.key.startsWith('scene:')) {
        assert.equal(d.len, 4 * 44100, `${d.key} length`);
        assert.ok(!d.nan && d.rms > 0.04 && d.rms < 0.2, `${d.key} level ${d.rms}`);
      } else {
        assert.ok(d.len > 4410 && Math.abs(d.peak - 0.82) < 0.01, `${d.key} stinger ${JSON.stringify(d)}`);
      }
    }

    // A mix built from recordings: rain + dog + jet takeoff, applause stinger, through the cheap mic
    const mix = await page.eval(`(async () => {
      const app = window.VFX.app;
      await app.resetAll();
      await app.setLayers({ character: 'chipmunk', effect: 'cheap-mic', background: ['scene-rain', 'sound-dog', 'scene-airport-runway'] });
      app.setParam('startStinger', 'applause');
      await new Promise(r => setTimeout(r, 1500));
      const rec = document.querySelectorAll('#sound-mixer .rec-badge:not([hidden])').length;
      document.getElementById('export-format').value = 'wav';
      document.getElementById('export-format').dispatchEvent(new Event('change'));
      document.getElementById('export-channels').value = 'stereo';
      document.getElementById('export-channels').dispatchEvent(new Event('change'));
      const res = await app.exportNow();
      return { rec, format: res.format, duration: res.duration, channels: res.channels,
        b64: btoa(Array.from(res.bytes, b => String.fromCharCode(b)).join('')) };
    })()`);
    assert.equal(mix.rec, 3, 'mixer marks the three recorded sounds');
    assert.equal(mix.format, 'wav');
    assert.equal(mix.channels, 2);
    assert.ok(mix.duration > 5, `mix duration ${mix.duration}`);
    if (FFPROBE) {
      const wavFile = path.join(downloadDir, 'full_mix.wav');
      fs.writeFileSync(wavFile, Buffer.from(mix.b64, 'base64'));
      const meta = JSON.parse(execFileSync(FFPROBE, ['-v', 'error', '-show_entries', 'stream=codec_name,sample_rate,channels:format=duration', '-of', 'json', wavFile], { encoding: 'utf8' }));
      assert.equal(meta.streams[0].codec_name, 'pcm_s16le');
      assert.equal(meta.streams[0].channels, 2);
      assert.ok(Number(meta.format.duration) > 5);
    }

    const demoDir = path.join(__dirname, '..', 'demo');
    fs.mkdirSync(demoDir, { recursive: true });
    await page.screenshot(path.join(demoDir, `ui_full_${browserName}.png`));

    const errors = page.logs.filter((l) => l.type === 'exception' || l.type === 'error');
    assert.equal(errors.length, 0, `Full edition errors in ${browserName}: ${JSON.stringify(errors)}`);
    const refusedFull = page.logs.filter((l) => /Content Security Policy|Refused to/i.test(l.text || ''));
    assert.deepEqual(refusedFull, [], `Full edition: refused by the Content-Security-Policy in ${browserName}: ${JSON.stringify(refusedFull)}`);
    const external = page.requests.filter((u) => !/^(file:|blob:|data:|about:)/i.test(u));
    assert.deepEqual(external, [], `Full edition network requests in ${browserName}: ${JSON.stringify(external)}`);
    console.log(`[PASS] ${browserName} Full edition: ${lib.count} recordings decode, credited, recorded mix exported, offline.`);
  } finally {
    await browser.close();
    fs.rmSync(downloadDir, { recursive: true, force: true });
  }
}

async function main() {
  build();
  await runBrowserSuite('chrome');
  await runFullEditionSuite('chrome');
  await runBrowserSuite('edge');
  await runFullEditionSuite('edge');
  console.log('All E2E tests passed.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
