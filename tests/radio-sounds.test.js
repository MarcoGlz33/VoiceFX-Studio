'use strict';

// Radio & alerts background sounds (scenes.js): emergency alert tones, a weather radio, dispatch chatter bleeding in.
// Measured, not listened to: the alert's data bursts and two-tone signal sit where they should, at their
// frequencies; the weather radio is a continuous voice with a syllable rhythm and its 1050 Hz warning tone; the
// dispatch calls come and go, muffled, as often as set.

const test = require('node:test');
const assert = require('node:assert/strict');

require('../src/js/dsp.js');
require('../src/js/scenes.js');

const { DSP, SC } = globalThis.VFX;
const sr = DSP.SR;

// Share of the energy between lo and hi Hz in the 16384 samples (0.37 s) from `startSec` (Hann window)
function bandShare(x, startSec, lo, hi) {
  const N = 16384;
  const a = Math.round(startSec * sr);
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  for (let i = 0; i < N; i++) re[i] = (x[a + i] || 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
  DSP.fft(re, im);
  let tot = 0;
  let band = 0;
  for (let k = 1; k < N / 2; k++) {
    const p = re[k] * re[k] + im[k] * im[k];
    const f = (k * sr) / N;
    tot += p;
    if (f >= lo && f <= hi) band += p;
  }
  return band / Math.max(1e-30, tot);
}
// RMS of 50 ms frames
function frames(x, ms) {
  const n = Math.round(((ms || 50) / 1000) * sr);
  const out = [];
  for (let i = 0; i + n <= x.length; i += n) {
    let s = 0;
    for (let k = 0; k < n; k++) s += x[i + k] * x[i + k];
    out.push(Math.sqrt(s / n));
  }
  return out;
}
const rmsOf = (x, a, b) => { const i0 = Math.round(a * sr); const i1 = Math.round(b * sr); let s = 0; for (let i = i0; i < i1; i++) s += x[i] * x[i]; return Math.sqrt(s / (i1 - i0)); };

test('Emergency alert tones: three data bursts, the 853 + 960 Hz attention signal, quiet, then the end bursts', () => {
  const [x] = SC.renderScene('alert-tones', sr, 30, 3);
  // header bursts from 0.4 s: frequency-shift keying between 1562.5 and 2083.3 Hz
  assert.ok(bandShare(x, 0.45, 1450, 2200) > 0.8, 'data burst tones');
  // the attention signal: 6.07 .. 14.07 s, both tones
  assert.ok(bandShare(x, 9, 820, 1000) > 0.85, 'two-tone attention signal');
  assert.ok(bandShare(x, 9, 835, 870) > 0.3 && bandShare(x, 9, 945, 975) > 0.3, '853 and 960 Hz, both');
  // quiet where the message would be, the end bursts in the last 3.5 s
  assert.ok(rmsOf(x, 17, 25) < 0.01 * rmsOf(x, 8, 12), 'quiet after the tones');
  assert.ok(bandShare(x, 26.45, 1450, 2200) > 0.7, 'end-of-message bursts at the end');
  // Alert every 25 s: it comes round again (two attention signals or more in 70 s)
  const [y] = SC.renderScene('alert-tones', sr, 70, 3, { repeat: 25 });
  let runs = 0;
  let inRun = false;
  for (let t = 0; t + 0.4 < 70; t += 0.5) {
    const on = rmsOf(y, t, t + 0.4) > 0.02 && bandShare(y, t, 820, 1000) > 0.8;
    if (on && !inRun) runs++;
    inRun = on;
  }
  assert.ok(runs >= 2, `attention signals in 70 s: ${runs}`);
  // A short sound (a line or two of speech): one burst, then the attention signal straight away
  const [s] = SC.renderScene('alert-tones', sr, 6, 3);
  assert.ok(bandShare(s, 0.3, 1450, 2200) > 0.8, 'one data burst first');
  assert.ok(bandShare(s, 2.5, 820, 1000) > 0.85, 'then the two tones');
});

test('Weather radio: a continuous computer voice with a syllable rhythm, the 1050 Hz warning tone when set', () => {
  const [x] = SC.renderScene('weather-radio', sr, 40, 5, { alarm: 20 });
  // the first warning tone starts between 4.8 and 7.2 s and lasts 5 s
  assert.ok(bandShare(x, 7.4, 1000, 1100) > 0.7, 'the 1050 Hz warning tone');
  const [quiet] = SC.renderScene('weather-radio', sr, 40, 5, { alarm: 0 });
  assert.ok(bandShare(quiet, 7.4, 1000, 1100) < 0.2, 'no tone when it is off');
  // a radio voice: speech band, never silent (hiss between phrases)
  assert.ok(bandShare(x, 2, 250, 3500) > 0.9, 'speech band');
  const f = frames(quiet);
  const max = Math.max(...f);
  assert.ok(f.filter((v) => v < max * 0.01).length / f.length < 0.05, 'continuous');
  // syllables: the loudness envelope pulses at about 3-7 times a second
  const env = frames(quiet.subarray(Math.round(0.2 * sr), Math.round(20.7 * sr)), 10);
  const N = 4096;
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  const mean = env.reduce((a, b) => a + b, 0) / env.length;
  for (let i = 0; i < env.length && i < N; i++) re[i] = env[i] - mean;
  DSP.fft(re, im);
  let best = 0;
  let bestP = 0;
  for (let k = 1; k < N / 2; k++) {
    const hz = (k * 100) / N;
    if (hz < 1.5 || hz > 10) continue;
    const p = re[k] * re[k] + im[k] * im[k];
    if (p > bestP) { bestP = p; best = hz; }
  }
  assert.ok(best >= 2.5 && best <= 7, `syllable rhythm at ${best.toFixed(2)} Hz`);
});

test('Dispatch chatter: calls that come and go, muffled through the wall, as many as set', () => {
  const [x] = SC.renderScene('dispatch-chatter', sr, 60, 9);
  const f = frames(x);
  const max = Math.max(...f);
  assert.ok(f.filter((v) => v < max * 0.01).length / f.length > 0.3, 'silence between calls');
  // through the wall: hardly anything above 3 kHz where a call is loudest
  const loud = f.indexOf(max) * 0.05;
  assert.ok(bandShare(x, Math.max(0, loud - 0.1), 3000, 9000) < 0.05, 'muffled');
  assert.ok(bandShare(x, Math.max(0, loud - 0.1), 300, 2500) > 0.8, 'radio voice band');
  // more calls a minute: more transmissions
  const transmissions = (calls) => {
    const [y] = SC.renderScene('dispatch-chatter', sr, 90, 4, { calls: calls });
    const g = frames(y);
    const top = Math.max(...g);
    let n = 0;
    let quietFor = 99;
    for (const v of g) {
      if (v > top * 0.05) {
        if (quietFor >= 5) n++;
        quietFor = 0;
      } else {
        quietFor++;
      }
    }
    return n;
  };
  const few = transmissions(3);
  const many = transmissions(30);
  assert.ok(many >= 2 * few && many > 20, `transmissions in 90 s: ${few} at 3 a minute, ${many} at 30`);
});

test('Radio & alerts sounds list their settings, and the same settings make the same sound', () => {
  const byId = Object.fromEntries(SC.SCENES.map((s) => [s.id, s]));
  assert.deepEqual(byId['alert-tones'].controls, ['repeat']);
  assert.deepEqual(byId['weather-radio'].controls, ['alarm']);
  assert.deepEqual(byId['dispatch-chatter'].controls, ['calls']);
  for (const id of ['alert-tones', 'weather-radio', 'dispatch-chatter']) {
    const a = SC.renderScene(id, sr, 5, 11)[0];
    const b = SC.renderScene(id, sr, 5, 11, {})[0];
    assert.deepEqual(Array.from(a.subarray(0, 2000)), Array.from(b.subarray(0, 2000)), id + ': defaults');
  }
});
