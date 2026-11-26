'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

require('../src/js/dsp.js');
require('../src/js/scenes.js');
require('../src/js/presets.js');
require('../src/js/engine.js');

const { VFX } = globalThis;

test('VFX.sanitizeParam clamps ranges, rejects unknown select options, and coerces booleans', () => {
  const M = VFX.PARAM_MAP;
  assert.equal(VFX.sanitizeParam(M.pitch, 1000), 24);
  assert.equal(VFX.sanitizeParam(M.pitch, -1000), -24);
  assert.equal(VFX.sanitizeParam(M.pitch, 'abc'), 0);
  assert.equal(VFX.sanitizeParam(M.pitch, '7'), 7);
  assert.equal(VFX.sanitizeParam(M.scene, 'ocean'), 'ocean');
  assert.equal(VFX.sanitizeParam(M.scene, 'not-a-scene'), 'none');
  assert.equal(VFX.sanitizeParam(M.reverbType, '<img onerror=x>'), 'none');
  assert.equal(VFX.sanitizeParam(M.bitrate, '320'), 320);
  assert.equal(VFX.sanitizeParam(M.bitrate, 999), 192);
  assert.equal(VFX.sanitizeParam(M.normalize, 'yes'), true);
  assert.equal(VFX.sanitizeParam(M.normalize, false), false);
});

test('VFX.PARAMS schema and VFX.PRESETS integrity', () => {
  assert.ok(Array.isArray(VFX.PARAMS) && VFX.PARAMS.length >= 30);
  assert.ok(Array.isArray(VFX.PRESETS) && VFX.PRESETS.length >= 50);

  const sceneIds = new Set(['none', ...VFX.SC.SCENES.map((s) => s.id)]);
  const stingerIds = new Set(['none', ...VFX.SC.STINGERS.map((s) => s.id)]);

  const seenIds = new Set();
  for (const preset of VFX.PRESETS) {
    assert.ok(preset.id && !seenIds.has(preset.id), `Duplicate or missing preset id: ${preset.id}`);
    seenIds.add(preset.id);
    assert.ok(preset.name && preset.category && preset.desc);
    assert.ok(VFX.PRESET_CATEGORIES.includes(preset.category), `Unknown category: ${preset.category}`);

    for (const [k, v] of Object.entries(preset.params)) {
      const schema = VFX.PARAM_MAP[k];
      assert.ok(schema, `Preset ${preset.id} references unknown param ${k}`);
      assert.notEqual(schema.kind, 'export', `Preset ${preset.id} should not override export param ${k}`);
      if (schema.type === 'range') {
        assert.ok(v >= schema.min && v <= schema.max, `Preset ${preset.id}.${k} = ${v} out of [${schema.min}, ${schema.max}]`);
      } else if (k === 'scene') {
        assert.ok(sceneIds.has(v), `Preset ${preset.id} unknown scene ${v}`);
      } else if (k === 'startStinger' || k === 'endStinger') {
        assert.ok(stingerIds.has(v), `Preset ${preset.id} unknown stinger ${v}`);
      }
    }
  }
});

test('VFX.applyPreset resets non-export params to defaults + overrides while preserving export settings', () => {
  const cur = VFX.defaultParams();
  cur.pitch = -10;
  cur.bitrate = 320;
  cur.format = 'wav';
  cur.channels = 'mono';
  cur.normalize = false;

  const chipmunk = VFX.PRESETS.find((p) => p.id === 'chipmunk');
  const next = VFX.applyPreset(cur, chipmunk);
  assert.equal(next.pitch, 9);
  assert.equal(next.formant, 9);
  assert.equal(next.speed, 1.1);
  // Export settings untouched
  assert.equal(next.bitrate, 320);
  assert.equal(next.format, 'wav');
  assert.equal(next.channels, 'mono');
  assert.equal(next.normalize, false);
});

