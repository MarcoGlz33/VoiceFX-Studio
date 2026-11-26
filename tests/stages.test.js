'use strict';

// Stages a voice's chains leave out at rest (effort and its saturation, drive, ring, wow, the soft gate), and
// which new values need a stage a playing graph left out (it is rebuilt then).

const test = require('node:test');
const assert = require('node:assert/strict');

require('../src/js/dsp.js');
require('../src/js/scenes.js');
require('../src/js/presets.js');
require('../src/js/loudness.js');
require('../src/js/engine.js');

const { VFX } = globalThis;

test('stages in use: every stage at rest by default; one piece using a stage turns it on for the voice', () => {
  const rest = VFX._stagesInUse([VFX.defaultParams()]);
  assert.deepEqual(rest, { effort: false, grit: false, drive: false, ringMix: false, wow: false, compress: false });

  const pieces = [VFX.defaultParams(), Object.assign(VFX.defaultParams(), { drive: 0.5, ringMix: 0.3, wow: 0.2 })];
  const use = VFX._stagesInUse(pieces);
  assert.equal(use.drive, true);
  assert.equal(use.ringMix, true);
  assert.equal(use.wow, true);
  assert.equal(use.effort, false);

  // Effort: the EQ from any effort, the saturation only above 0.4; the gate only past the default compression
  assert.deepEqual([VFX._stagesInUse([{ effort: -0.5 }]).effort, VFX._stagesInUse([{ effort: -0.5 }]).grit], [true, false]);
  assert.deepEqual([VFX._stagesInUse([{ effort: 0.3 }]).effort, VFX._stagesInUse([{ effort: 0.3 }]).grit], [true, false]);
  assert.equal(VFX._stagesInUse([{ effort: 0.8 }]).grit, true);
  assert.equal(VFX._stagesInUse([{ compress: 0.3 }]).compress, false);
  assert.equal(VFX._stagesInUse([{ compress: 0.6 }]).compress, true);
});

test('a value off rest needs the stage a chain left out; values at rest or stages present do not', () => {
  const off = { drive: true, ringMix: true, wow: true, effort: true, compress: true, static: true, reverbMix: true };
  assert.equal(VFX._stageNeeded(off, 'drive', 0), false);
  assert.equal(VFX._stageNeeded(off, 'drive', 0.2), true);
  assert.equal(VFX._stageNeeded(off, 'ringMix', 0.5), true);
  assert.equal(VFX._stageNeeded(off, 'wow', 0.1), true);
  assert.equal(VFX._stageNeeded(off, 'effort', -0.2), true);
  assert.equal(VFX._stageNeeded(off, 'compress', 0.3), false, 'the default compression has no gate range');
  assert.equal(VFX._stageNeeded(off, 'compress', 0.7), true);
  assert.equal(VFX._stageNeeded(off, 'static', 0.1), true);
  assert.equal(VFX._stageNeeded(off, 'reverbMix', 0.2), true);
  assert.equal(VFX._stageNeeded({}, 'drive', 0.9), false, 'a chain with the stage updates it live');
  // The effort EQ present, its saturation left out: only an effort with grit needs a rebuild
  assert.equal(VFX._stageNeeded({ grit: true }, 'effort', 0.3), false);
  assert.equal(VFX._stageNeeded({ grit: true }, 'effort', 0.9), true);
  assert.equal(VFX._stageNeeded({ drive: true }, 'pitch', 5), false);
});
