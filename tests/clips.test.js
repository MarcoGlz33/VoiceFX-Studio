'use strict';

// Clips: a voice edited on the timeline (split, trimmed at either edge, moved, copied, deleted). A clip plays a
// stretch of the voice's rendered output, so edits need no new render; a split that is not moved sounds the same.

const test = require('node:test');
const assert = require('node:assert/strict');

require('../src/js/dsp.js');
require('../src/js/scenes.js');
require('../src/js/worker.js');
require('../src/js/presets.js');
require('../src/js/engine.js');

const { VFX } = globalThis;
const SR = 44100;

function vowel(sec) {
  const n = Math.round(sec * SR);
  const out = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const f0 = 130 + 25 * Math.sin((2 * Math.PI * i) / SR / 1.3);
    ph += f0 / SR;
    let s = 0;
    for (let h = 1; h * f0 < 4500; h++) s += ((1 / (1 + ((h * f0 - 650) / 180) ** 2) + 0.05) / h) * Math.sin(2 * Math.PI * h * ph);
    out[i] = s * 0.12 * Math.min(1, i / 2000, (n - i) / 2000);
  }
  return out;
}

async function voiceOf(sec, params) {
  const eng = VFX.Engine.create({});
  await eng.setVoiceAudio(0, vowel(sec));
  if (params) await eng.setMixParams([{ params: Object.assign(VFX.defaultParams(), params), segments: null }]);
  return eng;
}
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= (tol || 1e-6), `${msg || ''}: ${a} vs ${b}`);

test('a voice is one clip until it is edited; a split cuts it in two without moving or changing anything', async () => {
  const eng = await voiceOf(2);
  assert.deepEqual(eng.getClips(0), [{ from: 0, to: 2, at: 0 }]);
  assert.equal(eng.getVoice(0).edited, false);
  const vt = eng.getTimeline().voices[0];
  const span = vt.voiceDur;
  const list = eng.splitClips(0, vt.voiceStart + 0.8);
  assert.equal(list.length, 2);
  near(list[0].to, 0.8, 1e-3, 'cut where the playhead is');
  assert.equal(list[1].from, list[0].to, 'the second part goes on where the first ends');
  near(list[1].at, list[0].at + 0.8, 1e-3, 'and starts there on the timeline');
  assert.equal(await eng.setClips(0, list), true);
  assert.equal(eng.getVoice(0).edited, true);
  near(eng.getTimeline().voices[0].voiceDur, span, 1e-6, 'same length');
  // Played as one piece: the two halves join (same audio, same place), so a split sounds exactly as before
  const pieces = eng._clipPieces(0);
  assert.equal(pieces.length, 1);
  assert.equal(pieces[0].core, eng.getVoice(0).processed.length);
  // No clip at the playhead (before the voice), or too close to a clip's edge: nothing to split
  assert.equal(eng.splitClips(0, vt.voiceStart - 0.5), null);
  assert.equal(eng.splitClips(0, vt.voiceStart + 0.005), null, 'too close to the edge');
});

test('clips move, trim, copy and delete on their own; the voice lasts to the end of its last clip', async () => {
  const eng = await voiceOf(2);
  const vt0 = eng.getTimeline().voices[0];
  await eng.setClips(0, eng.splitClips(0, vt0.voiceStart + 1));
  // Move the second half 1.5 s later: a 1.5 s gap, two pieces fading on their own
  let list = eng.getClips(0);
  list[1].at += 1.5;
  await eng.setClips(0, list);
  near(eng.getTimeline().voices[0].voiceDur, 3.5, 1e-3, 'span');
  const pieces = eng._clipPieces(0);
  assert.equal(pieces.length, 2);
  assert.deepEqual(pieces.map((p) => [p.gapBefore, p.gapAfter]), [[true, true], [true, true]]);
  near(pieces[1].pos / SR, 2.5, 1e-3, 'the moved half plays 2.5 s after the voice starts');
  // Trim the first clip's end to 0.6 s: the audio stays, the clip stops earlier
  const vt = eng.getTimeline().voices[0];
  list = eng.trimClips(0, 0, 'end', vt.voiceStart + 0.6);
  near(list[0].to, 0.6, 1e-3, 'end trimmed');
  near(list[0].at, 0, 1e-9, 'start unchanged');
  await eng.setClips(0, list);
  // ...and its start to 0.2 s: it starts later on the timeline by just as much (the audio does not slide)
  const vt2 = eng.getTimeline().voices[0];
  list = eng.trimClips(0, 0, 'start', vt2.voiceStart + 0.2);
  near(list[0].from, 0.2, 1e-3, 'start trimmed');
  near(list[0].at, 0.2, 1e-3, 'and the clip starts 0.2 s later');
  await eng.setClips(0, list);
  near(eng.getVoice(0).at, 0.2, 1e-3, 'the voice starts with its first clip');
  // Copy the moved half to 5 s; delete the first clip
  list = eng.getClips(0);
  list.push(Object.assign({}, list[1], { at: 5 }));
  list.splice(0, 1);
  await eng.setClips(0, list);
  assert.deepEqual(eng.getClips(0).map((c) => [c.from, c.to, Math.round(c.at * 1000) / 1000]), [[1, 2, 2.5], [1, 2, 5]]);
  near(eng.getTimeline().voices[0].voiceDur, 3.5, 1e-3, 'from 2.5 s to the end of the copy at 6 s');
  // Nothing left is refused; null is one clip again
  assert.equal(await eng.setClips(0, []), false);
  await eng.setClips(0, null);
  assert.equal(eng.getVoice(0).edited, false);
  assert.deepEqual(eng.getClips(0), [{ from: 0, to: 2, at: 2.5 }], 'one clip again, where the first clip was');
});

