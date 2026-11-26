(function (root) {
  'use strict';

  const VFX = (root.VFX = root.VFX || {});

  // One channel from a decoded file. Usually the average of its channels; but when the channels cancel out
  // (one of them polarity-inverted) or only one of them carries sound, averaging would leave near-silence or
  // the voice 6 dB down, so the louder channel is used on its own. note: what was done, for the status line.
  function monoOf(audioBuf) {
    const numCh = audioBuf.numberOfChannels;
    const len = audioBuf.length;
    if (numCh === 1) return { mono: new Float32Array(audioBuf.getChannelData(0)), note: '' };
    const chans = [];
    for (let c = 0; c < numCh; c++) chans.push(audioBuf.getChannelData(c));
    const energy = new Array(numCh).fill(0);
    let mixEnergy = 0;
    const mono = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      let s = 0;
      for (let c = 0; c < numCh; c++) {
        const x = chans[c][i];
        energy[c] += x * x;
        s += x;
      }
      s /= numCh;
      mono[i] = s;
      mixEnergy += s * s;
    }
    let best = 0;
    for (let c = 1; c < numCh; c++) if (energy[c] > energy[best]) best = c;
    const eMax = energy[best];
    const loud = energy.filter(function (e) { return e > 0.01 * eMax; }).length;
    const names = ['left', 'right'];
    const which = numCh === 2 ? 'the ' + names[best] + ' channel' : 'channel ' + (best + 1);
    if (eMax > 0 && mixEnergy < 0.25 * eMax) {
      return { mono: new Float32Array(chans[best]), note: 'The channels of this file cancel each other out, so only ' + which + ' was used.' };
    }
    if (eMax > 0 && loud === 1) {
      return { mono: new Float32Array(chans[best]), note: 'Only ' + which + ' of this file has sound; it was used on its own.' };
    }
    return { mono: mono, note: '' };
  }

  // A constant offset (some cheap interfaces) keeps the level meter and the ducking raised in quiet parts
  function removeDcOffset(x) {
    if (!x.length) return x;
    let sum = 0;
    for (let i = 0; i < x.length; i++) sum += x[i];
    const mean = sum / x.length;
    if (Math.abs(mean) > 1e-4) for (let i = 0; i < x.length; i++) x[i] -= mean;
    return x;
  }

  function decodeBufferToMono44k(arrayBuffer) {
    const SR = (VFX.DSP && VFX.DSP.SR) || 44100;
    // An OfflineAudioContext decodes (and resamples to 44.1 kHz) without opening the audio device; a live
    // context is closed again whether decoding works or not
    let ctx = null;
    let live = false;
    try {
      if (typeof root.OfflineAudioContext !== 'undefined') ctx = new root.OfflineAudioContext(1, 1, SR);
    } catch (_) {
      ctx = null;
    }
    if (!ctx) {
      const Ctx = root.AudioContext || root.webkitAudioContext;
      if (!Ctx) return Promise.reject(new Error('Web Audio API is not supported in this browser'));
      ctx = new Ctx({ sampleRate: SR });
      live = true;
    }
    const closeCtx = function () {
      if (live && ctx.close) {
        try { ctx.close(); } catch (_) {}
      }
    };
    return ctx.decodeAudioData(arrayBuffer.slice(0)).then(function (audioBuf) {
      closeCtx();
      const m = monoOf(audioBuf);
      const len = audioBuf.length;
      const mono = removeDcOffset(m.mono);
      if (audioBuf.sampleRate === SR) {
        if (m.note) mono.vfxNote = m.note;
        return mono;
      }
      // Linear resample fallback if browser ignored AudioContext sampleRate
      const ratio = audioBuf.sampleRate / SR;
      const outLen = Math.max(1, Math.round(len / ratio));
      const resampled = new Float32Array(outLen);
      for (let i = 0; i < outLen; i++) {
        const srcPos = i * ratio;
        const i0 = srcPos | 0;
        const frac = srcPos - i0;
        const i1 = i0 + 1 < len ? i0 + 1 : i0;
        resampled[i] = mono[i0] * (1 - frac) + mono[i1] * frac;
      }
      if (m.note) resampled.vfxNote = m.note;
      return resampled;
    }, function (err) {
      closeCtx();
      const e = new Error('This file could not be decoded: it is damaged or not an audio format this browser can read (WAV, MP3, OGG, FLAC, M4A and WebM work).');
      e.cause = err;
      throw e;
    });
  }
  VFX.monoOf = monoOf;

  function decodeFile(file) {
    if (!file) return Promise.reject(new Error('No file selected'));
    return file.arrayBuffer().then(decodeBufferToMono44k);
  }

  async function listMicrophones() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
      return [];
    }
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      return devices
        .filter(function (d) { return d.kind === 'audioinput'; })
        .map(function (d, idx) {
          return {
            deviceId: d.deviceId,
            label: d.label || ('Microphone ' + (idx + 1)),
          };
        });
    } catch (_) {
      return [];
    }
  }

  function createRecorder(callbacks) {
    callbacks = callbacks || {};
    const onLevel = callbacks.onLevel || function () {};
    const onStop = callbacks.onStop || function () {};
    const onError = callbacks.onError || function () {};
    const onStart = callbacks.onStart || function () {};

    let mediaStream = null;
    let mediaRecorder = null;
    let meterCtx = null;
    let meterRaf = null;
    let chunks = [];
    let startTime = 0;
    let isRecording = false;
    let limitTimer = null;
    let limitReached = false;

    function cleanupMeter() {
      if (meterRaf) {
        cancelAnimationFrame(meterRaf);
        meterRaf = null;
      }
      if (meterCtx) {
        try { meterCtx.close(); } catch (_) {}
        meterCtx = null;
      }
      onLevel(0, 0);
    }

    function stopTracks() {
      if (mediaStream) {
        const tracks = mediaStream.getTracks();
        for (let i = 0; i < tracks.length; i++) {
          try { tracks[i].stop(); } catch (_) {}
        }
        mediaStream = null;
      }
    }

    // Words for what went wrong when the microphone could not be opened, with what to do about it
    function micMessage(err) {
      const name = err && err.name;
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        return 'The browser blocked the microphone. Click the icon at the left of the address bar, allow the microphone for this page, then press Record again.';
      }
      if (name === 'NotFoundError' || name === 'OverconstrainedError') {
        return 'No microphone was found. Plug one in (or pick another one in the list), then press Record again.';
      }
      if (name === 'NotReadableError' || name === 'AbortError') {
        return 'The microphone is busy or not working (another app may be using it). Close that app, then press Record again.';
      }
      return 'The microphone could not be opened' + (err && err.message ? ': ' + err.message : '') + '.';
    }

    let starting = false;         // waiting for the browser's microphone permission / device

    async function start(opts) {
      // A second press while the permission prompt is up would open (and leak) a second microphone stream
      if (isRecording || starting) return;
      opts = opts || {};
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        const err = new Error('Microphone access is not available in this browser');
        onError(err);
        throw err;
      }

      const audioConstraints = {
        noiseSuppression: Boolean(opts.noiseSuppression),
        echoCancellation: Boolean(opts.echoCancellation),
        autoGainControl: Boolean(opts.autoGainControl),
      };
      if (opts.deviceId && opts.deviceId !== 'default') {
        audioConstraints.deviceId = { exact: opts.deviceId };
      }

      starting = true;
      try {
        try {
          mediaStream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
        } catch (err) {
          // The chosen microphone is gone: try the default one before giving up (permission refusals are final)
          if (!audioConstraints.deviceId || (err && (err.name === 'NotAllowedError' || err.name === 'SecurityError'))) throw err;
          delete audioConstraints.deviceId;
          mediaStream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
        }
      } catch (err) {
        starting = false;
        const e = new Error(micMessage(err));
        e.cause = err;
        onError(e);
        throw e;
      }

      chunks = [];
      let mimeType = '';
      if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported) {
        // Uncompressed PCM first (Chromium records and decodes it: no codec loss before the voice effects),
        // then the compressed formats other browsers offer
        const candidates = ['audio/webm;codecs=pcm', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
        for (let i = 0; i < candidates.length; i++) {
          if (MediaRecorder.isTypeSupported(candidates[i])) {
            mimeType = candidates[i];
            break;
          }
        }
      }

      try {
        mediaRecorder = mimeType ? new MediaRecorder(mediaStream, { mimeType: mimeType }) : new MediaRecorder(mediaStream);
      } catch (err) {
        starting = false;
        stopTracks();
        const e = new Error('This browser cannot record from the microphone (' + (err && err.message ? err.message : err) + ').');
        onError(e);
        throw e;
      }
      starting = false;
      startTime = performance.now();
      isRecording = true;

      // Setup live level meter
      const Ctx = root.AudioContext || root.webkitAudioContext;
      if (Ctx) {
        meterCtx = new Ctx();
        const src = meterCtx.createMediaStreamSource(mediaStream);
        const analyser = meterCtx.createAnalyser();
        analyser.fftSize = 512;
        src.connect(analyser);
        const timeData = new Float32Array(analyser.fftSize);

        function tick() {
          if (!isRecording) return;
          analyser.getFloatTimeDomainData(timeData);
          let sum = 0;
          let peak = 0;
          for (let i = 0; i < timeData.length; i++) {
            const v = timeData[i];
            sum += v * v;
            const a = Math.abs(v);
            if (a > peak) peak = a;
          }
          const rms = Math.sqrt(sum / timeData.length);
          const elapsedSec = (performance.now() - startTime) / 1000;
          onLevel(Math.min(1, peak * 1.4), elapsedSec, rms);
          meterRaf = requestAnimationFrame(tick);
        }
        meterRaf = requestAnimationFrame(tick);
      }

      mediaRecorder.ondataavailable = function (ev) {
        if (ev.data && ev.data.size > 0) {
          chunks.push(ev.data);
        }
      };

      mediaRecorder.onstop = async function () {
        isRecording = false;
        cleanupMeter();
        stopTracks();
        try {
          const blob = new Blob(chunks, { type: mediaRecorder.mimeType || 'audio/webm' });
          const ab = await blob.arrayBuffer();
          const mono = await decodeBufferToMono44k(ab);
          onStop(mono, { limited: limitReached });
        } catch (err) {
          const cause = err && err.cause ? err.cause : err;
          onError(new Error('The recording could not be read back' + (cause && cause.message ? ' (' + cause.message + ')' : '') + '. Please try again.'));
        }
      };

      mediaRecorder.start(100);
      // A recording stops by itself at the length limit (memory: about 11 MB per minute once decoded)
      const maxMs = Math.max(1, Number(opts.maxSeconds) || 0) * 1000;
      limitTimer = opts.maxSeconds ? setTimeout(function () {
        if (!isRecording) return;
        limitReached = true;
        stop();
      }, maxMs) : null;
      limitReached = false;
      onStart();
    }

    function stop() {
      if (!isRecording || !mediaRecorder) return;
      isRecording = false;
      clearTimeout(limitTimer);
      limitTimer = null;
      try {
        if (mediaRecorder.state !== 'inactive') {
          mediaRecorder.stop();
        }
      } catch (err) {
        cleanupMeter();
        stopTracks();
        onError(err);
      }
    }

    return {
      start: start,
      stop: stop,
      isRecording: function () { return isRecording; },
      isStarting: function () { return starting; },
    };
  }

  // Sample speakers for stacked voices: pitch and throat-size factors, noise seed, and which syllable each
  // time slot gets (a different "sentence"). Variant 0 is the original sample voice, unchanged.
  const DEMO_SPEAKERS = [
    { f0: 1.0, formant: 1.0, seed: 777, order: 0 },
    { f0: 1.62, formant: 1.14, seed: 778, order: 2 },
    { f0: 0.78, formant: 0.93, seed: 779, order: 4 },
    { f0: 1.28, formant: 1.07, seed: 780, order: 1 },
    { f0: 0.9, formant: 0.97, seed: 781, order: 3 },
    { f0: 1.95, formant: 1.2, seed: 782, order: 5 },
  ];

  // Procedural speech-like phrase (6 formant-synthesized vowel syllables with natural intonation; not real words)
  // for instant auditioning without a mic. variant: another speaker (higher, deeper, other syllables).
  function generateDemoVoice(sr, variant) {
    sr = sr || (VFX.DSP && VFX.DSP.SR) || 44100;
    const spk = DEMO_SPEAKERS[Math.abs(Math.floor(Number(variant) || 0)) % DEMO_SPEAKERS.length];
    const dur = 2.8;
    const len = Math.round(sr * dur);
    const out = new Float32Array(len);
    const rand = (VFX.DSP && VFX.DSP.rng) ? VFX.DSP.rng(spk.seed) : Math.random;

    // 6 formant-synthesized syllables mimicking natural speech cadence & inflections
    const syllables = [
      { start: 0.10, end: 0.42, f0a: 135, f0b: 165, f1: 520, f2: 1450, f3: 2500, sibilant: false },
      { start: 0.46, end: 0.85, f0a: 160, f0b: 130, f1: 420, f2: 950,  f3: 2400, sibilant: true },
      { start: 1.02, end: 1.32, f0a: 145, f0b: 170, f1: 660, f2: 1720, f3: 2600, sibilant: false },
      { start: 1.36, end: 1.72, f0a: 155, f0b: 140, f1: 320, f2: 2150, f3: 2750, sibilant: true },
      { start: 1.85, end: 2.18, f0a: 150, f0b: 180, f1: 580, f2: 1320, f3: 2450, sibilant: false },
      { start: 2.22, end: 2.68, f0a: 165, f0b: 115, f1: 450, f2: 1050, f3: 2350, sibilant: false },
    ];

    let glottalPhase = 0;
    for (let s = 0; s < syllables.length; s++) {
      const slot = syllables[s];
      const src = syllables[(s + spk.order) % syllables.length];
      const syl = {
        start: slot.start, end: slot.end, sibilant: src.sibilant,
        f0a: src.f0a * spk.f0, f0b: src.f0b * spk.f0,
        f1: src.f1 * spk.formant, f2: src.f2 * spk.formant, f3: src.f3 * spk.formant,
      };
      const iStart = Math.round(syl.start * sr);
      const iEnd = Math.min(len, Math.round(syl.end * sr));
      const sLen = iEnd - iStart;

      // Two-pole resonators for F1, F2, F3
      const r1 = Math.exp((-Math.PI * 75) / sr);
      const r2 = Math.exp((-Math.PI * 110) / sr);
      const r3 = Math.exp((-Math.PI * 150) / sr);
      const c1 = 2 * r1 * Math.cos((2 * Math.PI * syl.f1) / sr);
      const c2 = 2 * r2 * Math.cos((2 * Math.PI * syl.f2) / sr);
      const c3 = 2 * r3 * Math.cos((2 * Math.PI * syl.f3) / sr);
      let y1a = 0, y1b = 0, y2a = 0, y2b = 0, y3a = 0, y3b = 0;

      for (let k = 0; k < sLen; k++) {
        const u = k / sLen;
        const env = Math.sin(Math.PI * Math.pow(u, 0.75));
        const f0 = syl.f0a + (syl.f0b - syl.f0a) * u + 2.5 * Math.sin(2 * Math.PI * 5.5 * (k / sr));
        glottalPhase += f0 / sr;
        const gp = glottalPhase - Math.floor(glottalPhase);
        // Rosenberg-style glottal pulse + aspiration
        const pulse = (gp < 0.4 ? Math.sin((Math.PI * gp) / 0.4) : -0.35 * Math.exp(-(gp - 0.4) * 8)) + (rand() * 2 - 1) * 0.04;

        const v1 = pulse * 0.04 + c1 * y1a - r1 * r1 * y1b; y1b = y1a; y1a = v1;
        const v2 = pulse * 0.03 + c2 * y2a - r2 * r2 * y2b; y2b = y2a; y2a = v2;
        const v3 = pulse * 0.015 + c3 * y3a - r3 * r3 * y3b; y3b = y3a; y3a = v3;

        let sample = (v1 + 0.75 * v2 + 0.35 * v3) * env * 0.65;
        if (syl.sibilant && u < 0.16) {
          sample += (rand() * 2 - 1) * Math.sin((Math.PI * u) / 0.16) * 0.14;
        }
        out[iStart + k] = Math.max(-0.9, Math.min(0.9, sample));
      }
    }
    return out;
  }

  VFX.Recorder = {
    create: createRecorder,
    decodeFile: decodeFile,
    decodeBufferToMono44k: decodeBufferToMono44k,
    listMicrophones: listMicrophones,
    generateDemoVoice: generateDemoVoice,
  };

  if (typeof module === 'object' && module.exports) {
    module.exports = VFX;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : window));