test('every preset belongs to a layer, every layer has presets, and every slider param has an owner layer', () => {
  const layerIds = VFX.LAYERS.map((l) => l.id);
  assert.deepEqual(layerIds, ['character', 'expression', 'effect', 'space', 'background']);
  for (const preset of VFX.PRESETS) {
    assert.ok(layerIds.includes(VFX.presetLayer(preset)), `Preset ${preset.id} has no layer`);
  }
  for (const id of layerIds) {
    assert.ok(VFX.PRESETS.some((p) => VFX.presetLayer(p) === id), `Layer ${id} has no presets`);
  }
  for (const cat of VFX.PRESET_CATEGORIES) {
    if (cat !== 'All') assert.ok(layerIds.includes(VFX.CATEGORY_LAYER[cat]), `Category ${cat} maps to no layer`);
  }
  for (const p of VFX.PARAMS) {
    const owner = VFX.paramLayer(p.id);
    if (p.kind === 'export' || p.group === 'Output') assert.equal(owner, null, `${p.id} should not belong to a layer`);
    else assert.ok(layerIds.includes(owner), `${p.id} (${p.group}) has no owner layer`);
  }
  assert.equal(VFX.paramLayer('pitch'), 'character');
  assert.equal(VFX.paramLayer('targetPitch'), 'character');
  assert.equal(VFX.paramLayer('intonation'), 'expression');
  assert.equal(VFX.paramLayer('effort'), 'expression');
  assert.equal(VFX.paramLayer('lowCut'), 'effect');
  assert.equal(VFX.paramLayer('static'), 'effect');
  assert.equal(VFX.paramLayer('startStinger'), 'effect');
  assert.equal(VFX.paramLayer('reverbType'), 'space');
  assert.equal(VFX.paramLayer('scene'), 'background');
});

test('expression presets only set expression params, so they stack with any voice or character', () => {
  const expr = VFX.PRESETS.filter((p) => VFX.presetLayer(p) === 'expression');
  assert.ok(expr.length >= 12);
  for (const p of expr) {
    for (const k of Object.keys(p.params)) assert.equal(VFX.paramLayer(k), 'expression', `${p.id} sets ${k}`);
  }
  for (const id of ['expr-sad', 'expr-yelling', 'expr-happy', 'expr-crying', 'expr-whispering']) assert.ok(VFX.findPreset(id), id);
  // Stacking: the expression adds to the character instead of replacing it
  const mix = VFX.composeLayers({ character: 'chipmunk', expression: 'expr-sad' }, {}, VFX.defaultParams());
  assert.equal(mix.pitch, 9);
  assert.equal(mix.exPitch, VFX.findPreset('expr-sad').params.exPitch);
  assert.equal(mix.intonation, VFX.findPreset('expr-sad').params.intonation);
});

test('the 8 voices (4 female, 4 male) aim at a target pitch, so they work on any input voice', () => {
  const voices = VFX.PRESETS.filter((p) => p.category === 'Voices');
  assert.deepEqual(voices.map((p) => p.id), [
    'voice-woman-warm', 'voice-woman-bright', 'voice-woman-soft', 'voice-woman-alto',
    'voice-man-deep', 'voice-man-young', 'voice-man-warm', 'voice-man-gritty',
  ]);
  for (const p of voices) {
    assert.equal(VFX.presetLayer(p), 'character');
    assert.ok(p.params.targetPitch >= 80 && p.params.targetPitch <= 260, p.id);
    assert.ok(p.params.formantFollow > 0.15 && p.params.formantFollow < 0.4, p.id);
  }
  for (let i = 0; i < 4; i++) assert.ok(voices[i].params.targetPitch > 165, 'female voices');
  for (let i = 4; i < 8; i++) assert.ok(voices[i].params.targetPitch < 155, 'male voices');
});

test('a single layer sounds exactly like the old one-preset behaviour (defaults + its params)', () => {
  const cur = VFX.defaultParams();
  for (const preset of VFX.PRESETS) {
    const slots = VFX.emptyLayers();
    slots[VFX.presetLayer(preset)] = preset;
    assert.deepEqual(VFX.composeLayers(slots, {}, cur), VFX.applyPreset(cur, preset), `Mismatch for ${preset.id}`);
  }
  assert.deepEqual(VFX.composeLayers(VFX.emptyLayers(), {}, cur), VFX.applyPreset(cur, {}));
});

