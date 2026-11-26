'use strict';

// Checking saved data (store.js): custom presets from localStorage and shared preset files must come back
// as clean entries of known fields, or not at all (a bad entry used to break the page on every launch).

const test = require('node:test');
const assert = require('node:assert/strict');

require('../src/js/dsp.js');
require('../src/js/scenes.js');
require('../src/js/presets.js');
require('../src/js/engine.js');
require('../src/js/store.js');

const { VFX } = globalThis;

test('normalizeCustomPreset keeps known, clamped settings and drops everything else', () => {
  assert.equal(VFX.normalizeCustomPreset(null), null);
  assert.equal(VFX.normalizeCustomPreset('x'), null);
  assert.equal(VFX.normalizeCustomPreset([]), null);
  assert.equal(VFX.normalizeCustomPreset({ params: {} }), null, 'no name');
  assert.equal(VFX.normalizeCustomPreset({ name: '   ', params: {} }), null, 'blank name');
  assert.equal(VFX.normalizeCustomPreset({ name: { toString: () => 'x' } }), null, 'name must be text');

  const raw = JSON.parse('{"name":"  My\\u0007  mix  ","params":{"pitch":99,"drive":"0.5","nope":1,"format":"wav","__proto__":{"evil":1},"constructor":2},' +
    '"layers":{"character":"chipmunk","background":["scene-rain",7,null],"bogus":"x"}}');
  const p = VFX.normalizeCustomPreset(raw);
  assert.equal(p.name, 'My mix');
  assert.deepEqual(Object.keys(p.params).sort(), ['drive', 'pitch']);
  assert.equal(p.params.pitch, 24, 'clamped to the pitch range');
  assert.equal(p.params.drive, 0.5);
  assert.equal(Object.getPrototypeOf(p.params), Object.prototype);
  assert.equal(p.params.evil, undefined);
  assert.equal(p.layers.character, 'chipmunk');
  assert.equal(p.layers.background.length, VFX.SOUND_SLOTS.length);
  assert.deepEqual(p.layers.background.slice(0, 3), ['scene-rain', null, null]);
  assert.equal('bogus' in p.layers, false);
  assert.equal(VFX.normalizeCustomPreset({ name: 'x'.repeat(200) }).name.length, 60);
});

test('a combo preset needs two valid voices; each voice comes back with every field in shape', () => {
  // The preset that used to break the app on every launch
  const broken = VFX.normalizeCustomPreset({ name: 'x', params: {}, voices: [null, null] });
  assert.equal(broken.voices, undefined, 'no valid voices: a plain preset');

  const combo = VFX.normalizeCustomPreset({
    name: 'Call',
    params: {},
    voices: [
      { name: 'Host', layers: { character: 'chipmunk', space: 'x' }, tweaks: { pitch: 3, reverbMix: 0.9 }, ranges: { effect: { from: 1, to: 2 }, character: { from: 3, to: 1 } } },
      'not a voice',
      { name: 'Caller', place: { layers: { space: 'room-bathroom', background: 'scene-airport-taxiway' }, tweaks: { bgVol: 0.3, pitch: 2 } } },
    ],
    shared: { layers: { background: ['scene-rain'] }, tweaks: { duck: 0.2 } },
    globalTweaks: { masterVol: 0.8, pitch: 4 },
  });
  assert.equal(combo.voices.length, 2);
  const [a, b] = combo.voices;
  assert.equal(a.name, 'Host');
  assert.deepEqual(a.layers, { character: 'chipmunk' }, 'only voice layers in a voice');
  assert.deepEqual(a.tweaks, { pitch: 3 }, 'only voice settings in a voice');
  assert.deepEqual(a.ranges, { effect: { from: 1, to: 2 } }, 'a backwards range is dropped');
  assert.equal(a.place, null);
  assert.equal(b.place.layers.space, 'room-bathroom');
  assert.equal(b.place.layers.background[0], 'scene-airport-taxiway');
  assert.deepEqual(b.place.tweaks, { bgVol: 0.3 }, 'only place settings in a place');
  assert.deepEqual(combo.shared.tweaks, { duck: 0.2 });
  assert.deepEqual(combo.globalTweaks, { masterVol: 0.8 });
  for (const v of combo.voices) {
    assert.equal(typeof v.layers, 'object');
    assert.equal(typeof v.tweaks, 'object');
  }
});

test('normalizePresetList keeps one preset per name (the last) and counts what it skipped', () => {
  const r = VFX.normalizePresetList([{ name: 'a', params: { pitch: 1 } }, null, { name: '' }, { name: 'b' }, { name: 'a', params: { pitch: 2 } }, 5]);
  assert.deepEqual(r.presets.map((p) => p.name), ['b', 'a']);
  assert.equal(r.presets[1].params.pitch, 2);
  assert.equal(r.skipped, 3);
  assert.deepEqual(VFX.normalizePresetList('nope'), { presets: [], skipped: 0 });
  const many = VFX.normalizePresetList(Array.from({ length: VFX.Store.MAX_PRESETS + 5 }, (_, i) => ({ name: 'p' + i })));
  assert.equal(many.presets.length, VFX.Store.MAX_PRESETS);
  assert.equal(many.skipped, 5);
});

test('sessions from a newer version of the app are refused, older and current ones pass', () => {
  assert.equal(typeof VFX.APP_VERSION, 'string');
  assert.doesNotThrow(() => VFX.checkSessionVersion({ version: 1 }));
  assert.doesNotThrow(() => VFX.checkSessionVersion({}));
  assert.doesNotThrow(() => VFX.checkSessionVersion({ version: VFX.SESSION_VERSION }));
  assert.throws(() => VFX.checkSessionVersion({ version: VFX.SESSION_VERSION + 1, app: '9.0.0' }), /newer version of Voice FX Studio \(9\.0\.0\)/);
});

