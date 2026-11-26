(function (root) {
  'use strict';

  const VFX = (root.VFX = root.VFX || {});

  const REVERB_OPTIONS = [
    { value: 'none',      label: 'None' },
    { value: 'room',      label: 'Small Room' },
    { value: 'bathroom',  label: 'Tiled Bathroom' },
    { value: 'car',       label: 'Car Interior' },
    { value: 'hall',      label: 'Concert Hall' },
    { value: 'cathedral', label: 'Cathedral' },
    { value: 'cave',      label: 'Deep Cave' },
    { value: 'stadium',   label: 'Stadium' },
    { value: 'hangar',    label: 'Aircraft Hangar' },
    { value: 'plate',     label: 'Studio Plate' },
    { value: 'spring',    label: 'Vintage Spring' },
    { value: 'closet',    label: 'Coat Closet' },
    { value: 'booth',     label: 'Phone Booth' },
    { value: 'stairwell', label: 'Concrete Stairwell' },
    { value: 'tunnel',    label: 'Road Tunnel' },
    { value: 'chamber',   label: 'Echo Chamber' },
    { value: 'cistern',   label: 'Underground Cistern' },
    { value: 'forest',    label: 'Forest Glade' },
    { value: 'bucket',    label: 'Metal Bucket' },
  ];

  function getSceneOptions() {
    const list = [{ value: 'none', label: 'None (Dry Voice)' }];
    const scenes = (VFX.SC && VFX.SC.SCENES) || [];
    for (let i = 0; i < scenes.length; i++) {
      list.push({ value: scenes[i].id, label: scenes[i].name, group: scenes[i].group });
    }
    return list;
  }

  function getStingerOptions() {
    const list = [{ value: 'none', label: 'None' }];
    const stingers = (VFX.SC && VFX.SC.STINGERS) || [];
    for (let i = 0; i < stingers.length; i++) {
      list.push({ value: stingers[i].id, label: stingers[i].name });
    }
    return list;
  }

  // Parameter schema (matches HANDOFF.md section 6)
  VFX.PARAMS = [
    // Voice (offline STFT worker pass)
    { id: 'pitch',        label: 'Pitch Shift',    group: 'Voice', kind: 'voice', type: 'range', min: -24, max: 24,  step: 0.5,  default: 0,   unit: 'st',   scale: 'linear' },
    { id: 'formant',      label: 'Formant / Timbre', group: 'Voice', kind: 'voice', type: 'range', min: -12, max: 12, step: 0.5, default: 0,   unit: 'st',   scale: 'linear' },
    { id: 'speed',        label: 'Speed',          group: 'Voice', kind: 'voice', type: 'range', min: 0.5, max: 2.0, step: 0.05, default: 1,   unit: 'x',    scale: 'linear' },
    { id: 'vibratoRate',  label: 'Vibrato Rate',   group: 'Voice', kind: 'voice', type: 'range', min: 0.5, max: 12,  step: 0.1,  default: 5,   unit: 'Hz',   scale: 'linear' },
    { id: 'vibratoDepth', label: 'Vibrato Depth',  group: 'Voice', kind: 'voice', type: 'range', min: 0,   max: 3,   step: 0.05, default: 0,   unit: 'st',   scale: 'linear' },
    { id: 'robot',        label: 'Robot Mix',      group: 'Voice', kind: 'voice', type: 'range', min: 0,   max: 1,   step: 0.01, default: 0,   unit: '%',    scale: 'linear' },
    { id: 'robotPitch',   label: 'Robot Pitch',    group: 'Voice', kind: 'voice', type: 'range', min: 50,  max: 300, step: 1,    default: 110, unit: 'Hz',   scale: 'linear' },
    { id: 'whisper',      label: 'Whisper Mix',    group: 'Voice', kind: 'voice', type: 'range', min: 0,   max: 1,   step: 0.01, default: 0,   unit: '%',    scale: 'linear' },
    { id: 'crushBits',    label: 'Bit Depth',      group: 'Voice', kind: 'voice', type: 'range', min: 2,   max: 16,  step: 1,    default: 16,  unit: 'bits', scale: 'linear' },
    { id: 'crushRate',    label: 'Downsample',     group: 'Voice', kind: 'voice', type: 'range', min: 1,   max: 32,  step: 1,    default: 1,   unit: 'x',    scale: 'linear' },
    // Target voice: aim at an average pitch whatever the input voice (below 50 Hz = off)
    { id: 'targetPitch',  label: 'Target Voice Pitch', group: 'Voice', kind: 'voice', type: 'range', min: 0, max: 300, step: 1, default: 0,   unit: 'Hz',   scale: 'linear' },
    { id: 'formantFollow', label: 'Timbre Follow',  group: 'Voice', kind: 'voice', type: 'range', min: 0,   max: 1,   step: 0.01, default: 0,   unit: '%',    scale: 'linear' },

    // Expression: how it is said (mood and delivery), on top of whatever the character does
    { id: 'exPitch',      label: 'Pitch Lift',     group: 'Expression', kind: 'voice', type: 'range', min: -12, max: 12,  step: 0.5,  default: 0, unit: 'st', scale: 'linear' },
    { id: 'intonation',   label: 'Intonation',     group: 'Expression', kind: 'voice', type: 'range', min: 0,   max: 2.5, step: 0.05, default: 1, unit: '%',  scale: 'linear' },
    { id: 'pace',         label: 'Pace',           group: 'Expression', kind: 'voice', type: 'range', min: 0.6, max: 1.5, step: 0.01, default: 1, unit: 'x',  scale: 'linear' },
    { id: 'effort',       label: 'Vocal Effort',   group: 'Expression', kind: 'live',  type: 'range', min: -1,  max: 1,   step: 0.01, default: 0, unit: '',   scale: 'linear' },
    { id: 'breath',       label: 'Breathiness',    group: 'Expression', kind: 'voice', type: 'range', min: 0,   max: 1,   step: 0.01, default: 0, unit: '%',  scale: 'linear' },
    { id: 'tremor',       label: 'Shakiness',      group: 'Expression', kind: 'voice', type: 'range', min: 0,   max: 1,   step: 0.01, default: 0, unit: '%',  scale: 'linear' },

    // Tone (live Web Audio graph)
    { id: 'lowCut',       label: 'Low Cut (HPF)',  group: 'Tone',  kind: 'live',  type: 'range', min: 20,  max: 2000,  step: 1,   default: 20,    unit: 'Hz', scale: 'log' },
    { id: 'highCut',      label: 'High Cut (LPF)', group: 'Tone',  kind: 'live',  type: 'range', min: 500, max: 20000, step: 1,   default: 20000, unit: 'Hz', scale: 'log' },
    { id: 'midFreq',      label: 'Mid Frequency',  group: 'Tone',  kind: 'live',  type: 'range', min: 200, max: 6000,  step: 1,   default: 1500,  unit: 'Hz', scale: 'log' },
    { id: 'midGain',      label: 'Mid Gain',       group: 'Tone',  kind: 'live',  type: 'range', min: -18, max: 18,    step: 0.5, default: 0,     unit: 'dB', scale: 'linear' },
    { id: 'drive',        label: 'Overdrive',      group: 'Tone',  kind: 'live',  type: 'range', min: 0,   max: 1,     step: 0.01, default: 0,    unit: '%',  scale: 'linear' },
    { id: 'compress',     label: 'Compression',    group: 'Tone',  kind: 'live',  type: 'range', min: 0,   max: 1,     step: 0.01, default: 0.3,  unit: '%',  scale: 'linear' },
    { id: 'wow',          label: 'Tape Wow/Flutter', group: 'Tone', kind: 'live', type: 'range', min: 0,   max: 1,     step: 0.01, default: 0,    unit: '%',  scale: 'linear' },
    { id: 'ringFreq',     label: 'Ring Mod Freq',  group: 'Tone',  kind: 'live',  type: 'range', min: 5,   max: 2000,  step: 1,   default: 30,    unit: 'Hz', scale: 'log' },
    { id: 'ringMix',      label: 'Ring Mod Mix',   group: 'Tone',  kind: 'live',  type: 'range', min: 0,   max: 1,     step: 0.01, default: 0,    unit: '%',  scale: 'linear' },
    // How much of the background goes through the same Low Cut / High Cut / Mid EQ as the voice
    // (1 = recorded through the same cheap mic / phone line; 0 = clean, e.g. the listener's own room)
    { id: 'bgTone',       label: 'Tone on Background', group: 'Tone', kind: 'live', type: 'range', min: 0,   max: 1,     step: 0.01, default: 0,    unit: '%',  scale: 'linear' },

    // Space
    { id: 'reverbType',   label: 'Reverb Space',   group: 'Space', kind: 'graph', type: 'select', default: 'none', options: REVERB_OPTIONS },
    { id: 'reverbMix',    label: 'Reverb Mix',     group: 'Space', kind: 'live',  type: 'range', min: 0,    max: 1,   step: 0.01, default: 0.25, unit: '%', scale: 'linear' },
    { id: 'echoTime',     label: 'Echo Delay',     group: 'Space', kind: 'live',  type: 'range', min: 0.02, max: 1.5, step: 0.01, default: 0.3,  unit: 's', scale: 'linear' },
    { id: 'echoFeedback', label: 'Echo Feedback',  group: 'Space', kind: 'live',  type: 'range', min: 0,    max: 0.9, step: 0.01, default: 0.35, unit: '%', scale: 'linear' },
    { id: 'echoMix',      label: 'Echo Mix',       group: 'Space', kind: 'live',  type: 'range', min: 0,    max: 1,   step: 0.01, default: 0,    unit: '%', scale: 'linear' },
    { id: 'pan',          label: 'Stereo Pan',     group: 'Output', kind: 'live',  type: 'range', min: -1,   max: 1,   step: 0.01, default: 0,    unit: '',  scale: 'linear' },

    // Radio & Noise
    { id: 'static',       label: 'Radio Static',   group: 'Radio & Noise', kind: 'live', type: 'range', min: 0, max: 1, step: 0.01, default: 0, unit: '%', scale: 'linear' },
    { id: 'crackle',      label: 'Vinyl Crackle',  group: 'Radio & Noise', kind: 'live', type: 'range', min: 0, max: 1, step: 0.01, default: 0, unit: '%', scale: 'linear' },
    { id: 'hum',          label: 'Mains Hum',      group: 'Radio & Noise', kind: 'live', type: 'range', min: 0, max: 1, step: 0.01, default: 0, unit: '%', scale: 'linear' },
    { id: 'hiss',         label: 'Mic Hiss',       group: 'Radio & Noise', kind: 'live', type: 'range', min: 0, max: 1, step: 0.01, default: 0, unit: '%', scale: 'linear' },

    // Stingers
    { id: 'startStinger', label: 'Start Stinger',  group: 'Stingers', kind: 'graph', type: 'select', default: 'none', options: getStingerOptions },
    { id: 'endStinger',   label: 'End Stinger',    group: 'Stingers', kind: 'graph', type: 'select', default: 'none', options: getStingerOptions },
    { id: 'stingerVol',   label: 'Stinger Volume', group: 'Stingers', kind: 'live',  type: 'range', min: 0, max: 1, step: 0.01, default: 0.6, unit: '%', scale: 'linear' },

    // Background
    // Up to 10 background sounds play at once (VFX.SOUND_SLOTS); slot 1 keeps the original ids scene / bgVol, the
    // others (scene2 / bgVol2 ... scene10 / bgVol10) are made with the slots, below the list
    { id: 'scene',        label: 'Sound 1',          group: 'Background', kind: 'scene', type: 'select', default: 'none', options: getSceneOptions },
    { id: 'bgVol',        label: 'Sound 1 Level',    group: 'Background', kind: 'live',  type: 'range', min: 0, max: 1, step: 0.01, default: 0.4, unit: '%', scale: 'linear' },
    { id: 'duck',         label: 'Auto-Ducking',     group: 'Background', kind: 'graph', type: 'range', min: 0, max: 1, step: 0.01, default: 0.5, unit: '%', scale: 'linear' },
    { id: 'preRoll',      label: 'Pre-Roll (Intro)', group: 'Background', kind: 'graph', type: 'range', min: 0, max: 5, step: 0.1,  default: 1.0, unit: 's', scale: 'linear' },
    { id: 'postRoll',     label: 'Post-Roll (Outro)', group: 'Background', kind: 'graph', type: 'range', min: 0, max: 6, step: 0.1, default: 1.5, unit: 's', scale: 'linear' },
    { id: 'fadeIn',       label: 'Scene Fade-In',    group: 'Background', kind: 'graph', type: 'range', min: 0, max: 3, step: 0.1,  default: 0.5, unit: 's', scale: 'linear' },
    { id: 'fadeOut',      label: 'Scene Fade-Out',   group: 'Background', kind: 'graph', type: 'range', min: 0, max: 5, step: 0.1,  default: 1.0, unit: 's', scale: 'linear' },

    // Output & Export
    { id: 'voiceVol',     label: 'Voice Level',      group: 'Output', kind: 'live',   type: 'range',   min: 0, max: 2, step: 0.01, default: 1.0, unit: '%', scale: 'linear' },
    { id: 'masterVol',    label: 'Master Output',    group: 'Output', kind: 'live',   type: 'range',   min: 0, max: 2, step: 0.01, default: 1.0, unit: '%', scale: 'linear' },
    { id: 'normalize',    label: 'Peak Normalize (-1 dBFS)', group: 'Output', kind: 'export', type: 'boolean', default: true },
    { id: 'format',       label: 'Export Format',    group: 'Output', kind: 'export', type: 'select',  default: 'mp3', options: [{ value: 'mp3', label: 'MP3' }, { value: 'wav', label: 'WAV (16-bit PCM)' }] },
    { id: 'bitrate',      label: 'MP3 Bitrate',      group: 'Output', kind: 'export', type: 'select',  default: 192,   options: [{ value: 128, label: '128 kbps' }, { value: 192, label: '192 kbps' }, { value: 256, label: '256 kbps' }, { value: 320, label: '320 kbps' }] },
    { id: 'channels',     label: 'Channels',         group: 'Output', kind: 'export', type: 'select',  default: 'stereo', options: [{ value: 'stereo', label: 'Stereo' }, { value: 'mono', label: 'Mono' }] },
    { id: 'sampleRate',   label: 'Sample rate',      group: 'Output', kind: 'export', type: 'select',  default: 44100, options: [{ value: 44100, label: '44.1 kHz' }, { value: 48000, label: '48 kHz (video)' }] },
    { id: 'wavBits',      label: 'WAV bit depth',    group: 'Output', kind: 'export', type: 'select',  default: 16,    options: [{ value: 16, label: '16-bit' }, { value: 24, label: '24-bit' }] },
    // Loudness of the export (and of the preview, which plays at the same level): a LUFS target, the loudest
    // peak at -1 dB (the older "normalize"), or as mixed. A true-peak limiter at -1 dBTP ends the chain anyway.
    { id: 'loudness',     label: 'Loudness',         group: 'Output', kind: 'export', type: 'select',  default: '-16', options: [{ value: '-14', label: '-14 LUFS (streaming)' }, { value: '-16', label: '-16 LUFS (podcast, voice-over)' }, { value: '-19', label: '-19 LUFS' }, { value: '-23', label: '-23 LUFS (broadcast, EBU R128)' }, { value: 'peak', label: 'Loudest peak at -1 dB' }, { value: 'off', label: 'Off (as mixed)' }] },
    // Every voice brought to the same loudness (-16 LUFS) before its effects, so quiet and loud recordings
    // sound alike through the same preset and sit the same way over the background
    { id: 'levelVoices',  label: 'Even out voice levels', group: 'Output', kind: 'graph', type: 'select', default: 'on', options: [{ value: 'on', label: 'On' }, { value: 'off', label: 'Off (as recorded)' }] },
  ];

  // Settings a background sound can have besides its level (scenes.js SC.CONTROLS: events a minute, alarm
  // interval, breaths a minute; a scene lists the ones it has in `controls`). Each is a setting per sound slot, like
  // the level, so presets, sessions, undo and autosave keep it: bgBusy, bgBusy2 ... bgBusy5, and so on. Kind
  // 'scene': a new value makes the sound again.
  VFX.SOUND_CONTROLS = ((VFX.SC && VFX.SC.CONTROLS) || []).map(function (c) {
    return Object.assign({}, c, { id: 'bg' + c.key.charAt(0).toUpperCase() + c.key.slice(1) });
  });

  // Background sound slots, in order: the sound, its level and its settings (slot 1 keeps the original ids scene /
  // bgVol, slot k adds k). A param id -> slot index lookup is in VFX.SOUND_SLOT_OF. Every slot is a full-length
  // stereo buffer once it plays something, so the number is about memory for long mixes as much as the mixer's size.
  VFX.MAX_SOUNDS = 10;
  VFX.SOUND_SLOTS = [];
  VFX.SOUND_SLOT_OF = {};
  for (let i = 0; i < VFX.MAX_SOUNDS; i++) {
    const n = i === 0 ? '' : String(i + 1);
    const slot = { scene: 'scene' + n, vol: 'bgVol' + n };
    if (i > 0) {
      VFX.PARAMS.push(
        { id: slot.scene, label: 'Sound ' + (i + 1), group: 'Background', kind: 'scene', type: 'select', default: 'none', options: getSceneOptions },
        { id: slot.vol, label: 'Sound ' + (i + 1) + ' Level', group: 'Background', kind: 'live', type: 'range', min: 0, max: 1, step: 0.01, default: 0.4, unit: '%', scale: 'linear' },
      );
    }
    for (let c = 0; c < VFX.SOUND_CONTROLS.length; c++) {
      const ctl = VFX.SOUND_CONTROLS[c];
      slot[ctl.key] = ctl.id + n;
      VFX.PARAMS.push({
        id: ctl.id + n, label: 'Sound ' + (i + 1) + ' ' + ctl.label, group: 'Background', kind: 'scene', type: 'range',
        min: ctl.min, max: ctl.max, step: ctl.step, default: ctl.default, unit: ctl.unit, scale: 'linear', zero: ctl.zero,
      });
    }
    VFX.SOUND_SLOTS.push(slot);
    const keys = Object.keys(slot);
    for (let k = 0; k < keys.length; k++) VFX.SOUND_SLOT_OF[slot[keys[k]]] = i;
  }

  // No prototype: a saved key like "constructor" or "__proto__" is simply unknown
  const PARAM_MAP = Object.create(null);
  for (let i = 0; i < VFX.PARAMS.length; i++) {
    PARAM_MAP[VFX.PARAMS[i].id] = VFX.PARAMS[i];
  }
  VFX.PARAM_MAP = PARAM_MAP;

  VFX.defaultParams = function defaultParams(opts) {
    const includeExport = !opts || opts.includeExport !== false;
    const out = {};
    for (let i = 0; i < VFX.PARAMS.length; i++) {
      const p = VFX.PARAMS[i];
      if (!includeExport && p.kind === 'export') continue;
      out[p.id] = p.default;
    }
    return out;
  };

  // Apply preset overrides on top of defaults without touching export settings
  VFX.applyPreset = function applyPreset(currentState, presetOrOverrides) {
    const overrides = (presetOrOverrides && presetOrOverrides.params) ? presetOrOverrides.params : (presetOrOverrides || {});
    const next = VFX.defaultParams({ includeExport: true });
    if (currentState) {
      for (let i = 0; i < VFX.PARAMS.length; i++) {
        const p = VFX.PARAMS[i];
        if (p.kind === 'export' && currentState[p.id] !== undefined) {
          next[p.id] = currentState[p.id];
        }
      }
    }
    const keys = Object.keys(overrides);
    for (let k = 0; k < keys.length; k++) {
      const id = keys[k];
      if (PARAM_MAP[id] && PARAM_MAP[id].kind !== 'export') {
        next[id] = overrides[id];
      }
    }
    return next;
  };

  // Built-in Presets. Each category feeds one layer (see VFX.LAYERS below), so presets from
  // different layers stack: e.g. Chipmunk (character) + Walkie-Talkie (effect) + Cathedral (space) + Rain (background).
  VFX.PRESETS = [
    // 0. Voices (character layer): turn any voice into another adult. They aim at a target pitch from the
    //    input's own measured pitch, so the same preset works on a man's or a woman's recording.
    {
      id: 'voice-woman-warm',
      name: 'Woman, Warm',
      category: 'Voices',
      desc: 'Natural, warm adult female voice around 195 Hz',
      params: { targetPitch: 195, formantFollow: 0.28, formant: 0.5, whisper: 0.04, midFreq: 2400, midGain: 1.5, compress: 0.45 },
    },
    {
      id: 'voice-woman-bright',
      name: 'Woman, Bright',
      category: 'Voices',
      desc: 'Bright, youthful female voice around 235 Hz',
      params: { targetPitch: 235, formantFollow: 0.28, formant: 0.8, whisper: 0.05, lowCut: 105, midFreq: 2800, midGain: 2, compress: 0.45 },
    },
    {
      id: 'voice-woman-soft',
      name: 'Woman, Soft & Airy',
      category: 'Voices',
      desc: 'Gentle, intimate close-mic female voice around 212 Hz',
      params: { targetPitch: 212, formantFollow: 0.28, formant: 0.65, whisper: 0.08, lowCut: 95, midFreq: 2600, midGain: 1.5, compress: 0.5 },
    },
    {
      id: 'voice-woman-alto',
      name: 'Woman, Smooth Alto',
      category: 'Voices',
      desc: 'Poised, deeper female contralto voice around 178 Hz',
      params: { targetPitch: 178, formantFollow: 0.27, formant: 0.55, whisper: 0.03, lowCut: 85, midFreq: 2200, midGain: 1.5, compress: 0.45 },
    },
    {
      id: 'voice-man-deep',
      name: 'Man, Deep',
      category: 'Voices',
      desc: 'Low, resonant bass-baritone male voice around 92 Hz',
      params: { targetPitch: 92, formantFollow: 0.25, formant: -0.4, midFreq: 1850, midGain: 1.5, compress: 0.5 },
    },
    {
      id: 'voice-man-young',
      name: 'Man, Young',
      category: 'Voices',
      desc: 'Clear, energetic young male tenor voice around 128 Hz',
      params: { targetPitch: 128, formantFollow: 0.25, formant: 0.2, midFreq: 2200, midGain: 1.5, compress: 0.45 },
    },
    {
      id: 'voice-man-warm',
      name: 'Man, Warm Baritone',
      category: 'Voices',
      desc: 'Relaxed, natural everyday male baritone around 108 Hz',
      params: { targetPitch: 108, formantFollow: 0.25, formant: -0.2, midFreq: 1950, midGain: 1.5, compress: 0.48 },
    },
    {
      id: 'voice-man-gritty',
      name: 'Man, Gritty & Mature',
      category: 'Voices',
      desc: 'Seasoned, rugged mature male voice around 98 Hz',
      params: { targetPitch: 98, formantFollow: 0.26, formant: -0.3, whisper: 0.04, drive: 0.06, midFreq: 2000, midGain: 2, compress: 0.55 },
    },

    // 1. Cartoon & Characters
    {
      id: 'chipmunk',
      name: 'Chipmunk',
      category: 'Cartoon & Characters',
      desc: 'Hyper, high-pitched woodland critter',
      params: { pitch: 9, formant: 9, speed: 1.1, midFreq: 2200, midGain: 3 },
    },
    {
      id: 'squeaky-mouse',
      name: 'Squeaky Mouse',
      category: 'Cartoon & Characters',
      desc: 'Tiny, rapid, ultra-squeaky voice',
      params: { pitch: 12, formant: 11, speed: 1.15, lowCut: 280, startStinger: 'boing' },
    },
    {
      id: 'helium',
      name: 'Helium Balloon',
      category: 'Cartoon & Characters',
      desc: 'Upward formant shift with subtle pitch lift',
      params: { pitch: 3, formant: 10, lowCut: 180 },
    },
    {
      id: 'fairy',
      name: 'Sparkle Fairy',
      category: 'Cartoon & Characters',
      desc: 'Airy high voice with shimmer echo and hall reverb',
      params: { pitch: 7, formant: 6, whisper: 0.18, vibratoRate: 6.5, vibratoDepth: 0.35, reverbType: 'hall', reverbMix: 0.38, echoTime: 0.18, echoMix: 0.22 },
    },
    {
      id: 'baby',
      name: 'Cartoon Toddler',
      category: 'Cartoon & Characters',
      desc: 'High formants with gentle pitch lift',
      params: { pitch: 5, formant: 8, speed: 0.95 },
    },
    {
      id: 'giant',
      name: 'Lumbering Giant',
      category: 'Cartoon & Characters',
      desc: 'Booming, heavy, slow-moving colossus',
      params: { pitch: -9, formant: -6, speed: 0.88, reverbType: 'cave', reverbMix: 0.3 },
    },
    {
      id: 'monster',
      name: 'Cave Monster',
      category: 'Cartoon & Characters',
      desc: 'Deep guttural growl with sub-ring modulation and drive',
      params: { pitch: -12, formant: -8, ringFreq: 35, ringMix: 0.35, drive: 0.42, reverbType: 'cave', reverbMix: 0.35 },
    },
    {
      id: 'villain',
      name: 'Dark Overlord',
      category: 'Cartoon & Characters',
      desc: 'Commanding low voice with cathedral resonance',
      params: { pitch: -6, formant: -4, drive: 0.2, compress: 0.6, reverbType: 'cathedral', reverbMix: 0.32, echoTime: 0.28, echoMix: 0.18 },
    },
    {
      id: 'alien',
      name: 'Martian Visitor',
      category: 'Cartoon & Characters',
      desc: 'Warbling ring-modulated extraterrestrial',
      params: { pitch: 4, formant: -5, vibratoRate: 8.5, vibratoDepth: 1.2, ringFreq: 600, ringMix: 0.42, echoTime: 0.06, echoFeedback: 0.55, echoMix: 0.35, startStinger: 'sci-fi-bleep' },
    },
    {
      id: 'robot',
      name: 'Classic Automaton',
      category: 'Cartoon & Characters',
      desc: 'Monotone vocoder locked at 120 Hz with metallic crunch',
      params: { robot: 1.0, robotPitch: 120, crushBits: 10, crushRate: 2, reverbType: 'plate', reverbMix: 0.2 },
    },
    {
      id: 'retro-game',
      name: '8-Bit Arcade Boss',
      category: 'Cartoon & Characters',
      desc: 'Lo-fi bitcrushed speech from a vintage console',
      params: { pitch: -2, robot: 0.5, robotPitch: 105, crushBits: 6, crushRate: 8, lowCut: 250, highCut: 4500 },
    },
    {
      id: 'ghost',
      name: 'Haunting Apparition',
      category: 'Cartoon & Characters',
      desc: 'Whispery phantom echoing through a damp cavern',
      params: { pitch: -2, formant: 2, whisper: 0.6, vibratoRate: 4.5, vibratoDepth: 0.5, reverbType: 'cave', reverbMix: 0.58, echoTime: 0.42, echoFeedback: 0.48, echoMix: 0.35 },
    },
    {
      id: 'old-wizard',
      name: 'Ancient Wizard',
      category: 'Cartoon & Characters',
      desc: 'Weathered, trembling voice with mystical hall echo',
      params: { pitch: -3, formant: -2, speed: 0.9, vibratoRate: 6.2, vibratoDepth: 0.85, reverbType: 'hall', reverbMix: 0.35 },
    },
    {
      id: 'space-villain',
      name: 'Masked Space Villain',
      category: 'Cartoon & Characters',
      desc: 'Resonant helmet voice with deep chest timbre',
      params: { pitch: -5, formant: -4, robot: 0.22, robotPitch: 85, lowCut: 160, highCut: 4200, midFreq: 950, midGain: 6, drive: 0.22, reverbType: 'room', reverbMix: 0.28 },
    },
    {
      id: 'slow-mo',
      name: 'Slow Motion',
      category: 'Cartoon & Characters',
      desc: 'Half-speed time stretch with natural pitch preserved',
      params: { speed: 0.55, pitch: 0, formant: 0 },
    },
    {
      id: 'fast-forward',
      name: 'Fast Forward',
      category: 'Cartoon & Characters',
      desc: 'Rapid-fire double-speed delivery without chipmunk pitch',
      params: { speed: 1.65, pitch: 0, formant: 0 },
    },

    // 2. Radio & Broadcast
    {
      id: 'am-radio',
      name: 'Vintage AM Radio',
      category: 'Radio & Broadcast',
      desc: 'Band-limited midrange crunch with tube hum and static',
      params: { lowCut: 400, highCut: 3200, midFreq: 1400, midGain: 8, drive: 0.38, compress: 0.65, static: 0.22, hum: 0.14 },
    },
    {
      id: 'walkie-talkie',
      name: 'Walkie-Talkie',
      category: 'Radio & Broadcast',
      desc: 'Two-way handheld radio with squelch and roger beep',
      params: { lowCut: 520, highCut: 2900, midFreq: 1600, midGain: 10, drive: 0.48, compress: 0.75, static: 0.18, startStinger: 'squelch', endStinger: 'roger' },
    },
    {
      id: 'mission-control',
      name: 'Mission Control (Apollo)',
      category: 'Radio & Broadcast',
      desc: 'NASA Quindar intro/outro tones over Houston command center',
      params: { lowCut: 450, highCut: 3100, midFreq: 1500, midGain: 7, drive: 0.32, compress: 0.7, static: 0.15, startStinger: 'quindar-in', endStinger: 'quindar-out', scene: 'command-center', bgVol: 0.35, duck: 0.45 },
    },
    {
      id: 'airport-pa',
      name: 'Airport PA System',
      category: 'Radio & Broadcast',
      desc: '3-note chime followed by echoing terminal announcement',
      params: { lowCut: 320, highCut: 4200, midFreq: 1800, midGain: 6, compress: 0.6, reverbType: 'hangar', reverbMix: 0.45, echoTime: 0.22, echoFeedback: 0.3, echoMix: 0.25, startStinger: 'pa-chime', scene: 'airport-terminal', bgVol: 0.35, duck: 0.5 },
    },
    {
      id: 'pilot-announce',
      name: 'Captain From Flight Deck',
      category: 'Radio & Broadcast',
      desc: 'Cabin ding-dong chime and cockpit headset over jet cabin drone',
      params: { lowCut: 420, highCut: 3400, midFreq: 1350, midGain: 6, drive: 0.22, compress: 0.65, startStinger: 'cabin-chime', scene: 'airplane-cabin', bgVol: 0.42, duck: 0.4 },
    },
    {
      id: 'sports-broadcaster',
      name: 'Sports Play-by-Play',
      category: 'Radio & Broadcast',
      desc: 'Punchy broadcast headset ducking a roaring stadium crowd',
      params: { lowCut: 110, midFreq: 2400, midGain: 4.5, compress: 0.75, reverbType: 'stadium', reverbMix: 0.18, scene: 'stadium', bgVol: 0.5, duck: 0.65 },
    },
    {
      id: 'news-anchor',
      name: 'Breaking News Desk',
      category: 'Radio & Broadcast',
      desc: 'Urgent news sting into crisp, compressed studio broadcast voice',
      params: { lowCut: 85, midFreq: 2800, midGain: 3.5, compress: 0.7, reverbType: 'room', reverbMix: 0.12, startStinger: 'news-sting' },
    },
    {
      id: 'telephone',
      name: 'Landline Telephone',
      category: 'Radio & Broadcast',
      desc: 'Narrow 300-3400 Hz phone line with pickup and hangup',
      params: { lowCut: 340, highCut: 3300, midFreq: 1200, midGain: 8, drive: 0.25, compress: 0.65, bgTone: 1, startStinger: 'phone-pickup', endStinger: 'phone-hangup' },
    },
    {
      id: 'megaphone',
      name: 'Bullhorn Megaphone',
      category: 'Radio & Broadcast',
      desc: 'Harsh horn resonance with outdoor slapback echo',
      params: { lowCut: 650, highCut: 3800, midFreq: 2100, midGain: 14, drive: 0.62, compress: 0.8, echoTime: 0.16, echoFeedback: 0.25, echoMix: 0.28 },
    },
    {
      id: 'police-scanner',
      name: 'Police Dispatch',
      category: 'Radio & Broadcast',
      desc: 'Clipped P25 digital/analog radio over city street traffic',
      params: { crushBits: 9, crushRate: 2, lowCut: 500, highCut: 3000, midFreq: 1700, midGain: 9, drive: 0.45, static: 0.2, startStinger: 'squelch', endStinger: 'squelch', scene: 'city-street', bgVol: 0.3, duck: 0.5 },
    },
    {
      id: 'gramophone',
      name: '1920s Gramophone',
      category: 'Radio & Broadcast',
      desc: 'Shellac 78rpm horn EQ with vinyl crackle and tape wow',
      params: { lowCut: 550, highCut: 2600, midFreq: 1300, midGain: 10, drive: 0.35, wow: 0.55, crackle: 0.48, reverbType: 'room', reverbMix: 0.2 },
    },
    {
      id: 'drive-thru',
      name: 'Drive-Thru Speaker',
      category: 'Radio & Broadcast',
      desc: 'Tinny weatherproof speaker box with street noise',
      params: { lowCut: 600, highCut: 2700, midFreq: 1450, midGain: 12, drive: 0.55, crushBits: 11, hum: 0.18, reverbType: 'car', reverbMix: 0.25, scene: 'city-street', bgVol: 0.28 },
    },
    {
      id: 'stadium-announcer',
      name: 'Arena Announcer',
      category: 'Radio & Broadcast',
      desc: 'Booming arena PA with slapback delay and cheering crowd',
      params: { lowCut: 180, highCut: 6500, midFreq: 1600, midGain: 5, compress: 0.7, reverbType: 'stadium', reverbMix: 0.42, echoTime: 0.24, echoFeedback: 0.45, echoMix: 0.38, scene: 'stadium', bgVol: 0.42, duck: 0.55 },
    },
    {
      id: 'movie-trailer',
      name: 'Epic Movie Trailer',
      category: 'Radio & Broadcast',
      desc: 'In a world... deep warm voice with cinematic boom impact',
      params: { pitch: -4, formant: -3, lowCut: 60, midFreq: 2200, midGain: 3, compress: 0.8, reverbType: 'hall', reverbMix: 0.28, startStinger: 'trailer-boom' },
    },

    // 2b. Microphones & Devices (effect layer: what the voice was recorded with)
    {
      id: 'cheap-mic',
      name: 'Cheap USB Mic',
      category: 'Microphones & Devices',
      desc: 'Thin, hissy budget microphone with boxy mids',
      params: { lowCut: 160, highCut: 7000, midFreq: 2600, midGain: 5, drive: 0.12, compress: 0.7, hiss: 0.12, hum: 0.05, bgTone: 1 },
    },
    {
      id: 'laptop-mic',
      name: 'Laptop Built-In Mic',
      category: 'Microphones & Devices',
      desc: 'Distant, roomy pickup with heavy auto-leveling',
      params: { lowCut: 260, highCut: 6500, midFreq: 1900, midGain: 4, compress: 0.85, hiss: 0.08, bgTone: 1, reverbType: 'room', reverbMix: 0.18 },
    },
    {
      id: 'headset-mic',
      name: 'Gaming Headset',
      category: 'Microphones & Devices',
      desc: 'Close boom mic, bright and a little crunchy',
      params: { lowCut: 140, highCut: 8000, midFreq: 3200, midGain: 4, drive: 0.06, compress: 0.65, hiss: 0.05, bgTone: 1 },
    },
    {
      id: 'voice-memo',
      name: 'Phone Voice Memo',
      category: 'Microphones & Devices',
      desc: 'Smartphone recording held at arm length',
      params: { lowCut: 110, highCut: 10000, midFreq: 3500, midGain: 4, compress: 0.75, hiss: 0.04, bgTone: 1 },
    },
    {
      id: 'speakerphone',
      name: 'Speakerphone Call',
      category: 'Microphones & Devices',
      desc: 'Conference call on a desk speaker in a room',
      params: { lowCut: 380, highCut: 3400, midFreq: 1500, midGain: 6, drive: 0.18, compress: 0.85, hiss: 0.06, bgTone: 1, reverbType: 'room', reverbMix: 0.3 },
    },
    {
      id: 'intercom',
      name: 'Door Intercom',
      category: 'Microphones & Devices',
      desc: 'Crackly buzzer-box speaker by the front door',
      params: { lowCut: 550, highCut: 3000, midFreq: 1700, midGain: 10, drive: 0.5, compress: 0.8, static: 0.06, hum: 0.12, hiss: 0.1, bgTone: 1 },
    },

    // 3. Animals
    {
      id: 'mouse',
      name: 'Field Mouse',
      category: 'Animals',
      desc: 'Tiny high-pitched squeaker',
      params: { pitch: 13, formant: 10, speed: 1.15, vibratoRate: 9, vibratoDepth: 0.4 },
    },
    {
      id: 'cat',
      name: 'Curious Cat',
      category: 'Animals',
      desc: 'Bright nasal resonance with purring vibrato',
      params: { pitch: 6, formant: 7, vibratoRate: 7.5, vibratoDepth: 0.55, midFreq: 1900, midGain: 5 },
    },
    {
      id: 'puppy',
      name: 'Playful Puppy',
      category: 'Animals',
      desc: 'Eager, bright small-tract bark timbre',
      params: { pitch: 5, formant: 6, speed: 1.08, midFreq: 1600, midGain: 4 },
    },
    {
      id: 'bear',
      name: 'Grizzly Bear',
      category: 'Animals',
      desc: 'Massive chest resonance in a woodland breeze',
      params: { pitch: -9, formant: -8, speed: 0.9, lowCut: 40, highCut: 5000, drive: 0.28, scene: 'forest', bgVol: 0.3 },
    },
    {
      id: 'lion',
      name: 'Roaring Lion',
      category: 'Animals',
      desc: 'Deep growling sub-harmonics with gritty overdrive',
      params: { pitch: -11, formant: -7, ringFreq: 42, ringMix: 0.28, drive: 0.45, compress: 0.7 },
    },
    {
      id: 'bird',
      name: 'Songbird',
      category: 'Animals',
      desc: 'Fluttering high syrinx warble in a forest canopy',
      params: { pitch: 14, formant: 11, speed: 1.2, vibratoRate: 11, vibratoDepth: 1.2, scene: 'forest', bgVol: 0.35 },
    },
    {
      id: 'whale',
      name: 'Humpback Whale',
      category: 'Animals',
      desc: 'Slow, resonant deep-ocean song with hydrophone echoes',
      params: { pitch: -8, formant: -6, speed: 0.65, vibratoRate: 2.2, vibratoDepth: 1.1, highCut: 2400, reverbType: 'cave', reverbMix: 0.55, echoTime: 0.65, echoFeedback: 0.5, echoMix: 0.4, scene: 'underwater', bgVol: 0.45 },
    },
    {
      id: 'frog',
      name: 'Bullfrog Pond',
      category: 'Animals',
      desc: 'Throaty croak with low ring-mod rattle by a night pond',
      params: { pitch: -4, formant: -6, ringFreq: 28, ringMix: 0.48, midFreq: 650, midGain: 8, scene: 'night', bgVol: 0.38 },
    },
    {
      id: 'bee',
      name: 'Bumblebee Buzz',
      category: 'Animals',
      desc: 'High buzz with 140 Hz wing-beat modulation',
      params: { pitch: 8, formant: 8, ringFreq: 145, ringMix: 0.45, drive: 0.35, midFreq: 2400, midGain: 6 },
    },
    {
      id: 'monkey',
      name: 'Jungle Monkey',
      category: 'Animals',
      desc: 'Excited, bouncy pitch-warbled chatter',
      params: { pitch: 7, formant: 5, speed: 1.15, vibratoRate: 8.5, vibratoDepth: 1.4, midFreq: 1800, midGain: 5, scene: 'forest', bgVol: 0.35 },
    },
    {
      id: 'dolphin',
      name: 'Bottlenose Dolphin',
      category: 'Animals',
      desc: 'Rapid high clicks and whistles underwater',
      params: { pitch: 15, formant: 10, speed: 1.25, vibratoRate: 11.5, vibratoDepth: 1.8, echoTime: 0.12, echoFeedback: 0.4, echoMix: 0.3, scene: 'underwater', bgVol: 0.4 },
    },
    {
      id: 'parrot',
      name: 'Talking Parrot',
      category: 'Animals',
      desc: 'Squawky, sharp-formant mimicry',
      params: { pitch: 6, formant: 9, speed: 1.05, vibratoRate: 9.5, vibratoDepth: 0.7, lowCut: 350, midFreq: 2600, midGain: 9, drive: 0.25 },
    },

    // 4. Rooms & Spaces
    {
      id: 'cathedral',
      name: 'Grand Cathedral',
      category: 'Rooms & Spaces',
      desc: 'Soaring stone vault with a 3-second reverberant tail',
      params: { reverbType: 'cathedral', reverbMix: 0.55 },
    },
    {
      id: 'cave',
      name: 'Echoing Cavern',
      category: 'Rooms & Spaces',
      desc: 'Dark subterranean chamber with slapback reflections',
      params: { reverbType: 'cave', reverbMix: 0.5, echoTime: 0.38, echoFeedback: 0.4, echoMix: 0.3 },
    },
    {
      id: 'bathroom',
      name: 'Tiled Bathroom',
      category: 'Rooms & Spaces',
      desc: 'Bright ceramic reflections with close flutter',
      params: { reverbType: 'bathroom', reverbMix: 0.48 },
    },
    {
      id: 'small-car',
      name: 'Inside a Car',
      category: 'Rooms & Spaces',
      desc: 'Tight, upholstered cabin acoustics',
      params: { reverbType: 'car', reverbMix: 0.42, highCut: 9000 },
    },
    {
      id: 'concert-hall',
      name: 'Symphony Hall',
      category: 'Rooms & Spaces',
      desc: 'Warm, balanced auditorium stage acoustics',
      params: { reverbType: 'hall', reverbMix: 0.4 },
    },
    {
      id: 'small-room',
      name: 'Small Room',
      category: 'Rooms & Spaces',
      desc: 'Close, intimate walls of a small furnished room',
      params: { reverbType: 'room', reverbMix: 0.35 },
    },
    {
      id: 'hangar',
      name: 'Aircraft Hangar',
      category: 'Rooms & Spaces',
      desc: 'Huge metal shed with long, bright reflections',
      params: { reverbType: 'hangar', reverbMix: 0.45 },
    },
    {
      id: 'studio-plate',
      name: 'Studio Plate',
      category: 'Rooms & Spaces',
      desc: 'Smooth, dense vocal plate reverb',
      params: { reverbType: 'plate', reverbMix: 0.3 },
    },
    {
      id: 'spring-tank',
      name: 'Spring Reverb Tank',
      category: 'Rooms & Spaces',
      desc: 'Boingy, metallic vintage amplifier spring',
      params: { reverbType: 'spring', reverbMix: 0.38 },
    },
    {
      id: 'canyon',
      name: 'Canyon Echo',
      category: 'Rooms & Spaces',
      desc: 'Distinct repeats bouncing off far rock walls',
      params: { reverbType: 'hall', reverbMix: 0.18, echoTime: 0.55, echoFeedback: 0.42, echoMix: 0.4 },
    },

    // 5. Backgrounds (ambience / noise beds)
    {
      id: 'underwater-place',
      name: 'Submerged Diver',
      category: 'Backgrounds',
      desc: 'Muffled regulator voice beneath deep ocean currents',
      params: { lowCut: 120, highCut: 1100, wow: 0.45, reverbType: 'cave', reverbMix: 0.35, scene: 'underwater', bgVol: 0.5, duck: 0.4 },
    },
    {
      id: 'scene-airport-runway',
      name: 'On the Tarmac',
      category: 'Backgrounds',
      desc: 'Shouting over roaring jet turbines on the runway',
      params: { lowCut: 180, midFreq: 2000, midGain: 4, compress: 0.6, scene: 'airport-runway', bgVol: 0.55, duck: 0.35 },
    },
    {
      id: 'scene-concert',
      name: 'At a Live Concert',
      category: 'Backgrounds',
      desc: 'Talking in the crowd during a stadium rock show',
      params: { reverbType: 'stadium', reverbMix: 0.25, scene: 'concert', bgVol: 0.52, duck: 0.45 },
    },
    {
      id: 'scene-beach',
      name: 'Ocean Beach',
      category: 'Backgrounds',
      desc: 'Relaxed coastal breeze with rolling surf waves',
      params: { scene: 'ocean', bgVol: 0.45, duck: 0.4 },
    },
    {
      id: 'scene-party',
      name: 'House Party',
      category: 'Backgrounds',
      desc: 'Lively party chatter and thumping bassline in the room',
      params: { reverbType: 'room', reverbMix: 0.25, scene: 'party', bgVol: 0.48, duck: 0.45 },
    },
    {
      id: 'scene-thunderstorm',
      name: 'Thunderstorm',
      category: 'Backgrounds',
      desc: 'Heavy downpour and rolling thunder claps',
      params: { scene: 'thunderstorm', bgVol: 0.5, duck: 0.4 },
    },
    {
      id: 'scene-rain',
      name: 'Rainy Day',
      category: 'Backgrounds',
      desc: 'Steady rainfall pattering outside',
      params: { scene: 'rain', bgVol: 0.42, duck: 0.4 },
    },
    {
      id: 'scene-wind',
      name: 'Windy Mountain',
      category: 'Backgrounds',
      desc: 'Howling wind gusts across an open ridge',
      params: { scene: 'wind', bgVol: 0.48, duck: 0.4 },
    },
    {
      id: 'scene-cafe',
      name: 'Coffee Shop',
      category: 'Backgrounds',
      desc: 'Cozy cafe chatter and clinking espresso cups',
      params: { reverbType: 'room', reverbMix: 0.2, scene: 'cafe', bgVol: 0.42, duck: 0.45 },
    },
    {
      id: 'scene-city-street',
      name: 'Downtown Sidewalk',
      category: 'Backgrounds',
      desc: 'Passing traffic and distant horns on a busy street',
      params: { scene: 'city-street', bgVol: 0.42, duck: 0.45 },
    },
    {
      id: 'scene-office',
      name: 'Busy Office',
      category: 'Backgrounds',
      desc: 'Keyboard clicks, AC hum, and coworkers in the background',
      params: { reverbType: 'room', reverbMix: 0.18, scene: 'office', bgVol: 0.38, duck: 0.45 },
    },
    {
      id: 'scene-forest',
      name: 'Woodland Trail',
      category: 'Backgrounds',
      desc: 'Rustling leaves and chirping birds in the trees',
      params: { scene: 'forest', bgVol: 0.42, duck: 0.4 },
    },
    {
      id: 'scene-campfire',
      name: 'Around the Campfire',
      category: 'Backgrounds',
      desc: 'Crackling logs and warm night air',
      params: { scene: 'campfire', bgVol: 0.45, duck: 0.4 },
    },
    {
      id: 'scene-train',
      name: 'Passenger Train',
      category: 'Backgrounds',
      desc: 'Rhythmic rail clatter inside a moving coach',
      params: { reverbType: 'car', reverbMix: 0.22, scene: 'train', bgVol: 0.45, duck: 0.45 },
    },
    {
      id: 'scene-spaceship',
      name: 'Starship Bridge',
      category: 'Backgrounds',
      desc: 'Deep warp engine thrusters and bridge scanners',
      params: { reverbType: 'plate', reverbMix: 0.22, scene: 'spaceship', bgVol: 0.45, duck: 0.45 },
    },
    {
      id: 'scene-stadium',
      name: 'Stadium Crowd',
      category: 'Backgrounds',
      desc: 'Roaring open-air arena crowd',
      params: { reverbType: 'stadium', reverbMix: 0.28, scene: 'stadium', bgVol: 0.48, duck: 0.5 },
    },
    {
      id: 'scene-living-room',
      name: 'Living Room, TV On',
      category: 'Backgrounds',
      desc: 'Family room with the TV playing across the room',
      params: { scene: 'living-room-tv', bgVol: 0.4, duck: 0.4 },
    },
    {
      id: 'scene-airport-taxiway',
      name: 'Airport Taxiway',
      category: 'Backgrounds',
      desc: 'Jets idling and taxiing past, with a distant take-off',
      params: { scene: 'airport-taxiway', bgVol: 0.45, duck: 0.4 },
    },
    {
      id: 'scene-construction',
      name: 'Construction Site',
      category: 'Backgrounds',
      desc: 'Hammers, jackhammer, a saw and a reversing truck',
      params: { scene: 'construction', bgVol: 0.42, duck: 0.4 },
    },
    {
      id: 'scene-plant-room',
      name: 'Industrial Plant, Respirator On',
      category: 'Backgrounds',
      desc: 'Plant hall heard through a respirator: roar, pump drone, hum, clanks, valves, a far alarm',
      params: { scene: 'plant-room', bgVol: 0.45, duck: 0.4 },
    },

    // 6. Extra Sounds (background layer: stack several on top of a place)
    {
      id: 'sound-dog',
      name: 'Dog Barking',
      category: 'Extra Sounds',
      desc: 'A dog barking now and then inside the house',
      params: { scene: 'dog-barking', bgVol: 0.3 },
    },
    {
      id: 'sound-fan',
      name: 'Electric Fan',
      category: 'Extra Sounds',
      desc: 'Steady fan whoosh with blade flutter',
      params: { scene: 'fan', bgVol: 0.25 },
    },
    {
      id: 'sound-vacuum',
      name: 'Vacuum Cleaner',
      category: 'Extra Sounds',
      desc: 'Someone vacuuming in the next room',
      params: { scene: 'vacuum', bgVol: 0.25 },
    },
    {
      id: 'sound-typing',
      name: 'Keyboard Typing',
      category: 'Extra Sounds',
      desc: 'Typing at a desk nearby',
      params: { scene: 'keyboard-typing', bgVol: 0.35 },
    },
    {
      id: 'sound-phone',
      name: 'Phone Ringing',
      category: 'Extra Sounds',
      desc: 'A desk phone ringing nearby',
      params: { scene: 'phone-ringing', bgVol: 0.25 },
    },
    {
      id: 'sound-siren',
      name: 'Passing Siren',
      category: 'Extra Sounds',
      desc: 'Emergency siren driving past outside',
      params: { scene: 'siren', bgVol: 0.3 },
    },
    {
      id: 'sound-helicopter',
      name: 'Helicopter Overhead',
      category: 'Extra Sounds',
      desc: 'Helicopter flying over',
      params: { scene: 'helicopter', bgVol: 0.35 },
    },
    {
      id: 'sound-heart-monitor',
      name: 'Heart Monitor',
      category: 'Extra Sounds',
      desc: 'Bedside patient monitor beeping with the heartbeat',
      params: { scene: 'heart-monitor', bgVol: 0.28 },
    },
    {
      id: 'sound-crowd-chatter',
      name: 'Crowd Chatter',
      category: 'Extra Sounds',
      desc: 'Lots of people talking at once around you',
      params: { scene: 'crowd-chatter', bgVol: 0.35 },
    },
    {
      id: 'sound-clock',
      name: 'Clock Ticking',
      category: 'Extra Sounds',
      desc: 'A wall clock ticking in a quiet room',
      params: { scene: 'clock-ticking', bgVol: 0.3 },
    },
    {
      id: 'scene-hospital-room',
      name: 'Hospital Room',
      category: 'Backgrounds',
      desc: 'Heart monitor, ventilator and machines, voices down the hall',
      params: { reverbType: 'room', reverbMix: 0.15, scene: 'hospital-room', bgVol: 0.4, duck: 0.4 },
    },
    {
      id: 'scene-hospital-hallway',
      name: 'Hospital Hallway',
      category: 'Backgrounds',
      desc: 'Busy ward corridor: staff talking, footsteps, carts, pages and monitors',
      params: { scene: 'hospital-hallway', bgVol: 0.42, duck: 0.45 },
    },
    {
      id: 'scene-restaurant',
      name: 'Busy Restaurant',
      category: 'Backgrounds',
      desc: 'Full dining room: chatter, plates and cutlery, the kitchen bell',
      params: { reverbType: 'room', reverbMix: 0.18, scene: 'restaurant', bgVol: 0.42, duck: 0.45 },
    },

    // 7. Emotions (expression layer): how it is said; stacks on top of any voice or character
    {
      id: 'expr-sad',
      name: 'Sad',
      category: 'Emotions',
      desc: 'Lower, slower and flatter, with a soft, breathy voice',
      params: { exPitch: -1.5, intonation: 0.5, pace: 0.86, effort: -0.45, breath: 0.12, tremor: 0.08 },
    },
    {
      id: 'expr-crying',
      name: 'Crying',
      category: 'Emotions',
      desc: 'Shaky, breathy and broken up, on the verge of tears',
      params: { exPitch: 1.5, intonation: 1.3, pace: 0.88, effort: -0.2, breath: 0.3, tremor: 0.7 },
    },
    {
      id: 'expr-yelling',
      name: 'Yelling',
      category: 'Emotions',
      desc: 'Loud, strained and high, like shouting across a room',
      params: { exPitch: 3.5, intonation: 1.35, pace: 1.04, effort: 0.95 },
    },
    {
      id: 'expr-angry',
      name: 'Angry',
      category: 'Emotions',
      desc: 'Forceful and tense, with sharp rises and falls',
      params: { exPitch: 1.5, intonation: 1.5, pace: 1.08, effort: 0.65 },
    },
    {
      id: 'expr-happy',
      name: 'Happy',
      category: 'Emotions',
      desc: 'Brighter, lighter and more sing-song',
      params: { exPitch: 2, intonation: 1.45, pace: 1.06, effort: 0.2 },
    },
    {
      id: 'expr-excited',
      name: 'Excited',
      category: 'Emotions',
      desc: 'High energy: higher, faster, with big swings in pitch',
      params: { exPitch: 3, intonation: 1.75, pace: 1.14, effort: 0.45 },
    },
    {
      id: 'expr-scared',
      name: 'Scared',
      category: 'Emotions',
      desc: 'Nervous and quick, with a trembling voice',
      params: { exPitch: 2.5, intonation: 1.25, pace: 1.12, effort: -0.1, breath: 0.15, tremor: 0.5 },
    },
    {
      id: 'expr-tired',
      name: 'Tired',
      category: 'Emotions',
      desc: 'Low energy, slow and sleepy',
      params: { exPitch: -2, intonation: 0.45, pace: 0.82, effort: -0.6, breath: 0.15 },
    },
    {
      id: 'expr-bored',
      name: 'Bored',
      category: 'Emotions',
      desc: 'Flat, unimpressed monotone',
      params: { exPitch: -0.5, intonation: 0.2, pace: 0.92, effort: -0.25 },
    },
    {
      id: 'expr-whispering',
      name: 'Whispering',
      category: 'Emotions',
      desc: 'Hushed and secretive, all breath',
      params: { intonation: 0.85, pace: 0.95, effort: -0.55, breath: 1 },
    },
    {
      id: 'expr-calm',
      name: 'Calm',
      category: 'Emotions',
      desc: 'Slow, warm and soothing',
      params: { exPitch: -1, intonation: 0.75, pace: 0.9, effort: -0.3, breath: 0.05 },
    },
    {
      id: 'expr-confident',
      name: 'Confident',
      category: 'Emotions',
      desc: 'Steady and firm, a little deeper and fuller',
      params: { exPitch: -0.5, intonation: 1.15, pace: 0.97, effort: 0.35 },
    },

    // 8. Pitch & Pace (expression layer)
    {
      id: 'expr-higher',
      name: 'A Bit Higher',
      category: 'Pitch & Pace',
      desc: 'Raises the voice 3 semitones, same timbre',
      params: { exPitch: 3 },
    },
    {
      id: 'expr-lower',
      name: 'A Bit Lower',
      category: 'Pitch & Pace',
      desc: 'Lowers the voice 3 semitones, same timbre',
      params: { exPitch: -3 },
    },
    {
      id: 'expr-much-higher',
      name: 'Much Higher',
      category: 'Pitch & Pace',
      desc: 'Raises the voice 7 semitones',
      params: { exPitch: 7 },
    },
    {
      id: 'expr-much-lower',
      name: 'Much Lower',
      category: 'Pitch & Pace',
      desc: 'Lowers the voice 7 semitones',
      params: { exPitch: -7 },
    },
    {
      id: 'expr-faster',
      name: 'Faster',
      category: 'Pitch & Pace',
      desc: 'Talks about 20% faster at the same pitch',
      params: { pace: 1.2 },
    },
    {
      id: 'expr-slower',
      name: 'Slower',
      category: 'Pitch & Pace',
      desc: 'Talks about 20% slower at the same pitch',
      params: { pace: 0.82 },
    },
    {
      id: 'expr-monotone',
      name: 'Monotone',
      category: 'Pitch & Pace',
      desc: 'Takes the melody out: every word on one note',
      params: { intonation: 0 },
    },
    {
      id: 'expr-lively',
      name: 'More Expressive',
      category: 'Pitch & Pace',
      desc: 'Exaggerates every rise and fall of the voice',
      params: { intonation: 1.7 },
    },

    // --- Extended Cartoon & Characters (+26) ---
    {
      id: 'goblin',
      name: 'Sneaky Goblin',
      category: 'Cartoon & Characters',
      desc: 'Raspy, high-formant cave dweller with a cackling edge',
      params: { pitch: 5, formant: 6.5, speed: 1.08, whisper: 0.14, drive: 0.28, midFreq: 2300, midGain: 6, reverbType: 'cave', reverbMix: 0.24 },
    },
    {
      id: 'orc-warlord',
      name: 'Orc Warlord',
      category: 'Cartoon & Characters',
      desc: 'Brutal, chest-shaking war grunt with guttural grit',
      params: { pitch: -8, formant: -6, speed: 0.92, ringFreq: 48, ringMix: 0.25, drive: 0.45, compress: 0.7, reverbType: 'cave', reverbMix: 0.25 },
    },
    {
      id: 'pixie',
      name: 'Woodland Pixie',
      category: 'Cartoon & Characters',
      desc: 'Tiny, fluttering magical sprite with a sparkle chime',
      params: { pitch: 10, formant: 8.5, speed: 1.12, whisper: 0.1, vibratoRate: 7.5, vibratoDepth: 0.35, startStinger: 'magic-chime', reverbType: 'forest', reverbMix: 0.3 },
    },
    {
      id: 'gremlin',
      name: 'Mischievous Gremlin',
      category: 'Cartoon & Characters',
      desc: 'Hyper, scratchy little trouble-maker',
      params: { pitch: 6.5, formant: 7.5, speed: 1.15, ringFreq: 95, ringMix: 0.22, drive: 0.32, midFreq: 2100, midGain: 7 },
    },
    {
      id: 'cyborg',
      name: 'Cybernetic Enforcer',
      category: 'Cartoon & Characters',
      desc: 'Half-human, half-machine voice with low metallic lock',
      params: { pitch: -3, formant: -2.5, robot: 0.65, robotPitch: 90, ringFreq: 180, ringMix: 0.2, crushBits: 11, drive: 0.22, reverbType: 'plate', reverbMix: 0.22 },
    },
    {
      id: 'evil-ai',
      name: 'Rogue Mainframe AI',
      category: 'Cartoon & Characters',
      desc: 'Cold, clinical synthetic intelligence in a server vault',
      params: { pitch: 1, formant: 1.5, robot: 0.82, robotPitch: 145, echoTime: 0.04, echoFeedback: 0.45, echoMix: 0.28, startStinger: 'sci-fi-bleep', reverbType: 'chamber', reverbMix: 0.25 },
    },
    {
      id: 'android-butler',
      name: 'Polite Android',
      category: 'Cartoon & Characters',
      desc: 'Crisp, upper-register synth-servant vocoder',
      params: { pitch: 2, formant: 2, robot: 0.75, robotPitch: 165, midFreq: 2400, midGain: 4, reverbType: 'room', reverbMix: 0.2 },
    },
    {
      id: 'talking-doll',
      name: 'Pull-String Toy Doll',
      category: 'Cartoon & Characters',
      desc: 'Tiny plastic speaker inside a vintage pull-string doll',
      params: { pitch: 6, formant: 7, lowCut: 550, highCut: 3600, midFreq: 2200, midGain: 10, wow: 0.45, crackle: 0.2, reverbType: 'closet', reverbMix: 0.25 },
    },
    {
      id: 'ventriloquist-dummy',
      name: 'Ventriloquist Dummy',
      category: 'Cartoon & Characters',
      desc: 'Pinched, nasal wooden-jaw stage voice',
      params: { pitch: 3.5, formant: 5.5, lowCut: 320, midFreq: 1850, midGain: 11, compress: 0.6, reverbType: 'hall', reverbMix: 0.22 },
    },
    {
      id: 'banshee',
      name: 'Wailing Banshee',
      category: 'Cartoon & Characters',
      desc: 'Piercing, wind-swept spectral shriek with long echoes',
      params: { pitch: 5, formant: 4, whisper: 0.45, vibratoRate: 6.8, vibratoDepth: 1.1, reverbType: 'cistern', reverbMix: 0.6, echoTime: 0.36, echoFeedback: 0.55, echoMix: 0.4 },
    },
    {
      id: 'demon-lord',
      name: 'Abyssal Demon',
      category: 'Cartoon & Characters',
      desc: 'Sub-octave infernal voice with cavernous fire resonance',
      params: { pitch: -11, formant: -7.5, speed: 0.88, ringFreq: 32, ringMix: 0.4, drive: 0.5, reverbType: 'cistern', reverbMix: 0.45, echoTime: 0.32, echoMix: 0.25 },
    },
    {
      id: 'angelic-choir',
      name: 'Celestial Herald',
      category: 'Cartoon & Characters',
      desc: 'Bright, shimmering voice wrapped in cathedral light',
      params: { pitch: 4, formant: 3, whisper: 0.12, vibratoRate: 5.2, vibratoDepth: 0.3, reverbType: 'cathedral', reverbMix: 0.62, echoTime: 0.26, echoFeedback: 0.4, echoMix: 0.28, startStinger: 'magic-chime' },
    },
    {
      id: 'pirate-captain',
      name: 'Swashbuckling Pirate',
      category: 'Cartoon & Characters',
      desc: 'Gruff, sea-weathered captain barking orders on deck',
      params: { pitch: -3.5, formant: -2.5, whisper: 0.08, drive: 0.24, midFreq: 1400, midGain: 4.5, scene: 'harbor', bgVol: 0.32 },
    },
    {
      id: 'mad-scientist',
      name: 'Mad Scientist',
      category: 'Cartoon & Characters',
      desc: 'Manic, theatrical laboratory inventor with Tesla coil hum',
      params: { pitch: 2.5, formant: 1.5, speed: 1.08, vibratoRate: 7.2, vibratoDepth: 0.45, hum: 0.12, reverbType: 'chamber', reverbMix: 0.32, startStinger: 'laser-zap' },
    },
    {
      id: 'medieval-knight',
      name: 'Armored Knight',
      category: 'Cartoon & Characters',
      desc: 'Speaking from inside a closed steel visor helmet',
      params: { pitch: -1.5, formant: -1.5, lowCut: 260, highCut: 4200, midFreq: 1150, midGain: 8, reverbType: 'bucket', reverbMix: 0.48 },
    },
    {
      id: 'cave-troll',
      name: 'Stone Bridge Troll',
      category: 'Cartoon & Characters',
      desc: 'Thick, gravelly throat and heavy sluggish cadence',
      params: { pitch: -7.5, formant: -5.5, speed: 0.84, drive: 0.3, lowCut: 50, highCut: 4800, reverbType: 'tunnel', reverbMix: 0.35 },
    },
    {
      id: 'gnome',
      name: 'Garden Gnome',
      category: 'Cartoon & Characters',
      desc: 'Cheerful, pointy-hatted little woodland fellow',
      params: { pitch: 7.5, formant: 6.5, speed: 1.06, midFreq: 2000, midGain: 4 },
    },
    {
      id: 'vampire-count',
      name: 'Gothic Vampire',
      category: 'Cartoon & Characters',
      desc: 'Velvety, aristocratic baritone in a drafty stone castle',
      params: { pitch: -3, formant: -2, speed: 0.93, compress: 0.55, reverbType: 'cathedral', reverbMix: 0.36, scene: 'haunted-house', bgVol: 0.25 },
    },
    {
      id: 'zombie',
      name: 'Lurching Zombie',
      category: 'Cartoon & Characters',
      desc: 'Hollow, dragging undead groan with raspy air',
      params: { pitch: -6, formant: -4.5, speed: 0.72, whisper: 0.35, drive: 0.38, ringFreq: 26, ringMix: 0.25 },
    },
    {
      id: 'skeleton',
      name: 'Rattling Skeleton',
      category: 'Cartoon & Characters',
      desc: 'Dry, bony, hollow-skull resonance in a crypt',
      params: { pitch: 3, formant: 4.5, whisper: 0.25, lowCut: 380, midFreq: 2400, midGain: 7, reverbType: 'cave', reverbMix: 0.32 },
    },
    {
      id: 'merperson',
      name: 'Deep Sea Siren',
      category: 'Cartoon & Characters',
      desc: 'Shimmering aquatic voice singing through ocean currents',
      params: { pitch: 3, formant: 2.5, vibratoRate: 5.8, vibratoDepth: 0.65, wow: 0.3, reverbType: 'cistern', reverbMix: 0.45, echoTime: 0.3, echoMix: 0.3, scene: 'underwater', bgVol: 0.35 },
    },
    {
      id: 'cosmic-entity',
      name: 'Cosmic Oracle',
      category: 'Cartoon & Characters',
      desc: 'Vast, multi-layered astral presence echoing across space',
      params: { pitch: -4, formant: 3, robot: 0.28, robotPitch: 110, reverbType: 'cathedral', reverbMix: 0.55, echoTime: 0.45, echoFeedback: 0.55, echoMix: 0.38 },
    },
    {
      id: 'glitch-hologram',
      name: 'Failing Hologram',
      category: 'Cartoon & Characters',
      desc: 'Flickering projection with tape flutter, bit-drop, and power-down',
      params: { pitch: 1, robot: 0.45, robotPitch: 135, crushBits: 7, crushRate: 4, wow: 0.75, static: 0.14, endStinger: 'power-down' },
    },
    {
      id: 'superhero',
      name: 'Masked Vigilante',
      category: 'Cartoon & Characters',
      desc: 'Deep, gravelly rooftop voice with heavy chest compression',
      params: { pitch: -4.5, formant: -3, whisper: 0.12, drive: 0.28, compress: 0.85, lowCut: 70, midFreq: 1800, midGain: 4 },
    },
    {
      id: 'squeaky-toy',
      name: 'Rubber Squeaky Toy',
      category: 'Cartoon & Characters',
      desc: 'Ultra-high, pinched rubber squeeze-toy voice',
      params: { pitch: 14, formant: 12, speed: 1.18, lowCut: 450, midFreq: 2800, midGain: 8, startStinger: 'boing' },
    },
    {
      id: 'sad-clown',
      name: 'Circus Clown',
      category: 'Cartoon & Characters',
      desc: 'Bouncy carnival voice ending with a sad trombone wah-wah',
      params: { pitch: 4, formant: 5, vibratoRate: 6, vibratoDepth: 0.4, endStinger: 'sad-trombone', scene: 'carnival', bgVol: 0.28 },
    },

    // --- Extended Animals (+22) ---
    {
      id: 'wolf',
      name: 'Timber Wolf',
      category: 'Animals',
      desc: 'Deep, resonant pack howl echoing through the night woods',
      params: { pitch: -5, formant: -4.5, speed: 0.9, vibratoRate: 4.2, vibratoDepth: 0.45, reverbType: 'forest', reverbMix: 0.38, scene: 'night', bgVol: 0.32 },
    },
    {
      id: 'owl',
      name: 'Barn Owl',
      category: 'Animals',
      desc: 'Hollow, rounded hoot timbre in the midnight trees',
      params: { pitch: -2, formant: -5, whisper: 0.18, lowCut: 220, highCut: 2600, midFreq: 680, midGain: 9, reverbType: 'forest', reverbMix: 0.35, scene: 'night', bgVol: 0.3 },
    },
    {
      id: 'crow',
      name: 'Croaking Raven',
      category: 'Animals',
      desc: 'Harsh, raspy corvid caw with throat rattle',
      params: { pitch: 4, formant: 6, ringFreq: 65, ringMix: 0.38, drive: 0.48, lowCut: 380, midFreq: 2100, midGain: 9 },
    },
    {
      id: 'duck',
      name: 'Quacking Duck',
      category: 'Animals',
      desc: 'Pinched, honky bill resonance by a stream',
      params: { pitch: 5, formant: 8.5, ringFreq: 85, ringMix: 0.28, lowCut: 420, midFreq: 1950, midGain: 12, drive: 0.3, scene: 'river-stream', bgVol: 0.3 },
    },
    {
      id: 'chicken',
      name: 'Barnyard Hen',
      category: 'Animals',
      desc: 'Jerky, fluttering cluck with rapid pitch warble',
      params: { pitch: 8, formant: 9, speed: 1.12, vibratoRate: 11.5, vibratoDepth: 1.4, midFreq: 2300, midGain: 7 },
    },
    {
      id: 'rooster',
      name: 'Morning Rooster',
      category: 'Animals',
      desc: 'Bright, brassy crowing voice with wide vibrato',
      params: { pitch: 7, formant: 7.5, vibratoRate: 9.5, vibratoDepth: 1.1, drive: 0.32, midFreq: 2500, midGain: 8 },
    },
    {
      id: 'pig',
      name: 'Snorting Pig',
      category: 'Animals',
      desc: 'Thick, nasal barnyard grunt with low throat rumble',
      params: { pitch: -3, formant: -4, ringFreq: 34, ringMix: 0.35, midFreq: 950, midGain: 8, drive: 0.25 },
    },
    {
      id: 'horse',
      name: 'Whinnying Stallion',
      category: 'Animals',
      desc: 'High, fluttering equine neigh with strong vibrato',
      params: { pitch: 4, formant: -2, vibratoRate: 10.5, vibratoDepth: 1.9, midFreq: 1700, midGain: 5 },
    },
    {
      id: 'cow',
      name: 'Lowing Cow',
      category: 'Animals',
      desc: 'Deep, drawn-out pastoral moo with warm chest resonance',
      params: { pitch: -6, formant: -6, speed: 0.82, lowCut: 60, highCut: 3200, midFreq: 520, midGain: 7 },
    },
    {
      id: 'sheep',
      name: 'Bleating Sheep',
      category: 'Animals',
      desc: 'Nasal, tremolo-heavy wooly bleat',
      params: { pitch: 3, formant: 4.5, vibratoRate: 9.8, vibratoDepth: 1.5, midFreq: 1650, midGain: 8 },
    },
    {
      id: 'goat',
      name: 'Mountain Goat',
      category: 'Animals',
      desc: 'Sharp, shaky high bleat on a windy ridge',
      params: { pitch: 4.5, formant: 5.5, vibratoRate: 11, vibratoDepth: 1.8, drive: 0.22, midFreq: 1900, midGain: 8, scene: 'wind', bgVol: 0.28 },
    },
    {
      id: 'elephant',
      name: 'Trumpeting Elephant',
      category: 'Animals',
      desc: 'Brassy trunk blast with deep body resonance',
      params: { pitch: -5, formant: -7, drive: 0.45, lowCut: 75, midFreq: 1250, midGain: 10, reverbType: 'forest', reverbMix: 0.25 },
    },
    {
      id: 'gorilla',
      name: 'Silverback Gorilla',
      category: 'Animals',
      desc: 'Immense, chest-thumping jungle primate',
      params: { pitch: -10, formant: -8.5, speed: 0.88, drive: 0.35, compress: 0.75, scene: 'jungle', bgVol: 0.35 },
    },
    {
      id: 'snake',
      name: 'Venomous Viper',
      category: 'Animals',
      desc: 'Sibilant, unvoiced slithering hiss',
      params: { pitch: 2, formant: 5, whisper: 0.88, speed: 0.9, lowCut: 1200, midFreq: 3800, midGain: 8 },
    },
    {
      id: 'cricket',
      name: 'Night Cricket',
      category: 'Animals',
      desc: 'Tiny, high-frequency stridulating chirp',
      params: { pitch: 16, formant: 12, speed: 1.22, ringFreq: 45, ringMix: 0.4, lowCut: 800, scene: 'night', bgVol: 0.32 },
    },
    {
      id: 'mosquito',
      name: 'Whining Mosquito',
      category: 'Animals',
      desc: 'Thin, irritatingly high-pitched wing whine',
      params: { pitch: 15, formant: 11, ringFreq: 380, ringMix: 0.35, lowCut: 900, midFreq: 3200, midGain: 10, drive: 0.3 },
    },
    {
      id: 'seal',
      name: 'Harbor Seal',
      category: 'Animals',
      desc: 'Wet, resonant coastal bark on the docks',
      params: { pitch: -1, formant: -3.5, vibratoRate: 6.5, vibratoDepth: 0.6, midFreq: 1100, midGain: 7, scene: 'harbor', bgVol: 0.35 },
    },
    {
      id: 'bat',
      name: 'Cave Bat',
      category: 'Animals',
      desc: 'Ultrasonic-style clicks and squeaks in a dripping cavern',
      params: { pitch: 14, formant: 10.5, speed: 1.2, reverbType: 'cave', reverbMix: 0.45, echoTime: 0.09, echoFeedback: 0.45, echoMix: 0.35, scene: 'cave-drips', bgVol: 0.35 },
    },
    {
      id: 'hyena',
      name: 'Laughing Hyena',
      category: 'Animals',
      desc: 'Whooping, manic pitch-jumping predator cackle',
      params: { pitch: 5.5, formant: 4, speed: 1.1, vibratoRate: 9.2, vibratoDepth: 1.5, drive: 0.28, midFreq: 1950, midGain: 6 },
    },
    {
      id: 'tiger',
      name: 'Bengal Tiger',
      category: 'Animals',
      desc: 'Deep jungle snarl with ferocious sub-growl',
      params: { pitch: -10.5, formant: -7.5, ringFreq: 38, ringMix: 0.32, drive: 0.48, scene: 'jungle', bgVol: 0.32 },
    },
    {
      id: 'seagull',
      name: 'Coastal Seagull',
      category: 'Animals',
      desc: 'Piercing, nasal harbor cry over ocean waves',
      params: { pitch: 9, formant: 8, vibratoRate: 7, vibratoDepth: 0.65, lowCut: 450, midFreq: 2400, midGain: 9, scene: 'harbor', bgVol: 0.38 },
    },
    {
      id: 'alligator',
      name: 'Swamp Alligator',
      category: 'Animals',
      desc: 'Sub-bass bellow vibrating the bayou water',
      params: { pitch: -12, formant: -9, speed: 0.85, ringFreq: 22, ringMix: 0.45, drive: 0.4, scene: 'swamp', bgVol: 0.38 },
    },

    // --- Extended Emotions (+22, expression layer ONLY) ---
    {
      id: 'expr-nervous',
      name: 'Nervous',
      category: 'Emotions',
      desc: 'Slightly hurried and hesitant, with a light flutter in the voice',
      params: { exPitch: 1.5, intonation: 1.15, pace: 1.08, effort: -0.15, breath: 0.1, tremor: 0.28 },
    },
    {
      id: 'expr-panicked',
      name: 'Panicked',
      category: 'Emotions',
      desc: 'Breathless, high, fast, and trembling',
      params: { exPitch: 3.5, intonation: 1.6, pace: 1.22, effort: 0.35, breath: 0.22, tremor: 0.55 },
    },
    {
      id: 'expr-terrified',
      name: 'Terrified',
      category: 'Emotions',
      desc: 'Frozen in fear: high, shaky, and gasping for air',
      params: { exPitch: 4, intonation: 1.4, pace: 1.15, effort: 0.1, breath: 0.35, tremor: 0.82 },
    },
    {
      id: 'expr-sobbing',
      name: 'Sobbing',
      category: 'Emotions',
      desc: 'Deeply broken up and shaking with heavy breath',
      params: { exPitch: 2, intonation: 1.45, pace: 0.82, effort: -0.25, breath: 0.42, tremor: 0.88 },
    },
    {
      id: 'expr-heartbroken',
      name: 'Heartbroken',
      category: 'Emotions',
      desc: 'Quiet, heavy-hearted, slow, and fragile',
      params: { exPitch: -1, intonation: 0.55, pace: 0.84, effort: -0.5, breath: 0.22, tremor: 0.32 },
    },
    {
      id: 'expr-furious',
      name: 'Furious',
      category: 'Emotions',
      desc: 'Hard, driving vocal effort with wide, aggressive inflections',
      params: { exPitch: 2.5, intonation: 1.65, pace: 1.1, effort: 0.85, tremor: 0.12 },
    },
    {
      id: 'expr-enraged',
      name: 'Enraged',
      category: 'Emotions',
      desc: 'Maximum vocal strain and intensity, shaking with rage',
      params: { exPitch: 4, intonation: 1.8, pace: 1.06, effort: 1, tremor: 0.25 },
    },
    {
      id: 'expr-cheerful',
      name: 'Cheerful',
      category: 'Emotions',
      desc: 'Warm, upbeat, and welcoming',
      params: { exPitch: 1.5, intonation: 1.35, pace: 1.05, effort: 0.15 },
    },
    {
      id: 'expr-ecstatic',
      name: 'Ecstatic',
      category: 'Emotions',
      desc: 'Overjoyed, fast, bright, and bubbling with energy',
      params: { exPitch: 3.5, intonation: 1.9, pace: 1.18, effort: 0.5 },
    },
    {
      id: 'expr-playful',
      name: 'Playful',
      category: 'Emotions',
      desc: 'Bouncy, teasing melody with a light touch',
      params: { exPitch: 1.5, intonation: 1.6, pace: 1.04, effort: 0.05, breath: 0.06 },
    },
    {
      id: 'expr-sarcastic',
      name: 'Sarcastic',
      category: 'Emotions',
      desc: 'Dry, drawn-out delivery with exaggerated pitch drops',
      params: { exPitch: -1, intonation: 1.55, pace: 0.9, effort: -0.1 },
    },
    {
      id: 'expr-deadpan',
      name: 'Deadpan',
      category: 'Emotions',
      desc: 'Bone-dry, low-effort, stone-faced delivery',
      params: { exPitch: -1, intonation: 0.15, pace: 0.95, effort: -0.3 },
    },
    {
      id: 'expr-exhausted',
      name: 'Exhausted',
      category: 'Emotions',
      desc: 'Completely drained, slow, and out of breath',
      params: { exPitch: -2.5, intonation: 0.4, pace: 0.78, effort: -0.7, breath: 0.35, tremor: 0.15 },
    },
    {
      id: 'expr-sleepy',
      name: 'Sleepy & Drowsy',
      category: 'Emotions',
      desc: 'Drifting off to sleep: slow, soft, and warm',
      params: { exPitch: -2, intonation: 0.35, pace: 0.76, effort: -0.65, breath: 0.2 },
    },
    {
      id: 'expr-shy',
      name: 'Shy & Timid',
      category: 'Emotions',
      desc: 'Quiet, slightly higher, tentative, and soft-spoken',
      params: { exPitch: 1.5, intonation: 0.75, pace: 0.94, effort: -0.5, breath: 0.18, tremor: 0.12 },
    },
    {
      id: 'expr-warm-intimate',
      name: 'Warm & Intimate',
      category: 'Emotions',
      desc: 'Close, gentle, unhurried, and softly breathy',
      params: { exPitch: -0.5, intonation: 0.85, pace: 0.91, effort: -0.4, breath: 0.22 },
    },
    {
      id: 'expr-commanding',
      name: 'Commanding',
      category: 'Emotions',
      desc: 'Projected, deliberate, firm, and unmistakable',
      params: { exPitch: -1, intonation: 1.2, pace: 0.95, effort: 0.6 },
    },
    {
      id: 'expr-pleading',
      name: 'Pleading',
      category: 'Emotions',
      desc: 'Earnest, lifted pitch with a vulnerable quaver',
      params: { exPitch: 2, intonation: 1.4, pace: 0.96, effort: 0.1, breath: 0.14, tremor: 0.38 },
    },
    {
      id: 'expr-shocked',
      name: 'Shocked',
      category: 'Emotions',
      desc: 'Sudden, high-pitched disbelief with breathless energy',
      params: { exPitch: 3, intonation: 1.7, pace: 1.12, effort: 0.25, breath: 0.2, tremor: 0.2 },
    },
    {
      id: 'expr-relieved',
      name: 'Relieved',
      category: 'Emotions',
      desc: 'Relaxing exhale: softer, slower, and settling down',
      params: { exPitch: -0.5, intonation: 0.9, pace: 0.9, effort: -0.35, breath: 0.25 },
    },
    {
      id: 'expr-suspicious',
      name: 'Suspicious',
      category: 'Emotions',
      desc: 'Guarded, narrowed delivery with careful pacing',
      params: { exPitch: -0.5, intonation: 0.65, pace: 0.92, effort: -0.15 },
    },
    {
      id: 'expr-dramatic',
      name: 'Dramatic Stage',
      category: 'Emotions',
      desc: 'Grand, theatrical projection with sweeping melody',
      params: { exPitch: 0.5, intonation: 2.0, pace: 0.93, effort: 0.5 },
    },

    // --- Extended Pitch & Pace (+16, expression layer ONLY) ---
    {
      id: 'expr-slightly-higher',
      name: 'Subtle Lift (+1.5 st)',
      category: 'Pitch & Pace',
      desc: 'Nudges pitch up 1.5 semitones for a slightly brighter read',
      params: { exPitch: 1.5 },
    },
    {
      id: 'expr-slightly-lower',
      name: 'Subtle Drop (-1.5 st)',
      category: 'Pitch & Pace',
      desc: 'Nudges pitch down 1.5 semitones for extra gravitas',
      params: { exPitch: -1.5 },
    },
    {
      id: 'expr-fifth-up',
      name: 'Fifth Higher (+5 st)',
      category: 'Pitch & Pace',
      desc: 'Raises the voice 5 semitones',
      params: { exPitch: 5 },
    },
    {
      id: 'expr-fifth-down',
      name: 'Fifth Lower (-5 st)',
      category: 'Pitch & Pace',
      desc: 'Lowers the voice 5 semitones',
      params: { exPitch: -5 },
    },
    {
      id: 'expr-octave-up',
      name: 'Full Octave Up (+12 st)',
      category: 'Pitch & Pace',
      desc: 'Doubles the fundamental pitch (+12 semitones)',
      params: { exPitch: 12 },
    },
    {
      id: 'expr-octave-down',
      name: 'Full Octave Down (-12 st)',
      category: 'Pitch & Pace',
      desc: 'Halves the fundamental pitch (-12 semitones)',
      params: { exPitch: -12 },
    },
    {
      id: 'expr-brisk',
      name: 'Brisk Pace (1.1x)',
      category: 'Pitch & Pace',
      desc: 'Tightens delivery speed by 10% without altering pitch',
      params: { pace: 1.1 },
    },
    {
      id: 'expr-rapid',
      name: 'Rapid Fire (1.35x)',
      category: 'Pitch & Pace',
      desc: 'Fast-talking disclaimer speed (35% faster)',
      params: { pace: 1.35 },
    },
    {
      id: 'expr-max-speed',
      name: 'Top Speed (1.5x)',
      category: 'Pitch & Pace',
      desc: 'Maximum expression pace (50% faster) at normal pitch',
      params: { pace: 1.5 },
    },
    {
      id: 'expr-unhurried',
      name: 'Unhurried (0.9x)',
      category: 'Pitch & Pace',
      desc: 'Relaxed, deliberate pacing (10% slower)',
      params: { pace: 0.9 },
    },
    {
      id: 'expr-slow-drag',
      name: 'Slow Drag (0.65x)',
      category: 'Pitch & Pace',
      desc: 'Heavy, drawn-out tempo at two-thirds speed',
      params: { pace: 0.65 },
    },
    {
      id: 'expr-sing-song',
      name: 'Sing-Song Melody',
      category: 'Pitch & Pace',
      desc: 'Doubles the natural pitch contour into a musical lilt',
      params: { intonation: 2.2 },
    },
    {
      id: 'expr-subdued-melody',
      name: 'Subdued Melody',
      category: 'Pitch & Pace',
      desc: 'Smooths out pitch swings to half their normal range',
      params: { intonation: 0.5 },
    },
    {
      id: 'expr-newsreader',
      name: 'Newsreader Cadence',
      category: 'Pitch & Pace',
      desc: 'Brisk, projected, and lively broadcast inflection',
      params: { intonation: 1.35, pace: 1.06, effort: 0.25 },
    },
    {
      id: 'expr-quaver',
      name: 'Aged Quaver',
      category: 'Pitch & Pace',
      desc: 'Adds a gentle, steady vocal tremor and unhurried pace',
      params: { pace: 0.9, tremor: 0.45 },
    },
    {
      id: 'expr-airy-rush',
      name: 'Breathless Rush',
      category: 'Pitch & Pace',
      desc: 'Quick, airy delivery like speaking after running',
      params: { pace: 1.18, breath: 0.32, effort: -0.1 },
    },

    // --- Extended Radio & Broadcast (+22) ---
    {
      id: 'cb-radio',
      name: 'CB Trucker Radio',
      category: 'Radio & Broadcast',
      desc: 'Breaker 1-9: gritty citizen-band sideband with squelch and static',
      params: { lowCut: 480, highCut: 2800, midFreq: 1550, midGain: 11, drive: 0.52, compress: 0.8, static: 0.24, startStinger: 'squelch', endStinger: 'roger' },
    },
    {
      id: 'shortwave',
      name: 'Shortwave World Band',
      category: 'Radio & Broadcast',
      desc: 'Drifting ionospheric skywave reception with carrier heterodyne',
      params: { lowCut: 520, highCut: 2600, midFreq: 1350, midGain: 9, drive: 0.35, wow: 0.65, static: 0.32, ringFreq: 15, ringMix: 0.18 },
    },
    {
      id: 'wwii-field-radio',
      name: 'WWII Field Transceiver',
      category: 'Radio & Broadcast',
      desc: '1940s tube pack-radio with heavy carbon-mic grit and static',
      params: { lowCut: 580, highCut: 2450, midFreq: 1400, midGain: 12, drive: 0.6, compress: 0.8, static: 0.28, crackle: 0.22, startStinger: 'squelch', endStinger: 'squelch' },
    },
    {
      id: 'submarine-comms',
      name: 'Submarine Sonar Comms',
      category: 'Radio & Broadcast',
      desc: 'Naval intercom preceded by a sonar ping over hull ambience',
      params: { lowCut: 380, highCut: 3200, midFreq: 1450, midGain: 8, drive: 0.28, compress: 0.7, reverbType: 'bucket', reverbMix: 0.25, startStinger: 'sonar-ping', scene: 'submarine', bgVol: 0.38 },
    },
    {
      id: 'air-traffic-control',
      name: 'Air Traffic Control',
      category: 'Radio & Broadcast',
      desc: 'Crisp VHF aviation band with squelch tail',
      params: { lowCut: 420, highCut: 3100, midFreq: 1750, midGain: 8.5, drive: 0.3, compress: 0.78, static: 0.14, startStinger: 'squelch', endStinger: 'squelch' },
    },
    {
      id: 'fighter-pilot',
      name: 'Fighter Jet Oxygen Mask',
      category: 'Radio & Broadcast',
      desc: 'Tight mask resonance and clipped tactical radio over jet roar',
      params: { lowCut: 460, highCut: 2950, midFreq: 1250, midGain: 10, drive: 0.45, compress: 0.85, static: 0.16, reverbType: 'closet', reverbMix: 0.3, startStinger: 'squelch', endStinger: 'roger', scene: 'airport-runway', bgVol: 0.35 },
    },
    {
      id: 'race-team-radio',
      name: 'Pit Wall Telemetry Radio',
      category: 'Radio & Broadcast',
      desc: 'Heavily brickwalled digital motorsport headset',
      params: { crushBits: 10, crushRate: 2, lowCut: 500, highCut: 3200, midFreq: 1850, midGain: 10, drive: 0.42, compress: 0.88, startStinger: 'roger', endStinger: 'roger' },
    },
    {
      id: 'supermarket-pa',
      name: 'Supermarket Paging PA',
      category: 'Radio & Broadcast',
      desc: 'Cleanup on aisle 4: ceiling horn speaker over store ambience',
      params: { lowCut: 360, highCut: 3800, midFreq: 1650, midGain: 7, drive: 0.2, compress: 0.65, reverbType: 'hall', reverbMix: 0.32, startStinger: 'pa-chime', scene: 'supermarket', bgVol: 0.35 },
    },
    {
      id: 'train-station-pa',
      name: 'Grand Concourse PA',
      category: 'Radio & Broadcast',
      desc: 'Echoing rail-terminal departure announcement',
      params: { lowCut: 300, highCut: 4000, midFreq: 1550, midGain: 6.5, compress: 0.65, reverbType: 'cathedral', reverbMix: 0.48, echoTime: 0.28, echoFeedback: 0.35, echoMix: 0.28, startStinger: 'pa-chime', scene: 'subway-station', bgVol: 0.35 },
    },
    {
      id: 'subway-conductor',
      name: 'Subway Car Conductor',
      category: 'Radio & Broadcast',
      desc: 'Overdriven transit intercom inside a rattling subway car',
      params: { lowCut: 540, highCut: 2750, midFreq: 1500, midGain: 11, drive: 0.55, compress: 0.8, startStinger: 'cabin-chime', scene: 'subway-car', bgVol: 0.4 },
    },
    {
      id: 'hospital-page',
      name: 'Hospital Overhead Page',
      category: 'Radio & Broadcast',
      desc: 'Corridor ceiling speaker paging a doctor down the ward',
      params: { lowCut: 350, highCut: 3900, midFreq: 1600, midGain: 6, compress: 0.65, reverbType: 'stairwell', reverbMix: 0.3, startStinger: 'cabin-chime', scene: 'hospital-hallway', bgVol: 0.35 },
    },
    {
      id: 'courtroom-mic',
      name: 'Courtroom Podium Mic',
      category: 'Radio & Broadcast',
      desc: 'Gavel strikes followed by a gooseneck microphone in a wood-paneled hall',
      params: { lowCut: 150, highCut: 7500, midFreq: 2100, midGain: 4.5, compress: 0.6, reverbType: 'hall', reverbMix: 0.28, startStinger: 'gavel-bang' },
    },
    {
      id: 'late-night-fm',
      name: 'Late Night FM DJ',
      category: 'Radio & Broadcast',
      desc: 'Silk-smooth, warm proximity broadcast compressor',
      params: { lowCut: 55, highCut: 14000, midFreq: 2600, midGain: 2.5, drive: 0.08, compress: 0.82, reverbType: 'booth', reverbMix: 0.12 },
    },
    {
      id: 'vintage-crooner',
      name: '1950s Crooner Broadcast',
      category: 'Radio & Broadcast',
      desc: 'Warm tube saturation with lush studio plate reverb',
      params: { lowCut: 90, highCut: 6800, midFreq: 1400, midGain: 3.5, drive: 0.18, compress: 0.6, crackle: 0.08, reverbType: 'plate', reverbMix: 0.36 },
    },
    {
      id: 'vintage-tv',
      name: '1960s Black & White TV',
      category: 'Radio & Broadcast',
      desc: 'Small living-room cabinet speaker with tube hum and channel static',
      params: { lowCut: 320, highCut: 4200, midFreq: 1650, midGain: 6.5, drive: 0.25, compress: 0.65, hum: 0.1, startStinger: 'tv-static', reverbType: 'room', reverbMix: 0.2 },
    },
    {
      id: 'emergency-alert',
      name: 'Emergency Broadcast',
      category: 'Radio & Broadcast',
      desc: 'Harsh civil-defense alert tone into compressed weather radio',
      params: { lowCut: 450, highCut: 3100, midFreq: 1800, midGain: 9, drive: 0.42, compress: 0.85, static: 0.15, startStinger: 'censor-beep', endStinger: 'censor-beep' },
    },
    {
      id: 'baby-monitor',
      name: 'Nursery Baby Monitor',
      category: 'Radio & Broadcast',
      desc: 'Gated 900 MHz wireless nursery receiver with hiss',
      params: { lowCut: 480, highCut: 3000, midFreq: 1700, midGain: 8, drive: 0.3, compress: 0.85, hiss: 0.2, static: 0.1, reverbType: 'room', reverbMix: 0.22 },
    },
    {
      id: 'toy-walkie',
      name: 'Kids Toy Walkie-Talkie',
      category: 'Radio & Broadcast',
      desc: 'Lo-fi plastic transceiver with heavy bit-crunch and squelch',
      params: { crushBits: 7, crushRate: 3, lowCut: 620, highCut: 2600, midFreq: 1800, midGain: 12, drive: 0.58, static: 0.25, startStinger: 'squelch', endStinger: 'roger' },
    },
    {
      id: 'spacesuit-comm',
      name: 'EVA Spacesuit Helmet',
      category: 'Radio & Broadcast',
      desc: 'Close helmet mic with NASA Quindar tones in deep space',
      params: { lowCut: 390, highCut: 3300, midFreq: 1550, midGain: 7.5, drive: 0.28, compress: 0.75, reverbType: 'bucket', reverbMix: 0.28, startStinger: 'quindar-in', endStinger: 'quindar-out' },
    },
    {
      id: 'bunker-intercom',
      name: 'Underground Bunker PA',
      category: 'Radio & Broadcast',
      desc: 'Metallic horn speaker echoing down a concrete corridor',
      params: { lowCut: 440, highCut: 3400, midFreq: 1650, midGain: 9, drive: 0.4, compress: 0.7, reverbType: 'tunnel', reverbMix: 0.42, echoTime: 0.2, echoMix: 0.22 },
    },
    {
      id: 'answering-machine',
      name: '1990s Answering Machine',
      category: 'Radio & Broadcast',
      desc: 'Leave a message after the beep: microcassette phone recorder',
      params: { lowCut: 420, highCut: 3100, midFreq: 1450, midGain: 8.5, drive: 0.32, wow: 0.45, hiss: 0.16, startStinger: 'censor-beep', endStinger: 'phone-hangup' },
    },
    {
      id: 'boxing-announcer',
      name: 'Ringside Fight Announcer',
      category: 'Radio & Broadcast',
      desc: 'Triple ringside bell into a booming arena microphone',
      params: { lowCut: 140, highCut: 7000, midFreq: 1900, midGain: 5, drive: 0.18, compress: 0.75, reverbType: 'stadium', reverbMix: 0.38, echoTime: 0.22, echoMix: 0.28, startStinger: 'boxing-bell', scene: 'stadium', bgVol: 0.4, duck: 0.55 },
    },

    // --- Extended Microphones & Devices (+18) ---
    {
      id: 'ribbon-mic',
      name: '1930s Velocity Ribbon Mic',
      category: 'Microphones & Devices',
      desc: 'Silky, dark figure-8 vintage broadcast ribbon with warm proximity',
      params: { lowCut: 50, highCut: 7200, midFreq: 420, midGain: 4.5, drive: 0.1, compress: 0.5, hum: 0.04, bgTone: 1 },
    },
    {
      id: 'tube-condenser',
      name: 'Studio Tube Condenser',
      category: 'Microphones & Devices',
      desc: 'Airy, polished large-diaphragm vocal mic with gentle saturation',
      params: { lowCut: 75, highCut: 18000, midFreq: 3800, midGain: 3.5, drive: 0.06, compress: 0.55, bgTone: 0 },
    },
    {
      id: 'stage-dynamic',
      name: 'Handheld Stage Mic',
      category: 'Microphones & Devices',
      desc: 'Punchy cardioid dynamic mic with presence peak',
      params: { lowCut: 110, highCut: 11000, midFreq: 2900, midGain: 4.5, drive: 0.08, compress: 0.6, bgTone: 1 },
    },
    {
      id: 'lavalier-mic',
      name: 'Clip-On Shirt Lavalier',
      category: 'Microphones & Devices',
      desc: 'Chest-mounted omni lapel mic with warm low-mid boost',
      params: { lowCut: 130, highCut: 10000, midFreq: 750, midGain: 3.5, compress: 0.65, hiss: 0.03, bgTone: 1 },
    },
    {
      id: 'camcorder-mic',
      name: '90s VHS Camcorder Mic',
      category: 'Microphones & Devices',
      desc: 'Built-in electret condenser with tape flutter and AGC pumping',
      params: { lowCut: 240, highCut: 6200, midFreq: 2100, midGain: 5, compress: 0.85, wow: 0.35, hiss: 0.14, bgTone: 1, reverbType: 'room', reverbMix: 0.22 },
    },
    {
      id: 'flip-phone',
      name: '2000s Flip Phone',
      category: 'Microphones & Devices',
      desc: 'Early GSM cell codec with crunchy 8-bit quantization',
      params: { crushBits: 9, crushRate: 3, lowCut: 380, highCut: 3200, midFreq: 1450, midGain: 7.5, drive: 0.28, compress: 0.8, bgTone: 1 },
    },
    {
      id: 'bad-cell',
      name: 'One-Bar Cell Reception',
      category: 'Microphones & Devices',
      desc: 'heavily downsampled, breaking-up mobile call',
      params: { crushBits: 6, crushRate: 6, lowCut: 450, highCut: 2800, midFreq: 1600, midGain: 8, drive: 0.35, compress: 0.85, bgTone: 1 },
    },
    {
      id: 'bad-voip',
      name: 'Lagky Video Call',
      category: 'Microphones & Devices',
      desc: 'Over-compressed webinar audio with metallic aliasing',
      params: { robot: 0.18, robotPitch: 130, crushBits: 8, crushRate: 4, lowCut: 280, highCut: 4800, midFreq: 2200, midGain: 5, compress: 0.85, bgTone: 1, reverbType: 'room', reverbMix: 0.2 },
    },
    {
      id: 'smart-speaker',
      name: 'Across-Room Smart Speaker',
      category: 'Microphones & Devices',
      desc: 'Far-field microphone array picking up a voice across the kitchen',
      params: { lowCut: 280, highCut: 5800, midFreq: 1800, midGain: 4.5, compress: 0.88, hiss: 0.06, bgTone: 1, reverbType: 'room', reverbMix: 0.38 },
    },
    {
      id: 'dictaphone',
      name: 'Pocket Dictaphone',
      category: 'Microphones & Devices',
      desc: 'Handheld microcassette recorder for detective field notes',
      params: { lowCut: 420, highCut: 3600, midFreq: 1650, midGain: 8, drive: 0.3, compress: 0.78, wow: 0.5, hiss: 0.18, bgTone: 1 },
    },
    {
      id: 'wax-cylinder',
      name: '1890s Wax Cylinder',
      category: 'Microphones & Devices',
      desc: 'Acoustic brass horn cutting into rotating paraffin wax',
      params: { lowCut: 680, highCut: 2200, midFreq: 1250, midGain: 14, drive: 0.48, wow: 0.8, crackle: 0.65, hiss: 0.25, bgTone: 1 },
    },
    {
      id: 'boombox-tape',
      name: 'Dubbed Cassette Tape',
      category: 'Microphones & Devices',
      desc: 'Worn ferric tape with warm saturation, hiss, and capstan wow',
      params: { lowCut: 140, highCut: 5500, midFreq: 1200, midGain: 3.5, drive: 0.22, compress: 0.65, wow: 0.48, hiss: 0.16, bgTone: 1 },
    },
    {
      id: 'throat-mic',
      name: 'Tactical Throat Mic',
      category: 'Microphones & Devices',
      desc: 'Piezoelectric strap picking up larynx vibrations directly from the neck',
      params: { lowCut: 120, highCut: 1850, midFreq: 580, midGain: 11, drive: 0.32, compress: 0.8, bgTone: 1 },
    },
    {
      id: 'contact-mic-wall',
      name: 'Glass Against the Wall',
      category: 'Microphones & Devices',
      desc: 'Eavesdropping through drywall from the next apartment',
      params: { lowCut: 80, highCut: 950, midFreq: 380, midGain: 9, compress: 0.75, reverbType: 'closet', reverbMix: 0.35, bgTone: 1 },
    },
    {
      id: 'tin-can-phone',
      name: 'Tin Can & String',
      category: 'Microphones & Devices',
      desc: 'Two soup cans connected by a taut backyard string',
      params: { lowCut: 650, highCut: 2900, midFreq: 1550, midGain: 13, drive: 0.25, reverbType: 'bucket', reverbMix: 0.45, bgTone: 1 },
    },
    {
      id: 'hydrophone',
      name: 'Submerged Hydrophone',
      category: 'Microphones & Devices',
      desc: 'Underwater piezo sensor with deep fluid damping',
      params: { lowCut: 90, highCut: 1400, midFreq: 480, midGain: 7, wow: 0.3, reverbType: 'cistern', reverbMix: 0.35, bgTone: 1 },
    },
    {
      id: 'baby-doll-speaker',
      name: 'Greeting Card Chip',
      category: 'Microphones & Devices',
      desc: 'Tiny piezo wafer speaker inside a musical greeting card',
      params: { crushBits: 6, crushRate: 5, lowCut: 850, highCut: 3400, midFreq: 2200, midGain: 14, drive: 0.45, bgTone: 1 },
    },
    {
      id: 'karaoke-mic',
      name: 'Cheap Karaoke Machine',
      category: 'Microphones & Devices',
      desc: 'Overdriven party mic drowned in slapback echo',
      params: { lowCut: 180, highCut: 6500, midFreq: 2100, midGain: 6, drive: 0.28, compress: 0.7, reverbType: 'spring', reverbMix: 0.35, echoTime: 0.19, echoFeedback: 0.42, echoMix: 0.35, bgTone: 0 },
    },

    // --- Extended Rooms & Spaces (+18) ---
    {
      id: 'coat-closet',
      name: 'Coat Closet',
      category: 'Rooms & Spaces',
      desc: 'Dead, muffled acoustics surrounded by heavy winter coats',
      params: { reverbType: 'closet', reverbMix: 0.45, highCut: 5500 },
    },
    {
      id: 'phone-booth',
      name: 'Glass Phone Booth',
      category: 'Rooms & Spaces',
      desc: 'Tight, boxy glass walls with close early reflections',
      params: { reverbType: 'booth', reverbMix: 0.5, midFreq: 950, midGain: 3.5 },
    },
    {
      id: 'stairwell',
      name: 'Concrete Stairwell',
      category: 'Rooms & Spaces',
      desc: 'Crisp, ringing fire-exit stairwell with flutter echo',
      params: { reverbType: 'stairwell', reverbMix: 0.52 },
    },
    {
      id: 'highway-tunnel',
      name: 'Concrete Road Tunnel',
      category: 'Rooms & Spaces',
      desc: 'Long, tubular underground traffic tunnel reflections',
      params: { reverbType: 'tunnel', reverbMix: 0.5, echoTime: 0.24, echoFeedback: 0.35, echoMix: 0.25 },
    },
    {
      id: 'echo-chamber',
      name: '1960s Studio Chamber',
      category: 'Rooms & Spaces',
      desc: 'Plastered basement echo chamber used on classic records',
      params: { reverbType: 'chamber', reverbMix: 0.42 },
    },
    {
      id: 'cistern-space',
      name: 'Underground Cistern',
      category: 'Rooms & Spaces',
      desc: 'Massive flooded water reservoir with a 3.4-second decay',
      params: { reverbType: 'cistern', reverbMix: 0.58 },
    },
    {
      id: 'forest-glade',
      name: 'Forest Clearing',
      category: 'Rooms & Spaces',
      desc: 'Soft, diffuse tree-trunk reflections in an open woods',
      params: { reverbType: 'forest', reverbMix: 0.4, echoTime: 0.32, echoFeedback: 0.25, echoMix: 0.18 },
    },
    {
      id: 'metal-bucket',
      name: 'Inside a Metal Bucket',
      category: 'Rooms & Spaces',
      desc: 'Ringing galvanized tin pail right over the head',
      params: { reverbType: 'bucket', reverbMix: 0.55, lowCut: 240, midFreq: 1350, midGain: 6 },
    },
    {
      id: 'locker-room',
      name: 'Tiled Locker Room',
      category: 'Rooms & Spaces',
      desc: 'Large tiled changing room with metal locker slap',
      params: { reverbType: 'bathroom', reverbMix: 0.52, echoTime: 0.08, echoFeedback: 0.25, echoMix: 0.2 },
    },
    {
      id: 'empty-gym',
      name: 'Empty Gymnasium',
      category: 'Rooms & Spaces',
      desc: 'Hardwood basketball court with high rafters and slapback',
      params: { reverbType: 'hangar', reverbMix: 0.38, echoTime: 0.18, echoFeedback: 0.3, echoMix: 0.25 },
    },
    {
      id: 'castle-hall',
      name: 'Stone Banquet Hall',
      category: 'Rooms & Spaces',
      desc: 'High medieval stone walls and timber ceiling',
      params: { reverbType: 'cathedral', reverbMix: 0.42, highCut: 7500 },
    },
    {
      id: 'mountain-valley',
      name: 'Alpine Valley Echo',
      category: 'Rooms & Spaces',
      desc: 'Hello... hello... hello... long repeats across mountain peaks',
      params: { reverbType: 'forest', reverbMix: 0.28, echoTime: 0.68, echoFeedback: 0.58, echoMix: 0.45 },
    },
    {
      id: 'opera-house',
      name: 'Grand Opera Stage',
      category: 'Rooms & Spaces',
      desc: 'Rich, gilded theatre acoustics built for projection',
      params: { reverbType: 'hall', reverbMix: 0.48, echoTime: 0.14, echoFeedback: 0.2, echoMix: 0.15 },
    },
    {
      id: 'jazz-club',
      name: 'Intimate Club Stage',
      category: 'Rooms & Spaces',
      desc: 'Low-ceilinged velvet room with warm short ambience',
      params: { reverbType: 'room', reverbMix: 0.28, highCut: 10000 },
    },
    {
      id: 'vocal-booth',
      name: 'Padded Vocal Booth',
      category: 'Rooms & Spaces',
      desc: 'Tight, treated studio booth with just a hint of air',
      params: { reverbType: 'closet', reverbMix: 0.18 },
    },
    {
      id: 'attic-room',
      name: 'Wooden Attic',
      category: 'Rooms & Spaces',
      desc: 'Sloped pine rafters and dusty floorboards',
      params: { reverbType: 'room', reverbMix: 0.38, highCut: 6800, midFreq: 650, midGain: 2.5 },
    },
    {
      id: 'basement-cellar',
      name: 'Stone Basement Cellar',
      category: 'Rooms & Spaces',
      desc: 'Cool, damp concrete cellar beneath the house',
      params: { reverbType: 'stairwell', reverbMix: 0.36, highCut: 5800 },
    },
    {
      id: 'slapback-rockabilly',
      name: '1950s Tape Slapback',
      category: 'Rooms & Spaces',
      desc: 'Classic 110ms single-repeat studio tape slap echo',
      params: { reverbType: 'plate', reverbMix: 0.15, echoTime: 0.11, echoFeedback: 0.15, echoMix: 0.42 },
    },

    // --- Extended Backgrounds (+26) ---
    {
      id: 'scene-subway-station',
      name: 'Subway Platform',
      category: 'Backgrounds',
      desc: 'Braking trains, door chimes, and commuters in a tiled station',
      params: { reverbType: 'tunnel', reverbMix: 0.28, scene: 'subway-station', bgVol: 0.45, duck: 0.45 },
    },
    {
      id: 'scene-subway-car',
      name: 'Inside a Subway Car',
      category: 'Backgrounds',
      desc: 'Rhythmic rail clatter and motor whine underground',
      params: { reverbType: 'car', reverbMix: 0.22, scene: 'subway-car', bgVol: 0.45, duck: 0.45 },
    },
    {
      id: 'scene-supermarket',
      name: 'Supermarket Checkout',
      category: 'Backgrounds',
      desc: 'Scanner beeps, shopping carts, and freezer hum',
      params: { reverbType: 'hall', reverbMix: 0.18, scene: 'supermarket', bgVol: 0.42, duck: 0.45 },
    },
    {
      id: 'scene-library',
      name: 'Quiet Library',
      category: 'Backgrounds',
      desc: 'Soft page turns, hushed air, and distant footsteps',
      params: { reverbType: 'room', reverbMix: 0.2, scene: 'library', bgVol: 0.38, duck: 0.35 },
    },
    {
      id: 'scene-classroom',
      name: 'School Classroom',
      category: 'Backgrounds',
      desc: 'Chalk on the board, rustling papers, and student chatter',
      params: { reverbType: 'room', reverbMix: 0.22, scene: 'classroom', bgVol: 0.4, duck: 0.45 },
    },
    {
      id: 'scene-gym',
      name: 'Fitness Gym',
      category: 'Backgrounds',
      desc: 'Clanking weight plates, treadmills, and muffled workout beat',
      params: { reverbType: 'hangar', reverbMix: 0.22, scene: 'gym', bgVol: 0.42, duck: 0.45 },
    },
    {
      id: 'scene-bowling',
      name: 'Bowling Alley',
      category: 'Backgrounds',
      desc: 'Rolling balls, ten-pin strikes, and lane chatter',
      params: { reverbType: 'hall', reverbMix: 0.24, scene: 'bowling-alley', bgVol: 0.45, duck: 0.45 },
    },
    {
      id: 'scene-arcade',
      name: 'Retro Video Arcade',
      category: 'Backgrounds',
      desc: '8-bit cabinet bleeps, coin slots, and lively crowd',
      params: { reverbType: 'room', reverbMix: 0.22, scene: 'arcade', bgVol: 0.42, duck: 0.45 },
    },
    {
      id: 'scene-casino',
      name: 'Casino Floor',
      category: 'Backgrounds',
      desc: 'Slot machine trills, clinking coins, and floor buzz',
      params: { reverbType: 'hall', reverbMix: 0.22, scene: 'casino', bgVol: 0.42, duck: 0.45 },
    },
    {
      id: 'scene-barbershop',
      name: 'Neighborhood Barbershop',
      category: 'Backgrounds',
      desc: 'Buzzing clippers, snipping scissors, and shop talk',
      params: { reverbType: 'room', reverbMix: 0.18, scene: 'barbershop', bgVol: 0.4, duck: 0.4 },
    },
    {
      id: 'scene-laundromat',
      name: 'Corner Laundromat',
      category: 'Backgrounds',
      desc: 'Sloshing washers and tumbling dryers',
      params: { reverbType: 'bathroom', reverbMix: 0.2, scene: 'laundromat', bgVol: 0.42, duck: 0.4 },
    },
    {
      id: 'scene-workshop',
      name: 'Woodshop & Garage',
      category: 'Backgrounds',
      desc: 'Table saw cuts, hammering on wood, and shop fan',
      params: { reverbType: 'room', reverbMix: 0.22, scene: 'workshop', bgVol: 0.4, duck: 0.4 },
    },
    {
      id: 'scene-server-room',
      name: 'Server Data Center',
      category: 'Backgrounds',
      desc: 'Roaring cooling fans, rack hum, and disk activity',
      params: { reverbType: 'room', reverbMix: 0.18, scene: 'server-room', bgVol: 0.42, duck: 0.45 },
    },
    {
      id: 'scene-elevator',
      name: 'Elevator Ride',
      category: 'Backgrounds',
      desc: 'Hoist motor hum, shaft glide, and floor arrival bells',
      params: { reverbType: 'booth', reverbMix: 0.28, scene: 'elevator', bgVol: 0.4, duck: 0.4 },
    },
    {
      id: 'scene-submarine',
      name: 'Submarine Control Room',
      category: 'Backgrounds',
      desc: 'Deep hull drone and active sonar pings beneath the sea',
      params: { reverbType: 'bucket', reverbMix: 0.22, scene: 'submarine', bgVol: 0.45, duck: 0.4 },
    },
    {
      id: 'scene-harbor',
      name: 'Harbor & Docks',
      category: 'Backgrounds',
      desc: 'Lapping water, distant foghorn, and calling seagulls',
      params: { scene: 'harbor', bgVol: 0.44, duck: 0.4 },
    },
    {
      id: 'scene-waterfall',
      name: 'By a Waterfall',
      category: 'Backgrounds',
      desc: 'Plunging white-water cascade and mist in a gorge',
      params: { reverbType: 'forest', reverbMix: 0.25, scene: 'waterfall', bgVol: 0.48, duck: 0.45 },
    },
    {
      id: 'scene-river-stream',
      name: 'Babbling Brook',
      category: 'Backgrounds',
      desc: 'Gurgling creek water and gentle woodland flow',
      params: { scene: 'river-stream', bgVol: 0.42, duck: 0.4 },
    },
    {
      id: 'scene-blizzard',
      name: 'Arctic Blizzard',
      category: 'Backgrounds',
      desc: 'Whistling sub-zero wind gusts and driving sleet',
      params: { scene: 'blizzard', bgVol: 0.48, duck: 0.45 },
    },
    {
      id: 'scene-jungle',
      name: 'Tropical Rainforest',
      category: 'Backgrounds',
      desc: 'Pulsing canopy insects and exotic jungle birds',
      params: { reverbType: 'forest', reverbMix: 0.22, scene: 'jungle', bgVol: 0.44, duck: 0.4 },
    },
    {
      id: 'scene-swamp',
      name: 'Bayou Swamp at Night',
      category: 'Backgrounds',
      desc: 'Croaking bullfrogs, crickets, and still marsh water',
      params: { scene: 'swamp', bgVol: 0.44, duck: 0.4 },
    },
    {
      id: 'scene-volcano',
      name: 'Volcano Rim',
      category: 'Backgrounds',
      desc: 'Tectonic magma rumble, lava bursts, and steam vents',
      params: { reverbType: 'cave', reverbMix: 0.28, scene: 'volcano', bgVol: 0.48, duck: 0.45 },
    },
    {
      id: 'scene-cave-drips',
      name: 'Dripping Limestone Cave',
      category: 'Backgrounds',
      desc: 'Echoing water droplets in a deep underground cavern',
      params: { reverbType: 'cave', reverbMix: 0.42, scene: 'cave-drips', bgVol: 0.42, duck: 0.35 },
    },
    {
      id: 'scene-kitchen',
      name: 'Cooking in the Kitchen',
      category: 'Backgrounds',
      desc: 'Sizzling skillet, chopping board, and range hood',
      params: { reverbType: 'room', reverbMix: 0.18, scene: 'kitchen-cooking', bgVol: 0.4, duck: 0.4 },
    },
    {
      id: 'scene-carnival',
      name: 'Carnival Midway',
      category: 'Backgrounds',
      desc: 'Steam calliope organ, game booths, and fairground crowd',
      params: { scene: 'carnival', bgVol: 0.44, duck: 0.45 },
    },
    {
      id: 'scene-haunted-house',
      name: 'Haunted Manor',
      category: 'Backgrounds',
      desc: 'Creaking floorboards, drafty halls, and ghostly moans',
      params: { reverbType: 'hall', reverbMix: 0.35, scene: 'haunted-house', bgVol: 0.44, duck: 0.4 },
    },

    // --- Extended Extra Sounds (+22, stackable background layer) ---
    {
      id: 'sound-fireplace',
      name: 'Fireplace Crackle',
      category: 'Extra Sounds',
      desc: 'Warm pine logs popping and crackling in the hearth',
      params: { scene: 'fireplace', bgVol: 0.35 },
    },
    {
      id: 'sound-washing-machine',
      name: 'Washing Machine',
      category: 'Extra Sounds',
      desc: 'Rhythmic laundry drum sloshing and spinning nearby',
      params: { scene: 'washing-machine', bgVol: 0.3 },
    },
    {
      id: 'sound-shower',
      name: 'Shower Running',
      category: 'Extra Sounds',
      desc: 'Water spraying in the bathroom next door',
      params: { scene: 'shower', bgVol: 0.3 },
    },
    {
      id: 'sound-lawnmower',
      name: 'Lawnmower Outside',
      category: 'Extra Sounds',
      desc: 'Neighbor mowing the lawn back and forth outside',
      params: { scene: 'lawnmower', bgVol: 0.32 },
    },
    {
      id: 'sound-chainsaw',
      name: 'Chainsaw Cutting',
      category: 'Extra Sounds',
      desc: 'Two-stroke chainsaw revving and cutting timber',
      params: { scene: 'chainsaw', bgVol: 0.32 },
    },
    {
      id: 'sound-church-bells',
      name: 'Church Bells Tolling',
      category: 'Extra Sounds',
      desc: 'Bronze carillon bells ringing across town',
      params: { scene: 'church-bells', bgVol: 0.35 },
    },
    {
      id: 'sound-cave-drips',
      name: 'Dripping Water',
      category: 'Extra Sounds',
      desc: 'Resonant water drops echoing in the background',
      params: { scene: 'cave-drips', bgVol: 0.32 },
    },
    {
      id: 'sound-brook',
      name: 'Babbling Brook',
      category: 'Extra Sounds',
      desc: 'Gentle gurgling stream water nearby',
      params: { scene: 'river-stream', bgVol: 0.34 },
    },
    {
      id: 'sound-waterfall',
      name: 'Waterfall Roar',
      category: 'Extra Sounds',
      desc: 'Steady white-water cascade in the distance',
      params: { scene: 'waterfall', bgVol: 0.35 },
    },
    {
      id: 'sound-crickets',
      name: 'Night Crickets',
      category: 'Extra Sounds',
      desc: 'Evening cricket chorus outside the window',
      params: { scene: 'night', bgVol: 0.32 },
    },
    {
      id: 'sound-frogs',
      name: 'Swamp Bullfrogs',
      category: 'Extra Sounds',
      desc: 'Deep bullfrogs croaking in the night',
      params: { scene: 'swamp', bgVol: 0.34 },
    },
    {
      id: 'sound-jungle-birds',
      name: 'Jungle Canopy',
      category: 'Extra Sounds',
      desc: 'Tropical birds and cicadas in the trees',
      params: { scene: 'jungle', bgVol: 0.34 },
    },
    {
      id: 'sound-harbor',
      name: 'Seagulls & Foghorn',
      category: 'Extra Sounds',
      desc: 'Harbor gulls calling and a distant foghorn',
      params: { scene: 'harbor', bgVol: 0.34 },
    },
    {
      id: 'sound-sonar',
      name: 'Submarine Sonar',
      category: 'Extra Sounds',
      desc: 'Rhythmic sonar ping and deep hull hum',
      params: { scene: 'submarine', bgVol: 0.32 },
    },
    {
      id: 'sound-server-fans',
      name: 'Server Rack Fans',
      category: 'Extra Sounds',
      desc: 'Cooling fans and drive clicks from a server closet',
      params: { scene: 'server-room', bgVol: 0.3 },
    },
    {
      id: 'sound-kitchen',
      name: 'Kitchen Sizzle & Chop',
      category: 'Extra Sounds',
      desc: 'Someone frying food and chopping vegetables',
      params: { scene: 'kitchen-cooking', bgVol: 0.32 },
    },
    {
      id: 'sound-barber-clippers',
      name: 'Electric Hair Clippers',
      category: 'Extra Sounds',
      desc: 'Clippers buzzing and scissors snipping around you',
      params: { scene: 'barbershop', bgVol: 0.34 },
    },
    {
      id: 'sound-bowling-strikes',
      name: 'Bowling Strikes',
      category: 'Extra Sounds',
      desc: 'Bowling balls rolling into crashing ten-pins',
      params: { scene: 'bowling-alley', bgVol: 0.34 },
    },
    {
      id: 'sound-arcade-bleeps',
      name: 'Arcade Cabinets',
      category: 'Extra Sounds',
      desc: 'Retro 8-bit game sounds playing nearby',
      params: { scene: 'arcade', bgVol: 0.3 },
    },
    {
      id: 'sound-slot-machines',
      name: 'Slot Machines',
      category: 'Extra Sounds',
      desc: 'Spinning reels and coin payouts',
      params: { scene: 'casino', bgVol: 0.3 },
    },
    {
      id: 'sound-blizzard',
      name: 'Howling Blizzard',
      category: 'Extra Sounds',
      desc: 'Fierce winter storm wind and sleet',
      params: { scene: 'blizzard', bgVol: 0.36 },
    },
    {
      id: 'sound-haunted-creaks',
      name: 'Creaking Floorboards',
      category: 'Extra Sounds',
      desc: 'Spooky wooden floor creaks and drafty wind',
      params: { scene: 'haunted-house', bgVol: 0.34 },
    },
    // The industrial plant's layers, to stack (their levels keep the plant's balance: roar, drone -3, hum -7,
    // breathing -3, process sounds about level when they happen, in LU)
    {
      id: 'sound-hvac-roar',
      name: 'HVAC Roar',
      category: 'Extra Sounds',
      desc: 'Ventilation roar, mostly 60-500 Hz',
      params: { scene: 'hvac-roar', bgVol: 0.4 },
    },
    {
      id: 'sound-pump-drone',
      name: 'Distant Pump Drone',
      category: 'Extra Sounds',
      desc: 'Low pump and motor drone at 40-80 Hz, slowly beating',
      params: { scene: 'pump-drone', bgVol: 0.28 },
    },
    {
      id: 'sound-fan-hum',
      name: 'Fan & Mains Hum',
      category: 'Extra Sounds',
      desc: 'Fan blade-pass hum over 60 Hz mains hum',
      params: { scene: 'fan-hum', bgVol: 0.18 },
    },
    {
      id: 'sound-process',
      name: 'Clanks, Valves & Alarm',
      category: 'Extra Sounds',
      desc: 'Sparse metal clanks and valves around a plant, a distant alarm now and then',
      params: { scene: 'process-sounds', bgVol: 0.45 },
    },
    {
      id: 'sound-respirator',
      name: 'Respirator Breathing',
      category: 'Extra Sounds',
      desc: 'Close breathing through a respirator, 12-15 breaths a minute',
      params: { scene: 'respirator', bgVol: 0.3 },
    },
    // Radio & alerts, to lay over a voice
    {
      id: 'sound-alert-tones',
      name: 'Emergency Alert Tones',
      category: 'Extra Sounds',
      desc: 'Broadcast alert: data bursts, the two-tone attention signal, end bursts. Not for real radio or TV, where these are reserved for real alerts',
      params: { scene: 'alert-tones', bgVol: 0.32 },
    },
    {
      id: 'sound-weather-radio',
      name: 'Weather Radio',
      category: 'Extra Sounds',
      desc: 'A computer voice reading the forecast over FM hiss, now and then the 1050 Hz warning tone',
      params: { scene: 'weather-radio', bgVol: 0.28 },
    },
    {
      id: 'sound-dispatch',
      name: 'Dispatch Chatter (Bleeding In)',
      category: 'Extra Sounds',
      desc: 'Police and fire radio calls through the wall: key-up chirps, clipped voices, squelch tails',
      params: { scene: 'dispatch-chatter', bgVol: 0.3 },
    },
  ];

  VFX.PRESET_CATEGORIES = [
    'All',
    'Voices',
    'Cartoon & Characters',
    'Animals',
    'Emotions',
    'Pitch & Pace',
    'Radio & Broadcast',
    'Microphones & Devices',
    'Rooms & Spaces',
    'Backgrounds',
    'Extra Sounds',
  ];

  // ---------------------------------------------------------------------------------------------
  // Layers: pick at most one preset per layer and they stack.
  //
  // Every non-export parameter is owned by exactly one layer (by its slider group); Output-group
  // params (voiceVol, pan, masterVol) belong to no layer. Value of a parameter, in priority order:
  //   1. a manual slider tweak (overrides),
  //   2. the preset in the parameter's own layer, if that preset sets it,
  //   3. any other layer's preset that sets it, checked in VFX.LAYERS order,
  //   4. the schema default.
  // So a preset on its own sounds exactly like defaults + its params (same as VFX.applyPreset), and
  // a character's extras (e.g. the monster's cave reverb) apply only until a Space preset is chosen.
  // ---------------------------------------------------------------------------------------------
  VFX.LAYERS = [
    { id: 'character',  label: 'Character',  hint: 'Who is talking: voices, characters, animals', groups: ['Voice'] },
    { id: 'expression', label: 'Expression', hint: 'How it is said: sad, yelling, excited, pitch and pace', groups: ['Expression'] },
    { id: 'effect',     label: 'Effect',     hint: 'Radio, phone, EQ, noise, stingers', groups: ['Tone', 'Radio & Noise', 'Stingers'] },
    { id: 'space',      label: 'Space',      hint: 'Room reverb and echo', groups: ['Space'] },
    { id: 'background', label: 'Background', hint: 'Up to ' + VFX.MAX_SOUNDS + ' ambience and noise sounds at once', groups: ['Background'], multi: true },
  ];

  const LAYER_MAP = {};
  const GROUP_LAYER = {};
  for (let i = 0; i < VFX.LAYERS.length; i++) {
    LAYER_MAP[VFX.LAYERS[i].id] = VFX.LAYERS[i];
    for (let g = 0; g < VFX.LAYERS[i].groups.length; g++) {
      GROUP_LAYER[VFX.LAYERS[i].groups[g]] = VFX.LAYERS[i].id;
    }
  }
  VFX.LAYER_MAP = LAYER_MAP;

  VFX.CATEGORY_LAYER = {
    'Voices': 'character',
    'Cartoon & Characters': 'character',
    'Animals': 'character',
    'Emotions': 'expression',
    'Pitch & Pace': 'expression',
    'Radio & Broadcast': 'effect',
    'Microphones & Devices': 'effect',
    'Rooms & Spaces': 'space',
    'Backgrounds': 'background',
    'Extra Sounds': 'background',
  };

  function hasOwn(obj, key) {
    return Boolean(obj) && typeof obj === 'object' && Object.prototype.hasOwnProperty.call(obj, key);
  }

  // Layer id that owns a parameter, or null (export params and the Output group).
  VFX.paramLayer = function paramLayer(paramId) {
    const schema = PARAM_MAP[paramId];
    if (!schema || schema.kind === 'export') return null;
    return GROUP_LAYER[schema.group] || null;
  };

  VFX.findPreset = function findPreset(id) {
    if (typeof id !== 'string') return null;
    for (let i = 0; i < VFX.PRESETS.length; i++) {
      if (VFX.PRESETS[i].id === id) return VFX.PRESETS[i];
    }
    return null;
  };

  // Layer a preset goes into: explicit preset.layer, else from its category.
  VFX.presetLayer = function presetLayer(preset) {
    if (!preset) return null;
    if (preset.layer && LAYER_MAP[preset.layer]) return preset.layer;
    return VFX.CATEGORY_LAYER[preset.category] || null;
  };

  // Single layers hold a preset or null; the multi Background layer holds a fixed-length array with one
  // entry (preset or null) per sound slot, so each sound keeps its slot (and its level) when others change.
  VFX.emptyLayers = function emptyLayers() {
    const out = {};
    for (let i = 0; i < VFX.LAYERS.length; i++) {
      out[VFX.LAYERS[i].id] = VFX.LAYERS[i].multi ? new Array(VFX.SOUND_SLOTS.length).fill(null) : null;
    }
    return out;
  };

  function toPreset(v) {
    if (!v) return null;
    return typeof v === 'string' ? VFX.findPreset(v) : v;
  }

  // Background preset written for slot 1 (scene / bgVol / the sound's settings), moved to sound slot k
  function moveToSoundSlot(preset, k) {
    if (k === 0) return preset;
    const to = Object.create(null);
    const parts = Object.keys(VFX.SOUND_SLOTS[0]);
    for (let i = 0; i < parts.length; i++) to[VFX.SOUND_SLOTS[0][parts[i]]] = VFX.SOUND_SLOTS[k][parts[i]];
    const params = {};
    const keys = Object.keys(preset.params || {});
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      params[to[key] || key] = preset.params[key];
    }
    return { id: preset.id, name: preset.name, category: preset.category, params: params };
  }

  // Presets active in a layer, in priority order. Background entries are moved to their sound slot.
  function layerPresets(slots, layer) {
    const v = slots ? slots[layer.id] : null;
    if (!layer.multi) {
      const single = toPreset(Array.isArray(v) ? v[0] : v);
      return single ? [single] : [];
    }
    const list = Array.isArray(v) ? v : [v];
    const out = [];
    for (let k = 0; k < list.length && k < VFX.SOUND_SLOTS.length; k++) {
      const pr = toPreset(list[k]);
      if (pr) out.push(moveToSoundSlot(pr, k));
    }
    return out;
  }

  // slots: { character, effect, space, background } -> preset object, preset id, or null
  // (background: array, one entry per sound slot; a single value means slot 1).
  // overrides: manual slider values { paramId: value }. currentState: export settings are kept from it.
  VFX.composeLayers = function composeLayers(slots, overrides, currentState) {
    const next = VFX.applyPreset(currentState, {}); // defaults + preserved export settings
    const resolved = {};
    for (let l = 0; l < VFX.LAYERS.length; l++) {
      resolved[VFX.LAYERS[l].id] = layerPresets(slots, VFX.LAYERS[l]);
    }
    function firstSetting(list, id) {
      for (let j = 0; j < list.length; j++) {
        if (hasOwn(list[j].params, id)) return list[j];
      }
      return null;
    }
    for (let i = 0; i < VFX.PARAMS.length; i++) {
      const id = VFX.PARAMS[i].id;
      if (VFX.PARAMS[i].kind === 'export') continue;
      const owner = VFX.paramLayer(id);
      let chosen = owner ? firstSetting(resolved[owner], id) : null;
      for (let l = 0; !chosen && l < VFX.LAYERS.length; l++) {
        chosen = firstSetting(resolved[VFX.LAYERS[l].id], id);
      }
      if (chosen) next[id] = chosen.params[id];
      if (hasOwn(overrides, id)) next[id] = overrides[id];
    }
    return next;
  };

  // Which active preset decides a parameter's layer value (same order as composeLayers), ignoring tweaks:
  // { id, name, layer } of that preset, or null when the parameter is at its schema default.
  VFX.paramSource = function paramSource(slots, paramId) {
    const schema = PARAM_MAP[paramId];
    if (!schema || schema.kind === 'export') return null;
    const owner = VFX.paramLayer(paramId);
    const order = [];
    if (owner) order.push(owner);
    for (let l = 0; l < VFX.LAYERS.length; l++) {
      if (VFX.LAYERS[l].id !== owner) order.push(VFX.LAYERS[l].id);
    }
    for (let i = 0; i < order.length; i++) {
      const list = layerPresets(slots, LAYER_MAP[order[i]]);
      for (let j = 0; j < list.length; j++) {
        if (hasOwn(list[j].params, paramId)) return { id: list[j].id, name: list[j].name, layer: order[i] };
      }
    }
    return null;
  };

  // ---------------------------------------------------------------------------------------------
  // Stacked voices: several voices play at once on one timeline (a busy conversation, a radio
  // exchange...). Each voice has its own Character and Effect (and its own level and pan); Space and
  // Background are shared, like people in the same room. Every parameter has a scope:
  //   'voice'  Character + Expression + Effect layers, voiceVol, pan: one value per voice (own presets + tweaks).
  //   'space'  Space layer: shared presets + tweaks, but still composed per voice, so a character's
  //            extras (the monster's cave) stay with that voice until a Space preset is picked.
  //   'scene'  Background layer, masterVol and export settings: one value for the whole mix, taken
  //            from the first voice (so only Voice 1's presets can bring background sounds along).
  // ---------------------------------------------------------------------------------------------
  VFX.MAX_VOICES = 6;
  VFX.VOICE_LAYERS = ['character', 'expression', 'effect'];

  VFX.paramScope = function paramScope(paramId) {
    const layer = VFX.paramLayer(paramId);
    if (VFX.VOICE_LAYERS.indexOf(layer) !== -1 || paramId === 'voiceVol' || paramId === 'pan') return 'voice';
    if (layer === 'space') return 'space';
    return 'scene';
  };

  // Space and Background settings: where a voice is
  VFX.isPlaceParam = function isPlaceParam(paramId) {
    const layer = VFX.paramLayer(paramId);
    return layer === 'space' || layer === 'background';
  };

  // voices[i] = { slots: { character, expression, effect }, tweaks (voice settings), ranges, place } where place
  // is null (the shared place) or { slots: { space, background }, tweaks } for a voice in a place of its own;
  // shared = { slots: { space, background }, tweaks } = the shared place plus master-level tweaks.
  // Returns one full parameter set per voice. Voices in the shared place get the same background values (the
  // first of them decides, leaving out its part-time layers); a voice in its own place keeps its own room and
  // background; master level and export settings are the same everywhere.
  VFX.composeMix = function composeMix(voices, shared, currentState) {
    const sh = shared || {};
    const shSlots = sh.slots || {};
    const shTweaks = {};
    const sharedIn = sh.tweaks || {};
    const keys = Object.keys(sharedIn);
    for (let i = 0; i < keys.length; i++) {
      if (PARAM_MAP[keys[i]] && VFX.paramScope(keys[i]) !== 'voice') shTweaks[keys[i]] = sharedIn[keys[i]];
    }
    const placeSlots = function (voice) { return voice.place ? (voice.place.slots || {}) : shSlots; };
    const out = [];
    for (let v = 0; v < voices.length; v++) {
      const voice = voices[v] || {};
      const own = voice.slots || {};
      const where = placeSlots(voice);
      const slots = {};
      for (let l = 0; l < VFX.LAYERS.length; l++) {
        const id = VFX.LAYERS[l].id;
        slots[id] = VFX.VOICE_LAYERS.indexOf(id) !== -1 ? own[id] : where[id];
      }
      const tw = Object.assign({}, shTweaks);
      if (voice.place) {
        const ids = Object.keys(tw);
        for (let i = 0; i < ids.length; i++) if (VFX.isPlaceParam(ids[i])) delete tw[ids[i]];
        const pt = voice.place.tweaks || {};
        const pk = Object.keys(pt);
        for (let i = 0; i < pk.length; i++) if (PARAM_MAP[pk[i]] && VFX.isPlaceParam(pk[i])) tw[pk[i]] = pt[pk[i]];
      }
      const vt = voice.tweaks || {};
      const vk = Object.keys(vt);
      for (let i = 0; i < vk.length; i++) {
        if (PARAM_MAP[vk[i]] && VFX.paramScope(vk[i]) === 'voice') tw[vk[i]] = vt[vk[i]];
      }
      out.push(VFX.composeLayers(slots, tw, currentState));
    }

    // The shared place's values come from its first voice, leaving out that voice's part-time layers (a layer
    // that only covers part of a voice brings no background sounds along). Nobody in the shared place: its
    // own layers alone, for the master level and export settings.
    let s = -1;
    for (let v = 0; v < voices.length; v++) {
      if (!(voices[v] || {}).place) {
        s = v;
        break;
      }
    }
    let scene = s === -1 ? null : out[s];
    const first = s === -1 ? {} : (voices[s] || {});
    if (s === -1 || rangedLayers(first).length) {
      const ranged0 = rangedLayers(first).map(function (r) { return r.id; });
      const slots0 = {};
      for (let l = 0; l < VFX.LAYERS.length; l++) {
        const id = VFX.LAYERS[l].id;
        if (VFX.VOICE_LAYERS.indexOf(id) === -1) slots0[id] = shSlots[id];
        else slots0[id] = s !== -1 && ranged0.indexOf(id) === -1 ? (first.slots || {})[id] : null;
      }
      scene = VFX.composeLayers(slots0, shTweaks, currentState);
    }
    for (let v = 0; v < out.length; v++) {
      if (out[v] === scene) continue;
      const ownPlace = Boolean((voices[v] || {}).place);
      for (let i = 0; i < VFX.PARAMS.length; i++) {
        const id = VFX.PARAMS[i].id;
        if (VFX.paramScope(id) === 'scene' && !(ownPlace && VFX.isPlaceParam(id))) out[v][id] = scene[id];
      }
    }
    return out;
  };

  // ---------------------------------------------------------------------------------------------
  // Time ranges: a voice's own layer (Character, Expression, Effect) can cover only part of the voice,
  // ranges[layerId] = { from, to } in seconds of that voice's (trimmed) recording; null = the whole voice.
  // ---------------------------------------------------------------------------------------------
  function rangedLayers(voice) {
    const out = [];
    const ranges = (voice && voice.ranges) || {};
    const slots = (voice && voice.slots) || {};
    for (let i = 0; i < VFX.VOICE_LAYERS.length; i++) {
      const id = VFX.VOICE_LAYERS[i];
      const r = ranges[id];
      if (!r || !slots[id]) continue;
      const from = Math.max(0, Number(r.from) || 0);
      const to = Number(r.to);
      if (to > from) out.push({ id: id, from: from, to: to });
    }
    return out;
  }
  VFX.rangedLayers = rangedLayers;

  // The voice cut at every range edge: [{ from, to, params }] (the last piece runs to Infinity), each piece
  // composed from the layers active there; the tweaks of a layer go with it. null when nothing is ranged
  // (the whole voice uses composeMix's parameters). voice = { slots, tweaks, ranges }; shared as in composeMix.
  VFX.voiceSegments = function voiceSegments(voice, shared, currentState) {
    const ranged = rangedLayers(voice);
    if (!ranged.length) return null;
    const edges = [0];
    for (let i = 0; i < ranged.length; i++) edges.push(ranged[i].from, ranged[i].to);
    edges.sort(function (a, b) { return a - b; });
    const cuts = [];
    for (let i = 0; i < edges.length; i++) {
      if (!cuts.length || edges[i] - cuts[cuts.length - 1] > 1e-6) cuts.push(edges[i]);
    }
    cuts.push(Infinity);
    const tweaks = voice.tweaks || {};
    const out = [];
    for (let k = 0; k + 1 < cuts.length; k++) {
      const a = cuts[k];
      const b = cuts[k + 1];
      const t = a + Math.min(1e-3, (b - a) / 2);
      const off = {};
      for (let i = 0; i < ranged.length; i++) {
        if (!(t >= ranged[i].from && t < ranged[i].to)) off[ranged[i].id] = true;
      }
      const slots = {};
      for (let i = 0; i < VFX.VOICE_LAYERS.length; i++) {
        const id = VFX.VOICE_LAYERS[i];
        slots[id] = off[id] ? null : (voice.slots || {})[id];
      }
      const tw = {};
      const keys = Object.keys(tweaks);
      for (let i = 0; i < keys.length; i++) {
        if (!off[VFX.paramLayer(keys[i])]) tw[keys[i]] = tweaks[keys[i]];
      }
      const params = VFX.composeMix([{ slots: slots, tweaks: tw }], shared, currentState)[0];
      const prev = out[out.length - 1];
      if (prev && JSON.stringify(prev.params) === JSON.stringify(params)) prev.to = b;
      else out.push({ from: a, to: b, params: params });
    }
    return out.length > 1 ? out : null;
  };

  // ---------------------------------------------------------------------------------------------
  // UI layout of the settings: one list of sections per tab (the four layers + 'output'). Every
  // non-export parameter appears exactly once, under the layer that owns it (tested). The Background
  // 'slots' section holds the sound slots (scene, level and the sound's settings each).
  // ---------------------------------------------------------------------------------------------
  const SLOT_PARAMS = [];
  for (let i = 0; i < VFX.SOUND_SLOTS.length; i++) {
    SLOT_PARAMS.push(VFX.SOUND_SLOTS[i].scene, VFX.SOUND_SLOTS[i].vol);
    for (let c = 0; c < VFX.SOUND_CONTROLS.length; c++) SLOT_PARAMS.push(VFX.SOUND_SLOTS[i][VFX.SOUND_CONTROLS[c].key]);
  }

  VFX.PARAM_SECTIONS = {
    character: [
      { title: 'Pitch & timbre', params: ['pitch', 'formant', 'speed'] },
      { title: 'Target voice', params: ['targetPitch', 'formantFollow'] },
      { title: 'Vibrato', params: ['vibratoDepth', 'vibratoRate'] },
      { title: 'Robot & whisper', params: ['robot', 'robotPitch', 'whisper'] },
      { title: 'Lo-fi', params: ['crushBits', 'crushRate'] },
    ],
    expression: [
      { title: 'Melody', params: ['exPitch', 'intonation'] },
      { title: 'Delivery', params: ['pace', 'effort'] },
      { title: 'Voice quality', params: ['breath', 'tremor'] },
    ],
    effect: [
      { title: 'Filter & EQ', params: ['lowCut', 'highCut', 'midFreq', 'midGain'] },
      { title: 'Color', params: ['drive', 'compress', 'wow', 'ringMix', 'ringFreq'] },
      { title: 'Radio noise', params: ['static', 'crackle', 'hum', 'hiss'] },
      { title: 'Stingers', params: ['startStinger', 'endStinger', 'stingerVol'] },
      { title: 'Background through this EQ', params: ['bgTone'] },
    ],
    space: [
      { title: 'Reverb', params: ['reverbType', 'reverbMix'] },
      { title: 'Echo', params: ['echoMix', 'echoTime', 'echoFeedback'] },
    ],
    background: [
      { title: 'Sounds', slots: true, params: SLOT_PARAMS },
      { title: 'Shared by all sounds', params: ['duck', 'fadeIn', 'fadeOut', 'preRoll', 'postRoll'] },
    ],
    output: [
      { title: 'Voice', params: ['voiceVol', 'pan'] },
      { title: 'Whole mix', params: ['masterVol', 'levelVoices'] },
    ],
  };

  // Short label + one-line explanation per parameter (labels in the settings panel, help as tooltips)
  VFX.PARAM_HELP = {
    pitch: ['Pitch', 'Raises or lowers the voice in semitones (12 = one octave).'],
    formant: ['Formant', 'Changes the size of the throat: up sounds smaller, down sounds bigger, pitch stays.'],
    speed: ['Speed', 'Talking speed. Below 1 is slower, above 1 is faster; pitch is kept.'],
    vibratoDepth: ['Vibrato depth', 'How far the pitch wobbles. 0 turns vibrato off.'],
    vibratoRate: ['Vibrato rate', 'How fast the pitch wobbles.'],
    robot: ['Robot mix', 'Blends in a flat, buzzy robot voice.'],
    robotPitch: ['Robot pitch', 'The fixed pitch of the robot voice.'],
    whisper: ['Whisper mix', 'Blends in a breathy whisper with no pitch.'],
    crushBits: ['Bit depth', 'Fewer bits sound grittier, like old consoles. 16 is clean.'],
    crushRate: ['Downsample', 'Fakes a lower sample rate. 1 is clean.'],
    targetPitch: ['Target pitch', 'Moves the average pitch to this, whatever voice comes in: about 85-155 Hz for men, 165-255 Hz for women. Off below 50 Hz.'],
    formantFollow: ['Timbre follow', 'How much the throat size moves along with the target pitch. About 25% sounds like a real person; 0 keeps your own timbre.'],
    exPitch: ['Pitch lift', 'Raises or lowers the voice on top of the character, in semitones.'],
    intonation: ['Intonation', 'How much the voice goes up and down: 0% is a flat monotone, 100% the melody as recorded, 200% very lively.'],
    pace: ['Pace', 'Talking speed on top of the character. Below 1 is slower; the pitch stays.'],
    effort: ['Vocal effort', 'From soft and dark (left) to loud, strained and bright (right), like shouting.'],
    breath: ['Breathiness', 'Mixes in breath, from a little air to a full whisper.'],
    tremor: ['Shakiness', 'A trembling voice, as when scared or crying.'],
    lowCut: ['Low cut', 'Removes rumble below this frequency. Radios sit around 300-500 Hz.'],
    highCut: ['High cut', 'Removes everything above this frequency. Phones and radios stop near 3 kHz.'],
    midFreq: ['Mid frequency', 'Where the mid boost or cut is centred.'],
    midGain: ['Mid gain', 'Boost for a honky, nasal sound; cut for a hollow one.'],
    drive: ['Overdrive', 'Grit, like a speaker pushed too hard.'],
    compress: ['Compression', 'Evens out loud and quiet words.'],
    wow: ['Tape wow', 'Slow pitch wobble of worn tape.'],
    ringMix: ['Ring mod mix', 'Metallic, robotic tone.'],
    ringFreq: ['Ring mod freq', 'Ring modulator frequency: low growls, high rings like a bell.'],
    bgTone: ['Amount', 'Also runs the background sounds through this filter and EQ, as if heard through the same device.'],
    static: ['Static', 'Radio hiss during the transmission.'],
    crackle: ['Vinyl crackle', 'Pops and clicks of an old record.'],
    hum: ['Mains hum', 'Low electrical buzz.'],
    hiss: ['Mic hiss', 'Constant noise of a cheap microphone.'],
    startStinger: ['At the start', 'Short sound played right before the voice.'],
    endStinger: ['At the end', 'Short sound played right after the voice.'],
    stingerVol: ['Volume', 'Volume of the start and end sounds.'],
    reverbType: ['Room', 'The room the voice is in.'],
    reverbMix: ['Reverb mix', 'How much of the room you hear.'],
    echoMix: ['Echo mix', 'How loud the echoes are. 0 turns echo off.'],
    echoTime: ['Echo delay', 'Time between repeats.'],
    echoFeedback: ['Feedback', 'How long the echoes keep repeating.'],
    pan: ['Pan', 'Left / right position of the voice.'],
    duck: ['Ducking', 'How far the background dips while you talk.'],
    fadeIn: ['Fade in', 'Background fade at the start.'],
    fadeOut: ['Fade out', 'Background fade at the end.'],
    preRoll: ['Pre-roll', 'Background-only time before the voice starts.'],
    postRoll: ['Post-roll', 'Background-only time after the voice ends.'],
    voiceVol: ['Voice level', 'Voice level before it is mixed with the background.'],
    masterVol: ['Master', 'Overall level. With a loudness target (Export settings) it only sets how loud you hear the preview.'],
    levelVoices: ['Even out voices', 'Brings every voice to the same loudness before its effects, so a quiet and a loud recording sound alike.'],
  };
  // The sound slots' settings: the setting's own label and help, in every slot
  for (let i = 0; i < VFX.SOUND_SLOTS.length; i++) {
    for (let c = 0; c < VFX.SOUND_CONTROLS.length; c++) {
      VFX.PARAM_HELP[VFX.SOUND_SLOTS[i][VFX.SOUND_CONTROLS[c].key]] = [VFX.SOUND_CONTROLS[c].label, VFX.SOUND_CONTROLS[c].help];
    }
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = VFX;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : window));