test('layers stack: the owner layer wins its own params, other layers fill in the rest', () => {
  // Chipmunk (character) + Walkie-Talkie (effect) + Cathedral (space) + Rain (background)
  const all = VFX.composeLayers({ character: 'chipmunk', effect: 'walkie-talkie', space: 'cathedral', background: 'scene-rain' }, {}, null);
  assert.equal(all.pitch, 9);              // character
  assert.equal(all.formant, 9);
  assert.equal(all.lowCut, 520);           // effect
  assert.equal(all.midFreq, 1600);         // effect beats chipmunk's own midFreq 2200
  assert.equal(all.midGain, 10);
  assert.equal(all.startStinger, 'squelch');
  assert.equal(all.endStinger, 'roger');
  assert.equal(all.reverbType, 'cathedral'); // space
  assert.equal(all.reverbMix, 0.55);
  assert.equal(all.scene, 'rain');         // background
  assert.equal(all.bgVol, 0.42);

  // Monster's extras (ring mod, drive, cave reverb) survive until the owning layer sets them
  const m = VFX.composeLayers({ character: 'monster', effect: 'telephone' }, {}, null);
  assert.equal(m.pitch, -12);
  assert.equal(m.ringMix, 0.35);           // telephone does not set ring mod -> monster's
  assert.equal(m.drive, 0.25);             // telephone owns drive and sets it
  assert.equal(m.reverbType, 'cave');      // no space layer -> monster's cave
  assert.equal(m.startStinger, 'phone-pickup');
  const m2 = VFX.composeLayers({ character: 'monster', effect: 'telephone', space: 'bathroom' }, {}, null);
  assert.equal(m2.reverbType, 'bathroom');
  assert.equal(m2.reverbMix, 0.48);

  // An effect preset's incidental scene (mission-control's command center) yields to a Background layer
  const mc = VFX.composeLayers({ effect: 'mission-control', background: 'scene-thunderstorm' }, {}, null);
  assert.equal(mc.scene, 'thunderstorm');
  assert.equal(mc.startStinger, 'quindar-in');
  assert.equal(VFX.composeLayers({ effect: 'mission-control' }, {}, null).scene, 'command-center');

  // Swapping the character keeps the other layers
  const swapped = VFX.composeLayers({ character: 'robot', effect: 'walkie-talkie', space: 'cathedral', background: 'scene-rain' }, {}, null);
  assert.equal(swapped.pitch, 0);
  assert.equal(swapped.robot, 1);
  assert.equal(swapped.lowCut, 520);
  assert.equal(swapped.reverbType, 'cathedral'); // robot's own plate reverb loses to the space layer
  assert.equal(swapped.scene, 'rain');
});

test('composeLayers: slider tweaks override layers, export settings are kept, bad slot values are ignored', () => {
  const cur = VFX.defaultParams();
  cur.format = 'wav';
  cur.bitrate = 320;
  const out = VFX.composeLayers({ character: 'chipmunk', space: 'cave' }, { pitch: -3, echoMix: 0, masterVol: 1.5 }, cur);
  assert.equal(out.pitch, -3);
  assert.equal(out.formant, 9);
  assert.equal(out.echoMix, 0);
  assert.equal(out.reverbType, 'cave');
  assert.equal(out.masterVol, 1.5);
  assert.equal(out.format, 'wav');
  assert.equal(out.bitrate, 320);

  const junk = VFX.composeLayers({ character: 'no-such-preset', effect: null, bogusLayer: 'chipmunk' }, {}, cur);
  assert.deepEqual(junk, VFX.applyPreset(cur, {}));
});

