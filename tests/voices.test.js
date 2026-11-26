'use strict';

// Stacked voices: per-voice / shared parameter scopes, per-voice composition, the mix timeline, and the
// .zip writer used by "All files (.zip)".

const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');

require('../src/js/dsp.js');
require('../src/js/scenes.js');
require('../src/js/presets.js');
require('../src/js/engine.js');
require('../src/js/app.js'); // no document: only the helpers load (VFX.makeZip)

const { VFX } = globalThis;
const P = (id) => VFX.findPreset(id);

test('every parameter has a scope: voice (own per voice), space (shared, composed per voice) or scene (one value)', () => {
  for (const id of ['pitch', 'formant', 'whisper', 'targetPitch', 'exPitch', 'intonation', 'effort', 'tremor', 'lowCut', 'drive', 'static', 'startStinger', 'bgTone', 'voiceVol', 'pan']) {
    assert.equal(VFX.paramScope(id), 'voice', id);
  }
  for (const id of ['reverbType', 'reverbMix', 'echoMix', 'echoTime', 'echoFeedback']) {
    assert.equal(VFX.paramScope(id), 'space', id);
  }
  for (const id of ['scene', 'bgVol', 'scene5', 'duck', 'preRoll', 'postRoll', 'fadeIn', 'fadeOut', 'masterVol', 'format', 'normalize']) {
    assert.equal(VFX.paramScope(id), 'scene', id);
  }
  for (const p of VFX.PARAMS) assert.ok(['voice', 'space', 'scene'].includes(VFX.paramScope(p.id)), p.id);
  assert.equal(VFX.paramLayer('pan'), null, 'pan is a per-voice level setting (Output tab), not part of the shared Space');
  assert.ok(VFX.MAX_VOICES >= 4);
});

test('composeMix: each voice gets its own Character / Effect, Space and Background are shared', () => {
  const voices = [
    { slots: { character: P('chipmunk'), effect: null }, tweaks: {} },
    { slots: { character: P('robot'), effect: P('walkie-talkie') }, tweaks: {} },
  ];
  const shared = { slots: { space: P('cathedral'), background: [P('scene-rain'), null, null, null, null] }, tweaks: {} };
  const [a, b] = VFX.composeMix(voices, shared, VFX.defaultParams());
  const solo = (v) => VFX.composeLayers({ character: v.slots.character, effect: v.slots.effect, space: shared.slots.space, background: shared.slots.background }, {}, VFX.defaultParams());

  // Each voice sounds exactly like it would on its own in the same room
  assert.deepEqual(a, solo(voices[0]));
  assert.deepEqual(b, solo(voices[1]));
  assert.equal(a.pitch, 9);
  assert.equal(b.robot, 1);
  assert.equal(a.lowCut, 20);
  assert.equal(b.lowCut, P('walkie-talkie').params.lowCut);
  assert.equal(a.reverbType, 'cathedral');
  assert.equal(b.reverbType, 'cathedral');
  assert.equal(a.scene, 'rain');
  assert.equal(b.scene, 'rain');
});

test('composeMix: a character keeps its own room extras until a Space preset is picked', () => {
  const voices = [
    { slots: { character: null, effect: null }, tweaks: {} },
    { slots: { character: P('monster'), effect: null }, tweaks: {} },
  ];
  const empty = { slots: { space: null, background: null }, tweaks: {} };
  const [dry, monster] = VFX.composeMix(voices, empty, VFX.defaultParams());
  assert.equal(dry.reverbType, 'none');
  assert.equal(monster.reverbType, 'cave', 'the monster brings its cave along');

  const room = { slots: { space: P('cathedral'), background: null }, tweaks: {} };
  const [dry2, monster2] = VFX.composeMix(voices, room, VFX.defaultParams());
  assert.equal(dry2.reverbType, 'cathedral');
  assert.equal(monster2.reverbType, 'cathedral', 'the shared Space preset wins over the character extra');
});