test('clips follow the talking speed, and the timeline maps to the recording through them', async () => {
  const eng = await voiceOf(2, { speed: 1.25 });
  const vt = eng.getTimeline().voices[0];
  near(vt.voiceDur, 1.6, 0.01, 'a faster voice is shorter');
  await eng.setClips(0, eng.splitClips(0, vt.voiceStart + 0.8));
  const list = eng.getClips(0);
  near(list[0].to, 1.0, 0.01, '0.8 s of a 1.25x voice is 1 s of the recording');
  list[1].at += 1;
  await eng.setClips(0, list);
  const vt2 = eng.getTimeline().voices[0];
  near(vt2.voiceDur, 2.6, 0.01, 'span with the 1 s gap');
  // A second of the recording and the timeline second that plays it, both ways
  for (const sec of [0.3, 1.4]) {
    const t = eng.voiceToTimeline(0, sec);
    near(eng.timelineToVoice(0, t), sec, 1e-3, 'round trip');
  }
  near(eng.voiceToTimeline(0, 1.4) - vt2.voiceStart, 1 + 1.4 / 1.25, 0.01, 'the moved half is 1 s later');
  near(eng.timelineToVoice(0, vt2.voiceStart + 1.3), 1.0, 1e-3, 'in the gap: the nearest clip edge');
});

test('part-time layers and clips: each clip plays the pieces it covers, with their own settings', async () => {
  const eng = VFX.Engine.create({});
  await eng.setVoiceAudio(0, vowel(3));
  const plain = VFX.defaultParams();
  const radio = Object.assign(VFX.defaultParams(), { lowCut: 500, highCut: 3000 });
  await eng.setMixParams([{ params: plain, segments: [{ from: 0, to: 1, params: plain }, { from: 1, to: 2, params: radio }, { from: 2, to: Infinity, params: plain }] }]);
  const vt = eng.getTimeline().voices[0];
  // Split inside the radio piece and move the second half 2 s on
  await eng.setClips(0, eng.splitClips(0, vt.voiceStart + 1.5));
  const list = eng.getClips(0);
  list[1].at += 2;
  await eng.setClips(0, list);
  const pieces = eng._clipPieces(0);
  assert.deepEqual(pieces.map((p) => [p.seg, p.params.lowCut]), [[0, 20], [1, 500], [1, 500], [2, 20]], 'plain, radio | radio, plain');
  assert.deepEqual(pieces.map((p) => [p.gapBefore, p.gapAfter]), [[true, false], [false, true], [true, false], [false, true]]);
  // Inside a clip, two pieces of one render (the radio is a live filter) crossfade as the same signal, as they do
  // without clips; after the gap, the moved half starts on its own
  assert.deepEqual(pieces.map((p) => p.sameAsPrev), [false, true, false, true]);
});

test('clips come back with undo, a duplicated voice and a session; a new trim is one clip again', async () => {
  const eng = await voiceOf(2);
  const vt = eng.getTimeline().voices[0];
  const before = eng.captureVoices();
  await eng.setClips(0, eng.splitClips(0, vt.voiceStart + 1));
  const edited = eng.getClips(0);
  const after = eng.captureVoices();
  await eng.restoreCaptured(before);
  assert.equal(eng.getVoice(0).edited, false, 'undo');
  await eng.restoreCaptured(after);
  assert.deepEqual(eng.getClips(0), edited, 'redo');
  // Moving the voice moves its clips
  await eng.setVoiceStart(0, 2);
  assert.deepEqual(eng.getClips(0).map((c) => c.at), [2, 3]);
  // A copy of the voice has its own clips
  await eng.duplicateVoice(0);
  const l1 = eng.getClips(1);
  l1[1].at = 9;
  await eng.setClips(1, l1);
  assert.deepEqual(eng.getClips(0).map((c) => c.at), [2, 3], 'the original keeps its clips');
  // A session's clips: cleaned (inside the recording, at least 20 ms, in time order)
  await eng.restoreVoices([{ audio: vowel(2), at: 1, clips: [{ from: 1, to: 1.5, at: 4 }, { from: 0, to: 0.005, at: 0 }, { from: -1, to: 0.5, at: 1 }, { from: 1.8, to: 9, at: 2 }] }]);
  assert.deepEqual(eng.getClips(0), [{ from: 0, to: 0.5, at: 1 }, { from: 1.8, to: 2, at: 2 }, { from: 1, to: 1.5, at: 4 }]);
  assert.equal(eng.getVoice(0).at, 1);
  // A new trim: the clips were seconds of the old trimmed recording, so it is one clip again
  await eng.setTrim(0.2, 1.8);
  assert.equal(eng.getVoice(0).edited, false);
});