test('background stacks up to 10 sounds, each in its own slot with its own level', () => {
  assert.equal(VFX.SOUND_SLOTS.length, 10);
  assert.equal(VFX.MAX_SOUNDS, 10);
  assert.deepEqual(VFX.emptyLayers().background, new Array(10).fill(null));
  // Slots 6-10 are whole slots too: a sound, a level that goes live, the sound's settings
  assert.deepEqual(VFX.SOUND_SLOTS[9], { scene: 'scene10', vol: 'bgVol10', busy: 'bgBusy10', alarm: 'bgAlarm10', breath: 'bgBreath10', repeat: 'bgRepeat10', calls: 'bgCalls10' });
  assert.equal(VFX.PARAM_MAP.scene10.kind, 'scene');
  assert.equal(VFX.PARAM_MAP.bgVol10.kind, 'live');
  assert.equal(VFX.PARAM_MAP.bgVol10.default, 0.4);
  for (const [k, slot] of VFX.SOUND_SLOTS.entries()) {
    assert.equal(VFX.paramLayer(slot.scene), 'background');
    assert.equal(VFX.paramLayer(slot.vol), 'background');
    assert.equal(VFX.SOUND_SLOT_OF[slot.scene], k);
    assert.equal(VFX.SOUND_SLOT_OF[slot.vol], k);
  }
  assert.equal(VFX.paramLayer('hiss'), 'effect');
  assert.equal(VFX.paramLayer('bgTone'), 'effect');

  // "my voice + living room with TV + dog barking + fan + cheap microphone"
  const home = VFX.composeLayers({ effect: 'cheap-mic', background: ['scene-living-room', 'sound-dog', 'sound-fan', null, null] }, {}, null);
  assert.deepEqual(
    [home.scene, home.scene2, home.scene3, home.scene4, home.scene5],
    ['living-room-tv', 'dog-barking', 'fan', 'none', 'none'],
  );
  assert.deepEqual([home.bgVol, home.bgVol2, home.bgVol3], [0.4, 0.3, 0.25]);
  assert.equal(home.duck, 0.4);       // shared param: first background preset that sets it
  assert.equal(home.bgTone, 1);       // the cheap mic colours the room sounds too
  assert.equal(home.hiss, 0.12);
  assert.equal(home.lowCut, 160);

  // "airstrip taxi area + wind + construction"; slots keep their positions (hole at slot 2)
  const strip = VFX.composeLayers({ background: ['scene-airport-taxiway', null, 'scene-wind', 'scene-construction'] }, {}, null);
  assert.deepEqual([strip.scene, strip.scene2, strip.scene3, strip.scene4], ['airport-taxiway', 'none', 'wind', 'construction']);
  assert.deepEqual([strip.bgVol, strip.bgVol2, strip.bgVol3, strip.bgVol4], [0.45, 0.4, 0.48, 0.42]);

  // Another layer's incidental scene only fills slot 1, and only while no background preset sits there
  const mc = VFX.composeLayers({ effect: 'mission-control', background: [null, 'sound-dog'] }, {}, null);
  assert.equal(mc.scene, 'command-center');
  assert.equal(mc.scene2, 'dog-barking');

  // A sound in slot 9 (its preset written for slot 1, moved there)
  const nine = VFX.composeLayers({ background: [null, null, null, null, null, null, null, null, 'sound-dog'] }, {}, null);
  assert.deepEqual([nine.scene9, nine.bgVol9, nine.scene], ['dog-barking', 0.3, 'none']);

  // Tweaks still win per slot; a single background id means slot 1
  const tw = VFX.composeLayers({ background: 'sound-dog' }, { bgVol: 0.9, scene2: 'fan' }, null);
  assert.deepEqual([tw.scene, tw.bgVol, tw.scene2], ['dog-barking', 0.9, 'fan']);

  // Every background preset sets a scene (that is what it adds to the mix)
  for (const p of VFX.PRESETS.filter((x) => VFX.presetLayer(x) === 'background')) {
    assert.ok(p.params.scene && p.params.scene !== 'none', `${p.id} adds no sound`);
  }
});