test('composeMix: voice tweaks stay with their voice, shared tweaks reach every voice, the scene comes from voice 1', () => {
  const voices = [
    { slots: { character: null, effect: P('mission-control') }, tweaks: { pitch: 3, pan: -0.5, reverbMix: 0.9 } },
    { slots: { character: P('bird'), effect: null }, tweaks: { pitch: -4, scene: 'ocean' } },
  ];
  const shared = { slots: { space: null, background: null }, tweaks: { reverbMix: 0.6, bgVol: 0.7, masterVol: 1.2, pitch: 12 } };
  const [a, b] = VFX.composeMix(voices, shared, VFX.defaultParams());
  assert.deepEqual([a.pitch, b.pitch], [3, -4], 'voice tweaks are per voice (a voice tweak in the shared set is ignored)');
  assert.deepEqual([a.pan, b.pan], [-0.5, 0]);
  assert.deepEqual([a.reverbMix, b.reverbMix], [0.6, 0.6], 'space tweaks are shared (a shared param in a voice tweak is ignored)');
  // Scene values: Mission Control (voice 1) brings its command-center hum; the bird's own sound does not play
  assert.equal(a.scene, P('mission-control').params.scene);
  assert.equal(b.scene, a.scene);
  assert.deepEqual([a.bgVol, b.bgVol], [0.7, 0.7]);
  assert.deepEqual([a.masterVol, b.masterVol], [1.2, 1.2]);
  for (const p of VFX.PARAMS) {
    if (VFX.paramScope(p.id) === 'scene') assert.equal(b[p.id], a[p.id], `${p.id} is one value for the whole mix`);
  }
});

test('mixTimeline: one voice keeps the classic layout; stacked voices sit at their own start times', () => {
  const scene = Object.assign(VFX.defaultParams(), { scene: 'rain', preRoll: 1, postRoll: 1.5 });
  const one = VFX.mixTimeline(scene, [{ at: 0, dur: 2.8, startStingerDur: 0.3, endStingerDur: 0.2, tail: 0.6 }]);
  // preRoll -> start stinger -> 0.1 s -> voice -> 0.1 s -> end stinger -> tail -> postRoll
  assert.equal(one.startStingerOffset, 1);
  assert.ok(Math.abs(one.voiceStart - 1.4) < 1e-9);
  assert.ok(Math.abs(one.voiceEnd - 4.2) < 1e-9);
  assert.ok(Math.abs(one.endStingerOffset - 4.3) < 1e-9);
  assert.ok(Math.abs(one.total - (4.5 + 0.6 + 1.5)) < 1e-9);
  assert.ok(Math.abs(one.voices[0].txStart - 1.25) < 1e-9);

  const two = VFX.mixTimeline(scene, [
    { at: 0, dur: 2.8, tail: 0.05 },
    null, // a voice without audio takes no space
    { at: 2, dur: 3, tail: 1.2 },
  ]);
  assert.equal(two.voices[1], null);
  assert.equal(two.voices[0].voiceStart, 1);
  assert.equal(two.voices[2].voiceStart, 3);
  assert.equal(two.voices[2].voiceEnd, 6);
  assert.ok(Math.abs(two.total - (6 + 1.2 + 1.5)) < 1e-9, 'the mix ends when the last voice has rung out, plus the post-roll');

  const alone = VFX.mixTimeline(scene, [{ at: 0, dur: 3, tail: 0.5 }], { noBackground: true });
  assert.equal(alone.preRoll, 0);
  assert.equal(alone.voiceStart, 0);
  assert.equal(alone.total, 3.5);
  assert.equal(VFX.mixTimeline(scene, [null, null]).total, 0);
});

