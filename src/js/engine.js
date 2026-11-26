(function (root) {
  'use strict';

  const VFX = (root.VFX = root.VFX || {});

  // Numeric value with fallback (Number(undefined) is NaN, so `Number(x) ?? d` would never fall back)
  function num(v, d) {
    const n = Number(v);
    return Number.isFinite(n) ? n : d;
  }

  // Coerce one parameter value to its schema (clamp ranges, validate select options, booleans).
  // Protects against bad values in imported coworker preset JSON or old localStorage entries.
  function sanitizeParam(schema, value) {
    if (schema.type === 'range') {
      return Math.max(schema.min, Math.min(schema.max, num(value, schema.default)));
    }
    if (schema.type === 'boolean') {
      return typeof value === 'boolean' ? value : Boolean(schema.default);
    }
    if (schema.type === 'select') {
      const opts = typeof schema.options === 'function' ? schema.options() : (schema.options || []);
      for (let i = 0; i < opts.length; i++) {
        if (String(opts[i].value) === String(value)) return opts[i].value;
      }
      return schema.default;
    }
    return value;
  }
  VFX.sanitizeParam = sanitizeParam;

  // A WaveShaper only maps inputs in -1..1 and clamps anything louder, which hard-clips loud syllables even
  // with the saturation at 0. Every shaper sits between a 1 / SHAPER_HEADROOM gain and a SHAPER_HEADROOM gain,
  // and its curve covers -SHAPER_HEADROOM..SHAPER_HEADROOM (scaled back down), so it is linear up to +12 dB.
  const SHAPER_HEADROOM = 4;

  // Curve of n points for f(a), a = -H..H, stored as f(a) / H
  function shaperCurve(n, f) {
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = ((i * 2) / (n - 1) - 1) * SHAPER_HEADROOM;
      curve[i] = f(a) / SHAPER_HEADROOM;
    }
    return curve;
  }

  // Overdrive adds a lot of gain to quiet parts (up to +29 dB at full drive): it would work as a loudness knob.
  // The curve is scaled so a voice at its levelled loudness comes out at most DRIVE_LIFT_DB louder.
  const DRIVE_LIFT_DB = 6;
  const DRIVE_REF = (function () {
    // Speech-like amplitudes (Laplacian, RMS 0.1): a fixed table, the same on every run
    const n = 2000;
    const out = new Float64Array(n);
    const b = 0.1 / Math.SQRT2;
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n - 0.5;
      out[i] = -b * Math.sign(u) * Math.log(1 - 2 * Math.abs(u));
    }
    return out;
  })();
  function driveCompensation(f) {
    let sIn = 0, sOut = 0;
    for (let i = 0; i < DRIVE_REF.length; i++) {
      const x = DRIVE_REF[i];
      const y = f(x);
      sIn += x * x;
      sOut += y * y;
    }
    const ratio = Math.sqrt(sOut / Math.max(1e-12, sIn));
    const lift = Math.pow(10, DRIVE_LIFT_DB / 20);
    return ratio > lift ? lift / ratio : 1;
  }

  function makeDriveCurve(drive) {
    const d = Math.max(0, Math.min(1, Number(drive) || 0));
    if (d < 1e-4) return shaperCurve(2048, function (a) { return a; });
    const k = 1 + d * 28;
    const norm = Math.tanh(k);
    const f = function (a) { return Math.tanh(k * a) / norm; };
    const comp = driveCompensation(f);
    return shaperCurve(4096, function (a) { return comp * f(a); });
  }
  VFX.makeDriveCurve = makeDriveCurve;
  VFX.SHAPER_HEADROOM = SHAPER_HEADROOM;

  // Vocal effort (Expression layer), -1 .. 1: soft, dark and quieter, up to loud, thin, bright and a little
  // gritty, like shouting. Shelf / presence gains in dB, saturation amount, linear level.
  function effortShape(effort) {
    const e = Math.max(-1, Math.min(1, Number(effort) || 0));
    const up = Math.max(0, e);
    const down = Math.max(0, -e);
    return {
      low: -4 * up + 1.5 * down,
      presence: 7 * up - 4 * down,
      high: 2 * up - 8 * down,
      grit: Math.max(0, up - 0.4) * 0.6,
      level: Math.pow(10, (4 * up - 5 * down) / 20),
    };
  }

  // Gentle saturation for a strained voice: blend of the clean signal and a soft tanh
  function makeEffortCurve(amount) {
    const m = Math.max(0, Math.min(1, Number(amount) || 0));
    const g = 2.5;
    const norm = Math.tanh(g);
    return shaperCurve(2048, function (a) { return (1 - m) * a + (m * Math.tanh(g * a)) / norm; });
  }
  VFX.makeEffortCurve = makeEffortCurve;

  // pre -> shaper -> post with the headroom gains around it; returns { input, shaper, output }
  function headroomShaper(ctx, curve, oversample) {
    const pre = ctx.createGain();
    pre.gain.value = 1 / SHAPER_HEADROOM;
    const shaper = ctx.createWaveShaper();
    shaper.oversample = oversample;
    shaper.curve = curve;
    const post = ctx.createGain();
    post.gain.value = SHAPER_HEADROOM;
    pre.connect(shaper);
    shaper.connect(post);
    return { input: pre, shaper: shaper, output: post };
  }

  // Frames a WaveShaper's oversampling ('2x' / '4x') delays the signal by in this browser, measured once per
  // sample rate with an impulse. A chain that leaves a shaper or the gate out delays the voice by as much in its
  // wow delay instead, so every voice keeps the timing it has with all its stages in (two copies of a voice, one
  // driven, stay in step instead of comb-filtering).
  const shaperLatencyPromise = {};
  const shaperLatency = {};
  function measureShaperLatency(rate) {
    if (shaperLatencyPromise[rate]) return shaperLatencyPromise[rate];
    const one = function (oversample) {
      const n = 2048;
      const c = new OfflineAudioContext(1, n, rate);
      const b = c.createBuffer(1, n, rate);
      b.getChannelData(0)[0] = 0.5;
      const src = c.createBufferSource();
      src.buffer = b;
      const s = c.createWaveShaper();
      s.curve = new Float32Array([-1, 0, 1]);
      s.oversample = oversample;
      src.connect(s);
      s.connect(c.destination);
      src.start(0);
      return c.startRendering().then(function (buf) {
        const y = buf.getChannelData(0);
        let k = 0;
        for (let i = 1; i < y.length; i++) if (Math.abs(y[i]) > Math.abs(y[k])) k = i;
        return k;
      });
    };
    const done = function (r) { shaperLatency[rate] = { '2x': r[0], '4x': r[1] }; };
    shaperLatencyPromise[rate] = typeof OfflineAudioContext === 'undefined'
      ? Promise.resolve().then(function () { done([0, 0]); })
      : Promise.all([one('2x'), one('4x')]).then(done, function () { done([0, 0]); });
    return shaperLatencyPromise[rate];
  }
  // The gate's look-ahead in frames, from the gate's own code
  const gateLatency = {};
  function gateLatencyAt(rate) {
    if (gateLatency[rate] === undefined) gateLatency[rate] = VFX.Loudness ? VFX.Loudness.createExpanderCore(rate, {}).latency : 0;
    return gateLatency[rate];
  }

  // AudioBuffers made from the same arrays are made once and shared by every graph (live rebuilds, exports):
  // a rebuild used to copy every recording, background and stinger again (hundreds of MB for long voices).
  // Keyed by the first channel's array (they are never changed in place); gone with it.
  const bufferCache = typeof WeakMap !== 'undefined' ? new WeakMap() : null;
  function cachedBuffer(ctx, channels) {
    const list = Array.isArray(channels) ? channels : [channels];
    const key = list[0];
    if (!bufferCache || !key || !key.length || typeof key !== 'object') return arraysToAudioBuffer(ctx, list, 44100);
    const hit = bufferCache.get(key);
    if (hit && hit.numberOfChannels === list.length) return hit;
    // Always at the recordings' 44.1 kHz: a context at another rate (a 48 kHz export) resamples them
    const b = arraysToAudioBuffer(ctx, list, 44100);
    bufferCache.set(key, b);
    return b;
  }

  // A convolver needs its impulse response at the context's own rate (a 48 kHz export): resampled once per rate
  // (linear; the room's tail loses nothing audible, and the convolver normalizes it anyway)
  const irRateCache = typeof WeakMap !== 'undefined' ? new WeakMap() : null;
  function irBufferFor(ctx, irCh) {
    if (ctx.sampleRate === 44100) return cachedBuffer(ctx, irCh);
    let byRate = irRateCache ? irRateCache.get(irCh[0]) : null;
    if (byRate && byRate[ctx.sampleRate]) return byRate[ctx.sampleRate];
    const ratio = ctx.sampleRate / 44100;
    const chans = irCh.map(function (x) {
      const n = Math.max(1, Math.round(x.length * ratio));
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const pos = i / ratio;
        const i0 = Math.floor(pos);
        const f = pos - i0;
        const a = x[i0] || 0;
        const b = i0 + 1 < x.length ? x[i0 + 1] : 0;
        out[i] = a + (b - a) * f;
      }
      return out;
    });
    const buf = ctx.createBuffer(chans.length, chans[0].length, ctx.sampleRate);
    for (let c = 0; c < chans.length; c++) buf.getChannelData(c).set(chans[c]);
    if (irRateCache) {
      byRate = byRate || {};
      byRate[ctx.sampleRate] = buf;
      irRateCache.set(irCh[0], byRate);
    }
    return buf;
  }

  function arraysToAudioBuffer(ctx, channels, sr) {
    const chList = Array.isArray(channels) ? channels : [channels];
    const len = Math.max(1, chList[0] ? chList[0].length : 1);
    const buf = ctx.createBuffer(chList.length, len, sr);
    for (let c = 0; c < chList.length; c++) {
      if (chList[c] && chList[c].length > 0) {
        buf.getChannelData(c).set(chList[c]);
      }
    }
    return buf;
  }

  function anySceneSound(p) {
    for (let k = 0; k < VFX.SOUND_SLOTS.length; k++) {
      const id = p[VFX.SOUND_SLOTS[k].scene];
      if (id && id !== 'none') return true;
    }
    return false;
  }

  // Seconds of echo / reverb ring-out after a voice
  function tailSeconds(p, irCh, sr) {
    let tail = 0.05;
    if (Number(p.echoMix) > 0.01) {
      const echoT = Number(p.echoTime) || 0.3;
      const echoFb = Number(p.echoFeedback) || 0.35;
      tail = Math.max(tail, Math.min(3.0, echoT * (1 + echoFb * 4)));
    }
    if (p.reverbType && p.reverbType !== 'none' && Number(p.reverbMix) > 0.01 && irCh && irCh[0]) {
      tail = Math.max(tail, Math.min(3.0, (irCh[0].length / sr) * 0.75));
    }
    return tail;
  }

  // Where everything sits on the mix timeline, in seconds. `scene` holds the shared (first voice's) params;
  // voices[i] is null (no audio) or { at, dur, startStingerDur, endStingerDur, tail }, where `at` is the
  // voice's start after the background pre-roll. Each voice is a block: start stinger, voice, end stinger.
  // The mix ends when the last block has rung out, plus the post-roll. One voice at 0 gives the classic
  // single-voice layout. opts.noBackground: no pre/post-roll (a voice exported on its own).
  function mixTimeline(scene, voices, opts) {
    opts = opts || {};
    const bg = !opts.noBackground && anySceneSound(scene || {});
    const preRoll = bg ? Math.max(0, Number(scene.preRoll) || 0) : 0;
    const postRoll = bg ? Math.max(0, Number(scene.postRoll) || 0) : 0;
    const out = [];
    let end = 0;
    let first = null;
    for (let i = 0; i < voices.length; i++) {
      const v = voices[i];
      if (!v) {
        out.push(null);
        continue;
      }
      const at = Math.max(0, Number(v.at) || 0);
      const sDur = Math.max(0, Number(v.startStingerDur) || 0);
      const eDur = Math.max(0, Number(v.endStingerDur) || 0);
      const dur = Math.max(0, Number(v.dur) || 0);
      const startStingerOffset = preRoll + at;
      const voiceStart = startStingerOffset + (sDur > 0 ? sDur + 0.1 : 0);
      const voiceEnd = voiceStart + dur;
      const blockEnd = voiceEnd + (eDur > 0 ? 0.1 + eDur : 0);
      const tail = v.tail !== undefined ? Math.max(0, Number(v.tail) || 0) : 0.05;
      const e = {
        at: at,
        startStingerOffset: startStingerOffset,
        startStingerDur: sDur,
        voiceStart: voiceStart,
        voiceDur: dur,
        voiceEnd: voiceEnd,
        endStingerOffset: voiceEnd + 0.1,
        endStingerDur: eDur,
        blockEnd: blockEnd,
        tail: tail,
      };
      out.push(e);
      if (!first) first = e;
      const ownPostRoll = Math.max(0, Number(v.ownPostRoll) || 0);
      e.ownPostRoll = ownPostRoll;
      end = Math.max(end, blockEnd + Math.max(tail, ownPostRoll));
    }
    const total = first ? Math.max(0.1, end + postRoll) : 0;
    for (let i = 0; i < out.length; i++) {
      const e = out[i];
      if (!e) continue;
      // Radio noise (static, crackle, hum, hiss) runs from just before to just after each voice
      e.txStart = Math.max(0, e.voiceStart - 0.15);
      e.txDur = Math.max(0.2, Math.min(total, e.voiceEnd + 0.15) - e.txStart);
    }
    const f = first || { startStingerOffset: 0, startStingerDur: 0, voiceStart: 0, voiceDur: 0, voiceEnd: 0, endStingerOffset: 0, endStingerDur: 0, tail: 0 };
    return {
      preRoll: preRoll,
      postRoll: postRoll,
      voices: out,
      total: total,
      // The first voice's block, for code that only knows about one voice
      startStingerOffset: f.startStingerOffset,
      startStingerDur: f.startStingerDur,
      voiceStart: f.voiceStart,
      voiceDur: f.voiceDur,
      voiceEnd: f.voiceEnd,
      endStingerOffset: f.endStingerOffset,
      endStingerDur: f.endStingerDur,
      tail: f.tail,
    };
  }
  VFX.mixTimeline = mixTimeline;

  const NOISE_TYPES = ['static', 'crackle', 'hum', 'hiss'];
  const NOISE_STAGGER = 0.37;   // s: each voice reads the shared noise beds from a different point
  const MAX_START = 600;        // s: latest start of a voice on the timeline
  const MIN_CLIP = 0.02;        // s: the shortest clip
  const SEG_MARGIN = 0.08;      // s of recording rendered beyond each edge of a segment (vocoder edges)
  const SEG_XFADE = 0.03;       // s crossfade between neighbouring segments of a voice
  const EDGE_FADE = 0.008;      // s fade where a voice starts and ends (no click when trimmed on a loud spot)
  const VOICE_LUFS = -16;       // "Even out voice levels": every voice's recording is brought to this loudness
  const LEVEL_MIN_DB = -15;     // ... by at most this cut
  const LEVEL_MAX_DB = 18;      // ... and at most this boost (quieter takes stay a bit quieter: their noise)
  const CEILING = Math.pow(10, -1 / 20); // true-peak ceiling of the master limiter (-1 dBTP)
  const MEASURE_MAX_SEC = 180;  // mixes up to this long are measured in the background (preview at export level)
  const START_AHEAD = 0.05;     // s: a live graph is scheduled this far ahead, so every source starts on time
  const FADE_IN = 0.012;        // s: playback starts / stops with a short fade (no click on seek or re-render)
  const FADE_OUT = 0.015;
  const DUCK_AHEAD = 0.08;      // s: the background dips this much before a voice starts

  // Expansion ahead of the compressor: none up to the default compression (0.3), 12 dB from 0.8 (radios, phones,
  // megaphones), so heavy compression does not pump up the room noise between words
  function expanderRange(p) {
    const c = Math.max(0, Math.min(1, Number(p.compress === undefined ? 0.3 : p.compress)));
    return Math.max(0, Math.min(1, (c - 0.3) / 0.5)) * 12;
  }
  VFX.expanderRange = expanderRange;

  // Stages a voice's chains leave out when every piece of the voice has them at rest (one choice for all its
  // pieces, so they keep the same latency and their crossfades line up): vocal effort and its saturation, drive,
  // ring modulation, wow and the soft gate. Idle, they cost about as much render time as the rest of a chain.
  const STAGE_EPS = 1e-4;
  function stagesInUse(list) {
    const use = { effort: false, grit: false, drive: false, ringMix: false, wow: false, compress: false };
    for (let i = 0; i < list.length; i++) {
      const p = list[i] || {};
      const e = Number(p.effort) || 0;
      if (Math.abs(e) > STAGE_EPS) use.effort = true;
      if (effortShape(e).grit > STAGE_EPS) use.grit = true;
      if ((Number(p.drive) || 0) > STAGE_EPS) use.drive = true;
      if ((Number(p.ringMix) || 0) > STAGE_EPS) use.ringMix = true;
      if ((Number(p.wow) || 0) > STAGE_EPS) use.wow = true;
      if (expanderRange(p) > 0.01) use.compress = true;
    }
    return use;
  }
  // Whether value v of param id needs a stage that a chain left out (off: the chain's flags, see buildPieceChain)
  function stageNeeded(off, id, v) {
    const x = Number(v) || 0;
    if (id === 'effort') return Boolean((off.effort && Math.abs(x) > STAGE_EPS) || (off.grit && effortShape(x).grit > STAGE_EPS));
    if (!off[id]) return false;
    if (id === 'drive' || id === 'ringMix' || id === 'wow') return x > STAGE_EPS;
    if (id === 'compress') return expanderRange({ compress: x }) > 0.01;
    return x > 0; // a noise layer, the reverb send
  }
  VFX._stagesInUse = stagesInUse;
  VFX._stageNeeded = stageNeeded;

  // Envelope points [[timelineSec, gain], ...] plus a fade-in from 0 at tIn and a fade-out to 0 at tOut
  // (null: none); null when there is nothing to shape
  function withEdgeFades(points, tIn, tOut) {
    const pts = points ? points.slice() : [];
    if (typeof tIn === 'number') pts.push([tIn, 0], [tIn + EDGE_FADE, 1]);
    if (typeof tOut === 'number') pts.push([Math.max(typeof tIn === 'number' ? tIn + EDGE_FADE : 0, tOut - EDGE_FADE), 1], [tOut, 0]);
    pts.sort(function (a, b) { return a[0] - b[0]; });
    return pts.length ? pts : null;
  }
  VFX.withEdgeFades = withEdgeFades;

  // Talking speed of a parameter set (character speed x expression pace)
  function effSpeed(p) {
    return Math.max(0.25, Math.min(4, (Number(p.speed) || 1) * (Number(p.pace) || 1)));
  }

  // Weight of a segment at output sample n: 1 in its core, linear crossfades of xf samples centred on the
  // edges it shares with its neighbours (the first / last segment do not fade at the voice's ends)
  function segWeight(s, n, xf, first, last) {
    let w = 1;
    if (!first) w = Math.min(w, (n - (s.pos - xf / 2)) / xf);
    if (!last) w = Math.min(w, (s.pos + s.core + xf / 2 - n) / xf);
    return Math.max(0, Math.min(1, w));
  }

  function createEngine(options) {
    options = options || {};
    const SR = (VFX.DSP && VFX.DSP.SR) || 44100;
    const MAX_VOICES = VFX.MAX_VOICES || 6;
    const VOICE_PARAM_IDS = VFX.PARAMS.filter(function (p) { return p.kind === 'voice'; }).map(function (p) { return p.id; });

    // One entry per stacked voice. voices[0] also holds the scene (background, master, export) values;
    // the app keeps those identical in every voice (see VFX.composeMix).
    let voiceUid = 0;
    // Version of a recording: unique over the whole engine, never reused, so a render (renderedKey, segCache)
    // made for one recording can never be taken for another one (undo puts older recordings back)
    let rawCounter = 0;
    function newVoice(params) {
      return {
        uid: ++voiceUid,
        raw: null,            // mono Float32Array at 44100 Hz
        rawVersion: 0,
        trimStart: 0,
        trimEnd: 0,
        processed: null,      // mono Float32Array after the worker voice pass
        env: null,            // talk envelope (0..1 per 20 ms hop), for ducking the background
        renderedKey: null,    // voiceInputKey() of the last finished render
        seq: 0,
        debounce: null,
        segments: null,       // part-time layers: [{ from, to, params }] in recording seconds (null = one piece)
        segOut: null,         // rendered segments laid out end to end: [{ from, to, speed, params, out, lead, core, pos }]
        segCache: null,       // segment render key -> output
        median: 0,            // median pitch of the whole recording (shared by its segments)
        medianKey: null,
        params: params || VFX.defaultParams(),
        at: 0,                // start on the timeline (s, after the background pre-roll)
        // Clips on the timeline: [{ from, to, at }] in timeline order (from / to: seconds of the trimmed recording,
        // at: like `at`, which is the first clip's); null: one clip, the whole trimmed recording at `at`
        clips: null,
        muted: false,
        ownPlace: false,      // in a place of its own: its own room and background bed
        // What the recording says (AI edition): { language, model, words: [{ text, start, end, prob }] } in seconds of
        // the whole recording (not the trim). It goes with the recording: a new recording drops it, a cleaned-up
        // one (the same length) keeps it.
        transcript: null,
      };
    }
    const voices = [newVoice()];
    let active = 0;
    function cur() { return voices[active]; }
    // Master level and export settings (the same in every voice)
    function scene() { return voices[0].params; }
    // The shared place (background bed, its pre / post-roll and fades): the first voice that is not in a place of
    // its own; null when every voice has its own place
    function sharedSceneIndex() {
      for (let i = 0; i < voices.length; i++) if (!voices[i].ownPlace) return i;
      return -1;
    }
    function sharedScene() {
      const i = sharedSceneIndex();
      return i === -1 ? null : voices[i].params;
    }
    // A voice in a place of its own with background sounds plays its own bed
    function hasOwnBed(v) {
      return Boolean(v.ownPlace) && anySceneSound(v.params);
    }
    function hasAudio(v) { return Boolean(v && v.raw && v.raw.length > 0); }
    function anyAudio() { return voices.some(hasAudio); }

    // Caches to avoid re-synthesizing unchanged procedural assets
    const stingerCache = new Map();
    const irCache = new Map();
    const noiseCache = new Map(); // noise type -> { seconds, promise }
    const sceneCache = new Map(); // sound id (+ its settings) -> { seconds, promise } (several background sounds at once)

    // Live Web Audio playback state
    let audioCtx = null;
    let liveNodes = null;
    let isPlaying = false;
    let isLooping = false;
    let abOriginal = false;
    let playStartContextTime = 0;
    let playStartOffset = 0;
    let playGen = 0;              // bumped by every start / stop, so a slow start cannot resurrect playback
    let currentTimeline = mixTimeline({}, []);
    let stopTimer = null;
    let graphRebuildTimer = null;

    const callbacks = {
      onStateChange: options.onStateChange || function () {},
      onVoiceUpdated: options.onVoiceUpdated || function () {},
      onStatus: options.onStatus || function () {},
      // onError(err, { what, retry }): something failed; `retry` (a function, or null) tries it again
      onError: options.onError || function () {},
      // onLoudness(info): the mix's measured loudness or the gain to the target changed (see loudnessInfo)
      onLoudness: options.onLoudness || function () {},
    };

    // A render that a newer one replaced: not a failure
    function isSuperseded(err) {
      return Boolean(err && err.superseded);
    }
    function report(err, what, retry) {
      if (isSuperseded(err)) return;
      callbacks.onStatus(what + ' failed');
      try {
        callbacks.onError(err, { what: what, retry: retry || null });
      } catch (_) {}
    }

    function notifyState() {
      callbacks.onStateChange({
        isPlaying: isPlaying,
        isLooping: isLooping,
        abOriginal: abOriginal,
        currentTime: getCurrentTime(),
        duration: currentTimeline.total,
        hasAudio: anyAudio(),
      });
    }

    // The trimmed recording; the same array object until the audio or trim changes (waveform caches use it)
    function trimmedOf(v) {
      if (!hasAudio(v)) return new Float32Array(0);
      const c = v.trimCache;
      if (c && c.raw === v.raw && c.start === v.trimStart && c.end === v.trimEnd) return c.arr;
      const totalSec = v.raw.length / SR;
      const sSec = Math.max(0, Math.min(totalSec, v.trimStart));
      const eSec = Math.max(sSec + 0.05, Math.min(totalSec, v.trimEnd > 0 ? v.trimEnd : totalSec));
      const sIdx = Math.floor(sSec * SR);
      const eIdx = Math.min(v.raw.length, Math.ceil(eSec * SR));
      const arr = v.raw.subarray(sIdx, Math.max(sIdx + 1, eIdx));
      v.trimCache = { raw: v.raw, start: v.trimStart, end: v.trimEnd, arr: arr };
      return arr;
    }

    function lenSec(arr) {
      return arr && arr.length ? arr.length / SR : 0;
    }

    async function ensureStinger(id) {
      if (!id || id === 'none') return null;
      if (stingerCache.has(id)) return stingerCache.get(id);
      // Full edition: real recording when there is one (falls back to the procedural stinger on any error)
      if (VFX.Library && VFX.Library.has('stinger', id)) {
        try {
          const rec = await VFX.Library.stinger(id, SR);
          stingerCache.set(id, rec);
          return rec;
        } catch (_) {}
      }
      const arr = await VFX.call('stinger', { stingerId: id, sr: SR });
      stingerCache.set(id, arr);
      return arr;
    }

    async function ensureIR(type) {
      if (!type || type === 'none') return null;
      if (irCache.has(type)) return irCache.get(type);
      const ch = await VFX.call('ir', { irType: type, sr: SR });
      irCache.set(type, ch);
      return ch;
    }

    // One noise bed per type, regenerated only when a longer one is needed
    function ensureNoise(type, seconds) {
      const qSec = Math.max(1, Math.ceil(seconds * 2) / 2);
      const hit = noiseCache.get(type);
      if (hit && hit.seconds >= qSec) return hit.promise;
      const promise = VFX.call('noise', { noiseType: type, sr: SR, seconds: qSec });
      promise.catch(function () {
        const now = noiseCache.get(type);
        if (now && now.promise === promise) noiseCache.delete(type);
      });
      noiseCache.set(type, { seconds: qSec, promise: promise });
      return promise;
    }

    // Every background sound, synthesized or recorded, at the same loudness for the same slider level, so the
    // Full and Lite editions match and one sound is not 14 LU louder than another: a 50 Hz low cut (rumble
    // takes headroom and fools level meters; `lowCut` Hz instead for a sound made of low tones, like the pump
    // drone's 40-80 Hz), then a gain to BED_LUFS (within -10 / +6 dB, so a sparse sound like a ticking clock is
    // not pushed up to the level of rain), never above BED_PEAK.
    const BED_LUFS = -19;
    const BED_PEAK = 0.95;
    function levelBed(chs, lowCut) {
      if (!chs || !chs.length || !chs[0] || !chs[0].length || !VFX.Loudness) return chs;
      const w0 = (2 * Math.PI * Math.max(20, Math.min(50, Number(lowCut) || 50))) / SR;
      const cos = Math.cos(w0);
      const alpha = Math.sin(w0) / (2 * Math.SQRT1_2);
      const a0 = 1 + alpha;
      const b0 = (1 + cos) / 2 / a0, b1 = -(1 + cos) / a0, b2 = (1 + cos) / 2 / a0, a1 = (-2 * cos) / a0, a2 = (1 - alpha) / a0;
      for (let c = 0; c < chs.length; c++) {
        const x = chs[c];
        let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
        for (let i = 0; i < x.length; i++) {
          const xi = x[i];
          const y = b0 * xi + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
          x2 = x1; x1 = xi; y2 = y1; y1 = y;
          x[i] = y;
        }
      }
      const lufs = VFX.Loudness.integrated(chs, SR).lufs;
      if (!Number.isFinite(lufs)) return chs;
      let g = Math.pow(10, Math.max(-10, Math.min(6, BED_LUFS - lufs)) / 20);
      const peak = VFX.Loudness.samplePeak(chs);
      if (peak * g > BED_PEAK) g = BED_PEAK / peak;
      for (let c = 0; c < chs.length; c++) {
        const x = chs[c];
        for (let i = 0; i < x.length; i++) x[i] *= g;
      }
      return chs;
    }
    VFX.levelBed = levelBed;

    // A background sound's entry in SC.SCENES (its low cut, its settings), or null
    function sceneInfo(id) {
      const list = (VFX.SC && VFX.SC.SCENES) || [];
      for (let i = 0; i < list.length; i++) {
        if (list[i].id === id) return list[i];
      }
      return null;
    }

    // The settings of the sound in slot k of p that change how it is made (SC.SCENES controls: events a minute,
    // alarm interval, breaths a minute), or null. Only the ones that sound has, so a setting it does not use never
    // makes it again.
    function sceneOpts(p, k) {
      const info = sceneInfo(p[VFX.SOUND_SLOTS[k].scene]);
      if (!info || !info.controls) return null;
      const opts = {};
      for (let i = 0; i < info.controls.length; i++) {
        const key = info.controls[i];
        const id = VFX.SOUND_SLOTS[k][key];
        if (id && p[id] !== undefined) opts[key] = Number(p[id]);
      }
      return opts;
    }

    // Cache key of a sound made with these settings
    function sceneKey(id, opts) {
      return opts ? id + ' ' + JSON.stringify(opts) : id;
    }

    // Cached per sound and settings; concurrent requests for the same one share one worker render
    function ensureScene(id, seconds, opts) {
      if (!id || id === 'none') return Promise.resolve(null);
      const key = sceneKey(id, opts);
      const hit = sceneCache.get(key);
      if (hit && hit.seconds >= seconds) return hit.promise;
      const reqSec = Math.max(2, Math.ceil(seconds + 0.5));
      const synth = function () { return VFX.call('scene', { sceneId: id, sr: SR, seconds: reqSec, opts: opts || null }); };
      // Full edition: real recording when there is one (falls back to the procedural scene on any error)
      const recorded = VFX.Library && VFX.Library.has('scene', id);
      callbacks.onStatus(recorded ? 'Loading recorded background sound...' : 'Synthesizing background sound...');
      const render = recorded ? VFX.Library.scene(id, SR, reqSec).catch(synth) : synth();
      const info = sceneInfo(id);
      const promise = render.then(function (ch) {
        callbacks.onStatus('Ready');
        return levelBed(ch, info ? info.lowCut : undefined);
      }, function (err) {
        callbacks.onStatus('Ready');
        throw err;
      });
      promise.catch(function () {
        const now = sceneCache.get(key);
        if (now && now.promise === promise) sceneCache.delete(key);
      });
      sceneCache.set(key, { seconds: reqSec, promise: promise });
      return promise;
    }

    // Cache keys of the sounds p plays
    function activeSceneKeys(p) {
      const keys = [];
      for (let k = 0; k < VFX.SOUND_SLOTS.length; k++) {
        const id = p[VFX.SOUND_SLOTS[k].scene];
        if (id && id !== 'none') keys.push(sceneKey(id, sceneOpts(p, k)));
      }
      return keys;
    }

    // A voice cut into segments keeps its rendered pieces while only settings outside the worker change (effects,
    // room, levels: no new render); the pieces take those from the new segments. They kept the values of their
    // last render, so on a voice with part-time layers Low cut, Drive, Reverb... changed nothing.
    function syncPieceParams(v) {
      if (!v.segOut || !v.segments) return;
      for (let k = 0; k < v.segOut.length; k++) {
        const o = v.segOut[k];
        if (o.src !== undefined && v.segments[o.src]) o.params = v.segments[o.src].params;
      }
    }

    // Parameter sets a voice plays with: one per segment, or just its own
    function pieceParams(v) {
      return v.segOut ? v.segOut.map(function (s) { return s.params; }) : [v.params];
    }

    // Timeline from what is already cached (no worker calls), for instant UI updates
    // Second of the trimmed recording -> second of the voice's rendered output, and back: through the pieces of a
    // voice with part-time layers (each at its own speed), else at the voice's talking speed
    function recToOut(v, sec) {
      const s0 = Math.max(0, Number(sec) || 0);
      if (v.segOut) {
        for (let k = 0; k < v.segOut.length; k++) {
          const s = v.segOut[k];
          if (s0 <= s.to || k === v.segOut.length - 1) return s.pos / SR + (Math.min(s.to, Math.max(s.from, s0)) - s.from) / s.speed;
        }
      }
      return Math.min(s0, trimmedOf(v).length / SR) / effSpeed(v.params);
    }
    function outToRec(v, o) {
      const dur = trimmedOf(v).length / SR;
      const os = Math.max(0, Number(o) || 0) * SR;
      if (v.segOut) {
        for (let k = 0; k < v.segOut.length; k++) {
          const s = v.segOut[k];
          if (os < s.pos + s.core || k === v.segOut.length - 1) return Math.max(0, Math.min(dur, s.from + (Math.max(0, os - s.pos) / SR) * s.speed));
        }
      }
      return Math.max(0, Math.min(dur, (os / SR) * effSpeed(v.params)));
    }

    // A voice's clips as placed, in timeline order: { from, to, at, rel (= at - v.at: from the voice's first clip),
    // oA, oB (the stretch of its rendered output it plays, s) }. A voice without clips is one: its whole recording.
    function clipLayout(v) {
      const list = v.clips || [{ from: 0, to: trimmedOf(v).length / SR, at: v.at }];
      const outDur = v.processed ? v.processed.length / SR : 0;
      return list.map(function (c) {
        const oA = Math.min(outDur, recToOut(v, c.from));
        return { from: c.from, to: c.to, at: c.at, rel: c.at - v.at, oA: oA, oB: Math.min(outDur, Math.max(oA, recToOut(v, c.to))) };
      });
    }

    // How long a voice lasts on the timeline: its rendered output, or from its first clip to the end of its last
    function voiceSpan(v) {
      if (!v.processed) return 0;
      if (!v.clips) return v.processed.length / SR;
      let end = 0;
      const lay = clipLayout(v);
      for (let k = 0; k < lay.length; k++) end = Math.max(end, lay[k].rel + lay[k].oB - lay[k].oA);
      return end;
    }

    // The pieces a voice with clips plays, in timeline order: each a stretch of one rendered piece (the whole voice,
    // or a part-time segment) where its clip puts it, in the form of segOut: { seg (index of the rendered piece),
    // params, run, out, pos (sample from the voice's start), lead (samples of out before it), core, o0 (sample of
    // output where it starts), gapBefore / gapAfter (nothing right before / after it: fades of its own, no
    // crossfade) }. A stretch that goes on from the one before it on the timeline and in the output (a split that
    // was not moved) joins it, so it sounds exactly as before.
    function clipPieces(v) {
      const lay = clipLayout(v);
      const segs = v.segOut || [{ pos: 0, lead: 0, core: v.processed.length, out: v.processed, params: v.params, run: 0 }];
      const pieces = [];
      for (let k = 0; k < lay.length; k++) {
        const c = lay[k];
        const a = Math.round(c.oA * SR);
        const b = Math.round(c.oB * SR);
        for (let s = 0; s < segs.length; s++) {
          const sg = segs[s];
          const s0 = Math.max(a, sg.pos);
          const s1 = Math.min(b, sg.pos + sg.core);
          if (s1 - s0 < 1) continue;
          const pos = Math.round(c.rel * SR) + (s0 - a);
          const lead = sg.lead + (s0 - sg.pos);
          const prev = pieces[pieces.length - 1];
          if (prev && prev.seg === s && Math.abs(prev.pos + prev.core - pos) <= 2 && Math.abs(prev.o0 + prev.core - s0) <= 2) {
            prev.core = Math.max(prev.core, pos + (s1 - s0) - prev.pos);
            continue;
          }
          pieces.push({ seg: s, params: sg.params, run: sg.run, out: sg.out, pos: pos, lead: lead, core: s1 - s0, o0: s0 });
        }
      }
      pieces.sort(function (x, y) { return x.pos - y.pos; });
      for (let k = 0; k < pieces.length; k++) {
        const p = pieces[k];
        p.gapBefore = k === 0 || pieces[k - 1].pos + pieces[k - 1].core < p.pos - 1;
        p.gapAfter = k === pieces.length - 1 || p.pos + p.core < pieces[k + 1].pos - 1;
        // a crossfade with the same signal (it goes on in the output, from the same render) is linear
        p.sameAsPrev = k > 0 && !p.gapBefore && pieces[k - 1].run === p.run && Math.abs(pieces[k - 1].o0 + pieces[k - 1].core - p.o0) <= 2;
      }
      return pieces;
    }

    // The talk envelope (for ducking) of a voice with clips, in hops from its first clip: the loudest clip there
    function clipEnv(v, env, hopSec) {
      const lay = clipLayout(v);
      const n = Math.max(1, Math.ceil(voiceSpan(v) / hopSec));
      const out = new Float32Array(n);
      for (let k = 0; k < lay.length; k++) {
        const c = lay[k];
        const h1 = Math.min(n, Math.ceil((c.rel + c.oB - c.oA) / hopSec));
        for (let h = Math.max(0, Math.floor(c.rel / hopSec)); h < h1; h++) {
          const j = Math.max(0, Math.min(env.length - 1, Math.floor((c.oA + h * hopSec - c.rel) / hopSec)));
          if (env[j] > out[h]) out[h] = env[j];
        }
      }
      return out;
    }

    function timelineFromCaches() {
      if (abOriginal) return originalMix().timeline;
      return mixTimeline(sharedScene() || {}, voices.map(function (v) {
        if (!v.processed || v.processed.length === 0) return null;
        const ps = pieceParams(v);
        let tail = 0;
        for (let i = 0; i < ps.length; i++) tail = Math.max(tail, tailSeconds(ps[i], irCache.get(ps[i].reverbType), SR));
        return {
          at: v.at,
          dur: voiceSpan(v),
          startStingerDur: lenSec(stingerCache.get(ps[0].startStinger)),
          endStingerDur: lenSec(stingerCache.get(ps[ps.length - 1].endStinger)),
          tail: tail,
          ownPostRoll: hasOwnBed(v) ? Number(v.params.postRoll) || 0 : 0,
        };
      }));
    }

    // Everything one render of the mix needs. opts.only = voice index: just that voice, from 0 s, with no
    // background (a voice exported on its own); otherwise every voice at its place, plus the background.
    async function prepareMix(opts) {
      opts = opts || {};
      const solo = typeof opts.only === 'number';
      const sc = sharedScene();
      const entries = [];
      for (let i = 0; i < voices.length; i++) {
        const v = voices[i];
        if (!v.processed || v.processed.length === 0 || (solo && i !== opts.only)) {
          entries.push(null);
          continue;
        }
        const p = v.params;
        // Every piece (segment) brings its own stingers and room; the block uses the first piece's start
        // stinger and the last piece's end stinger
        const pieces = [];
        let tail = 0;
        const ps = pieceParams(v);
        for (let k = 0; k < ps.length; k++) {
          const piece = {
            params: ps[k],
            startStingerArr: await ensureStinger(ps[k].startStinger),
            endStingerArr: await ensureStinger(ps[k].endStinger),
            irCh: await ensureIR(ps[k].reverbType),
          };
          tail = Math.max(tail, tailSeconds(ps[k], piece.irCh, SR));
          pieces.push(piece);
        }
        entries.push({
          index: i,
          voice: v,
          params: p,
          pieces: pieces,
          play: solo || !v.muted,
          levelGain: voiceLevelGain(v),
          gateDb: gateThresholdDb(v),
          startStingerArr: pieces[0].startStingerArr,
          endStingerArr: pieces[pieces.length - 1].endStingerArr,
          irCh: pieces[0].irCh,
          at: solo ? 0 : v.at,
          dur: voiceSpan(v),
          startStingerDur: lenSec(pieces[0].startStingerArr),
          endStingerDur: lenSec(pieces[pieces.length - 1].endStingerArr),
          tail: tail,
          ownPostRoll: !solo && hasOwnBed(v) ? Number(p.postRoll) || 0 : 0,
        });
      }
      const tl = mixTimeline(sc || {}, entries, { noBackground: solo });

      // A voice in a place of its own: its bed from its pre-roll before it starts to its post-roll after it ends
      if (!solo) {
        for (let i = 0; i < entries.length; i++) {
          const e = entries[i];
          if (!e || !hasOwnBed(e.voice)) continue;
          const vt = tl.voices[i];
          const t0 = Math.max(0, vt.startStingerOffset - Math.max(0, Number(e.params.preRoll) || 0));
          const t1 = Math.min(tl.total, vt.blockEnd + vt.ownPostRoll);
          const chs = await Promise.all(VFX.SOUND_SLOTS.map(function (slot, k) { return ensureScene(e.params[slot.scene], t1 - t0, sceneOpts(e.params, k)); }));
          e.ownBed = { t0: t0, t1: t1, chs: chs };
        }
      }

      // Noise beds long enough for the longest voice, plus a different starting point for every voice
      let maxTx = 0.2;
      for (let i = 0; i < tl.voices.length; i++) {
        if (tl.voices[i]) maxTx = Math.max(maxTx, tl.voices[i].txDur);
      }
      const noiseSec = maxTx + NOISE_STAGGER * voices.length + 1;
      // Only the noise types some piece of some voice actually uses (a 9-minute voice needs ~95 MB per type)
      const usedNoise = {};
      for (let i = 0; i < entries.length; i++) {
        if (!entries[i]) continue;
        for (let k = 0; k < entries[i].pieces.length; k++) {
          const pp = entries[i].pieces[k].params;
          for (let t = 0; t < NOISE_TYPES.length; t++) if (Number(pp[NOISE_TYPES[t]]) > 0) usedNoise[NOISE_TYPES[t]] = true;
        }
      }
      const loaded = await Promise.all(NOISE_TYPES.map(function (t) { return usedNoise[t] ? ensureNoise(t, noiseSec) : null; })
        .concat(solo || !sc ? [] : VFX.SOUND_SLOTS.map(function (slot, k) { return ensureScene(sc[slot.scene], tl.total, sceneOpts(sc, k)); })));
      const noises = {};
      for (let i = 0; i < NOISE_TYPES.length; i++) noises[NOISE_TYPES[i]] = loaded[i];

      // Keep memory bounded: drop cached sounds that are no longer in use once the cache grows
      if (sceneCache.size > 8) {
        let inUse = sc ? activeSceneKeys(sc) : [];
        for (let i = 0; i < voices.length; i++) {
          if (voices[i].ownPlace) inUse = inUse.concat(activeSceneKeys(voices[i].params));
        }
        sceneCache.forEach(function (_, key) {
          if (inUse.indexOf(key) === -1) sceneCache.delete(key);
        });
      }

      return {
        timeline: tl,
        scene: solo ? null : sc,
        master: scene(),
        entries: entries,
        noises: noises,
        background: !solo,
        sceneChs: solo || !sc ? [] : loaded.slice(NOISE_TYPES.length),
      };
    }

    // "Even out voice levels": the gain that brings voice v's trimmed recording to VOICE_LUFS (1 when off).
    // Measured once per recording and trim.
    function voiceLevelGain(v) {
      if (scene().levelVoices === 'off' || !hasAudio(v) || !VFX.Loudness) return 1;
      measureVoice(v);
      return Math.pow(10, v.levelDb / 20);
    }

    // Loudness of a voice's trimmed recording and the levelling gain for it (once per recording and trim)
    function measureVoice(v) {
      const key = v.rawVersion + '|' + v.trimStart + '|' + v.trimEnd;
      if (v.levelKey === key) return;
      const lufs = VFX.Loudness ? VFX.Loudness.integrated([trimmedOf(v)], SR).lufs : -16;
      v.levelKey = key;
      v.lufs = Number.isFinite(lufs) ? lufs : -60;
      v.levelDb = Number.isFinite(lufs) ? Math.max(LEVEL_MIN_DB, Math.min(LEVEL_MAX_DB, VOICE_LUFS - lufs)) : 0;
    }

    // The soft gate's threshold for a voice: 20 dB under its loudness where the gate sits (after levelling)
    function gateThresholdDb(v) {
      if (!hasAudio(v)) return -42;
      measureVoice(v);
      const at = scene().levelVoices === 'off' ? v.lufs : v.lufs + v.levelDb;
      return Math.max(-70, Math.min(-25, at - 20));
    }

    // A/B "Original": every unmuted voice as recorded (trimmed), at its own start, no effects or background
    function originalMix() {
      const list = voices.map(function (v) {
        const t = trimmedOf(v);
        if (t.length <= 1) return null;
        let dur = t.length / SR;
        if (v.clips) {
          dur = 0;
          for (let k = 0; k < v.clips.length; k++) dur = Math.max(dur, v.clips[k].at - v.at + v.clips[k].to - v.clips[k].from);
        }
        return { at: v.at, dur: dur, tail: 0 };
      });
      const tl = mixTimeline({}, list, { noBackground: true });
      const original = [];
      for (let i = 0; i < voices.length; i++) {
        const v = voices[i];
        if (!list[i] || v.muted) continue;
        const t = trimmedOf(v);
        // with clips: each clip's stretch of the recording where the clip is
        const parts = v.clips ? v.clips.map(function (c) {
          return { raw: t.subarray(Math.floor(c.from * SR), Math.min(t.length, Math.ceil(c.to * SR))), start: tl.voices[i].voiceStart + c.at - v.at };
        }) : [{ raw: t, start: tl.voices[i].voiceStart }];
        for (let k = 0; k < parts.length; k++) {
          original.push({ index: i, raw: parts[k].raw, start: parts[k].start, params: v.params, levelGain: voiceLevelGain(v) });
        }
      }
      return { timeline: tl, scene: null, master: scene(), original: original };
    }

    // Core Web Audio graph builder shared identically between live AudioContext and OfflineAudioContext.
    // Every voice gets its own chain (voice, stingers, radio noise, EQ, drive, ring mod, wow, compressor,
    // level, pan, echo, reverb send); voices in the same room share one convolver; the background sounds
    // are shared and dip under whichever voice is talking.
    // mix.masterLevel: the master gain (master level x loudness gain); mix.limiter: the limiter worklet is loaded
    // in ctx; mix.measure: no limiter (the loudness measurement wants the unlimited mix)
    function buildGraph(ctx, mix, offsetSec, useOriginal) {
      offsetSec = Math.max(0, Number(offsetSec) || 0);
      const live = typeof OfflineAudioContext === 'undefined' || !(ctx instanceof OfflineAudioContext);
      const now = ctx.currentTime + (live ? START_AHEAD : 0);
      const tl = mix.timeline;
      const sc = mix.scene;
      const sources = [];

      function scheduleBufferSource(buf, dest, timelineStart, maxDur, bufOffset) {
        if (!buf) return null;
        const off = Math.max(0, Math.min(buf.duration, Number(bufOffset) || 0));
        const avail = buf.duration - off;
        const dur = maxDur !== undefined ? Math.min(avail, maxDur) : avail;
        if (dur <= 0) return null;
        const timelineEnd = timelineStart + dur;
        if (offsetSec >= timelineEnd) return null;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.connect(dest);
        if (offsetSec <= timelineStart) {
          src.start(now + (timelineStart - offsetSec), off, dur);
        } else {
          const skip = offsetSec - timelineStart;
          src.start(now, off + skip, Math.max(0.001, dur - skip));
        }
        sources.push(src);
        return src;
      }

      // Master level -> true-peak limiter (-1 dBTP) -> output
      const masterGain = ctx.createGain();
      const level = mix.masterLevel !== undefined ? mix.masterLevel : num((mix.master || {}).masterVol, 1.0);
      if (live) {
        masterGain.gain.setValueAtTime(0, now);
        masterGain.gain.linearRampToValueAtTime(level, now + FADE_IN);
      } else {
        masterGain.gain.value = level;
      }
      const out = masterLimiter(ctx, masterGain, mix);

      // Stop all sources AND detach the output, so echo feedback loops and reverb tails do not keep ringing (or
      // overlap the next graph) after stop / pause / seek / re-render. A live graph fades out first (no click).
      function stopAll() {
        const finish = function () {
          for (let i = 0; i < sources.length; i++) {
            try { sources[i].stop(); } catch (_) {}
          }
          try { out.disconnect(); } catch (_) {}
        };
        if (!live) {
          finish();
          return;
        }
        try {
          const t = ctx.currentTime;
          masterGain.gain.cancelScheduledValues(t);
          masterGain.gain.setValueAtTime(masterGain.gain.value, t);
          masterGain.gain.linearRampToValueAtTime(0, t + FADE_OUT);
        } catch (_) {}
        setTimeout(finish, Math.round((FADE_OUT + 0.02) * 1000));
      }

      // A/B Original bypass mode
      if (useOriginal) {
        const vols = [];
        for (let i = 0; i < mix.original.length; i++) {
          const o = mix.original[i];
          // one level per voice (a voice with clips has a part per clip)
          let g = vols[o.index] ? vols[o.index].voiceVolGain : null;
          if (!g) {
            g = ctx.createGain();
            g.gain.value = num(o.params.voiceVol, 1.0);
            g.connect(masterGain);
          }
          const lv = ctx.createGain();
          lv.gain.value = o.levelGain || 1;
          lv.connect(g);
          const fades = envelopeGain(withEdgeFades(null, o.start, o.start + o.raw.length / SR));
          fades.connect(lv);
          scheduleBufferSource(cachedBuffer(ctx, [o.raw]), fades, o.start);
          vols[o.index] = { voiceVolGain: g };
        }
        return { sources: sources, masterGain: masterGain, voices: vols, stopAll: stopAll, startAt: now };
      }

      // Noise beds: one buffer per type, shared by every voice
      const noiseBufs = {};
      function noiseBuf(type) {
        const arr = mix.noises ? mix.noises[type] : null;
        if (!arr || arr.length === 0) return null;
        if (!noiseBufs[type]) noiseBufs[type] = cachedBuffer(ctx, [arr]);
        return noiseBufs[type];
      }
      const convolvers = {}; // reverb type -> ConvolverNode shared by the voices in that room

      // An AudioParam that follows [[timelineSec, value], ...] (linear between points, the first value before
      // them, the last after), honouring the start offset
      function automateParam(param, points) {
        if (!points || !points.length) return;
        const valueAt = function (t) {
          if (t <= points[0][0]) return points[0][1];
          for (let i = 1; i < points.length; i++) {
            if (t <= points[i][0]) {
              const a = points[i - 1];
              const b = points[i];
              return b[0] > a[0] ? a[1] + ((b[1] - a[1]) * (t - a[0])) / (b[0] - a[0]) : b[1];
            }
          }
          return points[points.length - 1][1];
        };
        param.setValueAtTime(valueAt(offsetSec), now);
        for (let i = 0; i < points.length; i++) {
          if (points[i][0] > offsetSec) param.linearRampToValueAtTime(points[i][1], now + (points[i][0] - offsetSec));
        }
      }

      // Gain that follows [[timelineSec, value], ...]
      function envelopeGain(points) {
        const g = ctx.createGain();
        if (points && points.length) automateParam(g.gain, points);
        return g;
      }

      // One full voice chain for a piece of a voice: the whole voice, or one segment of it when a layer only
      // covers part of the voice. pc = { params, buffer, bufStart (timeline s of buffer[0]), env (crossfade
      // points or null), startStinger / endStinger ({ arr, at } or null), txStart, txDur, stagger, irCh }.
      function buildPieceChain(pc) {
        const p = pc.params;

        // Voice chain input bus
        const voiceChainIn = ctx.createGain();

        // 1. Processed Voice Source -> vocal effort (Expression: the voice itself, before any device or
        //    radio effect, so yelling into a phone still sounds like yelling) -> chain input
        const effortIn = ctx.createGain();
        // Stages at rest for every piece of this voice are left out (stagesInUse). off[id]: the stage param id
        // needs is not in this graph, so moving it off its rest value rebuilds the graph (setParam)
        const use = pc.use || stagesInUse([p]);
        const off = {};
        const eff = effortShape(p.effort);
        let effLow = null, effPres = null, effHigh = null, effShaper = null, effLevel = null;
        if (use.effort) {
          effLow = ctx.createBiquadFilter();
          effLow.type = 'lowshelf';
          effLow.frequency.value = 220;
          effLow.gain.value = eff.low;
          effPres = ctx.createBiquadFilter();
          effPres.type = 'peaking';
          effPres.frequency.value = 2600;
          effPres.Q.value = 0.9;
          effPres.gain.value = eff.presence;
          effHigh = ctx.createBiquadFilter();
          effHigh.type = 'highshelf';
          effHigh.frequency.value = 5500;
          effHigh.gain.value = eff.high;
          effLevel = ctx.createGain();
          effLevel.gain.value = eff.level;
          effortIn.connect(effLow);
          effLow.connect(effPres);
          effPres.connect(effHigh);
          if (use.grit) {
            // The strained-voice saturation starts above an effort of 0.4
            const effSat = headroomShaper(ctx, makeEffortCurve(eff.grit), '2x');
            effShaper = effSat.shaper;
            effHigh.connect(effSat.input);
            effSat.output.connect(effLevel);
          } else {
            effHigh.connect(effLevel);
            off.grit = true;
          }
          effLevel.connect(voiceChainIn);
        } else {
          effortIn.connect(voiceChainIn);
          off.effort = true;
        }
        // The voice fades in / out over EDGE_FADE where it starts and ends (a trim on a loud spot would click)
        const voiceEnv = envelopeGain(withEdgeFades(pc.env, pc.fadeInAt, pc.fadeOutAt));
        const voiceLevel = ctx.createGain();
        voiceLevel.gain.value = pc.levelGain || 1;
        voiceEnv.connect(voiceLevel);
        // Expander on the recording itself (its room noise), not on an effect's own static: heavy compression
        // later would pump that room noise up between the words (worklet loaded: preview and export alike). Left
        // out while compression is light (no range)
        let expander = null;
        const canGate = Boolean(mix.limiter || mix.workletReady);
        if (canGate && use.compress) {
          expander = new AudioWorkletNode(ctx, 'vfx-expander', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], channelCount: 1, channelCountMode: 'explicit', processorOptions: { thresholdDb: pc.gateDb === undefined ? -42 : pc.gateDb } });
          expander.parameters.get('range').value = expanderRange(p);
          voiceLevel.connect(expander);
          expander.connect(effortIn);
        } else {
          voiceLevel.connect(effortIn);
          if (canGate) off.compress = true;
        }
        scheduleBufferSource(cachedBuffer(ctx, [pc.buffer]), voiceEnv, pc.bufStart, pc.maxDur, pc.bufOffset);

        // 2. Start & End Stingers (routed into voiceChainIn so radio filters apply)
        const stingerGain = ctx.createGain();
        stingerGain.gain.value = num(p.stingerVol, 0.6);
        stingerGain.connect(voiceChainIn);
        if (pc.startStinger && pc.startStinger.arr && pc.startStinger.arr.length > 0) {
          scheduleBufferSource(cachedBuffer(ctx, [pc.startStinger.arr]), stingerGain, pc.startStinger.at);
        }
        if (pc.endStinger && pc.endStinger.arr && pc.endStinger.arr.length > 0) {
          scheduleBufferSource(cachedBuffer(ctx, [pc.endStinger.arr]), stingerGain, pc.endStinger.at);
        }

        // 3. Transmission Noise Beds (static, crackle, hum, hiss) over voiceStart-0.15 .. voiceEnd+0.15
        //    (a segment's noise crossfades with its voice)
        const txEnv = pc.env ? envelopeGain(pc.env) : ctx.createGain();
        if (!pc.env && offsetSec < pc.txStart + pc.txDur) {
          txEnv.gain.setValueAtTime(1.0, now);
        }
        txEnv.connect(voiceChainIn);

        // A noise type at 0 gets no source at all (its bed is not even loaded); raising it rebuilds the graph
        function addNoiseLayer(type, initLevel) {
          const g = ctx.createGain();
          const level = Number(initLevel) || 0;
          g.gain.value = level;
          g.connect(txEnv);
          if (level > 0 && noiseBuf(type)) scheduleBufferSource(noiseBuf(type), g, pc.txStart, pc.txDur, pc.stagger);
          else off[type] = true;
          return g;
        }

        const staticGain = addNoiseLayer('static', p.static);
        const crackleGain = addNoiseLayer('crackle', p.crackle);
        const humGain = addNoiseLayer('hum', p.hum);
        const hissGain = addNoiseLayer('hiss', p.hiss);

        // 4. Tone Filters: Highpass -> Lowpass -> Peaking Mid EQ
        const hpFilter = ctx.createBiquadFilter();
        hpFilter.type = 'highpass';
        hpFilter.frequency.value = Math.max(20, Math.min(2000, Number(p.lowCut) || 20));
        hpFilter.Q.value = 0.707;

        const lpFilter = ctx.createBiquadFilter();
        lpFilter.type = 'lowpass';
        lpFilter.frequency.value = Math.max(500, Math.min(20000, Number(p.highCut) || 20000));
        lpFilter.Q.value = 0.707;

        const midFilter = ctx.createBiquadFilter();
        midFilter.type = 'peaking';
        midFilter.frequency.value = Math.max(200, Math.min(6000, Number(p.midFreq) || 1500));
        midFilter.Q.value = 1.1;
        midFilter.gain.value = Math.max(-18, Math.min(18, Number(p.midGain) || 0));

        // 5. WaveShaper Drive (4x oversample, with headroom); left out at 0
        let driveNode = null;
        let driveOut = midFilter;
        if (use.drive) {
          const driveSat = headroomShaper(ctx, makeDriveCurve(p.drive), '4x');
          midFilter.connect(driveSat.input);
          driveNode = driveSat.shaper;
          driveOut = driveSat.output;
        } else {
          off.drive = true;
        }

        // 6. Ring Modulator (dry/wet mix); left out at 0
        let ringDry = null, ringWet = null, ringOsc = null;
        let ringOut = driveOut;
        if (use.ringMix) {
          const ringMixVal = Math.max(0, Math.min(1, Number(p.ringMix) || 0));
          ringDry = ctx.createGain();
          ringDry.gain.value = 1 - ringMixVal;
          ringWet = ctx.createGain();
          ringWet.gain.value = ringMixVal;
          const ringMultiplier = ctx.createGain();
          ringMultiplier.gain.value = 0;

          ringOsc = ctx.createOscillator();
          ringOsc.type = 'sine';
          ringOsc.frequency.value = Math.max(5, Math.min(2000, Number(p.ringFreq) || 30));
          ringOsc.connect(ringMultiplier.gain);
          ringOsc.start(now);
          sources.push(ringOsc);

          const ringSum = ctx.createGain();
          driveOut.connect(ringDry);
          ringDry.connect(ringSum);
          driveOut.connect(ringMultiplier);
          ringMultiplier.connect(ringWet);
          ringWet.connect(ringSum);
          ringOut = ringSum;
        } else {
          off.ringMix = true;
        }

        // 7. Tape Wow / Flutter (LFO-modulated DelayNode). At 0 only its fixed 12 ms delay stays (no LFO), so the
        //    voice keeps its timing
        const wowDelay = ctx.createDelay(0.1);
        // ... plus the latency of the stages this chain left out (measureShaperLatency)
        const lat = shaperLatency[ctx.sampleRate] || { '2x': 0, '4x': 0 };
        let stand = 0;
        if (!use.grit) stand += lat['2x'];
        if (!use.drive) stand += lat['4x'];
        if (canGate && !use.compress) stand += gateLatencyAt(ctx.sampleRate);
        wowDelay.delayTime.value = 0.012 + stand / ctx.sampleRate;
        let wowDepth = null;
        if (use.wow) {
          wowDepth = ctx.createGain();
          wowDepth.gain.value = Math.max(0, Math.min(1, Number(p.wow) || 0)) * 0.004;
          const wowLfo = ctx.createOscillator();
          wowLfo.type = 'sine';
          wowLfo.frequency.value = 2.1;
          wowLfo.connect(wowDepth);
          wowDepth.connect(wowDelay.delayTime);
          wowLfo.start(now);
          sources.push(wowLfo);
        } else {
          off.wow = true;
        }

        // 8-11. Compressor, level, pan, echo and reverb sends: the piece's own tail, or the one every piece of a
        //       voice shares when they agree on it (pc.tail), so its compressor and echo run on across the cuts
        const tail = pc.tail || buildTail(p, pc.irCh);
        Object.keys(tail.off).forEach(function (k) { off[k] = true; });
        const compressor = tail.compressor;
        const compMakeup = tail.compMakeup;
        const voiceVolGain = tail.voiceVolGain;
        const panner = tail.panner;
        const echoDelay = tail.echoDelay;
        const echoFb = tail.echoFb;
        const echoWet = tail.echoWet;
        const reverbWet = tail.reverbWet;

        // Connect linear voice chain
        voiceChainIn.connect(hpFilter);
        hpFilter.connect(lpFilter);
        lpFilter.connect(midFilter);
        ringOut.connect(wowDelay);
        wowDelay.connect(tail.input);

        return {
          effLow: effLow,
          effPres: effPres,
          effHigh: effHigh,
          effShaper: effShaper,
          effLevel: effLevel,
          hpFilter: hpFilter,
          lpFilter: lpFilter,
          midFilter: midFilter,
          driveNode: driveNode,
          ringDry: ringDry,
          ringWet: ringWet,
          ringOsc: ringOsc,
          wowDepth: wowDepth,
          compressor: compressor,
          compMakeup: compMakeup,
          voiceVolGain: voiceVolGain,
          panner: panner,
          echoDelay: echoDelay,
          echoFb: echoFb,
          echoWet: echoWet,
          reverbWet: reverbWet,
          staticGain: staticGain,
          crackleGain: crackleGain,
          humGain: humGain,
          hissGain: hissGain,
          off: off,
          expander: expander,
          stingerGain: stingerGain,
        };
      }

      // The end of a voice chain: compressor -> make-up -> level -> pan -> master, plus the echo and reverb sends
      function buildTail(p, irCh) {
        const compVal = Math.max(0, Math.min(1, num(p.compress, 0.3)));
        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.value = -6 - compVal * 32;
        compressor.knee.value = 10;
        compressor.ratio.value = 1 + compVal * 11;
        compressor.attack.value = 0.004;
        compressor.release.value = 0.14;
        const compMakeup = ctx.createGain();
        compMakeup.gain.value = 1 + compVal * 0.45;
        const voiceVolGain = ctx.createGain();
        voiceVolGain.gain.value = num(p.voiceVol, 1.0);
        const panner = ctx.createStereoPanner();
        panner.pan.value = Math.max(-1, Math.min(1, Number(p.pan) || 0));
        compressor.connect(compMakeup);
        compMakeup.connect(voiceVolGain);
        voiceVolGain.connect(panner);
        panner.connect(masterGain);

        // Echo send (delay + feedback loop with high-cut damping)
        const echoDelay = ctx.createDelay(2.0);
        echoDelay.delayTime.value = Math.max(0.02, Math.min(1.5, Number(p.echoTime) || 0.3));
        const echoDamp = ctx.createBiquadFilter();
        echoDamp.type = 'lowpass';
        echoDamp.frequency.value = 3200;
        const echoFb = ctx.createGain();
        echoFb.gain.value = Math.max(0, Math.min(0.9, Number(p.echoFeedback) || 0.35));
        const echoWet = ctx.createGain();
        echoWet.gain.value = Math.max(0, Math.min(1, Number(p.echoMix) || 0));
        panner.connect(echoDelay);
        echoDelay.connect(echoDamp);
        echoDamp.connect(echoFb);
        echoFb.connect(echoDelay);
        echoDamp.connect(echoWet);
        echoWet.connect(masterGain);

        // Reverb send (ConvolverNode with procedural IR). The send level sits before the convolver, so voices in
        // the same room can share it (convolution is linear: same result as one per voice).
        const reverbWet = ctx.createGain();
        const revMix = (p.reverbType && p.reverbType !== 'none') ? Math.max(0, Math.min(1, num(p.reverbMix, 0.25))) : 0;
        reverbWet.gain.value = revMix;
        // A send at 0 is left out, and so is the convolver of a room nobody sends to (the costliest node)
        const off = {};
        if (p.reverbType && p.reverbType !== 'none' && irCh) {
          if (revMix > 0) {
            let convolver = convolvers[p.reverbType];
            if (!convolver) {
              convolver = ctx.createConvolver();
              convolver.buffer = irBufferFor(ctx, irCh);
              convolver.connect(masterGain);
              convolvers[p.reverbType] = convolver;
            }
            panner.connect(reverbWet);
            reverbWet.connect(convolver);
          } else {
            off.reverbMix = true;
          }
        }
        return {
          input: compressor, compressor: compressor, compMakeup: compMakeup, voiceVolGain: voiceVolGain, panner: panner,
          echoDelay: echoDelay, echoFb: echoFb, echoWet: echoWet, reverbWet: reverbWet, off: off,
        };
      }

      // Crossfade points around a cut at `center`: linear when both sides come from the same render (the same
      // signal: linear keeps the level), equal-power when the voice processing differs (no dip in the middle)
      function fadePoints(center, xf, rising, sameSignal) {
        if (sameSignal) return [[center - xf / 2, rising ? 0 : 1], [center + xf / 2, rising ? 1 : 0]];
        const pts = [];
        for (let k = 0; k <= 6; k++) {
          const u = k / 6;
          const g = rising ? Math.sin((u * Math.PI) / 2) : Math.cos((u * Math.PI) / 2);
          pts.push([center - xf / 2 + u * xf, g]);
        }
        return pts;
      }
      // The tail of a voice cut into segments: one compressor, level, pan and echo for all its pieces, their values
      // changing over each crossfade (cuts: timeline seconds between piece s - 1 and s); one reverb send per room
      // the pieces use, open while a piece in that room plays
      function buildSegmentTail(list, cuts, irChs, xf) {
        const steps = function (valueOf) {
          const pts = [[-1, valueOf(list[0])]];
          for (let s = 1; s < list.length; s++) {
            const a = valueOf(list[s - 1]);
            const b = valueOf(list[s]);
            if (a === b) continue;
            pts.push([cuts[s - 1] - xf / 2, a], [cuts[s - 1] + xf / 2, b]);
          }
          return pts;
        };
        const comp = function (p) { return Math.max(0, Math.min(1, num(p.compress, 0.3))); };
        // The compressor changes ahead of a cut into heavier compression (it is already holding the louder piece
        // down when it arrives, instead of letting its first milliseconds through) and after a cut out of it
        const AHEAD = 0.03;
        const compSteps = function (valueOf) {
          const pts = [[-1, valueOf(list[0])]];
          for (let s = 1; s < list.length; s++) {
            const a = valueOf(list[s - 1]);
            const b = valueOf(list[s]);
            if (a === b) continue;
            const harder = comp(list[s]) > comp(list[s - 1]);
            const t0 = harder ? cuts[s - 1] - xf / 2 - AHEAD : cuts[s - 1] + xf / 2;
            pts.push([t0, a], [t0 + AHEAD, b]);
          }
          return pts;
        };
        const tail = buildTail(list[0], null);
        automateParam(tail.compressor.threshold, compSteps(function (p) { return -6 - comp(p) * 32; }));
        automateParam(tail.compressor.ratio, compSteps(function (p) { return 1 + comp(p) * 11; }));
        automateParam(tail.compMakeup.gain, compSteps(function (p) { return 1 + comp(p) * 0.45; }));
        automateParam(tail.voiceVolGain.gain, steps(function (p) { return num(p.voiceVol, 1.0); }));
        automateParam(tail.panner.pan, steps(function (p) { return Math.max(-1, Math.min(1, Number(p.pan) || 0)); }));
        automateParam(tail.echoDelay.delayTime, steps(function (p) { return Math.max(0.02, Math.min(1.5, Number(p.echoTime) || 0.3)); }));
        automateParam(tail.echoFb.gain, steps(function (p) { return Math.max(0, Math.min(0.9, Number(p.echoFeedback) || 0.35)); }));
        automateParam(tail.echoWet.gain, steps(function (p) { return Math.max(0, Math.min(1, Number(p.echoMix) || 0)); }));
        const rooms = [];
        for (let k = 0; k < list.length; k++) {
          const t = list[k].reverbType;
          if (t && t !== 'none' && irChs[k] && rooms.indexOf(t) === -1) rooms.push(t);
        }
        for (let r = 0; r < rooms.length; r++) {
          const type = rooms[r];
          const sendPts = steps(function (p) { return p.reverbType === type ? Math.max(0, Math.min(1, num(p.reverbMix, 0.25))) : 0; });
          if (!sendPts.some(function (pt) { return pt[1] > 0; })) {
            tail.off.reverbMix = true;
            continue;
          }
          const send = ctx.createGain();
          automateParam(send.gain, sendPts);
          let convolver = convolvers[type];
          if (!convolver) {
            convolver = ctx.createConvolver();
            convolver.buffer = irBufferFor(ctx, irChs[list.map(function (p) { return p.reverbType; }).indexOf(type)]);
            convolver.connect(masterGain);
            convolvers[type] = convolver;
          }
          tail.panner.connect(send);
          send.connect(convolver);
        }
        return tail;
      }

      // One chain per voice, or per segment when a layer covers only part of the voice. Segments overlap by a
      // short crossfade; a segment's start / end stinger only plays where that stinger actually changes (an
      // effect that starts or stops mid-voice), the voice's first / last ones keep their place in the block.
      const voiceNodes = [];
      for (let k = 0; k < mix.entries.length; k++) {
        const e = mix.entries[k];
        if (!e || !e.play) continue;
        const vt = tl.voices[e.index];
        const stagger = e.index * NOISE_STAGGER;
        // A voice with clips plays its pieces where the clips put them (clipPieces); else its segments, or one chain
        const clipped = Boolean(e.voice.clips);
        const segs = clipped ? clipPieces(e.voice) : e.voice.segOut;
        const pieceOf = function (s) { return e.pieces[clipped ? segs[s].seg : s]; };
        if (clipped && !segs.length) continue;
        if (!segs) {
          voiceNodes[e.index] = buildPieceChain({
            params: e.params,
            buffer: e.voice.processed,
            bufStart: vt.voiceStart,
            env: null,
            fadeInAt: vt.voiceStart,
            fadeOutAt: vt.voiceEnd,
            levelGain: e.levelGain,
            gateDb: e.gateDb,
            startStinger: e.startStingerArr ? { arr: e.startStingerArr, at: vt.startStingerOffset } : null,
            endStinger: e.endStingerArr ? { arr: e.endStingerArr, at: vt.endStingerOffset } : null,
            txStart: vt.txStart,
            txDur: vt.txDur,
            stagger: stagger,
            irCh: e.irCh,
            use: stagesInUse([e.params]),
          });
          continue;
        }
        const xf = SEG_XFADE;
        const chains = [];
        const cuts = [];
        for (let s = 1; s < segs.length; s++) cuts.push(vt.voiceStart + segs[s].pos / SR);
        const use = stagesInUse(segs.map(function (sg) { return sg.params; }));
        const sharedTail = buildSegmentTail(segs.map(function (sg) { return sg.params; }), cuts, segs.map(function (_, s) { return pieceOf(s).irCh; }), xf);
        for (let s = 0; s < segs.length; s++) {
          const sg = segs[s];
          const pcs = pieceOf(s);
          const first = s === 0;
          const last = s === segs.length - 1;
          // a clip after a gap starts (or before one ends) on its own: edge fades, no crossfade
          const open0 = first || Boolean(sg.gapBefore);
          const open1 = last || Boolean(sg.gapAfter);
          const coreStart = vt.voiceStart + sg.pos / SR;
          const coreEnd = coreStart + sg.core / SR;
          const env = [];
          if (!open0) Array.prototype.push.apply(env, fadePoints(coreStart, xf, true, clipped ? sg.sameAsPrev : segs[s - 1].run === sg.run));
          if (!open1) Array.prototype.push.apply(env, fadePoints(coreEnd, xf, false, clipped ? segs[s + 1].sameAsPrev : segs[s + 1].run === sg.run));
          let startSt = null;
          let endSt = null;
          if (first) {
            if (pcs.startStingerArr) startSt = { arr: pcs.startStingerArr, at: vt.startStingerOffset };
          } else if (pcs.startStingerArr && sg.params.startStinger !== segs[s - 1].params.startStinger) {
            startSt = { arr: pcs.startStingerArr, at: Math.max(0, coreStart - pcs.startStingerArr.length / SR) };
          }
          if (last) {
            if (pcs.endStingerArr) endSt = { arr: pcs.endStingerArr, at: vt.endStingerOffset };
          } else if (pcs.endStingerArr && sg.params.endStinger !== segs[s + 1].params.endStinger) {
            endSt = { arr: pcs.endStingerArr, at: coreEnd };
          }
          const txA = Math.max(0, open0 ? coreStart - 0.15 : coreStart - xf / 2);
          const txB = open1 ? coreEnd + 0.15 : coreEnd + xf / 2;
          // A clip's piece plays its stretch of the buffer with a little either side for the fades (not the whole
          // rendered piece, which can be minutes long)
          const margin = Math.round(0.06 * SR);
          const leadUsed = clipped ? Math.min(sg.lead, margin) : sg.lead;
          const tailUsed = Math.max(0, Math.min(sg.out.length - sg.lead - sg.core, margin));
          chains.push(buildPieceChain({
            params: sg.params,
            buffer: sg.out,
            bufStart: coreStart - leadUsed / SR,
            bufOffset: clipped ? (sg.lead - leadUsed) / SR : undefined,
            maxDur: clipped ? (leadUsed + sg.core + tailUsed) / SR : undefined,
            env: env.length ? env : null,
            fadeInAt: open0 ? coreStart : null,
            fadeOutAt: open1 ? coreEnd : null,
            levelGain: e.levelGain,
            gateDb: e.gateDb,
            startStinger: startSt,
            endStinger: endSt,
            txStart: txA,
            txDur: Math.max(0.05, txB - txA),
            stagger: stagger + s * 0.11,
            irCh: pcs.irCh,
            tail: sharedTail,
            use: use,
          }));
        }
        voiceNodes[e.index] = chains;
      }

      const result = { sources: sources, voices: voiceNodes, masterGain: masterGain, stopAll: stopAll, ownBeds: [], startAt: now };
      if (!mix.background) return result;

      // Who is talking when, for ducking
      const hopSec = 0.02;
      const talkOf = function (e) {
        const vt = tl.voices[e.index];
        const env = e.voice.env || VFX.DSP.voiceEnvelope(e.voice.processed, SR, hopSec);
        return { env: e.voice.clips ? clipEnv(e.voice, env, hopSec) : env, start: vt.voiceStart, end: vt.voiceEnd };
      };
      const talkAll = [];
      for (let k = 0; k < mix.entries.length; k++) {
        if (mix.entries[k] && mix.entries[k].play) talkAll.push(talkOf(mix.entries[k]));
      }

      // 12. A background bed: up to 10 sounds (each with its own level) over [t0, t1] -> fade-in/out + auto-ducking
      //     under `talk` -> clean to master, and/or through a copy of p's Low Cut / High Cut / Mid EQ (bgTone), so a
      //     "cheap mic" or phone line colours the room sounds too. The shared place has one bed over the whole mix;
      //     a voice in a place of its own has its own bed while it talks (plus its pre / post-roll).
      function buildBed(p, chs, t0, t1, talk) {
        const span = Math.max(0.05, t1 - t0);
        const bgEnvGain = ctx.createGain();
        const bgToneVal = Math.max(0, Math.min(1, num(p.bgTone, 0)));
        const bgDry = ctx.createGain();
        bgDry.gain.value = 1 - bgToneVal;
        const bgWet = ctx.createGain();
        bgWet.gain.value = bgToneVal;
        const bgHp = ctx.createBiquadFilter();
        bgHp.type = 'highpass';
        bgHp.frequency.value = Math.max(20, Math.min(2000, Number(p.lowCut) || 20));
        bgHp.Q.value = 0.707;
        const bgLp = ctx.createBiquadFilter();
        bgLp.type = 'lowpass';
        bgLp.frequency.value = Math.max(500, Math.min(20000, Number(p.highCut) || 20000));
        bgLp.Q.value = 0.707;
        const bgMid = ctx.createBiquadFilter();
        bgMid.type = 'peaking';
        bgMid.frequency.value = Math.max(200, Math.min(6000, Number(p.midFreq) || 1500));
        bgMid.Q.value = 1.1;
        bgMid.gain.value = Math.max(-18, Math.min(18, Number(p.midGain) || 0));
        bgEnvGain.connect(bgDry);
        bgDry.connect(masterGain);
        bgEnvGain.connect(bgHp);
        bgHp.connect(bgLp);
        bgLp.connect(bgMid);
        bgMid.connect(bgWet);
        bgWet.connect(masterGain);

        const bgVolGains = [];
        let anyScene = false;
        for (let k = 0; k < VFX.SOUND_SLOTS.length; k++) {
          const slot = VFX.SOUND_SLOTS[k];
          const g = ctx.createGain();
          g.gain.value = Math.max(0, Math.min(1, num(p[slot.vol], 0.4)));
          g.connect(bgEnvGain);
          bgVolGains.push(g);
          const ch = chs ? chs[k] : null;
          if (p[slot.scene] && p[slot.scene] !== 'none' && ch) {
            scheduleBufferSource(cachedBuffer(ctx, ch), g, t0, span);
            anyScene = true;
          }
        }

        if (anyScene) {
          const fadeIn = Math.max(0, Math.min(span * 0.45, Number(p.fadeIn) || 0));
          const fadeOut = Math.max(0, Math.min(span * 0.45, Number(p.fadeOut) || 0));
          const duckAmt = Math.max(0, Math.min(1, num(p.duck, 0.5)));

          // Envelope at any timeline second t: the fades, and a dip under whichever voice talks loudest
          const evalBgEnv = function (t) {
            if (t < t0 || t > t1) return 0;
            let fade = 1.0;
            if (fadeIn > 0.005 && t < t0 + fadeIn) {
              fade = Math.max(0, (t - t0) / fadeIn);
            }
            if (fadeOut > 0.005 && t > t1 - fadeOut) {
              fade = Math.min(fade, Math.max(0, (t1 - t) / fadeOut));
            }
            let level = 0;
            if (duckAmt > 0.001) {
              // The voices are known ahead: the bed starts to dip DUCK_AHEAD before a voice (the louder of now and
              // a moment later), so it is already down when the first syllable lands
              const at = function (d, tt) {
                if (tt < d.start || tt > d.end) return 0;
                return d.env[Math.min(d.env.length - 1, Math.max(0, Math.floor((tt - d.start) / hopSec)))];
              };
              for (let i = 0; i < talk.length; i++) {
                const d = talk[i];
                if (!d.env || d.env.length === 0) continue;
                const v = Math.max(at(d, t), at(d, t + DUCK_AHEAD));
                if (v > level) level = v;
              }
            }
            const duckFactor = level > 0 ? Math.max(0.05, 1.0 - duckAmt * level) : 1.0;
            return fade * duckFactor;
          };

          const stepSec = 0.04;
          bgEnvGain.gain.setValueAtTime(evalBgEnv(offsetSec), now);
          for (let t = Math.ceil(Math.max(offsetSec, t0) / stepSec) * stepSec; t <= t1; t += stepSec) {
            const when = now + (t - offsetSec);
            if (when >= now) {
              bgEnvGain.gain.linearRampToValueAtTime(evalBgEnv(t), when);
            }
          }
          if (t1 > offsetSec) {
            bgEnvGain.gain.linearRampToValueAtTime(0, now + (t1 - offsetSec));
          }
        }
        return { bgVolGains: bgVolGains, bgDry: bgDry, bgWet: bgWet, bgHp: bgHp, bgLp: bgLp, bgMid: bgMid };
      }

      if (mix.scene) {
        const bed = buildBed(mix.scene, mix.sceneChs, 0, tl.total, talkAll);
        result.bgVolGains = bed.bgVolGains;
        result.bgDry = bed.bgDry;
        result.bgWet = bed.bgWet;
        result.bgHp = bed.bgHp;
        result.bgLp = bed.bgLp;
        result.bgMid = bed.bgMid;
      }
      for (let k = 0; k < mix.entries.length; k++) {
        const e = mix.entries[k];
        if (!e || !e.play || !e.ownBed) continue;
        result.ownBeds[e.index] = buildBed(e.params, e.ownBed.chs, e.ownBed.t0, e.ownBed.t1, [talkOf(e)]);
      }
      return result;
    }

    // The end of the master bus: the true-peak limiter worklet when it is loaded in ctx; otherwise a compressor
    // (its automatic make-up gain cancelled) and a soft clip above the ceiling; nothing for a measurement.
    // Returns the node connected to the output.
    function masterLimiter(ctx, input, mix) {
      if (mix.measure) {
        input.connect(ctx.destination);
        return input;
      }
      if (mix.limiter) {
        const node = new AudioWorkletNode(ctx, 'vfx-limiter', {
          numberOfInputs: 1,
          numberOfOutputs: 1,
          outputChannelCount: [2],
          channelCount: 2,
          channelCountMode: 'explicit',
          processorOptions: { ceiling: CEILING, channels: 2 },
        });
        input.connect(node);
        node.connect(ctx.destination);
        return node;
      }
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -2;
      comp.knee.value = 0;
      comp.ratio.value = 20;
      comp.attack.value = 0.001;
      comp.release.value = 0.08;
      // The compressor's automatic make-up gain, (1 / gain at 0 dBFS) ^ 0.6, taken back out
      const fullRange = -2 + 2 / 20;
      const makeup = ctx.createGain();
      makeup.gain.value = Math.pow(10, (0.6 * fullRange) / 20);
      const clip = headroomShaper(ctx, shaperCurve(2048, function (a) {
        const x = Math.abs(a);
        const knee = 0.8 * CEILING;
        if (x <= knee) return a;
        return Math.sign(a) * (knee + (CEILING - knee) * Math.tanh((x - knee) / (CEILING - knee)));
      }), '4x');
      input.connect(comp);
      comp.connect(makeup);
      makeup.connect(clip.input);
      clip.output.connect(ctx.destination);
      return clip.output;
    }

    // The limiter worklet in a context (each AudioContext / OfflineAudioContext loads it once). Resolves true when
    // it can be used. The module comes from a data: URL (blob: URLs are refused for worklets on file://).
    // Every graph is built after it, so the shaper latency of the context's rate is measured by then too.
    const limiterReady = typeof WeakMap !== 'undefined' ? new WeakMap() : null;
    let limiterUrl = null;
    function ensureLimiter(ctx) {
      const lat = ctx ? measureShaperLatency(ctx.sampleRate) : Promise.resolve();
      if (!limiterReady || !ctx || !ctx.audioWorklet || typeof AudioWorkletNode === 'undefined' || !VFX.Loudness) return lat.then(function () { return false; });
      let p = limiterReady.get(ctx);
      if (!p) {
        if (!limiterUrl) limiterUrl = 'data:application/javascript;charset=utf-8,' + encodeURIComponent(VFX.Loudness.limiterWorkletSource());
        p = ctx.audioWorklet.addModule(limiterUrl).then(function () { return true; }, function () { return false; });
        limiterReady.set(ctx, p);
      }
      return Promise.all([p, lat]).then(function (r) { return r[0]; });
    }

    // ---------------------------------------------------------------------------------------------
    // Loudness: the export reaches its target (Output: Loudness) and the preview plays at the same level.
    // The mix is rendered offline without the limiter and measured (BS.1770); gainDb takes it to the target
    // (or its loudest peak to -1 dB), but never pushes peaks more than MAX_LIMIT_DB into the limiter.
    // Short mixes are measured in the background a moment after a change; the export measures if needed.
    // ---------------------------------------------------------------------------------------------
    const MAX_LIMIT_DB = 4;
    let loud = null;              // { key, lufs, peakDb, tpDb, monoPeakDb, gainDb, target, reached, limited }
    let measureTimer = null;
    let measureSeq = 0;

    function paramsKeyAll(p) {
      let k = '';
      for (let i = 0; i < VFX.PARAMS.length; i++) {
        const sc = VFX.PARAMS[i];
        if (sc.kind === 'export' || sc.id === 'masterVol') continue;
        k += '|' + p[sc.id];
      }
      return k;
    }
    // Everything that changes how the mix sounds (not the master level or the export settings)
    function mixKey() {
      let k = scene().levelVoices + '#';
      for (let i = 0; i < voices.length; i++) {
        const v = voices[i];
        k += '[' + v.uid + ':' + voiceInputKey(v) + ':' + v.at + ':' + v.muted + ':' + v.ownPlace + ':' + (v.clips ? JSON.stringify(v.clips) : '') + paramsKeyAll(v.params);
        if (v.segments) for (let j = 0; j < v.segments.length; j++) k += '/' + v.segments[j].from + ',' + v.segments[j].to + paramsKeyAll(v.segments[j].params);
        k += ']';
      }
      return k;
    }

    function targetOf(p) {
      const t = String(p.loudness === undefined ? '-16' : p.loudness);
      if (t === 'off' || t === 'peak') return t;
      const n = Number(t);
      return Number.isFinite(n) ? n : -16;
    }

    // The gain for a measurement and a target
    function loudGain(m, target, mono) {
      if (target === 'off' || !m) return { gainDb: 0, reached: true, limited: false };
      const peak = mono ? m.monoPeakDb : m.peakDb;
      if (target === 'peak') return { gainDb: Number.isFinite(peak) ? -1 - peak : 0, reached: true, limited: false };
      const lufs = mono && Number.isFinite(m.monoLufs) ? m.monoLufs : m.lufs;
      const tp = mono && Number.isFinite(m.monoTpDb) ? m.monoTpDb : m.tpDb;
      if (!Number.isFinite(lufs)) return { gainDb: 0, reached: false, limited: false };
      let g = target - lufs;
      const room = -1 + MAX_LIMIT_DB - tp;
      const limited = g > room;
      if (limited) g = room;
      return { gainDb: Math.max(-40, Math.min(40, g)), reached: !limited, limited: limited };
    }
    VFX._loudGain = loudGain;

    // Render the mix offline without the limiter or the master level and measure it. null when superseded.
    async function measureMix(seq) {
      const mix = await prepareMix();
      if (seq !== undefined && seq !== measureSeq) return null;
      return measureRendered(mix, function () { return seq !== undefined && seq !== measureSeq; });
    }

    async function measureRendered(mix, stale) {
      const total = Math.max(1, Math.ceil(mix.timeline.total * SR));
      if (typeof OfflineAudioContext === 'undefined' || !VFX.Loudness) return null;
      const off = new OfflineAudioContext(2, total, SR);
      const ready = await ensureLimiter(off);
      buildGraph(off, Object.assign({}, mix, { measure: true, masterLevel: 1, workletReady: ready }), 0, false);
      const buf = await off.startRendering();
      if (stale && stale()) return null;
      const L = buf.getChannelData(0);
      const R = buf.getChannelData(1);
      const M = new Float32Array(L.length);
      for (let i = 0; i < L.length; i++) M[i] = 0.5 * (L[i] + R[i]);
      const Lo = VFX.Loudness;
      return {
        lufs: Lo.integrated([L, R], SR).lufs,
        peakDb: Lo.toDb(Lo.samplePeak([L, R])),
        tpDb: Lo.toDb(Lo.truePeak([L, R])),
        monoPeakDb: Lo.toDb(Lo.samplePeak([M])),
        monoLufs: Lo.integrated([M, M], SR).lufs,
        monoTpDb: Lo.toDb(Lo.truePeak([M])),
      };
    }

    // The loudness gain that is current for this mix (0 dB until it is measured)
    function currentLoudGainDb() {
      const target = targetOf(scene());
      if (target === 'off' || !loud || loud.key !== mixKey()) return 0;
      return loudGain(loud, target, scene().channels === 'mono').gainDb;
    }

    // What the preview plays at: master level x loudness gain. The last measurement's gain stays while a changed mix
    // is measured again (a second or two), so the level does not drop to the master level and jump back after every
    // edit (12 dB for a quiet take at -16 LUFS); the display (loudnessInfo) says it is being measured.
    function previewLevel() {
      const p = scene();
      const target = targetOf(p);
      const lv = num(p.masterVol, 1.0);
      if (target === 'off') return lv;
      return lv * Math.pow(10, (loud ? loudGain(loud, target, p.channels === 'mono').gainDb : 0) / 20);
    }

    function loudnessInfo() {
      const p = scene();
      const target = targetOf(p);
      const upToDate = Boolean(loud) && loud.key === mixKey();
      const g = upToDate ? loudGain(loud, target, p.channels === 'mono') : null;
      return {
        target: target,
        measured: upToDate ? { lufs: loud.lufs, peakDb: loud.peakDb, tpDb: loud.tpDb } : null,
        upToDate: upToDate,
        measuring: Boolean(measureTimer) || loudBusy,
        gainDb: g ? g.gainDb : 0,
        reached: g ? g.reached : false,
        limited: g ? g.limited : false,
        tooLong: (currentTimeline.total || 0) > MEASURE_MAX_SEC,
      };
    }

    let loudBusy = false;
    // A moment after a change: measure short mixes in the background, then play the preview at the new level
    function scheduleLoudness() {
      clearTimeout(measureTimer);
      measureTimer = null;
      if (targetOf(scene()) === 'off' || !anyAudio()) {
        callbacks.onLoudness(loudnessInfo());
        return;
      }
      if (loud && loud.key === mixKey()) return;
      if ((currentTimeline.total || 0) > MEASURE_MAX_SEC) {
        callbacks.onLoudness(loudnessInfo());
        return;
      }
      measureTimer = setTimeout(runLoudness, 1200);
      callbacks.onLoudness(loudnessInfo());
    }

    async function runLoudness() {
      measureTimer = null;
      const key = mixKey();
      const seq = ++measureSeq;
      loudBusy = true;
      let m = null;
      try {
        m = await measureMix(seq);
      } catch (_) {
        m = null;
      }
      loudBusy = false;
      if (!m || seq !== measureSeq) return;
      if (key !== mixKey()) {
        scheduleLoudness();
        return;
      }
      loud = Object.assign({ key: key }, m);
      applyPreviewLevel();
      callbacks.onLoudness(loudnessInfo());
    }

    function applyPreviewLevel() {
      if (!liveNodes || !audioCtx || !liveNodes.masterGain || abOriginal) return;
      liveNodes.masterGain.gain.setTargetAtTime(previewLevel(), audioCtx.currentTime, 0.05);
    }

    // A new waveshaper curve while a slider moves: at most every 40 ms, the latest value (every swap is a small
    // jump in the transfer curve; one per input event sounded like a zipper)
    function setCurveSoon(node, make, value) {
      node.vfxCurveValue = value;
      if (node.vfxCurveTimer) return;
      node.curve = make(value);
      node.vfxCurveTimer = setTimeout(function () {
        node.vfxCurveTimer = null;
        if (node.vfxCurveApplied !== node.vfxCurveValue) {
          node.vfxCurveApplied = node.vfxCurveValue;
          node.curve = make(node.vfxCurveValue);
        }
      }, 40);
      node.vfxCurveApplied = value;
    }

    // Update live AudioParams without rebuilding the graph. vi: the voice whose value changed
    // (undefined = every voice, for shared settings).
    // targets: indices of the voices whose value changed
    function updateLiveNode(id, val, targets) {
      if (!liveNodes || !audioCtx) return;
      const now = audioCtx.currentTime;
      const ramp = 0.025;
      const L = liveNodes;
      const tg = targets || voices.map(function (_, i) { return i; });

      // Background beds that follow these voices: the shared bed follows the shared place's voice, a voice in
      // a place of its own has its own bed (its levels, and its EQ copy for bgTone)
      const sharedIdx = sharedSceneIndex();
      const beds = [];
      for (let k = 0; k < tg.length; k++) {
        const i = tg[k];
        if (voices[i] && voices[i].ownPlace) {
          if (L.ownBeds && L.ownBeds[i]) beds.push(L.ownBeds[i]);
        } else if (i === sharedIdx && L.bgVolGains) {
          beds.push(L);
        }
      }

      if (id === 'masterVol') {
        if (L.masterGain) L.masterGain.gain.setTargetAtTime(abOriginal ? Math.max(0, val) : previewLevel(), now, ramp);
        return;
      }
      // A sound slot's level (bgVol, bgVol2 ... bgVol10)
      const slotK = VFX.SOUND_SLOT_OF[id];
      if (slotK !== undefined && VFX.SOUND_SLOTS[slotK].vol === id) {
        for (let b = 0; b < beds.length; b++) {
          const g = beds[b].bgVolGains ? beds[b].bgVolGains[slotK] : null;
          if (g) g.gain.setTargetAtTime(Math.max(0, val), now, ramp);
        }
        return;
      }

      for (let b = 0; b < beds.length; b++) {
        const B = beds[b];
        switch (id) {
          case 'lowCut':
            if (B.bgHp) B.bgHp.frequency.setTargetAtTime(Math.max(20, val), now, ramp);
            break;
          case 'highCut':
            if (B.bgLp) B.bgLp.frequency.setTargetAtTime(Math.max(500, val), now, ramp);
            break;
          case 'midFreq':
            if (B.bgMid) B.bgMid.frequency.setTargetAtTime(Math.max(200, val), now, ramp);
            break;
          case 'midGain':
            if (B.bgMid) B.bgMid.gain.setTargetAtTime(val, now, ramp);
            break;
          case 'bgTone':
            if (B.bgDry && B.bgWet) {
              const bt = Math.max(0, Math.min(1, val));
              B.bgDry.gain.setTargetAtTime(1 - bt, now, ramp);
              B.bgWet.gain.setTargetAtTime(bt, now, ramp);
            }
            break;
        }
      }
      if (id === 'bgTone') return;

      // A voice cut into segments (part-time layers) has one chain per segment; only its level and pan apply
      // to all of them live, anything else is recomposed by the app (each segment has its own values)
      const picked = tg.map(function (i) { return L.voices ? L.voices[i] : null; });
      const list = [];
      for (let i = 0; i < picked.length; i++) {
        if (Array.isArray(picked[i])) {
          if (id === 'voiceVol' || id === 'pan') for (let j = 0; j < picked[i].length; j++) list.push(picked[i][j]);
        } else {
          list.push(picked[i]);
        }
      }
      for (let i = 0; i < list.length; i++) {
        const n = list[i];
        if (!n) continue;
        switch (id) {
          case 'effort':
            if (n.effLow) {
              const eff = effortShape(val);
              n.effLow.gain.setTargetAtTime(eff.low, now, ramp);
              n.effPres.gain.setTargetAtTime(eff.presence, now, ramp);
              n.effHigh.gain.setTargetAtTime(eff.high, now, ramp);
              if (n.effShaper) setCurveSoon(n.effShaper, makeEffortCurve, eff.grit);
              n.effLevel.gain.setTargetAtTime(eff.level, now, ramp);
            }
            break;
          case 'lowCut':
            if (n.hpFilter) n.hpFilter.frequency.setTargetAtTime(Math.max(20, val), now, ramp);
            break;
          case 'highCut':
            if (n.lpFilter) n.lpFilter.frequency.setTargetAtTime(Math.max(500, val), now, ramp);
            break;
          case 'midFreq':
            if (n.midFilter) n.midFilter.frequency.setTargetAtTime(Math.max(200, val), now, ramp);
            break;
          case 'midGain':
            if (n.midFilter) n.midFilter.gain.setTargetAtTime(val, now, ramp);
            break;
          case 'hiss':
            if (n.hissGain) n.hissGain.gain.setTargetAtTime(Math.max(0, val), now, ramp);
            break;
          case 'drive':
            if (n.driveNode) setCurveSoon(n.driveNode, makeDriveCurve, val);
            break;
          case 'compress':
            if (n.compressor && n.compMakeup) {
              const c = Math.max(0, Math.min(1, val));
              n.compressor.threshold.setTargetAtTime(-6 - c * 32, now, ramp);
              n.compressor.ratio.setTargetAtTime(1 + c * 11, now, ramp);
              n.compMakeup.gain.setTargetAtTime(1 + c * 0.45, now, ramp);
              if (n.expander) n.expander.parameters.get('range').setTargetAtTime(expanderRange({ compress: c }), now, ramp);
            }
            break;
          case 'wow':
            if (n.wowDepth) n.wowDepth.gain.setTargetAtTime(Math.max(0, val) * 0.004, now, ramp);
            break;
          case 'ringFreq':
            if (n.ringOsc) n.ringOsc.frequency.setTargetAtTime(Math.max(5, val), now, ramp);
            break;
          case 'ringMix':
            if (n.ringDry && n.ringWet) {
              const m = Math.max(0, Math.min(1, val));
              n.ringDry.gain.setTargetAtTime(1 - m, now, ramp);
              n.ringWet.gain.setTargetAtTime(m, now, ramp);
            }
            break;
          case 'reverbMix':
            if (n.reverbWet) n.reverbWet.gain.setTargetAtTime(Math.max(0, val), now, ramp);
            break;
          case 'echoTime':
            if (n.echoDelay) n.echoDelay.delayTime.setTargetAtTime(Math.max(0.02, val), now, ramp);
            break;
          case 'echoFeedback':
            if (n.echoFb) n.echoFb.gain.setTargetAtTime(Math.max(0, Math.min(0.9, val)), now, ramp);
            break;
          case 'echoMix':
            if (n.echoWet) n.echoWet.gain.setTargetAtTime(Math.max(0, val), now, ramp);
            break;
          case 'pan':
            if (n.panner) n.panner.pan.setTargetAtTime(Math.max(-1, Math.min(1, val)), now, ramp);
            break;
          case 'static':
            if (n.staticGain) n.staticGain.gain.setTargetAtTime(Math.max(0, val), now, ramp);
            break;
          case 'crackle':
            if (n.crackleGain) n.crackleGain.gain.setTargetAtTime(Math.max(0, val), now, ramp);
            break;
          case 'hum':
            if (n.humGain) n.humGain.gain.setTargetAtTime(Math.max(0, val), now, ramp);
            break;
          case 'stingerVol':
            if (n.stingerGain) n.stingerGain.gain.setTargetAtTime(Math.max(0, val), now, ramp);
            break;
          case 'voiceVol':
            if (n.voiceVolGain) n.voiceVolGain.gain.setTargetAtTime(Math.max(0, val), now, ramp);
            break;
        }
      }
    }

    // Everything the worker voice pass depends on. Lets setMixParams() skip the (slow) re-render of a voice
    // when only other layers changed, without losing a debounced slider/trim render that has not run yet.
    function voiceParamsKey(p) {
      let k = '';
      for (let i = 0; i < VOICE_PARAM_IDS.length; i++) k += '|' + p[VOICE_PARAM_IDS[i]];
      return k;
    }

    function voiceInputKey(v) {
      let k = v.rawVersion + '|' + v.trimStart + '|' + v.trimEnd;
      if (v.segments && v.segments.length > 1) {
        for (let i = 0; i < v.segments.length; i++) {
          const s = v.segments[i];
          k += '#' + s.from + ',' + s.to + voiceParamsKey(s.params) + ',' + s.params.startStinger + ',' + s.params.endStinger;
        }
        return k;
      }
      return k + voiceParamsKey(v.params);
    }

    // The worker inputs of a parameter set
    function workerParams(p, refMedian) {
      const out = {};
      for (let i = 0; i < VOICE_PARAM_IDS.length; i++) out[VOICE_PARAM_IDS[i]] = p[VOICE_PARAM_IDS[i]];
      if (refMedian) out.refMedian = refMedian;
      return out;
    }

    // A voice cut into segments: each one rendered on its own slice of the recording (plus SEG_MARGIN on both
    // sides so the vocoder edges fall outside it, cached per slice and parameters), then laid end to end in
    // output time (a faster segment comes out shorter) and mixed with SEG_XFADE crossfades for the waveform
    // and the ducking envelope. All segments share the whole recording's median pitch (target voice,
    // intonation). null when superseded by a newer render.
    async function renderSegments(v, trimmed, seq) {
      const dur = trimmed.length / SR;
      const segs = [];
      for (let i = 0; i < v.segments.length; i++) {
        const s = v.segments[i];
        const from = Math.max(0, Math.min(dur, s.from));
        const to = Math.max(0, Math.min(dur, s.to));
        if (to - from < 0.05) {
          if (segs.length) segs[segs.length - 1].to = Math.max(segs[segs.length - 1].to, to);
          continue;
        }
        segs.push({ from: segs.length ? segs[segs.length - 1].to : 0, to: to, params: s.params, src: i });
      }
      if (!segs.length) segs.push({ from: 0, to: dur, params: v.segments[0].params, src: 0 });
      segs[segs.length - 1].to = dur;

      let refMedian = 0;
      const needMedian = segs.some(function (s) {
        return Number(s.params.targetPitch) >= 50 || Math.abs((s.params.intonation === undefined ? 1 : Number(s.params.intonation)) - 1) > 1e-6;
      });
      if (needMedian) {
        const mk = v.rawVersion + '|' + v.trimStart + '|' + v.trimEnd;
        if (v.medianKey !== mk) {
          v.median = VFX.DSP.trackPitch(trimmed, SR).median;
          v.medianKey = mk;
        }
        refMedian = v.median;
      }

      // Runs: neighbouring segments with the same voice settings (they differ only in the graph: an Effect
      // layer's filters, say) are rendered once and sliced, so nothing changes in the voice at their cut
      const runs = [];
      for (let i = 0; i < segs.length; i++) {
        const k = voiceParamsKey(segs[i].params);
        const prev = runs[runs.length - 1];
        if (prev && prev.key === k) {
          prev.to = segs[i].to;
          prev.members.push(i);
        } else {
          runs.push({ key: k, from: segs[i].from, to: segs[i].to, params: segs[i].params, members: [i] });
        }
      }

      const cache = v.segCache || new Map();
      const keep = new Map();
      const laid = [];
      let pos = 0;
      // Every run that is not cached renders at the same time (each on its own worker when there are several)
      const outs = await Promise.all(runs.map(function (run, r) {
        const a = Math.max(0, run.from - SEG_MARGIN);
        const b = Math.min(dur, run.to + SEG_MARGIN);
        const key = v.rawVersion + '|' + v.trimStart + '|' + v.trimEnd + '|' + a + '|' + b + run.key + '|' + refMedian;
        const hit = cache.get(key);
        if (hit) return Promise.resolve({ key: key, out: hit, a: a });
        return VFX.call('voice', {
          x: trimmed.slice(Math.round(a * SR), Math.round(b * SR)),
          sr: SR,
          params: workerParams(run.params, refMedian),
        }, null, { transfer: true, key: 'voice:' + v.uid + ':' + r }).then(function (out) {
          return { key: key, out: out, a: a };
        }, function (err) {
          if (isSuperseded(err)) return null;
          throw err;
        });
      }));
      if (seq !== v.seq || outs.some(function (o) { return !o; })) return null;
      for (let r = 0; r < runs.length; r++) {
        const run = runs[r];
        const out = outs[r].out;
        const a = outs[r].a;
        keep.set(outs[r].key, out);
        const sp = effSpeed(run.params);
        for (let m = 0; m < run.members.length; m++) {
          const s = segs[run.members[m]];
          const lead = Math.round(((s.from - a) / sp) * SR);
          const core = Math.max(1, Math.round(((s.to - s.from) / sp) * SR));
          laid.push({ from: s.from, to: s.to, speed: sp, params: s.params, out: out, lead: lead, core: core, pos: pos, run: r, src: s.src });
          pos += core;
        }
      }
      v.segCache = keep;

      const mixed = new Float32Array(pos);
      const xf = Math.round(SEG_XFADE * SR);
      for (let i = 0; i < laid.length; i++) {
        const s = laid[i];
        const first = i === 0;
        const last = i === laid.length - 1;
        const n0 = Math.max(0, Math.floor(s.pos - (first ? 0 : xf / 2)));
        const n1 = Math.min(pos, Math.ceil(s.pos + s.core + (last ? 0 : xf / 2)));
        for (let n = n0; n < n1; n++) {
          const j = n - s.pos + s.lead;
          if (j < 0 || j >= s.out.length) continue;
          mixed[n] += s.out[j] * segWeight(s, n, xf, first, last);
        }
      }
      return { segs: laid, mixed: mixed };
    }

    function needsRender(v) {
      return hasAudio(v) && (!v.processed || voiceInputKey(v) !== v.renderedKey);
    }

    // Run one voice through the worker DSP. false when a newer render of the same voice superseded it.
    async function renderVoice(v) {
      if (v.debounce) {
        clearTimeout(v.debounce);
        v.debounce = null;
      }
      const key = voiceInputKey(v);
      const trimmed = trimmedOf(v);
      if (trimmed.length === 0) {
        v.processed = new Float32Array(0);
        v.env = new Float32Array(0);
        v.renderedKey = key;
        return true;
      }
      const seq = ++v.seq;
      const n = voices.indexOf(v);
      callbacks.onStatus(voices.length > 1 && n !== -1 ? 'Processing voice ' + (n + 1) + '...' : 'Processing voice...');
      if (v.segments && v.segments.length > 1) {
        const r = await renderSegments(v, trimmed, seq);
        if (!r) return false;
        v.segOut = r.segs;
        v.processed = r.mixed;
      } else {
        let out;
        try {
          out = await VFX.call('voice', { x: trimmed.slice(), sr: SR, params: workerParams(v.params, 0) }, null, { transfer: true, key: 'voice:' + v.uid });
        } catch (err) {
          if (isSuperseded(err)) return false;
          throw err;
        }
        if (seq !== v.seq) return false;
        v.segOut = null;
        v.segCache = null;
        v.processed = out;
      }
      v.renderedKey = key;
      v.env = VFX.DSP.voiceEnvelope(v.processed, SR, 0.02);
      return true;
    }

    // New voice output: refresh the timeline and the UI, and keep playing from the same spot
    async function afterVoicesChanged() {
      currentTimeline = timelineFromCaches();
      callbacks.onStatus('Ready');
      callbacks.onVoiceUpdated();
      scheduleLoudness();
      if (isPlaying && !abOriginal) {
        await startPlaybackAt(Math.min(getCurrentTime(), Math.max(0, currentTimeline.total - 0.05)));
      } else {
        notifyState();
      }
    }

    function voiceLabel(v) {
      const n = voices.indexOf(v);
      return voices.length > 1 && n !== -1 ? 'Processing voice ' + (n + 1) : 'Processing the voice';
    }

    function scheduleVoiceRender(v, delayMs) {
      if (v.debounce) clearTimeout(v.debounce);
      const run = async function () {
        v.debounce = null;
        if (voices.indexOf(v) === -1) return;
        let done;
        try {
          done = await renderVoice(v);
        } catch (err) {
          report(err, voiceLabel(v), function () { scheduleVoiceRender(v, 0); });
          return;
        }
        if (done !== false) await afterVoicesChanged();
      };
      if (!delayMs) {
        run();
      } else {
        v.debounce = setTimeout(run, delayMs);
      }
    }

    async function renderVoicePass() {
      await renderVoice(cur());
      await afterVoicesChanged();
    }

    function ensureAudioContext() {
      if (!audioCtx && typeof AudioContext !== 'undefined') {
        audioCtx = new AudioContext({ sampleRate: SR });
      }
      if (audioCtx && audioCtx.state === 'suspended') {
        audioCtx.resume();
      }
      return audioCtx;
    }

    function stopLiveNodes() {
      if (stopTimer) {
        clearTimeout(stopTimer);
        stopTimer = null;
      }
      if (liveNodes) {
        liveNodes.stopAll();
        liveNodes = null;
      }
    }

    async function startPlaybackAt(offsetSec) {
      try {
        await startPlaybackInner(offsetSec);
      } catch (err) {
        report(err, 'Playback', function () { startPlaybackAt(offsetSec); });
      }
    }

    async function startPlaybackInner(offsetSec) {
      if (!anyAudio()) return;
      const gen = ++playGen;
      await Promise.all(voices.filter(function (v) { return hasAudio(v) && !v.processed; }).map(renderVoice));
      const ctx = ensureAudioContext();
      if (!ctx) return;
      const mix = abOriginal ? originalMix() : await prepareMix();
      mix.limiter = await ensureLimiter(ctx);
      mix.masterLevel = abOriginal ? num(scene().masterVol, 1.0) * originalMatchGain() : previewLevel();
      if (gen !== playGen) return; // a newer start, stop or pause happened while the sounds were loading
      stopLiveNodes();
      currentTimeline = mix.timeline;

      const dur = currentTimeline.total;
      const clampedOffset = (offsetSec >= dur - 0.02) ? 0 : Math.max(0, offsetSec);

      liveNodes = buildGraph(ctx, mix, clampedOffset, abOriginal);
      isPlaying = true;
      playStartContextTime = liveNodes.startAt !== undefined ? liveNodes.startAt : ctx.currentTime;
      playStartOffset = clampedOffset;

      const remainingMs = Math.max(20, (dur - clampedOffset) * 1000);
      stopTimer = setTimeout(function () {
        if (!isPlaying) return;
        if (isLooping) {
          startPlaybackAt(0);
        } else {
          stopLiveNodes();
          isPlaying = false;
          playStartOffset = 0;
          notifyState();
        }
      }, remainingMs);

      notifyState();
    }

    function getCurrentTime() {
      if (!isPlaying || !audioCtx) return playStartOffset;
      const elapsed = audioCtx.currentTime - playStartContextTime;
      return Math.min(currentTimeline.total || 0, playStartOffset + Math.max(0, elapsed));
    }

    // A/B: "Original" plays at the loudness the processed preview has, so neither sounds better for being louder
    function originalMatchGain() {
      // like previewLevel: the last measurement while a changed mix is measured again
      if (!loud || !VFX.Loudness || targetOf(scene()) === 'off') return 1;
      const mix = originalMix();
      const tl = mix.timeline;
      const n = Math.max(1, Math.ceil(tl.total * SR));
      if (n > MEASURE_MAX_SEC * SR) return 1;
      const sum = new Float32Array(n);
      for (let i = 0; i < mix.original.length; i++) {
        const o = mix.original[i];
        const g = (o.levelGain || 1) * num(o.params.voiceVol, 1.0);
        const at = Math.round(o.start * SR);
        for (let j = 0; j < o.raw.length && at + j < n; j++) sum[at + j] += o.raw[j] * g;
      }
      const lo = VFX.Loudness.integrated([sum, sum], SR).lufs;
      const processed = loud.lufs + loudGain(loud, targetOf(scene()), scene().channels === 'mono').gainDb;
      if (!Number.isFinite(lo) || !Number.isFinite(processed)) return 1;
      return Math.pow(10, Math.max(-24, Math.min(24, processed - lo)) / 20);
    }

    async function play() {
      if (isPlaying) return;
      await startPlaybackAt(playStartOffset);
    }

    function pause() {
      if (!isPlaying) return;
      playGen++;
      playStartOffset = getCurrentTime();
      stopLiveNodes();
      isPlaying = false;
      notifyState();
    }

    function stop() {
      playGen++;
      stopLiveNodes();
      isPlaying = false;
      playStartOffset = 0;
      notifyState();
    }

    async function togglePlay() {
      if (isPlaying) pause();
      else await play();
    }

    async function seek(sec) {
      const target = Math.max(0, Math.min(currentTimeline.total || 0, Number(sec) || 0));
      playStartOffset = target;
      if (isPlaying) {
        await startPlaybackAt(target);
      } else {
        notifyState();
      }
    }

    async function setAbMode(useOrig) {
      abOriginal = Boolean(useOrig);
      const pos = getCurrentTime();
      if (isPlaying) {
        await startPlaybackAt(pos);
      } else {
        currentTimeline = timelineFromCaches();
        playStartOffset = Math.min(pos, currentTimeline.total || 0);
        notifyState();
      }
    }

    function setLoop(loop) {
      isLooping = Boolean(loop);
      notifyState();
    }

    // Restart playback from the same spot after something that needs a new graph (mute, timing, voices)
    async function refreshPlayback() {
      currentTimeline = timelineFromCaches();
      callbacks.onVoiceUpdated();
      scheduleLoudness();
      if (isPlaying) {
        await startPlaybackAt(Math.min(getCurrentTime(), Math.max(0, currentTimeline.total - 0.05)));
      } else {
        playStartOffset = Math.min(playStartOffset, currentTimeline.total || 0);
        notifyState();
      }
    }

    async function setVoiceAudio(i, monoFloat32, resetTrim) {
      const v = voices[i];
      if (!v) return;
      stop();
      v.raw = monoFloat32 instanceof Float32Array ? monoFloat32 : new Float32Array(monoFloat32 || []);
      v.rawVersion = ++rawCounter;
      v.transcript = null;
      if (resetTrim !== false) {
        v.trimStart = 0;
        v.trimEnd = v.raw.length / SR;
      }
      try {
        await renderVoice(v);
      } catch (err) {
        report(err, voiceLabel(v), function () { scheduleVoiceRender(v, 0); });
      }
      await afterVoicesChanged();
    }

    async function setAudio(monoFloat32, resetTrim) {
      await setVoiceAudio(active, monoFloat32, resetTrim);
    }

    // Voice i's recording replaced by one of the same length that lines up with it (AI cleanup): its trim, clips and
    // transcript stay. Resolves false when the length differs.
    async function replaceRecording(i, monoFloat32) {
      const v = voices[i];
      if (!v || !hasAudio(v) || !monoFloat32 || monoFloat32.length !== v.raw.length) return false;
      stop();
      v.raw = monoFloat32 instanceof Float32Array ? monoFloat32 : new Float32Array(monoFloat32);
      v.rawVersion = ++rawCounter;
      v.trimCache = null;
      try {
        await renderVoice(v);
      } catch (err) {
        report(err, voiceLabel(v), function () { scheduleVoiceRender(v, 0); });
      }
      await afterVoicesChanged();
      return true;
    }

    // A transcript as kept: known fields only, words inside the recording, in time order (null when there is none)
    function cleanTranscript(t, dur) {
      if (!t || !Array.isArray(t.words)) return null;
      const words = [];
      for (let k = 0; k < t.words.length && words.length < 50000; k++) {
        const w = t.words[k] || {};
        const text = String(w.text === undefined ? '' : w.text).slice(0, 200);
        const start = Number(w.start);
        const end = Number(w.end);
        if (!text.trim() || !(start >= 0) || !(end >= start) || start > dur + 0.5) continue;
        const p = Number(w.prob);
        words.push({ text: text, start: start, end: Math.min(end, dur), prob: p >= 0 && p <= 1 ? p : 0 });
      }
      words.sort(function (a, b) { return a.start - b.start; });
      return {
        language: String(t.language || '').slice(0, 12),
        model: String(t.model || '').slice(0, 60),
        words: words,
      };
    }

    // Voice i's transcript (null removes it); seconds of the whole recording
    function setTranscript(i, t) {
      const v = voices[i];
      if (!v || !hasAudio(v)) return false;
      v.transcript = t ? cleanTranscript(t, v.raw.length / SR) : null;
      callbacks.onVoiceUpdated();
      return true;
    }

    async function setTrim(startSec, endSec) {
      const v = cur();
      if (!v.raw) return;
      const maxSec = v.raw.length / SR;
      v.trimStart = Math.max(0, Math.min(maxSec - 0.05, Number(startSec) || 0));
      v.trimEnd = Math.max(v.trimStart + 0.05, Math.min(maxSec, Number(endSec) || maxSec));
      v.clips = null; // clips are seconds of the trimmed recording: a new trim is one clip again
      scheduleVoiceRender(v, 150);
    }

    function setParam(id, value, immediate) {
      const schema = VFX.PARAM_MAP[id];
      if (!schema) return;
      const v = schema.type === 'boolean' ? Boolean(value) : sanitizeParam(schema, value);
      // A voice setting changes the selected voice; a room / background setting the voices in the same place
      // (the selected voice alone when it is in a place of its own); master and export settings every voice
      const layer = VFX.paramLayer(id);
      const placeParam = layer === 'space' || layer === 'background';
      let targets;
      if (VFX.paramScope(id) === 'voice' || (placeParam && cur().ownPlace)) {
        targets = [active];
      } else if (placeParam) {
        targets = [];
        for (let i = 0; i < voices.length; i++) if (!voices[i].ownPlace) targets.push(i);
      } else {
        targets = voices.map(function (_, i) { return i; });
      }
      for (let i = 0; i < targets.length; i++) voices[targets[i]].params[id] = v;
      if (schema.kind === 'export') {
        if (id === 'loudness' || id === 'channels') {
          applyPreviewLevel();
          scheduleLoudness();
        }
      } else if (id !== 'masterVol') {
        scheduleLoudness();
      }

      // A stage the playing graph left out (a noise layer at 0, effort / drive / ring / wow at rest, the gate under
      // light compression, a reverb send at 0) has no nodes: moving it off its rest value needs a rebuild. A voice
      // cut into pieces (part-time layers) is left to the app, whose recompose rebuilds it with the new values.
      const stageNeedsGraph = Boolean(liveNodes && liveNodes.voices) &&
        targets.some(function (i) {
          const n = liveNodes.voices[i];
          return Boolean(n) && !Array.isArray(n) && Boolean(n.off) && stageNeeded(n.off, id, v);
        });

      if (schema.kind === 'live') {
        // The nodes the graph has take the value at once; a stage it left out comes with one rebuild soon after
        // (stageRebuildSoon: a slider drag keeps sending values, and they must not keep pushing it back)
        updateLiveNode(id, v, targets);
        if (stageNeedsGraph) stageRebuildSoon();
        // If echoMix or reverbMix crossed 0, update timeline tail estimate
        if (id === 'echoMix' || id === 'echoTime' || id === 'echoFeedback' || id === 'reverbMix') {
          if (!abOriginal && anyAudio()) {
            currentTimeline = timelineFromCaches();
            notifyState();
          }
        }
        return;
      }

      if (schema.kind === 'voice') {
        const c = cur();
        if (hasAudio(c) && (!c.segments || c.segments.length <= 1)) scheduleVoiceRender(c, immediate ? 0 : 180);
        return;
      }

      if (schema.kind === 'graph' || schema.kind === 'scene') {
        if (graphRebuildTimer) clearTimeout(graphRebuildTimer);
        if (immediate) rebuildGraph();
        else graphRebuildTimer = setTimeout(rebuildGraph, 120);
      }
    }

    // The playing graph built again with the current settings, from where it is (or just the timeline when stopped)
    async function rebuildGraph() {
      if (!anyAudio()) return;
      let mix;
      try {
        mix = await prepareMix();
      } catch (err) {
        report(err, 'Loading the background sounds', rebuildGraph);
        return;
      }
      if (!abOriginal) {
        currentTimeline = mix.timeline;
      }
      callbacks.onVoiceUpdated();
      if (isPlaying && !abOriginal) {
        const pos = Math.min(getCurrentTime(), Math.max(0, currentTimeline.total - 0.05));
        await startPlaybackAt(pos);
      } else {
        notifyState();
      }
    }

    // One rebuild 40 ms after the first live value that needs a stage the graph left out. Values while it waits or
    // runs ask for nothing more; the new graph has the stage, so the next ones go live.
    let stageRebuildTimer = null;
    let stageRebuildInFlight = false;
    let stageRebuildAgain = false;
    function stageRebuildSoon() {
      if (stageRebuildInFlight) {
        stageRebuildAgain = true;
        return;
      }
      if (stageRebuildTimer) return;
      stageRebuildTimer = setTimeout(async function () {
        stageRebuildTimer = null;
        stageRebuildInFlight = true;
        try {
          await rebuildGraph();
        } catch (_) {}
        finally {
          stageRebuildInFlight = false;
          if (stageRebuildAgain) {
            stageRebuildAgain = false;
            stageRebuildSoon();
          }
        }
      }, 40);
    }

    // list[i]: full parameter set for voice i (from VFX.composeMix); null / missing leaves a voice as it is.
    // Re-renders only the voices whose worker inputs changed.
    // list[i]: a full parameter set, or { params, segments } where segments ([{ from, to, params }] in
    // recording seconds, see VFX.voiceSegments) cut the voice into pieces with their own parameters.
    async function setMixParams(list) {
      if (graphRebuildTimer) clearTimeout(graphRebuildTimer);
      const clean = function (src) {
        const out = {};
        for (let i = 0; i < VFX.PARAMS.length; i++) {
          const id = VFX.PARAMS[i].id;
          out[id] = sanitizeParam(VFX.PARAMS[i], src[id] !== undefined ? src[id] : VFX.PARAMS[i].default);
        }
        return out;
      };
      for (let i = 0; i < voices.length; i++) {
        const entry = list ? list[i] : null;
        if (!entry) continue;
        const wrapped = entry.params && typeof entry.params === 'object' && 'segments' in entry;
        const np = wrapped ? entry.params : entry;
        const keys = Object.keys(np);
        for (let k = 0; k < keys.length; k++) {
          const schema = VFX.PARAM_MAP[keys[k]];
          if (schema) voices[i].params[keys[k]] = sanitizeParam(schema, np[keys[k]]);
        }
        if (wrapped) {
          voices[i].ownPlace = Boolean(entry.ownPlace);
          voices[i].segments = Array.isArray(entry.segments) && entry.segments.length > 1
            ? entry.segments.map(function (s) {
              return { from: Math.max(0, Number(s.from) || 0), to: Number(s.to) > 0 ? Number(s.to) : Infinity, params: clean(s.params || {}) };
            })
            : null;
        }
      }
      if (!anyAudio()) {
        currentTimeline = timelineFromCaches();
        notifyState();
        return;
      }
      let rendered = false;
      const jobs = [];
      for (let i = 0; i < voices.length; i++) {
        const v = voices[i];
        if (needsRender(v)) {
          jobs.push(renderVoice(v).catch(function (err) {
            report(err, voiceLabel(v), function () { scheduleVoiceRender(v, 0); });
          }));
          rendered = true;
        } else {
          if (v.debounce) {
            clearTimeout(v.debounce);
            v.debounce = null;
          }
          // Back on the inputs it last rendered (Undo, Reset, a preset off): a render still running for other
          // inputs must not land after this (it did, and the voice played settings it no longer had)
          v.seq++;
          syncPieceParams(v);
        }
      }
      // Several voices render at the same time (one worker each, when the computer has the cores)
      await Promise.all(jobs);
      try {
        await prepareMix();
      } catch (err) {
        report(err, 'Loading the background sounds', function () { refreshPlayback(); });
      }
      if (!abOriginal) currentTimeline = timelineFromCaches();
      if (rendered) callbacks.onStatus('Ready');
      callbacks.onVoiceUpdated();
      scheduleLoudness();
      if (isPlaying) {
        await startPlaybackAt(Math.min(getCurrentTime(), Math.max(0, currentTimeline.total - 0.05)));
      } else {
        notifyState();
      }
    }

    // Older single-voice entry point: new parameters for the selected voice
    async function setAllParams(newParams) {
      const list = voices.map(function (_, i) { return i === active ? newParams : null; });
      await setMixParams(list);
    }

    // ---------------------------------------------------------------------------------------------
    // Stacked voices
    // ---------------------------------------------------------------------------------------------
    function addVoice() {
      if (voices.length >= MAX_VOICES) return -1;
      voices.push(newVoice(Object.assign({}, scene())));
      return voices.length - 1;
    }

    // A copy of voice i (same recording, settings and place) right after it
    async function duplicateVoice(i) {
      const src = voices[i];
      if (!src || voices.length >= MAX_VOICES) return -1;
      const v = newVoice(Object.assign({}, src.params));
      v.raw = src.raw;
      v.rawVersion = src.rawVersion;
      v.trimStart = src.trimStart;
      v.trimEnd = src.trimEnd;
      v.processed = src.processed;
      v.env = src.env;
      v.ownPlace = src.ownPlace;
      // Own copies of the pieces: syncPieceParams writes into them, and shared ones gave the source voice the
      // copy's effect and room settings
      v.segments = src.segments ? src.segments.map(function (s) { return Object.assign({}, s, { params: Object.assign({}, s.params) }); }) : null;
      v.segOut = src.segOut ? src.segOut.map(function (s) { return Object.assign({}, s); }) : null;
      v.segCache = src.segCache ? new Map(src.segCache) : null;
      v.median = src.median;
      v.medianKey = src.medianKey;
      // Same inputs as the source, so the same key: a render the source still owes, the copy owes too
      v.renderedKey = src.renderedKey;
      v.at = src.at;
      v.clips = src.clips ? src.clips.map(function (c) { return Object.assign({}, c); }) : null;
      v.muted = src.muted;
      v.transcript = src.transcript;
      voices.splice(i + 1, 0, v);
      if (active > i) active++;
      await refreshPlayback();
      return i + 1;
    }

    // Replace every voice with list[i] = { audio, trimStart, trimEnd, at, muted } (an opened session); nothing
    // is rendered until the parameters arrive (setMixParams)
    async function restoreVoices(list) {
      stop();
      const next = [];
      const n = Math.max(1, Math.min(MAX_VOICES, list.length));
      for (let i = 0; i < n; i++) {
        const src = list[i] || {};
        const v = newVoice(Object.assign({}, scene()));
        if (src.audio && src.audio.length) {
          v.raw = src.audio instanceof Float32Array ? src.audio : new Float32Array(src.audio);
          v.rawVersion = ++rawCounter;
          const dur = v.raw.length / SR;
          v.trimStart = Math.max(0, Math.min(dur, Number(src.trimStart) || 0));
          const end = Number(src.trimEnd) || 0;
          v.trimEnd = end > v.trimStart ? Math.min(dur, end) : dur;
        }
        v.at = Math.max(0, Math.min(MAX_START, Number(src.at) || 0));
        v.clips = hasAudio(v) ? cleanClips(src.clips, trimmedOf(v).length / SR) : null;
        if (v.clips) v.at = v.clips[0].at;
        v.muted = Boolean(src.muted);
        v.transcript = hasAudio(v) ? cleanTranscript(src.transcript, v.raw.length / SR) : null;
        next.push(v);
      }
      for (let i = 0; i < voices.length; i++) {
        if (voices[i].debounce) clearTimeout(voices[i].debounce);
        voices[i].seq++;
      }
      voices.length = 0;
      Array.prototype.push.apply(voices, next);
      active = 0;
      currentTimeline = timelineFromCaches();
      notifyState();
    }

    // Undo / redo: the voices as they are now (the voice objects themselves, so their finished renders come
    // back with them, plus the fields that change in place). Recordings are never changed in place, so holding
    // them here costs nothing until they are replaced.
    function captureVoices() {
      return {
        active: active,
        list: voices.map(function (v) {
          return { v: v, raw: v.raw, rawVersion: v.rawVersion, trimStart: v.trimStart, trimEnd: v.trimEnd, at: v.at, muted: v.muted, ownPlace: v.ownPlace,
            clips: v.clips ? v.clips.map(function (c) { return Object.assign({}, c); }) : null, transcript: v.transcript };
        }),
      };
    }

    // Put captured voices back; their parameters follow from the app (setMixParams), which re-renders only the
    // voices whose recording, trim or voice settings differ from their last render
    async function restoreCaptured(cap) {
      if (!cap || !cap.list || !cap.list.length) return;
      const keep = cap.list.map(function (c) { return c.v; });
      for (let i = 0; i < voices.length; i++) {
        if (voices[i].debounce) clearTimeout(voices[i].debounce);
        voices[i].debounce = null;
        voices[i].seq++;
      }
      voices.length = 0;
      for (let i = 0; i < cap.list.length; i++) {
        const c = cap.list[i];
        const v = c.v;
        if (v.raw !== c.raw || v.rawVersion !== c.rawVersion) {
          v.raw = c.raw;
          v.rawVersion = c.rawVersion;
          v.trimCache = null;
        }
        v.trimStart = c.trimStart;
        v.trimEnd = c.trimEnd;
        v.at = c.at;
        v.clips = c.clips ? c.clips.map(function (x) { return Object.assign({}, x); }) : null;
        v.muted = c.muted;
        v.ownPlace = c.ownPlace;
        v.transcript = c.transcript || null;
        voices.push(v);
      }
      active = Math.max(0, Math.min(voices.length - 1, cap.active));
      // The app follows with setMixParams (renders what changed, restarts playback with the restored voices)
      currentTimeline = timelineFromCaches();
      notifyState();
      scheduleLoudness();
    }

    // Move voice `from` to position `to` (the selected voice stays selected)
    async function moveVoice(from, to) {
      if (!voices[from] || to < 0 || to >= voices.length || from === to) return false;
      const selected = voices[active];
      const moved = voices.splice(from, 1)[0];
      voices.splice(to, 0, moved);
      active = voices.indexOf(selected);
      await refreshPlayback();
      return true;
    }

    async function removeVoice(i) {
      if (voices.length <= 1 || !voices[i]) return false;
      const v = voices[i];
      if (v.debounce) clearTimeout(v.debounce);
      v.seq++;
      voices.splice(i, 1);
      if (active > i || active >= voices.length) active = Math.max(0, active - 1);
      await refreshPlayback();
      return true;
    }

    function setActiveVoice(i) {
      if (voices[i]) active = i;
    }

    async function setVoiceStart(i, sec) {
      const v = voices[i];
      if (!v) return;
      const at = Math.max(0, Math.min(MAX_START, Math.round((Number(sec) || 0) * 100) / 100));
      if (at === v.at) return;
      if (v.clips) {
        const d = at - v.at;
        v.clips.forEach(function (c) { c.at = Math.max(0, Math.min(MAX_START, c.at + d)); });
      }
      v.at = at;
      await refreshPlayback();
    }

    async function setVoiceMuted(i, muted) {
      const v = voices[i];
      if (!v) return;
      v.muted = Boolean(muted);
      await refreshPlayback();
    }

    // Timeline second of a point `sec` into voice i's (trimmed) recording, following its segments' speeds
    function voiceToTimeline(i, sec) {
      const v = voices[i];
      const vt = currentTimeline.voices ? currentTimeline.voices[i] : null;
      if (!v || !vt) return null;
      if (!v.clips) return vt.voiceStart + recToOut(v, sec);
      // with clips: in the first clip (in time) that plays that second, else at the nearest clip edge
      const s0 = Math.max(0, Number(sec) || 0);
      const lay = clipLayout(v);
      let best = null;
      let bestD = Infinity;
      for (let k = 0; k < lay.length; k++) {
        const c = lay[k];
        const d = s0 < c.from ? c.from - s0 : (s0 > c.to ? s0 - c.to : 0);
        if (d < bestD) {
          bestD = d;
          best = c;
        }
      }
      const at = Math.max(best.from, Math.min(best.to, s0));
      return vt.voiceStart + best.rel + recToOut(v, at) - best.oA;
    }

    // Timeline second of second `sec` of voice i's recording as clip k plays it (that clip's edges extended)
    function clipTime(i, k, sec) {
      const v = voices[i];
      const vt = currentTimeline.voices ? currentTimeline.voices[i] : null;
      if (!v || !vt) return null;
      const c = clipLayout(v)[k];
      return c ? vt.voiceStart + c.rel + recToOut(v, sec) - c.oA : null;
    }

    // Point in voice i's recording (seconds) heard at timeline second t (clamped to the recording)
    function timelineToVoice(i, t) {
      const v = voices[i];
      const vt = currentTimeline.voices ? currentTimeline.voices[i] : null;
      if (!v || !vt) return 0;
      const rel = (Number(t) || 0) - vt.voiceStart;
      if (!v.clips) return outToRec(v, rel);
      // with clips: the clip playing at t, or the nearest one (its edge)
      const c = clipAtRel(v, rel, true);
      return outToRec(v, Math.max(c.oA, Math.min(c.oB, c.oA + rel - c.rel)));
    }

    // The clip of v (layout entry, with its index k) playing `rel` seconds after v's first clip starts; the nearest
    // one when none does and `nearest`, else null
    function clipAtRel(v, rel, nearest) {
      const lay = clipLayout(v);
      let best = null;
      let bestD = Infinity;
      for (let k = 0; k < lay.length; k++) {
        const c = lay[k];
        const end = c.rel + c.oB - c.oA;
        const d = rel < c.rel ? c.rel - rel : (rel > end ? rel - end : 0);
        // the latest clip that plays there (a clip laid over another is heard on top)
        if (d < bestD || (d === 0 && bestD === 0)) {
          bestD = d;
          best = Object.assign({ k: k }, c);
        }
      }
      return bestD === 0 || nearest ? best : null;
    }

    // ------------------------------------------------------------------------------------------------------------
    // Clips: editing a voice on the timeline. A clip plays a stretch of the voice's rendered output, so moving,
    // trimming, splitting, copying or deleting one needs no new render.
    // ------------------------------------------------------------------------------------------------------------
    function cleanClips(list, dur) {
      if (!Array.isArray(list)) return null;
      const out = [];
      for (let k = 0; k < list.length && out.length < 500; k++) {
        const c = list[k] || {};
        const from = Math.max(0, Math.min(dur, Number(c.from) || 0));
        const to = Math.max(0, Math.min(dur, Number(c.to) || 0));
        if (!(to - from >= MIN_CLIP)) continue;
        out.push({ from: from, to: to, at: Math.max(0, Math.min(MAX_START, Number(c.at) || 0)) });
      }
      if (!out.length) return null;
      out.sort(function (a, b) { return a.at - b.at || a.from - b.from; });
      return out;
    }

    // Voice i's clips: [{ from, to, at }] (a voice without clips: its one clip)
    function getClips(i) {
      const v = voices[i];
      if (!v || !hasAudio(v)) return [];
      return (v.clips || [{ from: 0, to: trimmedOf(v).length / SR, at: v.at }]).map(function (c) { return Object.assign({}, c); });
    }

    // New clips for voice i (null: one clip again, the whole recording at the first clip's start). Resolves false
    // when nothing would be left.
    async function setClips(i, list) {
      const v = voices[i];
      if (!v || !hasAudio(v)) return false;
      if (list === null) {
        if (!v.clips) return true;
        v.clips = null;
      } else {
        const clean = cleanClips(list, trimmedOf(v).length / SR);
        if (!clean) return false;
        v.clips = clean;
        v.at = clean[0].at;
      }
      await refreshPlayback();
      return true;
    }

    // Clips as they would be placed (a preview while one is dragged): like getVoice(i).clips, for `list`, measured
    // from where voice i starts now
    function previewClips(i, list) {
      const v = voices[i];
      if (!v || !v.processed || !Array.isArray(list)) return [];
      const outDur = v.processed.length / SR;
      return list.map(function (c) {
        const oA = Math.min(outDur, recToOut(v, c.from));
        return { from: c.from, to: c.to, at: c.at, rel: c.at - v.at, oA: oA, oB: Math.min(outDur, Math.max(oA, recToOut(v, c.to))) };
      });
    }

    // Voice i's clips with the one playing at timeline second t cut in two there (null: no clip there, or too
    // close to its edge). The second part starts exactly where the first ends, so nothing moves or sounds different.
    function splitClips(i, t) {
      const v = voices[i];
      const vt = currentTimeline.voices ? currentTimeline.voices[i] : null;
      if (!v || !vt || !hasAudio(v) || !v.processed) return null;
      const rel = (Number(t) || 0) - vt.voiceStart;
      const c = clipAtRel(v, rel, false);
      if (!c) return null;
      const o = c.oA + rel - c.rel;
      const sec = outToRec(v, o);
      if (sec - c.from < MIN_CLIP || c.to - sec < MIN_CLIP) return null;
      const list = getClips(i);
      list.splice(c.k, 1, { from: c.from, to: sec, at: c.at }, { from: sec, to: c.to, at: c.at + (recToOut(v, sec) - c.oA) });
      return list;
    }

    // Voice i's clips with clip k's start (edge 'start') or end ('end') moved to timeline second t: the audio stays
    // where it is, the clip shows more or less of it (within the recording, at least MIN_CLIP long)
    function trimClips(i, k, edge, t) {
      const v = voices[i];
      const vt = currentTimeline.voices ? currentTimeline.voices[i] : null;
      if (!v || !vt || !v.processed) return null;
      const lay = clipLayout(v);
      const c = lay[k];
      if (!c) return null;
      const sec = outToRec(v, c.oA + (Number(t) || 0) - vt.voiceStart - c.rel);
      const list = getClips(i);
      if (edge === 'start') {
        const from = Math.min(c.to - MIN_CLIP, sec);
        list[k] = { from: from, to: c.to, at: Math.max(0, c.at + recToOut(v, from) - c.oA) };
      } else {
        list[k] = { from: c.from, to: Math.max(c.from + MIN_CLIP, sec), at: c.at };
      }
      return list;
    }

    // Voice i's clips with the stretches `cuts` ([{ from, to }], seconds of the trimmed recording) taken out of every
    // clip that plays them, and what follows each cut on the timeline moved earlier by as much (a ripple cut: the
    // voice closes up, as when words are deleted from a transcript). null when nothing would be left.
    function rippleCut(i, cuts) {
      const v = voices[i];
      if (!v || !hasAudio(v) || !v.processed || !Array.isArray(cuts)) return null;
      let list = getClips(i);
      const order = cuts.filter(function (c) { return c && c.to - c.from > 1e-4; }).slice().sort(function (a, b) { return b.from - a.from; });
      for (let n = 0; n < order.length; n++) {
        const cut = order[n];
        list.sort(function (a, b) { return a.at - b.at || a.from - b.from; });
        for (let k = list.length - 1; k >= 0; k--) {
          const c = list[k];
          const a = Math.max(c.from, cut.from);
          const b = Math.min(c.to, cut.to);
          if (!(b - a > 1e-6)) continue;
          const at = c.at + recToOut(v, a) - recToOut(v, c.from);
          const dur = recToOut(v, b) - recToOut(v, a);
          const parts = [];
          if (a - c.from >= MIN_CLIP) parts.push({ from: c.from, to: a, at: c.at });
          if (c.to - b >= MIN_CLIP) parts.push({ from: b, to: c.to, at: at });
          // everything after the cut moves earlier; the pieces of this clip are placed already
          for (let j = 0; j < list.length; j++) {
            if (j !== k && list[j].at >= at - 1e-9) list[j].at = Math.max(0, list[j].at - dur);
          }
          list.splice.apply(list, [k, 1].concat(parts));
        }
      }
      if (!list.length) return null;
      list.sort(function (a, b) { return a.at - b.at || a.from - b.from; });
      return list.map(function (c) { return { from: c.from, to: c.to, at: Math.round(c.at * 10000) / 10000 }; });
    }

    function getVoice(i) {
      const v = voices[i];
      if (!v) return null;
      return {
        duration: trimmedOf(v).length / SR,
        version: v.rawVersion,
        ownPlace: Boolean(v.ownPlace),
        segments: v.segOut ? v.segOut.map(function (s) { return { from: s.from, to: s.to }; }) : null,
        raw: v.raw,
        processed: v.processed,
        trimmed: trimmedOf(v),
        trim: { start: v.trimStart, end: v.trimEnd },
        at: v.at,
        muted: v.muted,
        params: v.params,
        hasAudio: hasAudio(v),
        // the clips as placed ({ from, to, at, rel, oA, oB }), and whether the voice was edited into clips
        clips: hasAudio(v) ? clipLayout(v) : [],
        edited: Boolean(v.clips),
        clipList: v.clips ? v.clips.map(function (c) { return Object.assign({}, c); }) : null,
        transcript: v.transcript,
      };
    }

    // Offline render + WAV/MP3 worker encoding for download. opts.voice = index: that voice on its own
    // (its character, effect and room, no background sounds, starting at 0 s); otherwise the whole mix.
    async function exportAudio(onProgress, opts) {
      opts = opts || {};
      const only = typeof opts.voice === 'number' ? opts.voice : undefined;
      if (only !== undefined ? !hasAudio(voices[only]) : !anyAudio()) {
        throw new Error('No audio loaded to export');
      }
      callbacks.onStatus('Rendering voice...');
      if (onProgress) onProgress(0.05, 'Rendering voice...');
      const pending = voices.filter(function (v, i) { return (only === undefined || i === only) && (needsRender(v) || v.debounce); });
      await Promise.all(pending.map(renderVoice));
      const rendered = pending.length > 0;
      if (rendered) {
        currentTimeline = timelineFromCaches();
        callbacks.onVoiceUpdated();
      }

      const mix = await prepareMix(only !== undefined ? { only: only } : {});
      const tl = mix.timeline;
      const p = scene();
      const rate = Number(p.sampleRate) === 48000 ? 48000 : SR;
      const totalSamples = Math.max(1, Math.ceil(tl.total * rate));
      const target = targetOf(p);
      const mono = p.channels === 'mono';

      const cancelled = typeof opts.cancelled === 'function' ? opts.cancelled : function () { return false; };
      const stopIfCancelled = function () {
        if (!cancelled()) return;
        callbacks.onStatus('Ready');
        const e = new Error('Export cancelled');
        e.name = 'AbortError';
        throw e;
      };
      stopIfCancelled();
      callbacks.onStatus('Mixing audio graph...');
      if (onProgress) onProgress(0.2, 'Mixing audio graph...');

      // One render of the mix without the master gain or the limiter: it is also the loudness measurement. The
      // gain and the limiter (the same code the preview's worklet runs) follow in JS; the master gain sits after
      // every voice's processing, so this is the preview's chain exactly.
      let chL, chR;
      let lg = { gainDb: 0, reached: true, limited: false };
      if (typeof OfflineAudioContext !== 'undefined') {
        const offCtx = new OfflineAudioContext(2, totalSamples, rate);
        const ready = await ensureLimiter(offCtx);
        buildGraph(offCtx, Object.assign({}, mix, { measure: true, masterLevel: 1, workletReady: ready }), 0, false);
        const rendered = await offCtx.startRendering();
        const L = rendered.getChannelData(0);
        const R = rendered.getChannelData(1);
        let m = null;
        if (target !== 'off' && VFX.Loudness) {
          callbacks.onStatus('Measuring loudness...');
          if (onProgress) onProgress(0.3, 'Measuring loudness...');
          const Lo = VFX.Loudness;
          const M = new Float32Array(L.length);
          for (let i = 0; i < L.length; i++) M[i] = 0.5 * (L[i] + R[i]);
          // The mono fields too for a stereo export: the preview takes this measurement, and Channels can be set to
          // Mono afterwards without a new one (a mono peak of 0 dB put the "loudest peak" preview at -1 dB)
          m = {
            lufs: Lo.integrated([L, R], rate).lufs,
            peakDb: Lo.toDb(Lo.samplePeak([L, R])),
            tpDb: Lo.toDb(Lo.truePeak([L, R])),
            monoPeakDb: Lo.toDb(Lo.samplePeak([M])),
            monoLufs: Lo.integrated([M, M], rate).lufs,
            monoTpDb: Lo.toDb(Lo.truePeak([M])),
          };
          if (only === undefined && rate === SR) {
            loud = Object.assign({ key: mixKey() }, m);
            applyPreviewLevel();
            callbacks.onLoudness(loudnessInfo());
          }
        }
        lg = loudGain(m, target, mono);
        const level = target === 'off' ? num(p.masterVol, 1.0) : Math.pow(10, lg.gainDb / 20);
        if (VFX.Loudness) {
          if (mono) {
            const M = new Float32Array(L.length);
            for (let i = 0; i < L.length; i++) M[i] = 0.5 * (L[i] + R[i]);
            const lim = VFX.Loudness.limitChannels([M], rate, { ceiling: CEILING, gain: level });
            chL = lim[0];
            chR = null;
          } else {
            const lim = VFX.Loudness.limitChannels([L, R], rate, { ceiling: CEILING, gain: level });
            chL = lim[0];
            chR = lim[1];
          }
        } else {
          if (mono) {
            chL = new Float32Array(L.length);
            for (let i = 0; i < L.length; i++) chL[i] = 0.5 * (L[i] + R[i]) * level;
            chR = null;
          } else {
            chL = new Float32Array(L);
            chR = new Float32Array(R);
            for (let i = 0; i < chL.length; i++) {
              chL[i] *= level;
              chR[i] *= level;
            }
          }
        }
      } else {
        // Fallback for non-browser tests
        const first = mix.entries.find(Boolean);
        chL = new Float32Array(first ? first.voice.processed : 0);
        chR = new Float32Array(chL);
      }

      // Mono downmix if requested (the gain above was measured for it: its loudest peak lands on -1 dB too)
      let channels;
      if (mono) {
        channels = [chR ? new Float32Array(chL.length).map(function (_, i) { return 0.5 * (chL[i] + chR[i]); }) : chL];
      } else {
        channels = [chL, chR];
      }
      const exported = VFX.Loudness ? {
        target: target,
        gainDb: lg.gainDb,
        reached: lg.reached,
        lufs: VFX.Loudness.integrated(mono ? [channels[0], channels[0]] : channels, rate).lufs,
        truePeakDb: VFX.Loudness.toDb(VFX.Loudness.truePeak(channels)),
      } : null;

      stopIfCancelled();
      const fmt = p.format === 'wav' ? 'wav' : 'mp3';
      callbacks.onStatus('Encoding ' + fmt.toUpperCase() + '...');
      if (onProgress) onProgress(0.4, 'Encoding ' + fmt.toUpperCase() + '...');

      // Encoding can take a while: a cancel releases the export at once (the abandoned job is discarded)
      const untilCancelled = function (work) {
        return new Promise(function (resolve, reject) {
          let done = false;
          const timer = setInterval(function () {
            if (!done && cancelled()) {
              done = true;
              clearInterval(timer);
              callbacks.onStatus('Ready');
              const e = new Error('Export cancelled');
              e.name = 'AbortError';
              reject(e);
            }
          }, 100);
          work.then(function (v) {
            clearInterval(timer);
            if (!done) {
              done = true;
              resolve(v);
            }
          }, function (err) {
            clearInterval(timer);
            if (!done) {
              done = true;
              reject(err);
            }
          });
        });
      };
      let bytes;
      if (fmt === 'wav') {
        bytes = await untilCancelled(VFX.call('wav', { channels: channels, sr: rate, bits: Number(p.wavBits) === 24 ? 24 : 16 }, null, { transfer: true }));
      } else {
        bytes = await untilCancelled(VFX.call('mp3', {
          channels: channels,
          sr: rate,
          kbps: Number(p.bitrate) || 192,
        }, function (pr) {
          if (onProgress) onProgress(0.4 + 0.6 * pr, 'Encoding MP3 (' + Math.round(pr * 100) + '%)...');
        }, { transfer: true }));
      }

      callbacks.onStatus('Ready');
      if (onProgress) onProgress(1.0, 'Done');

      const mime = fmt === 'wav' ? 'audio/wav' : 'audio/mpeg';
      return {
        bytes: bytes,
        blob: typeof Blob !== 'undefined' ? new Blob([bytes], { type: mime }) : null,
        format: fmt,
        duration: tl.total,
        sampleRate: rate,
        channels: channels.length,
        voice: only,
        loudness: exported,
      };
    }

    return {
      SR: SR,
      MAX_VOICES: MAX_VOICES,
      // Parameters of the selected voice (shared settings are the same in every voice)
      get params() { return voices[active].params; },
      setAudio: setAudio,
      setTrim: setTrim,
      getRawAudio: function () { return cur().raw; },
      getTrimmedVoice: function () { return trimmedOf(cur()); },
      getProcessedAudio: function () { return cur().processed; },
      getTrim: function () { return { start: cur().trimStart, end: cur().trimEnd }; },
      getTimeline: function () { return currentTimeline; },
      getCurrentTime: getCurrentTime,
      isPlaying: function () { return isPlaying; },
      isLooping: function () { return isLooping; },
      isAbOriginal: function () { return abOriginal; },
      setParam: setParam,
      setAllParams: setAllParams,
      setMixParams: setMixParams,
      play: play,
      pause: pause,
      stop: stop,
      togglePlay: togglePlay,
      seek: seek,
      setAbMode: setAbMode,
      setLoop: setLoop,
      exportAudio: exportAudio,
      renderVoicePass: renderVoicePass,
      // Render voice i again (after a failure)
      retryVoice: function (i) { if (voices[i]) scheduleVoiceRender(voices[i], 0); },
      // Clips on the timeline (see setClips)
      getClips: getClips,
      setClips: setClips,
      splitClips: splitClips,
      trimClips: trimClips,
      previewClips: previewClips,
      clipTime: clipTime,
      rippleCut: rippleCut,
      // AI edition: a cleaned-up recording in place of the voice's own, and the voice's transcript
      replaceRecording: replaceRecording,
      setTranscript: setTranscript,
      // the pieces a voice with clips plays (tests), null for a voice without clips
      _clipPieces: function (i) { return voices[i] && voices[i].clips && voices[i].processed ? clipPieces(voices[i]) : null; },
      // Loudness of the mix (see loudnessInfo); measureLoudness measures now and resolves with it
      getLoudness: loudnessInfo,
      // The level the preview plays at (master x loudness gain), and a measurement as the browser would make it
      // (tests: Node has no OfflineAudioContext to measure with)
      getPreviewLevel: previewLevel,
      _setLoudness: function (m) { loud = Object.assign({ key: mixKey() }, m); },
      measureLoudness: async function () {
        clearTimeout(measureTimer);
        measureTimer = null;
        await runLoudness();
        return loudnessInfo();
      },
      voiceLevelDb: function (i) { const v = voices[i]; if (!v) return 0; voiceLevelGain(v); return v.levelDb || 0; },
      // Stacked voices
      voiceCount: function () { return voices.length; },
      getActiveVoice: function () { return active; },
      setActiveVoice: setActiveVoice,
      addVoice: addVoice,
      duplicateVoice: duplicateVoice,
      moveVoice: moveVoice,
      restoreVoices: restoreVoices,
      captureVoices: captureVoices,
      restoreCaptured: restoreCaptured,
      removeVoice: removeVoice,
      getVoice: getVoice,
      voiceToTimeline: voiceToTimeline,
      timelineToVoice: timelineToVoice,
      voiceParams: function (i) { return voices[i] ? voices[i].params : null; },
      setVoiceAudio: setVoiceAudio,
      setVoiceStart: setVoiceStart,
      setVoiceMuted: setVoiceMuted,
    };
  }

  VFX.Engine = { create: createEngine };

  if (typeof module === 'object' && module.exports) {
    module.exports = VFX;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : window));
