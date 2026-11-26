'use strict';

// Time ranges: a voice's Character / Expression / Effect can cover only part of the voice. The voice is cut at
// the range edges into segments with their own parameters, rendered separately and crossfaded.

const test = require('node:test');
const assert = require('node:assert/strict');

require('../src/js/dsp.js');
require('../src/js/scenes.js');
require('../src/js/worker.js');
require('../src/js/presets.js');
require('../src/js/engine.js');

const { VFX } = globalThis;
const P = (id) => VFX.findPreset(id);
const SR = 44100;
const empty = { slots: { space: null, background: null }, tweaks: {} };

function vowel(sec) {
  const n = Math.round(sec * SR);
  const out = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const f0 = 130 + 25 * Math.sin((2 * Math.PI * i) / SR / 1.3);
    ph += f0 / SR;
    let s = 0;
    for (let h = 1; h * f0 < 4500; h++) {
      const f = h * f0;
      s += ((1 / (1 + ((f - 650) / 180) ** 2) + 0.6 / (1 + ((f - 1100) / 220) ** 2) + 0.05) / h) * Math.sin(2 * Math.PI * h * ph);
    }
    out[i] = s * 0.12 * Math.min(1, i / 2000, (n - i) / 2000);
  }
  return out;
}

test('voiceSegments cuts a voice at its range edges; each piece has the layers active there', () => {
  assert.equal(VFX.voiceSegments({ slots: { expression: P('expr-yelling') }, tweaks: {} }, empty, VFX.defaultParams()), null, 'no range = one piece');
  const voice = {
    slots: { character: P('chipmunk'), expression: P('expr-yelling'), effect: null },
    tweaks: { pitch: 2, exPitch: 5 },
    ranges: { expression: { from: 1, to: 2 } },
  };
  const segs = VFX.voiceSegments(voice, empty, VFX.defaultParams());
  assert.deepEqual(segs.map((s) => [s.from, s.to]), [[0, 1], [1, 2], [2, Infinity]]);
  assert.deepEqual(segs.map((s) => s.params.pitch), [2, 2, 2], 'whole-voice layers and their tweaks apply everywhere');
  assert.deepEqual(segs.map((s) => s.params.exPitch), [0, 5, 0], 'a part-time layer and its tweaks only inside its range');
  assert.deepEqual(segs.map((s) => s.params.effort), [0, P('expr-yelling').params.effort, 0]);

  // Two overlapping ranges -> five pieces
  const two = VFX.voiceSegments({
    slots: { expression: P('expr-sad'), effect: P('walkie-talkie') },
    tweaks: {},
    ranges: { expression: { from: 1, to: 3 }, effect: { from: 2, to: 4 } },
  }, empty, VFX.defaultParams());
  assert.deepEqual(two.map((s) => [s.from, s.to]), [[0, 1], [1, 2], [2, 3], [3, 4], [4, Infinity]]);
  const lowCut = P('walkie-talkie').params.lowCut;
  assert.deepEqual(two.map((s) => [s.params.intonation, s.params.lowCut]), [[1, 20], [0.5, 20], [0.5, lowCut], [1, lowCut], [1, 20]]);
});

test('a part-time layer of the first voice brings no background sounds into the scene', () => {
  const v = { slots: { effect: P('mission-control') }, tweaks: {}, ranges: {} };
  assert.equal(VFX.composeMix([v], empty, VFX.defaultParams())[0].scene, P('mission-control').params.scene);
  v.ranges.effect = { from: 1, to: 2 };
  const [p] = VFX.composeMix([v], empty, VFX.defaultParams());
  assert.equal(p.scene, 'none', 'ranged: no command-center hum for the whole mix');
  assert.equal(p.lowCut, P('mission-control').params.lowCut, 'the voice view still shows the layer');
});

