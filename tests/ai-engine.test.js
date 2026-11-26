'use strict';

// The engine's side of the AI edition: transcripts that go with a recording, a cleaned-up recording in place of the
// voice's own, and ripple cuts (words deleted from a transcript close up the voice).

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
    ph += 140 / SR;
    out[i] = 0.1 * Math.sin(2 * Math.PI * ph) * Math.min(1, i / 2000, (n - i) / 2000);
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
const span = (list) => list.reduce((s, c) => s + (c.to - c.from), 0);

test('a ripple cut takes a stretch out and closes the gap; several at once; nothing left is refused', async () => {
  const eng = await voiceOf(3);
  let list = eng.rippleCut(0, [{ from: 1, to: 1.5 }]);
  assert.deepEqual(list.map((c) => [c.from, c.to, c.at]), [[0, 1, 0], [1.5, 3, 1]]);
  await eng.setClips(0, list);
  near(eng.getTimeline().voices[0].voiceDur, 2.5, 1e-3, 'shorter by the cut');
  // two more cuts, given in any order: each closes up
  list = eng.rippleCut(0, [{ from: 0.2, to: 0.4 }, { from: 2, to: 2.3 }]);
  near(span(list), 2.0, 1e-9, 'what is left');
  for (let k = 1; k < list.length; k++) near(list[k].at, list[k - 1].at + (list[k - 1].to - list[k - 1].from), 1e-6, 'back to back');
  assert.equal(eng.rippleCut(0, [{ from: 0, to: 3 }]), null);
});

test('a ripple cut follows the talking speed and cuts every copy of the stretch', async () => {
  const eng = await voiceOf(2, { speed: 1.25 });
  const list = eng.rippleCut(0, [{ from: 0.5, to: 1 }]);
  near(list[1].at, 0.5 / 1.25, 0.01, 'the rest starts where the cut began, in timeline seconds');
  // a copy of the first second at 5 s: the cut takes the stretch out of both
  const eng2 = await voiceOf(2);
  const two = eng2.getClips(0).concat([{ from: 0, to: 1, at: 5 }]);
  await eng2.setClips(0, two);
  const cut = eng2.rippleCut(0, [{ from: 0.25, to: 0.5 }]);
  const copies = cut.filter((c) => c.at >= 4);
  assert.deepEqual(copies.map((c) => [c.from, c.to]), [[0, 0.25], [0.5, 1]]);
  near(copies[1].at - copies[0].at, 0.25, 1e-6, 'the copy closes up too');
  near(cut.find((c) => c.at < 4 && c.from === 0.5).at, 0.25, 1e-6);
});

test('transcripts go with the recording: kept by a cleaned-up recording, undo, copies and sessions; dropped by a new one', async () => {
  const eng = await voiceOf(2);
  const words = [{ text: ' world', start: 1, end: 1.4, prob: 0.9 }, { text: ' Hello', start: 0.2, end: 0.6, prob: 0.95 }, { text: '', start: 0, end: 1 }, { text: ' x', start: 9, end: 9.5 }];
  assert.equal(eng.setTranscript(0, { language: 'en', model: 'whisper', words: words }), true);
  assert.deepEqual(eng.getVoice(0).transcript.words.map((w) => w.text), [' Hello', ' world'], 'in time order, empty and outside words dropped');
  // trimmed and split: a cleaned recording of the same length keeps all of it
  await eng.setClips(0, eng.splitClips(0, eng.getTimeline().voices[0].voiceStart + 1));
  const before = eng.getVoice(0);
  const cleaned = Float32Array.from(before.raw, (x) => x * 0.5);
  assert.equal(await eng.replaceRecording(0, cleaned), true);
  const after = eng.getVoice(0);
  assert.equal(after.raw, cleaned);
  assert.notEqual(after.version, before.version);
  assert.equal(after.clips.length, 2);
  assert.equal(after.transcript.words.length, 2);
  assert.equal(await eng.replaceRecording(0, new Float32Array(10)), false, 'a different length is refused');
  // undo / redo
  const cap = eng.captureVoices();
  eng.setTranscript(0, null);
  assert.equal(eng.getVoice(0).transcript, null);
  await eng.restoreCaptured(cap);
  assert.equal(eng.getVoice(0).transcript.words.length, 2);
  // a copy of the voice has it too; a session brings it back
  await eng.duplicateVoice(0);
  assert.equal(eng.getVoice(1).transcript.words[0].text, ' Hello');
  await eng.restoreVoices([{ audio: vowel(2), transcript: { language: 'en', words: [{ text: ' Hi', start: 0.1, end: 0.3 }] } }]);
  assert.deepEqual(eng.getVoice(0).transcript.words.map((w) => [w.text, w.prob]), [[' Hi', 0]]);
  // a new recording: no transcript
  await eng.setVoiceAudio(0, vowel(1));
  assert.equal(eng.getVoice(0).transcript, null);
});