test('makeZip writes a valid stored .zip (local headers, central directory, CRC-32)', () => {
  assert.equal(VFX.crc32(new TextEncoder().encode('hello')), 0x3610a686);
  const files = [
    { name: 'voice-fx-mix.mp3', bytes: new Uint8Array([1, 2, 3, 4, 5]) },
    { name: 'voice-fx-mix-voice-2.wav', bytes: new Uint8Array(1000).map((_, i) => (i * 7) & 255) },
  ];
  const zip = Buffer.from(VFX.makeZip(files, new Date(2026, 10, 6, 12, 30, 10)));
  const eocd = zip.length - 22;
  assert.equal(zip.readUInt32LE(eocd), 0x06054b50);
  assert.equal(zip.readUInt16LE(eocd + 10), files.length);
  let cd = zip.readUInt32LE(eocd + 16);
  for (const f of files) {
    assert.equal(zip.readUInt32LE(cd), 0x02014b50);
    const nameLen = zip.readUInt16LE(cd + 28);
    const name = zip.toString('utf8', cd + 46, cd + 46 + nameLen);
    const local = zip.readUInt32LE(cd + 42);
    assert.equal(name, f.name);
    assert.equal(zip.readUInt32LE(local), 0x04034b50);
    assert.equal(zip.readUInt16LE(local + 8), 0, 'stored, no compression');
    const size = zip.readUInt32LE(local + 18);
    const lnameLen = zip.readUInt16LE(local + 26);
    const data = zip.subarray(local + 30 + lnameLen, local + 30 + lnameLen + size);
    assert.deepEqual(new Uint8Array(data), f.bytes);
    assert.equal(zip.readUInt32LE(local + 14), zlib.crc32(data));
    cd += 46 + nameLen;
  }
});

test('composeMix: a voice in a place of its own keeps its own room and background; master level stays shared', () => {
  const voices = [
    { slots: { character: null }, tweaks: {} },
    { slots: { character: null }, tweaks: { pitch: 2 }, place: { slots: { space: null, background: [P('scene-airport-taxiway'), null, null, null, null] }, tweaks: { bgVol: 0.6 } } },
  ];
  const shared = { slots: { space: P('small-room'), background: [P('scene-living-room'), P('sound-dog'), null, null, null] }, tweaks: { bgVol: 0.3, masterVol: 1.3 } };
  const [home, away] = VFX.composeMix(voices, shared, VFX.defaultParams());
  assert.equal(home.scene, 'living-room-tv');
  assert.equal(home.scene2, 'dog-barking');
  assert.equal(home.bgVol, 0.3);
  assert.equal(home.reverbType, P('small-room').params.reverbType);
  assert.equal(away.scene, P('scene-airport-taxiway').params.scene, 'its own background');
  assert.equal(away.scene2, 'none', 'none of the shared sounds');
  assert.equal(away.bgVol, 0.6, 'its own background tweaks');
  assert.equal(away.reverbType, 'none', 'not in the shared room');
  assert.deepEqual([home.masterVol, away.masterVol], [1.3, 1.3], 'master level is the same everywhere');
  assert.equal(away.pitch, 2);

  // The shared place is decided by its first voice, even when that is not voice 1
  const [a, b] = VFX.composeMix([
    { slots: { effect: P('mission-control') }, tweaks: {}, place: { slots: { space: null, background: null }, tweaks: {} } },
    { slots: {}, tweaks: {} },
  ], { slots: { space: null, background: null }, tweaks: {} }, VFX.defaultParams());
  assert.equal(a.scene, P('mission-control').params.scene, 'own place: Mission Control brings its hum into its own place');
  assert.equal(b.scene, 'none', 'the shared place does not get it');
});

test('session files: recordings round-trip as 16-bit PCM; anything else is rejected', () => {
  const x = new Float32Array(1000).map((_, i) => Math.sin(i / 7) * 0.8);
  const back = VFX.decodePcm16(VFX.encodePcm16(x));
  assert.equal(back.length, x.length);
  let worst = 0;
  for (let i = 0; i < x.length; i++) worst = Math.max(worst, Math.abs(back[i] - x[i]));
  assert.ok(worst < 1.01 / 32767, `16-bit precision (${worst})`);

  const text = VFX.sessionFileText({ kind: 'voice-fx-session', version: 1, name: 'Call', voices: [{ name: 'Me', audio: x, layers: { character: 'chipmunk' } }, { name: 'Caller', audio: null }], shared: {} });
  const s = VFX.parseSessionFile(text);
  assert.equal(s.name, 'Call');
  assert.equal(s.voices.length, 2);
  assert.ok(s.voices[0].audio instanceof Float32Array && s.voices[0].audio.length === 1000);
  assert.equal(s.voices[1].audio, null);
  assert.equal(s.voices[0].layers.character, 'chipmunk');
  assert.throws(() => VFX.parseSessionFile('{"version":1,"presets":[]}'), /Not a Voice FX session/);
  assert.throws(() => VFX.parseSessionFile('nonsense'), /Not a Voice FX session/);
});