test('parsePresetsFile reads shared files (wrapped or a bare list) and refuses anything else', () => {
  assert.throws(() => VFX.parsePresetsFile('not json'), /not a presets file/);
  assert.throws(() => VFX.parsePresetsFile('{"kind":"voice-fx-session","voices":[]}'), /not a presets file/);
  assert.throws(() => VFX.parsePresetsFile('42'), /not a presets file/);
  const wrapped = VFX.parsePresetsFile(JSON.stringify({ version: 1, presets: [{ name: 'x', params: { pitch: 2 } }, { nope: 1 }] }));
  assert.equal(wrapped.presets.length, 1);
  assert.equal(wrapped.skipped, 1);
  assert.equal(VFX.parsePresetsFile('[{"name":"y"}]').presets[0].name, 'y');
});

test('sessions keep presets as saved: the same definition gives the app preset, a retuned or removed one a marked copy', () => {
  const tel = VFX.findPreset('telephone');
  const defs = VFX.Store.presetDefs({ effect: tel, background: [null, VFX.findPreset('scene-living-room'), null] });
  assert.deepEqual(Object.keys(defs).sort(), ['scene-living-room', 'telephone']);
  assert.equal(defs.telephone.layer, 'effect');
  assert.equal(defs.telephone.params.highCut, tel.params.highCut);

  // Unchanged: the app's own preset object
  assert.equal(VFX.Store.presetFromSaved('telephone', defs), tel);
  assert.equal(VFX.Store.presetFromSaved('telephone', undefined), tel, 'sessions saved before definitions: the app preset');

  // Retuned since: a copy with the saved values, same id and layer, marked
  const old = { telephone: { name: 'Landline Telephone', layer: 'effect', params: Object.assign({}, tel.params, { highCut: 2800 }) } };
  const copy = VFX.Store.presetFromSaved('telephone', old);
  assert.notEqual(copy, tel);
  assert.equal(copy.savedVersion, true);
  assert.equal(copy.id, 'telephone');
  assert.equal(VFX.presetLayer(copy), 'effect');
  assert.equal(copy.params.highCut, 2800);
  assert.equal(tel.params.highCut, 3300, 'the app preset is untouched');
  assert.equal(VFX.composeLayers({ effect: copy }, {}, VFX.defaultParams()).highCut, 2800, 'it composes to the saved sound');

  // Gone from the app: rebuilt from the saved definition, values clamped, unknown settings dropped
  const gone = VFX.Store.presetFromSaved('old-radio', { 'old-radio': { name: 'Old radio', layer: 'effect', params: { drive: 7, highCut: 2500, bogus: 1 } } });
  assert.equal(gone.name, 'Old radio');
  assert.equal(gone.savedVersion, true);
  assert.deepEqual(gone.params, { drive: 1, highCut: 2500 });

  // Not usable: an unknown layer, no params, a prototype key
  assert.equal(VFX.Store.presetFromSaved('old-radio', { 'old-radio': { name: 'x', layer: 'nope', params: {} } }), null);
  assert.equal(VFX.Store.presetFromSaved('old-radio', { 'old-radio': { name: 'x', layer: 'effect' } }), null);
  assert.equal(VFX.Store.presetFromSaved('constructor', {}), null);
});

test('combo presets keep the definitions of their presets, checked like everything else saved', () => {
  const tel = VFX.findPreset('telephone');
  const combo = VFX.normalizeCustomPreset({
    name: 'Two on the phone',
    voices: [
      { name: 'A', layers: { effect: 'telephone' }, presets: { telephone: { name: tel.name, layer: 'effect', params: Object.assign({}, tel.params, { highCut: 2800, bogus: 5 }) }, ['x'.repeat(200)]: { params: {} }, junk: 'no' } },
      { name: 'B', layers: {}, presets: null, place: { layers: { space: null }, presets: { 'scene-x': { name: 'X', layer: 'nope', params: { bgVol: 9 } } } } },
    ],
    shared: { layers: { space: null, background: [] }, presets: {} },
  });
  const a = combo.voices[0].presets;
  assert.deepEqual(Object.keys(a), ['telephone'], 'too-long ids and non-objects dropped');
  assert.equal(a.telephone.params.highCut, 2800);
  assert.equal(a.telephone.params.bogus, undefined);
  assert.deepEqual(combo.voices[1].presets, {});
  // An unknown layer is kept as none (presetFromSaved then only uses it for a preset the app still has)
  assert.equal(combo.voices[1].place.presets['scene-x'].layer, null);
  assert.ok(combo.voices[1].place.presets['scene-x'].params.bgVol <= 1);
  // At most 16 definitions per voice
  const many = {};
  for (let i = 0; i < 40; i++) many['p' + i] = { name: 'p', layer: 'effect', params: { drive: 0.1 } };
  assert.equal(Object.keys(VFX.Store.cleanDefs(many)).length, 16);
});

test('a retuned preset inside a saved combo still gives the saved values', () => {
  const tel = VFX.findPreset('telephone');
  const saved = VFX.Store.cleanDefs({ telephone: { name: tel.name, layer: 'effect', params: Object.assign({}, tel.params, { highCut: 2800 }) } });
  const p = VFX.Store.presetFromSaved('telephone', saved);
  assert.equal(p.savedVersion, true);
  assert.equal(p.params.highCut, 2800);
});
