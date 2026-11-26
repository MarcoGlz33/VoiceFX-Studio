(function (root) {
  'use strict';

  const VFX = (root.VFX = root.VFX || {});
  const STORAGE_KEY = 'vfx_custom_presets_v1';
  // Length limits (memory: a voice takes ~11 MB per minute as a recording, about as much again once processed)
  const VOICE_MAX_SEC = 20 * 60;          // one voice's recording or imported file
  const IMPORT_MAX_BYTES = 400 * 1024 * 1024;
  const PROJECT_WARN_SEC = 60 * 60;       // all voices together: a warning, not a limit
  const MINUS = '−';
  // One colour per stacked voice (lane bar, waveform); a voice keeps its colour when others are removed
  const VOICE_COLORS = ['#0071e3', '#d6336c', '#0c8599', '#e67700', '#6741d9', '#2b8a3e'];
  // Layer colours (as in styles.css), for the part-time bands on the timeline
  const LAYER_COLORS = { character: '#0071e3', expression: '#c2255c', effect: '#c25e00' };

  // ZIP archive (stored, no compression) of [{ name, bytes: Uint8Array }], for "All files (.zip)"
  const CRC_TABLE = (function () {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(bytes) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  function makeZip(files, date) {
    const d = date || new Date();
    const dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const dosDate = ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    const enc = new TextEncoder();
    const locals = [];
    const centrals = [];
    let offset = 0;
    for (let i = 0; i < files.length; i++) {
      const name = enc.encode(files[i].name);
      const data = files[i].bytes instanceof Uint8Array ? files[i].bytes : new Uint8Array(files[i].bytes);
      const crc = crc32(data);
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true);
      lh.setUint16(4, 20, true);
      lh.setUint16(6, 0x0800, true); // UTF-8 names
      lh.setUint16(8, 0, true);      // stored
      lh.setUint16(10, dosTime, true);
      lh.setUint16(12, dosDate, true);
      lh.setUint32(14, crc, true);
      lh.setUint32(18, data.length, true);
      lh.setUint32(22, data.length, true);
      lh.setUint16(26, name.length, true);
      lh.setUint16(28, 0, true);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true);
      ch.setUint16(4, 20, true);
      ch.setUint16(6, 20, true);
      ch.setUint16(8, 0x0800, true);
      ch.setUint16(10, 0, true);
      ch.setUint16(12, dosTime, true);
      ch.setUint16(14, dosDate, true);
      ch.setUint32(16, crc, true);
      ch.setUint32(20, data.length, true);
      ch.setUint32(24, data.length, true);
      ch.setUint16(28, name.length, true);
      ch.setUint32(42, offset, true);
      locals.push(new Uint8Array(lh.buffer), name, data);
      centrals.push(new Uint8Array(ch.buffer), name);
      offset += 30 + name.length + data.length;
    }
    let cdSize = 0;
    for (let i = 0; i < centrals.length; i++) cdSize += centrals[i].length;
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, files.length, true);
    end.setUint16(10, files.length, true);
    end.setUint32(12, cdSize, true);
    end.setUint32(16, offset, true);
    const parts = locals.concat(centrals, [new Uint8Array(end.buffer)]);
    let size = 0;
    for (let i = 0; i < parts.length; i++) size += parts[i].length;
    const out = new Uint8Array(size);
    let at = 0;
    for (let i = 0; i < parts.length; i++) {
      out.set(parts[i], at);
      at += parts[i].length;
    }
    return out;
  }
  VFX.makeZip = makeZip;

  // Recordings inside session files: 16-bit PCM, base64
  function encodePcm16(f32) {
    const bytes = new Uint8Array(f32.length * 2);
    const dv = new DataView(bytes.buffer);
    for (let i = 0; i < f32.length; i++) {
      dv.setInt16(i * 2, Math.max(-32768, Math.min(32767, Math.round(f32[i] * 32767))), true);
    }
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  function decodePcm16(b64) {
    const bin = atob(String(b64 || ''));
    const n = bin.length >> 1;
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let v = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8);
      if (v >= 32768) v -= 65536;
      out[i] = v / 32767;
    }
    return out;
  }

  // Recordings in browser storage: 16-bit (half the space of the Float32 they are in memory). Reading takes
  // both (sessions saved before this were Float32).
  function toStoredAudio(f32) {
    if (!f32 || !f32.length) return null;
    const out = new Int16Array(f32.length);
    for (let i = 0; i < f32.length; i++) out[i] = Math.max(-32768, Math.min(32767, Math.round(f32[i] * 32767)));
    return out;
  }
  function fromStoredAudio(a) {
    if (!a || !a.length) return null;
    if (a instanceof Float32Array) return a;
    if (a instanceof Int16Array) {
      const out = new Float32Array(a.length);
      for (let i = 0; i < a.length; i++) out[i] = a[i] / 32767;
      return out;
    }
    return new Float32Array(a);
  }
  VFX.toStoredAudio = toStoredAudio;
  VFX.fromStoredAudio = fromStoredAudio;

  // A session as a .vfxsession file (JSON, recordings as PCM) and back. parseSessionFile throws on anything
  // that is not a session.
  function sessionFileText(session) {
    const copy = Object.assign({}, session, {
      voices: session.voices.map(function (v) {
        return Object.assign({}, v, { audio: v.audio && v.audio.length ? { pcm16: encodePcm16(v.audio), sr: 44100 } : null });
      }),
    });
    return JSON.stringify(copy);
  }
  // The same file as a Blob made of parts: the recordings' base64 is never joined into one giant string (a
  // long session used to exceed the browser's string length limit). Same bytes as sessionFileText.
  function sessionFileBlob(session) {
    const marks = [];
    const copy = Object.assign({}, session, {
      voices: session.voices.map(function (v, i) {
        if (!v.audio || !v.audio.length) return Object.assign({}, v, { audio: null });
        marks.push(i);
        return Object.assign({}, v, { audio: { pcm16: '@@VFX_AUDIO_' + i + '@@', sr: 44100 } });
      }),
    });
    const json = JSON.stringify(copy);
    const parts = [];
    let pos = 0;
    for (let k = 0; k < marks.length; k++) {
      const mark = '"@@VFX_AUDIO_' + marks[k] + '@@"';
      const at = json.indexOf(mark, pos);
      parts.push(json.slice(pos, at), '"');
      const a = session.voices[marks[k]].audio;
      // base64 in slices of whole 3-byte groups
      const chunk = 3 * 65536;
      for (let i = 0; i < a.length; i += chunk / 2) parts.push(encodePcm16(a.subarray(i, Math.min(a.length, i + chunk / 2))));
      parts.push('"');
      pos = at + mark.length;
    }
    parts.push(json.slice(pos));
    return typeof Blob !== 'undefined' ? new Blob(parts, { type: 'application/json' }) : parts.join('');
  }
  VFX.sessionFileBlob = sessionFileBlob;

  // What a browser lacks for this app (w: its window). fatal: nothing works without it (Web Audio, offline
  // rendering for exports, workers); partial: one part does not (the preview's limiter and gate need audio
  // worklets, sessions and autosave need IndexedDB, recording needs the microphone API). chromium: Chrome or Edge,
  // the browsers the app is made and tested for.
  function browserProblems(w) {
    w = w || {};
    const fatal = [];
    const partial = [];
    if (!(w.AudioContext || w.webkitAudioContext)) fatal.push('Web Audio');
    if (!(w.OfflineAudioContext || w.webkitOfflineAudioContext)) fatal.push('offline rendering');
    if (typeof w.Worker !== 'function' || typeof w.Blob !== 'function' || !w.URL || typeof w.URL.createObjectURL !== 'function') fatal.push('background workers');
    if (typeof w.AudioWorkletNode !== 'function') partial.push('the preview\'s limiter and gate');
    if (!w.indexedDB) partial.push('saving sessions in the browser');
    const nav = w.navigator || {};
    if (!(nav.mediaDevices && typeof nav.mediaDevices.getUserMedia === 'function') || typeof w.MediaRecorder !== 'function') partial.push('recording');
    const brands = nav.userAgentData && Array.isArray(nav.userAgentData.brands) ? nav.userAgentData.brands.map(function (b) { return b.brand; }).join(' ') : '';
    const chromium = /Chromium|Google Chrome|Microsoft Edge/.test(brands) || /Chrome\/|Edg\//.test(String(nav.userAgent || ''));
    return { fatal: fatal, partial: partial, chromium: chromium };
  }
  VFX.browserProblems = browserProblems;

  // "a", "a and b", "a, b and c"
  function andList(items) {
    return items.length > 1 ? items.slice(0, -1).join(', ') + ' and ' + items[items.length - 1] : (items[0] || '');
  }

  function parseSessionFile(text) {
    let data;
    try {
      data = JSON.parse(text);
    } catch (_) {
      throw new Error('Not a Voice FX session file');
    }
    if (!data || data.kind !== 'voice-fx-session' || !Array.isArray(data.voices) || !data.voices.length) {
      throw new Error('Not a Voice FX session file');
    }
    if (VFX.checkSessionVersion) VFX.checkSessionVersion(data);
    data.voices = data.voices.slice(0, VFX.MAX_VOICES || 6).map(function (v) {
      return Object.assign({}, v, { audio: v && v.audio && v.audio.pcm16 ? decodePcm16(v.audio.pcm16) : null });
    });
    return data;
  }
  VFX.encodePcm16 = encodePcm16;
  VFX.decodePcm16 = decodePcm16;
  VFX.sessionFileText = sessionFileText;
  VFX.parseSessionFile = parseSessionFile;

  // Saved sessions in this browser (IndexedDB, works on file://): 'sessions' holds whole sessions with their
  // recordings, 'meta' a small summary per session for the list. Version 2 adds 'autosave' (the working
  // project: 'current', and 'recovered' while a restore is on offer) and 'audio' (the autosave's recordings,
  // stored once each by id).
  const DB_VERSION = 2;
  let sessionDb = null;
  let onDbBlocked = null;        // set by the app: tell the user another tab holds an old version open
  function openSessionDb() {
    if (sessionDb) return sessionDb;
    sessionDb = new Promise(function (resolve, reject) {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('Browser storage is not available'));
        return;
      }
      const req = indexedDB.open('voice-fx-studio', DB_VERSION);
      req.onupgradeneeded = function () {
        const db = req.result;
        if (!db.objectStoreNames.contains('sessions')) db.createObjectStore('sessions', { keyPath: 'name' });
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'name' });
        if (!db.objectStoreNames.contains('autosave')) db.createObjectStore('autosave');
        if (!db.objectStoreNames.contains('audio')) db.createObjectStore('audio');
      };
      req.onblocked = function () {
        if (onDbBlocked) onDbBlocked();
      };
      req.onsuccess = function () {
        const db = req.result;
        // A newer version (another tab) or a delete wants the database: let go of it
        db.onversionchange = function () {
          try { db.close(); } catch (_) {}
          sessionDb = null;
        };
        resolve(db);
      };
      req.onerror = function () { reject(req.error); };
    });
    sessionDb.catch(function () { sessionDb = null; });
    return sessionDb;
  }
  function sessionTx(stores, mode, work) {
    return openSessionDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        const tx = db.transaction(stores, mode);
        const result = work(tx);
        tx.oncomplete = function () { resolve(result && 'result' in result ? result.result : undefined); };
        tx.onerror = function () { reject(tx.error); };
        tx.onabort = function () { reject(tx.error || new Error('Storage transaction aborted')); };
      });
    });
  }
  const SessionStore = {
    list: function () {
      return sessionTx(['meta'], 'readonly', function (tx) { return tx.objectStore('meta').getAll(); }).then(function (all) {
        return (all || []).sort(function (a, b) { return String(b.savedAt).localeCompare(String(a.savedAt)); });
      });
    },
    get: function (name) {
      return sessionTx(['sessions'], 'readonly', function (tx) { return tx.objectStore('sessions').get(name); }).then(function (s) {
        if (s && Array.isArray(s.voices)) s.voices = s.voices.map(function (v) { return Object.assign({}, v, { audio: fromStoredAudio(v && v.audio) }); });
        return s;
      });
    },
    put: function (session, meta) {
      const stored = Object.assign({}, session, {
        voices: session.voices.map(function (v) { return Object.assign({}, v, { audio: toStoredAudio(v.audio) }); }),
      });
      return sessionTx(['sessions', 'meta'], 'readwrite', function (tx) {
        tx.objectStore('sessions').put(stored);
        tx.objectStore('meta').put(meta);
        return null;
      });
    },
    remove: function (name) {
      return sessionTx(['sessions', 'meta'], 'readwrite', function (tx) {
        tx.objectStore('sessions').delete(name);
        tx.objectStore('meta').delete(name);
        return null;
      });
    },
  };
  VFX.SessionStore = SessionStore;
  VFX.crc32 = crc32;

  // A few settings kept in the browser apart from sessions, in a small database of their own (a sessions upgrade
  // never touches it): for now the folder files are saved to (a handle the browser can keep)
  const PrefStore = {
    db: null,
    open: function () {
      if (PrefStore.db) return PrefStore.db;
      PrefStore.db = new Promise(function (resolve, reject) {
        if (typeof indexedDB === 'undefined') {
          reject(new Error('Browser storage is not available'));
          return;
        }
        const req = indexedDB.open('voice-fx-studio-prefs', 1);
        req.onupgradeneeded = function () { req.result.createObjectStore('prefs'); };
        req.onsuccess = function () {
          const db = req.result;
          db.onversionchange = function () {
            try { db.close(); } catch (_) {}
            PrefStore.db = null;
          };
          resolve(db);
        };
        req.onerror = function () { reject(req.error); };
      });
      PrefStore.db.catch(function () { PrefStore.db = null; });
      return PrefStore.db;
    },
    tx: function (mode, work) {
      return PrefStore.open().then(function (db) {
        return new Promise(function (resolve, reject) {
          const tx = db.transaction(['prefs'], mode);
          const req = work(tx.objectStore('prefs'));
          tx.oncomplete = function () { resolve(req && 'result' in req ? req.result : undefined); };
          tx.onerror = function () { reject(tx.error); };
          tx.onabort = function () { reject(tx.error || new Error('Storage transaction aborted')); };
        });
      });
    },
    get: function (key) {
      return PrefStore.tx('readonly', function (store) { return store.get(key); });
    },
    // null removes the setting
    set: function (key, value) {
      return PrefStore.tx('readwrite', function (store) { return value === null ? store.delete(key) : store.put(value, key); });
    },
    // "Delete my data": the whole database
    clear: function () {
      const open = PrefStore.db || Promise.resolve(null);
      PrefStore.db = null;
      return open.then(function (db) { if (db) db.close(); }, function () {}).then(function () {
        if (typeof indexedDB === 'undefined') return undefined;
        return new Promise(function (resolve) {
          const req = indexedDB.deleteDatabase('voice-fx-studio-prefs');
          req.onsuccess = req.onerror = req.onblocked = function () { resolve(); };
        });
      });
    },
  };

  VFX.PrefStore = PrefStore;

  // Writes a file into a folder the user picked (File System Access API, Chrome / Edge), replacing one of that name.
  // Throws when it cannot (no permission any more, the folder is gone, the disk is full): the caller downloads it.
  async function writeToFolder(dir, name, blob) {
    const file = await dir.getFileHandle(name, { create: true });
    const out = await file.createWritable();
    try {
      await out.write(blob);
    } catch (err) {
      try { await out.abort(); } catch (_) {}
      throw err;
    }
    await out.close();
  }
  VFX.writeToFolder = writeToFolder;

  // Permission to write in a picked folder: 'granted', 'denied' or 'prompt'; with ask, a 'prompt' is asked for (the
  // browser shows it only while a click still counts, so ask before anything slow, like rendering an export)
  async function folderPermission(dir, ask) {
    if (!dir) return 'denied';
    if (typeof dir.queryPermission !== 'function') return 'granted';
    let state = await dir.queryPermission({ mode: 'readwrite' });
    if (state === 'prompt' && ask && typeof dir.requestPermission === 'function') state = await dir.requestPermission({ mode: 'readwrite' });
    return state;
  }
  VFX.folderPermission = folderPermission;

  // The autosaved working project. A record is a session whose recordings are { ref: id } into 'audio'.
  const AutosaveStore = {
    read: function (slot) {
      return sessionTx(['autosave'], 'readonly', function (tx) { return tx.objectStore('autosave').get(slot); });
    },
    readAudio: function (id) {
      return sessionTx(['audio'], 'readonly', function (tx) { return tx.objectStore('audio').get(id); }).then(fromStoredAudio);
    },
    // In one transaction: the record in `slot` (null: delete it), the recordings it needs that are not stored
    // yet ([{ id, data }]), and the removal of stored recordings no record uses any more. Resolves with the ids
    // of the recordings it removed (they must be written again if a voice uses them later, e.g. after an undo).
    write: function (slot, record, newAudio) {
      return sessionTx(['autosave', 'audio'], 'readwrite', function (tx) {
        const audio = tx.objectStore('audio');
        const saves = tx.objectStore('autosave');
        const removed = [];
        const result = { result: removed };
        for (let i = 0; i < (newAudio || []).length; i++) audio.put(toStoredAudio(newAudio[i].data), newAudio[i].id);
        if (record) saves.put(record, slot);
        else saves.delete(slot);
        const recs = saves.getAll();
        recs.onsuccess = function () {
          const used = new Set();
          (recs.result || []).forEach(function (r) {
            ((r && r.voices) || []).forEach(function (v) { if (v && v.audio && v.audio.ref) used.add(v.audio.ref); });
          });
          const keys = audio.getAllKeys();
          keys.onsuccess = function () {
            (keys.result || []).forEach(function (k) {
              if (!used.has(k)) {
                audio.delete(k);
                removed.push(k);
              }
            });
          };
        };
        return result;
      });
    },
    remove: function (slot) {
      return AutosaveStore.write(slot, null, []);
    },
  };
  VFX.AutosaveStore = AutosaveStore;

  // The tabs are the layers, plus Source (your recording) and Output (levels + export).
  // 'pane' is what the middle column shows; the right column shows that tab's settings.
  const TABS = [
    { id: 'source', label: 'Source', pane: 'source' },
    { id: 'character', label: 'Character', pane: 'library', title: 'Choose a voice or character' },
    { id: 'expression', label: 'Expression', pane: 'library', title: 'Choose an expression' },
    { id: 'effect', label: 'Effect', pane: 'library', title: 'Choose an effect' },
    { id: 'space', label: 'Space', pane: 'library', title: 'Choose a space' },
    { id: 'background', label: 'Background', pane: 'library', title: 'Add background sounds' },
    { id: 'output', label: 'Output', pane: 'output' },
  ];

  // Settings that do nothing in the current state, with the reason shown under their label
  function anySound(p) {
    for (let i = 0; i < VFX.SOUND_SLOTS.length; i++) {
      const s = p[VFX.SOUND_SLOTS[i].scene];
      if (s && s !== 'none') return true;
    }
    return false;
  }
  const NO_SOUNDS = function (p) { return anySound(p) ? '' : 'Add a background sound first'; };
  const DEPENDS = {
    robotPitch: function (p) { return p.robot > 0 ? '' : 'Turn up robot mix'; },
    vibratoRate: function (p) { return p.vibratoDepth > 0 ? '' : 'Turn up depth'; },
    ringFreq: function (p) { return p.ringMix > 0 ? '' : 'Turn up ring mod mix'; },
    reverbMix: function (p) { return p.reverbType !== 'none' ? '' : 'Pick a room first'; },
    formantFollow: function (p) { return p.targetPitch >= 50 ? '' : 'Set a target pitch first'; },
    echoTime: function (p) { return p.echoMix > 0 ? '' : 'Turn up echo mix'; },
    echoFeedback: function (p) { return p.echoMix > 0 ? '' : 'Turn up echo mix'; },
    stingerVol: function (p) { return (p.startStinger !== 'none' || p.endStinger !== 'none') ? '' : 'Pick a stinger first'; },
    bgTone: NO_SOUNDS,
    duck: NO_SOUNDS,
    fadeIn: NO_SOUNDS,
    fadeOut: NO_SOUNDS,
    preRoll: NO_SOUNDS,
    postRoll: NO_SOUNDS,
  };

  function formatTime(sec) {
    sec = Math.max(0, Number(sec) || 0);
    const m = Math.floor(sec / 60);
    const s = sec - m * 60;
    return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
  }

  function decimalsFor(step) {
    return step >= 1 ? 0 : (step >= 0.1 ? 1 : 2);
  }

  function trimNum(v, dec) {
    return String(Number(Math.abs(v).toFixed(dec)));
  }

  function signed(v, dec) {
    const n = Number(v);
    const sign = n > 0 ? '+' : (n < 0 ? MINUS : '');
    return sign + trimNum(n, dec);
  }

  // Value of a setting as { num, unit } for the value box
  function formatParts(schema, val) {
    const v = Number(val);
    if (schema.id === 'pan') {
      if (Math.abs(v) < 0.01) return { num: 'Center', unit: '' };
      return { num: (v < 0 ? 'L ' : 'R ') + Math.round(Math.abs(v) * 100), unit: '%' };
    }
    if (schema.id === 'effort') {
      if (Math.abs(v) < 0.01) return { num: 'Normal', unit: '' };
      return { num: (v < 0 ? 'Soft ' : 'Loud ') + Math.round(Math.abs(v) * 100), unit: '%' };
    }
    if (schema.id === 'targetPitch' && v < 50) return { num: 'Off', unit: '' };
    if (schema.zero !== undefined && v === 0) return { num: schema.zero, unit: '' };
    switch (schema.unit) {
      case '/min': return { num: String(Math.round(v)), unit: '/min' };
      case '%': return { num: String(Math.round(v * 100)), unit: '%' };
      case 'st': return { num: (schema.id === 'pitch' || schema.id === 'formant' || schema.id === 'exPitch') ? signed(v, 2) : trimNum(v, 2), unit: 'st' };
      case 'dB': return { num: signed(v, 1), unit: 'dB' };
      case 'Hz': return v >= 1000 ? { num: trimNum(v / 1000, 1), unit: 'kHz' } : { num: String(Math.round(v)), unit: 'Hz' };
      case 's': return { num: trimNum(v, 2), unit: 's' };
      case 'x': return { num: schema.id === 'crushRate' ? String(Math.round(v)) : v.toFixed(2), unit: '×' };
      case 'bits': return { num: String(Math.round(v)), unit: 'bit' };
      default: return { num: String(val), unit: '' };
    }
  }

  // A value typed into a setting, in the units it is shown in (50 % -> 0.5, 1.5 kHz -> 1500, L 30 -> -0.3,
  // Soft 40 -> -0.4, Off / Center / Normal -> 0); null when it is not a number
  function parseTyped(schema, text) {
    let t = String(text || '').trim().toLowerCase().replace(/\u2212/g, '-').replace(',', '.');
    if (/^(off|center|centre|normal|none)$/.test(t)) return 0;
    let sign = 1;
    if (/^(l|left|soft)\b/.test(t)) {
      sign = -1;
      t = t.replace(/^(left|l|soft)\s*/, '');
    } else if (/^(r|right|loud)\b/.test(t)) {
      t = t.replace(/^(right|r|loud)\s*/, '');
    }
    const kilo = /k(hz)?$/.test(t);
    const n = parseFloat(t.replace(/[^0-9.+-eE]/g, ''));
    if (!Number.isFinite(n)) return null;
    let v = sign * n;
    if (schema.unit === '%' || schema.id === 'pan' || schema.id === 'effort') v /= 100;
    else if (schema.unit === 'Hz' && kilo) v *= 1000;
    return v;
  }
  VFX.parseTyped = parseTyped;

  function formatParamValue(schema, val) {
    const p = formatParts(schema, val);
    return p.num + (p.unit ? ' ' + p.unit : '');
  }

  // Frequencies use a log slider (0..1000) so the useful low range is not squeezed into a few pixels
  const LOG_STEPS = 1000;
  function isLog(schema) { return schema.scale === 'log'; }
  function toPos(schema, v) {
    if (!isLog(schema)) return Number(v);
    const x = Math.max(schema.min, Math.min(schema.max, Number(v)));
    return Math.round(LOG_STEPS * Math.log(x / schema.min) / Math.log(schema.max / schema.min));
  }
  function fromPos(schema, pos) {
    if (!isLog(schema)) return Number(pos);
    const v = schema.min * Math.pow(schema.max / schema.min, Number(pos) / LOG_STEPS);
    return Math.round(v / schema.step) * schema.step;
  }

  function helpOf(id) {
    const h = VFX.PARAM_HELP && VFX.PARAM_HELP[id];
    const schema = VFX.PARAM_MAP[id];
    return { label: h ? h[0] : schema.label, text: h ? h[1] : '' };
  }

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function icon(name) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'i');
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS(ns, 'use');
    use.setAttribute('href', '#i-' + name);
    svg.appendChild(use);
    return svg;
  }

  // The coloured part of a slider: from its start, or from 0 for a setting that goes both ways (pitch, pan...),
  // so 0 does not look half on
  function setFill(input) {
    const min = Number(input.min);
    const max = Number(input.max);
    const pos = function (v) { return max > min ? ((v - min) / (max - min)) * 100 : 0; };
    const pct = pos(Number(input.value));
    const zero = min < 0 && max > 0 ? pos(0) : 0;
    input.style.setProperty('--v', pct + '%');
    input.style.setProperty('--a', Math.min(zero, pct) + '%');
    input.style.setProperty('--b', Math.max(zero, pct) + '%');
  }

  function initApp() {
    if (typeof document === 'undefined') return null;

    let activeTab = 'character';
    const libCategory = {};      // tab id -> selected category chip ('All' by default)
    let searchText = '';
    let playheadRaf = null;
    let mixName = null;          // the saved preset that was loaded or saved last
    let savedKey = '';           // layers + tweaks when it was loaded/saved ("Edited" when they differ)

    // Layer stack: one preset per layer (Character / Effect / Space / Background), composed by
    // VFX.composeLayers. `tweaks` holds manual slider values; a tweak is dropped when the layer
    // that owns its parameter changes, on that layer's "Reset changes", or on Reset all.
    //
    // Stacked voices: `layerSlots` and `tweaks` are the SELECTED voice's view: its own Character + Effect
    // and its tweaks of voice settings, plus the shared Space + Background and the shared tweaks. The other
    // voices keep theirs in voiceStates (storeActiveView / loadView move them in and out). The engine holds
    // every voice's audio, start time, mute and parameters (one VFX.composeMix result per voice).
    let layerSlots = VFX.emptyLayers();
    let tweaks = {};
    // A voice's own layers (Character, Expression, Effect), as { layerId: preset or null }
    function emptyVoiceSlots() {
      const o = {};
      for (let i = 0; i < VFX.VOICE_LAYERS.length; i++) o[VFX.VOICE_LAYERS[i]] = null;
      return o;
    }
    function voiceSlotsOf(slots) {
      const o = {};
      for (let i = 0; i < VFX.VOICE_LAYERS.length; i++) o[VFX.VOICE_LAYERS[i]] = (slots && slots[VFX.VOICE_LAYERS[i]]) || null;
      return o;
    }
    function newVoiceState(name, color) {
      return { name: name, color: color, slots: emptyVoiceSlots(), tweaks: {}, ranges: {}, place: null, sourceLabel: '' };
    }
    let voiceStates = [newVoiceState('Voice 1', VOICE_COLORS[0])];
    // Where the voices are: the shared place (Space + Background presets and their tweaks) unless a voice has a
    // place of its own (voiceStates[i].place, same shape). globalTweaks: master level.
    let sharedPlace = { slots: { space: null, background: layerSlots.background }, tweaks: {} };
    let globalTweaks = {};
    let activeVoice = 0;
    let recordingVoice = null;   // the voice a running mic recording goes into
    let exporting = false;

    // id -> { schema, row, input, valueEl, fromEl, tick, kind: 'range' | 'select' }
    const controls = {};
    const tabEls = {};
    const inspPanels = {};
    const soundRows = [];
    let laneEls = [];            // one timeline lane per voice
    let pointer = null;          // pointer down on a lane (click or drag)
    let dragState = null;        // { index, at, scale } while a voice is dragged along the timeline
    let clipSel = null;          // the selected clip: { voice, k } (k: index in the voice's clips, timeline order)
    let clipBoard = null;        // the copied clip: { voice, version (of its recording), from, to }
    let clipDrag = null;         // { index, k, list, layout } while a clip is moved or trimmed
    // AI edition (VoiceFX-AI.html has VFX.AI): its controls, set up near the end (see "AI edition")
    const AI = VFX.AI && VFX.AI.available ? VFX.AI : null;
    let aiUi = null;

    const $ = function (id) { return document.getElementById(id); };

    // DOM elements
    const elRecordBtn = $('btn-record');
    const elRecordLabel = $('label-record');
    const elRecTimer = $('rec-timer');
    const elRecMeter = $('rec-meter-fill');
    const elMicSelect = $('mic-select');
    const elRefreshMics = $('btn-refresh-mics');
    const elChkNs = $('chk-ns');
    const elChkEc = $('chk-ec');
    const elChkAgc = $('chk-agc');
    const elBtnImport = $('btn-import');
    const elFileInput = $('file-input');
    const elDropZone = $('drop-zone');
    const elBtnDemoVoice = $('btn-demo-voice');
    const elSourceInfo = $('source-info');
    const elSourceWave = $('source-wave');
    const elTrimStart = $('trim-start');
    const elTrimEnd = $('trim-end');
    const elTrimStartVal = $('trim-start-val');
    const elTrimEndVal = $('trim-end-val');

    const elTabs = $('layer-tabs');
    const elChain = $('chain-flow');
    const elInspector = $('inspector');
    const elLibraryTitle = $('library-title');
    const elPresetTabs = $('preset-tabs');
    const elPresetGrid = $('preset-grid');
    const elPresetSearch = $('preset-search');
    const elPresetEmpty = $('preset-empty');
    const elBtnSurprise = $('btn-surprise');
    const elBtnReset = $('btn-reset');
    const elMixTitle = $('mix-title');
    const elMixState = $('mix-state');

    const elCustomName = $('custom-preset-name');
    const elBtnSavePreset = $('btn-save-preset');
    const elCustomList = $('custom-preset-list');
    const elCustomCount = $('custom-count');
    const elBtnExportPresets = $('btn-export-presets');
    const elBtnImportPresets = $('btn-import-presets');
    const elPresetsFileInput = $('presets-file-input');

    const elExportFormat = $('export-format');
    const elExportBitrate = $('export-bitrate');
    const elExportChannels = $('export-channels');
    const elExportRate = $('export-rate');
    const elExportBits = $('export-bits');
    const elExportFilename = $('export-filename');
    const elFolderName = $('export-folder-name');
    const elFolderPick = $('export-folder-pick');
    const elFolderReset = $('export-folder-reset');
    const elExportLoudness = $('export-loudness');
    const elLoudInfo = $('export-loudness-info');
    const elExportSummary = $('export-summary');
    const elBtnExport = $('btn-export');
    const elLabelExport = $('label-export');
    const elBtnExportCard = $('btn-export-card');
    const elLabelExportCard = $('label-export-card');
    const elProgressWrap = $('export-progress-wrap');
    const elProgressFill = $('export-progress-fill');
    const elProgressText = $('export-progress-text');

    const elBtnPlay = $('btn-play');
    const elLabelPlay = $('label-play');
    const elIconPlay = $('icon-play');
    const elBtnStop = $('btn-stop');
    const elAbGroup = $('btn-ab');
    const elBtnLoop = $('btn-loop');
    const elTransportTime = $('transport-time');
    const elStatusText = $('status-text');

    const elRuler = $('tl-ruler');
    const elLanes = $('tl-lanes');
    const elBtnAddVoice = $('btn-add-voice');
    const elBtnDupVoice = $('btn-dup-voice');
    const elTlHint = $('tl-hint');
    const elClipSplit = $('btn-clip-split');
    const elClipCopy = $('btn-clip-copy');
    const elClipPaste = $('btn-clip-paste');
    const elClipDelete = $('btn-clip-delete');
    const elClipsNote = $('clips-note');
    const elClipsNoteText = $('clips-note-text');
    const elClipsReset = $('clips-reset');
    const elSourceTitle = $('source-title');
    const elSourceInspTitle = $('source-insp-title');
    const elVoiceName = $('voice-name');
    const elVoiceStart = $('voice-start');
    const elVoiceStartVal = $('voice-start-val');
    const elVoiceMute = $('chk-voice-mute');
    const elVoiceExportList = $('voice-export-list');
    const elBtnExportAll = $('btn-export-all');

    const elSessionList = $('session-list');
    const elSessionCount = $('session-count');
    const elSessionName = $('session-name');
    const elBtnSaveSession = $('btn-save-session');
    const elBtnOpenSessionFile = $('btn-open-session-file');
    const elBtnSaveSessionFile = $('btn-save-session-file');
    const elSessionFileInput = $('session-file-input');

    const elBtnAbout = $('btn-about');
    const elAboutModal = $('about-modal');
    const elBtnCloseAbout = $('btn-close-about');

    // The status line; the last messages are kept for "Copy details"
    const statusLog = [];
    function setStatus(msg) {
      if (elStatusText) {
        elStatusText.textContent = msg;
        elStatusText.title = msg;
      }
      statusLog.push(new Date().toISOString().slice(11, 19) + ' ' + msg);
      if (statusLog.length > 40) statusLog.shift();
      // Screen readers hear what matters (saved, opened, failed...), not every "Processing... / Ready"
      if (!/^(Ready|Processing|Rendering|Mixing|Encoding|Measuring|Loading|Synthesizing|Decoding)\b/.test(String(msg))) {
        const live = document.getElementById('sr-live');
        if (live) live.textContent = String(msg);
      }
    }

    // Problems the user has to know about: a red toast (with an action when there is one to offer), the
    // status line, and the log behind "Copy details"
    const errorLog = [];
    let lastProblem = { text: '', at: 0 };
    function errText(err) {
      if (!err) return 'unknown error';
      if (typeof err === 'string') return err;
      return err.message || String(err);
    }
    function reportProblem(text, err, action) {
      const now = Date.now();
      errorLog.push({ at: new Date().toISOString(), text: text, error: errText(err), stack: err && err.stack ? String(err.stack).split('\n').slice(0, 8).join('\n') : '' });
      if (errorLog.length > 20) errorLog.shift();
      setStatus(text);
      // The same problem again right away (a loop, many voices at once) is shown once
      if (text === lastProblem.text && now - lastProblem.at < 4000) return;
      lastProblem = { text: text, at: now };
      showToast(text, action || { label: 'Copy details', run: copyDiagnostics }, { error: true, ms: 14000 });
    }

    // Instantiate Engine
    const engine = VFX.Engine.create({
      onStateChange: function (st) {
        updateTransportUI(st);
        drawTimeline();
        if (st.isPlaying && !playheadRaf) {
          startPlayheadLoop();
        } else if (!st.isPlaying && playheadRaf) {
          cancelAnimationFrame(playheadRaf);
          playheadRaf = null;
          drawTimeline();
        }
      },
      onVoiceUpdated: function () {
        drawSourceWaveform();
        renderTimeline();
        renderExportSummary();
      },
      onStatus: setStatus,
      onLoudness: function (info) { renderLoudness(info); },
      onError: function (err, info) {
        const what = info && info.what ? info.what : 'Audio processing';
        reportProblem(what + ' failed: ' + errText(err), err, info && info.retry ? { label: 'Retry', run: info.retry } : null);
      },
    });

    // Instantiate Recorder
    const recorder = VFX.Recorder.create({
      onStart: function () {
        recordingVoice = voiceStates[activeVoice];
        elRecordBtn.classList.add('recording');
        elRecordLabel.textContent = 'Stop';
        setStatus('Recording ' + (voiceStates.length > 1 ? recordingVoice.name + ' ' : '') + 'from the microphone...');
        showTab('source');
      },
      onLevel: function (peak, elapsedSec) {
        elRecMeter.style.width = Math.min(100, Math.round(peak * 100)) + '%';
        if (elapsedSec !== undefined) elRecTimer.textContent = formatTime(elapsedSec);
      },
      onStop: async function (mono, info) {
        if (info && info.limited) {
          showToast('The recording stopped at ' + Math.round(VOICE_MAX_SEC / 60) + ' minutes, the longest one voice can be. Record the rest in another voice.', null, { ms: 14000 });
        }
        elRecordBtn.classList.remove('recording');
        elRecordLabel.textContent = 'Record';
        elRecMeter.style.width = '0%';
        // The take goes into the voice that was selected when recording started
        const target = voiceStates.indexOf(recordingVoice);
        recordingVoice = null;
        if (target !== -1) selectVoice(target);
        await loadAudioSamples(mono, 'Mic recording');
        refreshMicrophoneList();
      },
      onError: function (err) {
        recordingVoice = null;
        elRecordBtn.classList.remove('recording');
        elRecordLabel.textContent = 'Record';
        elRecMeter.style.width = '0%';
        reportProblem((err && err.message) ? err.message : 'Microphone error: ' + String(err), err, { label: 'Try again', run: function () { elRecordBtn.click(); } });
      },
    });

    // Actions that replace or remove voices wait for a running recording or export (the take would land in
    // the wrong voice, the export would mix half old and half new voices). true (with a message) = wait.
    function blockedBy(what) {
      if (recorder.isRecording() || recorder.isStarting()) {
        setStatus('Stop the recording first, then ' + what + '.');
        return true;
      }
      if (exporting) {
        setStatus('Wait for the export to finish, then ' + what + '.');
        return true;
      }
      return false;
    }

    // New audio for the selected voice. Replacing a recording (not a sample voice) can be undone.
    async function loadAudioSamples(mono, label) {
      if (!mono || mono.length === 0) return;
      const v = voiceStates[activeVoice];
      const info = engine.getVoice(activeVoice);
      const replaced = Boolean(info && info.hasAudio) && !/^Sample voice/.test(v.sourceLabel || '');
      v.sourceLabel = label || 'Audio';
      const pending = engine.setAudio(mono, true);
      syncSourcePane();
      noteChange();
      if (replaced) undoToast('Replaced ' + (voiceStates.length > 1 ? v.name + '’s' : 'the') + ' recording.');
      await pending;
      syncSourcePane();
      renderTabs();
      renderChain();
      renderTimeline();
      renderExportSummary();
    }

    // Source tab (waveform, trim, name) for the selected voice
    function syncSourcePane() {
      const v = voiceStates[activeVoice];
      const raw = engine.getRawAudio();
      const dur = raw && raw.length ? raw.length / engine.SR : 0;
      const trim = engine.getTrim();
      const max = dur > 0 ? dur.toFixed(2) : '1';
      elTrimStart.max = max;
      elTrimEnd.max = max;
      elTrimStart.value = String(dur > 0 ? trim.start : 0);
      elTrimEnd.value = String(dur > 0 ? (trim.end > 0 ? trim.end : dur) : 1);
      setFill(elTrimStart);
      setFill(elTrimEnd);
      elTrimStartVal.textContent = (dur > 0 ? trim.start : 0).toFixed(2) + ' s';
      elTrimEndVal.textContent = (dur > 0 ? (trim.end > 0 ? trim.end : dur) : 0).toFixed(2) + ' s';
      elSourceInfo.textContent = dur > 0
        ? (v.sourceLabel || 'Audio') + ' · ' + dur.toFixed(2) + ' s · 44.1 kHz mono'
        : 'No audio yet. Record, import a file or load a sample voice.';
      elSourceTitle.textContent = voiceStates.length > 1 ? v.name : 'Your voice';
      const info = engine.getVoice(activeVoice);
      const nClips = info && info.edited ? info.clips.length : 0;
      elClipsNote.hidden = !nClips;
      elClipsNoteText.textContent = nClips ? 'Edited on the timeline: ' + nClips + ' clip' + (nClips === 1 ? '' : 's') + '. A new trim here starts over with one clip.' : '';
      drawSourceWaveform();
      if (aiUi) aiUi.renderSource();
    }

    // ------------------------------------------------------------------------------------------
    // Settings panel (right column): one panel per tab, one row per setting
    // ------------------------------------------------------------------------------------------
    function tabOf(id) {
      return VFX.paramLayer(id) || 'output';
    }

    function makeParamRow(id) {
      const schema = VFX.PARAM_MAP[id];
      const help = helpOf(id);
      const row = el('div', 'param-row');
      row.dataset.param = id;

      const lbl = el('label', 'param-label');
      lbl.htmlFor = 'ctrl-' + id;
      const lblText = el('span');
      lblText.appendChild(document.createTextNode(help.label));
      const fromEl = el('small', 'param-from');
      lblText.appendChild(fromEl);
      lbl.appendChild(lblText);
      lbl.title = (help.text ? help.text + ' ' : '') + 'Double-click to undo your change.';
      row.appendChild(lbl);

      const reset = el('button', 'param-reset');
      reset.type = 'button';
      reset.setAttribute('aria-label', 'Undo your change to ' + help.label);
      reset.title = 'Back to the preset value';
      reset.appendChild(icon('undo'));
      reset.addEventListener('click', function () { resetParam(id); });

      const ctrl = { schema: schema, row: row, fromEl: fromEl, kind: schema.type };

      if (schema.type === 'range') {
        const wrap = el('div', 'slider');
        const input = el('input', 'param-slider');
        input.type = 'range';
        input.id = 'ctrl-' + id;
        input.dataset.param = id;
        if (isLog(schema)) {
          input.min = '0';
          input.max = String(LOG_STEPS);
          input.step = '1';
        } else {
          input.min = String(schema.min);
          input.max = String(schema.max);
          input.step = String(schema.step);
        }
        input.value = String(toPos(schema, engine.params[id]));
        input.setAttribute('aria-describedby', 'val-' + id);
        const tick = el('span', 'tick');
        tick.title = 'Preset value';
        tick.hidden = true;
        wrap.appendChild(input);
        wrap.appendChild(tick);

        const valueEl = el('span', 'param-value');
        valueEl.id = 'val-' + id;
        valueEl.title = 'Double-click to undo your change';

        input.addEventListener('input', function () {
          engine.setParam(id, fromPos(schema, input.value), false);
          tweaks[id] = engine.params[id];
          showValue(id);
          afterParamChange(id);
        });
        input.addEventListener('dblclick', function () { resetParam(id); });
        lbl.addEventListener('dblclick', function () { resetParam(id); });
        // Click the value (or press Enter on it) to type one
        valueEl.tabIndex = 0;
        valueEl.setAttribute('role', 'button');
        valueEl.setAttribute('aria-label', help.label + ': type a value');
        valueEl.title = 'Click to type a value';
        const startEdit = function () {
          const box = el('input', 'param-edit');
          box.type = 'text';
          box.inputMode = 'decimal';
          box.value = formatParts(schema, engine.params[id]).num;
          box.setAttribute('aria-label', help.label + ' (' + (formatParts(schema, engine.params[id]).unit || 'value') + ')');
          valueEl.replaceWith(box);
          box.focus();
          box.select();
          let closed = false;
          const done = function (apply) {
            if (closed) return;
            closed = true;
            const v = apply ? parseTyped(schema, box.value) : null;
            box.replaceWith(valueEl);
            if (v !== null) {
              engine.setParam(id, v, true);
              tweaks[id] = engine.params[id];
              syncOneControl(id);
              afterParamChange(id, true);
            }
            showValue(id);
            valueEl.focus();
          };
          box.addEventListener('keydown', function (ev) {
            if (ev.key === 'Enter') {
              ev.preventDefault();
              done(true);
            } else if (ev.key === 'Escape') {
              ev.preventDefault();
              done(false);
            }
          });
          box.addEventListener('blur', function () { done(true); });
        };
        valueEl.addEventListener('click', startEdit);
        valueEl.addEventListener('keydown', function (ev) {
          if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault();
            startEdit();
          }
        });

        row.appendChild(wrap);
        row.appendChild(valueEl);
        ctrl.input = input;
        ctrl.valueEl = valueEl;
        ctrl.tick = tick;
      } else {
        row.classList.add('select-row');
        const select = el('select', 'select-input');
        select.id = 'ctrl-' + id;
        select.dataset.param = id;
        fillOptions(select, schema, null);
        select.addEventListener('change', function () {
          engine.setParam(id, select.value, true);
          tweaks[id] = engine.params[id];
          afterParamChange(id, true);
        });
        lbl.addEventListener('dblclick', function () { resetParam(id); });
        row.appendChild(select);
        ctrl.input = select;
      }
      row.appendChild(reset);
      controls[id] = ctrl;
      return row;
    }

    // Options of a select setting; scenes are grouped (Places, Weather, ...) for easier scanning
    function fillOptions(select, schema, noneLabel) {
      const opts = typeof schema.options === 'function' ? schema.options() : (schema.options || []);
      const groups = {};
      for (let o = 0; o < opts.length; o++) {
        const opt = el('option', null, (o === 0 && noneLabel) ? noneLabel : opts[o].label);
        opt.value = String(opts[o].value);
        if (opts[o].group) {
          if (!groups[opts[o].group]) {
            groups[opts[o].group] = el('optgroup');
            groups[opts[o].group].label = opts[o].group;
            select.appendChild(groups[opts[o].group]);
          }
          groups[opts[o].group].appendChild(opt);
        } else {
          select.appendChild(opt);
        }
      }
      select.value = String(engine.params[schema.id]);
    }

    // One row per background sound slot: name, level and remove; an empty slot offers a sound picker
    function makeSoundSlot(k) {
      const slot = VFX.SOUND_SLOTS[k];
      const row = el('div', 'sound-row empty');
      row.dataset.slot = String(k);

      const head = el('div', 'sound-head');
      head.appendChild(el('span', 'sound-num', String(k + 1)));
      const name = el('span', 'sound-name', 'Empty');
      const rec = el('span', 'rec-badge', 'REC');
      rec.title = 'Real recording (Full edition). Credits in About.';
      rec.hidden = true;
      const from = el('span', 'sound-from');
      const rm = el('button', 'sound-remove');
      rm.type = 'button';
      rm.appendChild(icon('x'));
      rm.addEventListener('click', function () { removeSoundSlot(k); });
      head.appendChild(name);
      head.appendChild(rec);
      head.appendChild(from);
      head.appendChild(rm);
      row.appendChild(head);

      const pick = el('select', 'select-input sound-pick');
      pick.id = 'ctrl-' + slot.scene;
      pick.dataset.param = slot.scene;
      pick.setAttribute('aria-label', 'Sound ' + (k + 1));
      fillOptions(pick, VFX.PARAM_MAP[slot.scene], 'Add a sound…');
      pick.addEventListener('change', function () {
        engine.setParam(slot.scene, pick.value, true);
        tweaks[slot.scene] = engine.params[slot.scene];
        afterParamChange(slot.scene, true);
      });
      row.appendChild(pick);

      const levelRow = el('div', 'sound-level-row');
      const range = el('input', 'param-slider sound-level');
      range.type = 'range';
      range.id = 'ctrl-' + slot.vol;
      range.dataset.param = slot.vol;
      range.min = '0';
      range.max = '1';
      range.step = '0.01';
      range.value = String(engine.params[slot.vol]);
      const pct = el('span', 'sound-pct');
      pct.id = 'val-' + slot.vol;
      range.addEventListener('input', function () {
        engine.setParam(slot.vol, Number(range.value), false);
        tweaks[slot.vol] = engine.params[slot.vol];
        showValue(slot.vol);
        afterParamChange(slot.vol);
      });
      range.addEventListener('dblclick', function () { resetParam(slot.vol); });
      pct.addEventListener('dblclick', function () { resetParam(slot.vol); });
      const wrap = el('div', 'slider');
      wrap.appendChild(range);
      levelRow.appendChild(wrap);
      levelRow.appendChild(pct);
      row.appendChild(levelRow);

      // The sound's own settings (events a minute, alarm interval, breaths a minute...): one row each, shown when the
      // sound in this slot has that setting. A new value makes the sound again, so it is applied when the slider is
      // let go (while dragging, only the number follows)
      const ctls = {};
      for (let c = 0; c < VFX.SOUND_CONTROLS.length; c++) {
        const ctl = VFX.SOUND_CONTROLS[c];
        const id = slot[ctl.key];
        const schema = VFX.PARAM_MAP[id];
        const ctlRow = el('div', 'sound-ctl');
        ctlRow.hidden = true;
        ctlRow.dataset.param = id;
        const label = el('label', 'sound-ctl-label', ctl.label);
        label.htmlFor = 'ctrl-' + id;
        label.title = ctl.help;
        const input = el('input', 'param-slider sound-ctl-slider');
        input.type = 'range';
        input.id = 'ctrl-' + id;
        input.dataset.param = id;
        input.min = String(schema.min);
        input.max = String(schema.max);
        input.step = String(schema.step);
        input.value = String(engine.params[id]);
        const val = el('span', 'sound-ctl-val');
        val.id = 'val-' + id;
        input.addEventListener('input', function () {
          const parts = formatParts(schema, Number(input.value));
          val.textContent = slotValueText(parts);
          setFill(input);
        });
        input.addEventListener('change', function () {
          engine.setParam(id, Number(input.value), true);
          tweaks[id] = engine.params[id];
          showValue(id);
          afterParamChange(id);
        });
        input.addEventListener('dblclick', function () { resetParam(id); });
        val.addEventListener('dblclick', function () { resetParam(id); });
        const wrapC = el('div', 'slider');
        wrapC.appendChild(input);
        ctlRow.appendChild(label);
        ctlRow.appendChild(wrapC);
        ctlRow.appendChild(val);
        row.appendChild(ctlRow);
        controls[id] = { schema: schema, row: ctlRow, input: input, valueEl: val, kind: 'range', slot: true };
        ctls[ctl.key] = ctlRow;
      }

      controls[slot.scene] = { schema: VFX.PARAM_MAP[slot.scene], row: row, input: pick, kind: 'select', slot: true };
      controls[slot.vol] = { schema: VFX.PARAM_MAP[slot.vol], row: row, input: range, valueEl: pct, kind: 'range', slot: true };
      soundRows[k] = { row: row, name: name, rec: rec, from: from, rm: rm, pick: pick, levelRow: levelRow, range: range, ctls: ctls };
      return row;
    }

    // The settings the sound in slot k has (VFX.SOUND_CONTROLS entries), from its SC.SCENES `controls`
    function slotControls(k) {
      const id = engine.params[VFX.SOUND_SLOTS[k].scene];
      const scenes = (VFX.SC && VFX.SC.SCENES) || [];
      let keys = [];
      for (let i = 0; i < scenes.length; i++) {
        if (scenes[i].id === id) keys = scenes[i].controls || [];
      }
      return VFX.SOUND_CONTROLS.filter(function (c) { return keys.indexOf(c.key) !== -1; });
    }

    // A sound slot's value as shown: 40%, 15/min, 50 s, Off
    function slotValueText(parts) {
      const sep = parts.unit && parts.unit !== '%' && parts.unit.charAt(0) !== '/' ? ' ' : '';
      return parts.num + sep + parts.unit;
    }

    // "When" box of a voice layer: the whole voice, or only part of it (from / to, or from the playhead)
    function buildWhenControls(layerId) {
      const box = el('div', 'when');
      const row = el('div', 'when-row');
      row.appendChild(el('span', 'when-label', 'When'));
      const seg = el('div', 'seg when-seg');
      const bAll = el('button', 'on', 'Whole voice');
      bAll.type = 'button';
      const bPart = el('button', null, 'Part of it');
      bPart.type = 'button';
      seg.appendChild(bAll);
      seg.appendChild(bPart);
      row.appendChild(seg);
      box.appendChild(row);

      const range = el('div', 'when-range');
      const fields = el('div', 'when-fields');
      function field(label) {
        const lab = el('label', 'when-field');
        lab.appendChild(el('span', null, label));
        const input = el('input', 'text-input when-num');
        input.type = 'number';
        input.step = '0.05';
        input.min = '0';
        lab.appendChild(input);
        lab.appendChild(el('span', 'muted', 's'));
        fields.appendChild(lab);
        return input;
      }
      const from = field('From');
      const to = field('to');
      range.appendChild(fields);
      const btns = el('div', 'when-btns');
      const bStart = el('button', 'btn btn-sm', 'Start at playhead');
      bStart.type = 'button';
      const bEnd = el('button', 'btn btn-sm', 'End at playhead');
      bEnd.type = 'button';
      btns.appendChild(bStart);
      btns.appendChild(bEnd);
      range.appendChild(btns);
      const hint = el('p', 'when-hint muted');
      range.appendChild(hint);
      box.appendChild(range);

      const playheadSec = function () { return engine.timelineToVoice(activeVoice, engine.getCurrentTime()); };
      const current = function () { return layerRange(layerId); };
      bAll.addEventListener('click', function () { setLayerRange(layerId, null); });
      bPart.addEventListener('click', function () {
        if (current()) return;
        const dur = (engine.getVoice(activeVoice) || {}).duration || 0;
        const t = playheadSec();
        const start = t > 0.05 && t < dur - 0.3 ? t : 0;
        setLayerRange(layerId, { from: start, to: Math.min(dur, start + Math.max(1, dur / 3)) });
      });
      const typed = function () {
        const a = Number(from.value);
        const b = Number(to.value);
        if (Number.isFinite(a) && Number.isFinite(b)) setLayerRange(layerId, { from: a, to: b });
      };
      from.addEventListener('change', typed);
      to.addEventListener('change', typed);
      bStart.addEventListener('click', function () {
        const r = current();
        const dur = (engine.getVoice(activeVoice) || {}).duration || 0;
        const a = playheadSec();
        setLayerRange(layerId, { from: a, to: r && r.to > a + 0.1 ? r.to : Math.min(dur, a + 1) });
      });
      bEnd.addEventListener('click', function () {
        const r = current();
        const b = playheadSec();
        setLayerRange(layerId, { from: r && r.from < b - 0.1 ? r.from : Math.max(0, b - 1), to: b });
      });
      return { box: box, bAll: bAll, bPart: bPart, range: range, from: from, to: to, hint: hint };
    }

    // "Where" box of the Space / Background panels: the selected voice is in the shared place, or in a place of
    // its own (another room, another background: someone on the phone from an airport)
    function buildWhereControls() {
      const box = el('div', 'when');
      const row = el('div', 'when-row');
      const label = el('span', 'when-label', 'Where');
      row.appendChild(label);
      const seg = el('div', 'seg when-seg');
      const bShared = el('button', 'on', 'Same place as everyone');
      bShared.type = 'button';
      const bOwn = el('button', null, 'Its own place');
      bOwn.type = 'button';
      seg.appendChild(bShared);
      seg.appendChild(bOwn);
      row.appendChild(seg);
      box.appendChild(row);
      const hint = el('p', 'when-hint muted');
      box.appendChild(hint);
      bShared.addEventListener('click', function () { if (voiceStates[activeVoice].place) setVoicePlace(false); });
      bOwn.addEventListener('click', function () { if (!voiceStates[activeVoice].place) setVoicePlace(true); });
      return { box: box, label: label, bShared: bShared, bOwn: bOwn, hint: hint };
    }

    function renderWhere(w, multi) {
      w.box.hidden = !multi;
      if (!multi) return;
      const v = voiceStates[activeVoice];
      const own = Boolean(v.place);
      w.label.textContent = 'Where is ' + v.name + '?';
      w.bShared.classList.toggle('on', !own);
      w.bShared.setAttribute('aria-pressed', own ? 'false' : 'true');
      w.bOwn.classList.toggle('on', own);
      w.bOwn.setAttribute('aria-pressed', own ? 'true' : 'false');
      w.hint.textContent = own
        ? v.name + ' has its own room and background sounds, heard only while it talks (and through its Effect, like a phone line). The other voices keep theirs.'
        : 'Same room and background sounds as the other voices in the shared place. Choose "Its own place" for someone somewhere else, like a caller at an airport.';
    }

    function renderWhen(layerId, w, hasPreset) {
      w.box.hidden = !hasPreset;
      if (!hasPreset) return;
      const r = layerRange(layerId);
      w.bAll.classList.toggle('on', !r);
      w.bAll.setAttribute('aria-pressed', r ? 'false' : 'true');
      w.bPart.classList.toggle('on', Boolean(r));
      w.bPart.setAttribute('aria-pressed', r ? 'true' : 'false');
      w.range.hidden = !r;
      const dur = (engine.getVoice(activeVoice) || {}).duration || 0;
      w.from.max = dur.toFixed(2);
      w.to.max = dur.toFixed(2);
      if (r) {
        if (document.activeElement !== w.from) w.from.value = r.from.toFixed(2);
        if (document.activeElement !== w.to) w.to.value = r.to.toFixed(2);
      }
      // The fields count seconds into the recording (the effect stays on the same words when the voice moves);
      // the hint says where that is on the timeline ruler
      let onRuler = '';
      if (r) {
        const ta = engine.voiceToTimeline(activeVoice, r.from);
        const tb = engine.voiceToTimeline(activeVoice, r.to);
        if (ta !== null && tb !== null) onRuler = ' On the timeline: ' + ta.toFixed(2) + '\u2013' + tb.toFixed(2) + ' s.';
      }
      w.hint.textContent = 'Seconds into ' + voiceStates[activeVoice].name + "'s recording (" + dur.toFixed(2) +
        ' s long).' + onRuler + ' Play, pause where it should start or stop, and use the playhead buttons.';
    }

    function buildInspector() {
      for (let t = 0; t < TABS.length; t++) {
        const tab = TABS[t];
        if (tab.id === 'source') {
          inspPanels.source = $('insp-source');
          continue;
        }
        const panel = el('div', 'insp-panel');
        panel.dataset.tab = tab.id;
        panel.id = 'insp-' + tab.id;
        panel.hidden = true;

        const head = el('div', 'insp-head');
        const kicker = el('span', 'kicker l-' + tab.id, tab.label + ' settings');
        const title = el('h3', 'insp-title');
        const desc = el('p', 'insp-desc');
        const actions = el('div', 'insp-actions');
        const resetBtn = el('button', 'btn btn-sm layer-reset');
        resetBtn.type = 'button';
        resetBtn.appendChild(icon('undo'));
        const resetText = el('span');
        resetBtn.appendChild(resetText);
        resetBtn.addEventListener('click', function () { resetTabChanges(tab.id); });
        actions.appendChild(resetBtn);
        let removeBtn = null;
        if (VFX.LAYER_MAP[tab.id]) {
          removeBtn = el('button', 'btn btn-sm layer-remove');
          removeBtn.type = 'button';
          removeBtn.appendChild(icon('x'));
          removeBtn.appendChild(el('span', null, VFX.LAYER_MAP[tab.id].multi ? 'Remove all sounds' : 'Remove'));
          removeBtn.addEventListener('click', function () { setLayer(tab.id, null); });
          actions.appendChild(removeBtn);
        }
        head.appendChild(kicker);
        head.appendChild(title);
        head.appendChild(desc);
        head.appendChild(actions);
        const when = VFX.VOICE_LAYERS.indexOf(tab.id) !== -1 ? buildWhenControls(tab.id) : null;
        if (when) head.appendChild(when.box);
        const where = tab.id === 'space' || tab.id === 'background' ? buildWhereControls() : null;
        if (where) head.appendChild(where.box);
        const legend = el('div', 'legend');
        const me = el('span');
        me.appendChild(el('i', 'me'));
        me.appendChild(document.createTextNode('Changed by you'));
        const pt = el('span');
        pt.appendChild(el('i', 'pt'));
        pt.appendChild(document.createTextNode('Preset value'));
        legend.appendChild(me);
        legend.appendChild(pt);
        head.appendChild(legend);
        panel.appendChild(head);

        const sections = VFX.PARAM_SECTIONS[tab.id] || [];
        const secTitles = [];
        for (let s = 0; s < sections.length; s++) {
          const sec = sections[s];
          const h = el('div', 'insp-sec-h');
          const secTitle = el('span', null, sec.title);
          secTitles.push({ el: secTitle, title: sec.title });
          h.appendChild(secTitle);
          const group = el('div', 'group');
          if (sec.slots) {
            const count = el('small');
            count.id = 'sound-count';
            h.appendChild(count);
            group.id = 'sound-mixer';
            for (let k = 0; k < VFX.SOUND_SLOTS.length; k++) group.appendChild(makeSoundSlot(k));
          } else {
            for (let p = 0; p < sec.params.length; p++) group.appendChild(makeParamRow(sec.params[p]));
          }
          panel.appendChild(h);
          panel.appendChild(group);
        }
        if (tab.id === 'output') {
          panel.appendChild(el('p', 'note', 'Format, quality and file name are in the middle column. Export renders exactly what you hear.'));
        }
        elInspector.appendChild(panel);
        inspPanels[tab.id] = { panel: panel, kicker: kicker, title: title, desc: desc, resetBtn: resetBtn, resetText: resetText, removeBtn: removeBtn, secTitles: secTitles, when: when, where: where };
      }
    }

    function showValue(id) {
      const c = controls[id];
      if (!c || !c.valueEl) return;
      const parts = formatParts(c.schema, engine.params[id]);
      if (c.slot) {
        c.valueEl.textContent = slotValueText(parts);
        return;
      }
      c.valueEl.textContent = parts.num + (parts.unit ? ' ' : '');
      if (parts.unit) c.valueEl.appendChild(el('small', null, parts.unit));
      c.input.setAttribute('aria-valuetext', parts.num + ' ' + parts.unit);
    }

    function syncOneControl(id) {
      const c = controls[id];
      if (!c) return;
      if (c.kind === 'range') {
        c.input.value = String(toPos(c.schema, engine.params[id]));
        setFill(c.input);
        showValue(id);
      } else {
        c.input.value = String(engine.params[id]);
      }
    }

    function syncControlsFromEngine() {
      const ids = Object.keys(controls);
      for (let i = 0; i < ids.length; i++) syncOneControl(ids[i]);
      elExportFormat.value = String(engine.params.format || 'mp3');
      elExportBitrate.value = String(engine.params.bitrate || 192);
      elExportBitrate.disabled = engine.params.format === 'wav';
      elExportChannels.value = String(engine.params.channels || 'stereo');
      elExportLoudness.value = String(engine.params.loudness || '-16');
      elExportRate.value = String(engine.params.sampleRate || 44100);
      elExportBits.value = String(engine.params.wavBits || 16);
      elExportBits.disabled = engine.params.format !== 'wav';
      renderExportLabels();
      refreshParamStates();
    }

    // Marks every setting: changed by you (blue dot + preset tick), set by another layer's preset, or off
    function refreshParamStates() {
      const base = layerBaseParams();
      const p = engine.params;
      const ids = Object.keys(controls);
      for (let i = 0; i < ids.length; i++) {
        const id = ids[i];
        const c = controls[id];
        const mine = Object.prototype.hasOwnProperty.call(tweaks, id) && String(tweaks[id]) !== String(base[id]);
        if (c.slot) {
          if (c.kind === 'range') c.row.classList.toggle('mine', mine);
          continue;
        }
        c.row.classList.toggle('mine', mine);
        if (c.tick) {
          c.tick.hidden = !mine;
          if (mine) {
            const min = Number(c.input.min);
            const max = Number(c.input.max);
            c.tick.style.setProperty('--t', String((toPos(c.schema, base[id]) - min) / (max - min)));
          }
        }
        let off = DEPENDS[id] ? DEPENDS[id](p) : '';
        if (!off && id === 'bgTone' && !voiceStates[activeVoice].place && firstSharedVoice() !== activeVoice && firstSharedVoice() !== -1) {
          off = 'Only ' + voiceStates[firstSharedVoice()].name + ' colours the shared background';
        }
        c.row.classList.toggle('off', Boolean(off));
        let note = off;
        if (!note && !mine) {
          const src = VFX.paramSource(slotsFor(id), id);
          if (src && src.layer !== VFX.paramLayer(id)) note = 'from ' + src.name;
        }
        c.fromEl.textContent = note;
      }
    }

    // ------------------------------------------------------------------------------------------
    // Tabs, chain chips and panel headers
    // ------------------------------------------------------------------------------------------
    function buildTabs() {
      for (let t = 0; t < TABS.length; t++) {
        const tab = TABS[t];
        const b = el('button', 'layer-tab l-' + tab.id);
        b.type = 'button';
        b.setAttribute('role', 'tab');
        b.dataset.tab = tab.id;
        b.id = 'tab-' + tab.id;
        b.setAttribute('aria-controls', 'pane-' + tab.pane);
        b.appendChild(el('span', 'kicker', tab.label));
        const value = el('span', 'tab-value');
        const meta = el('span', 'tab-meta');
        const badge = el('span', 'tab-badge');
        badge.hidden = true;
        b.appendChild(value);
        b.appendChild(meta);
        b.appendChild(badge);
        b.addEventListener('click', function () { showTab(tab.id); });
        b.addEventListener('keydown', function (ev) {
          let k;
          if (ev.key === 'ArrowRight') k = (t + 1) % TABS.length;
          else if (ev.key === 'ArrowLeft') k = (t + TABS.length - 1) % TABS.length;
          else if (ev.key === 'Home') k = 0;
          else if (ev.key === 'End') k = TABS.length - 1;
          else return;
          ev.preventDefault();
          showTab(TABS[k].id);
          tabEls[TABS[k].id].el.focus();
        });
        elTabs.appendChild(b);
        tabEls[tab.id] = { el: b, value: value, meta: meta, badge: badge };
      }
    }

    function settingsCount(tabId) {
      const sections = VFX.PARAM_SECTIONS[tabId] || [];
      let n = 0;
      for (let i = 0; i < sections.length; i++) {
        if (!sections[i].slots) {
          n += sections[i].params.length;
          continue;
        }
        // a sound slot: the sound and its level, plus the settings of the sound in it
        for (let k = 0; k < VFX.SOUND_SLOTS.length; k++) n += 2 + slotControls(k).length;
      }
      return n;
    }

    function playingSounds() {
      let n = 0;
      for (let k = 0; k < VFX.SOUND_SLOTS.length; k++) {
        const s = engine.params[VFX.SOUND_SLOTS[k].scene];
        if (s && s !== 'none') n++;
      }
      return n;
    }

    // What a layer tab shows: its preset(s), or which other layer fills it in
    function layerSummary(layerId) {
      const presets = layerList(layerId);
      if (layerId === 'background') {
        const n = playingSounds();
        if (n === 0) return { text: 'None', filled: false };
        if (n === 1 && presets.length === 1) return { text: presets[0].name, filled: true };
        return { text: n + ' of ' + VFX.SOUND_SLOTS.length + ' sounds', filled: true, inherited: presets.length === 0 };
      }
      if (presets.length) {
        const r = layerRange(layerId);
        return { text: presets[0].name + (r ? ' · ' + fmtRange(r) : ''), filled: true };
      }
      const from = layerContributors(layerId);
      if (from.length) return { text: 'From ' + from.join(' + '), filled: false, inherited: true };
      return { text: 'None', filled: false };
    }

    function outputSummary() {
      return engine.params.format === 'wav'
        ? 'WAV · ' + (engine.params.channels === 'mono' ? 'mono' : 'stereo')
        : 'MP3 · ' + engine.params.bitrate + ' kbps';
    }

    function renderTabs() {
      const multi = voiceStates.length > 1;
      const voice = voiceStates[activeVoice];
      for (let t = 0; t < TABS.length; t++) {
        const tab = TABS[t];
        const te = tabEls[tab.id];
        if (!te) continue;
        let value;
        let meta;
        let filled = true;
        let inherited = false;
        // With stacked voices, Source / Character / Effect belong to the selected voice; Space and
        // Background are shared by all voices
        const perVoice = tab.id === 'source' || VFX.VOICE_LAYERS.indexOf(tab.id) !== -1;
        if (tab.id === 'source') {
          const raw = engine.getRawAudio();
          filled = Boolean(raw && raw.length);
          value = filled ? (voice.sourceLabel || 'Audio') : 'Nothing yet';
          const secs = filled ? (raw.length / engine.SR).toFixed(1) + ' s' : '';
          meta = multi ? voice.name + (secs ? ' · ' + secs : '') : (filled ? secs + ' · mic, file, trim' : 'Mic, file, trim');
        } else if (tab.id === 'output') {
          value = outputSummary();
          meta = 'Levels, export';
        } else {
          const s = layerSummary(tab.id);
          value = s.text;
          filled = s.filled;
          inherited = Boolean(s.inherited);
          const ownPlace = !perVoice && voice.place && (tab.id === 'space' || tab.id === 'background');
          meta = multi ? (perVoice || ownPlace ? voice.name + (ownPlace ? ' only' : '') : 'All voices') : settingsCount(tab.id) + ' settings';
        }
        te.value.textContent = value;
        te.value.title = value;
        te.value.classList.toggle('inherited', inherited);
        te.meta.textContent = meta;
        te.meta.style.color = multi && (perVoice || ((tab.id === 'space' || tab.id === 'background') && voice.place)) ? voice.color : '';
        te.el.classList.toggle('filled', filled);
        te.el.classList.toggle('on', tab.id === activeTab);
        te.el.setAttribute('aria-selected', tab.id === activeTab ? 'true' : 'false');
        te.el.tabIndex = tab.id === activeTab ? 0 : -1;
        const n = tab.id === 'source' ? 0 : countTweaks(tab.id);
        te.badge.hidden = n === 0;
        te.badge.textContent = String(n);
        te.badge.title = n + ' setting' + (n === 1 ? '' : 's') + ' changed by you';
      }
    }

    function renderChain() {
      if (!elChain) return;
      elChain.innerHTML = '';
      // A chip, after its "->" or "+" when it has one: the two wrap to the next line together
      function chip(tabId, text, sep) {
        const b = el('button', 'chip l-' + tabId, text);
        b.type = 'button';
        b.title = 'Show the ' + tabId + ' tab';
        b.addEventListener('click', function () { showTab(tabId); });
        if (!sep) {
          elChain.appendChild(b);
          return;
        }
        const step = el('span', 'chain-step');
        step.appendChild(el('span', 'arrow', sep));
        step.appendChild(b);
        elChain.appendChild(step);
      }
      const voice = voiceStates[activeVoice];
      chip('source', (voiceStates.length > 1 ? voice.name + ' · ' : '') + (engine.getRawAudio() ? (voice.sourceLabel || 'Audio') : 'No audio'));
      const layers = ['character', 'expression', 'effect', 'space'];
      let any = false;
      for (let i = 0; i < layers.length; i++) {
        const list = layerList(layers[i]);
        if (!list.length) continue;
        const r = layerRange(layers[i]);
        chip(layers[i], list[0].name + (r ? ' ' + fmtRange(r) : ''), '→');
        any = true;
      }
      const n = playingSounds();
      if (n) {
        chip('background', n === 1 && layerList('background').length === 1 ? layerList('background')[0].name : n + ' background sound' + (n === 1 ? '' : 's'), '+');
        any = true;
      }
      if (!any) elChain.appendChild(el('span', 'arrow', 'No effects yet. Pick a character, an effect, a space or a background sound below.'));
    }

    function renderInspectorHeads() {
      const multi = voiceStates.length > 1;
      const vname = voiceStates[activeVoice].name;
      elSourceInspTitle.textContent = vname;
      for (let t = 0; t < TABS.length; t++) {
        const id = TABS[t].id;
        const ip = inspPanels[id];
        if (!ip || !ip.title) continue;
        const n = countTweaks(id);
        ip.resetBtn.hidden = n === 0;
        ip.resetText.textContent = 'Reset my ' + n + ' change' + (n === 1 ? '' : 's');
        const perVoice = VFX.VOICE_LAYERS.indexOf(id) !== -1;
        const ownPlace = !perVoice && Boolean(voiceStates[activeVoice].place);
        ip.kicker.textContent = TABS[t].label + ' settings' + (multi && id !== 'output' ? (perVoice || ownPlace ? ' · ' + vname : ' · all voices') : '');
        if (id === 'output') {
          ip.title.textContent = 'Levels';
          ip.desc.textContent = multi
            ? 'Level and pan of ' + vname + ', and the level of the whole mix. Normalize (on by default) sets the final peak when you export.'
            : 'Voice and overall level. Normalize (on by default) sets the final peak when you export.';
          if (ip.secTitles[0]) ip.secTitles[0].el.textContent = multi ? vname : ip.secTitles[0].title;
          continue;
        }
        const layer = VFX.LAYER_MAP[id];
        const presets = layerList(id);
        const s = layerSummary(id);
        ip.title.textContent = id === 'background' ? (s.filled ? s.text : 'No sounds') : s.text;
        ip.title.classList.toggle('inherited', Boolean(s.inherited) && id !== 'background');
        if (id === 'background') {
          ip.desc.textContent = 'Up to ' + VFX.SOUND_SLOTS.length + ' sounds play together, each with its own level, and dip while you talk.';
        } else if (presets.length) {
          ip.desc.textContent = presets[0].desc.replace(/[.!?]?$/, '.') + ' The preset sets the starting values below.';
        } else if (s.inherited) {
          ip.desc.textContent = 'No ' + layer.label.toLowerCase() + ' picked, so ' + layerContributors(id).join(' and ') + ' sets some of these. Pick one in the middle to replace it.';
        } else {
          ip.desc.textContent = 'Pick a preset in the middle, or set anything below by hand.';
        }
        if (multi) {
          ip.desc.textContent += perVoice ? ' Only for ' + vname + '.'
            : (ownPlace ? ' Only for ' + vname + ', in a place of its own.' : ' Shared by all voices in the same place.');
        }
        if (ip.where) renderWhere(ip.where, multi);
        const part = layerRange(id);
        if (part) ip.desc.textContent += ' Only from ' + fmtRange(part).replace('–', ' to ') + ' of the voice.';
        if (ip.removeBtn) ip.removeBtn.hidden = presets.length === 0;
        if (ip.when) renderWhen(id, ip.when, presets.length > 0);
      }
    }

    function showTab(id) {
      if (!tabEls[id]) return;
      activeTab = id;
      const tab = TABS.find(function (x) { return x.id === id; });
      const panes = document.querySelectorAll('.pane');
      for (let i = 0; i < panes.length; i++) {
        panes[i].hidden = panes[i].dataset.pane !== tab.pane;
        if (!panes[i].hidden) panes[i].setAttribute('aria-labelledby', 'tab-' + id);
      }
      const ids = Object.keys(inspPanels);
      for (let i = 0; i < ids.length; i++) {
        const p = inspPanels[ids[i]].panel || inspPanels[ids[i]];
        p.hidden = ids[i] !== id;
      }
      if (tab.pane === 'library') {
        if (searchText) {
          searchText = '';
          elPresetSearch.value = '';
        }
        renderLibrary();
      }
      renderTabs();
      if (id === 'source') drawSourceWaveform();
      if (id === 'output') renderExportSummary();
    }

    // ------------------------------------------------------------------------------------------
    // Library (middle column): the presets of the selected layer
    // ------------------------------------------------------------------------------------------
    function layerCategories(layerId) {
      return (VFX.PRESET_CATEGORIES || []).filter(function (c) { return VFX.CATEGORY_LAYER[c] === layerId; });
    }

    function presetSceneId(preset) {
      return preset.params && preset.params.scene;
    }

    function sceneName(id) {
      const list = (VFX.SC && VFX.SC.SCENES) || [];
      for (let i = 0; i < list.length; i++) {
        if (list[i].id === id) return list[i].name;
      }
      return String(id);
    }

    function hasRecording(sceneId) {
      return Boolean(sceneId && VFX.Library && VFX.Library.isFull() && VFX.Library.has('scene', sceneId));
    }

    // "Changes pitch, formant, speed" plus a chip for every other layer the preset also sets
    function presetChanges(preset, layerId) {
      const box = el('span', 'pc-changes');
      const params = preset.params || {};
      if (layerId === 'background') {
        const sid = presetSceneId(preset);
        const lvl = params.bgVol !== undefined ? ' · level ' + Math.round(params.bgVol * 100) + '%' : '';
        box.textContent = (sid ? sceneName(sid) : 'Sound') + lvl;
        return box;
      }
      const own = [];
      const others = [];
      const keys = Object.keys(params);
      for (let i = 0; i < keys.length; i++) {
        const owner = VFX.paramLayer(keys[i]);
        if (owner === layerId || owner === null) {
          const label = helpOf(keys[i]).label.toLowerCase();
          if (own.indexOf(label) === -1) own.push(label);
        } else if (others.indexOf(owner) === -1) {
          others.push(owner);
        }
      }
      box.textContent = own.length
        ? 'Changes ' + own.slice(0, 4).join(', ') + (own.length > 4 ? ' +' + (own.length - 4) : '')
        : 'Changes other layers only';
      for (let i = 0; i < others.length; i++) {
        const chip = el('span', 'also l-' + others[i], '+ sets ' + VFX.LAYER_MAP[others[i]].label);
        chip.title = 'Also sets ' + VFX.LAYER_MAP[others[i]].label + ' settings until you pick a ' + VFX.LAYER_MAP[others[i]].label.toLowerCase() + ' preset';
        box.appendChild(chip);
      }
      return box;
    }

    function renderLibrary() {
      const tab = TABS.find(function (x) { return x.id === activeTab; });
      if (!tab || tab.pane !== 'library') return;
      const layerId = tab.id;
      const layer = VFX.LAYER_MAP[layerId];
      const cats = layerCategories(layerId);
      const cat = libCategory[layerId] && cats.indexOf(libCategory[layerId]) !== -1 ? libCategory[layerId] : 'All';
      elLibraryTitle.textContent = tab.title;

      const inLayer = VFX.PRESETS.filter(function (p) { return VFX.presetLayer(p) === layerId; });
      const focusedChip = elPresetTabs.contains(document.activeElement) ? document.activeElement.dataset.category : null;
      elPresetTabs.innerHTML = '';
      const chipList = ['All'].concat(cats);
      for (let i = 0; i < chipList.length; i++) {
        const c = chipList[i];
        const count = c === 'All' ? inLayer.length : inLayer.filter(function (p) { return p.category === c; }).length;
        const b = el('button', 'tab-btn' + (c === cat ? ' active' : ''), c + ' ' + count);
        b.type = 'button';
        b.dataset.category = c;
        b.setAttribute('aria-pressed', c === cat ? 'true' : 'false');
        b.addEventListener('click', function () {
          libCategory[layerId] = c;
          renderLibrary();
        });
        elPresetTabs.appendChild(b);
        if (focusedChip !== null && focusedChip === c) b.focus();
      }
      elPresetSearch.placeholder = 'Search ' + inLayer.length + ' ' + (layerId === 'background' ? 'sounds' : layer.label.toLowerCase() + 's');

      const q = searchText.trim().toLowerCase();
      const list = inLayer.filter(function (p) {
        if (cat !== 'All' && p.category !== cat) return false;
        if (!q) return true;
        return (p.name + ' ' + p.desc + ' ' + p.category).toLowerCase().indexOf(q) !== -1;
      });

      elPresetGrid.innerHTML = '';
      if (!q) {
        const none = el('button', 'preset-none');
        none.type = 'button';
        none.dataset.none = layerId;
        const empty = layerList(layerId).length === 0;
        none.classList.toggle('active', empty);
        none.setAttribute('aria-pressed', empty ? 'true' : 'false');
        none.appendChild(el('span', null, layerId === 'background' ? 'No background' : 'None'));
        none.appendChild(el('small', null, layerId === 'background' ? 'Remove all sounds' : (layerId === 'character' ? 'Keep my own voice' : (layerId === 'expression' ? 'As recorded' : 'No ' + layer.label.toLowerCase()))));
        none.addEventListener('click', function () { setLayer(layerId, null); });
        elPresetGrid.appendChild(none);
      }
      for (let i = 0; i < list.length; i++) {
        const preset = list[i];
        const active = isPresetActive(preset);
        const card = el('button', 'preset-card l-' + layerId + (active ? ' active' : ''));
        card.type = 'button';
        card.dataset.presetId = preset.id;
        card.dataset.layer = layerId;
        card.setAttribute('aria-pressed', active ? 'true' : 'false');
        card.title = layer.multi
          ? 'Add to the background, up to ' + VFX.SOUND_SLOTS.length + ' sounds (click again to remove)'
          : 'Use as the ' + layer.label + ' (click again to remove)';
        const name = el('span', 'pc-name', preset.name);
        if (hasRecording(presetSceneId(preset))) {
          const rec = el('span', 'rec-badge', 'REC');
          rec.title = 'Real recording (Full edition)';
          name.appendChild(rec);
        }
        card.appendChild(name);
        card.appendChild(el('span', 'pc-desc', preset.desc));
        card.appendChild(presetChanges(preset, layerId));
        markSavedVersion(card);
        card.addEventListener('click', function () { togglePreset(preset); });
        elPresetGrid.appendChild(card);
      }
      elPresetEmpty.hidden = list.length > 0;
    }

    // Presets in a layer as a list (the multi Background layer holds one entry per sound slot)
    function layerList(layerId) {
      const v = layerSlots[layerId];
      if (Array.isArray(v)) return v.filter(Boolean);
      return v ? [v] : [];
    }

    function isPresetActive(preset) {
      const layerId = VFX.presetLayer(preset);
      if (!layerId) return false;
      return layerList(layerId).some(function (p) { return p.id === preset.id; });
    }

    // A card whose preset the selected voice keeps as a session saved it: marked "Saved version"
    function markSavedVersion(card) {
      const id = card.dataset.presetId;
      const kept = layerList(card.dataset.layer).some(function (p) { return p.id === id && p.savedVersion; });
      card.classList.toggle('saved-version', kept);
      if (card.dataset.title === undefined) card.dataset.title = card.title;
      card.title = kept ? 'This session uses the version of this preset it was saved with. Click to use the current version.' : card.dataset.title;
      let badge = card.querySelector('.saved-badge');
      if (kept && !badge) {
        badge = el('span', 'saved-badge', 'Saved version');
        const name = card.querySelector('.pc-name');
        if (name) name.appendChild(badge);
      } else if (!kept && badge) {
        badge.remove();
      }
    }

    function highlightActivePreset() {
      const cards = elPresetGrid.querySelectorAll('.preset-card');
      for (let i = 0; i < cards.length; i++) {
        const id = cards[i].dataset.presetId;
        const on = layerList(cards[i].dataset.layer).some(function (p) { return p.id === id; });
        cards[i].classList.toggle('active', on);
        cards[i].setAttribute('aria-pressed', on ? 'true' : 'false');
        markSavedVersion(cards[i]);
      }
      const none = elPresetGrid.querySelector('.preset-none');
      if (none) {
        const empty = layerList(none.dataset.none).length === 0;
        none.classList.toggle('active', empty);
        none.setAttribute('aria-pressed', empty ? 'true' : 'false');
      }
    }

    // ------------------------------------------------------------------------------------------
    // Layers and tweaks
    // ------------------------------------------------------------------------------------------
    // ------------------------------------------------------------------------------------------
    // Stacked voices: the selected voice's view in and out of voiceStates
    // ------------------------------------------------------------------------------------------
    function isVoiceParam(id) {
      return VFX.paramScope(id) === 'voice';
    }

    function isPlaceParam(id) {
      return VFX.isPlaceParam(id);
    }

    // The place a voice is in: its own, or the shared one
    function placeOf(i) {
      return (voiceStates[i] && voiceStates[i].place) || sharedPlace;
    }

    function firstSharedVoice() {
      for (let i = 0; i < voiceStates.length; i++) if (!voiceStates[i].place) return i;
      return -1;
    }

    // The selected voice's view goes back to its own store: voice layers and tweaks to the voice, Space /
    // Background and their tweaks to its place, the master level to the global tweaks
    function storeActiveView() {
      const v = voiceStates[activeVoice];
      v.slots = voiceSlotsOf(layerSlots);
      const place = placeOf(activeVoice);
      place.slots = { space: layerSlots.space, background: layerSlots.background };
      v.tweaks = {};
      place.tweaks = {};
      globalTweaks = {};
      const ids = Object.keys(tweaks);
      for (let i = 0; i < ids.length; i++) {
        if (isVoiceParam(ids[i])) v.tweaks[ids[i]] = tweaks[ids[i]];
        else if (isPlaceParam(ids[i])) place.tweaks[ids[i]] = tweaks[ids[i]];
        else globalTweaks[ids[i]] = tweaks[ids[i]];
      }
    }

    function loadView(i) {
      const v = voiceStates[i];
      const place = placeOf(i);
      const next = voiceSlotsOf(v.slots);
      next.space = place.slots.space;
      next.background = place.slots.background;
      layerSlots = next;
      tweaks = Object.assign({}, globalTweaks, place.tweaks, v.tweaks);
    }

    function copyPlace(place) {
      return place ? { slots: { space: place.slots.space, background: (place.slots.background || []).slice() }, tweaks: Object.assign({}, place.tweaks) } : null;
    }

    // Full parameters of every voice (VFX.composeMix), with or without the slider tweaks
    function composeAll(withTweaks) {
      storeActiveView();
      const list = voiceStates.map(function (v) {
        return {
          slots: v.slots,
          tweaks: withTweaks ? v.tweaks : {},
          ranges: v.ranges,
          place: v.place ? { slots: v.place.slots, tweaks: withTweaks ? v.place.tweaks : {} } : null,
        };
      });
      const shared = { slots: sharedPlace.slots, tweaks: withTweaks ? Object.assign({}, globalTweaks, sharedPlace.tweaks) : {} };
      return VFX.composeMix(list, shared, engine.params);
    }

    // Presets that decide a parameter: the selected voice's view, except for the shared place's background
    // and master level, which come from the first voice in the shared place
    function slotsFor(id) {
      if (VFX.paramScope(id) !== 'scene' || voiceStates[activeVoice].place) return layerSlots;
      const s = firstSharedVoice();
      if (s === -1 || s === activeVoice) return layerSlots;
      const view = voiceSlotsOf(voiceStates[s].slots);
      view.space = sharedPlace.slots.space;
      view.background = sharedPlace.slots.background;
      return view;
    }

    // Put the selected voice in a place of its own (its own Space and Background, empty to start with), or
    // back in the shared place
    async function setVoicePlace(own) {
      storeActiveView();
      const v = voiceStates[activeVoice];
      if (own && !v.place) v.place = { slots: { space: null, background: VFX.emptyLayers().background }, tweaks: {} };
      if (!own) v.place = null;
      loadView(activeVoice);
      await applyLayers();
      setStatus(own ? v.name + ' is in a place of its own now: pick its Space and Background sounds.' : v.name + ' is back in the shared place.');
    }

    function nextVoiceName() {
      for (let n = 1; ; n++) {
        const name = 'Voice ' + n;
        if (!voiceStates.some(function (v) { return v.name === name; })) return name;
      }
    }

    function nextVoiceColor() {
      for (let i = 0; i < VOICE_COLORS.length; i++) {
        if (!voiceStates.some(function (v) { return v.color === VOICE_COLORS[i]; })) return VOICE_COLORS[i];
      }
      return VOICE_COLORS[voiceStates.length % VOICE_COLORS.length];
    }

    // Make voice i the one the Source / Character / Effect tabs (and Record) work on
    function selectVoice(i) {
      if (!voiceStates[i] || i === activeVoice) return;
      storeActiveView();
      activeVoice = i;
      engine.setActiveVoice(i);
      loadView(i);
      syncSourcePane();
      renderAll();
      if (TABS.find(function (x) { return x.id === activeTab; }).pane === 'library') renderLibrary();
    }

    // Another voice on the timeline: empty (record, import or load a sample into it), in the shared room
    async function addVoice() {
      if (voiceStates.length >= VFX.MAX_VOICES) {
        setStatus('You can stack up to ' + VFX.MAX_VOICES + ' voices. Remove one first.');
        return -1;
      }
      storeActiveView();
      const i = engine.addVoice();
      if (i < 0) return -1;
      voiceStates.push(newVoiceState(nextVoiceName(), nextVoiceColor()));
      activeVoice = i;
      engine.setActiveVoice(i);
      loadView(i);
      syncSourcePane();
      showTab('source');
      await applyLayers();
      setStatus('Added ' + voiceStates[i].name + '. Record, import a file or load a sample voice for it.');
      return i;
    }

    // Copy of the selected voice (same recording, presets, changes and start), selected for editing
    async function duplicateVoice() {
      if (voiceStates.length >= VFX.MAX_VOICES) {
        setStatus('You can stack up to ' + VFX.MAX_VOICES + ' voices. Remove one first.');
        return -1;
      }
      storeActiveView();
      const src = voiceStates[activeVoice];
      const i = await engine.duplicateVoice(activeVoice);
      if (i < 0) return -1;
      const copy = newVoiceState(nextVoiceName(), nextVoiceColor());
      copy.slots = voiceSlotsOf(src.slots);
      copy.tweaks = Object.assign({}, src.tweaks);
      copy.ranges = JSON.parse(JSON.stringify(src.ranges || {}));
      copy.place = copyPlace(src.place);
      copy.sourceLabel = src.sourceLabel;
      voiceStates.splice(i, 0, copy);
      activeVoice = i;
      engine.setActiveVoice(i);
      loadView(i);
      syncSourcePane();
      await applyLayers();
      setStatus(copy.name + ' is a copy of ' + src.name + '. Give it another character or move it in time.');
      return i;
    }

    async function removeVoice(i, ask) {
      if (voiceStates.length <= 1 || !voiceStates[i]) return false;
      if (blockedBy('remove the voice')) return false;
      storeActiveView();
      const name = voiceStates[i].name;
      await engine.removeVoice(i);
      voiceStates.splice(i, 1);
      activeVoice = engine.getActiveVoice();
      loadView(activeVoice);
      syncSourcePane();
      await applyLayers(); // the first voice may have changed, and with it the scene
      setStatus('Removed ' + name);
      if (ask) undoToast('Removed ' + name + '.');
      return true;
    }

    // Reorder: voice `from` goes to position `to`; the first voice decides the shared scene, so recompose
    async function moveVoice(from, to) {
      if (from === to || !voiceStates[from] || to < 0 || to >= voiceStates.length) return;
      storeActiveView();
      const selected = voiceStates[activeVoice];
      const moved = voiceStates.splice(from, 1)[0];
      voiceStates.splice(to, 0, moved);
      activeVoice = voiceStates.indexOf(selected);
      await engine.moveVoice(from, to);
      engine.setActiveVoice(activeVoice);
      loadView(activeVoice);
      await applyLayers();
      setStatus('Moved ' + moved.name);
    }

    function renameVoice(i, name) {
      const v = voiceStates[i];
      if (!v) return;
      const clean = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 40);
      v.name = clean || v.name;
      renderAll();
      noteChange();
    }

    async function setVoiceStart(i, sec) {
      const pending = engine.setVoiceStart(i, sec);
      noteChange();
      await pending;
      renderTimeline();
      renderExportSummary();
    }

    async function setVoiceMuted(i, muted) {
      const pending = engine.setVoiceMuted(i, muted);
      noteChange();
      await pending;
      renderTimeline();
    }

    // What the engine plays: every voice's parameters, plus its segments when a layer covers only part of it
    function engineMix() {
      const list = composeAll(true);
      return list.map(function (params, i) {
        const v = voiceStates[i];
        const place = placeOf(i);
        const shared = { slots: place.slots, tweaks: Object.assign({}, globalTweaks, place.tweaks) };
        return {
          params: params,
          ownPlace: Boolean(v.place),
          segments: VFX.voiceSegments({ slots: v.slots, tweaks: v.tweaks, ranges: v.ranges }, shared, engine.params),
        };
      });
    }

    function hasRanges(i) {
      const v = voiceStates[i];
      return Boolean(v) && VFX.rangedLayers({ slots: i === activeVoice ? layerSlots : v.slots, ranges: v.ranges }).length > 0;
    }

    // "1–2.5 s"
    function fmtRange(r) {
      const f = function (x) { return String(Math.round(x * 100) / 100); };
      return f(r.from) + '–' + f(r.to) + ' s';
    }

    // The range of one of the selected voice's own layers, or null (whole voice / no preset)
    function layerRange(layerId) {
      const v = voiceStates[activeVoice];
      if (VFX.VOICE_LAYERS.indexOf(layerId) === -1 || !layerSlots[layerId]) return null;
      return (v.ranges && v.ranges[layerId]) || null;
    }

    // Part-time layer: r = { from, to } in seconds of the voice's recording, or null for the whole voice
    async function setLayerRange(layerId, r) {
      const v = voiceStates[activeVoice];
      if (!r) {
        delete v.ranges[layerId];
      } else {
        const info = engine.getVoice(activeVoice) || {};
        const dur = info.duration || 0;
        const round = function (x) { return Math.round((Number(x) || 0) * 100) / 100; };
        let from = Math.max(0, Math.min(dur, round(r.from)));
        let to = Math.max(0, Math.min(dur, round(r.to)));
        if (to - from < 0.1) {
          to = Math.min(dur, from + 0.1);
          if (to - from < 0.1) from = Math.max(0, to - 0.1);
        }
        v.ranges[layerId] = { from: from, to: to };
      }
      await applyLayers();
    }

    let rangeApplyTimer = null;
    function scheduleApply() {
      clearTimeout(rangeApplyTimer);
      rangeApplyTimer = setTimeout(function () { applyLayers(); }, 200);
    }

    // Params from the layers alone (no manual tweaks), for the selected voice
    function layerBaseParams() {
      return composeAll(false)[activeVoice];
    }

    // Recompose layers + tweaks of every voice and push to the engine. UI state updates synchronously,
    // before the await.
    async function applyLayers() {
      const pending = engine.setMixParams(engineMix());
      renderAll();
      noteChange();
      await pending;
    }

    function renderAll() {
      syncControlsFromEngine();
      renderTabs();
      renderChain();
      renderSoundSlots();
      renderInspectorHeads();
      highlightActivePreset();
      renderExportSummary();
      renderMixTitle();
      renderTimeline();
    }

    function dropTweaks(test) {
      const ids = Object.keys(tweaks);
      for (let i = 0; i < ids.length; i++) {
        if (test(ids[i])) delete tweaks[ids[i]];
      }
    }

    // Single layers: replace the preset (null removes it). Background: a preset is added as one more sound,
    // null clears all of them. Changing a layer drops the slider tweaks for the params it owns.
    async function setLayer(layerId, preset) {
      const layer = VFX.LAYER_MAP[layerId];
      if (!layer) return;
      if (layer.multi) {
        if (preset) {
          await addSound(preset);
          return;
        }
        layerSlots[layerId] = VFX.emptyLayers()[layerId];
      } else {
        layerSlots[layerId] = preset || null;
        if (!preset) delete voiceStates[activeVoice].ranges[layerId];
      }
      dropTweaks(function (id) { return VFX.paramLayer(id) === layerId; });
      await applyLayers();
    }

    // Background: put the sound in the first slot nothing else is playing in (no background preset, and
    // no sound from a slider or another layer's preset, e.g. Mission Control's command-center hum), so it
    // stacks on top of whatever is already there.
    async function addSound(preset) {
      const cur = composeAll(true)[activeVoice];
      const list = layerSlots.background;
      let k = -1;
      for (let i = 0; i < VFX.SOUND_SLOTS.length; i++) {
        const playing = cur[VFX.SOUND_SLOTS[i].scene];
        if (!list[i] && (!playing || playing === 'none')) { k = i; break; }
      }
      if (k === -1) {
        setStatus('The background already has ' + VFX.SOUND_SLOTS.length + ' sounds. Remove one first.');
        return;
      }
      list[k] = preset;
      const slot = VFX.SOUND_SLOTS[k];
      dropTweaks(function (id) { return VFX.SOUND_SLOT_OF[id] === k; }); // the sound, its level, its settings
      await applyLayers();
    }

    async function removeSoundSlot(k) {
      const slot = VFX.SOUND_SLOTS[k];
      if (layerSlots.background[k]) {
        layerSlots.background[k] = null;
        dropTweaks(function (id) { return VFX.SOUND_SLOT_OF[id] === k; });
      } else {
        // The sound comes from a slider or another layer's preset: silence that slot with a tweak
        tweaks[slot.scene] = 'none';
      }
      await applyLayers();
    }

    // Card click: put the preset in its layer, or take it out if it is already there. A preset the voice keeps as
    // a session saved it (an older version) is swapped for the current version instead, its tweaks kept.
    async function togglePreset(preset) {
      const layerId = VFX.presetLayer(preset);
      if (!layerId) return;
      const multi = VFX.LAYER_MAP[layerId].multi;
      const held = layerSlots[layerId];
      const keptAt = multi
        ? held.findIndex(function (p) { return p && p.id === preset.id && p.savedVersion; })
        : (held && held.id === preset.id && held.savedVersion ? 0 : -1);
      if (keptAt !== -1 && !preset.savedVersion) {
        if (multi) held[keptAt] = preset;
        else layerSlots[layerId] = preset;
        await applyLayers();
        setStatus('Using the current version of ' + preset.name);
        return;
      }
      if (multi) {
        const idx = layerSlots[layerId].findIndex(function (p) { return p && p.id === preset.id; });
        if (idx !== -1) await removeSoundSlot(idx);
        else await addSound(preset);
        return;
      }
      await setLayer(layerId, isPresetActive(preset) ? null : preset);
    }

    // Tweaks that really differ from the layers' value, for one tab (or all tabs)
    function countTweaks(tabId) {
      const base = layerBaseParams();
      let n = 0;
      const ids = Object.keys(tweaks);
      for (let i = 0; i < ids.length; i++) {
        if (tabId && tabOf(ids[i]) !== tabId) continue;
        if (String(tweaks[ids[i]]) !== String(base[ids[i]])) n++;
      }
      return n;
    }

    async function resetTabChanges(tabId) {
      dropTweaks(function (id) { return tabOf(id) === tabId; });
      await applyLayers();
    }

    async function resetParam(id) {
      delete tweaks[id];
      const v = layerBaseParams()[id];
      engine.setParam(id, v, true);
      syncOneControl(id);
      afterParamChange(id, true);
    }

    // After a setting changed by hand
    function afterParamChange(id, immediate) {
      noteChange();
      refreshParamStates();
      renderTabs();
      renderInspectorHeads();
      renderMixTitle();
      if (VFX.SOUND_SLOT_OF[id] !== undefined) {
        renderSoundSlots();
        renderChain();
      }
      const schema = VFX.PARAM_MAP[id];
      if (schema && schema.kind === 'graph') renderExportSummary();
      // A voice cut into pieces by part-time layers takes new values only when its pieces are composed again: its
      // own settings, and a room setting of any voice's (Space changes did not reach those voices at all)
      if ((isVoiceParam(id) && hasRanges(activeVoice)) ||
          (isPlaceParam(id) && voiceStates.some(function (_, i) { return hasRanges(i); }))) {
        if (immediate) applyLayers();
        else scheduleApply();
      }
    }

    // Names of active presets in other layers that set params owned by layerId (for the background: the
    // first voice's presets, since only they can bring background sounds along)
    function layerContributors(layerId) {
      const names = [];
      const slots = layerId === 'background' ? slotsFor('scene') : layerSlots;
      for (let i = 0; i < VFX.LAYERS.length; i++) {
        if (VFX.LAYERS[i].id === layerId) continue;
        const v = slots[VFX.LAYERS[i].id];
        const list = Array.isArray(v) ? v.filter(Boolean) : (v ? [v] : []);
        for (let j = 0; j < list.length; j++) {
          const keys = Object.keys(list[j].params || {});
          for (let k = 0; k < keys.length; k++) {
            if (VFX.paramLayer(keys[k]) === layerId) { names.push(list[j].name); break; }
          }
        }
      }
      return names;
    }

    // Background slots: what is actually playing in each (from any layer or slider), level, remove
    function renderSoundSlots() {
      const p = engine.params;
      let playing = 0;
      let emptyShown = false; // of the empty slots, only the first shows (its picker adds the next sound)
      for (let k = 0; k < VFX.SOUND_SLOTS.length; k++) {
        const r = soundRows[k];
        if (!r) continue;
        const slot = VFX.SOUND_SLOTS[k];
        const sceneId = p[slot.scene];
        const isOn = Boolean(sceneId) && sceneId !== 'none';
        const preset = layerSlots.background[k];
        r.row.hidden = !isOn && emptyShown;
        if (!isOn) emptyShown = true;
        r.row.classList.toggle('playing', isOn);
        r.row.classList.toggle('empty', !isOn);
        r.pick.hidden = isOn;
        r.levelRow.hidden = !isOn;
        r.rm.hidden = !isOn;
        const has = isOn ? slotControls(k).map(function (c) { return c.key; }) : [];
        const keys = Object.keys(r.ctls);
        for (let c = 0; c < keys.length; c++) r.ctls[keys[c]].hidden = has.indexOf(keys[c]) === -1;
        r.name.classList.remove('inherited');
        r.from.textContent = '';
        if (!isOn) {
          r.name.textContent = 'Empty';
          r.rec.hidden = true;
          r.pick.value = 'none';
          continue;
        }
        playing++;
        r.name.textContent = preset ? preset.name : sceneName(sceneId);
        r.name.title = r.name.textContent;
        if (!preset) {
          r.name.classList.add('inherited');
          const byYou = Object.prototype.hasOwnProperty.call(tweaks, slot.scene);
          const from = byYou ? [] : layerContributors('background');
          r.from.textContent = from.length ? 'from ' + from.join(' + ') : 'set by you';
        }
        r.rec.hidden = !hasRecording(sceneId);
        r.rm.title = 'Remove ' + r.name.textContent;
        r.rm.setAttribute('aria-label', 'Remove ' + r.name.textContent);
        r.range.setAttribute('aria-label', r.name.textContent + ' level');
      }
      const count = $('sound-count');
      if (count) count.textContent = playing + ' of ' + VFX.SOUND_SLOTS.length + ' playing';
    }

    // Every voice back to its dry recording (voices, their audio and timing stay)
    async function resetAll() {
      if (exporting) {
        setStatus('Wait for the export to finish, then reset.');
        return false;
      }
      for (let i = 0; i < voiceStates.length; i++) {
        voiceStates[i].slots = emptyVoiceSlots();
        voiceStates[i].tweaks = {};
        voiceStates[i].ranges = {};
        voiceStates[i].place = null;
      }
      layerSlots = VFX.emptyLayers();
      tweaks = {};
      sharedPlace = { slots: { space: null, background: layerSlots.background }, tweaks: {} };
      globalTweaks = {};
      mixName = null;
      await applyLayers();
    }

    // { character: 'chipmunk', background: ['scene-rain', null, 'sound-dog'] } -> layer slots of presets.
    // Unknown ids or presets from the wrong layer are ignored; a single background id means sound 1.
    // defs: the preset definitions saved with a session (VFX.Store.presetFromSaved), or none
    function slotsFromIds(ids, defs) {
      const slots = VFX.emptyLayers();
      const src = (ids && typeof ids === 'object') ? ids : {};
      for (let i = 0; i < VFX.LAYERS.length; i++) {
        const layer = VFX.LAYERS[i];
        const v = src[layer.id];
        if (layer.multi) {
          const arr = Array.isArray(v) ? v : [v];
          for (let k = 0; k < VFX.SOUND_SLOTS.length && k < arr.length; k++) {
            const found = VFX.Store.presetFromSaved(arr[k], defs);
            if (found && VFX.presetLayer(found) === layer.id) slots[layer.id][k] = found;
          }
        } else {
          const found = VFX.Store.presetFromSaved(v, defs);
          if (found && VFX.presetLayer(found) === layer.id) slots[layer.id] = found;
        }
      }
      return slots;
    }

    // Saved presets store their layers + a full param snapshot. Restoring puts the layers back and turns
    // every value that differs from them into a tweak, so the result matches the snapshot exactly even if
    // built-in preset values change in a later version. Old/imported entries without layers -> tweaks only.
    // With stacked voices it goes to the selected voice (Character, Effect) and the shared Space / Background.
    async function applyCustomPreset(item) {
      if (item && Array.isArray(item.voices) && item.voices.length > 1) {
        await applyComboPreset(item);
        return;
      }
      const slots = slotsFromIds(item && item.layers);
      layerSlots = slots;
      const base = composeAll(false)[activeVoice];
      const src = (item && item.params && typeof item.params === 'object') ? item.params : {};
      const nextTweaks = {};
      for (let i = 0; i < VFX.PARAMS.length; i++) {
        const schema = VFX.PARAMS[i];
        if (schema.kind === 'export' || !Object.prototype.hasOwnProperty.call(src, schema.id)) continue;
        const v = VFX.sanitizeParam(schema, src[schema.id]);
        if (v !== base[schema.id]) nextTweaks[schema.id] = v;
      }
      tweaks = nextTweaks;
      voiceStates[activeVoice].ranges = {};
      mixName = String(item && item.name ? item.name : '') || null;
      savedKey = stateKey();
      const pending = applyLayers();
      renderCustomPresets();
      await pending;
    }

    function currentLayerIds() {
      const out = {};
      for (let i = 0; i < VFX.LAYERS.length; i++) {
        const v = layerSlots[VFX.LAYERS[i].id];
        out[VFX.LAYERS[i].id] = Array.isArray(v)
          ? v.map(function (p) { return p ? p.id : null; })
          : (v ? v.id : null);
      }
      return out;
    }

    function stateKey() {
      return JSON.stringify({ l: currentLayerIds(), t: tweaks });
    }

    function renderMixTitle() {
      if (sessionName) {
        elMixTitle.textContent = sessionName;
        elMixState.textContent = sessionKey() !== sessionSavedKey ? 'Edited' : '';
        return;
      }
      elMixTitle.textContent = mixName || 'Untitled mix';
      elMixState.textContent = mixName && stateKey() !== savedKey ? 'Edited' : '';
    }

    // Custom Presets in localStorage. Every entry is checked (VFX.normalizePresetList) on the way in and out,
    // so a damaged or hand-edited entry is skipped instead of breaking the page.
    function loadCustomPresets() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return [];
        return VFX.normalizePresetList(JSON.parse(raw)).presets;
      } catch (_) {
        return [];
      }
    }

    // true when the list was stored; false (and a message in the status line) when the browser refused,
    // e.g. its storage for local files is full
    function saveCustomPresets(list) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(VFX.normalizePresetList(list).presets));
        return true;
      } catch (err) {
        const full = err && (err.name === 'QuotaExceededError' || err.code === 22);
        setStatus(full
          ? 'Could not save presets: this browser\'s storage for local pages is full. Delete some presets or sessions, or use Share to keep them in a file.'
          : 'Could not save presets: ' + (err && err.message ? err.message : err));
        return false;
      }
    }

    // "Chipmunk + Walkie-Talkie + 2 sounds" from a saved preset's layer ids
    function customSummary(item) {
      if (item && Array.isArray(item.voices) && item.voices.length > 1) {
        const names = item.voices.map(function (v) {
          const l = v.layers || {};
          const p = VFX.findPreset(l.character) || VFX.findPreset(l.expression) || VFX.findPreset(l.effect);
          return p ? p.name : 'dry';
        });
        return item.voices.length + ' voices: ' + names.join(', ');
      }
      const l = item && item.layers;
      if (!l || typeof l !== 'object') return 'Custom settings';
      const parts = [];
      ['character', 'expression', 'effect', 'space'].forEach(function (id) {
        const p = VFX.findPreset(l[id]);
        if (p) parts.push(p.name);
      });
      const bg = Array.isArray(l.background) ? l.background.filter(Boolean).length : (l.background ? 1 : 0);
      if (bg) parts.push(bg + ' sound' + (bg === 1 ? '' : 's'));
      return parts.length ? parts.join(' + ') : 'Custom settings';
    }

    function renderCustomPresets() {
      const list = loadCustomPresets();
      elCustomList.innerHTML = '';
      elCustomCount.textContent = list.length ? String(list.length) : '';
      if (list.length === 0) {
        elCustomList.appendChild(el('div', 'empty-note', 'No saved presets yet. Name your mix below and press Save.'));
        return;
      }
      for (let i = 0; i < list.length; i++) {
        const item = list[i];
        const row = el('div', 'custom-preset-item' + (item.name === mixName ? ' active' : ''));
        row.dataset.customName = item.name;

        const nameBtn = el('button', 'custom-preset-item-name');
        nameBtn.type = 'button';
        nameBtn.title = 'Load "' + item.name + '"';
        nameBtn.appendChild(icon('bookmark'));
        const txt = el('span');
        txt.appendChild(el('b', null, item.name));
        txt.appendChild(el('small', null, customSummary(item)));
        nameBtn.appendChild(txt);
        nameBtn.addEventListener('click', function () { applyCustomPreset(item); });

        const delBtn = el('button', 'custom-preset-delete');
        delBtn.type = 'button';
        delBtn.title = 'Delete "' + item.name + '"';
        delBtn.setAttribute('aria-label', 'Delete ' + item.name);
        delBtn.appendChild(icon('x'));
        delBtn.addEventListener('click', function () {
          if (typeof window.confirm === 'function' && !window.confirm('Delete the preset "' + item.name + '"?')) return;
          const updated = loadCustomPresets().filter(function (p) { return p.name !== item.name; });
          if (!saveCustomPresets(updated)) return;
          if (item.name === mixName) mixName = null;
          renderCustomPresets();
          renderMixTitle();
          setStatus('Deleted the preset "' + item.name + '"');
        });

        row.appendChild(nameBtn);
        row.appendChild(delBtn);
        elCustomList.appendChild(row);
      }
    }

    function saveCurrentPreset() {
      const name = (elCustomName.value || '').trim();
      if (!name) {
        elCustomName.focus();
        setStatus('Type a name for the preset first');
        return;
      }
      const snapshot = {};
      for (let i = 0; i < VFX.PARAMS.length; i++) {
        const p = VFX.PARAMS[i];
        if (p.kind !== 'export') snapshot[p.id] = engine.params[p.id];
      }
      const existing = loadCustomPresets();
      if (existing.some(function (item) { return item.name === name; }) && typeof window.confirm === 'function' &&
          !window.confirm('Replace the saved preset "' + name + '"?')) return;
      const list = existing.filter(function (item) { return item.name !== name; });
      const entry = { name: name, layers: currentLayerIds(), params: snapshot };
      if (voiceStates.length > 1) Object.assign(entry, comboOf());
      list.push(entry);
      if (!saveCustomPresets(list)) return;
      elCustomName.value = '';
      mixName = name;
      savedKey = stateKey();
      renderCustomPresets();
      renderMixTitle();
      setStatus('Saved "' + name + '"');
    }

    // ------------------------------------------------------------------------------------------
    // Sessions: the whole project (every voice with its recording, effects, part-time ranges, place,
    // timing; the shared place; master level; export settings), saved in this browser or as a file
    // ------------------------------------------------------------------------------------------
    let sessionName = null;      // the session that was opened or saved last
    let sessionSavedKey = '';    // sessionKey() when it was opened / saved ("Edited" when it differs)
    let startupKey = '';         // sessionKey() of the untouched start-up state
    let sessionsCache = [];

    function voiceLayerIds(slots) {
      const o = {};
      for (let k = 0; k < VFX.VOICE_LAYERS.length; k++) {
        const id = VFX.VOICE_LAYERS[k];
        o[id] = slots && slots[id] ? slots[id].id : null;
      }
      return o;
    }
    function placeLayerIds(slots) {
      return {
        space: slots && slots.space ? slots.space.id : null,
        background: ((slots && slots.background) || []).map(function (p) { return p ? p.id : null; }),
      };
    }
    function placeSlotsFromIds(ids, defs) {
      const s = slotsFromIds(ids || {}, defs);
      return { space: s.space, background: s.background };
    }
    // Saved tweaks back as tweaks: known, non-export settings that pass `test`, clamped to their range
    function cleanTweaks(src, test) {
      const o = {};
      const keys = Object.keys(src || {});
      for (let i = 0; i < keys.length; i++) {
        const schema = VFX.PARAM_MAP[keys[i]];
        if (!schema || schema.kind === 'export' || !test(keys[i])) continue;
        o[keys[i]] = VFX.sanitizeParam(schema, src[keys[i]]);
      }
      return o;
    }
    function cleanRanges(src) {
      const o = {};
      for (let k = 0; k < VFX.VOICE_LAYERS.length; k++) {
        const r = src && src[VFX.VOICE_LAYERS[k]];
        if (r && Number(r.from) >= 0 && Number(r.to) > Number(r.from)) o[VFX.VOICE_LAYERS[k]] = { from: Number(r.from), to: Number(r.to) };
      }
      return o;
    }
    const isGlobalParam = function (id) { return !isVoiceParam(id) && !isPlaceParam(id); };

    function captureSession(name) {
      storeActiveView();
      return {
        kind: 'voice-fx-session',
        version: VFX.SESSION_VERSION || 1,
        app: VFX.APP_VERSION || '',
        edition: VFX.Library && VFX.Library.isFull && VFX.Library.isFull() ? 'full' : 'lite',
        name: name,
        savedAt: new Date().toISOString(),
        activeVoice: activeVoice,
        voices: voiceStates.map(function (v, i) {
          const info = engine.getVoice(i) || {};
          return {
            name: v.name,
            color: v.color,
            sourceLabel: v.sourceLabel,
            layers: voiceLayerIds(v.slots),
            presets: VFX.Store.presetDefs(v.slots),
            tweaks: Object.assign({}, v.tweaks),
            ranges: JSON.parse(JSON.stringify(v.ranges || {})),
            place: v.place ? { layers: placeLayerIds(v.place.slots), presets: VFX.Store.presetDefs(v.place.slots), tweaks: Object.assign({}, v.place.tweaks) } : null,
            at: info.at || 0,
            muted: Boolean(info.muted),
            trim: info.trim || { start: 0, end: 0 },
            clips: info.clipList || null,
            transcript: info.transcript || null,
            audio: info.raw || null,
          };
        }),
        shared: { layers: placeLayerIds(sharedPlace.slots), presets: VFX.Store.presetDefs(sharedPlace.slots), tweaks: Object.assign({}, sharedPlace.tweaks) },
        globalTweaks: Object.assign({}, globalTweaks),
        output: {
          format: engine.params.format,
          bitrate: engine.params.bitrate,
          channels: engine.params.channels,
          loudness: engine.params.loudness,
          sampleRate: engine.params.sampleRate,
          wavBits: engine.params.wavBits,
          fileName: elExportFilename.value,
        },
        mixName: mixName,
      };
    }

    // The presets in a set of slots, as a list
    function slotPresets(slots) {
      const out = [];
      const keys = Object.keys(slots || {});
      for (let i = 0; i < keys.length; i++) {
        const v = slots[keys[i]];
        const list = Array.isArray(v) ? v : [v];
        for (let k = 0; k < list.length; k++) if (list[k]) out.push(list[k]);
      }
      return out;
    }
    // Ids of the presets kept as a session saved them (an older definition than the app's), in some slots
    function savedVersionIds(slots) {
      return slotPresets(slots).filter(function (p) { return p.savedVersion; }).map(function (p) { return p.id; });
    }
    // Names of the presets the project keeps as a session saved them
    function savedVersionNames() {
      const names = [];
      const add = function (slots) {
        slotPresets(slots).forEach(function (p) { if (p.savedVersion && names.indexOf(p.name) === -1) names.push(p.name); });
      };
      voiceStates.forEach(function (v) {
        add(v.slots);
        if (v.place) add(v.place.slots);
      });
      add(sharedPlace.slots);
      return names;
    }
    // Said after opening a session (what: 'session') or loading a combo preset ('preset') that keeps presets as it
    // saved them ('' when it keeps none)
    function keptNote(names, what) {
      if (!names || !names.length) return '';
      what = what || 'session';
      const shown = names.length > 3 ? names.slice(0, 3).concat([(names.length - 3) + ' more']) : names;
      const list = shown.length > 1 ? shown.slice(0, -1).join(', ') + ' and ' + shown[shown.length - 1] : shown[0];
      return ' ' + list + (names.length === 1 ? ' has' : ' have') + ' changed since ' + (what === 'preset' ? 'this preset' : 'it') +
        ' was saved; the ' + what + ' keeps the saved ' + (names.length === 1 ? 'version' : 'versions') +
        ' (click a card marked Saved version to use the current one).';
    }

    // Everything a session holds except the recordings themselves (their version stands in for them)
    function sessionKey() {
      storeActiveView();
      return JSON.stringify({
        v: voiceStates.map(function (v, i) {
          const info = engine.getVoice(i) || {};
          return [v.name, voiceLayerIds(v.slots), savedVersionIds(v.slots), v.tweaks, v.ranges,
            v.place ? [placeLayerIds(v.place.slots), savedVersionIds(v.place.slots), v.place.tweaks] : null,
            info.at, info.muted, info.trim, info.version, info.clipList, transcriptKey(info.transcript)];
        }),
        s: [placeLayerIds(sharedPlace.slots), savedVersionIds(sharedPlace.slots), sharedPlace.tweaks],
        g: globalTweaks,
      });
    }

    // A transcript in the session key: enough to tell one from another (they are replaced, never edited in place)
    function transcriptKey(t) {
      if (!t || !t.words) return null;
      let sum = 0;
      for (let k = 0; k < t.words.length; k++) sum += t.words[k].start * (k + 1) + t.words[k].text.length;
      return t.language + ':' + t.words.length + ':' + Math.round(sum * 1000);
    }

    function hasUnsavedWork() {
      const key = sessionKey();
      return sessionName ? key !== sessionSavedKey : key !== startupKey;
    }

    async function restoreSession(s) {
      engine.stop();
      const list = s.voices.slice(0, VFX.MAX_VOICES);
      await engine.restoreVoices(list.map(function (v) {
        const trim = v.trim || {};
        return {
          audio: v.audio ? (v.audio instanceof Float32Array ? v.audio : new Float32Array(v.audio)) : null,
          trimStart: Number(trim.start) || 0,
          trimEnd: Number(trim.end) || 0,
          at: Number(v.at) || 0,
          muted: Boolean(v.muted),
          clips: Array.isArray(v.clips) ? v.clips : null,
          transcript: v.transcript || null,
        };
      }));
      const used = [];
      voiceStates = list.map(function (v, i) {
        let color = VOICE_COLORS.indexOf(v.color) !== -1 && used.indexOf(v.color) === -1 ? v.color : null;
        if (!color) color = VOICE_COLORS.find(function (c) { return used.indexOf(c) === -1; }) || VOICE_COLORS[i % VOICE_COLORS.length];
        used.push(color);
        const st = newVoiceState(String(v.name || ('Voice ' + (i + 1))).slice(0, 40), color);
        st.sourceLabel = String(v.sourceLabel || '');
        st.slots = voiceSlotsOf(slotsFromIds(v.layers, v.presets));
        st.tweaks = cleanTweaks(v.tweaks, isVoiceParam);
        st.ranges = cleanRanges(v.ranges);
        st.place = v.place ? { slots: placeSlotsFromIds(v.place.layers, v.place.presets), tweaks: cleanTweaks(v.place.tweaks, isPlaceParam) } : null;
        return st;
      });
      sharedPlace = { slots: placeSlotsFromIds(s.shared && s.shared.layers, s.shared && s.shared.presets), tweaks: cleanTweaks(s.shared && s.shared.tweaks, isPlaceParam) };
      globalTweaks = cleanTweaks(s.globalTweaks, isGlobalParam);
      activeVoice = Math.max(0, Math.min(voiceStates.length - 1, Number(s.activeVoice) || 0));
      engine.setActiveVoice(activeVoice);
      loadView(activeVoice);
      const out = s.output || {};
      ['format', 'bitrate', 'channels', 'loudness', 'sampleRate', 'wavBits'].forEach(function (id) {
        if (out[id] !== undefined) engine.setParam(id, out[id], true);
      });
      // Sessions from before the loudness target: "normalize the peak" or nothing, as they were exported then
      if (out.loudness === undefined && out.normalize !== undefined) engine.setParam('loudness', out.normalize ? 'peak' : 'off', true);
      syncExportControls();
      if (out.fileName) elExportFilename.value = String(out.fileName);
      fileNameTyped = Boolean(out.fileName) && String(out.fileName) !== fileSlug(s.name) && String(out.fileName) !== 'voice-fx-mix';
      mixName = s.mixName ? String(s.mixName) : null;
      syncSourcePane();
      await applyLayers();
      return { kept: savedVersionNames() };
    }

    function sessionSummary(meta) {
      const parts = [meta.voices + ' voice' + (meta.voices === 1 ? '' : 's')];
      if (meta.seconds) parts.push(formatTime(meta.seconds));
      const d = new Date(meta.savedAt);
      if (!Number.isNaN(d.getTime())) parts.push(d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }));
      return parts.join(' · ');
    }

    // How much of this browser's storage the app uses (sessions, autosave)
    function fmtBytes(b) {
      if (!(b > 0)) return '0 MB';
      if (b < 1048576) return Math.max(1, Math.round(b / 1024)) + ' KB';
      if (b < 1073741824) return (b / 1048576).toFixed(b < 10485760 ? 1 : 0) + ' MB';
      return (b / 1073741824).toFixed(1) + ' GB';
    }
    let storageTimer = null;
    function renderStorage() {
      clearTimeout(storageTimer);
      storageTimer = setTimeout(async function () {
        if (typeof navigator === 'undefined' || !navigator.storage || !navigator.storage.estimate) return;
        try {
          const est = await navigator.storage.estimate();
          const used = fmtBytes(est.usage || 0);
          const side = $('storage-info');
          if (side) side.textContent = 'This browser keeps ' + used + ' for the app.';
          const about = $('storage-info-about');
          if (about) about.textContent = ' (' + used + ' now' + (est.quota ? ', ' + fmtBytes(est.quota) + ' allowed' : '') + ')';
        } catch (_) {}
      }, 300);
    }

    // Everything the app keeps in this browser goes: sessions, the autosave, presets and settings
    async function deleteAllLocalData(ask) {
      if (ask && typeof window.confirm === 'function' && !window.confirm('Delete everything Voice FX Studio keeps in this browser: saved sessions, the autosave, your presets and settings? This cannot be undone. Session files you saved stay where they are.')) return false;
      autosaveReady = false;
      clearTimeout(autosaveTimer);
      autosaveTimer = null;
      try {
        const db = await openSessionDb();
        db.close();
      } catch (_) {}
      sessionDb = null;
      if (typeof indexedDB !== 'undefined') {
        await new Promise(function (resolve) {
          const req = indexedDB.deleteDatabase('voice-fx-studio');
          req.onsuccess = req.onerror = req.onblocked = function () { resolve(); };
        });
      }
      await PrefStore.clear();
      saveFolder = null;
      renderSaveFolder();
      try {
        [STORAGE_KEY, 'vfx_shortcuts', 'vfx_seen_intro'].forEach(function (k) { localStorage.removeItem(k); });
      } catch (_) {}
      storedAudio.clear();
      autosavedKey = null;
      recovered = null;
      sessionName = null;
      sessionSavedKey = '';
      mixName = null;
      renderCustomPresets();
      await renderSessions();
      renderMixTitle();
      autosaveReady = true;
      setStatus('Deleted everything this app kept in this browser');
      return true;
    }

    async function renderSessions() {
      renderStorage();
      try {
        sessionsCache = await SessionStore.list();
      } catch (err) {
        sessionsCache = [];
        elSessionList.innerHTML = '';
        elSessionList.appendChild(el('div', 'empty-note', 'This browser keeps no storage for this page, so sessions cannot be saved here. Use Save file instead.'));
        elBtnSaveSession.disabled = true;
        return;
      }
      elSessionList.innerHTML = '';
      elSessionCount.textContent = sessionsCache.length ? String(sessionsCache.length) : '';
      if (!sessionsCache.length) {
        elSessionList.appendChild(el('div', 'empty-note', 'No saved sessions yet. Name this session below and press Save.'));
        return;
      }
      for (let i = 0; i < sessionsCache.length; i++) {
        const meta = sessionsCache[i];
        const row = el('div', 'custom-preset-item' + (meta.name === sessionName ? ' active' : ''));
        row.dataset.sessionName = meta.name;
        const open = el('button', 'custom-preset-item-name');
        open.type = 'button';
        open.title = 'Open "' + meta.name + '"';
        open.appendChild(icon('wave'));
        const txt = el('span');
        txt.appendChild(el('b', null, meta.name));
        txt.appendChild(el('small', null, sessionSummary(meta)));
        open.appendChild(txt);
        open.addEventListener('click', function () { openSession(meta.name, true); });
        const del = el('button', 'custom-preset-delete');
        del.type = 'button';
        del.title = 'Delete "' + meta.name + '"';
        del.setAttribute('aria-label', 'Delete session ' + meta.name);
        del.appendChild(icon('x'));
        del.addEventListener('click', function () { deleteSession(meta.name, true); });
        row.appendChild(open);
        row.appendChild(del);
        elSessionList.appendChild(row);
      }
    }

    // Save under `name` (empty: the session that is open, if any)
    async function saveSession(name, ask) {
      const clean = String(name || sessionName || '').replace(/\s+/g, ' ').trim().slice(0, 60);
      if (!clean) {
        elSessionName.focus();
        setStatus('Type a name for the session first');
        return false;
      }
      if (ask && clean !== sessionName && sessionsCache.some(function (s) { return s.name === clean; }) &&
          typeof window.confirm === 'function' && !window.confirm('Replace the saved session "' + clean + '"?')) return false;
      followSessionName(clean);
      const s = captureSession(clean);
      const meta = { name: clean, savedAt: s.savedAt, voices: s.voices.length, seconds: engine.getTimeline().total || 0 };
      try {
        await SessionStore.put(s, meta);
      } catch (err) {
        setStatus('Could not save the session: ' + (err && err.message ? err.message : err));
        return false;
      }
      try {
        if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
      } catch (_) {}
      sessionName = clean;
      sessionSavedKey = sessionKey();
      elSessionName.value = '';
      await renderSessions();
      renderMixTitle();
      setStatus('Saved session "' + clean + '"');
      return true;
    }

    async function openSession(name, ask) {
      if (blockedBy('open the session')) return false;
      const hadWork = hasUnsavedWork();
      let s = null;
      try {
        s = await SessionStore.get(name);
      } catch (_) {}
      if (!s) {
        setStatus('Session "' + name + '" not found');
        return false;
      }
      try {
        VFX.checkSessionVersion(s);
      } catch (err) {
        setStatus(err.message);
        return false;
      }
      const opened = await restoreSession(s);
      sessionName = s.name;
      followSessionName(sessionName);
      sessionSavedKey = sessionKey();
      await renderSessions();
      renderMixTitle();
      const note = keptNote(opened.kept);
      setStatus('Opened session "' + s.name + '"' + (note ? '.' + note : ''));
      if (ask && hadWork) undoToast('Opened "' + s.name + '". Your unsaved voices are one Undo away.');
      return true;
    }

    async function deleteSession(name, ask) {
      if (ask && typeof window.confirm === 'function' && !window.confirm('Delete the saved session "' + name + '"? This cannot be undone.')) return false;
      await SessionStore.remove(name);
      if (sessionName === name) sessionName = null;
      await renderSessions();
      renderMixTitle();
      setStatus('Deleted session "' + name + '"');
      return true;
    }

    // Start again: one voice with the sample voice, no effects, no session open (Undo brings the old one back)
    async function newSession() {
      if (blockedBy('start a new session')) return false;
      const hadWork = hasUnsavedWork();
      await restoreSession({
        voices: [{ name: 'Voice 1', color: VOICE_COLORS[0], sourceLabel: 'Sample voice', layers: {}, tweaks: {}, ranges: {}, place: null, at: 0, muted: false, audio: VFX.Recorder.generateDemoVoice(engine.SR) }],
        shared: { layers: {}, tweaks: {} },
        globalTweaks: {},
        activeVoice: 0,
        output: {},
      });
      sessionName = null;
      sessionSavedKey = '';
      mixName = null;
      followSessionName('');
      startupKey = sessionKey();
      await renderSessions();
      renderMixTitle();
      setStatus('New session');
      if (hadWork) undoToast('Started a new session. Your previous voices are one Undo away.');
      return true;
    }

    // Download the whole session as a .vfxsession file; returns its text
    function saveSessionFile() {
      const name = sessionName || mixName || 'Voice FX session';
      const session = captureSession(name);
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'voice-fx-session';
      const blob = VFX.sessionFileBlob(session);
      const fileName = slug + '.vfxsession';
      saveFolderReady().then(function (folder) {
        return saveFile(typeof Blob !== 'undefined' ? blob : null, fileName, folder);
      }).then(function (savedIn) {
        setStatus(savedIn ? savedText(fileName, savedIn) : 'Saved ' + fileName);
      });
      return blob;
    }

    async function openSessionText(text, ask) {
      if (blockedBy('open the session file')) return false;
      let data;
      try {
        data = VFX.parseSessionFile(text);
      } catch (err) {
        setStatus(err.message || String(err));
        return false;
      }
      const hadWork = hasUnsavedWork();
      const opened = await restoreSession(data);
      sessionName = String(data.name || 'Opened session').slice(0, 60);
      followSessionName(sessionName);
      sessionSavedKey = sessionKey();
      await renderSessions();
      renderMixTitle();
      setStatus('Opened "' + sessionName + '" from a file. Press Save to keep it in this browser.' + keptNote(opened.kept));
      if (ask && hadWork) undoToast('Opened "' + sessionName + '". Your unsaved voices are one Undo away.');
      return true;
    }

    // ------------------------------------------------------------------------------------------
    // Presets of a whole combo: with several voices, a preset keeps every voice's effects, part-time
    // ranges and place, plus the shared place, to set up the same combination again (no recordings)
    // ------------------------------------------------------------------------------------------
    function comboOf() {
      storeActiveView();
      return {
        voices: voiceStates.map(function (v) {
          return {
            name: v.name,
            layers: voiceLayerIds(v.slots),
            presets: VFX.Store.presetDefs(v.slots),
            tweaks: Object.assign({}, v.tweaks),
            ranges: JSON.parse(JSON.stringify(v.ranges || {})),
            place: v.place ? { layers: placeLayerIds(v.place.slots), presets: VFX.Store.presetDefs(v.place.slots), tweaks: Object.assign({}, v.place.tweaks) } : null,
          };
        }),
        shared: { layers: placeLayerIds(sharedPlace.slots), presets: VFX.Store.presetDefs(sharedPlace.slots), tweaks: Object.assign({}, sharedPlace.tweaks) },
        globalTweaks: Object.assign({}, globalTweaks),
      };
    }

    async function applyComboPreset(item) {
      if (exporting) {
        setStatus('Wait for the export to finish, then load the preset.');
        return;
      }
      storeActiveView();
      const n = Math.min(VFX.MAX_VOICES, item.voices.length);
      while (voiceStates.length < n) {
        if (engine.addVoice() < 0) break;
        voiceStates.push(newVoiceState(nextVoiceName(), nextVoiceColor()));
      }
      for (let i = 0; i < n && i < voiceStates.length; i++) {
        const src = item.voices[i] || {};
        const st = voiceStates[i];
        if (src.name) st.name = String(src.name).slice(0, 40);
        st.slots = voiceSlotsOf(slotsFromIds(src.layers, src.presets));
        st.tweaks = cleanTweaks(src.tweaks, isVoiceParam);
        st.ranges = cleanRanges(src.ranges);
        st.place = src.place ? { slots: placeSlotsFromIds(src.place.layers, src.place.presets), tweaks: cleanTweaks(src.place.tweaks, isPlaceParam) } : null;
      }
      sharedPlace = { slots: placeSlotsFromIds(item.shared && item.shared.layers, item.shared && item.shared.presets), tweaks: cleanTweaks(item.shared && item.shared.tweaks, isPlaceParam) };
      globalTweaks = cleanTweaks(item.globalTweaks, isGlobalParam);
      loadView(activeVoice);
      mixName = String(item.name || '') || null;
      savedKey = stateKey();
      syncSourcePane();
      const pending = applyLayers();
      renderCustomPresets();
      await pending;
      const note = keptNote(savedVersionNames(), 'preset');
      setStatus('Set up "' + mixName + '" on ' + n + ' voices' + (note ? '.' + note : ''));
    }

    // ------------------------------------------------------------------------------------------
    // Toast: one short message at the bottom with an optional action (Undo, Restore)
    // ------------------------------------------------------------------------------------------
    const elToast = $('toast');
    const elToastText = $('toast-text');
    const elToastAction = $('toast-action');
    const elToastClose = $('toast-close');
    let toastTimer = null;
    let toastRun = null;
    let toastOnClose = null;
    // action: { label, run } or null; opts.sticky stays until closed, opts.onClose runs when it is dismissed
    function showToast(text, action, opts) {
      opts = opts || {};
      clearTimeout(toastTimer);
      elToastText.textContent = text;
      toastRun = action ? action.run : null;
      toastOnClose = opts.onClose || null;
      elToastAction.hidden = !action;
      if (action) elToastAction.textContent = action.label;
      elToast.classList.toggle('error', Boolean(opts.error));
      elToast.hidden = false;
      if (!opts.sticky) toastTimer = setTimeout(hideToast, opts.ms || 9000);
    }
    function hideToast() {
      clearTimeout(toastTimer);
      elToast.hidden = true;
      toastRun = null;
      toastOnClose = null;
    }
    elToastAction.addEventListener('click', function () {
      const run = toastRun;
      hideToast();
      if (run) run();
    });
    elToastClose.addEventListener('click', function () {
      const onClose = toastOnClose;
      hideToast();
      if (onClose) onClose();
    });
    function undoToast(text) {
      showToast(text, { label: 'Undo', run: function () { undo(); } });
    }

    // ------------------------------------------------------------------------------------------
    // Undo / redo. Every change to the project (layers, settings, part-time bars, places, recordings, trims,
    // timing, voices added / removed / moved, a session opened) becomes one step once things are quiet for a
    // moment, so dragging a slider is one step and not one per pixel. A step holds the app's state and the
    // engine's voice objects (whose finished renders come back with them).
    // ------------------------------------------------------------------------------------------
    const UNDO_LIMIT = 60;
    const undoStack = [];
    const redoStack = [];
    let committed = null;        // { key, snap }: the current state, where the next undo step goes back from
    let commitTimer = null;
    let restoringHistory = false;
    let historyBusy = false;
    const elBtnUndo = $('btn-undo');
    const elBtnRedo = $('btn-redo');

    function cloneVoiceState(v) {
      return {
        name: v.name,
        color: v.color,
        slots: voiceSlotsOf(v.slots),
        tweaks: Object.assign({}, v.tweaks),
        ranges: JSON.parse(JSON.stringify(v.ranges || {})),
        place: copyPlace(v.place),
        sourceLabel: v.sourceLabel,
      };
    }

    function captureUndo() {
      storeActiveView();
      return {
        states: voiceStates.map(cloneVoiceState),
        shared: copyPlace(sharedPlace),
        global: Object.assign({}, globalTweaks),
        active: activeVoice,
        engine: engine.captureVoices(),
        doc: { mixName: mixName, savedKey: savedKey, sessionName: sessionName, sessionSavedKey: sessionSavedKey },
      };
    }

    async function restoreUndo(snap) {
      restoringHistory = true;
      let pending = null;
      try {
        await engine.restoreCaptured(snap.engine);
        voiceStates = snap.states.map(cloneVoiceState);
        sharedPlace = copyPlace(snap.shared);
        globalTweaks = Object.assign({}, snap.global);
        activeVoice = Math.max(0, Math.min(voiceStates.length - 1, snap.active));
        engine.setActiveVoice(activeVoice);
        loadView(activeVoice);
        mixName = snap.doc.mixName;
        savedKey = snap.doc.savedKey;
        sessionName = snap.doc.sessionName;
        sessionSavedKey = snap.doc.sessionSavedKey;
        syncSourcePane();
        pending = applyLayers();
        if (TABS.find(function (x) { return x.id === activeTab; }).pane === 'library') renderLibrary();
        renderCustomPresets();
        renderSessions();
      } finally {
        restoringHistory = false;
      }
      await pending;
    }

    function updateHistoryButtons() {
      if (elBtnUndo) elBtnUndo.disabled = undoStack.length === 0;
      if (elBtnRedo) elBtnRedo.disabled = redoStack.length === 0;
    }

    // The state is settled: if it differs from the committed one, the committed one becomes an undo step
    function commitChange() {
      clearTimeout(commitTimer);
      commitTimer = null;
      let key;
      try {
        key = sessionKey();
      } catch (_) {
        return;
      }
      if (committed && key === committed.key) return;
      if (committed) {
        undoStack.push(committed.snap);
        if (undoStack.length > UNDO_LIMIT) undoStack.shift();
        redoStack.length = 0;
      }
      committed = { key: key, snap: captureUndo() };
      updateHistoryButtons();
      scheduleAutosave();
    }

    // Something in the project changed (called by the actions that change it)
    function noteChange() {
      if (restoringHistory || !committed) return;
      clearTimeout(commitTimer);
      commitTimer = setTimeout(commitChange, 400);
    }

    async function stepHistory(from, to, label) {
      if (commitTimer) commitChange();
      if (!from.length || historyBusy) return false;
      if (blockedBy(label.toLowerCase())) return false;
      historyBusy = true;
      const snap = from.pop();
      to.push(committed.snap);
      try {
        await restoreUndo(snap);
      } finally {
        historyBusy = false;
      }
      committed = { key: sessionKey(), snap: snap };
      updateHistoryButtons();
      scheduleAutosave();
      setStatus(label === 'Undo' ? 'Undone' : 'Redone');
      return true;
    }
    function undo() { return stepHistory(undoStack, redoStack, 'Undo'); }
    function redo() { return stepHistory(redoStack, undoStack, 'Redo'); }
    if (elBtnUndo) elBtnUndo.addEventListener('click', function () { undo(); });
    if (elBtnRedo) elBtnRedo.addEventListener('click', function () { redo(); });

    // ------------------------------------------------------------------------------------------
    // Autosave: a moment after every change the project is kept in this browser, so a closed tab, a crash or
    // a reload loses nothing; the next start offers it back when it was not saved as a session. Each
    // recording is stored once (by id); the project record itself is small.
    // ------------------------------------------------------------------------------------------
    const audioIds = new WeakMap();   // recording (Float32Array) -> its id in the 'audio' store
    const storedAudio = new Set();    // ids written in this page
    let autosaveReady = false;        // false until the start-up check for unsaved work is done
    let autosaveTimer = null;
    let autosaveRunning = null;
    let autosaveAgain = false;
    let autosaveFailed = false;
    let autosavedKey = null;          // sessionKey() of the last autosave that worked
    let recovered = null;             // unsaved work from last time, on offer

    function audioIdOf(arr) {
      let id = audioIds.get(arr);
      if (!id) {
        id = 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
        audioIds.set(arr, id);
      }
      return id;
    }

    // Writes to the autosave store, one at a time. `make` returns { record, newAudio } when its turn comes (so
    // what counts as already stored is decided right before the write). Recordings a write removed (no record
    // uses them) must be stored again if a voice uses them later, e.g. a voice removed and brought back by Undo.
    let storeQueue = Promise.resolve();
    function autosaveWrite(slot, make) {
      const run = storeQueue.then(async function () {
        const job = typeof make === 'function' ? make() : { record: make, newAudio: [] };
        const removed = await AutosaveStore.write(slot, job.record, job.newAudio || []);
        for (let i = 0; i < (job.newAudio || []).length; i++) storedAudio.add(job.newAudio[i].id);
        (removed || []).forEach(function (id) { storedAudio.delete(id); });
        return job;
      });
      storeQueue = run.catch(function () {});
      return run;
    }

    function scheduleAutosave() {
      if (!autosaveReady) return;
      clearTimeout(autosaveTimer);
      autosaveTimer = setTimeout(runAutosave, 1500);
    }

    function runAutosave() {
      clearTimeout(autosaveTimer);
      autosaveTimer = null;
      if (!autosaveReady) return Promise.resolve();
      if (autosaveRunning) {
        autosaveAgain = true;
        return autosaveRunning;
      }
      autosaveRunning = (async function () {
        let key = null;
        await autosaveWrite('current', function () {
          key = sessionKey();
          const s = captureSession(sessionName || '');
          const newAudio = [];
          for (let i = 0; i < s.voices.length; i++) {
            const v = s.voices[i];
            if (v.audio && v.audio.length) {
              const id = audioIdOf(v.audio);
              if (!storedAudio.has(id) && !newAudio.some(function (a) { return a.id === id; })) newAudio.push({ id: id, data: v.audio });
              v.audio = { ref: id };
            } else {
              v.audio = null;
            }
          }
          s.dirty = hasUnsavedWork();
          s.autosavedAt = new Date().toISOString();
          return { record: s, newAudio: newAudio };
        });
        autosavedKey = key;
        renderStorage();
        if (autosaveFailed) setStatus('Autosave works again');
        autosaveFailed = false;
      })().catch(function (err) {
        if (!autosaveFailed) {
          const full = err && (err.name === 'QuotaExceededError' || /quota/i.test(String(err && err.message)));
          showToast(full
            ? 'Autosave stopped: the browser storage is full. Save your session as a file to keep it.'
            : 'Autosave stopped working (' + (err && err.message ? err.message : err) + '). Save your session as a file to keep it.',
          { label: 'Save file', run: function () { saveSessionFile(); } }, { error: true, sticky: true });
        }
        autosaveFailed = true;
      }).finally(function () {
        autosaveRunning = null;
        if (autosaveAgain) {
          autosaveAgain = false;
          scheduleAutosave();
        }
      });
      return autosaveRunning;
    }

    // Is everything the user did kept somewhere (a saved session, or an up-to-date autosave)?
    function workIsSafe() {
      if (!hasUnsavedWork()) return true;
      return autosaveReady && !autosaveFailed && !autosaveTimer && !autosaveRunning && autosavedKey === sessionKey();
    }

    // Start-up: unsaved work from last time (the autosave was not a saved session) is moved aside and offered
    async function checkRecovery() {
      try {
        const cur = await AutosaveStore.read('current');
        if (cur && cur.dirty && Array.isArray(cur.voices) && cur.voices.length) {
          await autosaveWrite('recovered', cur);
          await autosaveWrite('current', null);
          recovered = cur;
        } else {
          recovered = await AutosaveStore.read('recovered');
          if (recovered && !(Array.isArray(recovered.voices) && recovered.voices.length)) recovered = null;
        }
      } catch (_) {
        recovered = null;
      }
      autosaveReady = true;
      if (!recovered) return;
      const when = new Date(recovered.autosavedAt || recovered.savedAt);
      const at = Number.isNaN(when.getTime()) ? '' : ' from ' + when.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' ' + when.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
      const n = recovered.voices.length;
      showToast('You have unsaved work' + at + ' (' + n + ' voice' + (n === 1 ? '' : 's') + (recovered.name ? ', "' + recovered.name + '"' : '') + ').',
        { label: 'Restore', run: function () { restoreRecovered(); } },
        { sticky: true, onClose: discardRecovered });
    }

    async function restoreRecovered() {
      const rec = recovered;
      if (!rec) return false;
      if (blockedBy('restore your work')) return false;
      const voices = [];
      for (let i = 0; i < rec.voices.length; i++) {
        const v = rec.voices[i] || {};
        let data = null;
        if (v.audio && v.audio.ref) {
          try {
            data = await AutosaveStore.readAudio(v.audio.ref);
          } catch (_) {
            data = null;
          }
          if (data) {
            audioIds.set(data, v.audio.ref);
            storedAudio.add(v.audio.ref);
          }
        }
        voices.push(Object.assign({}, v, { audio: data || null }));
      }
      const opened = await restoreSession(Object.assign({}, rec, { voices: voices }));
      sessionName = rec.name ? String(rec.name).slice(0, 60) : null;
      sessionSavedKey = '';
      recovered = null;
      renderMixTitle();
      renderSessions();
      // The restored project is autosaved before the recovered copy goes, so a crash in between loses nothing
      try {
        if (commitTimer) commitChange();
        await runAutosave();
        await autosaveWrite('recovered', null);
      } catch (_) {}
      const missing = rec.voices.filter(function (v, i) { return v && v.audio && v.audio.ref && !voices[i].audio; }).length;
      setStatus((missing ? 'Restored your work, but ' + missing + ' recording' + (missing === 1 ? ' was' : 's were') + ' missing from the browser storage.' : 'Restored your unsaved work. Save it as a session to keep it.') + keptNote(opened.kept));
      return true;
    }

    async function discardRecovered() {
      recovered = null;
      try {
        await autosaveWrite('recovered', null);
      } catch (_) {}
    }

    // Leaving or hiding the page: write the autosave now (best effort)
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden' && autosaveTimer) runAutosave();
    });
    window.addEventListener('pagehide', function () {
      if (autosaveTimer) runAutosave();
    });

    // ------------------------------------------------------------------------------------------
    // Waveforms
    // ------------------------------------------------------------------------------------------
    // Size a canvas to its box at the screen's pixel density; null while it is hidden
    function fitCanvas(canvas) {
      if (!canvas) return null;
      const r = canvas.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return null;
      const dpr = window.devicePixelRatio || 1;
      const w = Math.round(r.width * dpr);
      const h = Math.round(r.height * dpr);
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, r.width, r.height);
      return { ctx: ctx, W: r.width, H: r.height };
    }

    // Peak of each of n equal slices of `data`, cached per array (the playhead redraws every frame)
    const peakCache = new WeakMap();
    function peaksOf(data, n) {
      const hit = peakCache.get(data);
      if (hit && hit.n === n) return hit.peaks;
      const peaks = new Float32Array(n);
      const per = data.length / n;
      for (let i = 0; i < n; i++) {
        const s = Math.floor(i * per);
        const e = Math.min(data.length, Math.floor((i + 1) * per));
        let peak = 0;
        for (let j = s; j < e; j++) {
          const v = data[j] < 0 ? -data[j] : data[j];
          if (v > peak) peak = v;
        }
        peaks[i] = peak;
      }
      peakCache.set(data, { n: n, peaks: peaks });
      return peaks;
    }

    // Peak bars of `data` between x0 and x0 + width; colour per x via colorAt(x)
    function drawBars(ctx, data, x0, width, H, colorAt, pad) {
      const bar = 2;
      const gap = 1;
      const inset = pad === undefined ? 4 : pad;
      const n = Math.max(1, Math.floor(width / (bar + gap)));
      const peaks = peaksOf(data, n);
      for (let i = 0; i < n; i++) {
        const h = Math.max(1.5, Math.min(1, peaks[i] * 1.1) * (H - inset));
        const x = x0 + i * (bar + gap);
        ctx.fillStyle = colorAt(x);
        ctx.fillRect(x, (H - h) / 2, bar, h);
      }
    }

    // The page's font for canvas text (looked up once; the playhead redraws every frame)
    let fontFamily = '';
    function uiFont() {
      if (!fontFamily) fontFamily = getComputedStyle(document.body).fontFamily;
      return fontFamily;
    }

    // What a stinger block on the timeline is (they were plain amber blocks): a note, and the sound's name when the
    // block is wide enough
    function stingerLabel(ctx, x, w, H, id) {
      if (w < 12) return;
      const list = (VFX.SC && VFX.SC.STINGERS) || [];
      let name = '';
      for (let k = 0; k < list.length; k++) if (list[k].id === id) name = list[k].name;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, 6, w, H - 12);
      ctx.clip();
      ctx.fillStyle = '#7a5600';
      ctx.font = '600 10px ' + uiFont();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      let text = w >= 44 && name ? '\u266A ' + name : '\u266A';
      if (text.length > 1 && ctx.measureText(text).width > w - 6) {
        while (text.length > 3 && ctx.measureText(text + '\u2026').width > w - 6) text = text.slice(0, -1);
        text = text.length > 3 ? text + '\u2026' : '\u266A';
      }
      ctx.fillText(text, x + 3, H / 2);
      ctx.restore();
    }

    // '#rrggbb' -> 'rgba(r, g, b, a)'
    function tint(hex, a) {
      const n = parseInt(String(hex).slice(1), 16);
      return 'rgba(' + ((n >> 16) & 255) + ', ' + ((n >> 8) & 255) + ', ' + (n & 255) + ', ' + a + ')';
    }

    function drawSourceWaveform() {
      const f = fitCanvas(elSourceWave);
      if (!f) return;
      const ctx = f.ctx;
      const W = f.W;
      const H = f.H;
      const raw = engine.getRawAudio();
      if (!raw || raw.length === 0) {
        ctx.fillStyle = '#737379';
        ctx.font = '12px ' + uiFont();
        ctx.textAlign = 'center';
        ctx.fillText('Record, import a file, or load the sample voice', W / 2, H / 2 + 4);
        return;
      }
      const dur = raw.length / engine.SR;
      const trim = engine.getTrim();
      const sx = dur > 0 ? (trim.start / dur) * W : 0;
      const ex = dur > 0 ? (trim.end / dur) * W : W;
      drawBars(ctx, raw, 0, W, H, function (x) { return (x >= sx && x <= ex) ? '#6e6e73' : '#d1d1d6'; });
      // Trim frame with grab handles (yellow, like video trimming on a Mac)
      ctx.strokeStyle = '#f5c400';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(Math.max(1, sx), 1, Math.max(4, ex - sx - 1), H - 2, 6);
      ctx.stroke();
      ctx.fillStyle = '#f5c400';
      ctx.beginPath();
      ctx.roundRect(Math.max(0, sx - 1), 0, 7, H, [6, 0, 0, 6]);
      ctx.roundRect(Math.min(W - 7, ex - 6), 0, 7, H, [0, 6, 6, 0]);
      ctx.fill();
    }

    // ------------------------------------------------------------------------------------------
    // Timeline: one lane per voice. A voice is a clip (start stinger, voice, end stinger) at its start
    // time; drag it to move it, click anywhere to select that voice and jump there.
    // ------------------------------------------------------------------------------------------
    function voiceSummary(i) {
      const slots = i === activeVoice ? layerSlots : voiceStates[i].slots;
      const names = [];
      for (let k = 0; k < VFX.VOICE_LAYERS.length; k++) {
        const pr = slots[VFX.VOICE_LAYERS[k]];
        if (pr) names.push(pr.name);
      }
      const own = voiceStates[i].place ? ' · own place' : '';
      return (names.length ? names.join(' · ') : 'No effects') + own;
    }

    // Rows of a lane: the voice clip, then one bar per own layer that has a preset (Character, Expression,
    // Effect): the whole voice, or the part it covers. Drag a bar's ends to choose when it applies.
    const CLIP_H = 48;
    const BAR_H = 16;
    let barDrag = null;          // { index, layer, from, to } while an effect bar is dragged
    let reorder = null;          // { from, to } while a lane is dragged up or down by its grip

    function laneBars(i) {
      const vs = voiceStates[i];
      const own = i === activeVoice ? layerSlots : vs.slots;
      const out = [];
      for (let k = 0; k < VFX.VOICE_LAYERS.length; k++) {
        const id = VFX.VOICE_LAYERS[k];
        if (!own[id]) continue;
        const r = vs.ranges && vs.ranges[id];
        out.push({ id: id, preset: own[id], range: r && r.to > r.from ? r : null });
      }
      return out;
    }

    function laneHeight(i) {
      const n = laneBars(i).length;
      return CLIP_H + (n ? n * BAR_H + 4 : 0);
    }

    function buildLanes() {
      // The keyboard focus stays on the same voice's control (it moved, or the one after a removed voice)
      let refocus = null;
      const act = document.activeElement;
      if (act && elLanes.contains(act)) {
        for (let j = 0; j < laneEls.length && !refocus; j++) {
          const keys = ['grip', 'name', 'mute', 'dl', 'rm', 'canvas'];
          for (let q = 0; q < keys.length; q++) {
            if (laneEls[j][keys[q]] === act) refocus = { state: laneEls[j].state, index: j, key: keys[q] };
          }
        }
      }
      buildLanesNow();
      if (refocus && laneEls.length) {
        let k = laneEls.findIndex(function (l) { return l.state === refocus.state; });
        let key = refocus.key;
        if (k === -1) {
          k = Math.min(refocus.index, laneEls.length - 1);
          if (key === 'rm') key = 'name';
        }
        const target = laneEls[k][key];
        if (target && typeof target.focus === 'function') target.focus();
      }
    }

    function buildLanesNow() {
      elLanes.innerHTML = '';
      const drop = el('div', 'tl-drop');
      drop.hidden = true;
      elLanes.appendChild(drop);
      laneEls = voiceStates.map(function (state, i) {
        const lane = el('div', 'tl-lane');
        lane.dataset.voice = String(i);
        const head = el('div', 'tl-head');
        const row = el('div', 'tl-head-row');
        const grip = el('button', 'tl-grip');
        grip.type = 'button';
        grip.appendChild(icon('grip'));
        const name = el('button', 'tl-name');
        name.type = 'button';
        const nameText = el('b');
        const sub = el('small');
        name.appendChild(nameText);
        name.appendChild(sub);
        name.addEventListener('click', function () { selectVoice(i); });
        const mute = el('button', 'tl-mute', 'M');
        mute.type = 'button';
        mute.addEventListener('click', function () {
          const info = engine.getVoice(i);
          if (info) setVoiceMuted(i, !info.muted);
        });
        const dl = el('button', 'tl-icon tl-dl');
        dl.type = 'button';
        dl.appendChild(icon('download'));
        dl.addEventListener('click', function () { triggerDownload({ voice: i }).catch(function () {}); });
        const rm = el('button', 'tl-icon tl-rm');
        rm.type = 'button';
        rm.appendChild(icon('x'));
        rm.addEventListener('click', function () { removeVoice(i, true); });
        row.appendChild(grip);
        row.appendChild(name);
        row.appendChild(mute);
        row.appendChild(dl);
        row.appendChild(rm);
        head.appendChild(row);
        const labels = el('div', 'tl-bar-labels');
        head.appendChild(labels);
        const track = el('div', 'tl-track');
        const canvas = el('canvas', 'tl-canvas');
        // Keyboard: the clip is a slider for when the voice starts (arrows 0.1 s, Shift 1 s, Home: 0 s)
        canvas.tabIndex = 0;
        canvas.setAttribute('role', 'slider');
        canvas.setAttribute('aria-valuemin', '0');
        canvas.setAttribute('aria-valuemax', '600');
        canvas.addEventListener('keydown', function (ev) {
          const info = engine.getVoice(i);
          if (!info) return;
          const step = ev.shiftKey ? 1 : 0.1;
          let at = null;
          if (ev.key === 'ArrowRight' || ev.key === 'ArrowUp') at = info.at + step;
          else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowDown') at = Math.max(0, info.at - step);
          else if (ev.key === 'Home') at = 0;
          else if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault();
            selectVoice(i);
            return;
          }
          if (at === null) return;
          ev.preventDefault();
          selectVoice(i);
          setVoiceStart(i, Math.round(at * 100) / 100);
        });
        track.appendChild(canvas);
        lane.appendChild(head);
        lane.appendChild(track);

        // Reorder: drag the grip up or down, or use the arrow keys on it
        grip.addEventListener('pointerdown', function (ev) {
          if (ev.button !== undefined && ev.button !== 0) return;
          reorder = { from: i, to: i };
          lane.classList.add('lifting');
          try { grip.setPointerCapture(ev.pointerId); } catch (_) {}
          ev.preventDefault();
        });
        grip.addEventListener('pointermove', function (ev) {
          if (!reorder) return;
          reorder.to = dropIndex(ev.clientY, reorder.from);
          showDrop(reorder.to, reorder.from);
        });
        const endReorder = function () {
          if (!reorder) return;
          const r = reorder;
          reorder = null;
          lane.classList.remove('lifting');
          drop.hidden = true;
          if (r.to !== r.from) moveVoice(r.from, r.to);
        };
        grip.addEventListener('pointerup', endReorder);
        grip.addEventListener('pointercancel', function () {
          reorder = null;
          lane.classList.remove('lifting');
          drop.hidden = true;
        });
        grip.addEventListener('keydown', function (ev) {
          if (ev.key === 'ArrowUp' && i > 0) {
            ev.preventDefault();
            moveVoice(i, i - 1);
          } else if (ev.key === 'ArrowDown' && i < voiceStates.length - 1) {
            ev.preventDefault();
            moveVoice(i, i + 1);
          }
        });

        canvas.addEventListener('pointerdown', function (ev) { onLanePointerDown(ev, i); });
        canvas.addEventListener('pointermove', function (ev) {
          if (pointer) {
            onLanePointerMove(ev);
            return;
          }
          canvas.style.cursor = hoverCursor(ev, i);
        });
        canvas.addEventListener('pointerup', onLanePointerUp);
        canvas.addEventListener('pointercancel', function () {
          pointer = null;
          dragState = null;
          barDrag = null;
          drawTimeline();
        });
        canvas.addEventListener('dblclick', function (ev) {
          const hit = hitBar(ev, i);
          if (hit && hit.part !== 'none' && hit.bar.range) {
            selectVoice(i);
            setLayerRange(hit.bar.id, null);
          }
        });
        elLanes.appendChild(lane);
        return { state: state, lane: lane, grip: grip, name: name, nameText: nameText, sub: sub, mute: mute, dl: dl, rm: rm, labels: labels, canvas: canvas };
      });
    }

    // Index a dragged lane would get if dropped at clientY
    function dropIndex(clientY, from) {
      let n = 0;
      for (let j = 0; j < laneEls.length; j++) {
        if (j === from) continue;
        const r = laneEls[j].lane.getBoundingClientRect();
        if (clientY > r.top + r.height / 2) n++;
      }
      return n;
    }

    function showDrop(to, from) {
      const drop = elLanes.querySelector('.tl-drop');
      if (!drop) return;
      const others = laneEls.filter(function (_, j) { return j !== from; });
      if (!others.length || to === from) {
        drop.hidden = true;
        return;
      }
      const base = elLanes.getBoundingClientRect().top - elLanes.scrollTop;
      const y = to < others.length ? others[to].lane.getBoundingClientRect().top : others[others.length - 1].lane.getBoundingClientRect().bottom;
      drop.style.top = (y - base - 1) + 'px';
      drop.hidden = false;
    }

    function renderTimeline() {
      if (!elLanes) return;
      const same = laneEls.length === voiceStates.length && laneEls.every(function (l, i) { return l.state === voiceStates[i]; });
      if (!same) buildLanes();
      const multi = voiceStates.length > 1;
      let anyBars = false;
      for (let i = 0; i < laneEls.length; i++) {
        const l = laneEls[i];
        const v = voiceStates[i];
        const info = engine.getVoice(i) || {};
        l.lane.style.setProperty('--vc', v.color);
        l.lane.style.gridTemplateRows = laneHeight(i) + 'px';
        l.lane.classList.toggle('sel', i === activeVoice);
        l.lane.classList.toggle('muted', Boolean(info.muted));
        l.lane.classList.toggle('empty', !info.hasAudio);
        l.nameText.textContent = v.name;
        l.sub.textContent = info.hasAudio ? voiceSummary(i) : 'No audio yet';
        l.name.title = 'Edit ' + v.name + ' (Source, Character, Expression and Effect tabs)';
        l.grip.hidden = !multi;
        l.grip.title = 'Drag ' + v.name + ' up or down to reorder (or use the arrow keys)';
        l.grip.setAttribute('aria-label', 'Reorder ' + v.name);
        l.mute.setAttribute('aria-pressed', info.muted ? 'true' : 'false');
        l.mute.title = (info.muted ? 'Unmute ' : 'Mute ') + v.name;
        l.mute.setAttribute('aria-label', l.mute.title);
        l.dl.disabled = exporting || !info.hasAudio;
        l.dl.title = 'Download ' + v.name + ' on its own';
        l.dl.setAttribute('aria-label', l.dl.title);
        l.rm.hidden = !multi;
        l.rm.title = 'Remove ' + v.name;
        l.rm.setAttribute('aria-label', l.rm.title);
        l.labels.innerHTML = '';
        const bars = laneBars(i);
        if (bars.length) anyBars = true;
        for (let k = 0; k < bars.length; k++) {
          const lab = el('span', 'tl-bar-label l-' + bars[k].id, VFX.LAYER_MAP[bars[k].id].label);
          l.labels.appendChild(lab);
        }
        l.canvas.setAttribute('aria-label', v.name + ' on the timeline: arrow keys move it (Shift: by a second); with the mouse, drag the voice to move it and the ends of an effect bar to choose when it applies.');
        l.canvas.setAttribute('aria-valuenow', String(info.at || 0));
        l.canvas.setAttribute('aria-valuetext', 'starts at ' + (info.at || 0).toFixed(2) + ' seconds' + (info.muted ? ', muted' : ''));
        l.name.setAttribute('aria-pressed', i === activeVoice ? 'true' : 'false');
      }
      const full = voiceStates.length >= VFX.MAX_VOICES;
      elBtnAddVoice.disabled = full;
      elBtnDupVoice.disabled = full || !engine.getRawAudio();
      elTlHint.textContent = anyBars
        ? 'Drag the ends of an effect bar to choose when it applies' + (multi ? ', a voice to move it in time, or its grip to reorder.' : '.')
        : (multi ? 'Drag a voice to change when it starts, or its grip to reorder. Click a voice to edit it.'
          : 'Split at the playhead (S), then drag a clip to move it or its ends to trim it.');
      renderClipTools();
      elRecordBtn.title = 'Record ' + (multi ? voiceStates[activeVoice].name + ' ' : '') + 'from the microphone (R)';
      renderVoicePanel();
      renderVoiceExports();
      drawTimeline();
    }

    function timelineScale() {
      if (dragState) return dragState.scale;
      if (barDrag) return barDrag.scale;
      const tl = engine.getTimeline();
      return tl && tl.total > 0 ? tl.total : 0;
    }

    function drawTimeline() {
      const total = timelineScale();
      drawRuler(total);
      for (let i = 0; i < laneEls.length; i++) drawLane(i, total);
    }

    function drawRuler(total) {
      const f = fitCanvas(elRuler);
      if (!f) return;
      const ctx = f.ctx;
      const W = f.W;
      const H = f.H;
      if (total <= 0) return;
      const tl = engine.getTimeline();
      // Background-only pre-roll / post-roll
      if (!engine.isAbOriginal() && tl && (tl.preRoll > 0 || tl.postRoll > 0) && anySound(engine.params)) {
        ctx.fillStyle = 'rgba(15, 138, 109, 0.12)';
        if (tl.preRoll > 0) ctx.fillRect(0, H - 4, (tl.preRoll / total) * W, 4);
        if (tl.postRoll > 0) ctx.fillRect(W - (tl.postRoll / total) * W, H - 4, (tl.postRoll / total) * W, 4);
      }
      const steps = [0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120];
      let step = steps[steps.length - 1];
      for (let i = 0; i < steps.length; i++) {
        if ((steps[i] / total) * W >= 46) { step = steps[i]; break; }
      }
      ctx.font = '10.5px ' + uiFont();
      ctx.textAlign = 'left';
      for (let t = 0; t <= total + 1e-6; t += step) {
        const x = Math.round((t / total) * W);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
        ctx.fillRect(x, H - 6, 1, 6);
        if (x < W - 24) {
          ctx.fillStyle = '#737379';
          const label = total >= 60 ? formatTime(t).replace(/\.0$/, '') : (Math.round(t * 100) / 100) + ' s';
          ctx.fillText(label, x + 3, H - 7);
        }
      }
      const playX = Math.max(0, Math.min(W - 2, (engine.getCurrentTime() / total) * W));
      ctx.fillStyle = '#0071e3';
      ctx.fillRect(Math.round(playX), 0, 2, H);
    }

    // Timeline span (s) of a lane's effect bar: its range, the one being dragged, or the whole voice
    function barSpan(i, bar, vt) {
      const r = barDrag && barDrag.index === i && barDrag.layer === bar.id ? barDrag : bar.range;
      if (!r) return { t0: vt.voiceStart, t1: vt.voiceEnd, part: false };
      const t0 = engine.voiceToTimeline(i, r.from);
      const t1 = engine.voiceToTimeline(i, r.to);
      return { t0: t0 === null ? vt.voiceStart : t0, t1: t1 === null ? vt.voiceEnd : t1, part: true };
    }

    function drawLane(i, total) {
      const l = laneEls[i];
      const f = l ? fitCanvas(l.canvas) : null;
      if (!f) return;
      const ctx = f.ctx;
      const W = f.W;
      const H = f.H;
      const HC = Math.min(H, CLIP_H);
      const v = voiceStates[i];
      const info = engine.getVoice(i);
      const tl = engine.getTimeline();
      const original = engine.isAbOriginal();
      const data = info ? (original ? info.trimmed : info.processed) : null;
      const vt = tl && tl.voices ? tl.voices[i] : null;
      const playX = total > 0 ? Math.max(0, Math.min(W - 2, (engine.getCurrentTime() / total) * W)) : 0;
      if (!info || !info.hasAudio || !data || data.length < 2 || !vt || total <= 0) {
        ctx.fillStyle = '#6b6b71';
        ctx.font = '12px ' + uiFont();
        ctx.textAlign = 'left';
        ctx.fillText(info && info.hasAudio ? 'Processing…' : 'No audio yet. Record, import a file or load a sample voice in the Source tab.', 10, HC / 2 + 4);
        if (total > 0) {
          ctx.fillStyle = '#0071e3';
          ctx.fillRect(Math.round(playX), 0, 2, H);
        }
        return;
      }
      const shift = dragState && dragState.index === i ? dragState.at - info.at : 0;
      const xOf = function (t) { return ((t + shift) / total) * W; };
      const sel = i === activeVoice;
      const muted = info.muted;
      const color = muted ? '#8e8e93' : v.color;

      // The voice's block
      const bx0 = xOf(vt.startStingerOffset);
      const bx1 = xOf(vt.blockEnd);
      ctx.fillStyle = tint(color, sel ? 0.12 : 0.07);
      ctx.strokeStyle = tint(color, sel ? 0.6 : 0.25);
      ctx.lineWidth = sel ? 1.5 : 1;
      ctx.beginPath();
      ctx.roundRect(Math.round(bx0) + 0.5, 2.5, Math.max(4, bx1 - bx0 - 1), HC - 5, 6);
      ctx.fill();
      ctx.stroke();
      if (!original) {
        ctx.fillStyle = 'rgba(245, 180, 0, 0.32)';
        const sw0 = Math.max(2, (vt.startStingerDur / total) * W);
        const sw1 = Math.max(2, (vt.endStingerDur / total) * W);
        if (vt.startStingerDur > 0) ctx.fillRect(xOf(vt.startStingerOffset), 6, sw0, HC - 12);
        if (vt.endStingerDur > 0) ctx.fillRect(xOf(vt.endStingerOffset), 6, sw1, HC - 12);
        const pv = engine.voiceParams(i) || {};
        if (vt.startStingerDur > 0) stingerLabel(ctx, xOf(vt.startStingerOffset), sw0, HC, pv.startStinger);
        if (vt.endStingerDur > 0) stingerLabel(ctx, xOf(vt.endStingerOffset), sw1, HC, pv.endStinger);
      }
      const played = shift === 0 ? playX : -1;
      const bars = original ? [] : laneBars(i);
      // Where a part-time layer applies, tint the waveform in its colour
      for (let k = 0; k < bars.length; k++) {
        const sp = barSpan(i, bars[k], vt);
        if (!sp.part) continue;
        ctx.fillStyle = tint(LAYER_COLORS[bars[k].id] || '#636366', 0.12);
        ctx.fillRect(xOf(sp.t0), 3, Math.max(2, xOf(sp.t1) - xOf(sp.t0)), HC - 6);
      }
      // The clips: each its stretch of the voice (in A/B "Original", of the recording) where it plays; a voice
      // edited into clips shows each one boxed, the selected one outlined
      const clips = clipDrag && clipDrag.index === i ? clipDrag.layout : (info.clips || []);
      const boxed = info.edited || (clipDrag && clipDrag.index === i);
      const sr = engine.SR;
      for (let k = 0; k < clips.length; k++) {
        const c = clips[k];
        const a = original ? c.from : c.oA;
        const b = original ? c.to : c.oB;
        if (!(b > a)) continue;
        const x0 = xOf(vt.voiceStart + c.rel);
        const w = Math.max(2, ((b - a) / total) * W);
        if (boxed) {
          const on = clipSel && clipSel.voice === i && clipSel.k === k;
          ctx.fillStyle = tint(color, on ? 0.2 : 0.1);
          ctx.strokeStyle = on ? color : tint(color, 0.45);
          ctx.lineWidth = on ? 2 : 1;
          ctx.beginPath();
          ctx.roundRect(Math.round(x0) + 0.5, 4.5, Math.max(3, w - 1), HC - 9, 4);
          ctx.fill();
          ctx.stroke();
        }
        drawBars(ctx, data.subarray(Math.max(0, Math.floor(a * sr)), Math.min(data.length, Math.ceil(b * sr))), x0, w, HC, function (x) {
          if (muted) return x <= played ? '#8e8e93' : '#c7c7cc';
          return x <= played ? color : tint(color, 0.42);
        }, 10);
      }

      // Effect bars under the clip
      for (let k = 0; k < bars.length; k++) {
        const b = bars[k];
        const sp = barSpan(i, b, vt);
        const x0 = xOf(sp.t0);
        const x1 = Math.max(x0 + 4, xOf(sp.t1));
        const y = CLIP_H + k * BAR_H + 2;
        const h = BAR_H - 4;
        const col = LAYER_COLORS[b.id] || '#636366';
        ctx.fillStyle = sp.part ? col : tint(col, 0.2);
        ctx.beginPath();
        ctx.roundRect(x0, y, x1 - x0, h, 4);
        ctx.fill();
        // grips at both ends
        ctx.fillStyle = sp.part ? 'rgba(255, 255, 255, 0.85)' : tint(col, 0.7);
        ctx.fillRect(x0 + 2, y + 3, 2, h - 6);
        ctx.fillRect(x1 - 4, y + 3, 2, h - 6);
        ctx.save();
        ctx.beginPath();
        ctx.rect(x0 + 6, y, Math.max(0, x1 - x0 - 12), h);
        ctx.clip();
        ctx.font = '600 10px ' + uiFont();
        ctx.textAlign = 'left';
        ctx.fillStyle = sp.part ? '#fff' : col;
        const r = barDrag && barDrag.index === i && barDrag.layer === b.id ? barDrag : b.range;
        ctx.fillText(b.preset.name + (r ? '  ' + fmtRange(r) : '  whole voice'), x0 + 8, y + h - 3);
        ctx.restore();
      }

      if (dragState && dragState.index === i) {
        const label = 'Starts at ' + dragState.at.toFixed(2) + ' s';
        ctx.font = '600 11px ' + uiFont();
        const tw = ctx.measureText(label).width;
        const lx = Math.max(4, Math.min(W - tw - 12, bx0 + 4));
        ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
        ctx.fillRect(lx - 4, 4, tw + 8, 16);
        ctx.fillStyle = color;
        ctx.textAlign = 'left';
        ctx.fillText(label, lx, 16);
      }
      ctx.fillStyle = '#0071e3';
      ctx.fillRect(Math.round(playX), 0, 2, H);
    }

    function laneTime(ev, canvas, total) {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || total <= 0) return 0;
      return Math.max(0, Math.min(total, ((ev.clientX - rect.left) / rect.width) * total));
    }

    // Which effect bar (and which part of it: start / end grip, body) is under the pointer
    function hitBar(ev, i) {
      const l = laneEls[i];
      if (!l || engine.isAbOriginal()) return null;
      const rect = l.canvas.getBoundingClientRect();
      const y = ev.clientY - rect.top;
      if (y < CLIP_H) return null;
      const k = Math.floor((y - CLIP_H) / BAR_H);
      const bars = laneBars(i);
      const tl = engine.getTimeline();
      const vt = tl && tl.voices ? tl.voices[i] : null;
      if (k < 0 || k >= bars.length || !vt || !(tl.total > 0)) return null;
      const sp = barSpan(i, bars[k], vt);
      const x = ev.clientX - rect.left;
      const x0 = (sp.t0 / tl.total) * rect.width;
      const x1 = (sp.t1 / tl.total) * rect.width;
      let part = 'none';
      if (Math.abs(x - x0) <= 7) part = 'start';
      else if (Math.abs(x - x1) <= 7) part = 'end';
      else if (x > x0 && x < x1) part = 'body';
      return { bar: bars[k], part: part };
    }

    // Which clip of voice i (and which part: start / end edge, body) is under the pointer, or null
    function hitClip(ev, i) {
      const l = laneEls[i];
      if (!l || engine.isAbOriginal()) return null;
      const rect = l.canvas.getBoundingClientRect();
      const y = ev.clientY - rect.top;
      const tl = engine.getTimeline();
      const vt = tl && tl.voices ? tl.voices[i] : null;
      const info = engine.getVoice(i);
      if (y >= CLIP_H || !vt || !info || !info.clips || !(tl.total > 0)) return null;
      const x = ev.clientX - rect.left;
      const xs = function (t) { return (t / tl.total) * rect.width; };
      let best = null;
      for (let k = info.clips.length - 1; k >= 0; k--) {
        const c = info.clips[k];
        const x0 = xs(vt.voiceStart + c.rel);
        const x1 = Math.max(x0 + 3, xs(vt.voiceStart + c.rel + c.oB - c.oA));
        if (x < x0 - 6 || x > x1 + 6) continue;
        const part = Math.abs(x - x0) <= 6 ? 'start' : (Math.abs(x - x1) <= 6 ? 'end' : (x > x0 && x < x1 ? 'body' : null));
        if (!part) continue;
        // an edge wins over a body (two clips next to each other: the edge under the pointer)
        if (!best || (part !== 'body' && best.part === 'body')) best = { k: k, part: part };
      }
      return best;
    }

    function hoverCursor(ev, i) {
      const hc = hitClip(ev, i);
      if (hc && hc.part !== 'body') return 'ew-resize';
      const hit = hitBar(ev, i);
      if (hit) {
        if (hit.part === 'start' || hit.part === 'end') return 'ew-resize';
        if (hit.part === 'body') return hit.bar.range ? 'grab' : 'pointer';
        return 'default';
      }
      const tl = engine.getTimeline();
      const vt = tl && tl.voices ? tl.voices[i] : null;
      const t = laneTime(ev, laneEls[i].canvas, tl ? tl.total : 0);
      const over = Boolean(vt) && !engine.isAbOriginal() && t >= vt.startStingerOffset - 0.05 && t <= vt.blockEnd + 0.05;
      return over ? 'grab' : 'pointer';
    }

    function onLanePointerDown(ev, i) {
      if (ev.button !== undefined && ev.button !== 0) return;
      const l = laneEls[i];
      const tl = engine.getTimeline();
      const total = tl && tl.total > 0 ? tl.total : 0;
      const width = l.canvas.getBoundingClientRect().width;
      const hit = hitBar(ev, i);
      selectVoice(i);
      if (hit) {
        if (hit.part !== 'none') {
          const info = engine.getVoice(i) || {};
          const dur = info.duration || 0;
          const r = hit.bar.range || { from: 0, to: dur };
          pointer = {
            index: i, mode: 'bar', layer: hit.bar.id, part: hit.part, whole: !hit.bar.range, moved: false,
            startX: ev.clientX, from0: r.from, to0: r.to, dur: dur, scale: total, width: width,
            sec0: engine.timelineToVoice(i, laneTime(ev, l.canvas, total)),
          };
        }
        try { l.canvas.setPointerCapture(ev.pointerId); } catch (_) {}
        ev.preventDefault();
        return;
      }
      const t = laneTime(ev, l.canvas, total);
      const vt = tl && tl.voices ? tl.voices[i] : null;
      const info = engine.getVoice(i);
      // A clip: select it; drag its ends to trim it, or (once the voice is edited into clips) its body to move it
      const hc = hitClip(ev, i);
      clipSel = hc ? { voice: i, k: hc.k } : null;
      if (hc && (hc.part !== 'body' || info.edited)) {
        pointer = {
          index: i, mode: 'clip-' + hc.part, k: hc.k, t: t, moved: false, startX: ev.clientX, scale: total, width: width,
          id: ev.pointerId, at0: info.clips[hc.k].at,
        };
        try { l.canvas.setPointerCapture(ev.pointerId); } catch (_) {}
        ev.preventDefault();
        renderClipTools();
        drawTimeline();
        return;
      }
      renderClipTools();
      const onClip = Boolean(vt) && !engine.isAbOriginal() && t >= vt.startStingerOffset - 0.05 && t <= vt.blockEnd + 0.05;
      pointer = {
        index: i, mode: 'clip', t: t, onClip: onClip, moved: false, startX: ev.clientX,
        startAt: info ? info.at : 0, scale: total, width: width, id: ev.pointerId,
      };
      // Capture so the release always comes back here, even outside the lane
      try { l.canvas.setPointerCapture(ev.pointerId); } catch (_) {}
      ev.preventDefault();
    }

    function onLanePointerMove(ev) {
      if (!pointer || pointer.width <= 0) return;
      const dx = ev.clientX - pointer.startX;
      if (!pointer.moved && Math.abs(dx) < 3) return;
      if (pointer.mode === 'bar') {
        const snap = function (x) { return Math.round(x * 20) / 20; };
        const sec = engine.timelineToVoice(pointer.index, laneTime(ev, ev.currentTarget, pointer.scale));
        let from = pointer.from0;
        let to = pointer.to0;
        if (pointer.part === 'start') {
          from = Math.max(0, Math.min(pointer.to0 - 0.1, snap(sec)));
        } else if (pointer.part === 'end') {
          to = Math.min(pointer.dur, Math.max(pointer.from0 + 0.1, snap(sec)));
        } else if (!pointer.whole) {
          const len = pointer.to0 - pointer.from0;
          from = Math.max(0, Math.min(pointer.dur - len, snap(pointer.from0 + sec - pointer.sec0)));
          to = from + len;
        } else {
          return;
        }
        pointer.moved = true;
        ev.currentTarget.style.cursor = pointer.part === 'body' ? 'grabbing' : 'ew-resize';
        barDrag = { index: pointer.index, layer: pointer.layer, from: from, to: to, scale: pointer.scale };
        drawTimeline();
        return;
      }
      if (pointer.mode && pointer.mode.indexOf('clip-') === 0) {
        pointer.moved = true;
        let list;
        if (pointer.mode === 'clip-body') {
          ev.currentTarget.style.cursor = 'grabbing';
          list = engine.getClips(pointer.index);
          list[pointer.k].at = Math.max(0, Math.round((pointer.at0 + (dx / pointer.width) * pointer.scale) * 100) / 100);
        } else {
          ev.currentTarget.style.cursor = 'ew-resize';
          list = engine.trimClips(pointer.index, pointer.k, pointer.mode === 'clip-start' ? 'start' : 'end', laneTime(ev, ev.currentTarget, pointer.scale));
        }
        if (list) clipDrag = { index: pointer.index, k: pointer.k, list: list, layout: engine.previewClips(pointer.index, list) };
        drawTimeline();
        return;
      }
      if (!pointer.onClip) return;
      pointer.moved = true;
      ev.currentTarget.style.cursor = 'grabbing';
      const at = Math.max(0, Math.min(600, Math.round((pointer.startAt + (dx / pointer.width) * pointer.scale) * 100) / 100));
      dragState = { index: pointer.index, at: at, scale: pointer.scale };
      elVoiceStartVal.textContent = at.toFixed(2) + ' s';
      drawTimeline();
    }

    function onLanePointerUp() {
      const p = pointer;
      pointer = null;
      if (!p) return;
      if (p.mode === 'bar') {
        const d = barDrag;
        barDrag = null;
        if (p.moved && d) {
          const whole = d.from <= 0.001 && d.to >= p.dur - 0.001;
          setLayerRange(p.layer, whole ? null : { from: d.from, to: d.to });
        } else {
          showTab(p.layer); // a click on a bar opens that layer's settings
        }
        drawTimeline();
        return;
      }
      if (p.mode && p.mode.indexOf('clip-') === 0) {
        const d = clipDrag;
        clipDrag = null;
        if (p.moved && d) {
          applyClips(p.index, d.list, d.list[p.k]);
        } else {
          engine.seek(p.t);
          drawTimeline();
        }
        return;
      }
      if (p.moved && dragState) {
        const at = dragState.at;
        dragState = null;
        setVoiceStart(p.index, at);
        return;
      }
      dragState = null;
      engine.seek(p.t);
      drawTimeline();
    }

    // ------------------------------------------------------------------------------------------
    // Clips: split at the playhead, copy / cut / paste, delete, and what the drags apply. Each edit is one undo step;
    // a clip stays selected where it went. A copied clip pastes back into its own voice (its recording).
    // ------------------------------------------------------------------------------------------
    async function applyClips(i, list, keep) {
      if (exporting) {
        setStatus('Wait for the export to finish, then edit the clips.');
        return false;
      }
      const ok = await engine.setClips(i, list);
      if (!ok) return false;
      // one undo step each (noteChange alone joins changes within 0.4 s, which suits slider drags)
      noteChange();
      if (commitTimer) commitChange();
      clipSel = null;
      if (keep) {
        const now = engine.getClips(i);
        for (let k = 0; k < now.length; k++) {
          if (Math.abs(now[k].from - keep.from) < 1e-6 && Math.abs(now[k].to - keep.to) < 1e-6 && Math.abs(now[k].at - keep.at) < 0.006) clipSel = { voice: i, k: k };
        }
      }
      renderTimeline();
      renderExportSummary();
      if (i === activeVoice) syncSourcePane();
      return true;
    }

    // The selected clip, if it is still there
    function selectedClip() {
      if (!clipSel) return null;
      const list = engine.getClips(clipSel.voice);
      return list[clipSel.k] ? { voice: clipSel.voice, k: clipSel.k, clip: list[clipSel.k], list: list } : null;
    }

    async function splitAtPlayhead() {
      const i = activeVoice;
      const list = engine.splitClips(i, engine.getCurrentTime());
      if (!list) {
        setStatus('Put the playhead on ' + voiceStates[i].name + "'s clip (not at its very edge) to split it there");
        return false;
      }
      // the part after the playhead stays selected
      const at = engine.getCurrentTime();
      let second = null;
      for (let k = 0; k < list.length; k++) {
        const vt = engine.getTimeline().voices[i];
        if (vt && Math.abs(vt.voiceStart + list[k].at - engine.getVoice(i).at - at) < 0.006) second = list[k];
      }
      const ok = await applyClips(i, list, second);
      if (ok) setStatus('Split ' + voiceStates[i].name + ' at ' + formatTime(at));
      return ok;
    }

    async function deleteClip() {
      const s = selectedClip();
      if (!s) {
        setStatus('Click a clip first');
        return false;
      }
      if (s.list.length <= 1) {
        setStatus("That is the voice's only clip. To take the whole voice out, remove the voice.");
        return false;
      }
      s.list.splice(s.k, 1);
      const ok = await applyClips(s.voice, s.list, null);
      if (ok) setStatus('Deleted a clip of ' + voiceStates[s.voice].name);
      return ok;
    }

    function copyClip(cut) {
      const s = selectedClip();
      if (!s) {
        setStatus('Click a clip first');
        return false;
      }
      if (cut && s.list.length <= 1) {
        setStatus("That is the voice's only clip: copy it instead (Ctrl+C), or remove the voice.");
        return false;
      }
      const info = engine.getVoice(s.voice);
      clipBoard = { voice: s.voice, version: info.version, from: s.clip.from, to: s.clip.to };
      renderClipTools();
      setStatus((cut ? 'Cut' : 'Copied') + ' a clip of ' + voiceStates[s.voice].name + '. Ctrl+V pastes it at the playhead.');
      if (cut) {
        s.list.splice(s.k, 1);
        applyClips(s.voice, s.list, null);
      }
      return true;
    }

    async function pasteClip() {
      if (!clipBoard) {
        setStatus('Copy a clip first: click it, then Ctrl+C');
        return false;
      }
      const i = clipBoard.voice;
      const info = engine.getVoice(i);
      const vt = engine.getTimeline().voices[i];
      if (!info || info.version !== clipBoard.version || !vt) {
        clipBoard = null;
        renderClipTools();
        setStatus("The copied clip's voice has a new recording now: copy the clip again");
        return false;
      }
      // its audio starts at the playhead
      const at = Math.max(0, info.at + engine.getCurrentTime() - vt.voiceStart);
      const clip = { from: clipBoard.from, to: clipBoard.to, at: at };
      const list = engine.getClips(i);
      list.push(clip);
      const ok = await applyClips(i, list, clip);
      if (ok) setStatus('Pasted the clip into ' + voiceStates[i].name + ' at ' + formatTime(engine.getCurrentTime()) + (i !== activeVoice ? ' (a clip goes back into its own voice)' : ''));
      return ok;
    }

    async function resetClips() {
      const i = activeVoice;
      const ok = await engine.setClips(i, null);
      if (!ok) return;
      noteChange();
      if (commitTimer) commitChange();
      clipSel = null;
      renderTimeline();
      renderExportSummary();
      syncSourcePane();
      setStatus(voiceStates[i].name + ' is one clip again');
    }

    function renderClipTools() {
      if (clipSel && !selectedClip()) clipSel = null;
      const info = engine.getVoice(activeVoice);
      elClipSplit.disabled = !info || !info.hasAudio;
      elClipCopy.disabled = !clipSel;
      elClipDelete.disabled = !clipSel;
      elClipPaste.disabled = !clipBoard;
    }

    function startPlayheadLoop() {
      function frame() {
        if (!engine.isPlaying()) {
          playheadRaf = null;
          return;
        }
        const tl = engine.getTimeline();
        elTransportTime.textContent = formatTime(engine.getCurrentTime()) + ' / ' + formatTime(tl.total);
        drawTimeline();
        if (aiUi) aiUi.highlight();
        playheadRaf = requestAnimationFrame(frame);
      }
      playheadRaf = requestAnimationFrame(frame);
    }

    // Source tab settings of the selected voice: name, start on the timeline, mute
    function renderVoicePanel() {
      const v = voiceStates[activeVoice];
      const info = engine.getVoice(activeVoice) || { at: 0, muted: false };
      if (document.activeElement !== elVoiceName) elVoiceName.value = v.name;
      const tl = engine.getTimeline();
      const max = Math.max(30, Math.ceil((tl && tl.total ? tl.total : 0) + 5), Math.ceil(info.at + 5));
      elVoiceStart.max = String(max);
      if (document.activeElement !== elVoiceStart) elVoiceStart.value = String(info.at);
      setFill(elVoiceStart);
      elVoiceStartVal.textContent = info.at.toFixed(2) + ' s';
      elVoiceMute.checked = Boolean(info.muted);
    }

    // Output tab: download each voice on its own
    function renderVoiceExports() {
      if (!elVoiceExportList) return;
      elVoiceExportList.innerHTML = '';
      const fmt = engine.params.format === 'wav' ? 'WAV' : 'MP3';
      let any = false;
      for (let i = 0; i < voiceStates.length; i++) {
        const v = voiceStates[i];
        const info = engine.getVoice(i) || {};
        const row = el('div', 've-row');
        row.style.setProperty('--vc', v.color);
        row.appendChild(el('span', 've-dot'));
        const txt = el('span', 've-name');
        txt.appendChild(el('b', null, v.name));
        const len = info.processed && info.processed.length ? formatTime(info.processed.length / engine.SR) : '';
        txt.appendChild(el('small', null, info.hasAudio ? voiceSummary(i) + (len ? ' · ' + len : '') : 'No audio yet'));
        row.appendChild(txt);
        const b = el('button', 'btn btn-sm');
        b.type = 'button';
        b.dataset.voice = String(i);
        b.appendChild(icon('download'));
        b.appendChild(el('span', null, fmt));
        b.title = 'Download ' + v.name + ' on its own';
        b.disabled = exporting || !info.hasAudio;
        b.addEventListener('click', function () { triggerDownload({ voice: i }).catch(function () {}); });
        row.appendChild(b);
        elVoiceExportList.appendChild(row);
        if (info.hasAudio) any = true;
      }
      elBtnExportAll.disabled = exporting || !any;
    }

    function updateTransportUI(st) {
      elIconPlay.querySelector('use').setAttribute('href', st.isPlaying ? '#i-pause' : '#i-play');
      elLabelPlay.textContent = st.isPlaying ? 'Pause' : 'Play';
      elBtnPlay.setAttribute('aria-label', st.isPlaying ? 'Pause' : 'Play');
      const abButtons = elAbGroup.querySelectorAll('button');
      for (let i = 0; i < abButtons.length; i++) {
        const on = (abButtons[i].dataset.ab === 'original') === Boolean(st.abOriginal);
        abButtons[i].classList.toggle('on', on);
        abButtons[i].setAttribute('aria-pressed', on ? 'true' : 'false');
      }
      elBtnLoop.setAttribute('aria-pressed', st.isLooping ? 'true' : 'false');
      elTransportTime.textContent = formatTime(st.currentTime) + ' / ' + formatTime(st.duration);
      elRuler.setAttribute('aria-valuemax', String(Math.round((st.duration || 0) * 10) / 10));
      elRuler.setAttribute('aria-valuenow', String(Math.round((st.currentTime || 0) * 10) / 10));
      elRuler.setAttribute('aria-valuetext', formatTime(st.currentTime) + ' of ' + formatTime(st.duration));
    }

    async function refreshMicrophoneList() {
      const mics = await VFX.Recorder.listMicrophones();
      const prev = elMicSelect.value;
      elMicSelect.innerHTML = '<option value="default">Default microphone</option>';
      for (let i = 0; i < mics.length; i++) {
        if (!mics[i].deviceId || mics[i].deviceId === 'default') continue;
        const opt = document.createElement('option');
        opt.value = mics[i].deviceId;
        opt.textContent = mics[i].label;
        elMicSelect.appendChild(opt);
      }
      if (prev) elMicSelect.value = prev;
    }

    // ------------------------------------------------------------------------------------------
    // Export
    // ------------------------------------------------------------------------------------------
    function renderExportLabels() {
      const fmt = engine.params.format === 'wav' ? 'WAV' : 'MP3';
      elLabelExport.textContent = 'Export ' + fmt;
      elLabelExportCard.textContent = 'Export ' + fmt;
    }

    function renderExportSummary() {
      if (!elExportSummary) return;
      const tl = engine.getTimeline();
      const dur = tl && tl.total > 0 ? tl.total : 0;
      if (!dur) {
        elExportSummary.textContent = '';
        return;
      }
      const ch = engine.params.channels === 'mono' ? 1 : 2;
      const rate = Number(engine.params.sampleRate) || engine.SR;
      const bytesPer = Number(engine.params.wavBits) === 24 ? 3 : 2;
      const bytes = engine.params.format === 'wav' ? dur * rate * bytesPer * ch : (dur * Number(engine.params.bitrate) * 1000) / 8;
      const size = bytes >= 1048576 ? (bytes / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(bytes / 1024)) + ' KB';
      elExportSummary.textContent = formatTime(dur) + ' long · about ' + size;
    }

    // The loudness readout under the Loudness setting
    function fmtDb(x) {
      return (x > 0 ? '+' : x < 0 ? '\u2212' : '') + Math.abs(x).toFixed(1);
    }
    function renderLoudness(info) {
      if (!elLoudInfo) return;
      info = info || engine.getLoudness();
      const parts = [];
      if (info.target === 'off') {
        parts.push('The export is as loud as the mix; a limiter keeps its peaks under \u22121 dBTP.');
      } else if (info.measured && info.upToDate) {
        const m = info.measured;
        parts.push('Mix: <b>' + (Number.isFinite(m.lufs) ? fmtDb(m.lufs) + ' LUFS' : 'silent') + '</b>, loudest peak ' + fmtDb(m.tpDb) + ' dBTP.');
        if (info.target === 'peak') parts.push('Exported ' + fmtDb(info.gainDb) + ' dB louder (peak at \u22121 dB).');
        else if (info.reached) parts.push('Exported ' + fmtDb(info.gainDb) + ' dB, at <b>' + fmtDb(info.target) + ' LUFS</b>; the preview plays at that level.');
        else parts.push('Exported ' + fmtDb(info.gainDb) + ' dB: its peaks are too loud to reach ' + fmtDb(info.target) + ' LUFS without squashing it.');
      } else if (info.tooLong) {
        parts.push('Long mix: its loudness is measured when you export.');
      } else if (engine.getTimeline().total > 0) {
        parts.push('Measuring the loudness\u2026');
      }
      elLoudInfo.innerHTML = '';
      // Built from text only (no user strings), so innerHTML of the two <b> tags is safe
      elLoudInfo.insertAdjacentHTML('beforeend', parts.join(' '));
    }

    // Export controls from the engine's values (after a session or preset sets them)
    function syncExportControls() {
      const p = engine.params;
      elExportFormat.value = p.format;
      elExportBitrate.value = String(p.bitrate);
      elExportBitrate.disabled = p.format === 'wav';
      elExportChannels.value = p.channels;
      elExportLoudness.value = String(p.loudness);
      elExportRate.value = String(p.sampleRate || 44100);
      elExportBits.value = String(p.wavBits || 16);
      elExportBits.disabled = p.format !== 'wav';
      renderExportLabels();
      renderLoudness();
    }

    let progressTimer = null;

    // The export file name follows the session's name until you type one yourself
    let fileNameTyped = false;
    function fileSlug(name) {
      return String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
    }
    function followSessionName(name) {
      if (!fileNameTyped) elExportFilename.value = fileSlug(name) || 'voice-fx-mix';
    }
    elExportFilename.addEventListener('input', function () {
      const v = elExportFilename.value.trim();
      fileNameTyped = v !== '' && v !== fileSlug(sessionName) && v !== 'voice-fx-mix';
    });

    function exportBaseName() {
      const base = (elExportFilename.value || 'voice-fx-mix').trim().replace(/[^a-zA-Z0-9._-]+/g, '_') || 'voice-fx-mix';
      return base.replace(/\.(mp3|wav|zip)$/i, '');
    }

    // "voice-fx-mix.mp3" for the mix, "voice-fx-mix-voice-2.mp3" for one voice
    function exportFileName(voiceIndex, format) {
      if (typeof voiceIndex !== 'number') return exportBaseName() + '.' + format;
      const slug = voiceStates[voiceIndex].name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || ('voice-' + (voiceIndex + 1));
      return exportBaseName() + '-' + slug + '.' + format;
    }

    function saveBlob(blob, fileName) {
      if (!blob || typeof URL === 'undefined') return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    }

    // ------------------------------------------------------------------------------------------
    // Save to: the browser's download folder, or a folder picked here (Chrome / Edge), for exports, zips, session
    // files and shared presets. The folder is remembered (PrefStore); the browser may ask again for permission to
    // write in it at the next save. If saving there fails, the file is downloaded as before and the status says so.
    // ------------------------------------------------------------------------------------------
    let saveFolder = null; // FileSystemDirectoryHandle, or null: the browser's download folder
    function canPickFolder() {
      return typeof window.showDirectoryPicker === 'function';
    }
    function renderSaveFolder() {
      elFolderName.textContent = saveFolder ? saveFolder.name : 'Your browser\'s download folder';
      elFolderName.classList.toggle('picked', Boolean(saveFolder));
      elFolderName.title = saveFolder
        ? 'Exports, zips and session files are saved in "' + saveFolder.name + '"'
        : (canPickFolder() ? 'Or choose a folder to save in' : 'Change it in your browser\'s download settings');
      elFolderPick.hidden = !canPickFolder();
      elFolderPick.textContent = saveFolder ? 'Change…' : 'Choose folder…';
      elFolderReset.hidden = !saveFolder;
    }

    // The picked folder with permission to write in it (asked for now, while the click that saves still counts), or
    // null: download
    async function saveFolderReady() {
      if (!saveFolder) return null;
      try {
        if (await folderPermission(saveFolder, true) === 'granted') return saveFolder;
      } catch (_) {}
      setStatus('No permission to save in "' + saveFolder.name + '": the file goes to your downloads');
      return null;
    }

    // Saves a file in `folder` (from saveFolderReady) or, without one or when that fails, downloads it. Resolves with
    // the folder's name, or null when the browser downloaded it.
    async function saveFile(blob, fileName, folder) {
      if (folder && blob) {
        try {
          await writeToFolder(folder, fileName, blob);
          return folder.name;
        } catch (err) {
          reportProblem('Could not save ' + fileName + ' in "' + folder.name + '" (' + errText(err) + '), so it was downloaded.', err);
        }
      }
      saveBlob(blob, fileName);
      return null;
    }
    function savedText(fileName, savedIn) {
      return savedIn ? 'Saved ' + fileName + ' in "' + savedIn + '"' : 'Downloaded ' + fileName;
    }

    function setExporting(on) {
      exporting = on;
      elBtnExport.disabled = on;
      elBtnExportCard.disabled = on;
      renderTimeline();
    }

    // Export progress shows in the top card and next to the Output tab's button, with Cancel
    const elInline = $('export-inline');
    const elInlineFill = $('export-inline-fill');
    const elInlineText = $('export-inline-text');
    let exportCancel = null;     // { cancelled } of the export that runs
    function showProgress(prog, label) {
      elProgressFill.style.width = Math.round(prog * 100) + '%';
      elInlineFill.style.width = Math.round(prog * 100) + '%';
      if (label) {
        elProgressText.textContent = label;
        elInlineText.textContent = label;
      }
      elInline.classList.add('visible');
    }
    function setCancelShown(on) {
      Array.prototype.forEach.call(document.querySelectorAll('.export-cancel'), function (b) { b.hidden = !on; });
    }
    function hideProgressSoon() {
      progressTimer = setTimeout(function () {
        elProgressWrap.classList.remove('visible');
        elInline.classList.remove('visible');
      }, 6000);
    }
    Array.prototype.forEach.call(document.querySelectorAll('.export-cancel'), function (b) {
      b.addEventListener('click', function () {
        if (exportCancel) exportCancel.cancelled = true;
        setCancelShown(false);
        showProgress(0, 'Cancelling...');
      });
    });
    function cancelledError() {
      const e = new Error('Export cancelled');
      e.name = 'AbortError';
      return e;
    }

    // opts.voice = index: that voice on its own; otherwise the whole mix
    async function triggerDownload(opts) {
      opts = opts || {};
      const voice = typeof opts.voice === 'number' ? opts.voice : undefined;
      const what = voice === undefined ? '' : voiceStates[voice].name + ': ';
      setExporting(true);
      clearTimeout(progressTimer);
      elProgressWrap.classList.add('visible');
      showProgress(0.05, what + 'Starting export...');
      const job = { cancelled: false };
      exportCancel = job;
      setCancelShown(true);
      try {
        const folder = await saveFolderReady();
        const res = await engine.exportAudio(function (prog, label) {
          if (job.cancelled) return;
          showProgress(prog, label ? what + label : '');
        }, { voice: voice, cancelled: function () { return job.cancelled; } });
        if (job.cancelled) throw cancelledError();
        const fileName = exportFileName(voice, res.format);
        res.fileName = fileName;
        res.savedIn = await saveFile(res.blob, fileName, folder);
        const ld = res.loudness;
        const at = ld && Number.isFinite(ld.lufs) ? ' at ' + ld.lufs.toFixed(1) + ' LUFS, peak ' + ld.truePeakDb.toFixed(1) + ' dBTP' : '';
        showProgress(1, savedText(fileName, res.savedIn) + ' (' + Math.round(res.bytes.byteLength / 1024) + ' KB' + at + ')');
        hideProgressSoon();
        return res;
      } catch (err) {
        if (err && err.name === 'AbortError') {
          showProgress(0, 'Export cancelled');
          hideProgressSoon();
          throw err;
        }
        elProgressText.textContent = 'Export error: ' + errText(err);
        elInlineText.textContent = 'Export error: ' + errText(err);
        reportProblem('The export failed: ' + errText(err), err, { label: 'Try again', run: function () { triggerDownload(opts).catch(function () {}); } });
        throw err;
      } finally {
        if (exportCancel === job) exportCancel = null;
        setCancelShown(false);
        setExporting(false);
      }
    }

    // One .zip: the whole mix plus every voice that has audio, each as its own file
    async function downloadAllFiles() {
      setExporting(true);
      clearTimeout(progressTimer);
      elProgressWrap.classList.add('visible');
      const job = { cancelled: false };
      exportCancel = job;
      setCancelShown(true);
      try {
        const folder = await saveFolderReady();
        const jobs = [{ voice: undefined, label: 'Mix' }];
        for (let i = 0; i < voiceStates.length; i++) {
          const info = engine.getVoice(i);
          if (info && info.hasAudio) jobs.push({ voice: i, label: voiceStates[i].name });
        }
        const files = [];
        for (let j = 0; j < jobs.length; j++) {
          const part = jobs[j];
          const res = await engine.exportAudio(function (prog, label) {
            if (job.cancelled) return;
            showProgress((j + prog) / jobs.length, part.label + ' (' + (j + 1) + ' of ' + jobs.length + '): ' + (label || ''));
          }, { voice: part.voice, cancelled: function () { return job.cancelled; } });
          if (job.cancelled) throw cancelledError();
          files.push({ name: exportFileName(part.voice, res.format), bytes: res.bytes });
        }
        const zip = makeZip(files);
        const fileName = exportBaseName() + '.zip';
        const result = { fileName: fileName, bytes: zip, files: files.map(function (f) { return f.name; }) };
        result.savedIn = await saveFile(typeof Blob !== 'undefined' ? new Blob([zip], { type: 'application/zip' }) : null, fileName, folder);
        showProgress(1, savedText(fileName, result.savedIn) + ' (' + files.length + ' files, ' + Math.round(zip.byteLength / 1024) + ' KB)');
        hideProgressSoon();
        return result;
      } catch (err) {
        if (err && err.name === 'AbortError') {
          showProgress(0, 'Export cancelled');
          hideProgressSoon();
          throw err;
        }
        elProgressText.textContent = 'Export error: ' + errText(err);
        reportProblem('The export failed: ' + errText(err), err, { label: 'Try again', run: function () { downloadAllFiles().catch(function () {}); } });
        throw err;
      } finally {
        if (exportCancel === job) exportCancel = null;
        setCancelShown(false);
        setExporting(false);
      }
    }

    // ------------------------------------------------------------------------------------------
    // Diagnostics ("Copy details"): what a support person needs, with no recordings and no file names
    // ------------------------------------------------------------------------------------------
    function diagnosticsText() {
      const tl = engine.getTimeline();
      const lines = [
        'Voice FX Studio ' + (VFX.APP_VERSION || '') + ' (' + (VFX.Library && VFX.Library.isFull() ? 'Full' : 'Lite') + ' edition)',
        'Time: ' + new Date().toISOString(),
        'Browser: ' + (typeof navigator !== 'undefined' ? navigator.userAgent : ''),
        'Voices: ' + voiceStates.map(function (v, i) {
          const info = engine.getVoice(i) || {};
          return '#' + (i + 1) + ' ' + (info.hasAudio ? info.duration.toFixed(1) + ' s' : 'no audio') + (v.place ? ', own place' : '') +
            (VFX.rangedLayers({ slots: v.slots, ranges: v.ranges }).length ? ', part-time layers' : '');
        }).join('; '),
        'Mix: ' + (tl && tl.total ? tl.total.toFixed(1) + ' s' : '0 s') + ', playing: ' + engine.isPlaying(),
        '',
        'Problems:',
      ];
      errorLog.slice(-8).forEach(function (e) {
        lines.push(e.at + '  ' + e.text);
        if (e.error && e.error !== e.text) lines.push('  ' + e.error);
        if (e.stack) lines.push(e.stack.split('\n').map(function (l) { return '    ' + l.trim(); }).join('\n'));
      });
      lines.push('', 'Recent messages:');
      statusLog.slice(-15).forEach(function (m) { lines.push('  ' + m); });
      return lines.join('\n');
    }

    async function copyText(text) {
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(text);
          return true;
        }
      } catch (_) {}
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        return ok;
      } catch (_) {
        return false;
      }
    }

    async function copyDiagnostics() {
      const ok = await copyText(diagnosticsText());
      setStatus(ok ? 'Copied the details: paste them into your message to support.' : 'Could not copy the details in this browser.');
    }

    // Anything that slips through: shown, not silent (the browser console still logs it as well)
    window.addEventListener('error', function (ev) {
      if (!ev || (ev.target && ev.target !== window)) return; // a failed <img> / <script> load
      reportProblem('Something went wrong: ' + errText(ev.error || ev.message), ev.error || ev.message);
    });
    window.addEventListener('unhandledrejection', function (ev) {
      const reason = ev ? ev.reason : null;
      if (reason && reason.superseded) {
        ev.preventDefault();
        return;
      }
      reportProblem('Something went wrong: ' + errText(reason), reason);
    });

    // ------------------------------------------------------------------------------------------
    // Events
    // ------------------------------------------------------------------------------------------
    elRecordBtn.addEventListener('click', function () {
      if (recorder.isRecording()) {
        recorder.stop();
      } else {
        engine.stop();
        recorder.start({
          maxSeconds: VOICE_MAX_SEC,
          deviceId: elMicSelect.value,
          noiseSuppression: elChkNs.checked,
          echoCancellation: elChkEc.checked,
          autoGainControl: elChkAgc.checked,
        }).catch(function () {});
      }
    });

    elRefreshMics.addEventListener('click', refreshMicrophoneList);

    // Every voice gets its own sample speaker (higher, deeper, other syllables)
    elBtnDemoVoice.addEventListener('click', async function () {
      if (recorder.isRecording() || recorder.isStarting()) {
        setStatus('Stop the recording first, then load the sample voice.');
        return;
      }
      const demo = VFX.Recorder.generateDemoVoice(engine.SR, activeVoice);
      await loadAudioSamples(demo, activeVoice > 0 ? 'Sample voice ' + (activeVoice + 1) : 'Sample voice');
    });

    elBtnImport.addEventListener('click', function () {
      elFileInput.click();
    });

    async function importFile(file) {
      if (!file) return;
      if (recorder.isRecording() || recorder.isStarting()) {
        setStatus('Stop the recording first, then import ' + file.name + '.');
        return;
      }
      if (file.size > IMPORT_MAX_BYTES) {
        reportProblem(file.name + ' is too big to import (' + Math.round(file.size / 1048576) + ' MB; up to ' + Math.round(IMPORT_MAX_BYTES / 1048576) + ' MB). Cut it into parts in an audio editor first.', null, null);
        return;
      }
      showTab('source');
      try {
        setStatus('Decoding ' + file.name + '...');
        let mono = await VFX.Recorder.decodeFile(file);
        const note = mono.vfxNote || '';
        let cut = '';
        if (mono.length > VOICE_MAX_SEC * engine.SR) {
          const minutes = Math.round(mono.length / engine.SR / 60);
          mono = mono.slice(0, VOICE_MAX_SEC * engine.SR);
          cut = 'Imported the first ' + Math.round(VOICE_MAX_SEC / 60) + ' minutes of ' + file.name + ' (it is ' + minutes + ' minutes long; one voice can be up to ' + Math.round(VOICE_MAX_SEC / 60) + ').';
        }
        await loadAudioSamples(mono, file.name);
        if (cut) showToast(cut, null, { ms: 14000 });
        if (note) setStatus(note);
        warnIfLongProject();
      } catch (err) {
        reportProblem('Could not import ' + file.name + '. ' + errText(err), err);
      }
    }

    // All voices together past an hour: memory use gets high on most computers
    let warnedLong = false;
    function warnIfLongProject() {
      let total = 0;
      for (let i = 0; i < voiceStates.length; i++) {
        const info = engine.getVoice(i);
        if (info && info.hasAudio) total += info.duration;
      }
      if (total > PROJECT_WARN_SEC && !warnedLong) {
        warnedLong = true;
        showToast('This project has over ' + Math.round(PROJECT_WARN_SEC / 60) + ' minutes of recordings. It needs a lot of memory: save it as a file now and then, and close other tabs if the browser slows down.', null, { ms: 16000 });
      }
    }

    // A file dropped on the window: a session or presets file opens as one, anything else is audio
    const SESSION_FILE_MAX = 1024 * 1024 * 1024;
    async function openDroppedFile(file) {
      if (!file) return;
      const name = String(file.name || '').toLowerCase();
      try {
        if (/\.vfxsession$/.test(name)) {
          if (file.size > SESSION_FILE_MAX) {
            setStatus('This session file is too big to open (over 1 GB).');
            return;
          }
          await openSessionText(await file.text(), true);
          return;
        }
        if (/\.json$/.test(name)) {
          if (file.size > PRESET_FILE_MAX) {
            setStatus('This file is too big to be a presets file');
            return;
          }
          const text = await file.text();
          let kind = '';
          try {
            const d = JSON.parse(text);
            kind = d && d.kind;
          } catch (_) {}
          if (kind === 'voice-fx-session') await openSessionText(text, true);
          else await importPresetsText(text);
          return;
        }
      } catch (err) {
        setStatus('Could not open ' + file.name + ': ' + (err && err.message ? err.message : err));
        return;
      }
      await importFile(file);
    }

    elFileInput.addEventListener('change', async function () {
      const file = elFileInput.files && elFileInput.files[0];
      await importFile(file);
      elFileInput.value = '';
    });

    // Drop an audio file anywhere on the window
    function hasFiles(ev) {
      const types = ev.dataTransfer && ev.dataTransfer.types;
      return Boolean(types) && Array.prototype.indexOf.call(types, 'Files') !== -1;
    }
    document.addEventListener('dragover', function (ev) {
      if (!hasFiles(ev)) return;
      ev.preventDefault();
      elDropZone.classList.add('dragover');
    });
    document.addEventListener('dragleave', function (ev) {
      if (ev.relatedTarget === null) elDropZone.classList.remove('dragover');
    });
    document.addEventListener('drop', function (ev) {
      if (!hasFiles(ev)) return;
      ev.preventDefault();
      elDropZone.classList.remove('dragover');
      openDroppedFile(ev.dataTransfer.files[0]);
    });

    // Leaving the page while recording / exporting, or with work that is neither saved nor autosaved yet: ask
    window.addEventListener('beforeunload', function (ev) {
      let unsafe = recorder.isRecording() || exporting;
      try {
        unsafe = unsafe || !workIsSafe();
      } catch (_) {}
      if (!unsafe) return;
      if (autosaveTimer) runAutosave();
      ev.preventDefault();
      ev.returnValue = '';
    });

    function onTrimInput() {
      const s = Number(elTrimStart.value) || 0;
      let e = Number(elTrimEnd.value) || 0;
      if (e <= s + 0.05) {
        e = Math.min(Number(elTrimEnd.max) || 1, s + 0.05);
        elTrimEnd.value = e.toFixed(2);
      }
      setFill(elTrimStart);
      setFill(elTrimEnd);
      elTrimStartVal.textContent = s.toFixed(2) + ' s';
      elTrimEndVal.textContent = e.toFixed(2) + ' s';
      engine.setTrim(s, e);
      drawSourceWaveform();
      noteChange();
    }
    elTrimStart.addEventListener('input', onTrimInput);
    elTrimEnd.addEventListener('input', onTrimInput);

    // The trim handles on the waveform drag (a click moves the nearer one there); the sliders below stay for the
    // keyboard. The same path as the sliders: one undo step per drag.
    let trimDrag = null;
    function trimPoint(ev) {
      const raw = engine.getRawAudio();
      const dur = raw && raw.length ? raw.length / engine.SR : 0;
      const r = elSourceWave.getBoundingClientRect();
      if (!dur || r.width <= 0) return null;
      const x = Math.max(0, Math.min(r.width, ev.clientX - r.left));
      const trim = engine.getTrim();
      return {
        t: (x / r.width) * dur,
        x: x,
        sx: (trim.start / dur) * r.width,
        ex: ((trim.end > 0 ? trim.end : dur) / dur) * r.width,
        dur: dur,
      };
    }
    function moveTrim(pt) {
      const s = Number(elTrimStart.value) || 0;
      const e = Number(elTrimEnd.value) || pt.dur;
      if (trimDrag === 'start') elTrimStart.value = Math.max(0, Math.min(pt.t, e - 0.05)).toFixed(2);
      else elTrimEnd.value = Math.min(pt.dur, Math.max(pt.t, s + 0.05)).toFixed(2);
      onTrimInput();
    }
    elSourceWave.addEventListener('pointerdown', function (ev) {
      if (ev.button !== 0) return;
      const pt = trimPoint(ev);
      if (!pt) return;
      trimDrag = Math.abs(pt.x - pt.sx) <= Math.abs(pt.x - pt.ex) ? 'start' : 'end';
      try {
        elSourceWave.setPointerCapture(ev.pointerId);
      } catch (_) {}
      moveTrim(pt);
      ev.preventDefault();
    });
    elSourceWave.addEventListener('pointermove', function (ev) {
      const pt = trimPoint(ev);
      if (!pt) return;
      if (trimDrag) {
        moveTrim(pt);
        return;
      }
      elSourceWave.style.cursor = Math.min(Math.abs(pt.x - pt.sx), Math.abs(pt.x - pt.ex)) <= 10 ? 'ew-resize' : 'pointer';
    });
    elSourceWave.addEventListener('pointerup', function () { trimDrag = null; });
    elSourceWave.addEventListener('pointercancel', function () { trimDrag = null; });

    elPresetSearch.addEventListener('input', function () {
      searchText = elPresetSearch.value;
      renderLibrary();
    });

    // Surprise Me: a random character, plus (each with 50% chance) a random effect, space and background
    // place; with a background place, sometimes an extra sound on top
    function randomFrom(test) {
      const pool = VFX.PRESETS.filter(test);
      return pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
    }
    elBtnSurprise.addEventListener('click', function () {
      const next = VFX.emptyLayers();
      for (let i = 0; i < VFX.LAYERS.length; i++) {
        const id = VFX.LAYERS[i].id;
        if (id !== 'character' && Math.random() < 0.5) continue;
        if (VFX.LAYERS[i].multi) {
          next[id][0] = randomFrom(function (p) { return p.category === 'Backgrounds'; });
          if (Math.random() < 0.5) next[id][1] = randomFrom(function (p) { return p.category === 'Extra Sounds'; });
        } else {
          next[id] = randomFrom(function (p) { return VFX.presetLayer(p) === id; });
        }
      }
      // A layer that got another preset (or none) drops its changes; the voice's level and pan, the master level
      // and the layers that stayed keep theirs (it used to clear every change, the shared place's too)
      const idsOf = function (v) {
        return Array.isArray(v) ? v.map(function (p) { return p ? p.id : ''; }).join(',') : (v ? v.id : '');
      };
      dropTweaks(function (id) {
        const layer = VFX.paramLayer(id);
        return Boolean(layer && VFX.LAYER_MAP[layer] && idsOf(layerSlots[layer]) !== idsOf(next[layer]));
      });
      layerSlots = next;
      mixName = null;
      applyLayers();
      if (TABS.find(function (x) { return x.id === activeTab; }).pane === 'library') renderLibrary();
    });

    elBtnReset.addEventListener('click', async function () {
      if (await resetAll() === false) return;
      undoToast('Every voice is back to its dry recording.');
    });

    // Sessions
    elBtnSaveSession.addEventListener('click', function () { saveSession(elSessionName.value, true); });
    elSessionName.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        saveSession(elSessionName.value, true);
      }
    });
    elBtnSaveSessionFile.addEventListener('click', function () { saveSessionFile(); });
    const elBtnDeleteData = $('btn-delete-data');
    if (elBtnDeleteData) elBtnDeleteData.addEventListener('click', function () { deleteAllLocalData(true); });
    const elBtnNewSession = $('btn-new-session');
    if (elBtnNewSession) elBtnNewSession.addEventListener('click', function () { newSession(); });
    elBtnOpenSessionFile.addEventListener('click', function () { elSessionFileInput.click(); });
    elSessionFileInput.addEventListener('change', async function () {
      const file = elSessionFileInput.files && elSessionFileInput.files[0];
      elSessionFileInput.value = '';
      if (!file) return;
      try {
        if (file.size > SESSION_FILE_MAX) {
          setStatus('This session file is too big to open (over 1 GB).');
          return;
        }
        await openSessionText(await file.text(), true);
      } catch (err) {
        setStatus('Could not open ' + file.name + ': ' + (err && err.message ? err.message : err));
      }
    });

    // Save / Share / Import custom presets
    elBtnSavePreset.addEventListener('click', saveCurrentPreset);
    elCustomName.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        saveCurrentPreset();
      }
    });

    elBtnExportPresets.addEventListener('click', function () {
      const list = loadCustomPresets();
      if (!list.length) {
        setStatus('No saved presets to share yet');
        return;
      }
      const json = JSON.stringify({ version: 1, app: VFX.APP_VERSION, presets: list }, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      saveFolderReady().then(function (folder) { return saveFile(blob, 'voice-fx-presets.json', folder); }).then(function (savedIn) {
        if (savedIn) setStatus(savedText('voice-fx-presets.json', savedIn));
      });
    });

    elBtnImportPresets.addEventListener('click', function () {
      elPresetsFileInput.click();
    });

    // A shared presets file: only valid presets are added (one per name, an imported one replaces a saved
    // one with the same name); nothing is stored when the file is not a presets file
    const PRESET_FILE_MAX = 5 * 1024 * 1024;
    async function importPresetsText(text) {
      let parsed;
      try {
        parsed = VFX.parsePresetsFile(text);
      } catch (err) {
        setStatus(err.message || String(err));
        return 0;
      }
      if (!parsed.presets.length) {
        setStatus('No valid presets in this file' + (parsed.skipped ? ' (' + parsed.skipped + ' skipped)' : ''));
        return 0;
      }
      const replaced = parsed.presets.filter(function (p) {
        return loadCustomPresets().some(function (q) { return q.name === p.name; });
      }).length;
      if (!saveCustomPresets(loadCustomPresets().concat(parsed.presets))) return 0;
      renderCustomPresets();
      setStatus('Imported ' + parsed.presets.length + ' preset' + (parsed.presets.length === 1 ? '' : 's') +
        (replaced ? ' (' + replaced + ' replaced one with the same name)' : '') +
        (parsed.skipped ? '; skipped ' + parsed.skipped + ' that were not valid' : ''));
      return parsed.presets.length;
    }
    async function importPresetsFile(file) {
      if (!file) return 0;
      if (file.size > PRESET_FILE_MAX) {
        setStatus('This file is too big to be a presets file');
        return 0;
      }
      return importPresetsText(await file.text());
    }

    elPresetsFileInput.addEventListener('change', async function () {
      const file = elPresetsFileInput.files && elPresetsFileInput.files[0];
      elPresetsFileInput.value = '';
      try {
        await importPresetsFile(file);
      } catch (err) {
        setStatus('Could not read the presets file: ' + (err && err.message ? err.message : err));
      }
    });

    // Export settings
    function afterExportSetting() {
      renderExportLabels();
      renderExportSummary();
      renderVoiceExports();
      renderTabs();
    }
    elExportFormat.addEventListener('change', function () {
      engine.setParam('format', elExportFormat.value, true);
      elExportBitrate.disabled = elExportFormat.value === 'wav';
      elExportBits.disabled = elExportFormat.value !== 'wav';
      afterExportSetting();
    });
    elExportRate.addEventListener('change', function () {
      engine.setParam('sampleRate', Number(elExportRate.value), true);
      afterExportSetting();
    });
    elExportBits.addEventListener('change', function () {
      engine.setParam('wavBits', Number(elExportBits.value), true);
      afterExportSetting();
    });
    elExportBitrate.addEventListener('change', function () {
      engine.setParam('bitrate', Number(elExportBitrate.value), true);
      afterExportSetting();
    });
    elExportChannels.addEventListener('change', function () {
      engine.setParam('channels', elExportChannels.value, true);
      afterExportSetting();
    });
    elExportLoudness.addEventListener('change', function () {
      engine.setParam('loudness', elExportLoudness.value, true);
      renderLoudness(engine.getLoudness());
      renderTabs();
      noteChange();
    });

    // Save to: a folder picked here (Chrome / Edge ask once for permission to write in it), or the downloads again
    elFolderPick.addEventListener('click', async function () {
      try {
        const dir = await window.showDirectoryPicker({ id: 'voice-fx-studio', mode: 'readwrite', startIn: saveFolder || 'downloads' });
        saveFolder = dir;
        renderSaveFolder();
        setStatus('Files are saved in "' + dir.name + '" now');
        try {
          await PrefStore.set('saveFolder', dir);
        } catch (_) { /* kept until the page closes */ }
      } catch (err) {
        if (err && err.name === 'AbortError') return; // the picker was closed
        reportProblem('Could not use that folder: ' + errText(err), err);
      }
    });
    elFolderReset.addEventListener('click', function () {
      saveFolder = null;
      renderSaveFolder();
      setStatus('Files go to your browser\'s download folder again');
      PrefStore.set('saveFolder', null).catch(function () {});
    });
    renderSaveFolder();
    // The folder picked last time
    PrefStore.get('saveFolder').then(function (dir) {
      if (dir && dir.kind === 'directory' && !saveFolder) {
        saveFolder = dir;
        renderSaveFolder();
      }
    }).catch(function () {});

    elClipSplit.addEventListener('click', function () { splitAtPlayhead(); });
    elClipCopy.addEventListener('click', function () { copyClip(false); });
    elClipPaste.addEventListener('click', function () { pasteClip(); });
    elClipDelete.addEventListener('click', function () { deleteClip(); });
    elClipsReset.addEventListener('click', function () { resetClips(); });

    elBtnExport.addEventListener('click', function () {
      triggerDownload().catch(function () {});
    });
    elBtnExportCard.addEventListener('click', function () {
      triggerDownload().catch(function () {});
    });

    // Transport
    elBtnPlay.addEventListener('click', function () {
      engine.togglePlay();
    });
    elBtnStop.addEventListener('click', function () {
      engine.stop();
    });
    elAbGroup.addEventListener('click', function (ev) {
      const b = ev.target.closest('button[data-ab]');
      if (b) engine.setAbMode(b.dataset.ab === 'original');
    });
    elBtnLoop.addEventListener('click', function () {
      engine.setLoop(!engine.isLooping());
    });

    // The ruler is the playhead for the keyboard: arrows 1 s (Shift 5 s), Page Up / Down 10 s, Home / End
    elRuler.addEventListener('keydown', function (ev) {
      const tl = engine.getTimeline();
      if (!tl || !(tl.total > 0)) return;
      const nowT = engine.getCurrentTime();
      let t = null;
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowUp') t = nowT + (ev.shiftKey ? 5 : 1);
      else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowDown') t = nowT - (ev.shiftKey ? 5 : 1);
      else if (ev.key === 'PageUp') t = nowT + 10;
      else if (ev.key === 'PageDown') t = nowT - 10;
      else if (ev.key === 'Home') t = 0;
      else if (ev.key === 'End') t = tl.total;
      if (t === null) return;
      ev.preventDefault();
      engine.seek(Math.max(0, Math.min(tl.total, t)));
      drawTimeline();
    });

    // Click the timeline ruler to jump to a point
    elRuler.addEventListener('click', function (ev) {
      const tl = engine.getTimeline();
      if (tl && tl.total > 0) {
        engine.seek(laneTime(ev, elRuler, tl.total));
        drawTimeline();
      }
    });

    // Stacked voices
    elBtnAddVoice.addEventListener('click', function () { addVoice(); });
    elBtnDupVoice.addEventListener('click', function () { duplicateVoice(); });
    elVoiceName.addEventListener('input', function () {
      const v = voiceStates[activeVoice];
      const clean = elVoiceName.value.replace(/\s+/g, ' ').trim().slice(0, 40);
      if (clean) {
        v.name = clean;
        renderTabs();
        renderChain();
        renderInspectorHeads();
        renderTimeline();
        elSourceTitle.textContent = voiceStates.length > 1 ? v.name : 'Your voice';
        noteChange();
      }
    });
    elVoiceName.addEventListener('blur', function () { elVoiceName.value = voiceStates[activeVoice].name; });
    elVoiceName.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') elVoiceName.blur();
    });
    let startTimer = null;
    elVoiceStart.addEventListener('input', function () {
      const at = Number(elVoiceStart.value) || 0;
      setFill(elVoiceStart);
      elVoiceStartVal.textContent = at.toFixed(2) + ' s';
      const i = activeVoice;
      clearTimeout(startTimer);
      startTimer = setTimeout(function () { setVoiceStart(i, at); }, 120);
    });
    elVoiceMute.addEventListener('change', function () {
      setVoiceMuted(activeVoice, elVoiceMute.checked);
    });
    elBtnExportAll.addEventListener('click', function () {
      downloadAllFiles().catch(function () {});
    });

    // Sessions & presets drawer (windows narrower than 1080 px)
    const elBtnSidebar = $('btn-sidebar');
    const elScrim = $('drawer-scrim');
    function setDrawer(open) {
      document.body.classList.toggle('sidebar-open', open);
      if (elBtnSidebar) elBtnSidebar.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) {
        const first = document.querySelector('#sidebar input, #sidebar button');
        if (first) first.focus();
      } else if (elBtnSidebar && document.getElementById('sidebar').contains(document.activeElement)) {
        elBtnSidebar.focus();
      }
    }
    if (elBtnSidebar) elBtnSidebar.addEventListener('click', function () { setDrawer(!document.body.classList.contains('sidebar-open')); });
    if (elScrim) elScrim.addEventListener('click', function () { setDrawer(false); });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && document.body.classList.contains('sidebar-open')) setDrawer(false);
    });

    // About dialog: focus moves in, stays in (Tab wraps) and goes back where it was when it closes
    let aboutReturnFocus = null;
    function openAbout() {
      aboutReturnFocus = document.activeElement;
      elAboutModal.classList.add('open');
      elBtnCloseAbout.focus();
    }
    function closeAbout() {
      elAboutModal.classList.remove('open');
      if (aboutReturnFocus && typeof aboutReturnFocus.focus === 'function' && document.contains(aboutReturnFocus)) aboutReturnFocus.focus();
      aboutReturnFocus = null;
    }
    elBtnAbout.addEventListener('click', openAbout);
    elBtnCloseAbout.addEventListener('click', closeAbout);
    elAboutModal.addEventListener('click', function (ev) {
      if (ev.target === elAboutModal) closeAbout();
    });
    elAboutModal.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Tab') return;
      const f = Array.prototype.filter.call(elAboutModal.querySelectorAll('a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])'), function (n) {
        return !n.disabled && n.offsetParent !== null;
      });
      if (!f.length) return;
      const first = f[0];
      const last = f[f.length - 1];
      if (ev.shiftKey && document.activeElement === first) {
        ev.preventDefault();
        last.focus();
      } else if (!ev.shiftKey && document.activeElement === last) {
        ev.preventDefault();
        first.focus();
      }
    });

    // Single-key shortcuts (Space, R) can be turned off in the About dialog (WCAG 2.1.4)
    const SHORTCUTS_KEY = 'vfx_shortcuts';
    const elChkShortcuts = $('chk-shortcuts');
    function shortcutsOn() {
      try {
        return localStorage.getItem(SHORTCUTS_KEY) !== 'off';
      } catch (_) {
        return true;
      }
    }
    if (elChkShortcuts) {
      elChkShortcuts.checked = shortcutsOn();
      elChkShortcuts.addEventListener('change', function () {
        try {
          localStorage.setItem(SHORTCUTS_KEY, elChkShortcuts.checked ? 'on' : 'off');
        } catch (_) {}
        setStatus(elChkShortcuts.checked ? 'Space and R work as shortcuts again' : 'Space and R are no longer shortcuts');
      });
    }

    // How the focused control got its focus: a click leaves focus on the button it clicked, and Space must
    // then play (not press that button again, which would undo the click); a control reached with the
    // keyboard keeps Space for itself (activating it), as keyboard users expect.
    let lastPointerAt = -1;
    let lastKeyAt = 0;
    let focusFromPointer = false;
    document.addEventListener('pointerdown', function () { lastPointerAt = performance.now(); }, true);
    document.addEventListener('focusin', function () { focusFromPointer = lastPointerAt > lastKeyAt; }, true);

    // Global Keyboard Shortcuts (Space = play/pause, R = record, Esc = close modal)
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && elAboutModal.classList.contains('open')) {
        closeAbout();
        return;
      }
      if (ev.key === 'Tab' || ev.key.indexOf('Arrow') === 0 || ev.key === 'Home' || ev.key === 'End') {
        lastKeyAt = performance.now();
        focusFromPointer = false;
      }
      const t = ev.target;
      const tag = (t && t.tagName) ? t.tagName.toLowerCase() : '';
      const inputType = (tag === 'input' && t.type) ? String(t.type).toLowerCase() : '';
      // Only block shortcuts while typing; sliders keep focus after use and must not swallow Space/R.
      const isTextEntry = tag === 'textarea' || tag === 'select' || (t && t.isContentEditable) ||
        (tag === 'input' && ['range', 'checkbox', 'radio', 'button', 'file'].indexOf(inputType) === -1);
      if (isTextEntry) {
        return;
      }
      // Undo / redo (outside text fields, where the browser's own text undo applies)
      if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && (ev.key === 'z' || ev.key === 'Z' || ev.key === 'y' || ev.key === 'Y')) {
        if (elAboutModal.classList.contains('open')) return;
        ev.preventDefault();
        if (ev.key === 'y' || ev.key === 'Y' || ev.shiftKey) redo();
        else undo();
        return;
      }
      // Clips: Ctrl+C / X / V copy, cut and paste the selected clip (not while some page text is selected)
      if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && !ev.shiftKey && /^[cxv]$/i.test(ev.key) && !elAboutModal.classList.contains('open')) {
        const textSelected = window.getSelection && String(window.getSelection()).length > 0;
        const k = ev.key.toLowerCase();
        if (!textSelected && ((k !== 'v' && clipSel) || (k === 'v' && clipBoard))) {
          ev.preventDefault();
          if (k === 'v') pasteClip();
          else copyClip(k === 'x');
          return;
        }
      }
      if (ev.ctrlKey || ev.altKey || ev.metaKey) return;
      if (!shortcutsOn() || ev.repeat) return;
      if (elAboutModal.classList.contains('open')) return;
      const pressable = tag === 'button' || inputType === 'checkbox' || inputType === 'radio' || (t && t.getAttribute && t.getAttribute('role') === 'button');
      const spaceIsNative = pressable && !focusFromPointer;

      if (ev.code === 'Space' && !spaceIsNative) {
        ev.preventDefault();
        spaceTaken = true;
        engine.togglePlay();
      } else if (ev.key === 'r' || ev.key === 'R') {
        ev.preventDefault();
        elRecordBtn.click();
      } else if (ev.key === 's' || ev.key === 'S') {
        ev.preventDefault();
        splitAtPlayhead();
      } else if ((ev.key === 'Delete' || ev.key === 'Backspace') && clipSel) {
        ev.preventDefault();
        deleteClip();
      }
    });
    // A Space that played / paused must not also press the focused button when the key comes up
    let spaceTaken = false;
    document.addEventListener('keyup', function (ev) {
      if (ev.code === 'Space' && spaceTaken) {
        spaceTaken = false;
        ev.preventDefault();
      }
    });

    let resizeTimer = null;
    window.addEventListener('resize', function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        drawSourceWaveform();
        drawTimeline();
      }, 80);
    });

    const LICENSE_URLS = {
      'CC0': 'https://creativecommons.org/publicdomain/zero/1.0/',
      'CC0 1.0': 'https://creativecommons.org/publicdomain/zero/1.0/',
      'CC BY 3.0': 'https://creativecommons.org/licenses/by/3.0/',
      'CC BY 4.0': 'https://creativecommons.org/licenses/by/4.0/',
      'Public domain': 'https://creativecommons.org/publicdomain/mark/1.0/',
    };

    // Licence texts in About: built files carry them as <template>s (see build.js)
    const elLicenseText = $('license-text');
    let shownLicense = null;
    Array.prototype.forEach.call(document.querySelectorAll('[data-license]'), function (b) {
      b.addEventListener('click', function () {
        const id = b.dataset.license;
        Array.prototype.forEach.call(document.querySelectorAll('[data-license]'), function (o) { o.setAttribute('aria-expanded', 'false'); });
        if (shownLicense === id) {
          shownLicense = null;
          elLicenseText.hidden = true;
          return;
        }
        const tpl = document.getElementById(id);
        elLicenseText.textContent = tpl && tpl.content ? tpl.content.textContent : 'The licence texts are added to the built file (node build.js); see src/licenses/ and THIRD_PARTY_NOTICES.md.';
        elLicenseText.hidden = false;
        elLicenseText.scrollTop = 0;
        b.setAttribute('aria-expanded', 'true');
        shownLicense = id;
      });
    });

    // Full edition: label it and credit the real recordings in the About dialog
    function renderEdition() {
      const ver = $('app-version');
      if (ver) ver.textContent = VFX.APP_VERSION + (AI ? ' (AI edition)' : VFX.Library && VFX.Library.isFull() ? ' (Full edition)' : ' (Lite edition)');
      if (AI) renderAiCredits();
      if (!VFX.Library || !VFX.Library.isFull()) return;
      const badge = $('edition-badge');
      if (badge) {
        badge.hidden = false;
        if (AI) badge.textContent = 'AI edition';
      }
      const box = $('sound-credits');
      const list = $('sound-credits-list');
      if (!box || !list) return;
      list.innerHTML = '';
      const credits = VFX.Library.credits();
      for (let i = 0; i < credits.length; i++) {
        const c = credits[i];
        const li = document.createElement('li');
        const what = c.kind === 'stinger' ? 'stinger' : 'background';
        li.appendChild(document.createTextNode('"' + c.title + '" by ' + c.author + ' (' + c.source + '), ' + what + ' "' + c.id + '": '));
        const a = document.createElement('a');
        a.href = c.page;
        a.textContent = c.page;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        li.appendChild(a);
        // Licence (with its deed) and what was changed: CC BY asks to say so
        li.appendChild(document.createTextNode('. '));
        const url = LICENSE_URLS[String(c.license || '').replace(/\s+/g, ' ').trim()];
        if (url) {
          const lic = document.createElement('a');
          lic.href = url;
          lic.textContent = c.license;
          lic.target = '_blank';
          lic.rel = 'noopener noreferrer';
          li.appendChild(lic);
        } else {
          li.appendChild(document.createTextNode(c.license || ''));
        }
        li.appendChild(document.createTextNode('; trimmed, level-matched and re-encoded for this app.'));
        list.appendChild(li);
      }
      box.hidden = credits.length === 0;
    }

    // ------------------------------------------------------------------------------------------
    // AI edition (VFX.AI: VoiceFX-AI.html only). The AI models folder (Source settings), Clean up and Transcribe
    // (Source tab), the transcript (cutting words is a ripple cut through the voice's clips), captions of the mix
    // (Output tab) and voices from text. Every edit goes through the usual paths (a recording, clips), so undo,
    // sessions, autosave and exports need nothing more.
    // ------------------------------------------------------------------------------------------
    function renderAiCredits() {
      const box = $('ai-credits');
      const list = $('ai-credits-list');
      if (!box || !list) return;
      list.innerHTML = '';
      (VFX.AI_CREDITS || []).forEach(function (c) {
        const li = document.createElement('li');
        li.appendChild(document.createTextNode(c.name + ' (' + c.use + '): ' + c.credit + '. '));
        const m = /https?:\/\/[^\s)]+/.exec(String(c.source || ''));
        if (m) {
          const a = document.createElement('a');
          a.href = m[0];
          a.textContent = m[0];
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          li.appendChild(a);
        }
        list.appendChild(li);
      });
      box.hidden = false;
    }

    if (AI) aiUi = (function () {
      const el = {
        clean: $('btn-ai-clean'), strength: $('ai-clean-strength'), transcribe: $('btn-ai-transcribe'), status: $('ai-status'),
        progress: $('ai-progress'), progressFill: $('ai-progress-fill'), progressText: $('ai-progress-text'),
        card: $('transcript-card'), meta: $('transcript-meta'), words: $('transcript-words'),
        cut: $('btn-tr-cut'), fillers: $('btn-tr-fillers'), pauses: $('btn-tr-pauses'), copy: $('btn-tr-copy'),
        folderName: $('ai-folder-name'), folder: $('btn-ai-folder'), allow: $('btn-ai-allow'), features: $('ai-features'), gpu: $('ai-gpu'), hint: $('ai-hint'),
        filesBtn: $('btn-ai-files'), filesInput: $('ai-files-input'),
        tts: $('btn-tts'), ttsModal: $('tts-modal'), ttsText: $('tts-text'), ttsVoice: $('tts-voice'), ttsSpeed: $('tts-speed'),
        ttsSpeedVal: $('tts-speed-val'), ttsGo: $('btn-tts-go'), ttsCancel: $('btn-tts-cancel'),
        ttsProgress: $('tts-progress'), ttsProgressFill: $('tts-progress-fill'), ttsProgressText: $('tts-progress-text'),
        srt: $('btn-captions-srt'), vtt: $('btn-captions-vtt'), captionsNote: $('captions-note'),
      };
      Array.prototype.forEach.call(document.querySelectorAll('.ai-only'), function (n) { n.hidden = false; });

      let busy = null;          // 'clean' | 'transcribe' | 'speak' while a job runs
      let ready = {};           // feature -> the folder has everything for it
      let sel = null;           // selected words { a, b } (indices into the transcript)
      let anchor = null;
      let dragging = false;
      let dragMoved = false;
      let shownKey = null;      // what the transcript view shows (rebuilt when that changes)
      let nowWord = -1;         // the word playing
      const FILLER = /^(u+m+|u+h+m*|e+r+m*|e+h+|a+h+|h+m+|m+h*m+|uh-huh)$/;
      const LANGS = { en: 'English', es: 'Spanish', fr: 'French', de: 'German', it: 'Italian', pt: 'Portuguese', nl: 'Dutch', ja: 'Japanese',
        zh: 'Chinese', ko: 'Korean', ru: 'Russian', ar: 'Arabic', hi: 'Hindi', pl: 'Polish', tr: 'Turkish', sv: 'Swedish', uk: 'Ukrainian', ca: 'Catalan' };
      const langName = function (c) { return LANGS[c] || String(c || '?').toUpperCase(); };
      const secs = function (t0) { const s = (performance.now() - t0) / 1000; return s < 10 ? s.toFixed(1) + ' s' : Math.round(s) + ' s'; };
      const cleanWord = function (s) { return String(s).trim().replace(/^[^\p{L}\p{N}']+|[^\p{L}\p{N}']+$/gu, '').toLowerCase(); };

      // ---- the models folder ----
      function gpuText(g) {
        if (!g) return 'No graphics card access (WebGPU) in this browser: transcripts and voices from text run on the processor, much more slowly.';
        const name = g.description || [g.vendor, g.architecture].filter(Boolean).map(function (s) { return s.charAt(0).toUpperCase() + s.slice(1); }).join(' ');
        return 'Runs on the graphics card (' + (name || 'WebGPU') + ').';
      }
      async function refreshModels() {
        const name = AI.folderName();
        el.folderName.textContent = name || 'No folder chosen';
        el.folderName.classList.toggle('picked', Boolean(name));
        el.folder.textContent = name ? 'Change…' : 'Choose folder…';
        el.folder.hidden = !AI.canPickFolder();
        const perm = AI.permission();
        el.allow.hidden = !(name && perm === 'prompt');
        try {
          ready = await AI.features();
        } catch (_) {
          ready = {};
        }
        const where = AI.where();
        const perm2 = AI.permission();
        el.features.innerHTML = '';
        Object.keys(AI.featureNames).forEach(function (k) {
          const li = document.createElement('li');
          li.className = ready[k] ? 'ok' : 'missing';
          let why = 'ready';
          if (!ready[k]) {
            const m = where.missing[k];
            why = !name ? 'choose the folder' : perm2 !== 'granted' ? 'allow access'
              : !where.found && !(where.inside && m && m.path.indexOf(where.inside + '/') === 0) ? 'not in this folder'
                : m ? m.path.split('/').pop() + (m.found ? ' is incomplete' : ' not found') : 'files missing';
          }
          li.textContent = AI.featureNames[k] + ': ' + why;
          el.features.appendChild(li);
        });
        // What to do about it
        let hint = '';
        if (name && perm2 === 'granted' && Object.keys(AI.featureNames).some(function (k) { return !ready[k]; })) {
          if (where.inside) hint = '"' + name + '" is one of the model folders. Choose the folder that holds it (ai-models) to use all three.';
          else if (!where.found) hint = 'There are no AI models in "' + name + '". Choose the ai-models folder: it holds ' + where.folders.join(', ') + '.';
          else hint = 'Some model files are missing or incomplete. Run node tools/get-ai-models.js again: it fetches only what is missing.';
        }
        el.hint.textContent = hint;
        el.hint.hidden = !hint;
        renderButtons();
        if (ready.whisper || ready.kokoro) AI.gpu().then(function (g) { el.gpu.textContent = gpuText(g); }).catch(function () {});
        else el.gpu.textContent = '';
        renderCaptionsNote();
      }
      async function pickFolder() {
        try {
          await AI.pickFolder();
          setStatus('The AI models come from "' + AI.folderName() + '" now');
        } catch (err) {
          if (err && err.name === 'AbortError') return;
          reportProblem('Could not use that folder: ' + errText(err), err);
        }
        await refreshModels();
      }
      // The folder is chosen, readable (a click may be needed to allow it again) and has what `feature` needs
      async function ensureReady(feature) {
        if (AI.folderName() && AI.permission() === 'prompt') {
          try { await AI.allow(); } catch (_) {}
        }
        await refreshModels();
        if (ready[feature]) return true;
        if (!AI.folderName()) {
          showToast('Choose the AI models folder first: the ai-models folder tools/get-ai-models.js made.', AI.canPickFolder() ? { label: 'Choose folder', run: pickFolder } : null);
        } else if (AI.permission() !== 'granted') {
          showToast('The browser needs your OK to read the AI models folder again.', { label: 'Allow', run: function () { AI.allow().then(refreshModels); } });
        } else {
          const where = AI.where();
          const m = where.missing[feature];
          showToast(!where.found && !where.inside
            ? 'There are no AI models in "' + AI.folderName() + '". Choose the ai-models folder (it holds ' + where.folders.join(', ') + ').'
            : AI.featureNames[feature] + ' needs ' + (m ? m.path : 'files') + (m && m.found ? ', which is incomplete' : '') + ' in the AI models folder' +
              (where.inside ? ': choose the folder that holds "' + where.inside + '" (ai-models).' : '. Run node tools/get-ai-models.js again: it fetches only what is missing.'),
          AI.canPickFolder() ? { label: 'Choose folder', run: pickFolder } : null, { error: true });
        }
        return false;
      }

      // ---- Clean up, Transcribe ----
      function renderButtons() {
        const info = engine.getVoice(activeVoice);
        const has = Boolean(info && info.hasAudio);
        el.clean.disabled = Boolean(busy) || !has;
        el.transcribe.disabled = Boolean(busy) || !has;
        el.strength.disabled = Boolean(busy);
        el.tts.disabled = Boolean(busy);
        el.ttsGo.disabled = Boolean(busy);
        renderSelection();
      }
      function showJob(p, note) {
        const pct = Math.round(Math.max(0, Math.min(1, p)) * 100);
        el.progress.classList.add('visible');
        el.progressFill.style.width = pct + '%';
        el.progressText.textContent = (note ? note + '… ' : '') + pct + '%';
      }
      function endJob() {
        busy = null;
        el.progress.classList.remove('visible');
        renderButtons();
      }

      async function cleanUp() {
        if (busy || blockedBy('clean up the recording')) return false;
        // what came before is its own undo step
        if (commitTimer) commitChange();
        const i = activeVoice;
        const info = engine.getVoice(i);
        if (!info || !info.hasAudio) return false;
        if (!(await ensureReady('cleanup'))) return false;
        busy = 'clean';
        renderButtons();
        const t0 = performance.now();
        try {
          showJob(0, 'Cleaning up');
          const out = await AI.clean(info.raw, { sr: engine.SR, strength: Number(el.strength.value) || 18 }, showJob);
          const now = engine.getVoice(i);
          if (!now || now.version !== info.version) {
            setStatus('The recording changed while it was cleaned up. Try again.');
            return false;
          }
          if (!(await engine.replaceRecording(i, out))) throw new Error('the cleaned-up recording does not line up with the original');
          const st = voiceStates[i];
          if (!/cleaned up/.test(st.sourceLabel || '')) st.sourceLabel = (st.sourceLabel || 'Audio') + ' · cleaned up';
          noteChange();
          if (commitTimer) commitChange();
          syncSourcePane();
          renderTimeline();
          renderExportSummary();
          undoToast('Cleaned up ' + (voiceStates.length > 1 ? st.name + '’s' : 'the') + ' recording (' + secs(t0) + ').');
          return true;
        } catch (err) {
          reportProblem('Clean up did not work: ' + errText(err), err, { label: 'Try again', run: cleanUp });
          return false;
        } finally {
          endJob();
        }
      }

      async function transcribe() {
        if (busy || blockedBy('transcribe the recording')) return false;
        if (commitTimer) commitChange();
        const i = activeVoice;
        const info = engine.getVoice(i);
        if (!info || !info.hasAudio) return false;
        if (!(await ensureReady('whisper'))) return false;
        busy = 'transcribe';
        renderButtons();
        const t0 = performance.now();
        try {
          showJob(0, 'Transcribing');
          const out = await AI.transcribe(info.raw, { sr: engine.SR, fillers: true }, showJob);
          const now = engine.getVoice(i);
          if (!now || now.version !== info.version) {
            setStatus('The recording changed while it was transcribed. Try again.');
            return false;
          }
          engine.setTranscript(i, { language: out.language, model: out.model, words: out.words });
          sel = null;
          shownKey = null;
          noteChange();
          if (commitTimer) commitChange();
          syncSourcePane();
          renderCaptionsNote();
          const n = out.words.length;
          setStatus(n ? 'Transcribed ' + n + ' word' + (n === 1 ? '' : 's') + ' (' + langName(out.language) + ', ' + secs(t0) + ')' : 'No words found in this recording');
          return true;
        } catch (err) {
          reportProblem('Transcribing did not work: ' + errText(err), err, { label: 'Try again', run: transcribe });
          return false;
        } finally {
          endJob();
        }
      }

      // ---- the transcript ----
      // For each word: the index of the clip that plays it (-1: cut, or outside the trim)
      function heardOf(info) {
        const ts = info.trim.start;
        const lay = info.clips || [];
        return info.transcript.words.map(function (w) {
          const mid = (w.start + w.end) / 2 - ts;
          for (let c = 0; c < lay.length; c++) if (mid >= lay[c].from && mid <= lay[c].to) return c;
          return -1;
        });
      }
      function renderTranscript() {
        const info = engine.getVoice(activeVoice);
        const t = info && info.hasAudio ? info.transcript : null;
        el.card.hidden = !t;
        if (!t) {
          shownKey = null;
          sel = null;
          nowWord = -1;
          el.words.textContent = '';
          return;
        }
        const heard = heardOf(info);
        const n = t.words.length;
        const cut = heard.filter(function (c) { return c < 0; }).length;
        el.meta.textContent = langName(t.language) + ' · ' + n + ' word' + (n === 1 ? '' : 's') + (cut ? ' · ' + cut + ' cut' : '') + ' · Whisper large-v3-turbo';
        const key = activeVoice + '|' + transcriptKey(t) + '|' + heard.map(function (c) { return c < 0 ? 0 : 1; }).join('');
        if (key !== shownKey) {
          shownKey = key;
          el.words.textContent = '';
          const frag = document.createDocumentFragment();
          for (let k = 0; k < n; k++) {
            const w = t.words[k];
            const s = document.createElement('span');
            const unsure = w.prob > 0 && w.prob < 0.45;
            s.className = 'tw' + (heard[k] < 0 ? ' cut' : '') + (unsure ? ' unsure' : '');
            s.dataset.k = String(k);
            s.textContent = w.text;
            if (unsure) s.title = 'Whisper is not sure of this word';
            frag.appendChild(s);
          }
          if (!n) {
            const empty = document.createElement('span');
            empty.className = 'muted';
            empty.textContent = 'No words were found in this recording.';
            frag.appendChild(empty);
          }
          el.words.appendChild(frag);
          nowWord = -1;
          if (sel && sel.b >= n) sel = null;
        }
        renderSelection();
      }
      function renderSelection() {
        const spans = el.words.children;
        for (let k = 0; k < spans.length; k++) spans[k].classList.toggle('sel', Boolean(sel) && k >= sel.a && k <= sel.b);
        const info = engine.getVoice(activeVoice);
        const words = info && info.transcript ? info.transcript.words : [];
        el.cut.disabled = !sel || Boolean(busy);
        el.fillers.disabled = Boolean(busy) || !words.some(function (w) { return FILLER.test(cleanWord(w.text)); });
        el.pauses.disabled = Boolean(busy) || words.length < 2;
        el.copy.disabled = !words.length;
      }
      // The word playing now, marked while it plays
      function highlight() {
        if (!shownKey || el.card.hidden) return;
        const info = engine.getVoice(activeVoice);
        if (!info || !info.transcript) return;
        const tl = engine.getTimeline();
        const vt = tl && tl.voices ? tl.voices[activeVoice] : null;
        const t = engine.getCurrentTime();
        let k = -1;
        if (vt && t >= vt.voiceStart && t <= vt.voiceStart + vt.voiceDur) {
          const rec = engine.timelineToVoice(activeVoice, t) + info.trim.start;
          const words = info.transcript.words;
          let lo = 0;
          let hi = words.length - 1;
          while (lo <= hi) {
            const m = (lo + hi) >> 1;
            if (words[m].end < rec) lo = m + 1;
            else if (words[m].start > rec) hi = m - 1;
            else { k = m; break; }
          }
        }
        if (k === nowWord) return;
        const spans = el.words.children;
        if (nowWord >= 0 && spans[nowWord]) spans[nowWord].classList.remove('now');
        nowWord = k;
        if (k >= 0 && spans[k]) {
          spans[k].classList.add('now');
          const box = el.words.getBoundingClientRect();
          const r = spans[k].getBoundingClientRect();
          if (r.top < box.top || r.bottom > box.bottom) el.words.scrollTop += r.top - box.top - box.height / 3;
        }
      }
      // Timeline second where word k starts (null: it is cut)
      function wordTime(i, k) {
        const info = engine.getVoice(i);
        const c = heardOf(info)[k];
        if (c < 0) return null;
        const lay = info.clips[c];
        return engine.clipTime(i, c, Math.max(lay.from, info.transcript.words[k].start - info.trim.start));
      }
      function seekToWord(k) {
        const t = wordTime(activeVoice, k);
        if (t === null) {
          setStatus('That word is cut. Undo brings it back.');
          return;
        }
        engine.seek(Math.max(0, t - 0.05));
        drawTimeline();
      }
      // The quietest point near `sec` (a cut there clicks least)
      function quietNear(raw, sec, radius) {
        const sr = engine.SR;
        const win = Math.max(8, Math.round(0.005 * sr));
        const c = Math.round(sec * sr);
        const r = Math.round(radius * sr);
        let best = c;
        let bestE = Infinity;
        for (let p = Math.max(0, c - r); p <= Math.min(raw.length - win, c + r); p += win >> 1) {
          let e = 0;
          for (let j = 0; j < win; j++) e += raw[p + j] * raw[p + j];
          if (e < bestE) { bestE = e; best = p + (win >> 1); }
        }
        return best / sr;
      }
      // The stretch (recording seconds) that cutting words a..b takes out: the words and the pause after them
      function cutRangeOf(words, a, b, raw) {
        const from = Math.max(a > 0 ? words[a - 1].end : 0, words[a].start - 0.03);
        const to = b + 1 < words.length ? Math.max(words[b].end, words[b + 1].start - 0.04) : words[b].end + 0.12;
        const qa = quietNear(raw, from, 0.03);
        const qb = quietNear(raw, to, 0.03);
        return { from: qa, to: Math.max(qa, qb) };
      }
      async function applyCuts(i, cuts, what) {
        if (busy || blockedBy('edit the voice')) return false;
        if (commitTimer) commitChange();
        const info = engine.getVoice(i);
        const ts = info.trim.start;
        const dur = info.duration;
        const list = engine.rippleCut(i, cuts.map(function (c) {
          return { from: Math.max(0, Math.min(dur, c.from - ts)), to: Math.max(0, Math.min(dur, c.to - ts)) };
        }));
        if (!list) {
          setStatus('That would cut everything this voice says.');
          return false;
        }
        const tl = engine.getTimeline();
        const before = tl.voices && tl.voices[i] ? tl.voices[i].voiceDur : 0;
        const ok = await applyClips(i, list);
        if (!ok) return false;
        sel = null;
        const tl2 = engine.getTimeline();
        const after = tl2.voices && tl2.voices[i] ? tl2.voices[i].voiceDur : 0;
        setStatus(what + ' (' + Math.max(0, before - after).toFixed(1) + ' s shorter). Undo brings it back.');
        return true;
      }
      function cutSelection() {
        const info = engine.getVoice(activeVoice);
        if (!sel || !info || !info.transcript) return Promise.resolve(false);
        const words = info.transcript.words;
        const n = sel.b - sel.a + 1;
        const text = words.slice(sel.a, sel.b + 1).map(function (w) { return w.text; }).join('').trim();
        return applyCuts(activeVoice, [cutRangeOf(words, sel.a, sel.b, info.raw)], 'Cut ' + (n <= 3 ? '"' + text + '"' : n + ' words'));
      }
      function removeFillers() {
        const info = engine.getVoice(activeVoice);
        if (!info || !info.transcript) return Promise.resolve(false);
        const words = info.transcript.words;
        const heard = heardOf(info);
        const cuts = [];
        for (let k = 0; k < words.length; k++) if (heard[k] >= 0 && FILLER.test(cleanWord(words[k].text))) cuts.push(cutRangeOf(words, k, k, info.raw));
        if (!cuts.length) {
          setStatus('No ums or uhs left in this voice.');
          return Promise.resolve(false);
        }
        return applyCuts(activeVoice, cuts, 'Removed ' + cuts.length + (cuts.length === 1 ? ' um' : ' ums and uhs'));
      }
      function shortenPauses() {
        const info = engine.getVoice(activeVoice);
        if (!info || !info.transcript) return Promise.resolve(false);
        const words = info.transcript.words;
        const heard = heardOf(info);
        const cuts = [];
        for (let k = 0; k + 1 < words.length; k++) {
          if (heard[k] < 0 || heard[k + 1] < 0) continue;
          if (words[k + 1].start - words[k].end > 0.8) cuts.push({ from: words[k].end + 0.3, to: words[k + 1].start - 0.3 });
        }
        if (!cuts.length) {
          setStatus('No pauses longer than 0.8 s.');
          return Promise.resolve(false);
        }
        return applyCuts(activeVoice, cuts, 'Shortened ' + cuts.length + ' pause' + (cuts.length === 1 ? '' : 's'));
      }
      function heardText() {
        const info = engine.getVoice(activeVoice);
        if (!info || !info.transcript) return '';
        const heard = heardOf(info);
        return info.transcript.words.filter(function (w, k) { return heard[k] >= 0; }).map(function (w) { return w.text; }).join('').replace(/\s+/g, ' ').trim();
      }
      function wordAt(node) {
        const s = node && node.closest ? node.closest('.tw') : null;
        return s && el.words.contains(s) ? Number(s.dataset.k) : -1;
      }
      el.words.addEventListener('mousedown', function (ev) {
        if (ev.button !== 0) return;
        const k = wordAt(ev.target);
        if (k < 0) return;
        ev.preventDefault();
        el.words.focus();
        if (ev.shiftKey && anchor !== null) {
          sel = { a: Math.min(anchor, k), b: Math.max(anchor, k) };
          dragMoved = true;
        } else {
          anchor = k;
          sel = { a: k, b: k };
          dragMoved = false;
        }
        dragging = true;
        renderSelection();
      });
      el.words.addEventListener('mouseover', function (ev) {
        if (!dragging) return;
        const k = wordAt(ev.target);
        if (k < 0 || anchor === null) return;
        if (k !== anchor) dragMoved = true;
        sel = { a: Math.min(anchor, k), b: Math.max(anchor, k) };
        renderSelection();
      });
      document.addEventListener('mouseup', function () {
        if (!dragging) return;
        dragging = false;
        if (!dragMoved && sel && sel.a === sel.b) seekToWord(sel.a);
      });
      el.words.addEventListener('keydown', function (ev) {
        if ((ev.key === 'Delete' || ev.key === 'Backspace') && sel) {
          ev.preventDefault();
          ev.stopPropagation();
          cutSelection();
        } else if (ev.key === 'Escape' && sel) {
          ev.stopPropagation();
          sel = null;
          renderSelection();
        } else if ((ev.ctrlKey || ev.metaKey) && (ev.key === 'c' || ev.key === 'C') && sel) {
          ev.preventDefault();
          ev.stopPropagation();
          const info = engine.getVoice(activeVoice);
          const text = info.transcript.words.slice(sel.a, sel.b + 1).map(function (w) { return w.text; }).join('').trim();
          if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { setStatus('Copied "' + text + '"'); }).catch(function () {});
        } else if ((ev.ctrlKey || ev.metaKey) && (ev.key === 'a' || ev.key === 'A')) {
          ev.preventDefault();
          ev.stopPropagation();
          const n = el.words.children.length;
          if (n) { anchor = 0; sel = { a: 0, b: n - 1 }; renderSelection(); }
        }
      });
      el.cut.addEventListener('click', function () { cutSelection(); });
      el.fillers.addEventListener('click', function () { removeFillers(); });
      el.pauses.addEventListener('click', function () { shortenPauses(); });
      el.copy.addEventListener('click', function () {
        const text = heardText();
        if (!navigator.clipboard) return;
        navigator.clipboard.writeText(text).then(function () { setStatus('Copied the transcript (' + text.split(' ').length + ' words)'); })
          .catch(function (err) { reportProblem('Could not copy: ' + errText(err), err); });
      });
      el.clean.addEventListener('click', function () { cleanUp(); });
      el.transcribe.addEventListener('click', function () { transcribe(); });
      el.folder.addEventListener('click', function () { pickFolder(); });
      el.allow.addEventListener('click', function () { AI.allow().then(refreshModels).catch(function () {}); });
      el.filesBtn.addEventListener('click', function () {
        el.filesInput.webkitdirectory = true;
        el.filesInput.click();
      });
      el.filesInput.addEventListener('change', function () {
        const n = AI.useFiles(el.filesInput.files || []);
        setStatus('Using ' + n + ' AI model file' + (n === 1 ? '' : 's') + ' (choose them again after the page reloads)');
        refreshModels();
      });

      // ---- captions of the mix ----
      // Every word a voice plays, in timeline seconds (a word in two clips plays twice), with the voice's name when
      // more than one voice has words
      function captionWords() {
        const with_ = [];
        for (let i = 0; i < voiceStates.length; i++) {
          const info = engine.getVoice(i);
          if (info && info.hasAudio && !info.muted && info.transcript && info.transcript.words.length) with_.push(i);
        }
        const out = [];
        with_.forEach(function (i) {
          const info = engine.getVoice(i);
          const ts = info.trim.start;
          info.clips.forEach(function (c, k) {
            info.transcript.words.forEach(function (w) {
              const s = w.start - ts;
              const e = w.end - ts;
              const mid = (s + e) / 2;
              if (mid < c.from || mid > c.to) return;
              const a = engine.clipTime(i, k, Math.max(c.from, s));
              const b = engine.clipTime(i, k, Math.min(c.to, e));
              if (a === null || b === null) return;
              out.push({ text: String(w.text).trim(), start: a, end: Math.max(a, b), speaker: with_.length > 1 ? voiceStates[i].name : null });
            });
          });
        });
        return out.filter(function (w) { return w.text; }).sort(function (a, b) { return a.start - b.start; });
      }
      function captionsText(kind) {
        const cues = AI.core.captions.cues(captionWords());
        return kind === 'vtt' ? AI.core.captions.vtt(cues) : AI.core.captions.srt(cues);
      }
      function renderCaptionsNote() {
        const n = captionWords().length;
        el.srt.disabled = !n;
        el.vtt.disabled = !n;
        el.captionsNote.textContent = n ? n + ' words, timed to the mix' : 'Transcribe a voice first (Source tab)';
      }
      async function saveCaptions(kind) {
        if (!captionWords().length) {
          setStatus('No words to caption yet: transcribe a voice first (Source tab).');
          return null;
        }
        const folder = await saveFolderReady();
        const name = exportBaseName() + '.' + kind;
        const blob = new Blob([captionsText(kind)], { type: kind === 'vtt' ? 'text/vtt' : 'application/x-subrip' });
        const savedIn = await saveFile(blob, name, folder);
        setStatus(savedText(name, savedIn));
        return name;
      }
      el.srt.addEventListener('click', function () { saveCaptions('srt'); });
      el.vtt.addEventListener('click', function () { saveCaptions('vtt'); });

      // ---- a voice from text ----
      AI.voices.forEach(function (v) {
        let group = el.ttsVoice.querySelector('optgroup[data-accent="' + v.accent + '"]');
        if (!group) {
          group = document.createElement('optgroup');
          group.label = v.accent + ' English';
          group.dataset.accent = v.accent;
          el.ttsVoice.appendChild(group);
        }
        const o = document.createElement('option');
        o.value = v.id;
        o.textContent = v.name + ' (' + v.gender + ')';
        group.appendChild(o);
      });
      el.ttsVoice.value = 'af_heart';
      function ttsSpeedText() { el.ttsSpeedVal.textContent = Number(el.ttsSpeed.value).toFixed(2) + '×'; setFill(el.ttsSpeed); }
      ttsSpeedText();
      el.ttsSpeed.addEventListener('input', ttsSpeedText);
      let ttsReturnFocus = null;
      function openTts() {
        ttsReturnFocus = document.activeElement;
        el.ttsModal.classList.add('open');
        el.ttsText.focus();
      }
      function closeTts() {
        if (busy === 'speak') return;
        el.ttsModal.classList.remove('open');
        if (ttsReturnFocus && typeof ttsReturnFocus.focus === 'function' && document.contains(ttsReturnFocus)) ttsReturnFocus.focus();
        ttsReturnFocus = null;
      }
      // Speaks `text` and puts it on the timeline at the playhead: in the selected voice when it is empty (or the
      // start-up sample voice is all there is), else in a new voice. Resolves with that voice's index (-1: nothing).
      async function speak(text, voiceId, speed) {
        text = String(text || '').trim();
        if (!text) return -1;
        if (busy || blockedBy('make a voice')) return -1;
        if (commitTimer) commitChange();
        if (!(await ensureReady('kokoro'))) return -1;
        busy = 'speak';
        renderButtons();
        const t0 = performance.now();
        const voice = AI.voices.find(function (v) { return v.id === voiceId; }) || AI.voices[0];
        const show = function (p, note) {
          el.ttsProgress.classList.add('visible');
          el.ttsProgressFill.style.width = Math.round(p * 100) + '%';
          el.ttsProgressText.textContent = (note || 'Speaking') + '… ' + Math.round(p * 100) + '%';
        };
        try {
          show(0, 'Speaking');
          const r = await AI.speak(text, { voice: voice.id, speed: speed, sr: engine.SR }, show);
          const playhead = engine.getCurrentTime();
          const cur0 = engine.getVoice(activeVoice);
          const reuse = !cur0.hasAudio || (voiceStates.length === 1 && /^Sample voice/.test(voiceStates[activeVoice].sourceLabel || ''));
          let i = activeVoice;
          if (!reuse) {
            i = await addVoice();
            if (i < 0) return -1;
          }
          await loadAudioSamples(r.audio, 'Voice from text · ' + voice.name);
          // a voice with a default name takes the speaker's (Heart, Heart 2, ...)
          if (/^Voice \d+$/.test(voiceStates[i].name)) {
            let name = voice.name;
            for (let n = 2; voiceStates.some(function (v, j) { return j !== i && v.name === name; }); n++) name = voice.name + ' ' + n;
            renameVoice(i, name);
          }
          if (playhead > 0) {
            const tl = engine.getTimeline();
            const vt = tl.voices ? tl.voices[i] : null;
            const info = engine.getVoice(i);
            if (vt) await setVoiceStart(i, Math.max(0, playhead - (vt.voiceStart - info.at)));
          }
          if (commitTimer) commitChange();
          el.ttsModal.classList.remove('open');
          setStatus('Made ' + (r.audio.length / engine.SR).toFixed(1) + ' s of speech with ' + voice.name + ' (' + secs(t0) + ')');
          return i;
        } catch (err) {
          reportProblem('Making the voice did not work: ' + errText(err), err);
          return -1;
        } finally {
          busy = null;
          el.ttsProgress.classList.remove('visible');
          renderButtons();
        }
      }
      el.tts.addEventListener('click', openTts);
      el.ttsCancel.addEventListener('click', closeTts);
      el.ttsGo.addEventListener('click', function () {
        if (!el.ttsText.value.trim()) {
          el.ttsText.focus();
          return;
        }
        speak(el.ttsText.value, el.ttsVoice.value, Number(el.ttsSpeed.value) || 1);
      });
      el.ttsModal.addEventListener('click', function (ev) { if (ev.target === el.ttsModal) closeTts(); });
      el.ttsModal.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape') {
          ev.stopPropagation();
          closeTts();
        } else if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) {
          ev.preventDefault();
          el.ttsGo.click();
        }
      });

      // the folder from last time (reading it may need a click: the Allow button)
      AI.restore().then(refreshModels).catch(function () { refreshModels(); });

      return {
        renderSource: function () {
          renderTranscript();
          renderButtons();
          renderCaptionsNote();
        },
        highlight: highlight,
        // test hooks
        api: {
          useFiles: function (files) { AI.useFiles(files); return refreshModels().then(function () { return Object.assign({}, ready); }); },
          useFolder: function (handle) { return AI._useHandle(handle).then(refreshModels).then(function () { return Object.assign({}, ready); }); },
          refresh: function () { return refreshModels().then(function () { return Object.assign({}, ready); }); },
          panel: function () {
            return { folder: el.folderName.textContent, features: Array.prototype.map.call(el.features.children, function (li) { return li.textContent; }), hint: el.hint.hidden ? '' : el.hint.textContent };
          },
          features: function () { return Object.assign({}, ready); },
          gpu: function () { return AI.gpu(); },
          clean: function (strength) { if (strength !== undefined) el.strength.value = String(strength); return cleanUp(); },
          transcribe: transcribe,
          speak: speak,
          selectWords: function (a, b) { sel = { a: a, b: b }; anchor = a; renderSelection(); },
          cutSelection: cutSelection,
          removeFillers: removeFillers,
          shortenPauses: shortenPauses,
          heardText: heardText,
          captions: captionsText,
          saveCaptions: saveCaptions,
          wordTime: function (k) { return wordTime(activeVoice, k); },
          busy: function () { return busy; },
        },
      };
    })();

    // Initialize UI. A part that fails (e.g. damaged saved data) is reported and skipped, so the rest of the
    // app still starts.
    function safely(what, fn) {
      try {
        return fn();
      } catch (err) {
        if (typeof console !== 'undefined') console.error('Voice FX Studio: ' + what, err);
        setStatus('Part of the page could not start (' + what + '): ' + (err && err.message ? err.message : err));
        return undefined;
      }
    }
    safely('edition', renderEdition);
    buildTabs();
    buildInspector();
    safely('saved presets', renderCustomPresets);
    renderAll();
    showTab(activeTab);
    refreshMicrophoneList().catch(function () {});

    // What this browser cannot do, before anything else can fail on it. The soft note (everything is there, it is
    // just not Chrome or Edge) can be dismissed for good; the others come back until the browser can do it.
    (function () {
      const note = $('browser-note');
      if (!note || typeof window === 'undefined') return;
      const pb = browserProblems(window);
      let text = '';
      if (pb.fatal.length) text = 'This browser cannot run Voice FX Studio: it has no ' + andList(pb.fatal) + '. Open the file in a current Chrome or Edge.';
      else if (pb.partial.length) text = 'In this browser ' + andList(pb.partial) + ' will not work. Voice FX Studio is made for Chrome and Edge.';
      else if (!pb.chromium) text = 'Voice FX Studio is made and tested for Chrome and Edge. In this browser some parts may not work, saving sessions from a file on disk among them.';
      if (!text) return;
      const soft = !pb.fatal.length && !pb.partial.length;
      try {
        if (soft && localStorage.getItem('vfx_browser_note') === '1') return;
      } catch (_) {}
      $('browser-note-text').textContent = text;
      note.classList.toggle('error', pb.fatal.length > 0);
      note.hidden = false;
      $('btn-browser-note-ok').addEventListener('click', function () {
        note.hidden = true;
        try {
          if (soft) localStorage.setItem('vfx_browser_note', '1');
        } catch (_) {}
      });
    })();

    // First run: a short "Start here" until it is dismissed
    const elFirstRun = $('first-run');
    try {
      if (elFirstRun && !localStorage.getItem('vfx_seen_intro')) elFirstRun.hidden = false;
    } catch (_) {}
    const elFirstRunOk = $('btn-first-run-ok');
    if (elFirstRunOk) {
      elFirstRunOk.addEventListener('click', function () {
        elFirstRun.hidden = true;
        try {
          localStorage.setItem('vfx_seen_intro', '1');
        } catch (_) {}
      });
    }

    // Another tab still has the old storage version open: the upgrade waits until it is closed
    onDbBlocked = function () {
      showToast('Voice FX Studio is open in another tab with an older version. Close that tab so this one can use the browser storage.', null, { sticky: true });
    };

    // Load default Sample Voice on startup so user can audition presets right away; then the start-up state
    // is the first undo point, and unsaved work from last time is offered back
    const initialVoice = VFX.Recorder.generateDemoVoice(engine.SR);
    loadAudioSamples(initialVoice, 'Sample voice').then(function () {
      startupKey = sessionKey();
      commitChange();
      return checkRecovery();
    }).catch(function (err) {
      setStatus('Start-up problem: ' + (err && err.message ? err.message : err));
    });
    renderSessions();

    const api = {
      engine: engine,
      recorder: recorder,
      loadAudioSamples: loadAudioSamples,
      showTab: showTab,
      getActiveTab: function () { return activeTab; },
      // Puts a built-in preset into its layer (replacing what was there; never toggles off)
      applyPresetById: async function (id) {
        const found = VFX.findPreset(id);
        if (!found) throw new Error('Preset not found: ' + id);
        await setLayer(VFX.presetLayer(found), found);
      },
      // layers: { character: 'chipmunk', effect: null, background: ['scene-rain', 'sound-dog'] };
      // replaces the whole stack and clears tweaks
      // Part-time layer of the selected voice: from / to in seconds of its recording; null = whole voice
      setLayerRange: function (layerId, from, to) {
        return setLayerRange(layerId, from === null || from === undefined ? null : { from: from, to: to });
      },
      setLayers: async function (layers) {
        layerSlots = slotsFromIds(layers);
        tweaks = {};
        await applyLayers();
      },
      getLayers: currentLayerIds,
      getTweaks: function () { return Object.assign({}, tweaks); },
      countTweaks: countTweaks,
      resetAll: resetAll,
      setParam: function (id, val, immediate) {
        engine.setParam(id, val, immediate !== false);
        if (VFX.PARAM_MAP[id] && VFX.PARAM_MAP[id].kind !== 'export') {
          tweaks[id] = engine.params[id];
        }
        syncControlsFromEngine();
        afterParamChange(id, true);
      },
      exportNow: triggerDownload,
      // Clips
      splitAtPlayhead: splitAtPlayhead,
      selectClip: function (i, k) { clipSel = { voice: i, k: k }; renderClipTools(); drawTimeline(); },
      copyClip: function () { return copyClip(false); },
      cutClip: function () { return copyClip(true); },
      pasteClip: pasteClip,
      deleteClip: deleteClip,
      moveClip: function (i, k, at) { const list = engine.getClips(i); if (!list[k]) return false; list[k].at = at; return applyClips(i, list, list[k]); },
      resetClips: resetClips,
      getClips: function (i) { return engine.getClips(i); },
      getSelectedClip: function () { return clipSel ? { voice: clipSel.voice, k: clipSel.k } : null; },
      saveFolderName: function () { return saveFolder ? saveFolder.name : null; },
      // AI edition (null in Lite / Full)
      ai: aiUi ? aiUi.api : null,
      renderCustomPresets: renderCustomPresets,
      // Stacked voices
      addVoice: addVoice,
      duplicateVoice: duplicateVoice,
      removeVoice: function (i) { return removeVoice(i, false); },
      moveVoice: moveVoice,
      setVoicePlace: setVoicePlace,
      saveSession: function (name) { return saveSession(name, false); },
      openSession: function (name) { return openSession(name, false); },
      deleteSession: function (name) { return deleteSession(name, false); },
      listSessions: function () { return SessionStore.list(); },
      saveSessionFile: saveSessionFile,
      openSessionText: function (text) { return openSessionText(text, false); },
      getSessionName: function () { return sessionName; },
      newSession: newSession,
      deleteAllLocalData: function () { return deleteAllLocalData(false); },
      selectVoice: selectVoice,
      renameVoice: renameVoice,
      setVoiceStart: setVoiceStart,
      setVoiceMuted: setVoiceMuted,
      getActiveVoice: function () { return activeVoice; },
      getVoices: function () {
        storeActiveView();
        const tl = engine.getTimeline();
        return voiceStates.map(function (v, i) {
          const info = engine.getVoice(i) || {};
          return {
            name: v.name,
            active: i === activeVoice,
            layers: VFX.VOICE_LAYERS.reduce(function (o, id) { o[id] = v.slots[id] ? v.slots[id].id : null; return o; }, {}),
            tweaks: Object.assign({}, v.tweaks),
            ranges: JSON.parse(JSON.stringify(v.ranges || {})),
            ownPlace: Boolean(v.place),
            place: v.place ? {
              space: v.place.slots.space ? v.place.slots.space.id : null,
              background: (v.place.slots.background || []).map(function (p) { return p ? p.id : null; }),
            } : null,
            at: info.at,
            muted: Boolean(info.muted),
            hasAudio: Boolean(info.hasAudio),
            timeline: tl && tl.voices ? tl.voices[i] || null : null,
          };
        });
      },
      exportVoice: function (i) { return triggerDownload({ voice: i }); },
      exportAll: downloadAllFiles,
      // Undo / redo and autosave
      undo: undo,
      redo: redo,
      historySize: function () { return { undo: undoStack.length, redo: redoStack.length }; },
      settle: function () { if (commitTimer) commitChange(); return runAutosave(); },
      hasRecovered: function () { return Boolean(recovered); },
      restoreRecovered: restoreRecovered,
      discardRecovered: discardRecovered,
      workIsSafe: workIsSafe,
      showToast: showToast,
      diagnostics: diagnosticsText,
      problems: function () { return errorLog.slice(); },
    };
    VFX.app = api;
    return api;
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initApp);
    } else {
      initApp();
    }
  }

  VFX.initApp = initApp;
  VFX.formatParamValue = formatParamValue;

  if (typeof module === 'object' && module.exports) {
    module.exports = VFX;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : window));
