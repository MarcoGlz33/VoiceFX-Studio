(function (root) {
  'use strict';

  const VFX = (root.VFX = root.VFX || {});

  // The AI edition's page side (only VoiceFX-AI.html has this file): the AI models folder (picked once with the
  // folder picker, remembered like Save to; or chosen as files), the AI worker (src/js/ai-worker.js, made from
  // function text like the audio worker) and its jobs. The models never travel anywhere: the worker reads the files
  // from the folder on this computer. ONNX Runtime Web is in this file as text (#vfx-ort-runtime) and deflated
  // WebAssembly (#vfx-ort-wasm), both only read when an AI job first runs.
  if (typeof document === 'undefined') return;
  if (!document.getElementById('vfx-ort-runtime')) return;

  const core = VFX.defineAI({});

  // The files each feature reads from the models folder (tools/get-ai-models.js lays them out like this)
  const KOKORO_VOICES = [
    'af_heart', 'af_alloy', 'af_aoede', 'af_bella', 'af_jessica', 'af_kore', 'af_nicole', 'af_nova', 'af_river', 'af_sarah', 'af_sky',
    'am_adam', 'am_echo', 'am_eric', 'am_fenrir', 'am_liam', 'am_michael', 'am_onyx', 'am_puck', 'am_santa',
    'bf_alice', 'bf_emma', 'bf_isabella', 'bf_lily', 'bm_daniel', 'bm_fable', 'bm_george', 'bm_lewis',
  ];
  // (Not cleanup/config.ini: Chrome and Edge refuse .ini names in a picked folder, "Name is not allowed", and
  // DeepFilterNet3's settings are built in: ai-core.js DFN.config defaults, which tests check against the file.)
  const NEEDS = {
    cleanup: ['cleanup/enc.onnx', 'cleanup/erb_dec.onnx', 'cleanup/df_dec.onnx'],
    whisper: ['onnx/encoder_model_fp16.onnx', 'onnx/decoder_model_merged_fp16.onnx', 'config.json', 'generation_config.json',
      'added_tokens.json', 'vocab.json', 'tokenizer.json'].map(function (f) { return 'whisper-large-v3-turbo/' + f; }),
    kokoro: ['kokoro-82m/onnx/model.onnx', 'kokoro-82m/tokenizer.json', 'pronunciation/us_gold.json', 'pronunciation/us_silver.json',
      'pronunciation/gb_gold.json', 'pronunciation/gb_silver.json', 'pronunciation/checkpoint20.npz']
      .concat(KOKORO_VOICES.map(function (v) { return 'kokoro-82m/voices/' + v + '.bin'; })),
  };
  const FEATURE_NAMES = { cleanup: 'Cleanup', whisper: 'Transcripts', kokoro: 'Voices from text' };
  // sizes of the files the manifest pins (VFX.AI_FILES, from tools/ai-models.json at build time): files chosen one
  // by one (no folders) are told apart by name and size
  const SIZES = VFX.AI_FILES || {};

  const VOICES = KOKORO_VOICES.map(function (id) {
    const name = id.slice(3).charAt(0).toUpperCase() + id.slice(4);
    return { id: id, name: name, accent: id.charAt(0) === 'a' ? 'American' : 'British', gender: id.charAt(1) === 'f' ? 'female' : 'male' };
  });

  // The folders tools/get-ai-models.js makes inside the models folder
  const MODEL_DIRS = ['cleanup', 'whisper-large-v3-turbo', 'kokoro-82m', 'pronunciation'];

  let folder = null;        // the folder the user picked (FileSystemDirectoryHandle)
  let home = null;          // where the model folders are: the picked folder, or a folder inside it (ai-models)
  let rootPath = '';        // that folder's path inside the picked one ('' when it is the picked folder)
  let inside = null;        // the picked folder is itself one model folder: its name ('cleanup', ...)
  let chosen = null;        // Map path -> File (files chosen with a file input)
  let permission = 'none';  // 'granted' | 'prompt' | 'denied' | 'none'
  let missing = {};         // feature -> the first file it lacks (features() fills it)
  const sent = new Set();   // paths already handed to the worker
  let worker = null;
  let nextId = 0;
  const pending = new Map();
  let gpuInfo;              // undefined until asked

  function prefs() { return VFX.PrefStore || null; }

  function b64ToBytes(b64) {
    const bin = atob(b64.replace(/\s+/g, ''));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function startWorker() {
    if (worker) return worker;
    const src = 'var AI = {};\n(' + VFX.defineAI.toString() + ')(AI);\n(' + VFX.aiWorkerMain.toString() + ')(self, AI);\n';
    worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
    const esm = document.getElementById('vfx-ort-runtime').textContent;
    const wasm = b64ToBytes(document.getElementById('vfx-ort-wasm').textContent);
    worker.postMessage({ type: 'runtime', esm: esm, wasm: wasm }, [wasm.buffer]);
    worker.onmessage = function (ev) {
      const msg = ev.data || {};
      const p = pending.get(msg.id);
      if (!p) return;
      if (typeof msg.progress === 'number') {
        if (p.onProgress) p.onProgress(msg.progress, msg.note || '');
        return;
      }
      pending.delete(msg.id);
      if (msg.ok) p.resolve(msg.result);
      else p.reject(new Error(msg.error || 'AI job failed'));
    };
    const fail = function (ev) {
      const err = new Error('The AI worker stopped (' + ((ev && ev.message) || 'it ran out of memory or crashed') + ').');
      pending.forEach(function (p) { p.reject(err); });
      pending.clear();
      try { worker.terminate(); } catch (_) {}
      worker = null;
      sent.clear();
    };
    worker.onerror = function (ev) { if (ev && ev.preventDefault) ev.preventDefault(); fail(ev); };
    return worker;
  }

  function job(type, payload, transfer, onProgress) {
    const w = startWorker();
    const id = ++nextId;
    return new Promise(function (resolve, reject) {
      pending.set(id, { resolve: resolve, reject: reject, onProgress: onProgress });
      w.postMessage(Object.assign({ id: id, type: type }, payload || {}), transfer || []);
    });
  }

  async function hasModelDirs(dir) {
    for (let i = 0; i < MODEL_DIRS.length; i++) {
      try {
        await dir.getDirectoryHandle(MODEL_DIRS[i]);
        return true;
      } catch (_) {}
    }
    return false;
  }

  // Where the model folders are, from the folder the user picked: that folder, or one inside it up to two levels
  // down (ai-models first: picking the folder that holds ai-models is an easy slip), or the picked folder is itself
  // one of the model folders (then that model works, the others need the folder above it)
  async function findRoot() {
    home = null;
    rootPath = '';
    inside = null;
    if (!folder || permission !== 'granted') return;
    if (await hasModelDirs(folder)) {
      home = folder;
      return;
    }
    if (MODEL_DIRS.indexOf(folder.name) !== -1) {
      inside = folder.name;
      return;
    }
    const search = async function (dir, prefix, depth) {
      const kids = [];
      try {
        for await (const entry of dir.values()) {
          if (entry.kind === 'directory' && !/^\.|^node_modules$/.test(entry.name)) kids.push(entry);
          if (kids.length >= 400) break;
        }
      } catch (_) {
        return false;
      }
      kids.sort(function (a, b) { return (b.name === 'ai-models') - (a.name === 'ai-models'); });
      for (let i = 0; i < kids.length; i++) {
        if (await hasModelDirs(kids[i])) {
          home = kids[i];
          rootPath = prefix + kids[i].name;
          return true;
        }
      }
      if (depth > 1) {
        for (let i = 0; i < Math.min(kids.length, 60); i++) if (await search(kids[i], prefix + kids[i].name + '/', depth - 1)) return true;
      }
      return false;
    };
    await search(folder, '', 2);
  }

  // A file of the models folder, or null when it is not there
  async function fileAt(path) {
    if (chosen) return chosen.get(path) || null;
    let dir = home;
    let parts = path.split('/');
    if (!dir && inside && parts[0] === inside) {
      dir = folder;
      parts = parts.slice(1);
    }
    if (!dir) return null;
    try {
      for (let i = 0; i < parts.length - 1; i++) dir = await dir.getDirectoryHandle(parts[i]);
      const fh = await dir.getFileHandle(parts[parts.length - 1]);
      return await fh.getFile();
    } catch (_) {
      return null;
    }
  }

  // The files a feature needs, handed to the worker (once); throws with what is missing
  async function provide(feature) {
    const need = NEEDS[feature];
    const missing = [];
    const give = {};
    for (let i = 0; i < need.length; i++) {
      const path = need[i];
      if (sent.has(path)) continue;
      const f = await fileAt(path);
      if (!f) missing.push(path);
      else give[path] = f;
    }
    if (missing.length) {
      const e = new Error(FEATURE_NAMES[feature] + ' needs ' + (missing.length === 1 ? 'a file' : missing.length + ' files') + ' the AI models folder does not have: ' +
        missing.slice(0, 3).join(', ') + (missing.length > 3 ? '...' : '') + '. Run tools/get-ai-models.js to get them.');
      e.name = 'AIModelsMissing';
      throw e;
    }
    if (Object.keys(give).length) {
      startWorker().postMessage({ type: 'files', files: give });
      Object.keys(give).forEach(function (p) { sent.add(p); });
    }
  }

  async function queryPermission(ask) {
    if (chosen) return (permission = 'granted');
    if (!folder) return (permission = 'none');
    if (typeof folder.queryPermission !== 'function') return (permission = 'granted');
    let state = await folder.queryPermission({ mode: 'read' });
    if (state === 'prompt' && ask && typeof folder.requestPermission === 'function') state = await folder.requestPermission({ mode: 'read' });
    const was = permission;
    permission = state;
    if (state === 'granted' && (was !== 'granted' || (!home && !inside))) await findRoot();
    return state;
  }

  function useFolder(handle) {
    folder = handle;
    home = null;
    rootPath = '';
    inside = null;
    chosen = null;
    permission = 'none';
    sent.clear();
    if (worker) { try { worker.terminate(); } catch (_) {} worker = null; }
  }

  // The features the folder has everything for: { cleanup: true, whisper: false, ... } (sizes checked where pinned);
  // what each one lacks goes to `missing`
  async function features() {
    const out = {};
    missing = {};
    const keys = Object.keys(NEEDS);
    for (let k = 0; k < keys.length; k++) {
      let ok = Boolean(folder || chosen) && permission === 'granted';
      if (ok) {
        for (let i = 0; i < NEEDS[keys[k]].length; i++) {
          const path = NEEDS[keys[k]][i];
          const f = await fileAt(path);
          if (!f || (SIZES[path] && f.size !== SIZES[path])) {
            ok = false;
            missing[keys[k]] = { path: path, found: Boolean(f) };
            break;
          }
        }
      }
      out[keys[k]] = ok;
    }
    return out;
  }

  VFX.AI = {
    available: true,
    core: core,
    voices: VOICES,
    featureNames: FEATURE_NAMES,
    canPickFolder: function () { return typeof window.showDirectoryPicker === 'function'; },
    folderName: function () { return chosen ? 'Chosen files' : folder ? folder.name + (rootPath ? ' › ' + rootPath.replace(/\//g, ' › ') : '') : null; },
    permission: function () { return permission; },
    // Where things stand: the model folders found (or not), the picked folder being one model folder, and the first
    // file each feature lacks ({ path, found: false, or true when it is there with the wrong size })
    where: function () {
      return { found: Boolean(chosen) || Boolean(home), inside: inside, missing: Object.assign({}, missing), folders: MODEL_DIRS.slice() };
    },

    // The folder picked last time (its handle stays in the browser; it may need a click to read it again)
    restore: async function () {
      const store = prefs();
      if (!store || chosen) return permission;
      try {
        const handle = await store.get('aiFolder');
        if (handle && !folder) folder = handle;
      } catch (_) {}
      return queryPermission(false);
    },
    // Ask again for permission to read the remembered folder (needs a click)
    allow: function () { return queryPermission(true); },
    pickFolder: async function () {
      if (!VFX.AI.canPickFolder()) throw new Error('This browser cannot pick folders; use Chrome or Edge.');
      const handle = await window.showDirectoryPicker({ id: 'voice-fx-ai-models', mode: 'read' });
      useFolder(handle);
      const store = prefs();
      if (store) await store.set('aiFolder', handle).catch(function () {});
      return queryPermission(true);
    },
    // A folder handle as if the picker had returned it (tests: the picker itself cannot be driven)
    _useHandle: function (handle) {
      useFolder(handle);
      return queryPermission(false);
    },
    forget: async function () {
      useFolder(null);
      permission = 'none';
      const store = prefs();
      if (store) await store.set('aiFolder', null).catch(function () {});
    },
    // Model files chosen in a file input (a folder with webkitdirectory, or the files themselves): mapped to their
    // places in the folder by their path inside it, or else by name and size
    useFiles: function (list) {
      const map = new Map();
      const all = [].concat(NEEDS.cleanup, NEEDS.whisper, NEEDS.kokoro);
      Array.prototype.forEach.call(list, function (f) {
        // in a chosen folder: the path from its model folder on (whichever folder above it was chosen)
        const parts = String(f.webkitRelativePath || '').split('/');
        let at = -1;
        for (let i = 0; i < parts.length - 1; i++) if (MODEL_DIRS.indexOf(parts[i]) !== -1) at = i;
        if (at !== -1) {
          map.set(parts.slice(at).join('/'), f);
          return;
        }
        const matches = all.filter(function (p) { return p.split('/').pop() === f.name && (!SIZES[p] || SIZES[p] === f.size); });
        if (matches.length === 1) map.set(matches[0], f);
      });
      useFolder(null);
      chosen = map;
      permission = 'granted';
      return map.size;
    },
    features: features,
    gpu: async function () {
      if (gpuInfo !== undefined) return gpuInfo;
      gpuInfo = await job('gpu').catch(function () { return false; });
      return gpuInfo;
    },

    // mono: the voice's recording (Float32Array, sr Hz). Each resolves with a new Float32Array at sr.
    clean: async function (mono, opts, onProgress) {
      await provide('cleanup');
      const audio = Float32Array.from(mono);
      const r = await job('clean', { audio: audio, sr: opts.sr, strength: opts.strength }, [audio.buffer], onProgress);
      return r.audio;
    },
    // -> { language, words: [{ text, start, end, prob }], segments }
    transcribe: async function (mono, opts, onProgress) {
      await provide('whisper');
      const audio = Float32Array.from(mono);
      return job('transcribe', { audio: audio, sr: opts.sr, language: opts.language || null, fillers: opts.fillers !== false }, [audio.buffer], onProgress);
    },
    // -> { audio, phonemes }
    speak: async function (text, opts, onProgress) {
      await provide('kokoro');
      return job('speak', { text: String(text || ''), voice: opts.voice, speed: opts.speed || 1, sr: opts.sr }, [], onProgress);
    },
    // Let go of the models on the graphics card (they load again when needed)
    release: function () { return worker ? job('release', { what: '' }) : Promise.resolve(true); },
  };
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : window));