test('a session file written in parts is the same bytes as one string; 16-bit storage round-trips', async () => {
  const a = new Float32Array(300001).map((_, i) => Math.sin(i / 7) * 0.5);
  const s = { kind: 'voice-fx-session', version: 1, name: 'x', voices: [{ name: 'A', audio: a }, { name: 'B', audio: null }, { name: 'C', audio: a.subarray(0, 5) }] };
  const text = VFX.sessionFileText(s);
  const blob = VFX.sessionFileBlob(s);
  assert.equal(await blob.text(), text);
  const back = VFX.parseSessionFile(text);
  assert.equal(back.voices[0].audio.length, a.length);
  assert.equal(back.voices[1].audio, null);
  assert.equal(back.voices[2].audio.length, 5);
  const stored = VFX.toStoredAudio(a);
  assert.ok(stored instanceof Int16Array);
  const f = VFX.fromStoredAudio(stored);
  for (const i of [0, 100, 299999]) assert.ok(Math.abs(f[i] - a[i]) <= 1 / 32767 + 1e-7, 'sample ' + i);
  assert.equal(VFX.fromStoredAudio(a), a, 'older sessions stored Float32: used as they are');
  assert.equal(VFX.toStoredAudio(null), null);
});

test('voice saturation stages have 12 dB of headroom: linear up to 4x full scale at 0, smooth above it', () => {
  const H = VFX.SHAPER_HEADROOM;
  assert.equal(H, 4);
  // What a shaper between the 1/H and H gains does to an input a (the WaveShaper interpolates its curve)
  const through = (curve, a) => {
    const u = Math.max(-1, Math.min(1, a / H));
    const pos = ((u + 1) / 2) * (curve.length - 1);
    const i = Math.min(curve.length - 2, Math.floor(pos));
    return H * (curve[i] + (curve[i + 1] - curve[i]) * (pos - i));
  };
  const flat = VFX.makeDriveCurve(0);
  for (const a of [-3.5, -1.58, -1, -0.2, 0, 0.3, 1, 1.98, 3.9]) {
    assert.ok(Math.abs(through(flat, a) - a) < 1e-4, 'drive 0 is clean at ' + a);
  }
  const effort0 = VFX.makeEffortCurve(0);
  assert.ok(Math.abs(through(effort0, 1.58) - 1.58) < 1e-4, 'no hard clip for a yelled syllable at 1.58');
  // Full drive saturates smoothly towards ~1 (tanh), never steps
  const hot = VFX.makeDriveCurve(1);
  let prev = -Infinity;
  for (let a = -4; a <= 4; a += 0.01) {
    const y = through(hot, a);
    assert.ok(y >= prev - 1e-6, 'monotonic');
    assert.ok(Math.abs(y) <= 1.0001, 'bounded');
    prev = y;
  }
});

test('voices fade in and out over a few milliseconds where they start and end', () => {
  assert.equal(VFX.withEdgeFades(null), null);
  const pts = VFX.withEdgeFades(null, 2, 5);
  assert.deepEqual(pts.map((p) => p[1]), [0, 1, 1, 0]);
  assert.equal(pts[0][0], 2);
  assert.ok(pts[1][0] > 2 && pts[1][0] < 2.02);
  assert.equal(pts[3][0], 5);
  // A segment's crossfade points stay, the voice's own start fade is added in time order
  const seg = VFX.withEdgeFades([[3.985, 1], [4.015, 0]], 1, null);
  assert.deepEqual(seg.map((p) => p[0]).slice(0, 2), [1, 1 + (pts[1][0] - 2)]);
  for (let i = 1; i < seg.length; i++) assert.ok(seg[i][0] >= seg[i - 1][0]);
  // A very short voice: the fade-out never starts before the fade-in ends
  const tiny = VFX.withEdgeFades(null, 0, 0.01);
  for (let i = 1; i < tiny.length; i++) assert.ok(tiny[i][0] >= tiny[i - 1][0]);
});