test('sound settings (events a minute, alarm, breaths a minute): one per slot, moved with their sound', () => {
  assert.deepEqual(VFX.SOUND_CONTROLS.map((c) => c.key), VFX.SC.CONTROLS.map((c) => c.key));
  for (const [k, slot] of VFX.SOUND_SLOTS.entries()) {
    for (const c of VFX.SOUND_CONTROLS) {
      const id = slot[c.key];
      assert.equal(id, c.id + (k ? String(k + 1) : ''));
      const schema = VFX.PARAM_MAP[id];
      assert.ok(schema && schema.kind === 'scene' && schema.type === 'range' && schema.group === 'Background', id);
      assert.equal(schema.default, c.default);
      assert.equal(VFX.SOUND_SLOT_OF[id], k);
      assert.equal(VFX.paramLayer(id), 'background');
      assert.equal(VFX.paramScope(id), 'scene');
    }
  }
  // A background preset written for slot 1 brings its settings along to the slot it lands in
  const busyPlant = { id: 'test-busy', name: 'Busy plant', category: 'Extra Sounds', desc: 'x', params: { scene: 'process-sounds', bgVol: 0.5, bgBusy: 30, bgAlarm: 0 } };
  const mix = VFX.composeLayers({ background: ['sound-hvac-roar', null, busyPlant] }, {}, null);
  assert.deepEqual([mix.scene3, mix.bgVol3, mix.bgBusy3, mix.bgAlarm3], ['process-sounds', 0.5, 30, 0]);
  assert.deepEqual([mix.bgBusy, mix.bgAlarm], [15, 50], 'slot 1 keeps the defaults');
  assert.equal(VFX.sanitizeParam(VFX.PARAM_MAP.bgBreath2, 99), 30, 'kept within its range');
});

test('PARAM_SECTIONS lists every setting exactly once, under the layer that owns it', () => {
  const seen = new Map();
  for (const [tab, sections] of Object.entries(VFX.PARAM_SECTIONS)) {
    for (const sec of sections) {
      assert.ok(sec.title, `section without title in ${tab}`);
      for (const id of sec.params) {
        assert.ok(VFX.PARAM_MAP[id], `unknown param ${id} in ${tab}`);
        assert.ok(!seen.has(id), `${id} listed twice (${seen.get(id)} and ${tab})`);
        seen.set(id, tab);
        const owner = VFX.paramLayer(id);
        assert.equal(owner === null ? 'output' : owner, tab, `${id} is shown under ${tab} but owned by ${owner}`);
      }
    }
  }
  for (const p of VFX.PARAMS) {
    if (p.kind === 'export') continue;
    assert.ok(seen.has(p.id), `${p.id} is missing from PARAM_SECTIONS`);
    if (!/^(scene|bgVol)\d*$/.test(p.id)) assert.ok(VFX.PARAM_HELP[p.id], `${p.id} has no label/help`);
  }
});

test('paramSource names the preset that decides a value, in composeLayers order', () => {
  const slots = { character: 'monster', effect: 'walkie-talkie', space: null, background: ['scene-rain', null, null, null, null] };
  assert.deepEqual(VFX.paramSource(slots, 'pitch'), { id: 'monster', name: VFX.findPreset('monster').name, layer: 'character' });
  assert.equal(VFX.paramSource(slots, 'lowCut').layer, 'effect');
  // Space is empty, so the monster's cave reverb fills it in
  assert.deepEqual(VFX.paramSource(slots, 'reverbType'), { id: 'monster', name: VFX.findPreset('monster').name, layer: 'character' });
  assert.equal(VFX.paramSource(slots, 'scene').id, 'scene-rain');
  assert.equal(VFX.paramSource(slots, 'scene2'), null);
  assert.equal(VFX.paramSource(slots, 'masterVol'), null);
  assert.equal(VFX.paramSource(slots, 'format'), null);
  // A Space preset takes its own params back from the character
  const withSpace = Object.assign({}, slots, { space: 'cathedral' });
  assert.equal(VFX.paramSource(withSpace, 'reverbType').id, 'cathedral');
  // Agrees with composeLayers for every param
  const composed = VFX.composeLayers(withSpace, {}, VFX.defaultParams());
  for (const p of VFX.PARAMS) {
    if (p.kind === 'export') continue;
    const src = VFX.paramSource(withSpace, p.id);
    if (!src) assert.equal(composed[p.id], p.default, `${p.id} has no source but is not at its default`);
  }
});
