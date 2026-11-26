(function (root) {
  'use strict';

  const VFX = (root.VFX = root.VFX || {});

  function defineScenes(SC, DSP) {
    SC.SCENES = [
      { id: 'airport-runway',   name: 'Airport Runway',   group: 'Travel & Transit' },
      { id: 'airport-terminal', name: 'Airport Terminal', group: 'Travel & Transit' },
      { id: 'airplane-cabin',   name: 'Airplane Cabin',   group: 'Travel & Transit' },
      { id: 'train',            name: 'Train Ride',       group: 'Travel & Transit' },
      { id: 'city-street',      name: 'City Street',      group: 'Urban & Indoors' },
      { id: 'cafe',             name: 'Busy Cafe',        group: 'Urban & Indoors' },
      { id: 'office',           name: 'Open Office',      group: 'Urban & Indoors' },
      { id: 'concert',          name: 'Live Concert',     group: 'Crowds & Events' },
      { id: 'party',            name: 'House Party',      group: 'Crowds & Events' },
      { id: 'stadium',          name: 'Stadium Crowd',    group: 'Crowds & Events' },
      { id: 'ocean',            name: 'Ocean Waves',      group: 'Nature & Weather' },
      { id: 'rain',             name: 'Steady Rain',      group: 'Nature & Weather' },
      { id: 'thunderstorm',     name: 'Thunderstorm',     group: 'Nature & Weather' },
      { id: 'wind',             name: 'Howling Wind',     group: 'Nature & Weather' },
      { id: 'forest',           name: 'Forest Breeze',    group: 'Nature & Weather' },
      { id: 'night',            name: 'Night Crickets',   group: 'Nature & Weather' },
      { id: 'campfire',         name: 'Campfire',         group: 'Nature & Weather' },
      { id: 'underwater',       name: 'Deep Underwater',  group: 'Sci-Fi & Special' },
      { id: 'command-center',   name: 'Command Center',   group: 'Sci-Fi & Special' },
      { id: 'spaceship',        name: 'Spaceship Bridge', group: 'Sci-Fi & Special' },
      { id: 'living-room-tv',   name: 'Living Room + TV', group: 'Home & Work' },
      { id: 'dog-barking',      name: 'Dog Barking',      group: 'Home & Work' },
      { id: 'fan',              name: 'Electric Fan',     group: 'Home & Work' },
      { id: 'vacuum',           name: 'Vacuum Cleaner',   group: 'Home & Work' },
      { id: 'keyboard-typing',  name: 'Keyboard Typing',  group: 'Home & Work' },
      { id: 'phone-ringing',    name: 'Phone Ringing',    group: 'Home & Work' },
      { id: 'construction',     name: 'Construction Site', group: 'Urban & Indoors' },
      { id: 'siren',            name: 'Passing Siren',    group: 'Urban & Indoors' },
      { id: 'airport-taxiway',  name: 'Airport Taxiway',  group: 'Travel & Transit' },
      { id: 'helicopter',       name: 'Helicopter Overhead', group: 'Travel & Transit' },
      { id: 'hospital-room',    name: 'Hospital Room',    group: 'Hospital & Care' },
      { id: 'hospital-hallway', name: 'Hospital Hallway', group: 'Hospital & Care' },
      { id: 'heart-monitor',    name: 'Heart Monitor',    group: 'Hospital & Care' },
      { id: 'crowd-chatter',    name: 'Crowd Chatter',    group: 'Crowds & Events' },
      { id: 'restaurant',       name: 'Busy Restaurant',  group: 'Urban & Indoors' },
      { id: 'clock-ticking',    name: 'Clock Ticking',    group: 'Home & Work' },
      { id: 'subway-station',   name: 'Subway Station',   group: 'Travel & Transit' },
      { id: 'subway-car',       name: 'Subway Car',       group: 'Travel & Transit' },
      { id: 'supermarket',      name: 'Supermarket',      group: 'Urban & Indoors' },
      { id: 'library',          name: 'Quiet Library',    group: 'Urban & Indoors' },
      { id: 'classroom',        name: 'School Classroom', group: 'Urban & Indoors' },
      { id: 'gym',              name: 'Fitness Gym',      group: 'Urban & Indoors' },
      { id: 'bowling-alley',    name: 'Bowling Alley',    group: 'Crowds & Events' },
      { id: 'arcade',           name: 'Retro Arcade',     group: 'Crowds & Events' },
      { id: 'casino',           name: 'Casino Floor',     group: 'Crowds & Events' },
      { id: 'barbershop',       name: 'Barbershop',       group: 'Home & Work' },
      { id: 'laundromat',       name: 'Laundromat',       group: 'Home & Work' },
      { id: 'workshop',         name: 'Woodshop & Garage', group: 'Home & Work' },
      { id: 'server-room',      name: 'Server Room',      group: 'Home & Work' },
      { id: 'elevator',         name: 'Elevator Ride',    group: 'Travel & Transit' },
      { id: 'submarine',        name: 'Submarine Hull',   group: 'Sci-Fi & Special' },
      { id: 'harbor',           name: 'Harbor & Docks',   group: 'Travel & Transit' },
      { id: 'waterfall',        name: 'Roaring Waterfall', group: 'Nature & Weather' },
      { id: 'river-stream',     name: 'Babbling Brook',   group: 'Nature & Weather' },
      { id: 'blizzard',         name: 'Arctic Blizzard',  group: 'Nature & Weather' },
      { id: 'jungle',           name: 'Tropical Jungle',  group: 'Nature & Weather' },
      { id: 'swamp',            name: 'Cypress Swamp',    group: 'Nature & Weather' },
      { id: 'volcano',          name: 'Volcano Crater',   group: 'Nature & Weather' },
      { id: 'cave-drips',       name: 'Dripping Cavern',  group: 'Nature & Weather' },
      { id: 'fireplace',        name: 'Cozy Fireplace',   group: 'Home & Work' },
      { id: 'kitchen-cooking',  name: 'Busy Kitchen',     group: 'Home & Work' },
      { id: 'washing-machine',  name: 'Washing Machine',  group: 'Home & Work' },
      { id: 'shower',           name: 'Running Shower',   group: 'Home & Work' },
      { id: 'lawnmower',        name: 'Lawnmower Outside', group: 'Home & Work' },
      { id: 'chainsaw',         name: 'Chainsaw Cutting', group: 'Home & Work' },
      { id: 'church-bells',     name: 'Church Bells',     group: 'Urban & Indoors' },
      { id: 'carnival',         name: 'Carnival Midway',  group: 'Crowds & Events' },
      { id: 'haunted-house',    name: 'Haunted House',    group: 'Sci-Fi & Special' },
      // lowCut: how low the background level stage may cut (engine.js levelBed; 50 Hz otherwise), for sounds made
      // of low tones. controls: the settings the sound has besides its level (SC.CONTROLS keys)
      { id: 'plant-room',       name: 'Industrial Plant + Respirator', group: 'Industrial & Plant', lowCut: 30, controls: ['busy', 'alarm', 'breath'] },
      { id: 'pump-drone',       name: 'Distant Pump Drone', group: 'Industrial & Plant', lowCut: 30 },
      { id: 'process-sounds',   name: 'Clanks, Valves & Alarm', group: 'Industrial & Plant', controls: ['busy', 'alarm'] },
      { id: 'respirator',       name: 'Respirator Breathing', group: 'Industrial & Plant', controls: ['breath'] },
      { id: 'fan-hum',          name: 'Fan & Mains Hum',  group: 'Industrial & Plant' },
      { id: 'hvac-roar',        name: 'HVAC Roar',        group: 'Industrial & Plant' },
      { id: 'alert-tones',      name: 'Emergency Alert Tones', group: 'Radio & Alerts', controls: ['repeat'] },
      { id: 'weather-radio',    name: 'Weather Radio',    group: 'Radio & Alerts', controls: ['alarm'] },
      { id: 'dispatch-chatter', name: 'Dispatch Chatter (Bleeding In)', group: 'Radio & Alerts', controls: ['calls'] },
    ];

    SC.STINGERS = [
      { id: 'squelch',        name: 'Radio Squelch' },
      { id: 'roger',          name: 'Roger Beep' },
      { id: 'quindar-in',     name: 'Quindar Intro (NASA)' },
      { id: 'quindar-out',    name: 'Quindar Outro (NASA)' },
      { id: 'pa-chime',       name: 'Airport PA Chime' },
      { id: 'cabin-chime',    name: 'Cabin Ding-Dong' },
      { id: 'news-sting',     name: 'Breaking News Sting' },
      { id: 'phone-pickup',   name: 'Phone Pickup' },
      { id: 'phone-hangup',   name: 'Phone Hangup' },
      { id: 'trailer-boom',   name: 'Trailer Boom' },
      { id: 'tv-static',      name: 'TV Static Burst' },
      { id: 'sci-fi-bleep',   name: 'Sci-Fi Telemetry' },
      { id: 'boing',          name: 'Cartoon Boing' },
      { id: 'slide-whistle',  name: 'Slide Whistle' },
      { id: 'rimshot',        name: 'Comedy Rimshot' },
      { id: 'air-horn',       name: 'Air Horn' },
      { id: 'record-scratch', name: 'Record Scratch' },
      { id: 'applause',       name: 'Applause Burst' },
      { id: 'censor-beep',    name: 'Censor Beep' },
      { id: 'flatline',       name: 'Monitor Flatline' },
      { id: 'sonar-ping',     name: 'Sonar Ping' },
      { id: 'gavel-bang',     name: 'Courtroom Gavel' },
      { id: 'cash-register',  name: 'Cash Register' },
      { id: 'camera-shutter', name: 'Camera Shutter' },
      { id: 'doorbell',       name: 'Two-Tone Doorbell' },
      { id: 'elevator-ding',  name: 'Elevator Bell' },
      { id: 'boxing-bell',    name: 'Boxing Ring Bell' },
      { id: 'referee-whistle', name: 'Referee Whistle' },
      { id: 'laser-zap',      name: 'Sci-Fi Laser Zap' },
      { id: 'power-down',     name: 'Power Down' },
      { id: 'sad-trombone',   name: 'Sad Trombone' },
      { id: 'magic-chime',    name: 'Magic Chime' },
    ];

    SC.NOISES = ['static', 'crackle', 'hum', 'hiss'];

    // Settings a background sound can have besides its level; a scene lists the ones it has in `controls`. The app
    // shows them under the sound (one setting per sound slot, presets.js VFX.SOUND_SLOTS) and passes them to
    // renderScene as `opts` ({ busy: 20, ... }).
    SC.CONTROLS = [
      { key: 'busy', label: 'Events a minute', help: 'About how many clanks and valves a minute, at random times.', min: 2, max: 40, step: 1, default: 15, unit: '/min' },
      { key: 'alarm', label: 'Alarm every', help: 'About how often the alarm or warning tone sounds, give or take; 0 turns it off.', min: 0, max: 180, step: 5, default: 50, unit: 's', zero: 'Off' },
      { key: 'breath', label: 'Breaths a minute', help: 'How fast the breathing goes.', min: 6, max: 30, step: 1, default: 13, unit: '/min' },
      { key: 'repeat', label: 'Alert every', help: 'About how often the whole alert comes round again; 0 plays it once, with its end bursts at the end.', min: 0, max: 180, step: 5, default: 0, unit: 's', zero: 'Once' },
      { key: 'calls', label: 'Calls a minute', help: 'About how many radio calls a minute, at random times.', min: 2, max: 30, step: 1, default: 10, unit: '/min' },
    ];

    // A setting from opts, kept within its range; its default when opts has none
    function control(opts, key) {
      for (let i = 0; i < SC.CONTROLS.length; i++) {
        const c = SC.CONTROLS[i];
        if (c.key !== key) continue;
        const v = opts && opts[key] !== undefined && opts[key] !== null ? Number(opts[key]) : c.default;
        return Number.isFinite(v) ? Math.max(c.min, Math.min(c.max, v)) : c.default;
      }
      return undefined;
    }

    function hashId(str) {
      let h = 2166136261 >>> 0;
      const s = String(str || '');
      for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 16777619) >>> 0;
      }
      return h >>> 0;
    }

    // Simple biquad filter helper (in-place or out)
    function makeBiquad(type, freq, sr, Q) {
      Q = Q || 0.707;
      const w0 = (2 * Math.PI * Math.max(10, Math.min(sr * 0.48, freq))) / sr;
      const cosw = Math.cos(w0);
      const sinw = Math.sin(w0);
      const alpha = sinw / (2 * Q);
      let b0 = 1, b1 = 0, b2 = 0, a0 = 1, a1 = 0, a2 = 0;
      if (type === 'lp') {
        b0 = (1 - cosw) * 0.5;
        b1 = 1 - cosw;
        b2 = (1 - cosw) * 0.5;
        a0 = 1 + alpha;
        a1 = -2 * cosw;
        a2 = 1 - alpha;
      } else if (type === 'hp') {
        b0 = (1 + cosw) * 0.5;
        b1 = -(1 + cosw);
        b2 = (1 + cosw) * 0.5;
        a0 = 1 + alpha;
        a1 = -2 * cosw;
        a2 = 1 - alpha;
      } else if (type === 'bp') {
        b0 = alpha;
        b1 = 0;
        b2 = -alpha;
        a0 = 1 + alpha;
        a1 = -2 * cosw;
        a2 = 1 - alpha;
      }
      const nb0 = b0 / a0, nb1 = b1 / a0, nb2 = b2 / a0;
      const na1 = a1 / a0, na2 = a2 / a0;
      let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
      return function step(x) {
        const y = nb0 * x + nb1 * x1 + nb2 * x2 - na1 * y1 - na2 * y2;
        x2 = x1; x1 = x;
        y2 = y1; y1 = y;
        return y;
      };
    }

    // Pink noise state generator (Paul Kellet's 3-pole approximation)
    function makePink(rand) {
      let b0 = 0, b1 = 0, b2 = 0;
      return function () {
        const w = rand() * 2 - 1;
        b0 = 0.99765 * b0 + w * 0.0990460;
        b1 = 0.96300 * b1 + w * 0.2965164;
        b2 = 0.57000 * b2 + w * 1.0526913;
        return (b0 + b1 + b2 + w * 0.1848) * 0.22;
      };
    }

    function addPan(L, R, idx, sample, pan) {
      const gL = Math.sqrt(0.5 * (1 - pan));
      const gR = Math.sqrt(0.5 * (1 + pan));
      L[idx] += sample * gL;
      R[idx] += sample * gR;
    }

    // Normalize stereo scene to target RMS ~0.12 and peak <= 0.88
    function normalizeScene(L, R, targetRms) {
      targetRms = targetRms || 0.12;
      const len = L.length;
      if (len === 0) return [L, R];
      let sumSq = 0;
      let peak = 0;
      for (let i = 0; i < len; i++) {
        const l = L[i], r = R[i];
        sumSq += l * l + r * r;
        const al = Math.abs(l), ar = Math.abs(r);
        if (al > peak) peak = al;
        if (ar > peak) peak = ar;
      }
      const rms = Math.sqrt(sumSq / (2 * len));
      if (rms < 1e-7) return [L, R];
      let gain = targetRms / rms;
      if (peak * gain > 0.88) {
        gain = 0.88 / peak;
      }
      for (let i = 0; i < len; i++) {
        L[i] *= gain;
        R[i] *= gain;
      }
      return [L, R];
    }

    // Normalize mono buffer to target peak and optional target RMS
    function normalizeMono(buf, maxPeak, targetRms) {
      maxPeak = maxPeak || 0.85;
      const len = buf.length;
      if (len === 0) return buf;
      let sumSq = 0;
      let peak = 0;
      for (let i = 0; i < len; i++) {
        const v = buf[i];
        sumSq += v * v;
        const a = Math.abs(v);
        if (a > peak) peak = a;
      }
      if (peak < 1e-7) return buf;
      let gain = maxPeak / peak;
      if (targetRms) {
        const rms = Math.sqrt(sumSq / len);
        if (rms > 1e-7) {
          gain = Math.min(gain, targetRms / rms);
        }
      }
      for (let i = 0; i < len; i++) buf[i] *= gain;
      return buf;
    }

    // Helper: scatter formant-filtered murmur/chatter syllables for crowd/cafe/terminal/office scenes
    function addMurmur(L, R, sr, rand, density, brightness, level) {
      const len = L.length;
      const dur = len / sr;
      const twoPi = 2 * Math.PI;
      // Continuous soft diffuse babble bed so individual voices blend into a room crowd
      const bedL = makeBiquad('bp', 520 * brightness, sr, 0.75);
      const bedR = makeBiquad('bp', 560 * brightness, sr, 0.75);
      const hiBedL = makeBiquad('bp', 1350 * brightness, sr, 1.1);
      const hiBedR = makeBiquad('bp', 1420 * brightness, sr, 1.1);
      const bedAmp = level * Math.min(0.35, density * 0.012);
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        const modL = 0.65 + 0.35 * Math.sin(twoPi * 1.9 * t + 0.5 * Math.sin(twoPi * 0.43 * t));
        const modR = 0.65 + 0.35 * Math.sin(twoPi * 2.1 * t + 1.3 + 0.5 * Math.sin(twoPi * 0.37 * t));
        const nL = rand() * 2 - 1;
        const nR = rand() * 2 - 1;
        L[i] += (bedL(nL) * 0.75 + hiBedL(nL) * 0.45) * modL * bedAmp;
        R[i] += (bedR(nR) * 0.75 + hiBedR(nR) * 0.45) * modR * bedAmp;
      }

      const count = Math.max(4, Math.round(dur * density));
      for (let c = 0; c < count; c++) {
        const start = Math.floor(rand() * Math.max(1, len - Math.round(0.35 * sr)));
        const segLen = Math.min(len - start, Math.round((0.09 + rand() * 0.22) * sr));
        const f0 = (95 + rand() * 145) * brightness;
        const f0Slope = (rand() - 0.48) * 0.22;
        const f1 = (360 + rand() * 380) * brightness;
        const f2 = (980 + rand() * 1050) * brightness;
        const f3 = (2100 + rand() * 800) * brightness;
        const pan = (rand() * 1.6) - 0.8;
        const bp1 = makeBiquad('bp', f1, sr, 2.1);
        const bp2 = makeBiquad('bp', f2, sr, 2.4);
        const bp3 = makeBiquad('bp', f3, sr, 2.8);
        const lp = makeBiquad('lp', 2400 * brightness, sr, 0.7);
        const amp = level * (0.35 + rand() * 0.45);
        let ph = rand() * twoPi;
        for (let i = 0; i < segLen; i++) {
          const u = i / segLen;
          const env = Math.sin(Math.PI * u) * (0.75 + 0.25 * Math.sin(Math.PI * 3 * u));
          const curF0 = f0 * (1 + f0Slope * (u - 0.5));
          ph += (twoPi * curF0) / sr;
          // Rich glottal pulse train + aspiration breath so formants are excited naturally (no sine owl hoots)
          const saw = Math.sin(ph) + 0.65 * Math.sin(2 * ph) + 0.45 * Math.sin(3 * ph) + 0.3 * Math.sin(4 * ph) + 0.2 * Math.sin(5 * ph) + 0.12 * Math.sin(6 * ph);
          const exc = saw * 0.45 + (rand() * 2 - 1) * 0.55;
          const v = lp(bp1(exc) * 0.85 + bp2(exc) * 0.55 + bp3(exc) * 0.22) * env * amp;
          addPan(L, R, start + i, v, pan);
        }
      }
    }

    // Helper: place a mono source in a small room: panned direct sound + a few early reflections
    function placeInRoom(L, R, mono, pan, sr, wet) {
      const taps = [[0.017, 0.35, -1], [0.029, 0.28, 1], [0.047, 0.2, -1], [0.071, 0.12, 1]];
      const len = L.length;
      for (let i = 0; i < len; i++) {
        const v = mono[i];
        if (v === 0) continue;
        addPan(L, R, i, v, pan);
        for (let k = 0; k < taps.length; k++) {
          const j = i + Math.round(taps[k][0] * sr);
          if (j < len) addPan(L, R, j, v * taps[k][1] * wet, Math.max(-1, Math.min(1, -pan * 0.5 + taps[k][2] * 0.4)));
        }
      }
    }

    // Run a mono buffer through a filter in place
    function filterInPlace(buf, step) {
      for (let i = 0; i < buf.length; i++) buf[i] = step(buf[i]);
      return buf;
    }

    // Bedside patient monitor: one short beep per heartbeat (bpm with natural beat-to-beat variation),
    // a near-sine tone with a soft attack, added into `mono` (run it through a small-speaker filter after)
    function addMonitorBeeps(mono, sr, rand, bpm, freq, level, startSec) {
      const len = mono.length;
      const beepLen = 0.11;
      const n = Math.round(beepLen * sr);
      let t = startSec;
      while (t < len / sr) {
        const at = Math.round(t * sr);
        let ph = 0;
        for (let k = 0; k < n && at + k < len; k++) {
          const u = k / sr;
          const env = Math.min(1, u / 0.004) * Math.min(1, (beepLen - u) / 0.012);
          ph += (2 * Math.PI * freq) / sr;
          mono[at + k] += (Math.sin(ph) + 0.18 * Math.sin(2 * ph) + 0.06 * Math.sin(3 * ph)) * env * level;
        }
        t += (60 / bpm) * (1 + (rand() - 0.5) * 0.05);
      }
    }

    // Ventilator: a breath every ~4.3 s: rising airflow hiss (inhale) that cuts off, a valve click, then a
    // softer falling exhale hiss; added into `mono`
    function addVentilator(mono, sr, rand, level) {
      const len = mono.length;
      const bpIn = makeBiquad('bp', 1700, sr, 0.6);
      const lpIn = makeBiquad('lp', 4200, sr, 0.7);
      const bpOut = makeBiquad('bp', 900, sr, 0.7);
      const cycle = 4.3;
      const offset = rand() * cycle;
      for (let i = 0; i < len; i++) {
        const c = (i / sr + offset) % cycle;
        let inh = 0;
        let exh = 0;
        if (c < 1.3) {
          const r = Math.sin(0.5 * Math.PI * Math.min(1, c / 1.3));
          inh = r * r * (c > 1.18 ? (1.3 - c) / 0.12 : 1);
        } else if (c < 3.4) {
          exh = Math.exp(-(c - 1.3) * 1.6) * Math.min(1, (c - 1.3) / 0.08);
        }
        const w = rand() * 2 - 1;
        mono[i] += (lpIn(bpIn(w)) * inh * 0.9 + bpOut(w) * exh * 0.45) * level;
      }
      for (let t = (cycle - offset) % cycle; t < len / sr; t += cycle) {
        const at = Math.round(t * sr);
        const bp = makeBiquad('bp', 2600, sr, 3);
        for (let k = 0; k < 500 && at + k < len; k++) mono[at + k] += bp(rand() * 2 - 1) * Math.exp((-k / sr) * 220) * level * 0.9;
      }
    }

    // Someone walking past on a hard floor: heel thump + sole click about twice a second, loudest when
    // closest, moving across the stereo field
    function addWalker(L, R, sr, rand, startSec, durSec, level, panFrom, panTo) {
      const len = L.length;
      const stepT = 0.5 + rand() * 0.08;
      for (let t = startSec; t < startSec + durSec && t < len / sr; t += stepT * (1 + (rand() - 0.5) * 0.06)) {
        const u = (t - startSec) / durSec;
        const prox = Math.sin(Math.PI * Math.max(0, Math.min(1, u)));
        const pan = panFrom + (panTo - panFrom) * u;
        const at = Math.round(t * sr);
        const thump = makeBiquad('lp', 260, sr, 0.9);
        const click = makeBiquad('bp', 2400 + rand() * 900, sr, 1.4);
        const amp = level * (0.25 + 0.75 * prox) * (0.8 + rand() * 0.4);
        const n = Math.round(0.07 * sr);
        for (let j = 0; j < n && at + j < len; j++) {
          const s = j / sr;
          const w = rand() * 2 - 1;
          const v = thump(w) * Math.exp(-s * 55) * 1.6 + click(w) * Math.exp(-s * 160) * 0.7;
          addPan(L, R, at + j, v * amp, pan);
        }
      }
    }

    // A rolling cart going past over ~5 s: wheel rumble and a rattling tray
    function addCart(L, R, sr, rand, startSec, level) {
      const len = L.length;
      const rum = makeBiquad('lp', 180, sr, 0.9);
      const rat = makeBiquad('bp', 1900, sr, 2.5);
      const a = Math.round(startSec * sr);
      const n = Math.round(5 * sr);
      const dir = rand() < 0.5 ? 1 : -1;
      for (let j = 0; j < n && a + j < len; j++) {
        const u = j / n;
        const prox = Math.pow(Math.sin(Math.PI * u), 1.5);
        const w = rand() * 2 - 1;
        const hit = rand() < 0.012 ? (rand() * 2 - 1) * 4 : 0;
        const v = (rum(w) * 1.2 * (0.8 + 0.2 * Math.sin((2 * Math.PI * 7 * j) / sr)) + rat(hit + w * 0.1) * 0.8) * prox * level;
        addPan(L, R, a + j, v, dir * (-0.8 + 1.6 * u));
      }
    }

    // Bell-like tone (struck partials, each decaying at its own rate), added into `mono`
    function addBell(mono, sr, atSec, freq, durSec, level) {
      const partials = [[1, 1, 1.0], [2.0, 0.45, 1.6], [2.76, 0.3, 2.3], [5.4, 0.12, 3.4]];
      const at = Math.round(atSec * sr);
      const n = Math.round(durSec * sr);
      for (let k = 0; k < n && at + k < mono.length; k++) {
        const t = k / sr;
        let v = 0;
        for (let p = 0; p < partials.length; p++) {
          v += Math.sin(2 * Math.PI * freq * partials[p][0] * t) * partials[p][1] * Math.exp((-t * partials[p][2] * 3) / durSec);
        }
        mono[at + k] += v * Math.min(1, t / 0.003) * level;
      }
    }

    // ---------------------------------------------------------------------------------------------
    // Industrial plant layers: a distant pump drone, process sounds (metal clanks, valves, now and then a distant
    // alarm), respirator breathing, fan / mains hum and HVAC roar. Each adds into L / R at `level` and takes its
    // noise and events from generators seeded from `rand` up front, so a longer render begins with the same sounds
    // as a shorter one. The plant-room scene mixes all five.
    // ---------------------------------------------------------------------------------------------

    // A new random generator, seeded from `rand`
    function subRand(rand) {
      return DSP.rng(1 + Math.floor(rand() * 4294967294));
    }

    // Smooth random wander in [-1, 1]: a new random target every 1 / rate seconds, eased in between
    function makeWander(rand, sr, rate) {
      const step = Math.max(1, Math.round(sr / rate));
      let a = rand() * 2 - 1;
      let b = rand() * 2 - 1;
      let k = 0;
      return function () {
        if (k >= step) {
          a = b;
          b = rand() * 2 - 1;
          k = 0;
        }
        const u = k++ / step;
        return a + (b - a) * u * u * (3 - 2 * u);
      };
    }

    // Reverb of a big hall, for sounds far off: a mono send through three allpass diffusers into an 8-line feedback
    // delay network (Hadamard mixing; a low-pass in every line, so the highs die first), added to L / R
    function addHall(L, R, send, sr, rt60, dampHz, gain) {
      const len = L.length;
      const ms = [43.1, 50.3, 57.7, 64.9, 72.1, 79.9, 88.3, 97.1];
      const N = ms.length;
      const lines = [];
      const size = new Int32Array(N);
      const pos = new Int32Array(N);
      const fb = new Float64Array(N);
      const lp = new Float64Array(N);
      const v = new Float64Array(N);
      for (let j = 0; j < N; j++) {
        size[j] = Math.max(1, Math.round((ms[j] / 1000) * sr));
        lines.push(new Float64Array(size[j]));
        fb[j] = Math.pow(10, (-3 * size[j]) / (rt60 * sr)) / Math.sqrt(N); // with the Hadamard mix's scaling
      }
      const damp = Math.exp((-2 * Math.PI * dampHz) / sr);
      const apLen = [0.0047, 0.0113, 0.0171].map(function (s) { return Math.max(1, Math.round(s * sr)); });
      const apBuf = apLen.map(function (n) { return new Float64Array(n); });
      const apPos = new Int32Array(apLen.length);
      for (let i = 0; i < len; i++) {
        let x = send[i];
        for (let q = 0; q < apLen.length; q++) {
          const buf = apBuf[q];
          const old = buf[apPos[q]];
          const w = x + 0.6 * old;
          buf[apPos[q]] = w;
          x = old - 0.6 * w;
          if (++apPos[q] >= apLen[q]) apPos[q] = 0;
        }
        for (let j = 0; j < N; j++) v[j] = lines[j][pos[j]];
        L[i] += (v[0] - v[3] + v[5] - v[6]) * gain;
        R[i] += (v[1] - v[2] + v[4] - v[7]) * gain;
        for (let h = 1; h < N; h <<= 1) {
          for (let s = 0; s < N; s += h << 1) {
            for (let k = s; k < s + h; k++) {
              const a = v[k];
              const b = v[k + h];
              v[k] = a + b;
              v[k + h] = a - b;
            }
          }
        }
        for (let j = 0; j < N; j++) {
          const y = v[j] * fb[j] + ((j & 1) ? -x : x);
          lp[j] = y + damp * (lp[j] - y);
          lines[j][pos[j]] = lp[j];
          if (++pos[j] >= size[j]) pos[j] = 0;
        }
      }
    }

    // Distant pump / motor drone, 40-80 Hz: the motor's tone (twice the shaft rate, 44-52 Hz) from two units a
    // fraction of a hertz apart, so it beats slowly and moves between the speakers; the impeller's vane-pass tone
    // at 1.5x; a slight throb at the shaft rate; a rumble band; faint 2nd / 3rd harmonics, which small speakers can
    // still play
    function addPumpDrone(L, R, sr, rand, level) {
      const len = L.length;
      const twoPi = 2 * Math.PI;
      const nrand = subRand(rand);
      const f0 = 44 + rand() * 8;
      const f1 = f0 * (1.006 + rand() * 0.008);
      const throbDepth = 0.12 + rand() * 0.08;
      const phA = rand() * twoPi;
      const phB = rand() * twoPi;
      const load = makeWander(rand, sr, 0.05);
      const swell = makeWander(rand, sr, 0.11);
      const pinkL = makePink(nrand);
      const pinkR = makePink(nrand);
      const rumble = function () {
        return [makeBiquad('hp', 40, sr, 0.707), makeBiquad('hp', 40, sr, 0.707), makeBiquad('lp', 80, sr, 0.707), makeBiquad('lp', 80, sr, 0.707)];
      };
      const rumL = rumble();
      const rumR = rumble();
      let pa = rand();
      let pb = rand();
      let pv = rand();
      let ps = rand();
      for (let i = 0; i < len; i++) {
        const d = (1 + 0.004 * load()) / sr;
        pa += f0 * d;
        pb += f1 * d;
        pv += 1.5 * f0 * d;
        ps += 0.5 * f0 * d;
        if (pa >= 1) pa -= 1;
        if (pb >= 1) pb -= 1;
        if (pv >= 1) pv -= 1;
        if (ps >= 1) ps -= 1;
        const a = twoPi * pa;
        const b = twoPi * pb;
        const throb = 1 + throbDepth * Math.sin(twoPi * ps);
        const unitA = (Math.sin(a) + 0.16 * Math.sin(2 * a + phA) + 0.06 * Math.sin(3 * a + phB)) * throb;
        const unitB = (Math.sin(b) + 0.16 * Math.sin(2 * b + phB) + 0.06 * Math.sin(3 * b + phA)) * throb;
        const vane = 0.42 * Math.sin(twoPi * pv);
        const g = (1 + 0.12 * swell()) * level;
        const rl = rumL[3](rumL[2](rumL[1](rumL[0](pinkL()))));
        const rr = rumR[3](rumR[2](rumR[1](rumR[0](pinkR()))));
        L[i] += ((unitA * 0.65 + unitB * 0.35 + vane) * 0.5 + rl * 2.0) * g;
        R[i] += ((unitA * 0.35 + unitB * 0.65 + vane) * 0.5 + rr * 2.0) * g;
      }
    }

    // Fan and mains hum: the 60 Hz mains family (120 Hz strongest, as motors and transformers hum) under the fan's
    // blade-pass tone (blades x shaft rate, 72-108 Hz) and its harmonics, which wobbles a little at the shaft rate
    // and drifts with the fan's speed; some air underneath. Each channel hears every tone at its own level and
    // phase (room modes), so the hum fills the room instead of sitting in the middle
    function addFanHum(L, R, sr, rand, level) {
      const len = L.length;
      const twoPi = 2 * Math.PI;
      const nrand = subRand(rand);
      const blades = 4 + Math.floor(rand() * 4);
      const bpf = 72 + rand() * 36;
      // per partial: cos / sin weights for the left and right channels (level x room weight, at a random phase)
      const weights = function (amps) {
        const w = new Float64Array(amps.length * 4);
        for (let k = 0; k < amps.length; k++) {
          const pl = rand() * twoPi;
          const pr = pl + (rand() - 0.5) * 2.5;
          const al = amps[k] * (0.6 + rand() * 0.4);
          const ar = amps[k] * (0.6 + rand() * 0.4);
          w[4 * k] = al * Math.cos(pl);
          w[4 * k + 1] = al * Math.sin(pl);
          w[4 * k + 2] = ar * Math.cos(pr);
          w[4 * k + 3] = ar * Math.sin(pr);
        }
        return w;
      };
      const mains = weights([0.45, 0.55, 0.18, 0.14, 0.06, 0.04]); // 60, 120 ... 360 Hz
      const blade = weights([1, 0.45, 0.24, 0.12, 0.06]);
      const drift = makeWander(rand, sr, 0.12);
      const gust = makeWander(rand, sr, 0.7);
      const wobble = 0.05 + rand() * 0.05;
      const pinkL = makePink(nrand);
      const pinkR = makePink(nrand);
      const airL = makeBiquad('lp', 240, sr, 0.7);
      const airR = makeBiquad('lp', 260, sr, 0.7);
      const toneL = makeBiquad('bp', bpf, sr, 16);
      const toneR = makeBiquad('bp', bpf, sr, 16);
      const wm = (twoPi * 60) / sr;
      const cw = Math.cos(wm);
      const sw = Math.sin(wm);
      let mc = 1;
      let ms = 0;
      let pb = rand();
      let ps = rand();
      for (let i = 0; i < len; i++) {
        // 60 Hz by rotation (renormalised now and then, so it keeps its size)
        const nc = mc * cw - ms * sw;
        ms = ms * cw + mc * sw;
        mc = nc;
        if ((i & 1023) === 0) {
          const nrm = 1 / Math.sqrt(mc * mc + ms * ms);
          mc *= nrm;
          ms *= nrm;
        }
        let ml = 0;
        let mr = 0;
        let ck = mc;
        let sk = ms;
        for (let k = 0; k < 6; k++) {
          ml += mains[4 * k] * ck + mains[4 * k + 1] * sk;
          mr += mains[4 * k + 2] * ck + mains[4 * k + 3] * sk;
          const c2 = ck * mc - sk * ms;
          sk = sk * mc + ck * ms;
          ck = c2;
        }
        const f = bpf * (1 + 0.005 * drift());
        pb += f / sr;
        ps += f / blades / sr;
        if (pb >= 1) pb -= 1;
        if (ps >= 1) ps -= 1;
        const c1 = Math.cos(twoPi * pb);
        const s1 = Math.sin(twoPi * pb);
        let bl = 0;
        let br = 0;
        ck = c1;
        sk = s1;
        for (let k = 0; k < 5; k++) {
          bl += blade[4 * k] * ck + blade[4 * k + 1] * sk;
          br += blade[4 * k + 2] * ck + blade[4 * k + 3] * sk;
          const c2 = ck * c1 - sk * s1;
          sk = sk * c1 + ck * s1;
          ck = c2;
        }
        const wob = 1 + wobble * Math.sin(twoPi * ps) + 0.1 * gust();
        const nl = pinkL();
        const nr = pinkR();
        L[i] += (ml + bl * wob + toneL(nl) * 1.0 + airL(nl) * 0.3) * level;
        R[i] += (mr + br * wob + toneR(nr) * 1.0 + airR(nr) * 0.3) * level;
      }
    }

    // HVAC / fan roar: pink noise with its energy between 60 and 500 Hz (a duct resonance in there too), a thin
    // grille hiss above it for air, slow turbulence and surges. The channels share part of the noise and differ in
    // the rest, so it is wide without a hole in the middle
    function addHvacRoar(L, R, sr, rand, level) {
      const len = L.length;
      const nrand = subRand(rand);
      const pinkC = makePink(nrand);
      const pinkL = makePink(nrand);
      const pinkR = makePink(nrand);
      const duct = 130 + rand() * 70;
      const shape = function () {
        return [makeBiquad('hp', 60, sr, 0.707), makeBiquad('hp', 60, sr, 0.707), makeBiquad('lp', 500, sr, 0.6),
          makeBiquad('lp', 620, sr, 0.707), makeBiquad('bp', duct, sr, 1.1), makeBiquad('hp', 2200, sr, 0.707)];
      };
      const fl = shape();
      const fr = shape();
      const surge = makeWander(rand, sr, 0.06);
      const turbL = makeWander(rand, sr, 0.45);
      const turbR = makeWander(rand, sr, 0.37);
      for (let i = 0; i < len; i++) {
        const c = pinkC();
        const xl = 0.6 * c + 0.8 * pinkL();
        const xr = 0.6 * c + 0.8 * pinkR();
        const s = (1 + 0.07 * surge()) * level;
        const hl = fl[1](fl[0](xl));
        const hr = fr[1](fr[0](xr));
        L[i] += (fl[3](fl[2](hl)) + fl[4](hl) * 0.5 + fl[5](xl) * 0.06) * s * (1 + 0.09 * turbL());
        R[i] += (fr[3](fr[2](hr)) + fr[4](hr) * 0.5 + fr[5](xr) * 0.06) * s * (1 + 0.09 * turbR());
      }
    }

    // Breathing through a respirator, close to the listener (dry, near the centre): air noise kept to 400 Hz - 2 kHz,
    // swelling with each breath (opts.breath breaths a minute, 13 unless set). Inhale: a brighter hiss drawn through
    // the cartridges; exhale: the valve opens with a soft pop and the air comes out lower, the flap fluttering a
    // little. Every breath differs a little in length and depth, and every so often one is deeper.
    function addRespirator(L, R, sr, rand, level, pan, opts) {
      const len = L.length;
      const nrand = subRand(rand);
      const period = 60 / control(opts, 'breath');
      const inhaleTone = makeBiquad('bp', 1150 + rand() * 300, sr, 0.8);
      const exhaleTone = makeBiquad('lp', 900 + rand() * 150, sr, 0.8);
      const popTone = makeBiquad('bp', 560, sr, 1.4);
      const flutterHz = 24 + rand() * 12;
      const breaths = [];
      let t0 = 0.03 + rand() * 0.15;
      for (let n = 0; t0 < len / sr; n++) {
        const deep = n > 2 && rand() < 0.12;
        const p = period * (0.93 + rand() * 0.14) * (deep ? 1.25 : 1);
        const ti = p * (0.35 + rand() * 0.05);
        const turn = p * (0.04 + rand() * 0.04);
        breaths.push({
          at: t0,
          ti: ti,
          ex: t0 + ti + turn,
          te: p * (0.4 + rand() * 0.06),
          a: (0.85 + rand() * 0.25) * (deep ? 1.3 : 1),
          b: 0.75 + rand() * 0.3,
        });
        t0 += p;
      }
      const band = function () {
        return [makeBiquad('hp', 400, sr, 0.707), makeBiquad('hp', 400, sr, 0.707), makeBiquad('lp', 2000, sr, 0.707),
          makeBiquad('lp', 2000, sr, 0.707)];
      };
      const bandL = band();
      const bandR = band();
      const gL = Math.sqrt(1 - pan) * level;
      const gR = Math.sqrt(1 + pan) * level;
      let b = 0;
      let flut = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        while (b + 1 < breaths.length && t >= breaths[b + 1].at) b++;
        const br = breaths[b];
        let inh = 0;
        let exh = 0;
        let pop = 0;
        const u = t - br.at;
        if (u >= 0 && u < br.ti) {
          const flow = Math.sin(Math.PI * Math.pow(u / br.ti, 0.8));
          inh = flow * Math.sqrt(flow) * br.a;
        } else {
          const v = t - br.ex;
          if (v >= 0 && v < br.te) {
            const x = v / br.te;
            const flow = (1 - Math.exp(-x / 0.05)) * Math.pow(1 - x, 1.3);
            exh = flow * Math.sqrt(flow) * br.a * br.b;
            if (v < 0.04) pop = Math.exp(-v / 0.007) * br.a;
          }
        }
        flut += flutterHz / sr;
        if (flut >= 1) flut -= 1;
        const w = nrand() * 2 - 1;
        const src = inhaleTone(w) * 1.0 * inh + exhaleTone(w) * 1.0 * exh * (1 + 0.3 * Math.sin(2 * Math.PI * flut)) +
          popTone(w) * 1.0 * pop;
        // a little noise of its own in each channel: close, but not a point
        const air = inh + exh;
        const el = (nrand() * 2 - 1) * air * 0.1;
        const er = (nrand() * 2 - 1) * air * 0.1;
        L[i] += bandL[3](bandL[2](bandL[1](bandL[0](src + el)))) * gL;
        R[i] += bandR[3](bandR[2](bandR[1](bandR[0](src + er)))) * gR;
      }
    }

    // Modes of struck metal, as multiples of the lowest
    const METAL_MODES = {
      pipe: [1, 2.76, 5.4, 8.93],                                // a pipe or bar
      plate: [1, 1.47, 1.83, 2.28, 2.61, 3.07, 3.6, 4.22],        // a plate, grating or panel
      tank: [1, 1.19, 1.58, 1.93, 2.37, 2.71, 3.12, 3.55, 4.04],  // a big hollow body: a hatch, tank or drum
    };

    // Struck metal, added into `out` from sample `at`: the modes (f0 x ratios, each a little off, so no two hits are
    // alike) ring down at their own rates, higher ones faster; `hard` is how high a hit still excites the modes well
    // (a hard, small striker reaches higher); a contact click; heavy things get a low body thump (`thump` Hz)
    function addMetalHit(out, at, sr, rand, f0, ratios, decay, amp, hard, thump) {
      const len = out.length;
      if (at >= len) return;
      const twoPi = 2 * Math.PI;
      for (let m = 0; m < ratios.length; m++) {
        const f = f0 * ratios[m] * (0.97 + rand() * 0.06);
        if (f > sr * 0.42) continue;
        const tau = decay * Math.pow(f0 / f, 0.6);
        const a = (amp * (0.3 + rand() * 0.7)) / (1 + (f / hard) * (f / hard)) / Math.sqrt(m + 1);
        const w = (twoPi * f) / sr;
        const r = Math.exp(-1 / (tau * sr));
        const c = 2 * r * Math.cos(w);
        const r2 = r * r;
        const n = Math.min(len - at, Math.round(tau * 6 * sr));
        // a decaying sine from rest: y[k] = a r^k sin((k + 1) w)
        let y1 = a * Math.sin(w);
        let y2 = 0;
        out[at] += y1;
        for (let k = 1; k < n; k++) {
          const y = c * y1 - r2 * y2;
          out[at + k] += y;
          y2 = y1;
          y1 = y;
        }
      }
      const click = makeBiquad('bp', Math.min(sr * 0.4, hard * 1.4), sr, 0.8);
      const nc = Math.min(len - at, Math.round(0.006 * sr));
      for (let k = 0; k < nc; k++) out[at + k] += click(rand() * 2 - 1) * Math.exp(-k / (0.0012 * sr)) * amp * 0.5;
      if (thump > 0) {
        const wt = (twoPi * thump) / sr;
        const nt = Math.min(len - at, Math.round(0.3 * sr));
        for (let k = 0; k < nt; k++) out[at + k] += Math.sin(wt * k) * Math.exp(-k / (0.05 * sr)) * amp * 0.7;
      }
    }

    // A distant plant alarm sounding for `dur` seconds: 0 horn pulses, 1 a hi-lo tone, 2 a rising whoop
    function plantAlarm(kind, dur, sr) {
      const n = Math.round((dur + 0.05) * sr);
      const buf = new Float32Array(n);
      let ph = 0;
      for (let k = 0; k < n; k++) {
        const s = k / sr;
        let f;
        let on;
        if (kind === 0) {
          const c = s % 1.1;
          f = 430;
          on = c < 0.65 ? Math.min(1, c / 0.02, (0.65 - c) / 0.03) : 0;
        } else if (kind === 1) {
          f = s % 1.0 < 0.5 ? 780 : 600;
          on = Math.min(1, s / 0.02, (dur - s) / 0.03);
        } else {
          const c = s % 1.05;
          f = 380 + 720 * Math.min(1, c / 0.9);
          on = c < 0.9 ? Math.min(1, c / 0.02, (0.9 - c) / 0.02) : 0;
        }
        ph += (2 * Math.PI * f) / sr;
        const v = kind === 0
          ? Math.sin(ph) + 0.5 * Math.sin(2 * ph) + 0.33 * Math.sin(3 * ph) + 0.25 * Math.sin(4 * ph) + 0.2 * Math.sin(5 * ph)
          : Math.sin(ph) + 0.33 * Math.sin(3 * ph) + 0.2 * Math.sin(5 * ph);
        buf[k] = v * Math.max(0, on) * 0.3;
      }
      return buf;
    }

    // Process sounds around a plant hall: metal clanks (pipes, gratings, hatches; often a bounce or two), valves (a
    // pneumatic click and blast of air, a motorised valve running to its stop, a water-hammer knock, a relief hiss)
    // and every so often a distant alarm. Sparse and random in time, kind, pitch, place and distance, so nothing
    // comes round like a loop; far sounds are duller and more reverberant. `roomTone`: a faint wash underneath, for
    // this layer on its own. opts.busy: events a minute on average (15 unless set); opts.alarm: about how many
    // seconds between alarms (50 unless set; 0: none).
    function addProcessSounds(L, R, sr, rand, level, roomTone, opts) {
      const len = L.length;
      const dur = len / sr;
      const er = subRand(rand); // events
      const ar = subRand(rand); // alarms
      const nr = subRand(rand); // room tone
      const send = new Float32Array(len);
      const place = function (buf, atSec, pan, dist, gain) {
        const at = Math.round(atSec * sr);
        const lp = makeBiquad('lp', 7000 - 5200 * dist, sr, 0.7);
        const dry = gain * (1 - 0.75 * dist) * level;
        const wet = gain * (0.25 + 0.75 * dist) * level;
        for (let k = 0; k < buf.length && at + k < len; k++) {
          const v = lp(buf[k]);
          addPan(L, R, at + k, v * dry, pan);
          send[at + k] += v * wet;
        }
      };
      const clank = function () {
        const pick = er();
        const kind = pick < 0.4 ? 'pipe' : pick < 0.75 ? 'plate' : 'tank';
        const f0 = kind === 'pipe' ? 280 + er() * 650 : kind === 'plate' ? 160 + er() * 320 : 70 + er() * 110;
        const decay = kind === 'pipe' ? 0.2 + er() * 0.35 : kind === 'plate' ? 0.08 + er() * 0.14 : 0.25 + er() * 0.35;
        const thump = kind === 'pipe' ? 0 : 60 + er() * 90;
        const hard = 2500 + er() * 4000;
        const hits = er() < 0.65 ? 2 + Math.floor(er() * 3) : 1; // a clank bounces
        const buf = new Float32Array(Math.round((decay * 6 + 0.5) * sr));
        let at = 0;
        let amp = 1;
        let gap = 0.05 + er() * 0.09;
        for (let h = 0; h < hits; h++) {
          addMetalHit(buf, at, sr, er, f0, METAL_MODES[kind], decay, amp, h ? hard * 0.7 : hard, h ? thump * 0.5 : thump);
          at += Math.round(gap * sr);
          gap *= 0.6 + er() * 0.2;
          amp *= 0.35 + er() * 0.3;
        }
        return buf;
      };
      const pneumatic = function () {
        const blast = 0.06 + er() * 0.3;
        const tail = 0.08 + er() * 0.25;
        const shut = er() < 0.5 ? 0.35 + er() * 1.1 : 0; // a second click when it shuts
        const buf = new Float32Array(Math.round((0.03 + blast + tail * 6 + shut + 0.1) * sr));
        addMetalHit(buf, 0, sr, er, 1900 + er() * 1600, METAL_MODES.plate, 0.012 + er() * 0.015, 0.55, 9000, 0);
        // the exhaust: bright air, quickly up, held, then dying away and dropping in pitch as the pressure goes
        const fc = 2600 + er() * 1800;
        const bpA = makeBiquad('bp', fc, sr, 0.7);
        const bpB = makeBiquad('bp', fc * 0.55, sr, 0.8);
        const hp = makeBiquad('hp', 700, sr, 0.707);
        const amp = 0.45 + er() * 0.35;
        const start = Math.round(0.004 * sr);
        const end = Math.min(buf.length, start + Math.round((blast + tail * 6) * sr));
        for (let k = start; k < end; k++) {
          const s = (k - start) / sr;
          const env = Math.min(1, s / 0.008) * (s > blast ? Math.exp(-(s - blast) / tail) : 1);
          const drop = Math.min(1, s / (blast + 2 * tail));
          const w = er() * 2 - 1;
          buf[k] += hp(bpA(w) * (1 - drop) + bpB(w) * drop) * env * amp;
        }
        if (shut) {
          addMetalHit(buf, Math.round((0.03 + blast + shut) * sr), sr, er, 1700 + er() * 1500, METAL_MODES.plate, 0.01 + er() * 0.012, 0.35, 8000, 0);
        }
        return buf;
      };
      const actuator = function () {
        const run = 1.2 + er() * 2.2;
        const buf = new Float32Array(Math.round((run + 1.6) * sr));
        const fm = 150 + er() * 120;
        const gear = fm * (6 + Math.floor(er() * 6));
        const res = makeBiquad('bp', 900 + er() * 600, sr, 1.2);
        const amp = 0.25 + er() * 0.12;
        const n = Math.round(run * sr);
        let ph = 0;
        let pg = 0;
        for (let k = 0; k < n; k++) {
          const s = k / sr;
          const spin = Math.max(0, Math.min(1, s / 0.18, (run - s) / 0.12));
          ph += (2 * Math.PI * fm * (0.6 + 0.4 * spin)) / sr;
          pg += (2 * Math.PI * gear * (0.6 + 0.4 * spin)) / sr;
          const motor = Math.sin(ph) + 0.5 * Math.sin(2 * ph) + 0.3 * Math.sin(3 * ph) + 0.18 * Math.sin(4 * ph);
          const whine = Math.sin(pg) * (0.4 + 0.2 * Math.sin(ph));
          buf[k] += (res(motor * 0.4 + whine * 0.5 + (er() * 2 - 1) * 0.3) + motor * 0.1) * spin * amp;
        }
        // the end stop: a heavy clunk
        addMetalHit(buf, n, sr, er, 90 + er() * 80, METAL_MODES.tank, 0.12 + er() * 0.15, 0.75, 1800, 55 + er() * 40);
        return buf;
      };
      const hammer = function () {
        const knocks = 1 + Math.floor(er() * 3);
        const buf = new Float32Array(Math.round(2.2 * sr));
        const f0 = 140 + er() * 160;
        let at = 0;
        let amp = 1;
        for (let h = 0; h < knocks; h++) {
          addMetalHit(buf, at, sr, er, f0, METAL_MODES.pipe, 0.1 + er() * 0.12, amp, 3000, 55 + er() * 35);
          at += Math.round((0.09 + er() * 0.15) * sr);
          amp *= 0.4 + er() * 0.25;
        }
        return buf;
      };
      const relief = function () {
        const hold = 0.5 + er() * 1.1;
        const buf = new Float32Array(Math.round((hold + 0.6) * sr));
        const bp = makeBiquad('bp', 1500 + er() * 1500, sr, 0.5);
        const lp = makeBiquad('lp', 5000, sr, 0.7);
        const rum = makeBiquad('lp', 250, sr, 0.7);
        const flicker = makeWander(er, sr, 14);
        const amp = 0.3 + er() * 0.2;
        for (let k = 0; k < buf.length; k++) {
          const s = k / sr;
          const env = Math.min(1, s / 0.03) * (s < hold ? 1 : Math.exp(-(s - hold) / 0.12));
          const w = er() * 2 - 1;
          buf[k] = (lp(bp(w)) + rum(w) * 0.5) * env * (1 + 0.25 * flicker()) * amp;
        }
        return buf;
      };

      // Events: the first one early (so even a short clip has one, and a solid one), then mostly a few seconds
      // apart, now and then a quick follow-up. The usual gaps average 4.66 s and the follow-ups 0.4 s (18 %): the
      // usual ones are scaled so that the average gap is a minute / busy (quick follow-ups stay quick)
      const spread = Math.max(0.05, (60 / control(opts, 'busy') - 0.072) / 3.8208);
      let t = 0.25 + er() * 0.7;
      for (let n = 0; t < dur; n++) {
        const r = n === 0 ? er() * 0.72 : er();
        const pan = er() * 1.8 - 0.9;
        const dist = 0.15 + er() * 0.85;
        const gain = 0.55 + er() * 0.45;
        if (r < 0.42) place(clank(), t, pan, dist, gain);
        else if (r < 0.72) place(pneumatic(), t, pan, dist, gain * 0.7);
        else if (r < 0.82) place(actuator(), t, pan, dist, gain * 0.7);
        else if (r < 0.94) place(hammer(), t, pan, dist, gain * 0.9);
        else place(relief(), t, pan, dist, gain * 0.45);
        t += er() < 0.18 ? 0.15 + er() * 0.5 : (1.6 + Math.min(10, -Math.log(1 - er()) * 3.2)) * spread;
      }
      // The alarm: one kind for the whole plant, about every `every` seconds (60-140 % of it; 30-70 s by default),
      // the first one sooner (12-32 % of it, within 3-16 s: 6-16 s by default), so a short clip can have one
      const kind = Math.floor(ar() * 3);
      const every = control(opts, 'alarm');
      const first = every * (0.12 + 0.2 * ar());
      for (let ta = Math.max(3, Math.min(16, first)); every > 0 && ta < dur - 1; ta += every * (0.6 + 0.8 * ar())) {
        place(plantAlarm(kind, 3 + ar() * 3, sr), ta, ar() * 1.2 - 0.6, 0.88 + ar() * 0.12, 0.55);
      }
      if (roomTone) {
        const pinkA = makePink(nr);
        const pinkB = makePink(nr);
        const lpA = makeBiquad('lp', 380, sr, 0.7);
        const lpB = makeBiquad('lp', 420, sr, 0.7);
        for (let i = 0; i < len; i++) {
          L[i] += lpA(pinkA()) * 0.02 * level;
          R[i] += lpB(pinkB()) * 0.02 * level;
        }
      }
      addHall(L, R, send, sr, 2.4, 2400, 0.5);
    }

    // Shared FFT layout for event resynthesis (same 32 log bands, 40 Hz - 18 kHz, as tools/sound-analysis.js)
    const TX_N = 1024;
    const TX_BANDS = 32;

    // ---------------------------------------------------------------------------------------------
    // Event resynthesis (e.g. dog barks). An event set holds real events measured by tools/fit-sounds.js:
    // per 5.8 ms frame, the pitch (f0 / 4 Hz, 0 = unvoiced), voicing (0-255) and the level of the 32
    // bands in dB below the event's loudest band. Each event is rebuilt by shaping a glottal-pulse +
    // breath source (following the measured pitch) to the measured band levels, frame by frame; events
    // are then re-sequenced with the reference's rhythm (burst sizes, intervals) and small variations.
    // ---------------------------------------------------------------------------------------------
    function evDecode(b64) {
      const s = atob(b64);
      const out = new Uint8Array(s.length);
      for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
      return out;
    }

    function txBandBins(sr) {
      const bins = [];
      for (let b = 0; b < TX_BANDS; b++) {
        const f0 = 40 * Math.pow(18000 / 40, b / TX_BANDS);
        const f1 = 40 * Math.pow(18000 / 40, (b + 1) / TX_BANDS);
        const k0 = Math.max(1, Math.round((f0 * TX_N) / sr));
        const k1 = Math.max(k0 + 1, Math.min(TX_N / 2, Math.round((f1 * TX_N) / sr)));
        bins.push([k0, k1]);
      }
      return bins;
    }

    function txBinMap(sr) {
      const centre = [];
      for (let b = 0; b < TX_BANDS; b++) centre.push(Math.log(40 * Math.pow(18000 / 40, (b + 0.5) / TX_BANDS)));
      const binB = new Int32Array(TX_N / 2);
      const binW = new Float32Array(TX_N / 2);
      for (let k = 1; k < TX_N / 2; k++) {
        const lf = Math.log((k * sr) / TX_N);
        let b = 0;
        while (b < TX_BANDS - 2 && lf > centre[b + 1]) b++;
        binB[k] = b;
        binW[k] = Math.max(0, Math.min(1, (lf - centre[b]) / (centre[b + 1] - centre[b])));
      }
      return { binB: binB, binW: binW };
    }

    // Rebuild one event from its frames; returns mono samples with peak 1
    function evSynth(frames, nb, hop, sr, rand, pitchScale) {
      const stride = 2 + nb;
      const F = Math.floor(frames.length / stride);
      const len = F * hop + TX_N;
      const exc = new Float64Array(len);
      let ph = 0;
      let gPrev = 0;
      for (let i = 0; i < len; i++) {
        const pos = Math.max(0, Math.min(F - 1, (i - TX_N / 2) / hop));
        const a = Math.floor(pos);
        const b = Math.min(F - 1, a + 1);
        const w = pos - a;
        const fa = frames[a * stride] * 4;
        const fb = frames[b * stride] * 4;
        const f0 = fa && fb ? fa * (1 - w) + fb * w : (fa || fb);
        const v = (frames[a * stride + 1] * (1 - w) + frames[b * stride + 1] * w) / 255;
        let pulse = 0;
        if (f0 > 0) {
          ph += (f0 * pitchScale * (1 + 0.01 * (rand() * 2 - 1))) / sr;
          if (ph >= 1) ph -= Math.floor(ph);
          let g = 0;
          if (ph < 0.55) g = 0.5 * (1 - Math.cos((Math.PI * ph) / 0.55));
          else if (ph < 0.7) g = Math.cos((Math.PI / 2) * ((ph - 0.55) / 0.15));
          pulse = (g - gPrev) * 8;
          gPrev = g;
        }
        const noise = rand() * 2 - 1;
        exc[i] = v * pulse + (1 - v) * 0.6 * noise + 0.12 * noise;
      }
      const bins = txBandBins(sr);
      const map = txBinMap(sr);
      const win = new Float64Array(TX_N);
      for (let i = 0; i < TX_N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / TX_N);
      const re = new Float64Array(TX_N);
      const im = new Float64Array(TX_N);
      const gainDb = new Float64Array(TX_BANDS);
      const out = new Float64Array(len);
      for (let f = 0; f < F; f++) {
        const at = f * hop;
        for (let i = 0; i < TX_N; i++) {
          re[i] = exc[at + i] * win[i];
          im[i] = 0;
        }
        DSP.fft(re, im);
        for (let bnd = 0; bnd < TX_BANDS; bnd++) {
          let p = 0;
          for (let k = bins[bnd][0]; k < bins[bnd][1]; k++) p += re[k] * re[k] + im[k] * im[k];
          const have = 10 * Math.log10(p / (bins[bnd][1] - bins[bnd][0]) + 1e-12);
          gainDb[bnd] = -frames[f * stride + 2 + bnd] - have;
        }
        for (let k = 1; k < TX_N / 2; k++) {
          const g = Math.pow(10, (gainDb[map.binB[k]] * (1 - map.binW[k]) + gainDb[map.binB[k] + 1] * map.binW[k]) / 20);
          re[k] *= g;
          im[k] *= g;
          re[TX_N - k] = re[k];
          im[TX_N - k] = -im[k];
        }
        re[0] = 0;
        im[0] = 0;
        re[TX_N / 2] = 0;
        im[TX_N / 2] = 0;
        DSP.ifft(re, im);
        for (let i = 0; i < TX_N; i++) out[at + i] += re[i] * win[i];
      }
      let peak = 1e-12;
      for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(out[i]));
      const y = new Float32Array(len);
      for (let i = 0; i < len; i++) y[i] = out[i] / peak;
      return y;
    }

    // Mono track of re-sequenced events (bursts and gaps follow the reference's rhythm)
    SC.renderEvents = function renderEvents(set, sr, seconds, seed) {
      sr = sr || DSP.SR;
      const len = Math.max(1, Math.round(sr * Math.max(0.1, Number(seconds) || 4)));
      const rand = DSP.rng((seed || 2025) >>> 0);
      const evs = set.events.map(function (e) { return { g: e.g, d: evDecode(e.d) }; });
      const pick = function (arr) { return arr[Math.floor(rand() * arr.length)]; };
      const mono = new Float32Array(len);
      let t = 0.15 + rand() * 0.3;
      while (t < seconds) {
        const size = pick(set.sizes);
        for (let k = 0; k < size && t < seconds; k++) {
          const ev = pick(evs);
          const y = evSynth(ev.d, set.bandsPerFrame, set.hop, sr, rand, 0.96 + rand() * 0.08);
          const gain = Math.pow(10, (ev.g + (rand() * 2 - 1) * 1.5) / 20);
          const at = Math.round(t * sr);
          for (let i = 0; i < y.length && at + i < len; i++) mono[at + i] += y[i] * gain;
          if (k < size - 1) t += pick(set.within) * (0.9 + rand() * 0.2);
        }
        t += pick(set.between) * (0.8 + rand() * 0.5);
      }
      return mono;
    };

    // Fitted event sets, generated by tools/fit-sounds.js from CC0 reference recordings
    // (sources in tools/references.json and THIRD_PARTY_NOTICES.md). Do not edit by hand.
    /* EVENT_SETS:BEGIN */
    const EVENT_SETS = {
      // dog-barking: from BigSoundBank "Barking Dog Inside" (CC0 1.0) https://bigsoundbank.com/barking-dog-inside-s0112.html
      'dog-barking': {"hop":256,"bandsPerFrame":32,"events":[{"g":-3.8,"d":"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"},{"g":-1.7,"d":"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"},{"g":-1.4,"d":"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"},{"g":0,"d":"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"},{"g":-5.5,"d":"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"},{"g":-3.1,"d":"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"},{"g":-0.9,"d":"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"},{"g":-0.6,"d":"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"},{"g":-1,"d":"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"},{"g":-0.7,"d":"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"},{"g":-3,"d":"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"}],"within":[0.778,0.575,0.661,0.685,0.777],"between":[1.051,0.848,1.179,0.9,1.294],"sizes":[4,2,2,1,1,1]},
    };
    /* EVENT_SETS:END */
    SC.EVENT_SETS = EVENT_SETS;

    // opts: the scene's settings ({ busy: 20, ... }, SC.CONTROLS); a scene without settings ignores them
    // ---------------------------------------------------------------------------------------------
    // Radio & alerts: broadcast emergency alert tones, a weather radio, dispatch radio chatter bleeding in from
    // another room. Like the plant layers, each takes its randomness from generators seeded from `rand` up front.
    // ---------------------------------------------------------------------------------------------

    // Phase-continuous frequency-shift keying: `bits` at `baud`, mark (1) and space (0) frequencies
    function fskBurst(bits, baud, mark, space, sr, amp) {
      const spb = sr / baud;
      const n = Math.max(1, Math.round(bits.length * spb));
      const out = new Float32Array(n);
      const ramp = 0.004 * sr;
      let ph = 0;
      for (let k = 0; k < n; k++) {
        const b = bits[Math.min(bits.length - 1, Math.floor(k / spb))];
        ph += (2 * Math.PI * (b ? mark : space)) / sr;
        out[k] = Math.sin(ph) * amp * Math.min(1, k / ramp, (n - 1 - k) / ramp);
      }
      return out;
    }
    // Bytes as bits, least significant first
    function lsbBits(bytes) {
      const bits = [];
      for (let i = 0; i < bytes.length; i++) for (let b = 0; b < 8; b++) bits.push((bytes[i] >> b) & 1);
      return bits;
    }
    // An emergency alert (SAME) data burst: 16 preamble bytes 0xAB and the ASCII message at 520.83 baud, mark
    // 2083.3 Hz, space 1562.5 Hz: the screech before and after a broadcast alert
    function sameBurst(text, sr, amp) {
      const bytes = [];
      for (let i = 0; i < 16; i++) bytes.push(0xab);
      for (let i = 0; i < text.length; i++) bytes.push(text.charCodeAt(i) & 0x7f);
      return fskBurst(lsbBits(bytes), 520.83, 2083.33, 1562.5, sr, amp);
    }
    // Steady tones added together for `dur` seconds (the two-tone attention signal, the 1050 Hz weather alarm)
    function toneBurst(freqs, dur, sr, amp) {
      const n = Math.max(1, Math.round(dur * sr));
      const out = new Float32Array(n);
      const ramp = 0.01 * sr;
      for (let k = 0; k < n; k++) {
        let v = 0;
        for (let f = 0; f < freqs.length; f++) v += Math.sin((2 * Math.PI * freqs[f] * k) / sr);
        out[k] = (v / freqs.length) * amp * Math.min(1, k / ramp, (n - 1 - k) / ramp);
      }
      return out;
    }
    // A small loudspeaker: band-limited, driven a little into soft clipping, and band-limited again after (the
    // clipping brings back the low fundamental and adds highs a small speaker cannot play)
    function speakerize(buf, sr, lo, hi, drive) {
      const h1 = makeBiquad('hp', lo, sr, 0.7);
      const h2 = makeBiquad('hp', lo, sr, 0.7);
      const l1 = makeBiquad('lp', hi, sr, 0.7);
      const l2 = makeBiquad('lp', hi, sr, 0.7);
      const h3 = makeBiquad('hp', lo, sr, 0.7);
      const l3 = makeBiquad('lp', hi * 1.25, sr, 0.7);
      const norm = drive > 0 ? 1 / Math.tanh(drive) : 1;
      for (let i = 0; i < buf.length; i++) {
        const v = l2(l1(h2(h1(buf[i]))));
        buf[i] = drive > 0 ? l3(h3(Math.tanh(v * drive) * norm)) : v;
      }
      return buf;
    }
    function addInto(out, buf, at, gain) {
      for (let k = 0; k < buf.length && at + k < out.length; k++) if (at + k >= 0) out[at + k] += buf[k] * gain;
    }

    // Vowels by their first three formants (Hz, an adult man's; scale them up for a woman's voice)
    const VOWELS = [[270, 2290, 3010], [390, 1990, 2550], [530, 1840, 2480], [660, 1720, 2410], [730, 1090, 2440],
      [570, 840, 2410], [440, 1020, 2240], [300, 870, 2240], [640, 1190, 2390], [490, 1350, 1690]];

    // Speech no one can make out (a radio across the room, a voice through a wall): syllables of a glottal pulse
    // train (Rosenberg pulses, differentiated) through a vowel's three formants, most led in by a short consonant hiss,
    // the pitch falling over the phrase. v: { f0, scale (formants: 1 a man, ~1.17 a woman), rate (syllables a second),
    // lilt (0: a flat computer voice .. 1: lively), even (0..1: how alike the syllables are), amp }. Adds `dur` seconds
    // into `out` from sample `at`.
    function addSpeech(out, at, dur, sr, rand, v) {
      const end = Math.min(out.length, at + Math.round(dur * sr));
      const span = Math.max(1, end - at);
      let p = at;
      let ph = rand();
      let gPrev = 0;
      const exScale = sr / (v.f0 * 4);
      while (p < end - Math.round(0.05 * sr)) {
        const sylDur = (1 / v.rate) * (1 + (1 - v.even) * (rand() - 0.5) * 0.9);
        const n = Math.min(end - p, Math.round(sylDur * sr));
        const vw = VOWELS[Math.floor(rand() * VOWELS.length)];
        const b1 = makeBiquad('bp', vw[0] * v.scale, sr, 3.2);
        const b2 = makeBiquad('bp', vw[1] * v.scale, sr, 6);
        const b3 = makeBiquad('bp', vw[2] * v.scale, sr, 8);
        const cons = rand() < 0.65 ? Math.round((0.02 + rand() * 0.05) * sr) : 0;
        const cb = makeBiquad('bp', 1800 + rand() * 3500, sr, 1.4);
        const consAmp = 0.25 + rand() * 0.3;
        const accent = 1 + v.lilt * (rand() - 0.4) * 0.3;
        const amp = v.amp * (1 - (1 - v.even) * 0.35 * rand());
        const voiced = Math.max(1, n - cons);
        for (let k = 0; k < n; k++) {
          const i = p + k;
          let y = 0;
          if (k < cons) {
            y = cb(rand() * 2 - 1) * consAmp * Math.min(1, k / (0.004 * sr), (cons - k) / (0.006 * sr));
          } else {
            const kv = k - cons;
            const u = kv / voiced;
            const prog = (i - at) / span;
            const f0 = v.f0 * accent * (1.1 - 0.2 * prog) * (1 + v.lilt * 0.08 * Math.sin(Math.PI * u));
            ph += f0 / sr;
            ph -= Math.floor(ph);
            const g = ph < 0.4 ? 0.5 * (1 - Math.cos((Math.PI * ph) / 0.4)) : ph < 0.56 ? Math.cos((Math.PI * (ph - 0.4)) / 0.32) : 0;
            const ex = (g - gPrev) * exScale + (rand() * 2 - 1) * 0.06 * g * (1 - v.even * 0.6);
            gPrev = g;
            const env = Math.min(1, kv / (0.012 * sr)) * (u > 0.72 ? Math.max(0, (1 - u) / 0.28) : 1);
            y = (b1(ex) + b2(ex) * 0.62 + b3(ex) * 0.3) * env;
          }
          out[i] += y * amp;
        }
        p += n + Math.round((1 - v.even) * rand() * 0.045 * sr);
      }
    }

    // Broadcast emergency alert: the header data burst three times, the two-tone attention signal (853 + 960 Hz,
    // 8 s) and, where the message would end, the end-of-message bursts three times. opts.repeat: about how many
    // seconds until the whole alert comes round again (0: once, the end bursts at the end of the sound).
    function addAlertTones(L, R, sr, rand, level, opts) {
      const len = L.length;
      const dur = len / sr;
      const mono = new Float32Array(len);
      const events = ['TOR', 'SVR', 'FFW', 'CEM', 'EVI', 'SPW'];
      const ev = events[Math.floor(rand() * events.length)];
      const code = String(100000 + Math.floor(rand() * 899999));
      const header = 'ZCZC-' + (ev === 'TOR' || ev === 'SVR' || ev === 'FFW' ? 'WXR' : 'CIV') + '-' + ev + '-' + code + '+0030-' +
        String(1000000 + Math.floor(rand() * 8999999)) + '-VFXSTUDI-';
      const head = sameBurst(header, sr, 0.62);
      const eom = sameBurst('NNNN', sr, 0.62);
      const every = control(opts, 'repeat');
      // a short sound (a line or two) gets the short form: one burst, then the attention signal for the rest
      if (dur < 16) {
        let at = 0.2;
        if (dur >= 4) {
          addInto(mono, head, Math.round(at * sr), 1);
          at += head.length / sr + 0.5;
        }
        addInto(mono, toneBurst([853, 960], Math.min(8, Math.max(0.5, dur - at - 0.3)), sr, 0.7), Math.round(at * sr), 1);
        speakerize(mono, sr, 160, 7000, 1.3);
        placeInRoom(L, R, mono.map(function (x) { return x * level; }), 0.12, sr, 0.45);
        return;
      }
      const attention = toneBurst([853, 960], 8, sr, 0.7);
      const cycleLen = 3 * head.length / sr + 2 + 1 + 8;
      const gap = Math.max(cycleLen + 6, every);
      let t = 0.4;
      for (let cycle = 0; t < dur; cycle++) {
        let at = t;
        for (let b = 0; b < 3; b++) {
          addInto(mono, head, Math.round(at * sr), 1);
          at += head.length / sr + 1;
        }
        addInto(mono, attention, Math.round(at * sr), 1);
        const afterTone = at + 8 + 1;
        const next = every > 0 ? t + gap * (0.9 + 0.2 * rand()) : Infinity;
        // the end of the message: three short bursts before the next alert, or before the end of the sound
        const eomAt = Math.min(next, dur) - (3 * eom.length / sr + 2 + 0.6);
        if (eomAt > afterTone + 2) {
          let e = eomAt;
          for (let b = 0; b < 3; b++) {
            addInto(mono, eom, Math.round(e * sr), 1);
            e += eom.length / sr + 1;
          }
        }
        t = next;
      }
      speakerize(mono, sr, 160, 7000, 1.3);
      placeInRoom(L, R, mono.map(function (x) { return x * level; }), 0.12, sr, 0.45);
    }

    // A weather radio in the room: a computer voice reading the forecast without end (flat pitch, even syllables),
    // the receiver's FM hiss with slow fades, a small speaker; every so often the 1050 Hz warning tone.
    // opts.alarm: about how many seconds between warning tones (0: none).
    function addWeatherRadio(L, R, sr, rand, level, opts) {
      const len = L.length;
      const dur = len / sr;
      const vr = subRand(rand);
      const nr = subRand(rand);
      const ar = subRand(rand);
      const mono = new Float32Array(len);
      // the warning tones first, so the voice can stop for them
      const every = control(opts, 'alarm');
      const tones = [];
      if (every > 0) {
        let t = Math.max(2, Math.min(8, every * 0.3) * (0.8 + 0.4 * ar()));
        while (t < dur) {
          tones.push(t);
          t += Math.max(10, every * (0.75 + 0.5 * ar()));
        }
      }
      tones.forEach(function (t) { addInto(mono, toneBurst([1050], 5, sr, 0.55), Math.round(t * sr), 1); });
      const voice = { f0: 102 + vr() * 18, scale: 0.98 + vr() * 0.06, rate: 4.1 + vr() * 0.5, lilt: 0.08, even: 0.93, amp: 0.55 };
      let t = 0.15;
      while (t < dur) {
        const phrase = 1.6 + vr() * 2.2;
        const hit = tones.find(function (s) { return t < s + 5.6 && t + phrase > s - 0.5; });
        if (hit !== undefined) {
          t = hit + 5.6;
          continue;
        }
        addSpeech(mono, Math.round(t * sr), phrase, sr, vr, voice);
        t += phrase + 0.32 + vr() * 0.38;
      }
      // FM receiver hiss, rising when the signal fades
      const hissBp = makeBiquad('bp', 2200, sr, 0.5);
      const fade = makeWander(nr, sr, 0.15);
      for (let i = 0; i < len; i++) {
        const weak = Math.max(0, fade());
        mono[i] = mono[i] * (1 - 0.35 * weak) + hissBp(nr() * 2 - 1) * (0.05 + 0.12 * weak);
      }
      speakerize(mono, sr, 320, 3300, 1.0);
      placeInRoom(L, R, mono.map(function (x) { return x * level; }), 0.3, sr, 0.8);
    }

    // Police and fire dispatch from a scanner in another room, bleeding through: short calls between a dispatcher and
    // units, each a radio transmission (sometimes a key-up data chirp first, clipped narrow audio over carrier hiss, the
    // squelch tail at the end), muffled by the wall. opts.calls: about how many calls a minute.
    function addDispatch(L, R, sr, rand, level, opts) {
      const len = L.length;
      const dur = len / sr;
      const cr = subRand(rand);
      const vr = subRand(rand);
      const nr = subRand(rand);
      const mono = new Float32Array(len);
      const dispatcher = cr() < 0.6
        ? { f0: 195 + cr() * 30, scale: 1.17, rate: 5, lilt: 0.7, even: 0.6, amp: 0.5 }
        : { f0: 112 + cr() * 18, scale: 1.0, rate: 4.8, lilt: 0.6, even: 0.6, amp: 0.5 };
      const units = [0, 1, 2, 3].map(function () {
        return { f0: 95 + cr() * 50, scale: 0.97 + cr() * 0.08, rate: 4.6 + cr() * 1.2, lilt: 0.5 + cr() * 0.4, even: 0.45, amp: 0.5 };
      });
      // one radio transmission at second t, `talk` seconds of voice: returns when it ends
      const transmit = function (t, talk, voice, noisy) {
        const at = Math.round(t * sr);
        const chirp = cr() < (noisy ? 0.45 : 0.15);
        const lead = chirp ? Math.round(0.2 * sr) : Math.round(0.03 * sr);
        const tail = Math.round((0.14 + cr() * 0.12) * sr);
        const n = lead + Math.round(talk * sr) + tail;
        if (at >= len) return t;
        const buf = new Float32Array(n);
        if (chirp) {
          const bits = [];
          for (let b = 0; b < 200; b++) bits.push(cr() < 0.5 ? 1 : 0);
          addInto(buf, fskBurst(bits, 1200, 1200, 1800, sr, 0.45), Math.round(0.01 * sr), 1);
        }
        // phrases with short breaths between them
        let p = lead;
        while (p < lead + talk * sr - 0.3 * sr) {
          const ph = Math.min((lead + talk * sr - p) / sr, 0.7 + vr() * 1.6);
          addSpeech(buf, p, ph, sr, vr, voice);
          p += Math.round((ph + 0.12 + vr() * 0.25) * sr);
        }
        // carrier hiss under the voice, and the squelch tail
        const hiss = makeBiquad('bp', 1800, sr, 0.6);
        const sq = makeBiquad('bp', 1500 + cr() * 800, sr, 0.8);
        const floor = noisy ? 0.06 + cr() * 0.06 : 0.025;
        for (let k = 0; k < n; k++) {
          const inTail = k >= n - tail;
          const x = nr() * 2 - 1;
          buf[k] += hiss(x) * floor * Math.min(1, k / (0.01 * sr));
          if (inTail) {
            const u = (k - (n - tail)) / tail;
            buf[k] += sq(x) * 1.1 * Math.min(1, u / 0.08) * Math.exp(-u * 3.2);
          }
        }
        speakerize(buf, sr, 380, 2800, noisy ? 3.2 : 2.2);
        addInto(mono, buf, at, 1);
        return t + n / sr;
      };
      const perMin = control(opts, 'calls');
      let t = 0.3 + cr() * 1.5;
      while (t < dur) {
        // a call: the dispatcher or a unit, often answered
        const fromUnit = cr() < 0.5;
        const unit = units[Math.floor(cr() * units.length)];
        let end = transmit(t, 0.9 + cr() * 2.4, fromUnit ? unit : dispatcher, fromUnit);
        if (cr() < 0.7) end = transmit(end + 0.35 + cr() * 0.9, 0.6 + cr() * 1.6, fromUnit ? dispatcher : unit, !fromUnit);
        if (cr() < 0.25) end = transmit(end + 0.4 + cr() * 0.8, 0.5 + cr() * 1.0, fromUnit ? unit : dispatcher, fromUnit);
        t = end + Math.min(20, -Math.log(1 - cr() * 0.98) * (60 / perMin)) + 0.8;
      }
      // through the wall: the highs fade (the radio's squawk still comes through), a little of the room comes back; a
      // faint room tone under it all
      const lp1 = makeBiquad('lp', 2600, sr, 0.6);
      const hp = makeBiquad('hp', 220, sr, 0.7);
      const room = makeBiquad('lp', 400, sr, 0.7);
      for (let i = 0; i < len; i++) mono[i] = (lp1(hp(mono[i])) * 0.9 + room(nr() * 2 - 1) * 0.004) * level;
      placeInRoom(L, R, mono, -0.35, sr, 1.0);
    }

    SC.renderScene = function renderScene(id, sr, seconds, seed, opts) {
      sr = sr || DSP.SR;
      seconds = Math.max(0.1, Number(seconds) || 4);
      const len = Math.max(1, Math.round(sr * seconds));
      const L = new Float32Array(len);
      const R = new Float32Array(len);
      if (!id || id === 'none') return [L, R];

      if (EVENT_SETS[id]) {
        // Re-sequenced real events over a faint room tone; the reference already carries the room's sound
        const ev = SC.renderEvents(EVENT_SETS[id], sr, seconds, ((seed || 2025) ^ hashId(id)) >>> 0);
        const roomRand = DSP.rng(((seed || 2025) ^ hashId(id + ':room')) >>> 0);
        const pinkA = makePink(roomRand);
        const pinkB = makePink(roomRand);
        const lpA = makeBiquad('lp', 500, sr, 0.7);
        const lpB = makeBiquad('lp', 500, sr, 0.7);
        for (let i = 0; i < len; i++) {
          L[i] = ev[i] * 0.95 + lpA(pinkA()) * 0.01;
          R[i] = ev[i] * 0.85 + lpB(pinkB()) * 0.01;
        }
        return normalizeScene(L, R, 0.12);
      }

      const rand = DSP.rng(((seed || 2025) ^ hashId(id)) >>> 0);
      const pinkL = makePink(rand);
      const pinkR = makePink(rand);
      const twoPi = 2 * Math.PI;

      switch (id) {
        case 'airport-runway': {
          // Turbine air whine + deep jet exhaust roar + sweeping Doppler flybys
          const lpL = makeBiquad('lp', 220, sr, 0.8);
          const lpR = makeBiquad('lp', 220, sr, 0.8);
          const midL = makeBiquad('bp', 520, sr, 0.7);
          const midR = makeBiquad('bp', 560, sr, 0.7);
          const turbBp1 = makeBiquad('bp', 1350, sr, 4.5);
          const turbBp2 = makeBiquad('bp', 2650, sr, 5.5);
          let ph = 0;
          for (let i = 0; i < len; i++) {
            const t = i / sr;
            const sweep = 0.5 + 0.5 * Math.sin(twoPi * 0.14 * t);
            const pan = Math.sin(twoPi * 0.11 * t) * 0.72;
            const nL = pinkL(), nR = pinkR();
            const roarL = lpL(nL) * (0.9 + 0.7 * sweep) + midL(nL) * 0.45 * sweep;
            const roarR = lpR(nR) * (0.9 + 0.7 * sweep) + midR(nR) * 0.45 * sweep;
            const whineFreq = 780 + 240 * sweep;
            ph += (twoPi * whineFreq) / sr;
            const wNoise = rand() * 2 - 1;
            const whine = (0.035 * Math.sin(ph) + turbBp1(wNoise) * 0.18 + turbBp2(wNoise) * 0.12) * (0.35 + 0.65 * sweep);
            L[i] = roarL + nL * 0.14 * sweep;
            R[i] = roarR + nR * 0.14 * sweep;
            addPan(L, R, i, whine + (nL + nR) * 0.22 * sweep, pan);
          }
          break;
        }

        case 'airport-terminal': {
          // Large reverberant hall air + crowd murmur + rolling suitcase clicks + distant chime
          const lpL = makeBiquad('lp', 750, sr, 0.7);
          const lpR = makeBiquad('lp', 750, sr, 0.7);
          for (let i = 0; i < len; i++) {
            L[i] = lpL(pinkL()) * 0.35;
            R[i] = lpR(pinkR()) * 0.35;
          }
          addMurmur(L, R, sr, rand, 22, 1.0, 0.48);
          // Distant footsteps / luggage wheels
          const stepInterval = Math.round(0.42 * sr);
          for (let s = Math.round(0.2 * sr); s < len - 1000; s += stepInterval) {
            const pan = ((s / len) * 1.4) - 0.7;
            const wheelLp = makeBiquad('lp', 1100, sr, 0.8);
            for (let k = 0; k < 400; k++) {
              const env = Math.exp(-k / 70);
              addPan(L, R, s + k, wheelLp(rand() * 2 - 1) * env * 0.12, pan);
            }
          }
          break;
        }

        case 'airplane-cabin': {
          // Pressurized cabin brown/pink drone + subtle 400Hz avionics hum + air vents
          const lpL = makeBiquad('lp', 180, sr, 0.9);
          const lpR = makeBiquad('lp', 180, sr, 0.9);
          const airL = makeBiquad('bp', 1200, sr, 0.9);
          const airR = makeBiquad('bp', 1250, sr, 0.9);
          for (let i = 0; i < len; i++) {
            const t = i / sr;
            const pL = pinkL(), pR = pinkR();
            const engine = 0.16 * Math.sin(twoPi * 86 * t) + 0.06 * Math.sin(twoPi * 172 * t) + 0.012 * Math.sin(twoPi * 400 * t);
            L[i] = lpL(pL) * 1.25 + airL(pL) * 0.22 + engine;
            R[i] = lpR(pR) * 1.25 + airR(pR) * 0.22 + engine;
          }
          break;
        }

        case 'concert': {
          // Roaring crowd + cheering waves + stage bass thump & warm reverberant stage wash
          const crowdLpL = makeBiquad('bp', 950, sr, 0.7);
          const crowdLpR = makeBiquad('bp', 1050, sr, 0.7);
          const padLp = makeBiquad('lp', 340, sr, 0.9);
          const beatPeriod = 0.5; // 120 BPM
          let kickPh = 0;
          let prevBeat = -1;
          for (let i = 0; i < len; i++) {
            const t = i / sr;
            const wave = 0.65 + 0.35 * Math.sin(twoPi * 0.22 * t + 0.4 * Math.sin(twoPi * 0.08 * t));
            const curBeat = Math.floor(t / beatPeriod);
            if (curBeat !== prevBeat) {
              prevBeat = curBeat;
              kickPh = 0;
            }
            const beatPhase = (t % beatPeriod) / beatPeriod;
            const kickFreq = 48 + 85 * Math.exp(-beatPhase * 22);
            kickPh += (twoPi * kickFreq) / sr;
            const kick = Math.sin(kickPh) * Math.exp(-beatPhase * 7.5) * 0.42;
            const bassNote = (curBeat % 8 < 4) ? 55 : ((curBeat % 8 < 6) ? 65.41 : 73.42);
            const rawPad = Math.sin(twoPi * bassNote * t) + 0.5 * Math.sin(twoPi * bassNote * 2 * t) + 0.25 * Math.sin(twoPi * bassNote * 3 * t);
            const pad = padLp(rawPad) * 0.14;
            L[i] = (crowdLpL(pinkL()) + pinkL() * 0.35) * wave + kick + pad;
            R[i] = (crowdLpR(pinkR()) + pinkR() * 0.35) * wave + kick + pad;
          }
          addMurmur(L, R, sr, rand, 28, 1.2, 0.42);
          break;
        }

        case 'party': {
          // Warm muffled house-party bassline + lively party crowd chatter + subtle glass clinks
          const bassLp = makeBiquad('lp', 135, sr, 1.1);
          const roomL = makeBiquad('lp', 950, sr, 0.7);
          const roomR = makeBiquad('lp', 950, sr, 0.7);
          const beat = 0.48; // ~125 BPM
          const notes = [55, 55, 65.41, 73.42, 65.41, 55, 49.0, 55];
          let kickPh = 0;
          let bassPh = 0;
          let prevBeat = -1;
          for (let i = 0; i < len; i++) {
            const t = i / sr;
            const curBeat = Math.floor(t / beat);
            if (curBeat !== prevBeat) {
              prevBeat = curBeat;
              kickPh = 0;
            }
            const stepIdx = curBeat % notes.length;
            const bPhase = (t % beat) / beat;
            const kickFreq = 46 + 78 * Math.exp(-bPhase * 24);
            kickPh += (twoPi * kickFreq) / sr;
            const kick = Math.sin(kickPh) * Math.exp(-bPhase * 7.0);
            bassPh += (twoPi * notes[stepIdx]) / sr;
            const subWave = Math.sin(bassPh) + 0.45 * Math.sin(2 * bassPh) + 0.2 * Math.sin(3 * bassPh);
            const bass = bassLp(subWave) * (0.3 + 0.5 * Math.sin(Math.PI * bPhase)) * 0.32;
            const groove = (kick * 0.42 + bass) * 0.65;
            L[i] = roomL(pinkL()) * 0.28 + groove;
            R[i] = roomR(pinkR()) * 0.28 + groove;
          }
          addMurmur(L, R, sr, rand, 32, 1.08, 0.58);
          // Occasional subtle glass clinks in the room
          const clinks = Math.max(2, Math.round(seconds * 0.9));
          for (let c = 0; c < clinks; c++) {
            const pos = Math.floor(rand() * Math.max(1, len - 1200));
            const f1 = 2400 + rand() * 900;
            const pan = rand() * 1.4 - 0.7;
            const bp = makeBiquad('bp', f1, sr, 6.0);
            for (let k = 0; k < 700 && pos + k < len; k++) {
              const tt = k / sr;
              const env = Math.exp(-tt * 55);
              addPan(L, R, pos + k, bp(rand() * 2 - 1) * env * 0.22, pan);
            }
          }
          break;
        }

        case 'stadium': {
          // Massive open-air stadium roar + whistles + rhythmic chanting swells
          const bpL = makeBiquad('bp', 850, sr, 0.65);
          const bpR = makeBiquad('bp', 950, sr, 0.65);
          for (let i = 0; i < len; i++) {
            const t = i / sr;
            const swell = 0.65 + 0.35 * Math.sin(twoPi * 0.22 * t) * Math.sin(twoPi * 0.07 * t);
            L[i] = (bpL(pinkL()) + 0.35 * pinkL()) * swell;
            R[i] = (bpR(pinkR()) + 0.35 * pinkR()) * swell;
          }
          addMurmur(L, R, sr, rand, 26, 1.15, 0.42);
          break;
        }

        case 'ocean': {
          // Rolling surf waves crashing & receding across stereo field
          const lpL = makeBiquad('lp', 600, sr, 0.7);
          const lpR = makeBiquad('lp', 650, sr, 0.7);
          const hissL = makeBiquad('bp', 1800, sr, 0.8);
          const hissR = makeBiquad('bp', 1950, sr, 0.8);
          for (let i = 0; i < len; i++) {
            const t = i / sr;
            const wave1 = Math.pow(0.5 + 0.5 * Math.sin(twoPi * 0.14 * t), 2.2);
            const wave2 = Math.pow(0.5 + 0.5 * Math.sin(twoPi * 0.11 * t + 1.7), 2.2);
            const pL = pinkL(), pR = pinkR();
            L[i] = lpL(pL) * (0.28 + 0.85 * wave1) + hissL(pL) * 0.45 * wave1;
            R[i] = lpR(pR) * (0.28 + 0.85 * wave2) + hissR(pR) * 0.45 * wave2;
          }
          break;
        }

        case 'rain': {
          // Warm steady rainfall wash + natural water droplet patters
          const washL = makeBiquad('lp', 2800, sr, 0.7);
          const washR = makeBiquad('lp', 2900, sr, 0.7);
          const bodyL = makeBiquad('bp', 1100, sr, 0.65);
          const bodyR = makeBiquad('bp', 1200, sr, 0.65);
          for (let i = 0; i < len; i++) {
            const pL = pinkL(), pR = pinkR();
            L[i] = pL * 0.48 + washL(pL) * 0.32 + bodyL(rand() * 2 - 1) * 0.14;
            R[i] = pR * 0.48 + washR(pR) * 0.32 + bodyR(rand() * 2 - 1) * 0.14;
          }
          const drops = Math.round(seconds * 55);
          for (let d = 0; d < drops; d++) {
            const pos = Math.floor(rand() * Math.max(1, len - 320));
            const freq = 900 + rand() * 1900;
            const pan = rand() * 1.6 - 0.8;
            const dropBp = makeBiquad('bp', freq, sr, 2.2);
            const dLen = 90 + Math.floor(rand() * 140);
            for (let k = 0; k < dLen && pos + k < len; k++) {
              const env = Math.sin((Math.PI * k) / dLen) * Math.exp(-k / 32);
              const s = dropBp(rand() * 2 - 1) * env * 0.28;
              addPan(L, R, pos + k, s, pan);
            }
          }
          break;
        }

        case 'thunderstorm': {
          // Heavy rain + rolling low-frequency thunder claps with smooth multi-echo envelope
          const rainSpec = SC.renderScene('rain', sr, seconds, seed + 7);
          L.set(rainSpec[0]);
          R.set(rainSpec[1]);
          const thunderLpL = makeBiquad('lp', 135, sr, 0.85);
          const thunderLpR = makeBiquad('lp', 135, sr, 0.85);
          const crackLp = makeBiquad('lp', 750, sr, 0.7);
          const numClaps = Math.max(1, Math.round(seconds / 2.8));
          for (let c = 0; c < numClaps; c++) {
            const start = Math.floor(((c + 0.15 + rand() * 0.25) / numClaps) * len);
            const durSamples = Math.min(len - start, Math.round((1.8 + rand() * 1.4) * sr));
            const pan = (rand() - 0.5) * 0.75;
            for (let k = 0; k < durSamples; k++) {
              const t = k / sr;
              const attack = Math.min(1, t / 0.025);
              const roll = 0.65 + 0.35 * Math.sin(twoPi * 2.4 * t + Math.sin(twoPi * 0.9 * t));
              const env = attack * Math.exp(-t * 1.35) * roll;
              const crackEnv = attack * Math.exp(-t * 12) * 0.45;
              const crack = crackLp(rand() * 2 - 1) * crackEnv;
              const rumbleL = thunderLpL(rand() * 2 - 1) * env * 3.0 + crack;
              const rumbleR = thunderLpR(rand() * 2 - 1) * env * 3.0 + crack;
              addPan(L, R, start + k, (rumbleL + rumbleR) * 0.5, pan);
            }
          }
          break;
        }

        case 'wind': {
          // Howling resonant wind gusts with sweeping bandpass filters
          let y1L = 0, y2L = 0, y1R = 0, y2R = 0;
          for (let i = 0; i < len; i++) {
            const t = i / sr;
            const gustL = 0.5 + 0.5 * Math.sin(twoPi * 0.23 * t + 0.3 * Math.sin(twoPi * 0.09 * t));
            const gustR = 0.5 + 0.5 * Math.sin(twoPi * 0.19 * t + 1.1 + 0.3 * Math.sin(twoPi * 0.08 * t));
            const fL = 260 + 520 * gustL;
            const fR = 280 + 540 * gustR;
            const r = 0.985;
            const cL = 2 * r * Math.cos((twoPi * fL) / sr);
            const cR = 2 * r * Math.cos((twoPi * fR) / sr);
            const xL = (rand() * 2 - 1) * (0.015 * (0.3 + gustL));
            const xR = (rand() * 2 - 1) * (0.015 * (0.3 + gustR));
            const outL = xL + cL * y1L - r * r * y2L;
            const outR = xR + cR * y1R - r * r * y2R;
            y2L = y1L; y1L = outL;
            y2R = y1R; y1R = outR;
            L[i] = outL + pinkL() * 0.15 * gustL;
            R[i] = outR + pinkR() * 0.15 * gustR;
          }
          break;
        }

        case 'city-street': {
          // Urban rumble + passing cars (Doppler whoosh) + occasional distant car horn
          const rumbleL = makeBiquad('lp', 220, sr, 0.7);
          const rumbleR = makeBiquad('lp', 220, sr, 0.7);
          for (let i = 0; i < len; i++) {
            L[i] = rumbleL(pinkL()) * 0.5;
            R[i] = rumbleR(pinkR()) * 0.5;
          }
          const numCars = Math.max(2, Math.round(seconds * 0.9));
          for (let c = 0; c < numCars; c++) {
            const center = Math.floor(((c + 0.3 + rand() * 0.4) / numCars) * len);
            const span = Math.round((1.1 + rand() * 0.7) * sr);
            const dir = rand() > 0.5 ? 1 : -1;
            const bp = makeBiquad('bp', 650 + rand() * 350, sr, 1.0);
            for (let k = -span; k < span; k++) {
              const idx = center + k;
              if (idx >= 0 && idx < len) {
                const u = k / span;
                const env = Math.exp(-u * u * 4.5);
                const pan = dir * u * 0.85;
                const s = bp(rand() * 2 - 1) * env * 0.55;
                addPan(L, R, idx, s, pan);
              }
            }
          }
          // Distant dual-tone car horn
          const hornStart = Math.floor(0.35 * len);
          const hornLen = Math.min(len - hornStart, Math.round(0.32 * sr));
          for (let k = 0; k < hornLen; k++) {
            const t = k / sr;
            const env = Math.sin((Math.PI * k) / hornLen);
            const h = (Math.sin(twoPi * 410 * t) + Math.sin(twoPi * 512 * t) + 0.3 * Math.sin(twoPi * 820 * t)) * env * 0.12;
            addPan(L, R, hornStart + k, h, 0.45);
          }
          break;
        }

        case 'cafe': {
          // Warm indoor room tone + cozy chatter + subtle ceramic cup & saucer ticks
          const roomL = makeBiquad('lp', 750, sr, 0.7);
          const roomR = makeBiquad('lp', 750, sr, 0.7);
          for (let i = 0; i < len; i++) {
            L[i] = roomL(pinkL()) * 0.28;
            R[i] = roomR(pinkR()) * 0.28;
          }
          addMurmur(L, R, sr, rand, 24, 1.04, 0.56);
          // Short damped ceramic & cutlery ticks (not long sine beeps)
          const clinks = Math.max(2, Math.round(seconds * 1.8));
          for (let c = 0; c < clinks; c++) {
            const pos = Math.floor(rand() * Math.max(1, len - 900));
            const f1 = 1900 + rand() * 1300;
            const pan = rand() * 1.4 - 0.7;
            const bp1 = makeBiquad('bp', f1, sr, 5.5);
            const bp2 = makeBiquad('bp', f1 * 1.62, sr, 6.5);
            for (let k = 0; k < 650 && pos + k < len; k++) {
              const t = k / sr;
              const env = Math.exp(-t * 85);
              const cl = (bp1(rand() * 2 - 1) + 0.6 * bp2(rand() * 2 - 1)) * env * 0.24;
              addPan(L, R, pos + k, cl, pan);
            }
          }
          break;
        }

        case 'office': {
          // Open office: soft HVAC air flow + realistic multi-desk typing bursts + quiet office murmur
          const hvacL = makeBiquad('lp', 280, sr, 0.75);
          const hvacR = makeBiquad('lp', 280, sr, 0.75);
          const airL = makeBiquad('bp', 620, sr, 0.7);
          const airR = makeBiquad('bp', 650, sr, 0.7);
          for (let i = 0; i < len; i++) {
            const pL = pinkL(), pR = pinkR();
            L[i] = hvacL(pL) * 0.42 + airL(pL) * 0.14;
            R[i] = hvacR(pR) * 0.42 + airR(pR) * 0.14;
          }
          // Two nearby coworkers typing in natural bursts with soft tactile switches
          const desks = [-0.45, 0.38];
          for (let d = 0; d < desks.length; d++) {
            let kt = 0.15 + rand() * 0.4 + d * 0.3;
            while (kt < seconds) {
              const burstEnd = kt + 0.8 + rand() * 2.2;
              while (kt < burstEnd && kt < seconds) {
                const big = rand() < 0.16;
                const at = Math.round(kt * sr);
                const bp = makeBiquad('bp', big ? 850 : 2100 + rand() * 1500, sr, 1.5);
                const lp = makeBiquad('lp', 3200, sr, 0.7);
                const amp = (0.22 + rand() * 0.22) * (d === 0 ? 1.0 : 0.75);
                const kPan = desks[d] + (rand() - 0.5) * 0.12;
                const n = Math.round(0.038 * sr);
                for (let k = 0; k < n && at + k < len; k++) {
                  const t = k / sr;
                  const env = (1 - Math.exp(-t / 0.0009)) * Math.exp(-t * (big ? 85 : 130));
                  const thock = Math.sin(twoPi * (big ? 175 : 290) * t) * Math.exp(-t * 110) * 0.45;
                  addPan(L, R, at + k, lp(bp(rand() * 2 - 1) + thock) * env * amp, kPan);
                }
                kt += 0.065 + rand() * 0.12;
              }
              kt += 0.6 + rand() * 1.8;
            }
          }
          addMurmur(L, R, sr, rand, 8, 0.96, 0.26);
          break;
        }

        case 'forest': {
          // Gentle rustling leaves in breeze + melodic chirping songbirds across stereo field
          const leafL = makeBiquad('bp', 1200, sr, 0.65);
          const leafR = makeBiquad('bp', 1350, sr, 0.65);
          const lowL = makeBiquad('lp', 420, sr, 0.7);
          const lowR = makeBiquad('lp', 420, sr, 0.7);
          for (let i = 0; i < len; i++) {
            const t = i / sr;
            const breeze = 0.55 + 0.35 * Math.sin(twoPi * 0.16 * t + 0.4 * Math.sin(twoPi * 0.07 * t));
            const pL = pinkL(), pR = pinkR();
            L[i] = (lowL(pL) * 0.28 + leafL(pL) * 0.22) * breeze;
            R[i] = (lowR(pR) * 0.28 + leafR(pR) * 0.22) * breeze;
          }
          const chirps = Math.max(5, Math.round(seconds * 3.8));
          for (let c = 0; c < chirps; c++) {
            const pos = Math.floor(rand() * Math.max(1, len - Math.round(0.25 * sr)));
            const dur = Math.round((0.065 + rand() * 0.11) * sr);
            const fStart = 2300 + rand() * 1700;
            const fEnd = fStart + (rand() - 0.38) * 1300;
            const modRate = 18 + rand() * 24;
            const pan = rand() * 1.6 - 0.8;
            let ph = 0;
            for (let k = 0; k < dur && pos + k < len; k++) {
              const u = k / dur;
              const env = Math.sin(Math.PI * u);
              const f = fStart + (fEnd - fStart) * u + 160 * Math.sin(twoPi * modRate * (k / sr));
              ph += (twoPi * f) / sr;
              addPan(L, R, pos + k, (Math.sin(ph) + 0.15 * Math.sin(2 * ph)) * env * 0.26, pan);
            }
          }
          break;
        }

        case 'night': {
          // Night cricket chorus (pulsed ~4.2kHz stridulation) + gentle night air
          const airL = makeBiquad('lp', 500, sr, 0.7);
          const airR = makeBiquad('lp', 500, sr, 0.7);
          for (let i = 0; i < len; i++) {
            const t = i / sr;
            const pulse1 = Math.max(0, Math.sin(twoPi * 3.6 * t)) * Math.max(0, Math.sin(twoPi * 28 * t));
            const pulse2 = Math.max(0, Math.sin(twoPi * 3.2 * t + 1.4)) * Math.max(0, Math.sin(twoPi * 26 * t));
            const crick1 = Math.sin(twoPi * 4150 * t) * pulse1 * 0.22;
            const crick2 = Math.sin(twoPi * 4380 * t) * pulse2 * 0.22;
            L[i] = airL(pinkL()) * 0.22 + crick1 + 0.3 * crick2;
            R[i] = airR(pinkR()) * 0.22 + crick2 + 0.3 * crick1;
          }
          break;
        }

        case 'campfire': {
          // Warm low flame convection + woody mid-range pops & crisp ember crackles
          const fireL = makeBiquad('lp', 280, sr, 0.75);
          const fireR = makeBiquad('lp', 280, sr, 0.75);
          const bodyL = makeBiquad('bp', 650, sr, 0.8);
          const bodyR = makeBiquad('bp', 700, sr, 0.8);
          for (let i = 0; i < len; i++) {
            const t = i / sr;
            const flicker = 0.78 + 0.22 * Math.sin(twoPi * 0.85 * t + 0.6 * Math.sin(twoPi * 0.31 * t));
            const pL = pinkL(), pR = pinkR();
            L[i] = (fireL(pL) * 0.55 + bodyL(pL) * 0.18) * flicker;
            R[i] = (fireR(pR) * 0.55 + bodyR(pR) * 0.18) * flicker;
          }
          const snaps = Math.round(seconds * 26);
          for (let s = 0; s < snaps; s++) {
            const pos = Math.floor(rand() * Math.max(1, len - 500));
            const pan = rand() * 1.2 - 0.6;
            const isWoodPop = rand() < 0.35;
            const bp = makeBiquad('bp', isWoodPop ? (750 + rand() * 900) : (2200 + rand() * 2200), sr, isWoodPop ? 1.8 : 1.4);
            const snapLen = isWoodPop ? (140 + Math.floor(rand() * 220)) : (60 + Math.floor(rand() * 140));
            const amp = (isWoodPop ? 0.38 : 0.28) * (0.6 + rand() * 0.6);
            for (let k = 0; k < snapLen && pos + k < len; k++) {
              const env = Math.sin((Math.PI * k) / snapLen) * Math.exp(-k / (isWoodPop ? 42 : 20));
              addPan(L, R, pos + k, bp(rand() * 2 - 1) * env * amp, pan);
            }
          }
          break;
        }

        case 'command-center': {
          // Mission control room air + subtle equipment hum + sparse telemetry pings + quiet controller murmur
          const fanL = makeBiquad('lp', 360, sr, 0.75);
          const fanR = makeBiquad('lp', 360, sr, 0.75);
          for (let i = 0; i < len; i++) {
            const t = i / sr;
            const hum = 0.03 * Math.sin(twoPi * 60 * t) + 0.015 * Math.sin(twoPi * 120 * t);
            L[i] = fanL(pinkL()) * 0.42 + hum;
            R[i] = fanR(pinkR()) * 0.42 + hum;
          }
          const bleeps = Math.max(2, Math.round(seconds * 1.1));
          const freqs = [987.77, 1174.66, 1318.5, 1567.98, 1975.5];
          const bleepMono = new Float32Array(len);
          for (let b = 0; b < bleeps; b++) {
            const pos = Math.floor(rand() * Math.max(1, len - Math.round(0.18 * sr)));
            const dur = Math.round((0.045 + rand() * 0.055) * sr);
            const f = freqs[Math.floor(rand() * freqs.length)];
            for (let k = 0; k < dur && pos + k < len; k++) {
              const env = Math.sin((Math.PI * k) / dur) * Math.exp(-k / (dur * 0.6));
              bleepMono[pos + k] += Math.sin(twoPi * f * (k / sr)) * env * 0.11;
            }
          }
          placeInRoom(L, R, bleepMono, 0.25, sr, 0.9);
          addMurmur(L, R, sr, rand, 9, 0.92, 0.26);
          break;
        }

        case 'spaceship': {
          // Deep warp-core hull resonance + pressurized bridge air-handler + sparse console confirmation tones
          const subL = makeBiquad('lp', 140, sr, 1.2);
          const subR = makeBiquad('lp', 140, sr, 1.2);
          const airL = makeBiquad('bp', 850, sr, 0.8);
          const airR = makeBiquad('bp', 900, sr, 0.8);
          let scanPh = 0;
          for (let i = 0; i < len; i++) {
            const t = i / sr;
            const lfo = Math.sin(twoPi * 0.22 * t);
            const pulse = 0.78 + 0.22 * Math.sin(twoPi * 0.55 * t);
            const droneL = (Math.sin(twoPi * 55 * t) + 0.45 * Math.sin(twoPi * 82.41 * t + 0.3 * lfo) + 0.2 * Math.sin(twoPi * 110.0 * t)) * pulse;
            const droneR = (Math.sin(twoPi * 55.15 * t) + 0.45 * Math.sin(twoPi * 82.25 * t - 0.3 * lfo) + 0.2 * Math.sin(twoPi * 109.85 * t)) * pulse;
            const scanFreq = 620 + 45 * Math.sin(twoPi * 0.4 * t);
            scanPh += (twoPi * scanFreq) / sr;
            const scanner = Math.sin(scanPh) * 0.012 * (0.5 + 0.5 * lfo);
            const pL = pinkL(), pR = pinkR();
            L[i] = subL(pL) * 0.65 + airL(pL) * 0.14 + droneL * 0.24 + scanner;
            R[i] = subR(pR) * 0.65 + airR(pR) * 0.14 + droneR * 0.24 + scanner;
          }
          // Occasional soft bridge console telemetry double-chirp
          const pings = Math.max(1, Math.round(seconds * 0.45));
          const pingNotes = [1046.5, 1318.5, 1567.98, 1760];
          for (let p = 0; p < pings; p++) {
            const pos = Math.floor(((p + 0.25 + rand() * 0.4) / pings) * Math.max(1, len - Math.round(0.25 * sr)));
            const f1 = pingNotes[Math.floor(rand() * pingNotes.length)];
            const f2 = f1 * 1.25;
            const pan = (rand() - 0.5) * 0.9;
            const d1 = Math.round(0.055 * sr);
            const d2 = Math.round(0.075 * sr);
            for (let k = 0; k < d1 && pos + k < len; k++) {
              const env = Math.sin((Math.PI * k) / d1);
              addPan(L, R, pos + k, Math.sin(twoPi * f1 * (k / sr)) * env * 0.045, pan);
            }
            const pos2 = pos + Math.round(0.07 * sr);
            for (let k = 0; k < d2 && pos2 + k < len; k++) {
              const env = Math.sin((Math.PI * k) / d2) * Math.exp(-k / (d2 * 0.7));
              addPan(L, R, pos2 + k, Math.sin(twoPi * f2 * (k / sr)) * env * 0.04, pan);
            }
          }
          break;
        }

        case 'underwater': {
          // Deep muffled hydrophone currents + soft rising muffled water bubbles
          const deepL = makeBiquad('lp', 240, sr, 1.1);
          const deepR = makeBiquad('lp', 260, sr, 1.1);
          const midL = makeBiquad('bp', 420, sr, 0.9);
          const midR = makeBiquad('bp', 450, sr, 0.9);
          for (let i = 0; i < len; i++) {
            const t = i / sr;
            const swellL = 0.65 + 0.35 * Math.sin(twoPi * 0.21 * t);
            const swellR = 0.65 + 0.35 * Math.sin(twoPi * 0.19 * t + 1.2);
            const pL = pinkL(), pR = pinkR();
            L[i] = (deepL(pL) * 0.85 + midL(pL) * 0.25) * swellL;
            R[i] = (deepR(pR) * 0.85 + midR(pR) * 0.25) * swellR;
          }
          const bubbles = Math.max(4, Math.round(seconds * 3.2));
          for (let b = 0; b < bubbles; b++) {
            const pos = Math.floor(rand() * Math.max(1, len - Math.round(0.12 * sr)));
            const dur = Math.round((0.028 + rand() * 0.04) * sr);
            const f0 = 260 + rand() * 380;
            const pan = rand() * 1.4 - 0.7;
            let ph = 0;
            for (let k = 0; k < dur && pos + k < len; k++) {
              const u = k / dur;
              const env = Math.sin(Math.PI * u) * Math.exp(-u * 1.4);
              const f = f0 * (1 + 0.65 * u * u);
              ph += (twoPi * f) / sr;
              addPan(L, R, pos + k, Math.sin(ph) * env * 0.14, pan);
            }
          }
          break;
        }

        case 'train': {
          // Warm interior coach rumble + low-mid metallic rail joint thock-thock ("ba-dum... ba-dum")
          const carL = makeBiquad('lp', 240, sr, 0.8);
          const carR = makeBiquad('lp', 240, sr, 0.8);
          const bodyL = makeBiquad('bp', 420, sr, 0.8);
          const bodyR = makeBiquad('bp', 440, sr, 0.8);
          const thudLp = makeBiquad('lp', 260, sr, 1.3);
          const clackBp = makeBiquad('bp', 580, sr, 1.4);
          const cycle = 0.92; // seconds per rail joint pair
          for (let i = 0; i < len; i++) {
            const t = i / sr;
            const phase = t % cycle;
            const d1 = Math.exp(-Math.pow((phase - 0.06) / 0.014, 2));
            const d2 = Math.exp(-Math.pow((phase - 0.19) / 0.014, 2));
            const d3 = Math.exp(-Math.pow((phase - 0.50) / 0.016, 2)) * 0.72;
            const d4 = Math.exp(-Math.pow((phase - 0.63) / 0.016, 2)) * 0.72;
            const clackEnv = d1 + d2 + d3 + d4;
            const n = rand() * 2 - 1;
            const clack = (thudLp(n) * 0.9 + clackBp(n) * 0.55) * clackEnv * 0.75;
            const sway = 0.82 + 0.18 * Math.sin(twoPi * 0.48 * t);
            const pL = pinkL(), pR = pinkR();
            L[i] = (carL(pL) * 0.8 + bodyL(pL) * 0.25) * sway + clack;
            R[i] = (carR(pR) * 0.8 + bodyR(pR) * 0.25) * sway + clack * 0.92;
          }
          break;
        }

        case 'living-room-tv': {
          // Warm living room tone + muffled TV across the room + quiet room activity
          const roomL = makeBiquad('lp', 550, sr, 0.7);
          const roomR = makeBiquad('lp', 550, sr, 0.7);
          for (let i = 0; i < len; i++) {
            L[i] = roomL(pinkL()) * 0.22;
            R[i] = roomR(pinkR()) * 0.22;
          }
          const tv = new Float32Array(len);
          let pos = Math.round(0.05 * sr);
          while (pos < len) {
            const base = rand() < 0.5 ? 115 : 195;
            const end = Math.min(len, pos + Math.round((0.8 + rand() * 1.8) * sr));
            let p = pos;
            while (p < end) {
              const sylLen = Math.round((0.08 + rand() * 0.15) * sr);
              const f0 = base * (0.88 + rand() * 0.28);
              const bp1 = makeBiquad('bp', 380 + rand() * 380, sr, 2.0);
              const bp2 = makeBiquad('bp', 950 + rand() * 1100, sr, 2.3);
              let ph = 0;
              for (let k = 0; k < sylLen && p + k < len; k++) {
                const u = k / sylLen;
                ph += (twoPi * f0 * (1 + 0.08 * (0.5 - u))) / sr;
                const saw = Math.sin(ph) + 0.6 * Math.sin(2 * ph) + 0.4 * Math.sin(3 * ph) + 0.25 * Math.sin(4 * ph) + 0.15 * Math.sin(5 * ph);
                const src = saw * 0.5 + (rand() * 2 - 1) * 0.45;
                tv[p + k] += (bp1(src) * 0.8 + bp2(src) * 0.55) * Math.sin(Math.PI * u) * 0.45;
              }
              p += sylLen + Math.round(rand() * 0.055 * sr);
            }
            pos = end + Math.round((0.18 + rand() * 0.45) * sr);
          }
          // Muffled small TV speaker response (300 Hz - 1650 Hz), placed across the room
          const tvHp = makeBiquad('hp', 300, sr, 0.7);
          const tvLp = makeBiquad('lp', 1650, sr, 0.7);
          for (let i = 0; i < len; i++) tv[i] = tvLp(tvHp(tv[i])) * 0.75;
          placeInRoom(L, R, tv, 0.45, sr, 1.0);
          addMurmur(L, R, sr, rand, 4, 0.95, 0.14);
          break;
        }

        case 'dog-barking': {
          // A medium-large dog barking "woof" bursts inside the house. Source-filter model like a speech
          // synthesizer: jittery glottal pulses with period-doubling roughness + pulse-synchronous breath
          // noise, through a cascade of broad mouth formants that open and close, a chest thump at the onset,
          // and a short room tail. (Low f0 ~180-240 Hz, rough and noisy: a clean high buzz sounds like a toy.)
          const roomL = makeBiquad('lp', 500, sr, 0.7);
          const roomR = makeBiquad('lp', 500, sr, 0.7);
          for (let i = 0; i < len; i++) {
            L[i] = roomL(pinkL()) * 0.12;
            R[i] = roomR(pinkR()) * 0.12;
          }
          const dog = new Float32Array(len);
          const dogF0 = 180 + rand() * 60;
          const formants = [600 + rand() * 120, 1300 + rand() * 200, 2550 + rand() * 300, 3500 + rand() * 300];
          const bandwidths = [160, 220, 300, 380];
          const T = 1 / sr;
          const bark = function (start, f0, dur, amp) {
            const n = Math.round(dur * sr);
            const tmp = new Float32Array(n);
            const y1 = [0, 0, 0, 0];
            const y2 = [0, 0, 0, 0];
            const hp = makeBiquad('hp', 90, sr, 0.7);
            const peakT = 0.03 + rand() * 0.015;
            let ph = 0.99;
            let periodScale = 1;
            let pulseAmp = 1;
            let pulseIdx = 0;
            let gPrev = 0;
            let peak = 1e-9;
            for (let k = 0; k < n; k++) {
              const t = k * T;
              const u = k / n;
              // Pitch: fast rise to a peak, then a slower fall
              const contour = t < peakT
                ? 0.78 + 0.37 * Math.pow(t / peakT, 0.7)
                : 1.15 - 0.4 * ((t - peakT) / Math.max(1e-3, dur - peakT));
              ph += f0 * contour * periodScale * T;
              if (ph >= 1) {
                ph -= Math.floor(ph);
                pulseIdx++;
                periodScale = 1 + 0.05 * (rand() * 2 - 1); // jitter
                pulseAmp = (0.7 + 0.3 * rand()) * (pulseIdx % 2 ? 0.65 : 1); // shimmer + period doubling
              }
              // Glottal flow pulse (opens 0..0.55, closes 0.55..0.7, then shut); excitation is its derivative
              let g = 0;
              if (ph < 0.55) g = 0.5 * (1 - Math.cos((Math.PI * ph) / 0.55));
              else if (ph < 0.7) g = Math.cos((Math.PI / 2) * ((ph - 0.55) / 0.15));
              g *= pulseAmp;
              const dg = (g - gPrev) * 8;
              gPrev = g;
              const onset = Math.exp(-t / 0.012);
              const breath = (rand() * 2 - 1) * (0.35 + 0.65 * g) * (0.55 + 1.2 * onset);
              let x = dg + breath * 0.9;
              // Cascade formant resonators; F1/F2 rise as the mouth opens and fall as it closes
              const open = Math.sin(Math.PI * Math.min(1, u * 1.15));
              for (let r = 0; r < 4; r++) {
                const fr = formants[r] * (r < 2 ? 0.8 + 0.3 * open : 1);
                const c = -Math.exp(-2 * Math.PI * bandwidths[r] * T);
                const b = 2 * Math.exp(-Math.PI * bandwidths[r] * T) * Math.cos(2 * Math.PI * fr * T);
                const y = (1 - b - c) * x + b * y1[r] + c * y2[r];
                y2[r] = y1[r];
                y1[r] = y;
                x = y;
              }
              const attack = 1 - Math.exp(-t / 0.005);
              const release = t > dur * 0.6 ? Math.exp(-(t - dur * 0.6) / (dur * 0.1)) : 1;
              tmp[k] = hp(x) * attack * release;
              const a = Math.abs(tmp[k]);
              if (a > peak) peak = a;
            }
            const gain = amp / peak;
            let thumpPh = 0;
            for (let k = 0; k < n && start + k < len; k++) {
              const t = k * T;
              thumpPh += (2 * Math.PI * (95 + 20 * Math.exp(-t / 0.02))) * T;
              const thump = Math.sin(thumpPh) * Math.exp(-t / 0.035) * 0.3 * amp;
              dog[start + k] += tmp[k] * gain + thump;
            }
          };
          let t0 = 0.15 + rand() * 0.3;
          while (t0 < seconds) {
            const count = 1 + Math.floor(rand() * 3);
            let bt = t0;
            for (let b = 0; b < count; b++) {
              const last = b === count - 1 && count > 1;
              bark(Math.round(bt * sr), dogF0 * (0.92 + rand() * 0.16) * (last ? 0.93 : 1), 0.17 + rand() * 0.09, 0.75 + rand() * 0.25);
              bt += 0.3 + rand() * 0.16;
            }
            t0 = bt + 1.2 + rand() * 3;
          }
          // Short diffuse room tail (Schroeder: 4 damped combs + 2 allpasses per side, RT ~0.5 s)
          const roomTail = function (delaysMs) {
            const out = new Float32Array(len);
            const combs = delaysMs.map(function (ms) {
              const D = Math.round(ms * 0.001 * sr);
              return { buf: new Float32Array(D), i: 0, g: Math.pow(10, (-3 * D) / (0.5 * sr)), lp: 0 };
            });
            const aps = [0.005, 0.0017].map(function (sec) {
              return { buf: new Float32Array(Math.round(sec * sr)), i: 0 };
            });
            for (let i = 0; i < len; i++) {
              let s = 0;
              for (let c = 0; c < combs.length; c++) {
                const cb = combs[c];
                const y = cb.buf[cb.i];
                cb.lp = cb.lp * 0.35 + y * 0.65;
                cb.buf[cb.i] = dog[i] + cb.lp * cb.g;
                cb.i = (cb.i + 1) % cb.buf.length;
                s += y;
              }
              s *= 0.25;
              for (let a = 0; a < aps.length; a++) {
                const ap = aps[a];
                const delayed = ap.buf[ap.i];
                const y = -0.7 * s + delayed;
                ap.buf[ap.i] = s + 0.7 * y;
                ap.i = (ap.i + 1) % ap.buf.length;
                s = y;
              }
              out[i] = s;
            }
            return out;
          };
          const tailL = roomTail([29.7, 37.1, 41.1, 43.7]);
          const tailR = roomTail([31.3, 35.9, 40.3, 45.1]);
          placeInRoom(L, R, dog, 0.35 - rand() * 0.7, sr, 0.8);
          for (let i = 0; i < len; i++) {
            L[i] += tailL[i] * 0.35;
            R[i] += tailR[i] * 0.35;
          }
          break;
        }

        case 'fan': {
          // Electric fan: warm steady airflow whoosh with gentle blade-rate buffeting and soft motor hum
          const airL = makeBiquad('lp', 850, sr, 0.7);
          const airR = makeBiquad('lp', 900, sr, 0.7);
          const bodyL = makeBiquad('bp', 220, sr, 0.85);
          const bodyR = makeBiquad('bp', 235, sr, 0.85);
          const bladeHz = 16.5 + rand() * 3;
          for (let i = 0; i < len; i++) {
            const t = i / sr;
            const flutL = 1 + 0.09 * Math.sin(twoPi * bladeHz * t) + 0.03 * Math.sin(twoPi * bladeHz * 2 * t + 0.7);
            const flutR = 1 + 0.09 * Math.sin(twoPi * bladeHz * t + 0.5) + 0.03 * Math.sin(twoPi * bladeHz * 2 * t + 1.2);
            const hum = 0.018 * Math.sin(twoPi * 120 * t) + 0.008 * Math.sin(twoPi * 240 * t);
            const pL = pinkL(), pR = pinkR();
            L[i] = (airL(pL) * 0.65 + bodyL(pL) * 0.55) * flutL + hum;
            R[i] = (airR(pR) * 0.65 + bodyR(pR) * 0.55) * flutR + hum;
          }
          break;
        }

        case 'vacuum': {
          // Vacuum cleaner moving back and forth in the next room: motor whine + airflow roar, muffled by a wall
          const airHp = makeBiquad('hp', 400, sr, 0.7);
          const wall = makeBiquad('lp', 2600, sr, 0.7);
          const vac = new Float32Array(len);
          let ph = 0;
          for (let i = 0; i < len; i++) {
            const t = i / sr;
            const move = 0.75 + 0.25 * Math.sin(twoPi * 0.45 * t);
            ph += (twoPi * 520 * (1 + 0.015 * Math.sin(twoPi * 0.45 * t + 1))) / sr;
            const motor = (0.5 * Math.sin(ph) + 0.3 * Math.sin(2 * ph) + 0.2 * Math.sin(3 * ph) + 0.1 * Math.sin(5 * ph)) * 0.15;
            vac[i] = wall(motor + airHp(rand() * 2 - 1) * 0.6 + pinkL() * 0.3) * move;
          }
          placeInRoom(L, R, vac, -0.3, sr, 0.8);
          for (let i = 0; i < len; i++) {
            L[i] += pinkR() * 0.02;
            R[i] += pinkR() * 0.02;
          }
          break;
        }

        case 'keyboard-typing': {
          // Someone typing at a desk nearby: bursts of key clicks with the odd space-bar thunk
          const roomL = makeBiquad('lp', 400, sr, 0.7);
          const roomR = makeBiquad('lp', 400, sr, 0.7);
          for (let i = 0; i < len; i++) {
            L[i] = roomL(pinkL()) * 0.08;
            R[i] = roomR(pinkR()) * 0.08;
          }
          const deskPan = -0.35 + rand() * 0.2;
          let kt = 0.1;
          while (kt < seconds) {
            const burstEnd = kt + 1 + rand() * 3;
            while (kt < burstEnd && kt < seconds) {
              const big = rand() < 0.15;
              const at = Math.round(kt * sr);
              const bp = makeBiquad('bp', big ? 900 : 2200 + rand() * 1800, sr, 1.6);
              const amp = 0.5 + rand() * 0.5;
              const kPan = deskPan + (rand() - 0.5) * 0.15;
              const n = Math.round(0.05 * sr);
              for (let k = 0; k < n && at + k < len; k++) {
                const t = k / sr;
                const env = (1 - Math.exp(-t / 0.0008)) * Math.exp(-t * (big ? 70 : 110));
                const thock = Math.sin(twoPi * (big ? 180 : 320) * t) * Math.exp(-t * 90) * 0.6;
                addPan(L, R, at + k, (bp(rand() * 2 - 1) * 1.2 + thock) * env * amp, kPan);
              }
              kt += 0.07 + rand() * 0.11;
            }
            kt += 0.4 + rand() * 1.6;
          }
          break;
        }

        case 'phone-ringing': {
          // Office desk phone ringing nearby: electronic trill, ring-ring then a pause
          const roomL = makeBiquad('lp', 500, sr, 0.7);
          const roomR = makeBiquad('lp', 500, sr, 0.7);
          for (let i = 0; i < len; i++) {
            L[i] = roomL(pinkL()) * 0.1;
            R[i] = roomR(pinkR()) * 0.1;
          }
          const ring = new Float32Array(len);
          let ph = 0;
          let gate = 0;
          for (let i = 0; i < len; i++) {
            const t = i / sr;
            const c = t % 4.0;
            const on = (c > 0.15 && c < 1.15) || (c > 1.45 && c < 2.45);
            gate += ((on ? 1 : 0) - gate) * 0.004;
            ph += (twoPi * (((t * 16) % 1) < 0.5 ? 1000 : 1250)) / sr;
            ring[i] = (0.6 * Math.sin(ph) + 0.12 * Math.sin(3 * ph)) * 0.3 * gate;
          }
          placeInRoom(L, R, ring, 0.4, sr, 1.0);
          break;
        }

        case 'construction': {
          // Building site: diesel engine rumble, hammer strikes, jackhammer bursts, distant saw, and soft backup beeper
          const rumL = makeBiquad('lp', 150, sr, 0.8);
          const rumR = makeBiquad('lp', 150, sr, 0.8);
          for (let i = 0; i < len; i++) {
            const t = i / sr;
            const chug = 0.65 + 0.35 * Math.sin(twoPi * 22 * t);
            L[i] = rumL(pinkL()) * 0.85 * chug;
            R[i] = rumR(pinkR()) * 0.85 * chug;
          }
          const impact = function (start, pan, amp) {
            const s = 0.9 + rand() * 0.2;
            const parts = [980 * s, 2150 * s, 3320 * s];
            const lp = makeBiquad('lp', 2400, sr, 0.8);
            const n = Math.round(0.11 * sr);
            for (let k = 0; k < n && start + k < len; k++) {
              const t = k / sr;
              let ring = 0;
              for (let j = 0; j < parts.length; j++) ring += Math.sin(twoPi * parts[j] * t) / (j + 1);
              const v = lp(ring * Math.exp(-t * 48) * 0.35 + (rand() * 2 - 1) * Math.exp(-t * 320) * 0.65);
              addPan(L, R, start + k, v * amp, pan);
            }
          };
          const hammerPan = -0.5 + rand() * 0.3;
          let ht = 0.1 + rand() * 0.3;
          while (ht < seconds) {
            const strikes = 3 + Math.floor(rand() * 5);
            for (let s = 0; s < strikes; s++) {
              impact(Math.round((ht + s * (0.45 + rand() * 0.12)) * sr), hammerPan, 0.55 + rand() * 0.25);
            }
            ht += strikes * 0.55 + 0.8 + rand() * 2.5;
          }
          let jt = 1.0 + rand() * 2;
          while (jt < seconds) {
            const dur = 1.2 + rand() * 1.8;
            const jPan = 0.45 + rand() * 0.3;
            const bp = makeBiquad('bp', 580 + rand() * 240, sr, 1.1);
            const start = Math.round(jt * sr);
            const n = Math.round(dur * sr);
            for (let k = 0; k < n && start + k < len; k++) {
              const t = k / sr;
              const hit = Math.exp(-((t * 21) % 1) * 8);
              const ramp = Math.min(1, t / 0.08, (dur - t) / 0.08);
              addPan(L, R, start + k, bp(rand() * 2 - 1) * hit * ramp * 0.78, jPan);
            }
            jt += dur + 2.5 + rand() * 4;
          }
          let st = 3 + rand() * 3;
          while (st < seconds) {
            const dur = 1.4 + rand() * 1.4;
            const sPan = -0.2 + rand() * 0.4;
            const bp = makeBiquad('bp', 1450, sr, 1.4);
            const distLp = makeBiquad('lp', 1950, sr, 0.7);
            const start = Math.round(st * sr);
            const n = Math.round(dur * sr);
            let ph = 0;
            for (let k = 0; k < n && start + k < len; k++) {
              const t = k / sr;
              const u = t / dur;
              const cutting = u > 0.25 && u < 0.78;
              const spin = Math.max(0, Math.min(1, t / 0.35, (dur - t) / 0.45));
              ph += (twoPi * 1650 * (0.7 + 0.3 * spin) * (cutting ? 0.86 : 1)) / sr;
              const v = distLp(Math.sin(ph) * 0.09 + bp(rand() * 2 - 1) * (cutting ? 0.38 : 0.16)) * spin * 0.55;
              addPan(L, R, start + k, v, sPan);
            }
            st += dur + 4 + rand() * 5;
          }
          const beepStart = Math.min(seconds * 0.4, 2.0);
          const beepLp = makeBiquad('lp', 1450, sr, 0.7);
          for (let i = Math.round(beepStart * sr); i < Math.min(len, Math.round((beepStart + 4.5) * sr)); i++) {
            const t = i / sr;
            const c = (t - beepStart) % 0.9;
            const env = c < 0.42 ? Math.min(1, c / 0.015, (0.42 - c) / 0.02) : 0;
            addPan(L, R, i, beepLp(Math.sin(twoPi * 1020 * t) * env) * 0.055, 0.65);
          }
          break;
        }

        case 'siren': {
          // Emergency siren passing on a nearby street (wail sweep + Doppler shift) over traffic rumble
          const rumL = makeBiquad('lp', 200, sr, 0.7);
          const rumR = makeBiquad('lp', 200, sr, 0.7);
          const period = Math.max(8, Math.min(18, seconds));
          let ph = 0;
          for (let i = 0; i < len; i++) {
            const t = i / sr;
            const x = ((t % period) / period - 0.5) * 2; // -1 far left .. 0 passing .. 1 far right
            const prox = 0.2 + 0.8 * Math.exp(-Math.pow(x / 0.35, 2));
            const doppler = 1 + 0.035 * Math.tanh(-x * 4);
            const wail = 0.5 - 0.5 * Math.cos((twoPi * t) / 3.6);
            ph += (twoPi * (650 + 650 * wail) * doppler) / sr;
            const v = (Math.sin(ph) + 0.3 * Math.sin(2 * ph) + 0.15 * Math.sin(3 * ph)) * 0.22 * prox;
            L[i] = rumL(pinkL()) * 0.4;
            R[i] = rumR(pinkR()) * 0.4;
            addPan(L, R, i, v, x * 0.8);
          }
          break;
        }

        case 'airport-taxiway': {
          // Active airport apron/taxiway: deep turbofan bypass roar + resonant compressor air whine + taxi pass-by
          const subL = makeBiquad('lp', 180, sr, 0.8);
          const subR = makeBiquad('lp', 180, sr, 0.8);
          const jetL = makeBiquad('bp', 380, sr, 0.75);
          const jetR = makeBiquad('bp', 410, sr, 0.75);
          const comp1 = makeBiquad('bp', 1180, sr, 5.5);
          const comp2 = makeBiquad('bp', 2150, sr, 4.5);
          const airLp = makeBiquad('lp', 1750, sr, 0.7);
          const farL = makeBiquad('lp', 680, sr, 0.7);
          const farR = makeBiquad('lp', 680, sr, 0.7);
          const period = Math.max(9, Math.min(16, seconds));
          const takeoffAt = seconds * 0.58;
          let ph1 = 0;
          for (let i = 0; i < len; i++) {
            const t = i / sr;
            const cyc = (t % period) / period;
            const near = 0.45 + 0.55 * Math.sin(Math.PI * cyc);
            const doppler = 1 + 0.045 * Math.cos(Math.PI * cyc);
            ph1 += (twoPi * 1180 * doppler) / sr;
            const wNoise = rand() * 2 - 1;
            const turbine = (comp1(wNoise) * 0.32 + comp2(wNoise) * 0.18 + Math.sin(ph1) * 0.012) * near;
            const passRush = airLp(wNoise) * 0.18 * near * near;
            const takeoff = Math.exp(-Math.pow((t - takeoffAt) / 2.8, 2)) * 0.65;
            const pL = pinkL(), pR = pinkR();
            L[i] = (subL(pL) * 0.75 + jetL(pL) * 0.42) * (0.68 + 0.32 * near) + farL(pL) * takeoff;
            R[i] = (subR(pR) * 0.75 + jetR(pR) * 0.42) * (0.68 + 0.32 * near) + farR(pR) * takeoff;
            addPan(L, R, i, turbine + passRush, -0.75 + 1.5 * cyc);
          }
          // Subtle distant ground-tug warning beeps (band-limited and soft)
          const beeps = Math.max(1, Math.round(seconds / 8));
          const tugLp = makeBiquad('lp', 1400, sr, 0.7);
          for (let b = 0; b < beeps; b++) {
            const at = Math.floor((0.2 + 0.65 * (b / beeps) + rand() * 0.1) * Math.max(1, len - sr));
            const bPan = rand() * 1.2 - 0.6;
            const dur = Math.round(0.75 * sr);
            for (let k = 0; k < dur && at + k < len; k++) {
              const t = k / sr;
              const c = t % 0.38;
              const env = c < 0.17 ? Math.min(1, c / 0.012, (0.17 - c) / 0.015) : 0;
              addPan(L, R, at + k, tugLp(Math.sin(twoPi * 1120 * t) * env) * 0.028, bPan);
            }
          }
          break;
        }

        case 'helicopter': {
          // Helicopter flyover: deep main-rotor blade thump (~6.4 Hz) + tail-rotor buzz + rotor-wash rumble
          const washL = makeBiquad('lp', 220, sr, 0.8);
          const washR = makeBiquad('lp', 220, sr, 0.8);
          const thumpLp = makeBiquad('lp', 145, sr, 1.35);
          const slapBp = makeBiquad('bp', 340, sr, 1.15);
          const turbBp = makeBiquad('bp', 1450, sr, 3.2);
          const period = Math.max(8, Math.min(16, seconds));
          let rotorPh = 0;
          let thumpWavePh = 0;
          for (let i = 0; i < len; i++) {
            const t = i / sr;
            const cyc = (t % period) / period;
            const prox = 0.35 + 0.65 * Math.exp(-Math.pow((cyc - 0.5) / 0.25, 2));
            const doppler = 1 + 0.04 * Math.tanh((0.5 - cyc) * 5);
            rotorPh += (6.4 * doppler) / sr;
            const bladePhase = rotorPh % 1;
            const bladeEnv = Math.exp(-bladePhase * 9.5) * Math.min(1, bladePhase / 0.04);
            thumpWavePh += (twoPi * (78 + 28 * bladeEnv) * doppler) / sr;
            const w = rand() * 2 - 1;
            const bladeHit = (Math.sin(thumpWavePh) * 0.55 + thumpLp(w) * 0.9 + slapBp(w) * 0.65) * bladeEnv;
            const turbine = turbBp(w) * 0.14;
            const v = (bladeHit * 1.15 + turbine) * prox;
            L[i] = washL(pinkL()) * 0.55 * prox;
            R[i] = washR(pinkR()) * 0.55 * prox;
            addPan(L, R, i, v, -0.82 + 1.64 * cyc);
          }
          break;
        }

        case 'hospital-room': {
          // Patient room: ventilation air, a bedside heart monitor, a ventilator breathing, a faint mains buzz
          // from the machines, an infusion pump chirping now and then, and the ward murmuring outside the door
          const airL = makeBiquad('lp', 300, sr, 0.7);
          const airR = makeBiquad('lp', 300, sr, 0.7);
          const hissL = makeBiquad('bp', 900, sr, 0.7);
          const hissR = makeBiquad('bp', 950, sr, 0.7);
          for (let i = 0; i < len; i++) {
            const pL = pinkL();
            const pR = pinkR();
            const buzz = (Math.sin(twoPi * 120 * i / sr) + 0.4 * Math.sin(twoPi * 240 * i / sr)) * 0.006;
            L[i] = airL(pL) * 0.22 + hissL(pL) * 0.05 + buzz;
            R[i] = airR(pR) * 0.22 + hissR(pR) * 0.05 + buzz * 0.8;
          }
          const beeps = new Float32Array(len);
          addMonitorBeeps(beeps, sr, rand, 70 + rand() * 8, 950, 0.3, 0.2 + rand() * 0.4);
          placeInRoom(L, R, filterInPlace(beeps, makeBiquad('bp', 1400, sr, 0.55)), -0.35, sr, 0.8);
          const vent = new Float32Array(len);
          addVentilator(vent, sr, rand, 0.2);
          placeInRoom(L, R, vent, 0.3, sr, 0.6);
          const pump = new Float32Array(len);
          for (let t = 3 + rand() * 4; t < seconds; t += 12 + rand() * 6) {
            for (let b = 0; b < 3; b++) addBell(pump, sr, t + b * 0.16, 2300, 0.09, 0.12);
          }
          placeInRoom(L, R, pump, 0.55, sr, 0.7);
          const wardL = new Float32Array(len);
          const wardR = new Float32Array(len);
          addMurmur(wardL, wardR, sr, rand, 7, 0.95, 0.5);
          const doorL = makeBiquad('lp', 900, sr, 0.7);
          const doorR = makeBiquad('lp', 900, sr, 0.7);
          for (let i = 0; i < len; i++) {
            L[i] += doorL(wardL[i]) * 0.35;
            R[i] += doorR(wardR[i]) * 0.35;
          }
          break;
        }

        case 'hospital-hallway': {
          // Busy ward corridor: hard-floor room tone, staff talking, people walking past, a cart, several
          // monitors beeping from the rooms, a phone at the nurses' station and a two-tone page chime
          const airL = makeBiquad('lp', 380, sr, 0.7);
          const airR = makeBiquad('lp', 380, sr, 0.7);
          const lightL = makeBiquad('bp', 1200, sr, 0.8);
          const lightR = makeBiquad('bp', 1250, sr, 0.8);
          for (let i = 0; i < len; i++) {
            const pL = pinkL();
            const pR = pinkR();
            L[i] = airL(pL) * 0.25 + lightL(pL) * 0.04;
            R[i] = airR(pR) * 0.25 + lightR(pR) * 0.04;
          }
          addMurmur(L, R, sr, rand, 14, 1.0, 0.42);
          const rooms = [[66, 880, -0.7], [84, 980, 0.6], [112, 1040, -0.1]];
          for (let r = 0; r < rooms.length; r++) {
            const m = new Float32Array(len);
            addMonitorBeeps(m, sr, rand, rooms[r][0], rooms[r][1], 0.08, rand() * 0.8);
            filterInPlace(m, makeBiquad('lp', 2200, sr, 0.7));
            placeInRoom(L, R, m, rooms[r][2], sr, 1.0);
          }
          for (let t = rand() * 1.5; t < seconds; t += 3 + rand() * 3) {
            const from = rand() < 0.5 ? -0.85 : 0.85;
            addWalker(L, R, sr, rand, t, 4 + rand() * 2, 0.32, from, -from);
          }
          if (seconds > 4) addCart(L, R, sr, rand, 1 + rand() * (seconds - 4), 0.35);
          const desk = new Float32Array(len);
          for (let t = 2 + rand() * 3; t < seconds; t += 14 + rand() * 6) {
            for (let k = 0; k < 2; k++) {
              const at = Math.round((t + k * 0.45) * sr);
              let ph = 0;
              for (let j = 0; j < Math.round(0.35 * sr) && at + j < len; j++) {
                ph += (twoPi * (((j / sr) * 18) % 1 < 0.5 ? 1100 : 1350)) / sr;
                desk[at + j] += Math.sin(ph) * 0.05;
              }
            }
          }
          placeInRoom(L, R, filterInPlace(desk, makeBiquad('lp', 1800, sr, 0.7)), 0.45, sr, 1.0);
          if (seconds >= 4) {
            const page = new Float32Array(len);
            const at = 1.2 + rand() * Math.max(0.5, seconds - 3.5);
            addBell(page, sr, at, 659, 1.2, 0.09);
            addBell(page, sr, at + 0.55, 523, 1.4, 0.09);
            placeInRoom(L, R, filterInPlace(page, makeBiquad('lp', 2500, sr, 0.7)), 0, sr, 1.0);
          }
          break;
        }

        case 'heart-monitor': {
          // Just the bedside monitor, beeping with a resting heartbeat, in a quiet room
          const airL = makeBiquad('lp', 400, sr, 0.7);
          const airR = makeBiquad('lp', 400, sr, 0.7);
          for (let i = 0; i < len; i++) {
            L[i] = airL(pinkL()) * 0.04;
            R[i] = airR(pinkR()) * 0.04;
          }
          const beeps = new Float32Array(len);
          addMonitorBeeps(beeps, sr, rand, 72, 950, 0.5, 0.05 + rand() * 0.2);
          placeInRoom(L, R, filterInPlace(beeps, makeBiquad('bp', 1400, sr, 0.55)), 0.15, sr, 0.7);
          break;
        }

        case 'crowd-chatter': {
          // Lots of people talking at once indoors: a dense walla bed plus a few closer conversations
          const roomL = makeBiquad('lp', 600, sr, 0.7);
          const roomR = makeBiquad('lp', 600, sr, 0.7);
          for (let i = 0; i < len; i++) {
            L[i] = roomL(pinkL()) * 0.18;
            R[i] = roomR(pinkR()) * 0.18;
          }
          addMurmur(L, R, sr, rand, 46, 1.0, 0.62);
          addMurmur(L, R, sr, rand, 14, 1.08, 0.5);
          break;
        }

        case 'restaurant': {
          // Full dining room: chatter, forks and knives on plates, plates set down, the odd kitchen clatter and
          // the "order up" bell from the pass
          const roomL = makeBiquad('lp', 650, sr, 0.7);
          const roomR = makeBiquad('lp', 650, sr, 0.7);
          for (let i = 0; i < len; i++) {
            L[i] = roomL(pinkL()) * 0.24;
            R[i] = roomR(pinkR()) * 0.24;
          }
          addMurmur(L, R, sr, rand, 32, 1.02, 0.55);
          const hits = Math.max(3, Math.round(seconds * 3.2));
          for (let c = 0; c < hits; c++) {
            const pos = Math.floor(rand() * Math.max(1, len - 9000));
            const plate = rand() < 0.3;
            const f1 = plate ? 850 + rand() * 300 : 2800 + rand() * 1400;
            const bp1 = makeBiquad('bp', f1, sr, plate ? 4 : 7);
            const bp2 = makeBiquad('bp', f1 * (plate ? 2.45 : 1.53), sr, plate ? 5 : 8);
            const decay = plate ? 22 : 60;
            const amp = (plate ? 0.3 : 0.2) * (0.5 + rand() * 0.6);
            const pan = rand() * 1.6 - 0.8;
            const n = plate ? 8000 : 2500;
            for (let k = 0; k < n && pos + k < len; k++) {
              const t = k / sr;
              addPan(L, R, pos + k, (bp1(rand() * 2 - 1) + 0.6 * bp2(rand() * 2 - 1)) * Math.exp(-t * decay) * amp, pan);
            }
          }
          const kitchen = new Float32Array(len);
          for (let t = 1.5 + rand() * 3; t < seconds; t += 7 + rand() * 5) addBell(kitchen, sr, t, 2350, 1.3, 0.12);
          for (let c = 0; c < Math.round(seconds / 4); c++) {
            const pos = Math.floor(rand() * Math.max(1, len - 6000));
            const bp = makeBiquad('bp', 600 + rand() * 600, sr, 2);
            for (let k = 0; k < 6000 && pos + k < len; k++) kitchen[pos + k] += bp(rand() * 2 - 1) * Math.exp((-k / sr) * 18) * 0.25;
          }
          placeInRoom(L, R, filterInPlace(kitchen, makeBiquad('lp', 3000, sr, 0.7)), 0.65, sr, 0.9);
          break;
        }

        case 'clock-ticking': {
          // A wall clock: tick, tock every half second (sharp click + wooden case resonance), very quiet room
          const airL = makeBiquad('lp', 300, sr, 0.7);
          const airR = makeBiquad('lp', 300, sr, 0.7);
          for (let i = 0; i < len; i++) {
            L[i] = airL(pinkL()) * 0.03;
            R[i] = airR(pinkR()) * 0.03;
          }
          const clock = new Float32Array(len);
          let n = 0;
          for (let t = 0.1 + rand() * 0.3; t < seconds; t += 0.5, n++) {
            const tick = n % 2 === 0;
            const at = Math.round(t * sr);
            const click = makeBiquad('bp', tick ? 3200 : 2500, sr, 2);
            const body = makeBiquad('bp', tick ? 1100 : 850, sr, 6);
            const box = makeBiquad('bp', 420, sr, 4);
            for (let k = 0; k < Math.round(0.09 * sr) && at + k < len; k++) {
              const s = k / sr;
              const w = rand() * 2 - 1;
              clock[at + k] += click(w) * Math.exp(-s * 320) * 1.2 + body(w) * Math.exp(-s * 90) * 1.6 + box(w) * Math.exp(-s * 55) * 1.2;
            }
          }
          placeInRoom(L, R, clock, -0.2, sr, 0.5);
          break;
        }

        case 'subway-station': {
          // Tiled underground station: tunnel ventilation rumble, arriving train rail roar + brake squeal,
          // air-brake release hiss, two-tone door chime, and commuters talking/walking on the platform
          const rumL = makeBiquad('lp', 180, sr, 0.8);
          const rumR = makeBiquad('lp', 180, sr, 0.8);
          const tileL = makeBiquad('bp', 520, sr, 0.9);
          const tileR = makeBiquad('bp', 560, sr, 0.9);
          const brakeBp = makeBiquad('bp', 2650, sr, 6.0);
          const hissHp = makeBiquad('hp', 1800, sr, 0.8);
          const period = Math.max(7, Math.min(14, seconds));
          let brakePh = 0;
          for (let i = 0; i < len; i++) {
            const t = i / sr;
            const cyc = (t % period) / period;
            const arrive = Math.exp(-Math.pow((cyc - 0.38) / 0.18, 2));
            const squealEnv = cyc > 0.32 && cyc < 0.52 ? Math.sin(Math.PI * (cyc - 0.32) / 0.20) : 0;
            const hissEnv = cyc > 0.52 && cyc < 0.62 ? Math.exp(-(cyc - 0.52) * 35) : 0;
            brakePh += (twoPi * (2580 + 45 * Math.sin(twoPi * 6 * t))) / sr;
            const pL = pinkL(), pR = pinkR();
            L[i] = rumL(pL) * (0.45 + 0.85 * arrive) + tileL(pL) * 0.22;
            R[i] = rumR(pR) * (0.45 + 0.85 * arrive) + tileR(pR) * 0.22;
            const squeal = (Math.sin(brakePh) * 0.045 + brakeBp(rand() * 2 - 1) * 0.12) * squealEnv;
            const hiss = hissHp(rand() * 2 - 1) * 0.22 * hissEnv;
            addPan(L, R, i, squeal + hiss, -0.6 + 1.2 * cyc);
          }
          addMurmur(L, R, sr, rand, 16, 1.0, 0.38);
          if (seconds >= 4) {
            const chime = new Float32Array(len);
            const cAt = Math.min(seconds - 1.5, period * 0.64);
            addBell(chime, sr, cAt, 659.25, 0.9, 0.14);
            addBell(chime, sr, cAt + 0.42, 523.25, 1.1, 0.14);
            placeInRoom(L, R, chime, 0.25, sr, 0.9);
          }
          break;
        }

        case 'subway-car': {
          // Inside a moving subway car: rhythmic rail-joint clack-clack, traction motor inverter whine,
          // car body sway rumble, and light passenger murmur
          const swayL = makeBiquad('lp', 165, sr, 0.85);
          const swayR = makeBiquad('lp', 165, sr, 0.85);
          const railBp = makeBiquad('bp', 440, sr, 1.4);
          const clackBp = makeBiquad('bp', 1150, sr, 2.2);
          let motorPh = 0;
          for (let i = 0; i < len; i++) {
            const t = i / sr;
            const speedMod = 0.85 + 0.15 * Math.sin(twoPi * 0.11 * t);
            motorPh += (twoPi * 310 * speedMod) / sr;
            const c = (t * 1.35) % 1;
            const joint = (Math.exp(-Math.pow((c - 0.12) / 0.018, 2)) + 0.85 * Math.exp(-Math.pow((c - 0.24) / 0.018, 2))) * 0.65;
            const w = rand() * 2 - 1;
            const clack = (railBp(w) * 0.7 + clackBp(w) * 0.45) * joint;
            const motor = (Math.sin(motorPh) + 0.35 * Math.sin(2 * motorPh)) * 0.025;
            L[i] = swayL(pinkL()) * 0.85 + clack * 0.8 + motor;
            R[i] = swayR(pinkR()) * 0.85 + clack * 0.65 + motor * 0.9;
          }
          addMurmur(L, R, sr, rand, 10, 0.98, 0.28);
          break;
        }

        case 'supermarket': {
          // Supermarket aisle: open-case refrigeration hum, rolling shopping cart, checkout scanner beeps,
          // and shoppers chatting
          const fridgeL = makeBiquad('lp', 280, sr, 0.8);
          const fridgeR = makeBiquad('lp', 280, sr, 0.8);
          for (let i = 0; i < len; i++) {
            const t = i / sr;
            const hum = (Math.sin(twoPi * 120 * t) * 0.018 + Math.sin(twoPi * 240 * t) * 0.009);
            L[i] = fridgeL(pinkL()) * 0.35 + hum;
            R[i] = fridgeR(pinkR()) * 0.35 + hum * 0.85;
          }
          addMurmur(L, R, sr, rand, 18, 1.02, 0.42);
          if (seconds > 3) addCart(L, R, sr, rand, 0.8 + rand() * Math.max(0.5, seconds - 3.5), 0.42);
          const scanner = new Float32Array(len);
          for (let t = 0.6 + rand() * 0.8; t < seconds - 0.2; t += 1.1 + rand() * 1.8) {
            const at = Math.round(t * sr);
            const dur = Math.round(0.065 * sr);
            for (let k = 0; k < dur && at + k < len; k++) {
              const s = k / sr;
              const env = Math.min(1, s / 0.004, (0.065 - s) / 0.008);
              scanner[at + k] += Math.sin(twoPi * 2480 * s) * env * 0.14;
            }
          }
          placeInRoom(L, R, filterInPlace(scanner, makeBiquad('lp', 3200, sr, 0.7)), -0.45, sr, 0.75);
          break;
        }

        case 'library': {
          // Quiet reading room: soft HVAC air, crisp paper page turns, soft distant footsteps, and a faint whisper
          const airL = makeBiquad('lp', 260, sr, 0.7);
          const airR = makeBiquad('lp', 260, sr, 0.7);
          for (let i = 0; i < len; i++) {
            L[i] = airL(pinkL()) * 0.18;
            R[i] = airR(pinkR()) * 0.18;
          }
          for (let t = 0.5 + rand() * 0.8; t < seconds - 0.4; t += 1.6 + rand() * 2.0) {
            const at = Math.round(t * sr);
            const dur = Math.round((0.22 + rand() * 0.14) * sr);
            const pageBp = makeBiquad('bp', 2400 + rand() * 900, sr, 1.3);
            const pan = rand() * 1.4 - 0.7;
            for (let k = 0; k < dur && at + k < len; k++) {
              const u = k / dur;
              const env = Math.sin(Math.PI * u) * (0.6 + 0.4 * Math.sin(twoPi * 3 * u));
              addPan(L, R, at + k, pageBp(rand() * 2 - 1) * env * 0.35, pan);
            }
          }
          addWalker(L, R, sr, rand, 0.4, Math.min(seconds - 0.5, 4.5), 0.22, -0.6, 0.5);
          addMurmur(L, R, sr, rand, 3, 1.05, 0.12);
          break;
        }

        case 'classroom': {
          // School classroom: chalk writing strokes on blackboard, chair creaks, quiet student murmur, page turns
          const roomL = makeBiquad('lp', 380, sr, 0.7);
          const roomR = makeBiquad('lp', 380, sr, 0.7);
          for (let i = 0; i < len; i++) {
            L[i] = roomL(pinkL()) * 0.22;
            R[i] = roomR(pinkR()) * 0.22;
          }
          addMurmur(L, R, sr, rand, 12, 1.12, 0.36);
          for (let t = 0.4 + rand() * 0.6; t < seconds - 0.3; t += 0.85 + rand() * 1.1) {
            const at = Math.round(t * sr);
            const dur = Math.round((0.18 + rand() * 0.22) * sr);
            const chalkBp = makeBiquad('bp', 1850 + rand() * 650, sr, 2.2);
            const tapBp = makeBiquad('bp', 920, sr, 3.0);
            for (let k = 0; k < dur && at + k < len; k++) {
              const s = k / sr;
              const tap = k < Math.round(0.015 * sr) ? tapBp(rand() * 2 - 1) * Math.exp(-s * 180) * 0.7 : 0;
              const stroke = chalkBp(rand() * 2 - 1) * Math.sin((Math.PI * k) / dur) * 0.28;
              addPan(L, R, at + k, tap + stroke, -0.25 + rand() * 0.5);
            }
          }
          break;
        }

        case 'gym': {
          // Fitness gym: heavy iron weight-plate clanks + floor thuds, treadmill belt whirr, muffled gym PA beat
          const beltL = makeBiquad('bp', 420, sr, 0.9);
          const beltR = makeBiquad('bp', 450, sr, 0.9);
          const subL = makeBiquad('lp', 130, sr, 1.2);
          for (let i = 0; i < len; i++) {
            const t = i / sr;
            const beatPhase = (t * (124 / 60)) % 1;
            const kick = Math.sin(twoPi * (58 + 60 * Math.exp(-beatPhase * 22)) * beatPhase) * Math.exp(-beatPhase * 7.5) * 0.14;
            L[i] = beltL(pinkL()) * 0.32 + subL(kick);
            R[i] = beltR(pinkR()) * 0.32 + kick * 0.85;
          }
          addMurmur(L, R, sr, rand, 10, 0.96, 0.32);
          for (let t = 0.8 + rand() * 0.8; t < seconds - 0.4; t += 2.2 + rand() * 2.0) {
            const at = Math.round(t * sr);
            const pan = rand() * 1.4 - 0.7;
            const thudLp = makeBiquad('lp', 110, sr, 1.4);
            const clank1 = makeBiquad('bp', 540 + rand() * 120, sr, 8);
            const clank2 = makeBiquad('bp', 1280 + rand() * 240, sr, 10);
            const dur = Math.round(0.35 * sr);
            for (let k = 0; k < dur && at + k < len; k++) {
              const s = k / sr;
              const w = rand() * 2 - 1;
              const v = thudLp(w) * Math.exp(-s * 18) * 0.9 + (clank1(w) + 0.7 * clank2(w)) * Math.exp(-s * 24) * 0.65;
              addPan(L, R, at + k, v, pan);
            }
          }
          break;
        }

        case 'bowling-alley': {
          // Bowling alley: heavy ball rolling down lane into explosive hardwood ten-pin scatter + alley crowd
          const roomL = makeBiquad('lp', 480, sr, 0.7);
          const roomR = makeBiquad('lp', 480, sr, 0.7);
          for (let i = 0; i < len; i++) {
            L[i] = roomL(pinkL()) * 0.25;
            R[i] = roomR(pinkR()) * 0.25;
          }
          addMurmur(L, R, sr, rand, 22, 1.0, 0.42);
          for (let strikeAt = 1.6; strikeAt < seconds - 0.6; strikeAt += 4.5 + rand() * 2.5) {
            const rollStart = Math.max(0, strikeAt - 1.35);
            const r0 = Math.round(rollStart * sr);
            const r1 = Math.round(strikeAt * sr);
            const rollBp = makeBiquad('bp', 165, sr, 1.5);
            for (let i = r0; i < r1 && i < len; i++) {
              const u = (i - r0) / Math.max(1, r1 - r0);
              addPan(L, R, i, rollBp(rand() * 2 - 1) * Math.sin(Math.PI * u) * 0.55, -0.3 + 0.4 * u);
            }
            // 10 hardwood pins scattering
            for (let p = 0; p < 12; p++) {
              const pAt = Math.round((strikeAt + p * 0.028 + rand() * 0.04) * sr);
              const fPin = 680 + rand() * 920;
              const pinBp1 = makeBiquad('bp', fPin, sr, 7.5);
              const pinBp2 = makeBiquad('bp', fPin * 1.62, sr, 8.5);
              const pan = rand() * 1.2 - 0.6;
              for (let k = 0; k < Math.round(0.18 * sr) && pAt + k < len; k++) {
                const s = k / sr;
                const w = rand() * 2 - 1;
                addPan(L, R, pAt + k, (pinBp1(w) + 0.6 * pinBp2(w)) * Math.exp(-s * 28) * 0.55, pan);
              }
            }
          }
          break;
        }

        case 'arcade': {
          // Retro arcade: stereo 8-bit chiptune arpeggios, coin-slot clinks, joystick button clicks, crowd walla
          const roomL = makeBiquad('lp', 550, sr, 0.7);
          const roomR = makeBiquad('lp', 550, sr, 0.7);
          const notesA = [523.25, 659.25, 783.99, 1046.5, 783.99, 659.25];
          const notesB = [349.23, 440.0, 523.25, 698.46, 880.0, 698.46];
          let phA = 0, phB = 0;
          for (let i = 0; i < len; i++) {
            const t = i / sr;
            const stepA = Math.floor(t * 9.5) % notesA.length;
            const stepB = Math.floor(t * 7.2) % notesB.length;
            phA += (twoPi * notesA[stepA]) / sr;
            phB += (twoPi * notesB[stepB]) / sr;
            const chA = (Math.sin(phA) >= 0 ? 1 : -1) * 0.032;
            const chB = (Math.sin(phB) + 0.35 * Math.sin(3 * phB)) * 0.032;
            L[i] = roomL(pinkL()) * 0.25 + chA * 0.85 + chB * 0.3;
            R[i] = roomR(pinkR()) * 0.25 + chA * 0.3 + chB * 0.85;
          }
          addMurmur(L, R, sr, rand, 20, 1.08, 0.45);
          break;
        }

        case 'casino': {
          // Casino floor: slot machine reel trills, metallic coin payouts, lively crowd chatter
          const roomL = makeBiquad('lp', 580, sr, 0.7);
          const roomR = makeBiquad('lp', 580, sr, 0.7);
          const scale = [587.33, 659.25, 783.99, 880.0, 987.77, 1174.66];
          let ph = 0;
          for (let i = 0; i < len; i++) {
            const t = i / sr;
            const idx = Math.floor(t * 11) % scale.length;
            ph += (twoPi * scale[idx]) / sr;
            const slotTone = Math.sin(ph) * 0.025 * (0.5 + 0.5 * Math.sin(twoPi * 0.4 * t));
            L[i] = roomL(pinkL()) * 0.25 + slotTone * 0.7;
            R[i] = roomR(pinkR()) * 0.25 + slotTone * 0.9;
          }
          addMurmur(L, R, sr, rand, 26, 1.02, 0.48);
          const coins = Math.max(8, Math.round(seconds * 5));
          for (let c = 0; c < coins; c++) {
            const pos = Math.floor(rand() * Math.max(1, len - 3000));
            const f = 2400 + rand() * 1800;
            const bp = makeBiquad('bp', f, sr, 9);
            const pan = rand() * 1.5 - 0.75;
            for (let k = 0; k < 2500 && pos + k < len; k++) {
              addPan(L, R, pos + k, bp(rand() * 2 - 1) * Math.exp((-k / sr) * 45) * 0.28, pan);
            }
          }
          break;
        }

        case 'barbershop': {
          // Barbershop: electric hair clippers buzzing left-to-right, crisp scissor snips, friendly shop talk
          const roomL = makeBiquad('lp', 420, sr, 0.7);
          const roomR = makeBiquad('lp', 420, sr, 0.7);
          let clipPh = 0;
          for (let i = 0; i < len; i++) {
            const t = i / sr;
            const pan = 0.65 * Math.sin(twoPi * 0.22 * t);
            const prox = 0.55 + 0.45 * Math.sin(twoPi * 0.37 * t);
            clipPh += (twoPi * (118 + 3 * Math.sin(twoPi * 1.4 * t))) / sr;
            const buzz = Math.tanh((Math.sin(clipPh) + 0.65 * Math.sin(2 * clipPh) + 0.45 * Math.sin(3 * clipPh) + 0.25 * Math.sin(5 * clipPh)) * 1.6) * 0.055 * prox;
            L[i] = roomL(pinkL()) * 0.18;
            R[i] = roomR(pinkR()) * 0.18;
            addPan(L, R, i, buzz, pan);
          }
          addMurmur(L, R, sr, rand, 6, 0.96, 0.34);
          for (let t = 0.4 + rand() * 0.5; t < seconds - 0.2; t += 0.42 + rand() * 0.55) {
            const at = Math.round(t * sr);
            const snipHp = makeBiquad('bp', 3600 + rand() * 900, sr, 3.5);
            const pan = rand() * 1.0 - 0.5;
            for (let k = 0; k < Math.round(0.035 * sr) && at + k < len; k++) {
              addPan(L, R, at + k, snipHp(rand() * 2 - 1) * Math.exp((-k / sr) * 140) * 0.38, pan);
            }
          }
          break;
        }

        case 'laundromat': {
          // Laundromat: sloshing washing drums, tumble dryers thumping, water fill hiss, coin clink
          const sloshBpL = makeBiquad('bp', 480, sr, 1.1);
          const sloshBpR = makeBiquad('bp', 520, sr, 1.1);
          const drumLp = makeBiquad('lp', 180, sr, 0.9);
          for (let i = 0; i < len; i++) {
            const t = i / sr;
            const swishL = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(twoPi * 0.95 * t), 2);
            const swishR = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(twoPi * 1.08 * t + 1.4), 2);
            const motor = (Math.sin(twoPi * 116 * t) + 0.4 * Math.sin(twoPi * 232 * t)) * 0.018;
            const pL = pinkL(), pR = pinkR();
            L[i] = drumLp(pL) * 0.55 + sloshBpL(pL) * 0.55 * swishL + motor;
            R[i] = drumLp(pR) * 0.55 + sloshBpR(pR) * 0.55 * swishR + motor * 0.9;
          }
          break;
        }

        case 'workshop': {
          // Woodshop & garage: table saw cuts, hand-sanding strokes, hammer taps on wood, shop fan hum
          const fanL = makeBiquad('lp', 320, sr, 0.7);
          const fanR = makeBiquad('lp', 320, sr, 0.7);
          for (let i = 0; i < len; i++) {
            L[i] = fanL(pinkL()) * 0.28;
            R[i] = fanR(pinkR()) * 0.28;
          }
          for (let t = 0.6; t < seconds - 0.8; t += 2.8 + rand() * 2.2) {
            const dur = Math.min(1.6, seconds - t - 0.2);
            const at = Math.round(t * sr);
            const n = Math.round(dur * sr);
            const sawBp = makeBiquad('bp', 1350, sr, 1.6);
            let ph = 0;
            for (let k = 0; k < n && at + k < len; k++) {
              const u = k / n;
              const env = Math.sin(Math.PI * u);
              ph += (twoPi * (1420 - 160 * env)) / sr;
              const v = (Math.sin(ph) * 0.06 + sawBp(rand() * 2 - 1) * 0.24) * env;
              addPan(L, R, at + k, v, -0.35);
            }
          }
          for (let t = 0.3 + rand() * 0.5; t < seconds - 0.2; t += 0.65 + rand() * 0.8) {
            const at = Math.round(t * sr);
            const woodBp = makeBiquad('bp', 720 + rand() * 280, sr, 4.5);
            for (let k = 0; k < Math.round(0.06 * sr) && at + k < len; k++) {
              addPan(L, R, at + k, woodBp(rand() * 2 - 1) * Math.exp((-k / sr) * 75) * 0.55, 0.45);
            }
          }
          break;
        }

        case 'server-room': {
          // Data center server racks: high-airflow cooling fans, transformer hum, rapid disk/relay chatter
          const airL = makeBiquad('bp', 480, sr, 0.8);
          const airR = makeBiquad('bp', 520, sr, 0.8);
          const whineL = makeBiquad('bp', 1650, sr, 2.2);
          const whineR = makeBiquad('bp', 1720, sr, 2.2);
          for (let i = 0; i < len; i++) {
            const t = i / sr;
            const pL = pinkL(), pR = pinkR();
            const fanTone = (Math.sin(twoPi * 120 * t) * 0.025 + Math.sin(twoPi * 385 * t) * 0.018);
            L[i] = airL(pL) * 0.65 + whineL(pL) * 0.28 + fanTone;
            R[i] = airR(pR) * 0.65 + whineR(pR) * 0.28 + fanTone * 0.9;
          }
          const clicks = Math.max(12, Math.round(seconds * 9));
          for (let c = 0; c < clicks; c++) {
            const pos = Math.floor(rand() * Math.max(1, len - 800));
            const bp = makeBiquad('bp', 2800 + rand() * 1400, sr, 4);
            const pan = rand() * 1.4 - 0.7;
            for (let k = 0; k < 500 && pos + k < len; k++) {
              addPan(L, R, pos + k, bp(rand() * 2 - 1) * Math.exp((-k / sr) * 180) * 0.22, pan);
            }
          }
          break;
        }

        case 'elevator': {
          // Elevator cab ride: hoist motor hum, guide-rail shaft whoosh, floor passing pings, arrival chime
          const shaftL = makeBiquad('lp', 240, sr, 0.85);
          const shaftR = makeBiquad('lp', 240, sr, 0.85);
          let motorPh = 0;
          for (let i = 0; i < len; i++) {
            const t = i / sr;
            motorPh += (twoPi * 142) / sr;
            const motor = (Math.sin(motorPh) + 0.4 * Math.sin(2 * motorPh)) * 0.025;
            L[i] = shaftL(pinkL()) * 0.55 + motor;
            R[i] = shaftR(pinkR()) * 0.55 + motor * 0.92;
          }
          const bell = new Float32Array(len);
          for (let t = 1.0; t < seconds - 0.5; t += 1.8) {
            addBell(bell, sr, t, 987.77, 0.55, 0.14);
          }
          placeInRoom(L, R, bell, 0.2, sr, 0.65);
          break;
        }

        case 'submarine': {
          // Submarine control room: deep hull pressure drone, rhythmic active sonar ping + ocean echo, valve hiss
          const hullL = makeBiquad('lp', 140, sr, 1.1);
          const hullR = makeBiquad('lp', 140, sr, 1.1);
          for (let i = 0; i < len; i++) {
            const t = i / sr;
            const turbine = (Math.sin(twoPi * 58 * t) + 0.45 * Math.sin(twoPi * 116 * t)) * 0.04;
            L[i] = hullL(pinkL()) * 0.75 + turbine;
            R[i] = hullR(pinkR()) * 0.75 + turbine * 0.9;
          }
          for (let t = 0.8; t < seconds - 0.4; t += 3.2) {
            const at = Math.round(t * sr);
            const dur = Math.round(1.6 * sr);
            for (let k = 0; k < dur && at + k < len; k++) {
              const s = k / sr;
              const direct = Math.min(1, s / 0.005) * Math.exp(-s * 14) * Math.sin(twoPi * 1480 * s) * 0.22;
              const echo = s > 0.28 ? Math.exp(-(s - 0.28) * 3.2) * Math.sin(twoPi * 1472 * s) * 0.065 : 0;
              addPan(L, R, at + k, direct + echo, 0.35 * Math.sin(t));
            }
          }
          break;
        }

        case 'harbor': {
          // Harbor & docks: water lapping against pilings, distant twin-tone foghorn, seagulls calling
          const lapL = makeBiquad('bp', 380, sr, 0.9);
          const lapR = makeBiquad('bp', 420, sr, 0.9);
          for (let i = 0; i < len; i++) {
            const t = i / sr;
            const swellL = 0.4 + 0.6 * Math.pow(0.5 + 0.5 * Math.sin(twoPi * 0.28 * t), 2);
            const swellR = 0.4 + 0.6 * Math.pow(0.5 + 0.5 * Math.sin(twoPi * 0.31 * t + 1.2), 2);
            L[i] = lapL(pinkL()) * 0.55 * swellL;
            R[i] = lapR(pinkR()) * 0.55 * swellR;
          }
          // Distant foghorn
          for (let t = 1.2; t < seconds - 1.2; t += 6.5) {
            const at = Math.round(t * sr);
            const dur = Math.round(1.8 * sr);
            for (let k = 0; k < dur && at + k < len; k++) {
              const s = k / sr;
              const env = Math.min(1, s / 0.18, (1.8 - s) / 0.35);
              const horn = Math.tanh((Math.sin(twoPi * 110 * s) + 0.7 * Math.sin(twoPi * 146.8 * s) + 0.4 * Math.sin(twoPi * 220 * s)) * 1.5) * env * 0.075;
              addPan(L, R, at + k, horn, -0.5);
            }
          }
          // Seagull calls
          for (let t = 0.5 + rand() * 0.8; t < seconds - 0.5; t += 2.2 + rand() * 2.5) {
            const at = Math.round(t * sr);
            const dur = Math.round(0.42 * sr);
            const pan = rand() * 1.4 - 0.7;
            let ph = 0;
            for (let k = 0; k < dur && at + k < len; k++) {
              const u = k / dur;
              const f = 1550 + 520 * Math.sin(Math.PI * Math.pow(u, 0.6));
              ph += (twoPi * f) / sr;
              const env = Math.sin(Math.PI * u);
              addPan(L, R, at + k, (Math.sin(ph) + 0.35 * Math.sin(2 * ph)) * env * 0.065, pan);
            }
          }
          break;
        }

        case 'waterfall': {
          // Roaring waterfall: deep plunge-pool rumble + rushing white-water cascade + splashing droplets
          const plungeL = makeBiquad('lp', 220, sr, 0.85);
          const plungeR = makeBiquad('lp', 220, sr, 0.85);
          const rushL = makeBiquad('bp', 780, sr, 0.7);
          const rushR = makeBiquad('bp', 840, sr, 0.7);
          const mistL = makeBiquad('hp', 2200, sr, 0.7);
          const mistR = makeBiquad('hp', 2200, sr, 0.7);
          for (let i = 0; i < len; i++) {
            const t = i / sr;
            const modL = 0.82 + 0.18 * Math.sin(twoPi * 0.35 * t + Math.sin(twoPi * 0.13 * t));
            const modR = 0.82 + 0.18 * Math.sin(twoPi * 0.39 * t + 1.4);
            const pL = pinkL(), pR = pinkR();
            L[i] = (plungeL(pL) * 0.85 + rushL(pL) * 0.55 + mistL(rand() * 2 - 1) * 0.08) * modL;
            R[i] = (plungeR(pR) * 0.85 + rushR(pR) * 0.55 + mistR(rand() * 2 - 1) * 0.08) * modR;
          }
          break;
        }

        case 'river-stream': {
          // Babbling brook: gentle flowing water + pitch-rising resonant water bubbles ("bloop-gurgle")
          const flowL = makeBiquad('bp', 620, sr, 0.8);
          const flowR = makeBiquad('bp', 680, sr, 0.8);
          for (let i = 0; i < len; i++) {
            L[i] = flowL(pinkL()) * 0.38;
            R[i] = flowR(pinkR()) * 0.38;
          }
          const bubbles = Math.max(20, Math.round(seconds * 16));
          for (let b = 0; b < bubbles; b++) {
            const pos = Math.floor(rand() * Math.max(1, len - 2400));
            const dur = Math.round((0.025 + rand() * 0.035) * sr);
            const f0 = 520 + rand() * 1150;
            const pan = rand() * 1.6 - 0.8;
            let ph = 0;
            for (let k = 0; k < dur && pos + k < len; k++) {
              const u = k / dur;
              const f = f0 * (1 + 0.55 * u * u);
              ph += (twoPi * f) / sr;
              const env = Math.sin(Math.PI * u) * Math.exp(-u * 1.8);
              addPan(L, R, pos + k, Math.sin(ph) * env * 0.16, pan);
            }
          }
          break;
        }

        case 'blizzard': {
          // Arctic blizzard: howling resonant wind gusts sweeping in stereo + driven ice pellets
          const subL = makeBiquad('lp', 240, sr, 0.8);
          const subR = makeBiquad('lp', 240, sr, 0.8);
          const iceHp = makeBiquad('hp', 2800, sr, 0.8);
          let y1L = 0, y2L = 0, y1R = 0, y2R = 0;
          const T = 1 / sr;
          for (let i = 0; i < len; i++) {
            const t = i * T;
            const gustL = 0.45 + 0.55 * Math.sin(twoPi * 0.21 * t + Math.sin(twoPi * 0.09 * t));
            const gustR = 0.45 + 0.55 * Math.sin(twoPi * 0.24 * t + 1.3);
            const fcL = 480 + 520 * gustL;
            const fcR = 520 + 540 * gustR;
            const bw = 95;
            const c = -Math.exp(-twoPi * bw * T);
            const bL = 2 * Math.exp(-Math.PI * bw * T) * Math.cos(twoPi * fcL * T);
            const bR = 2 * Math.exp(-Math.PI * bw * T) * Math.cos(twoPi * fcR * T);
            const pL = pinkL(), pR = pinkR();
            const wL = (1 - bL - c) * pL + bL * y1L + c * y2L;
            y2L = y1L; y1L = wL;
            const wR = (1 - bR - c) * pR + bR * y1R + c * y2R;
            y2R = y1R; y1R = wR;
            const ice = rand() < 0.04 ? iceHp(rand() * 2 - 1) * 0.18 : 0;
            L[i] = subL(pL) * 0.55 + wL * 1.4 + ice;
            R[i] = subR(pR) * 0.55 + wR * 1.4 + ice * 0.8;
          }
          break;
        }

        case 'jungle': {
          // Tropical rainforest: pulsing insect canopy, exotic FM bird calls, tree frogs, warm foliage breeze
          const leafL = makeBiquad('bp', 950, sr, 0.8);
          const leafR = makeBiquad('bp', 1050, sr, 0.8);
          const bugBp = makeBiquad('bp', 3850, sr, 4.5);
          for (let i = 0; i < len; i++) {
            const t = i / sr;
            const pulse = 0.5 + 0.5 * Math.sin(twoPi * 14 * t) * Math.sin(twoPi * 0.6 * t);
            const bug = bugBp(rand() * 2 - 1) * 0.14 * pulse;
            L[i] = leafL(pinkL()) * 0.32 + bug * 0.8;
            R[i] = leafR(pinkR()) * 0.32 + bug * 0.65;
          }
          for (let t = 0.4 + rand() * 0.5; t < seconds - 0.4; t += 1.1 + rand() * 1.4) {
            const at = Math.round(t * sr);
            const dur = Math.round((0.18 + rand() * 0.22) * sr);
            const fBase = 1350 + rand() * 1200;
            const pan = rand() * 1.6 - 0.8;
            let ph = 0;
            for (let k = 0; k < dur && at + k < len; k++) {
              const u = k / dur;
              const f = fBase * (1 + 0.28 * Math.sin(twoPi * 2 * u));
              ph += (twoPi * f) / sr;
              addPan(L, R, at + k, Math.sin(ph) * Math.sin(Math.PI * u) * 0.12, pan);
            }
          }
          break;
        }

        case 'swamp': {
          // Cypress bayou swamp: deep resonant bullfrog croaks, night crickets, marsh water plops
          const airL = makeBiquad('lp', 340, sr, 0.7);
          const airR = makeBiquad('lp', 340, sr, 0.7);
          for (let i = 0; i < len; i++) {
            const t = i / sr;
            const crick = Math.sin(twoPi * 4100 * t) * Math.max(0, Math.sin(twoPi * 18 * t)) * Math.max(0, Math.sin(twoPi * 1.4 * t)) * 0.035;
            L[i] = airL(pinkL()) * 0.28 + crick;
            R[i] = airR(pinkR()) * 0.28 + crick * 0.85;
          }
          // Bullfrog croaks ("jug-o-rum")
          for (let t = 0.5 + rand() * 0.6; t < seconds - 0.5; t += 1.5 + rand() * 1.8) {
            const at = Math.round(t * sr);
            const dur = Math.round(0.38 * sr);
            const f0 = 115 + rand() * 45;
            const frogBp1 = makeBiquad('bp', 340 + rand() * 80, sr, 4.5);
            const frogBp2 = makeBiquad('bp', 780 + rand() * 140, sr, 5.0);
            const pan = rand() * 1.5 - 0.75;
            let ph = 0;
            for (let k = 0; k < dur && at + k < len; k++) {
              const u = k / dur;
              ph += (twoPi * f0 * (0.92 + 0.15 * Math.sin(Math.PI * u))) / sr;
              const glot = Math.tanh((Math.sin(ph) + 0.8 * Math.sin(2 * ph) + 0.6 * Math.sin(3 * ph)) * 2.2);
              const env = Math.sin(Math.PI * u);
              addPan(L, R, at + k, (frogBp1(glot) + 0.6 * frogBp2(glot)) * env * 0.35, pan);
            }
          }
          break;
        }

        case 'volcano': {
          // Volcano crater: deep tectonic sub-bass rumble, viscous lava bubble bursts, pressurized steam vents
          const magmaL = makeBiquad('lp', 110, sr, 1.3);
          const magmaR = makeBiquad('lp', 110, sr, 1.3);
          const steamBp = makeBiquad('bp', 1450, sr, 1.1);
          for (let i = 0; i < len; i++) {
            const t = i / sr;
            const sub = Math.sin(twoPi * 44 * t + 0.5 * Math.sin(twoPi * 1.8 * t)) * 0.08;
            const steamMod = 0.5 + 0.5 * Math.sin(twoPi * 0.32 * t);
            const pL = pinkL(), pR = pinkR();
            L[i] = magmaL(pL) * 1.2 + sub + steamBp(pL) * 0.22 * steamMod;
            R[i] = magmaR(pR) * 1.2 + sub * 0.95 + steamBp(pR) * 0.22 * steamMod;
          }
          for (let t = 0.4 + rand() * 0.6; t < seconds - 0.3; t += 0.9 + rand() * 1.2) {
            const at = Math.round(t * sr);
            const dur = Math.round(0.16 * sr);
            const pan = rand() * 1.4 - 0.7;
            let ph = 0;
            for (let k = 0; k < dur && at + k < len; k++) {
              const u = k / dur;
              ph += (twoPi * (85 + 140 * u * u)) / sr;
              addPan(L, R, at + k, Math.sin(ph) * Math.sin(Math.PI * u) * 0.22, pan);
            }
          }
          break;
        }

        case 'cave-drips': {
          // Subterranean limestone cavern: deep hollow draft + resonant water drops with echoing cavern taps
          const draftL = makeBiquad('lp', 190, sr, 0.9);
          const draftR = makeBiquad('lp', 190, sr, 0.9);
          for (let i = 0; i < len; i++) {
            L[i] = draftL(pinkL()) * 0.25;
            R[i] = draftR(pinkR()) * 0.25;
          }
          const drops = new Float32Array(len);
          for (let t = 0.25 + rand() * 0.4; t < seconds - 0.4; t += 0.45 + rand() * 0.75) {
            const f0 = 780 + rand() * 1350;
            const echoes = [[0, 0.28], [0.085, 0.14], [0.19, 0.08], [0.32, 0.04]];
            for (let e = 0; e < echoes.length; e++) {
              const at = Math.round((t + echoes[e][0]) * sr);
              const gain = echoes[e][1];
              const dur = Math.round(0.032 * sr);
              let ph = 0;
              for (let k = 0; k < dur && at + k < len; k++) {
                const u = k / dur;
                ph += (twoPi * f0 * (1 + 0.48 * u * u)) / sr;
                drops[at + k] += Math.sin(ph) * Math.sin(Math.PI * u) * Math.exp(-u * 2.2) * gain;
              }
            }
          }
          placeInRoom(L, R, drops, 0.1, sr, 0.95);
          break;
        }

        case 'fireplace': {
          // Cozy hearth fireplace: warm chimney draft, resinous pine wood snaps, soft ember crackle
          const draftL = makeBiquad('lp', 240, sr, 0.8);
          const draftR = makeBiquad('lp', 240, sr, 0.8);
          const flameBp = makeBiquad('bp', 520, sr, 0.9);
          const snapHp = makeBiquad('hp', 1650, sr, 0.85);
          for (let i = 0; i < len; i++) {
            const t = i / sr;
            const flick = 0.65 + 0.35 * Math.sin(twoPi * 1.9 * t + Math.sin(twoPi * 0.7 * t));
            let pop = 0;
            if (rand() < 0.0025) pop = (rand() * 2 - 1) * 0.85;
            else if (rand() < 0.018) pop = (rand() * 2 - 1) * 0.22;
            const crk = snapHp(pop);
            const pL = pinkL(), pR = pinkR();
            L[i] = draftL(pL) * 0.48 * flick + flameBp(pL) * 0.22 + crk * 0.75;
            R[i] = draftR(pR) * 0.48 * flick + flameBp(pR) * 0.22 + crk * 0.65;
          }
          break;
        }

        case 'kitchen-cooking': {
          // Busy kitchen: sizzling frying pan, bubbling pot, rhythmic knife chopping on wood board
          const hoodL = makeBiquad('lp', 340, sr, 0.7);
          const hoodR = makeBiquad('lp', 340, sr, 0.7);
          const sizzleHp = makeBiquad('hp', 2100, sr, 0.8);
          for (let i = 0; i < len; i++) {
            const siz = sizzleHp(rand() * 2 - 1) * (0.14 + (rand() < 0.02 ? 0.28 : 0));
            L[i] = hoodL(pinkL()) * 0.28 + siz * 0.85;
            R[i] = hoodR(pinkR()) * 0.28 + siz * 0.55;
          }
          // Chopping board taps
          for (let t = 0.3; t < seconds - 0.2; t += 0.26 + (rand() < 0.25 ? 0.35 : 0.04 * rand())) {
            const at = Math.round(t * sr);
            const chopBp = makeBiquad('bp', 820 + rand() * 240, sr, 3.5);
            for (let k = 0; k < Math.round(0.035 * sr) && at + k < len; k++) {
              addPan(L, R, at + k, chopBp(rand() * 2 - 1) * Math.exp((-k / sr) * 110) * 0.55, 0.4);
            }
          }
          break;
        }

        case 'washing-machine': {
          // Close-up washing machine: rhythmic forward/reverse water agitation slosh + spin motor whine
          const sloshBp = makeBiquad('bp', 540, sr, 1.3);
          const lowLp = makeBiquad('lp', 180, sr, 0.9);
          let motorPh = 0;
          for (let i = 0; i < len; i++) {
            const t = i / sr;
            const stroke = Math.sin(twoPi * 0.85 * t);
            const agitate = Math.pow(Math.abs(stroke), 1.4);
            motorPh += (twoPi * (95 + 85 * agitate)) / sr;
            const w = pinkL();
            const v = lowLp(w) * 0.55 + sloshBp(w) * 0.85 * agitate + Math.sin(motorPh) * 0.035 * agitate;
            addPan(L, R, i, v, 0.25 * stroke);
          }
          break;
        }

        case 'shower': {
          // Running shower: pressurized water spray + tiled stall resonance + warm tub droplet patter
          const sprayL = makeBiquad('bp', 1850, sr, 0.75);
          const sprayR = makeBiquad('bp', 2050, sr, 0.75);
          const tileL = makeBiquad('bp', 480, sr, 1.4);
          const tileR = makeBiquad('bp', 520, sr, 1.4);
          for (let i = 0; i < len; i++) {
            const wL = rand() * 2 - 1, wR = rand() * 2 - 1;
            const drop = rand() < 0.008 ? (rand() * 2 - 1) * 0.35 : 0;
            L[i] = sprayL(wL) * 0.32 + tileL(wL + drop) * 0.35;
            R[i] = sprayR(wR) * 0.32 + tileR(wR + drop) * 0.35;
          }
          break;
        }

        case 'lawnmower': {
          // Gasoline lawnmower outside: 4-stroke engine chug + blade deck whir passing back and forth
          const deckBp = makeBiquad('bp', 420, sr, 1.2);
          const mufflerLp = makeBiquad('lp', 280, sr, 1.1);
          const period = Math.max(6, Math.min(12, seconds));
          let engPh = 0;
          for (let i = 0; i < len; i++) {
            const t = i / sr;
            const cyc = (t % period) / period;
            const prox = 0.35 + 0.65 * Math.sin(Math.PI * cyc);
            engPh += (twoPi * (49 + 1.5 * Math.sin(twoPi * 0.8 * t))) / sr;
            const pulse = Math.tanh((Math.sin(engPh) + 0.75 * Math.sin(2 * engPh) + 0.5 * Math.sin(3 * engPh) + 0.3 * Math.sin(4 * engPh)) * 1.8);
            const v = (mufflerLp(pulse) * 0.14 + deckBp(pinkL()) * 0.45) * prox;
            addPan(L, R, i, v, -0.7 + 1.4 * cyc);
          }
          break;
        }

        case 'chainsaw': {
          // Two-stroke chainsaw: sputtering idle popping up into high-RPM timber cuts
          const bodyBp = makeBiquad('bp', 680, sr, 1.4);
          const barkHp = makeBiquad('bp', 1650, sr, 1.8);
          let ph = 0;
          for (let i = 0; i < len; i++) {
            const t = i / sr;
            const cyc = (t % 3.2) / 3.2;
            const throttle = cyc > 0.22 && cyc < 0.82 ? Math.min(1, (cyc - 0.22) / 0.12, (0.82 - cyc) / 0.15) : 0;
            const load = cyc > 0.38 && cyc < 0.72 ? 0.86 : 1.0;
            const f = (42 + 165 * throttle) * load + 4 * Math.sin(twoPi * 19 * t);
            ph += (twoPi * f) / sr;
            const raw = Math.tanh((Math.sin(ph) + 0.85 * Math.sin(2 * ph) + 0.65 * Math.sin(3 * ph) + 0.45 * Math.sin(4 * ph)) * 2.2);
            const v = (bodyBp(raw) * 0.22 + barkHp(raw + (rand() * 2 - 1) * 0.25) * 0.18) * (0.35 + 0.65 * throttle);
            addPan(L, R, i, v, 0.25 * Math.sin(twoPi * 0.3 * t));
          }
          break;
        }

        case 'church-bells': {
          // Town square church bells: deep bronze carillon bells tolling over a gentle breeze
          const breezeL = makeBiquad('lp', 360, sr, 0.7);
          const breezeR = makeBiquad('lp', 360, sr, 0.7);
          for (let i = 0; i < len; i++) {
            L[i] = breezeL(pinkL()) * 0.22;
            R[i] = breezeR(pinkR()) * 0.22;
          }
          const notes = [261.63, 329.63, 392.00, 293.66];
          let step = 0;
          for (let t = 0.3; t < seconds - 0.3; t += 1.35, step++) {
            const f0 = notes[step % notes.length];
            const at = Math.round(t * sr);
            const dur = Math.min(len - at, Math.round(2.4 * sr));
            const pan = -0.35 + 0.7 * ((step % 3) / 2);
            for (let k = 0; k < dur; k++) {
              const s = k / sr;
              const env = Math.min(1, s / 0.005);
              // Bronze bell partials (hum 0.5, prime 1.0, minor third 1.2, fifth 1.5, nominal 2.0, upper 2.6)
              const bell =
                0.45 * Math.sin(twoPi * f0 * 0.5 * s) * Math.exp(-s * 1.4) +
                0.85 * Math.sin(twoPi * f0 * 1.0 * s) * Math.exp(-s * 2.1) +
                0.55 * Math.sin(twoPi * f0 * 1.19 * s) * Math.exp(-s * 3.2) +
                0.40 * Math.sin(twoPi * f0 * 1.5 * s) * Math.exp(-s * 4.5) +
                0.60 * Math.sin(twoPi * f0 * 2.0 * s) * Math.exp(-s * 5.8) +
                0.30 * Math.sin(twoPi * f0 * 2.66 * s) * Math.exp(-s * 8.5);
              addPan(L, R, at + k, bell * env * 0.14, pan);
            }
          }
          break;
        }

        case 'carnival': {
          // Carnival midway: steam calliope organ waltz, midway game bells, joyful crowd chatter
          const airL = makeBiquad('lp', 520, sr, 0.7);
          const airR = makeBiquad('lp', 520, sr, 0.7);
          const waltz = [523.25, 659.25, 783.99, 659.25, 587.33, 783.99, 987.77, 783.99];
          let ph = 0;
          for (let i = 0; i < len; i++) {
            const t = i / sr;
            const note = waltz[Math.floor(t * 3.2) % waltz.length];
            const vib = 1 + 0.008 * Math.sin(twoPi * 6.2 * t);
            ph += (twoPi * note * vib) / sr;
            const calliope = (Math.sin(ph) + 0.25 * Math.sin(2 * ph) + 0.15 * Math.sin(3 * ph)) * 0.032;
            L[i] = airL(pinkL()) * 0.26 + calliope * 0.85;
            R[i] = airR(pinkR()) * 0.26 + calliope * 0.65;
          }
          addMurmur(L, R, sr, rand, 28, 1.06, 0.5);
          break;
        }

        case 'haunted-house': {
          // Haunted Victorian corridor: eerie draft wind, creaking wooden floorboards, spectral harmonic moan
          const draftL = makeBiquad('lp', 280, sr, 0.9);
          const draftR = makeBiquad('lp', 280, sr, 0.9);
          let moanPh = 0;
          for (let i = 0; i < len; i++) {
            const t = i / sr;
            const fMoan = 240 + 45 * Math.sin(twoPi * 0.35 * t) + 8 * Math.sin(twoPi * 4.8 * t);
            moanPh += (twoPi * fMoan) / sr;
            const moanEnv = 0.4 + 0.6 * Math.pow(0.5 + 0.5 * Math.sin(twoPi * 0.22 * t), 2);
            const moan = (Math.sin(moanPh) + 0.4 * Math.sin(1.498 * moanPh)) * 0.028 * moanEnv;
            L[i] = draftL(pinkL()) * 0.45 + moan * 0.85;
            R[i] = draftR(pinkR()) * 0.45 + moan * 0.7;
          }
          // Floorboard creaks (slowly decelerating stick-slip wood impulses)
          for (let t = 0.6 + rand() * 0.6; t < seconds - 0.6; t += 2.2 + rand() * 1.8) {
            const at = Math.round(t * sr);
            const dur = Math.round(0.55 * sr);
            const woodBp = makeBiquad('bp', 520 + rand() * 220, sr, 5.5);
            const pan = rand() * 1.4 - 0.7;
            let ph = 0;
            for (let k = 0; k < dur && at + k < len; k++) {
              const u = k / dur;
              ph += (twoPi * (58 - 28 * u)) / sr;
              const stickSlip = Math.pow(Math.max(0, Math.sin(ph)), 6);
              addPan(L, R, at + k, woodBp(stickSlip) * Math.sin(Math.PI * u) * 0.75, pan);
            }
          }
          break;
        }

        case 'plant-room': {
          // An industrial plant heard through a respirator: HVAC roar, a distant pump drone, fan / mains hum, process
          // sounds around the hall (clanks, valves, now and then a distant alarm) and close breathing
          addHvacRoar(L, R, sr, subRand(rand), 1.0);
          addPumpDrone(L, R, sr, subRand(rand), 0.56);
          addFanHum(L, R, sr, subRand(rand), 0.11);
          addProcessSounds(L, R, sr, subRand(rand), 1.6, false, opts);
          addRespirator(L, R, sr, subRand(rand), 2.0, 0, opts);
          break;
        }

        case 'pump-drone': {
          addPumpDrone(L, R, sr, rand, 1);
          break;
        }

        case 'process-sounds': {
          addProcessSounds(L, R, sr, rand, 1, true, opts);
          break;
        }

        case 'respirator': {
          addRespirator(L, R, sr, rand, 1, 0.06, opts);
          break;
        }

        case 'fan-hum': {
          addFanHum(L, R, sr, rand, 1);
          break;
        }

        case 'hvac-roar': {
          addHvacRoar(L, R, sr, rand, 1);
          break;
        }

        case 'alert-tones': {
          addAlertTones(L, R, sr, rand, 1, opts);
          break;
        }

        case 'weather-radio': {
          addWeatherRadio(L, R, sr, rand, 1, opts);
          break;
        }

        case 'dispatch-chatter': {
          addDispatch(L, R, sr, rand, 1, opts);
          break;
        }

        default: {
          for (let i = 0; i < len; i++) {
            L[i] = pinkL() * 0.3;
            R[i] = pinkR() * 0.3;
          }
          break;
        }
      }

      return normalizeScene(L, R, 0.12);
    };

    SC.renderStinger = function renderStinger(id, sr, seed) {
      sr = sr || DSP.SR;
      if (!id || id === 'none') return new Float32Array(0);
      const rand = DSP.rng(((seed || 3030) ^ hashId(id)) >>> 0);
      const twoPi = 2 * Math.PI;

      function allocSec(sec) {
        return new Float32Array(Math.max(1, Math.round(sr * sec)));
      }

      let out;
      switch (id) {
        case 'squelch': {
          // Crisp radio carrier click + band-limited static tail burst (0.28s)
          out = allocSec(0.28);
          const bp = makeBiquad('bp', 1650, sr, 1.1);
          for (let i = 0; i < out.length; i++) {
            const t = i / sr;
            const click = t < 0.012 ? Math.sin(twoPi * 1100 * t) * Math.exp(-t * 220) : 0;
            const burstEnv = t < 0.22 ? 1 : Math.exp(-(t - 0.22) * 55);
            out[i] = click * 0.9 + bp(rand() * 2 - 1) * burstEnv * 0.65;
          }
          break;
        }

        case 'roger': {
          // Two-part walkie-talkie roger beep + brief squelch tail (0.34s)
          out = allocSec(0.34);
          const bp = makeBiquad('bp', 1800, sr, 1.4);
          for (let i = 0; i < out.length; i++) {
            const t = i / sr;
            let s = 0;
            if (t >= 0.02 && t < 0.18) {
              const env = Math.sin((Math.PI * (t - 0.02)) / 0.16);
              s += Math.sin(twoPi * 1950 * t) * env * 0.75;
            }
            if (t >= 0.17 && t < 0.32) {
              const env = Math.exp(-(t - 0.17) * 20);
              s += bp(rand() * 2 - 1) * env * 0.55;
            }
            out[i] = s;
          }
          break;
        }

        case 'quindar-in': {
          // NASA Apollo Quindar intro tone: 2525 Hz for 250ms
          out = allocSec(0.26);
          for (let i = 0; i < out.length; i++) {
            const t = i / sr;
            const env = Math.min(1, t / 0.008) * Math.min(1, (0.26 - t) / 0.012);
            out[i] = Math.sin(twoPi * 2525 * t) * Math.max(0, env);
          }
          break;
        }

        case 'quindar-out': {
          // NASA Apollo Quindar outro tone: 2475 Hz for 250ms
          out = allocSec(0.26);
          for (let i = 0; i < out.length; i++) {
            const t = i / sr;
            const env = Math.min(1, t / 0.008) * Math.min(1, (0.26 - t) / 0.012);
            out[i] = Math.sin(twoPi * 2475 * t) * Math.max(0, env);
          }
          break;
        }

        case 'pa-chime': {
          // Classic 3-note airport PA chime (G4 - E5 - C5, 1.25s)
          out = allocSec(1.25);
          const notes = [
            { start: 0.00, f: 392.00 }, // G4
            { start: 0.32, f: 659.25 }, // E5
            { start: 0.64, f: 523.25 }, // C5
          ];
          for (let n = 0; n < notes.length; n++) {
            const { start, f } = notes[n];
            const sIdx = Math.round(start * sr);
            for (let i = sIdx; i < out.length; i++) {
              const t = (i - sIdx) / sr;
              const env = Math.min(1, t / 0.006) * Math.exp(-t * 4.2);
              out[i] += (Math.sin(twoPi * f * t) + 0.35 * Math.sin(twoPi * f * 2 * t) * Math.exp(-t * 8) + 0.15 * Math.sin(twoPi * f * 3 * t) * Math.exp(-t * 14)) * env;
            }
          }
          break;
        }

        case 'cabin-chime': {
          // Airplane "Fasten Seatbelt" hi-lo ding-dong (A5 -> F5, 0.95s)
          out = allocSec(0.95);
          const notes = [
            { start: 0.00, f: 783.99 }, // G5
            { start: 0.34, f: 659.25 }, // E5
          ];
          for (let n = 0; n < notes.length; n++) {
            const { start, f } = notes[n];
            const sIdx = Math.round(start * sr);
            for (let i = sIdx; i < out.length; i++) {
              const t = (i - sIdx) / sr;
              const env = Math.min(1, t / 0.005) * Math.exp(-t * 4.8);
              out[i] += (Math.sin(twoPi * f * t) + 0.28 * Math.sin(twoPi * f * 2 * t) * Math.exp(-t * 10)) * env;
            }
          }
          break;
        }

        case 'news-sting': {
          // Urgent breaking-news pulse + brassy resolve chord (1.1s)
          out = allocSec(1.1);
          const pulses = [0.00, 0.11, 0.22, 0.33, 0.44];
          for (let p = 0; p < pulses.length; p++) {
            const sIdx = Math.round(pulses[p] * sr);
            const dur = Math.round(0.08 * sr);
            for (let k = 0; k < dur && sIdx + k < out.length; k++) {
              const t = k / sr;
              const env = Math.exp(-t * 28);
              out[sIdx + k] += (Math.sin(twoPi * 880 * t) + 0.5 * Math.sin(twoPi * 1760 * t)) * env * 0.55;
            }
          }
          const chordStart = Math.round(0.55 * sr);
          const chordFreqs = [440, 554.37, 659.25, 880];
          for (let i = chordStart; i < out.length; i++) {
            const t = (i - chordStart) / sr;
            const env = Math.min(1, t / 0.015) * Math.exp(-t * 4.5);
            let s = 0;
            for (let c = 0; c < chordFreqs.length; c++) {
              const f = chordFreqs[c];
              s += Math.sin(twoPi * f * t) + 0.35 * Math.sin(twoPi * f * 2 * t);
            }
            out[i] += s * env * 0.25;
          }
          break;
        }

        case 'phone-pickup': {
          // Receiver lift clack + brief US dial tone (350 + 440 Hz) (0.48s)
          out = allocSec(0.48);
          const bp = makeBiquad('bp', 1200, sr, 1.5);
          for (let i = 0; i < out.length; i++) {
            const t = i / sr;
            let s = 0;
            if (t < 0.06) {
              s += bp(rand() * 2 - 1) * Math.exp(-t * 65) * 0.9;
            }
            if (t >= 0.08 && t < 0.44) {
              const env = Math.min(1, (t - 0.08) / 0.01) * Math.min(1, (0.44 - t) / 0.02);
              s += (Math.sin(twoPi * 350 * t) + Math.sin(twoPi * 440 * t)) * env * 0.35;
            }
            out[i] = s;
          }
          break;
        }

        case 'phone-hangup': {
          // Receiver slam clunk + disconnect double beep (0.50s)
          out = allocSec(0.50);
          const lp = makeBiquad('lp', 650, sr, 1.2);
          for (let i = 0; i < out.length; i++) {
            const t = i / sr;
            let s = 0;
            if (t < 0.08) {
              s += lp(rand() * 2 - 1) * Math.exp(-t * 50) * 1.1;
            }
            if ((t >= 0.12 && t < 0.24) || (t >= 0.30 && t < 0.42)) {
              s += (Math.sin(twoPi * 480 * t) + Math.sin(twoPi * 620 * t)) * 0.32;
            }
            out[i] = s;
          }
          break;
        }

        case 'trailer-boom': {
          // Cinematic sub-bass impact + brassy low growl (1.5s)
          out = allocSec(1.5);
          const lp = makeBiquad('lp', 280, sr, 0.9);
          let ph = 0;
          for (let i = 0; i < out.length; i++) {
            const t = i / sr;
            const f = 38 + 110 * Math.exp(-t * 9);
            ph += (twoPi * f) / sr;
            const sub = Math.sin(ph) * Math.exp(-t * 2.2);
            const impact = lp(rand() * 2 - 1) * Math.exp(-t * 6.5) * 0.7;
            const brass = Math.tanh((Math.sin(twoPi * 55 * t) + 0.6 * Math.sin(twoPi * 110 * t)) * 2.5) * Math.exp(-t * 2.8) * 0.35;
            out[i] = sub * 0.8 + impact + brass;
          }
          break;
        }

        case 'tv-static': {
          // Channel knob click + bright static burst (0.38s)
          out = allocSec(0.38);
          const hp = makeBiquad('hp', 600, sr, 0.8);
          for (let i = 0; i < out.length; i++) {
            const t = i / sr;
            const env = Math.min(1, t / 0.01) * Math.exp(-t * 4.5);
            out[i] = hp(rand() * 2 - 1) * env;
          }
          break;
        }

        case 'sci-fi-bleep': {
          // Rapid computer telemetry arpeggio (0.45s)
          out = allocSec(0.45);
          const tones = [1174.66, 1567.98, 2093.00, 1396.91, 2349.32, 3135.96];
          const stepSec = 0.45 / tones.length;
          for (let i = 0; i < out.length; i++) {
            const t = i / sr;
            const idx = Math.min(tones.length - 1, Math.floor(t / stepSec));
            const local = (t - idx * stepSec) / stepSec;
            const env = Math.sin(Math.PI * local);
            out[i] = Math.sin(twoPi * tones[idx] * t) * env;
          }
          break;
        }

        case 'boing': {
          // Cartoon springy jaw-harp / rubber-band bounce ("boiiing!", 0.72s)
          out = allocSec(0.72);
          let ph = 0;
          let y1 = 0, y2 = 0;
          const T = 1 / sr;
          for (let i = 0; i < out.length; i++) {
            const t = i * T;
            const u = t / 0.72;
            const bounce = Math.sin(twoPi * 13.5 * t) * Math.exp(-t * 3.2);
            const f = 105 + 175 * Math.pow(u, 0.55) + 75 * bounce;
            ph += twoPi * f * T;
            // Rich buzz source (harmonics 1..7)
            let buzz = 0;
            for (let h = 1; h <= 7; h++) {
              buzz += Math.sin(h * ph + (h > 1 ? bounce * 1.4 : 0)) / Math.pow(h, 0.65);
            }
            // Sweeping vocal-mouth formant resonator ("b-o-i-n-g": 320 Hz -> 1450 Hz)
            const fc = 340 + 1080 * Math.pow(u, 0.6) + 280 * bounce;
            const bw = 180;
            const c = -Math.exp(-twoPi * bw * T);
            const b = 2 * Math.exp(-Math.PI * bw * T) * Math.cos(twoPi * fc * T);
            const y = (1 - b - c) * buzz + b * y1 + c * y2;
            y2 = y1;
            y1 = y;
            const env = Math.min(1, t / 0.004) * Math.exp(-t * 3.4);
            out[i] = (buzz * 0.42 + y * 0.75) * env;
          }
          break;
        }

        case 'slide-whistle': {
          // Upward-then-dip cartoon slide whistle (0.70s)
          out = allocSec(0.70);
          let ph = 0;
          for (let i = 0; i < out.length; i++) {
            const t = i / sr;
            const u = t / 0.70;
            const f = 520 + 1350 * Math.sin(Math.PI * Math.pow(u, 0.65));
            ph += (twoPi * f) / sr;
            const env = Math.sin(Math.PI * u);
            const breath = (rand() * 2 - 1) * 0.04 * env;
            out[i] = (Math.sin(ph) + 0.12 * Math.sin(2 * ph)) * env + breath;
          }
          break;
        }

        case 'rimshot': {
          // Classic "ba-dum-tss" (snare -> floor tom -> splash cymbal, 1.05s)
          out = allocSec(1.05);
          const snareBp = makeBiquad('bp', 1750, sr, 1.1);
          const cymHp = makeBiquad('hp', 3100, sr, 0.85);
          const cymBp = makeBiquad('bp', 5200, sr, 1.2);
          let snarePh = 0;
          let tomPh = 0;
          for (let i = 0; i < out.length; i++) {
            const t = i / sr;
            let s = 0;
            // "ba" (crisp snare hit at 0.0s)
            if (t < 0.17) {
              const fSnare = 185 + 90 * Math.exp(-t * 55);
              snarePh += (twoPi * fSnare) / sr;
              const body = Math.sin(snarePh) * Math.exp(-t * 32) * 0.65;
              const wires = snareBp(rand() * 2 - 1) * Math.exp(-t * 24) * 0.75;
              s += body + wires;
            }
            // "dum" (warm floor tom at 0.16s, phase-integrated)
            if (t >= 0.16 && t < 0.44) {
              const lt = t - 0.16;
              const fTom = 112 + 68 * Math.exp(-lt * 26);
              tomPh += (twoPi * fTom) / sr;
              const tomClick = lt < 0.012 ? (rand() * 2 - 1) * Math.exp(-lt * 180) * 0.25 : 0;
              s += (Math.sin(tomPh) + 0.22 * Math.sin(2 * tomPh) * Math.exp(-lt * 25)) * Math.exp(-lt * 12) * 0.88 + tomClick;
            }
            // "tss" (splash cymbal at 0.36s)
            if (t >= 0.36) {
              const ct = t - 0.36;
              const w = rand() * 2 - 1;
              const modes =
                Math.sin(twoPi * 3180 * ct) +
                Math.sin(twoPi * 4410 * ct) +
                Math.sin(twoPi * 5730 * ct) +
                Math.sin(twoPi * 7190 * ct) * 0.7;
              const cymEnv = Math.min(1, ct / 0.004) * (0.38 * Math.exp(-ct * 18) + 0.62 * Math.exp(-ct * 4.8));
              s += (cymHp(w) * 0.68 + cymBp(w) * 0.45 + modes * 0.07) * cymEnv;
            }
            out[i] = s;
          }
          break;
        }

        case 'air-horn': {
          // Detuned stadium air-horn blast (0.72s)
          out = allocSec(0.72);
          const freqs = [390, 412, 585, 780, 824];
          for (let i = 0; i < out.length; i++) {
            const t = i / sr;
            const env = Math.min(1, t / 0.015) * (t < 0.55 ? 1 : Math.exp(-(t - 0.55) * 18));
            let s = 0;
            for (let f = 0; f < freqs.length; f++) {
              s += Math.sin(twoPi * freqs[f] * t + 0.3 * Math.sin(twoPi * freqs[f] * 2 * t));
            }
            out[i] = Math.tanh(s * 0.7) * env;
          }
          break;
        }

        case 'record-scratch': {
          // High-velocity vinyl needle scrub ("wicka-wicka-scritch", 0.68s)
          out = allocSec(0.68);
          const grooveBp = makeBiquad('bp', 1650, sr, 1.3);
          const gritHp = makeBiquad('hp', 2200, sr, 0.8);
          let ph = 0;
          for (let i = 0; i < out.length; i++) {
            const t = i / sr;
            // Three distinct forward/reverse scrub strokes with brief turnaround zero-crossings
            let u = 0;
            let strokeGain = 1;
            if (t < 0.21) {
              u = t / 0.21;
              strokeGain = Math.sin(Math.PI * u);
            } else if (t < 0.42) {
              u = (t - 0.21) / 0.21;
              strokeGain = Math.sin(Math.PI * u) * 0.92;
            } else {
              u = (t - 0.42) / 0.26;
              strokeGain = Math.sin(Math.PI * u) * 1.05;
            }
            const vel = Math.sin(Math.PI * u);
            const f = 260 + 1650 * Math.pow(vel, 1.35);
            ph += (twoPi * f) / sr;
            const groove = Math.tanh((Math.sin(ph) + 0.65 * Math.sin(2.02 * ph) + 0.4 * Math.sin(3.1 * ph)) * 1.8);
            const friction = grooveBp(rand() * 2 - 1) * 0.55 + gritHp(rand() * 2 - 1) * 0.35;
            out[i] = (groove * 0.65 + friction) * Math.pow(vel, 0.5) * strokeGain;
          }
          break;
        }

        case 'applause': {
          // Dense audience clapping burst (1.35s)
          out = allocSec(1.35);
          const roomBp = makeBiquad('bp', 1150, sr, 0.9);
          for (let i = 0; i < out.length; i++) {
            out[i] = roomBp(rand() * 2 - 1) * 0.08;
          }
          const numClaps = 260;
          for (let c = 0; c < numClaps; c++) {
            const pos = Math.floor(rand() * (out.length - Math.round(0.035 * sr)));
            const bp1 = makeBiquad('bp', 780 + rand() * 1450, sr, 1.6);
            const bp2 = makeBiquad('bp', 1800 + rand() * 1600, sr, 1.8);
            const amp = 0.16 + rand() * 0.32;
            const dur = Math.round((0.016 + rand() * 0.014) * sr);
            for (let k = 0; k < dur && pos + k < out.length; k++) {
              const env = Math.exp(-k / (0.0032 * sr));
              const w = rand() * 2 - 1;
              out[pos + k] += (bp1(w) * 0.75 + bp2(w) * 0.45) * env * amp;
            }
          }
          const fadeIn = Math.round(0.12 * sr);
          const fadeOut = Math.round(0.28 * sr);
          for (let i = 0; i < fadeIn; i++) out[i] *= i / fadeIn;
          for (let i = 0; i < fadeOut; i++) out[out.length - 1 - i] *= i / fadeOut;
          break;
        }

        case 'censor-beep': {
          // Standard 1000 Hz broadcast censor bleep (0.45s)
          out = allocSec(0.45);
          for (let i = 0; i < out.length; i++) {
            const t = i / sr;
            const env = Math.min(1, t / 0.006, (0.45 - t) / 0.008);
            out[i] = Math.sin(twoPi * 1000 * t) * Math.max(0, env);
          }
          break;
        }

        case 'flatline': {
          // Two ECG monitor pips followed by continuous flatline tone (1.15s)
          out = allocSec(1.15);
          for (let i = 0; i < out.length; i++) {
            const t = i / sr;
            let env = 0;
            if (t >= 0.02 && t < 0.11) env = Math.sin((Math.PI * (t - 0.02)) / 0.09);
            else if (t >= 0.24 && t < 0.33) env = Math.sin((Math.PI * (t - 0.24)) / 0.09);
            else if (t >= 0.46) env = Math.min(1, (t - 0.46) / 0.008, (1.15 - t) / 0.02);
            out[i] = (Math.sin(twoPi * 960 * t) + 0.18 * Math.sin(twoPi * 1920 * t)) * Math.max(0, env);
          }
          break;
        }

        case 'sonar-ping': {
          // Naval active sonar ping at 1480 Hz with metallic hull ring and water echo (1.10s)
          out = allocSec(1.10);
          const waterBp = makeBiquad('bp', 1480, sr, 3.5);
          for (let i = 0; i < out.length; i++) {
            const t = i / sr;
            const env = Math.min(1, t / 0.004) * (0.7 * Math.exp(-t * 8.5) + 0.3 * Math.exp(-t * 2.4));
            const echo = t > 0.32 ? Math.exp(-(t - 0.32) * 3.8) * Math.sin(twoPi * 1474 * t) * 0.28 : 0;
            out[i] = Math.sin(twoPi * 1480 * t) * env + echo + waterBp(rand() * 2 - 1) * env * 0.08;
          }
          break;
        }

        case 'gavel-bang': {
          // Three hardwood gavel strikes on a courtroom sounding block (0.85s)
          out = allocSec(0.85);
          const hits = [0.02, 0.26, 0.50];
          for (let h = 0; h < hits.length; h++) {
            const sIdx = Math.round(hits[h] * sr);
            const wood1 = makeBiquad('bp', 420, sr, 4.5);
            const wood2 = makeBiquad('bp', 1180, sr, 5.5);
            const crack = makeBiquad('bp', 2650, sr, 2.5);
            for (let k = 0; k < Math.round(0.22 * sr) && sIdx + k < out.length; k++) {
              const t = k / sr;
              const w = rand() * 2 - 1;
              out[sIdx + k] += (wood1(w) * Math.exp(-t * 28) * 1.1 + wood2(w) * Math.exp(-t * 45) * 0.9 + crack(w) * Math.exp(-t * 110) * 0.7);
            }
          }
          break;
        }

        case 'cash-register': {
          // Mechanical cash drawer latch spring + bright bronze bell ("cha-ching!", 0.78s)
          out = allocSec(0.78);
          const mechBp = makeBiquad('bp', 950, sr, 2.0);
          const rattleBp = makeBiquad('bp', 2200, sr, 3.0);
          for (let i = 0; i < out.length; i++) {
            const t = i / sr;
            let s = 0;
            if (t < 0.14) {
              const w = rand() * 2 - 1;
              s += (mechBp(w) + rattleBp(w) * 0.7) * Math.exp(-t * 24) * 0.85;
            }
            if (t >= 0.12) {
              const bt = t - 0.12;
              const env = Math.min(1, bt / 0.003) * Math.exp(-bt * 6.2);
              s += (Math.sin(twoPi * 2480 * bt) + 0.55 * Math.sin(twoPi * 5180 * bt) * Math.exp(-bt * 12) + 0.3 * Math.sin(twoPi * 6840 * bt) * Math.exp(-bt * 18)) * env;
            }
            out[i] = s;
          }
          break;
        }

        case 'camera-shutter': {
          // DSLR mirror-slap shutter double click + flash capacitor charge whine (0.65s)
          out = allocSec(0.65);
          const clickBp = makeBiquad('bp', 2100, sr, 1.8);
          let ph = 0;
          for (let i = 0; i < out.length; i++) {
            const t = i / sr;
            let s = 0;
            if (t < 0.035) s += clickBp(rand() * 2 - 1) * Math.exp(-t * 140) * 1.2;
            if (t >= 0.045 && t < 0.085) s += clickBp(rand() * 2 - 1) * Math.exp(-(t - 0.045) * 130) * 1.0;
            if (t >= 0.09) {
              const ft = t - 0.09;
              const f = 1400 + 2600 * (1 - Math.exp(-ft * 5.5));
              ph += (twoPi * f) / sr;
              s += Math.sin(ph) * Math.min(1, ft / 0.03) * Math.exp(-ft * 3.2) * 0.35;
            }
            out[i] = s;
          }
          break;
        }

        case 'doorbell': {
          // Classic two-tone tubular chime ("ding-dong", E5 -> C5, 1.05s)
          out = allocSec(1.05);
          const notes = [{ at: 0.0, f: 659.25 }, { at: 0.38, f: 523.25 }];
          for (let n = 0; n < notes.length; n++) {
            const sIdx = Math.round(notes[n].at * sr);
            const f = notes[n].f;
            for (let i = sIdx; i < out.length; i++) {
              const t = (i - sIdx) / sr;
              const env = Math.min(1, t / 0.004) * Math.exp(-t * 4.2);
              out[i] += (Math.sin(twoPi * f * t) + 0.4 * Math.sin(twoPi * f * 2.76 * t) * Math.exp(-t * 11)) * env;
            }
          }
          break;
        }

        case 'elevator-ding': {
          // Bright brass elevator arrival bell (0.75s)
          out = allocSec(0.75);
          const f = 1174.66;
          for (let i = 0; i < out.length; i++) {
            const t = i / sr;
            const env = Math.min(1, t / 0.003) * Math.exp(-t * 5.2);
            out[i] = (Math.sin(twoPi * f * t) + 0.45 * Math.sin(twoPi * f * 2.42 * t) * Math.exp(-t * 12) + 0.2 * Math.sin(twoPi * f * 3.85 * t) * Math.exp(-t * 20)) * env;
          }
          break;
        }

        case 'boxing-bell': {
          // Heavy ringside brass boxing bell triple strike (0.95s)
          out = allocSec(0.95);
          const strikes = [0.0, 0.24, 0.48];
          for (let s = 0; s < strikes.length; s++) {
            const sIdx = Math.round(strikes[s] * sr);
            for (let i = sIdx; i < out.length; i++) {
              const t = (i - sIdx) / sr;
              const env = Math.min(1, t / 0.002) * Math.exp(-t * 5.8);
              const clank = (
                Math.sin(twoPi * 820 * t) +
                0.75 * Math.sin(twoPi * 1345 * t) +
                0.55 * Math.sin(twoPi * 1980 * t) * Math.exp(-t * 8) +
                0.40 * Math.sin(twoPi * 2790 * t) * Math.exp(-t * 14)
              );
              out[i] += Math.tanh(clank * 0.8) * env * 0.55;
            }
          }
          break;
        }

        case 'referee-whistle': {
          // Sports pea-whistle blast (~2850 Hz with 32 Hz cork-pea trill + breath turbulence, 0.62s)
          out = allocSec(0.62);
          const breathBp = makeBiquad('bp', 2850, sr, 2.2);
          let ph = 0;
          for (let i = 0; i < out.length; i++) {
            const t = i / sr;
            const env = Math.min(1, t / 0.015, (0.62 - t) / 0.04);
            const pea = 0.68 + 0.32 * Math.sin(twoPi * 32 * t);
            const f = 2840 + 65 * Math.sin(twoPi * 32 * t);
            ph += (twoPi * f) / sr;
            out[i] = ((Math.sin(ph) + 0.25 * Math.sin(2 * ph)) * pea + breathBp(rand() * 2 - 1) * 0.28) * Math.max(0, env);
          }
          break;
        }

        case 'laser-zap': {
          // Classic sci-fi downward-sweeping resonant FM laser zap (0.42s)
          out = allocSec(0.42);
          let ph = 0;
          for (let i = 0; i < out.length; i++) {
            const t = i / sr;
            const u = t / 0.42;
            const f = 140 + 2400 * Math.exp(-u * 6.5);
            ph += (twoPi * f) / sr;
            const env = Math.min(1, t / 0.003) * Math.exp(-u * 3.2);
            out[i] = Math.tanh((Math.sin(ph + 1.2 * Math.sin(2 * ph)) + 0.4 * Math.sin(3 * ph)) * 1.5) * env;
          }
          break;
        }

        case 'power-down': {
          // Machine/reactor power-down pitch drop and filter shutoff (0.95s)
          out = allocSec(0.95);
          let ph = 0;
          for (let i = 0; i < out.length; i++) {
            const t = i / sr;
            const u = t / 0.95;
            const f = 55 + 780 * Math.pow(1 - u, 2.2);
            ph += (twoPi * f) / sr;
            const env = Math.min(1, t / 0.015) * Math.sin((Math.PI * (1 - u)) * 0.5);
            out[i] = (Math.sin(ph) + 0.5 * Math.sin(2 * ph) + 0.25 * Math.sin(3 * ph) * (1 - u)) * env;
          }
          break;
        }

        case 'sad-trombone': {
          // Comedy "wah-wah-wah-waaaah" descending trombone (1.42s)
          out = allocSec(1.42);
          let ph = 0;
          let y1 = 0, y2 = 0;
          const T = 1 / sr;
          for (let i = 0; i < out.length; i++) {
            const t = i * T;
            let f = 246.94;
            let noteEnv = 0;
            let wah = 0.5;
            if (t < 0.26) {
              const u = t / 0.26;
              f = 293.66 * (1 - 0.03 * u);
              noteEnv = Math.sin(Math.PI * u);
              wah = Math.sin(Math.PI * u);
            } else if (t < 0.52) {
              const u = (t - 0.26) / 0.26;
              f = 277.18 * (1 - 0.03 * u);
              noteEnv = Math.sin(Math.PI * u);
              wah = Math.sin(Math.PI * u);
            } else if (t < 0.78) {
              const u = (t - 0.52) / 0.26;
              f = 261.63 * (1 - 0.03 * u);
              noteEnv = Math.sin(Math.PI * u);
              wah = Math.sin(Math.PI * u);
            } else {
              const u = (t - 0.78) / 0.64;
              f = (246.94 - 22 * u) * (1 + 0.018 * Math.sin(twoPi * 5.5 * t));
              noteEnv = Math.min(1, u / 0.08) * Math.exp(-u * 2.4);
              wah = 0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, u * 1.4));
            }
            ph += twoPi * f * T;
            let brass = 0;
            for (let h = 1; h <= 8; h++) brass += Math.sin(h * ph) / Math.pow(h, 0.75);
            const fc = 420 + 950 * wah;
            const bw = 220;
            const c = -Math.exp(-twoPi * bw * T);
            const b = 2 * Math.exp(-Math.PI * bw * T) * Math.cos(twoPi * fc * T);
            const y = (1 - b - c) * brass + b * y1 + c * y2;
            y2 = y1; y1 = y;
            out[i] = (brass * 0.25 + y * 0.85) * noteEnv;
          }
          break;
        }

        case 'magic-chime': {
          // Ascending pentatonic sparkle glissando (0.95s)
          out = allocSec(0.95);
          const freqs = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.5, 1567.98, 1760.0, 2093.0];
          for (let n = 0; n < freqs.length; n++) {
            const sIdx = Math.round(n * 0.048 * sr);
            const f = freqs[n];
            for (let i = sIdx; i < out.length; i++) {
              const t = (i - sIdx) / sr;
              const env = Math.min(1, t / 0.003) * Math.exp(-t * 6.5);
              out[i] += (Math.sin(twoPi * f * t) + 0.35 * Math.sin(twoPi * f * 2 * t) * Math.exp(-t * 12)) * env * 0.35;
            }
          }
          break;
        }

        default: {
          out = allocSec(0.25);
          for (let i = 0; i < out.length; i++) {
            const t = i / sr;
            out[i] = Math.sin(twoPi * 880 * t) * Math.sin((Math.PI * i) / out.length);
          }
          break;
        }
      }

      return normalizeMono(out, 0.82);
    };

    SC.renderNoise = function renderNoise(type, sr, seconds, seed) {
      sr = sr || DSP.SR;
      seconds = Math.max(0.05, Number(seconds) || 2);
      const len = Math.max(1, Math.round(sr * seconds));
      const out = new Float32Array(len);
      if (!type || type === 'none') return out;

      const rand = DSP.rng(((seed || 4040) ^ hashId(type)) >>> 0);
      const twoPi = 2 * Math.PI;

      if (type === 'static') {
        const bp = makeBiquad('bp', 1500, sr, 0.7);
        const pink = makePink(rand);
        let whistlePh = 0;
        for (let i = 0; i < len; i++) {
          const t = i / sr;
          const flutter = 0.75 + 0.25 * Math.sin(twoPi * 5.5 * t + Math.sin(twoPi * 1.3 * t));
          whistlePh += (twoPi * (1850 + 35 * Math.sin(twoPi * 0.7 * t))) / sr;
          const whistle = 0.015 * Math.sin(whistlePh);
          out[i] = (bp(rand() * 2 - 1) * 0.7 + pink() * 0.3 + whistle) * flutter;
        }
        return normalizeMono(out, 0.75, 0.16);
      }

      if (type === 'crackle') {
        const hp = makeBiquad('hp', 1400, sr, 0.8);
        const bp = makeBiquad('bp', 900, sr, 0.9);
        for (let i = 0; i < len; i++) {
          // Fine surface hiss + dust crackle
          let v = bp(rand() * 2 - 1) * 0.08;
          if (rand() < 0.004) {
            v += (rand() * 2 - 1) * 0.85;
          } else if (rand() < 0.025) {
            v += (rand() * 2 - 1) * 0.25;
          }
          out[i] = hp(v);
        }
        return normalizeMono(out, 0.82, 0.12);
      }

      if (type === 'hum') {
        const pink = makePink(rand);
        for (let i = 0; i < len; i++) {
          const t = i / sr;
          out[i] =
            0.55 * Math.sin(twoPi * 60 * t) +
            0.28 * Math.sin(twoPi * 120 * t) +
            0.18 * Math.sin(twoPi * 180 * t) +
            0.09 * Math.sin(twoPi * 240 * t) +
            0.05 * Math.sin(twoPi * 300 * t) +
            0.03 * pink();
        }
        return normalizeMono(out, 0.75, 0.16);
      }

      if (type === 'hiss') {
        // Cheap-microphone / preamp noise floor: bright broadband hiss with a little low rumble
        const hp = makeBiquad('hp', 1200, sr, 0.6);
        const pink = makePink(rand);
        for (let i = 0; i < len; i++) {
          out[i] = hp(rand() * 2 - 1) * 0.8 + pink() * 0.15;
        }
        return normalizeMono(out, 0.75, 0.16);
      }

      return out;
    };
  }

  VFX.defineScenes = defineScenes;
  VFX.SC = VFX.SC || {};
  defineScenes(VFX.SC, VFX.DSP || {});

  if (typeof module === 'object' && module.exports) {
    module.exports = VFX;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : window));
