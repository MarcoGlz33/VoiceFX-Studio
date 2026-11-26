'use strict';

// The start-up browser check (VFX.browserProblems): what a browser lacks for the app, fatal or partial, and
// whether it is Chrome / Edge (the browsers the app is made and tested for).

const test = require('node:test');
const assert = require('node:assert/strict');

require('../src/js/dsp.js');
require('../src/js/scenes.js');
require('../src/js/presets.js');
require('../src/js/engine.js');
require('../src/js/app.js'); // no document: only the helpers load

const { VFX } = globalThis;

function chromeLike(overrides) {
  const fn = function () {};
  return Object.assign({
    AudioContext: fn,
    OfflineAudioContext: fn,
    Worker: fn,
    Blob: fn,
    URL: { createObjectURL: fn },
    AudioWorkletNode: fn,
    indexedDB: {},
    MediaRecorder: fn,
    navigator: {
      mediaDevices: { getUserMedia: fn },
      userAgentData: { brands: [{ brand: 'Chromium' }, { brand: 'Microsoft Edge' }] },
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36 Edg/130.0',
    },
  }, overrides || {});
}

test('browser check: Chrome / Edge with everything has no problems', () => {
  assert.deepEqual(VFX.browserProblems(chromeLike()), { fatal: [], partial: [], chromium: true });
});

test('browser check: what is missing is fatal (nothing works) or partial (one part does not)', () => {
  const noAudio = VFX.browserProblems(chromeLike({ AudioContext: undefined, OfflineAudioContext: undefined }));
  assert.deepEqual(noAudio.fatal, ['Web Audio', 'offline rendering']);
  assert.deepEqual(VFX.browserProblems(chromeLike({ Worker: undefined })).fatal, ['background workers']);
  const old = VFX.browserProblems(chromeLike({ AudioWorkletNode: undefined, indexedDB: undefined, MediaRecorder: undefined }));
  assert.deepEqual(old.fatal, []);
  assert.equal(old.partial.length, 3);
  // A prefixed Web Audio still counts
  assert.deepEqual(VFX.browserProblems(chromeLike({ AudioContext: undefined, webkitAudioContext: function () {} })).fatal, []);
});

test('browser check: Firefox or Safari with every feature is not Chrome / Edge (a soft note only)', () => {
  const firefox = VFX.browserProblems(chromeLike({ navigator: { mediaDevices: { getUserMedia: function () {} }, userAgent: 'Mozilla/5.0 (Windows NT 10.0; rv:131.0) Gecko/20100101 Firefox/131.0' } }));
  assert.deepEqual([firefox.fatal, firefox.partial, firefox.chromium], [[], [], false]);
  const chromeUa = VFX.browserProblems(chromeLike({ navigator: { mediaDevices: { getUserMedia: function () {} }, userAgent: 'Mozilla/5.0 AppleWebKit/537.36 Chrome/120.0 Safari/537.36' } }));
  assert.equal(chromeUa.chromium, true, 'the user agent string when there is no userAgentData');
  assert.deepEqual(VFX.browserProblems(undefined).fatal, ['Web Audio', 'offline rendering', 'background workers']);
});

// Save to: a folder the user picked (File System Access API). A stand-in folder records what is written.
function standInFolder(perm, failWrite, written) {
  return {
    kind: 'directory',
    name: 'Exports',
    queryPermission: async () => perm.state,
    requestPermission: async () => {
      perm.asked++;
      perm.state = perm.answer;
      return perm.state;
    },
    getFileHandle: async (name, opts) => {
      assert.deepEqual(opts, { create: true });
      return {
        createWritable: async () => {
          const parts = [];
          return {
            write: async (b) => {
              if (failWrite) throw new Error('disk full');
              parts.push(b);
            },
            abort: async () => { written.push({ name, aborted: true }); },
            close: async () => { written.push({ name, text: parts.join('') }); },
          };
        },
      };
    },
  };
}

test('save to a folder: writes the file, asks for permission only when it may, gives up cleanly', async () => {
  const written = [];
  const ok = { state: 'granted', asked: 0 };
  assert.equal(await VFX.folderPermission(standInFolder(ok, false, written), true), 'granted');
  await VFX.writeToFolder(standInFolder(ok, false, written), 'mix.mp3', 'abc');
  assert.deepEqual(written.pop(), { name: 'mix.mp3', text: 'abc' });
  assert.equal(ok.asked, 0, 'no question when the folder is already allowed');

  // The browser wants to ask again (a new visit): only when the caller may ask (a click still counts)
  const later = { state: 'prompt', asked: 0, answer: 'granted' };
  assert.equal(await VFX.folderPermission(standInFolder(later, false, written), false), 'prompt');
  assert.equal(later.asked, 0);
  assert.equal(await VFX.folderPermission(standInFolder(later, false, written), true), 'granted');
  assert.equal(later.asked, 1);

  // A refusal stays one; no folder means no permission
  const no = { state: 'prompt', asked: 0, answer: 'denied' };
  assert.equal(await VFX.folderPermission(standInFolder(no, false, written), true), 'denied');
  assert.equal(await VFX.folderPermission(null, true), 'denied');

  // A failed write is undone and reported (the app then downloads the file instead)
  await assert.rejects(VFX.writeToFolder(standInFolder(ok, true, written), 'mix.wav', 'x'), /disk full/);
  assert.deepEqual(written.pop(), { name: 'mix.wav', aborted: true });
});