test('engine renders segments: untouched before the range, different inside, timeline mapping both ways', async () => {
  const eng = VFX.Engine.create({});
  const x = vowel(3);
  await eng.setVoiceAudio(0, x);
  const plain = VFX.defaultParams();
  const yell = VFX.composeLayers({ expression: 'expr-yelling' }, {}, VFX.defaultParams());
  await eng.setMixParams([{
    params: yell,
    segments: [{ from: 0, to: 1, params: plain }, { from: 1, to: 2, params: yell }, { from: 2, to: Infinity, params: plain }],
  }]);
  const v = eng.getVoice(0);
  assert.deepEqual(v.segments, [{ from: 0, to: 1 }, { from: 1, to: 2 }, { from: 2, to: 3 }]);
  const expected = 1 + 1 / yell.pace + 1;
  assert.ok(Math.abs(v.processed.length / SR - expected) < 0.01, `length ${v.processed.length / SR} vs ${expected}`);

  // Before the crossfade the voice is exactly the recording (no layers there); inside the range it changed
  const edge = Math.round((1 - 0.02) * SR);
  let same = 0;
  for (let i = 0; i < edge; i++) same = Math.max(same, Math.abs(v.processed[i] - x[i]));
  assert.ok(same < 1e-6, `untouched before the range (max difference ${same})`);
  let diff = 0;
  for (let i = Math.round(1.2 * SR); i < Math.round(1.8 * SR); i++) diff += (v.processed[i] - x[i]) ** 2;
  assert.ok(Math.sqrt(diff / (0.6 * SR)) > 0.01, 'different inside the range');

  // Recording second <-> timeline second (no background, so the voice starts at 0)
  for (const sec of [0.5, 1.5, 2.5]) {
    const t = eng.voiceToTimeline(0, sec);
    assert.ok(Math.abs(eng.timelineToVoice(0, t) - sec) < 1e-3, `round trip at ${sec}`);
  }
  assert.ok(Math.abs(eng.voiceToTimeline(0, 2) - (1 + 1 / yell.pace)) < 1e-3, 'the faster range ends earlier on the timeline');

  // Back to one piece
  await eng.setMixParams([{ params: plain, segments: null }]);
  assert.equal(eng.getVoice(0).segments, null);
  assert.equal(eng.getVoice(0).processed.length, x.length);
});

test('engine: a voice in a place of its own adds its own bed after it, without a shared pre-roll', async () => {
  const eng = VFX.Engine.create({});
  await eng.setVoiceAudio(0, vowel(1.5));
  const shared = VFX.composeLayers({ background: ['scene-rain'] }, {}, VFX.defaultParams());
  await eng.setMixParams([{ params: shared, segments: null, ownPlace: false }]);
  assert.equal(eng.getTimeline().preRoll, shared.preRoll, 'shared background: pre-roll before the voice');

  const own = VFX.composeLayers({ background: ['scene-airport-taxiway'] }, { postRoll: 2 }, VFX.defaultParams());
  await eng.setMixParams([{ params: own, segments: null, ownPlace: true }]);
  const tl = eng.getTimeline();
  assert.equal(tl.preRoll, 0, 'nobody in the shared place: no shared pre-roll');
  assert.equal(tl.voices[0].ownPostRoll, 2);
  assert.ok(Math.abs(tl.total - (tl.voices[0].blockEnd + 2)) < 1e-6, 'the own bed rings on for its post-roll');
  assert.equal(eng.getVoice(0).ownPlace, true);
});

test('engine: duplicateVoice does not alias segment piece parameters back to the original voice', async () => {
  const eng = VFX.Engine.create({});
  await eng.setVoiceAudio(0, vowel(2));
  const plain = VFX.defaultParams();
  const yell = VFX.composeLayers({ expression: 'expr-yelling' }, {}, VFX.defaultParams());
  const segs0 = [{ from: 0, to: 1, params: plain }, { from: 1, to: 2, params: yell }];
  await eng.setMixParams([{ params: yell, segments: segs0, ownPlace: false }]);
  const tailBefore = eng.getTimeline().voices[0].tail;

  await eng.duplicateVoice(0);
  const echoPlain = Object.assign({}, plain, { echoMix: 0.6, echoTime: 0.4, echoFeedback: 0.6 });
  const echoYell = Object.assign({}, yell, { echoMix: 0.6, echoTime: 0.4, echoFeedback: 0.6 });
  const segs1 = [{ from: 0, to: 1, params: echoPlain }, { from: 1, to: 2, params: echoYell }];
  await eng.setMixParams([
    { params: yell, segments: segs0, ownPlace: false },
    { params: echoYell, segments: segs1, ownPlace: true },
  ]);
  assert.equal(eng.getTimeline().voices[0].tail, tailBefore, 'Voice 0 segment params must not be mutated by Voice 1');
});

test('engine: a slow in-flight worker render is ignored after setMixParams returns a voice to its cached key', async () => {
  const eng = VFX.Engine.create({});
  const x = vowel(1);
  await eng.setVoiceAudio(0, x);
  const dry = new Float32Array(eng.getVoice(0).processed);

  const origCall = VFX.call;
  let resolveSlow = null;
  VFX.call = function (type, payload, onProg, opts) {
    if (type === 'voice' && payload.params && payload.params.pitch === 9) {
      return new Promise((r) => {
        resolveSlow = () => r(new Float32Array(x.length).fill(0.77));
      });
    }
    return origCall.call(VFX, type, payload, onProg, opts);
  };
  try {
    const pSlow = eng.setMixParams([Object.assign(VFX.defaultParams(), { pitch: 9 })]);
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(typeof resolveSlow, 'function', 'the pitch 9 render is in flight');
    await eng.setMixParams([VFX.defaultParams()]);
    resolveSlow();
    await pSlow;
    assert.equal(eng.getVoice(0).processed[100], dry[100], 'stale in-flight worker render overwrote reverted voice');
  } finally {
    VFX.call = origCall;
  }
});
