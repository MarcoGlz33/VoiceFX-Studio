(function (root) {
  'use strict';

  const VFX = (root.VFX = root.VFX || {});

  // Self-contained worker entry point (no outer scope references allowed)
  function workerMain(scope, DSP, SC, lameLib) {
    function collectTransferables(val, list) {
      if (!val) return;
      if (ArrayBuffer.isView(val) && val.buffer instanceof ArrayBuffer) {
        if (list.indexOf(val.buffer) === -1) list.push(val.buffer);
      } else if (Array.isArray(val)) {
        for (let i = 0; i < val.length; i++) collectTransferables(val[i], list);
      }
    }

    function send(msg, transfer) {
      // Note: self.postMessage.length is 1 in real workers, so we cannot feature-detect the
      // transfer argument by arity; just try it and fall back to a structured-clone copy.
      if (transfer && transfer.length > 0) {
        try {
          scope.postMessage(msg, transfer);
          return;
        } catch (_) {
          // Fallback if environment postMessage doesn't take transfer list
        }
      }
      scope.postMessage(msg);
    }

    // Jobs wait in a queue and run one at a time, a moment after they arrive: a newer job with the same `key`
    // (e.g. a newer render of the same voice) drops the older ones that have not started yet
    const queue = [];
    let draining = false;
    scope.onmessage = function (ev) {
      const msg = ev && ev.data ? ev.data : ev;
      if (!msg || typeof msg !== 'object') return;
      if (msg.key) {
        for (let i = queue.length - 1; i >= 0; i--) {
          if (queue[i].key === msg.key) {
            send({ id: queue[i].id, superseded: true });
            queue.splice(i, 1);
          }
        }
      }
      queue.push(msg);
      if (!draining) {
        draining = true;
        setTimeout(drain, 0);
      }
    };

    function drain() {
      const msg = queue.shift();
      if (msg) runJob(msg);
      if (queue.length) setTimeout(drain, 0);
      else draining = false;
    }

    function runJob(msg) {
      const id = msg.id;
      const type = msg.type;

      try {
        let result;
        const sr = msg.sr || DSP.SR;

        switch (type) {
          case 'voice': {
            const input = msg.x || msg.input;
            const params = msg.params || msg.p || {};
            result = DSP.processVoice(input, sr, params);
            break;
          }
          case 'scene': {
            const sceneId = msg.sceneId || msg.scene || msg.name || 'none';
            const seconds = msg.seconds || msg.duration || 4;
            const seed = msg.seed || 2025;
            result = SC.renderScene(sceneId, sr, seconds, seed, msg.opts || null);
            break;
          }
          case 'stinger': {
            const stingerId = msg.stingerId || msg.stinger || msg.name || 'none';
            const seed = msg.seed || 3030;
            result = SC.renderStinger(stingerId, sr, seed);
            break;
          }
          case 'noise': {
            const noiseType = msg.noiseType || msg.noise || msg.kind || 'none';
            const seconds = msg.seconds || msg.duration || 2;
            const seed = msg.seed || 4040;
            result = SC.renderNoise(noiseType, sr, seconds, seed);
            break;
          }
          case 'ir': {
            const irType = msg.irType || msg.reverbType || msg.kind || 'none';
            const seed = msg.seed || 1001;
            result = DSP.makeIR(sr, irType, seed);
            break;
          }
          case 'wav': {
            const channels = msg.channels || [msg.x || new Float32Array(0)];
            result = DSP.encodeWav(channels, sr, msg.bits);
            break;
          }
          case 'mp3': {
            const channels = msg.channels || [msg.x || new Float32Array(0)];
            const kbps = msg.kbps || msg.bitrate || 192;
            result = DSP.encodeMp3(channels, sr, kbps, lameLib, function (progress) {
              send({ id: id, progress: progress });
            });
            break;
          }
          default:
            throw new Error('Unknown worker task type: ' + type);
        }

        const transfer = [];
        collectTransferables(result, transfer);
        send({ id: id, ok: true, result: result }, transfer);
      } catch (err) {
        send({
          id: id,
          ok: false,
          error: (err && err.message) ? err.message : String(err),
        });
      }
    }
  }

  function workerSource() {
    const lameFn = (typeof lamejs === 'function')
      ? lamejs
      : (root && typeof root.lamejs === 'function' ? root.lamejs : null);
    const lameBlock = lameFn
      ? (lameFn.toString() + '\nlamejs();\n')
      : '';
    return (
      lameBlock +
      'var DSP = {}, SC = {};\n' +
      '(' + VFX.defineDSP.toString() + ')(DSP);\n' +
      '(' + VFX.defineScenes.toString() + ')(SC, DSP);\n' +
      '(' + workerMain.toString() + ')(typeof self !== "undefined" ? self : globalThis, DSP, SC, typeof lamejs !== "undefined" ? lamejs : null);\n'
    );
  }

  // A small pool of workers, so several voices render at once. A job with a key always goes to the same worker
  // (a newer job with that key can then drop the older one from that worker's queue); other jobs go to the least
  // busy worker. Workers start when they are first needed.
  const POOL_SIZE = (function () {
    const cores = typeof navigator !== 'undefined' && navigator.hardwareConcurrency ? navigator.hardwareConcurrency : 2;
    return Math.max(1, Math.min(4, cores - 1));
  })();
  const slots = [];              // slot -> { w } (a worker) or undefined
  let workerUrl = null;
  let workerBroken = false;      // the browser refused to start a worker: jobs run in this page instead
  let nextReqId = 0;
  const pendingReqs = new Map(); // id -> { resolve, reject, onProgress, msg, timeoutMs, timer, slot }

  // A job the worker dropped because a newer one with the same key arrived
  function supersededError() {
    const e = new Error('Superseded by a newer request');
    e.name = 'SupersededError';
    e.superseded = true;
    return e;
  }

  // Seconds of audio a job works on (for its time limit)
  function jobSeconds(msg) {
    const sr = Number(msg.sr) || 44100;
    let n = 0;
    if (msg.x && msg.x.length) n = msg.x.length;
    if (Array.isArray(msg.channels) && msg.channels[0]) n = Math.max(n, msg.channels[0].length);
    return Math.max(n / sr, Number(msg.seconds) || 0);
  }

  function startTimer(id, entry) {
    clearTimeout(entry.timer);
    entry.timer = setTimeout(function () { onTimeout(id); }, entry.timeoutMs);
  }

  function dropWorker(slot) {
    const s = slots[slot];
    if (s && s.w) {
      try { s.w.terminate(); } catch (_) {}
    }
    slots[slot] = undefined;
  }

  // A job ran far too long (its worker hangs): it fails, that worker is replaced, and the other jobs it had are
  // sent again to the new one (those whose arrays were handed over cannot be: they fail too)
  function onTimeout(id) {
    const entry = pendingReqs.get(id);
    if (!entry) return;
    pendingReqs.delete(id);
    const e = new Error('Processing took too long and was stopped. Try again, or use a shorter recording.');
    e.name = 'TimeoutError';
    entry.reject(e);
    const slot = entry.slot;
    dropWorker(slot);
    const w = workerAt(slot);
    pendingReqs.forEach(function (other, otherId) {
      if (other.slot !== slot) return;
      if (w && other.msg) {
        startTimer(otherId, other);
        w.postMessage(other.msg);
      } else {
        pendingReqs.delete(otherId);
        clearTimeout(other.timer);
        other.reject(new Error('Audio processing was restarted; please try again.'));
      }
    });
  }

  // The worker in a slot, started when needed; null when workers are not available
  function workerAt(slot) {
    if (slots[slot]) return slots[slot].w;
    if (workerBroken) return null;
    if (typeof Worker === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) return null;
    let w;
    try {
      if (!workerUrl) workerUrl = URL.createObjectURL(new Blob([workerSource()], { type: 'application/javascript' }));
      w = new Worker(workerUrl);
    } catch (_) {
      workerBroken = true;
      return null;
    }
    w.onmessage = function (ev) {
      const msg = ev.data;
      if (!msg || !pendingReqs.has(msg.id)) return;
      const entry = pendingReqs.get(msg.id);
      if (typeof msg.progress === 'number') {
        if (entry.onProgress) entry.onProgress(msg.progress);
        startTimer(msg.id, entry);
        return;
      }
      pendingReqs.delete(msg.id);
      clearTimeout(entry.timer);
      if (msg.superseded) entry.reject(supersededError());
      else if (msg.ok) entry.resolve(msg.result);
      else entry.reject(new Error(msg.error || 'Worker error'));
    };
    // The worker crashed (out of memory, a bug): every job it had fails, the next call starts a new one
    const fail = function (ev) {
      const message = 'Audio processing stopped (' + ((ev && ev.message) ? ev.message : 'the worker crashed') + ')';
      if (slots[slot] && slots[slot].w === w) dropWorker(slot);
      pendingReqs.forEach(function (entry, id) {
        if (entry.slot !== slot) return;
        pendingReqs.delete(id);
        clearTimeout(entry.timer);
        entry.reject(new Error(message));
      });
    };
    w.onerror = function (ev) {
      if (ev && ev.preventDefault) ev.preventDefault();
      fail(ev);
    };
    w.onmessageerror = fail;
    slots[slot] = { w: w };
    return w;
  }

  // The slot a job goes to: the slot of a job with the same key still waiting or running (so the newer one
  // drops it there), else the one with the fewest jobs (a started slot first). A fixed slot per key hash put two
  // voices whose keys collided on one worker, one after the other, while the other workers sat idle.
  function pickSlot(key) {
    const load = new Array(POOL_SIZE).fill(0);
    let same = -1;
    pendingReqs.forEach(function (entry) {
      load[entry.slot] = (load[entry.slot] || 0) + 1;
      if (key && entry.key === key) same = entry.slot;
    });
    if (same !== -1) return same;
    let best = 0;
    for (let s = 1; s < POOL_SIZE; s++) {
      if (load[s] < load[best] || (load[s] === load[best] && slots[s] && !slots[best])) best = s;
    }
    return best;
  }

  // Call worker RPC (or in-process fallback when Worker is unavailable, e.g. Node).
  // opts.key: a newer call with the same key drops this one while it still waits (it rejects with
  // err.superseded). opts.transfer: hand the payload's typed arrays (x, channels) to the worker instead of
  // copying them; the caller must not use them afterwards.
  function call(type, payload, onProgress, opts) {
    payload = payload || {};
    opts = opts || {};
    const slot = pickSlot(opts.key);
    const w = workerAt(slot);
    if (w) {
      return new Promise(function (resolve, reject) {
        const id = ++nextReqId;
        const msg = Object.assign({}, payload, { id: id, type: type });
        if (opts.key) msg.key = opts.key;
        // Generous: a minute plus a second per second of audio (normal work runs 15-40x faster than that)
        const entry = { resolve: resolve, reject: reject, onProgress: onProgress, msg: msg, timeoutMs: 60000 + 1000 * jobSeconds(msg), slot: slot, key: opts.key || null };
        pendingReqs.set(id, entry);
        startTimer(id, entry);
        const transfer = [];
        if (opts.transfer) {
          [payload.x].concat(payload.channels || []).forEach(function (a) {
            if (a && a.buffer instanceof ArrayBuffer && a.byteOffset === 0 && a.byteLength === a.buffer.byteLength && transfer.indexOf(a.buffer) === -1) {
              transfer.push(a.buffer);
            }
          });
        }
        try {
          w.postMessage(msg, transfer);
        } catch (_) {
          w.postMessage(msg);
        }
        // A transferred array is gone from this side, so a restarted worker could not be sent it again
        if (transfer.length) entry.msg = null;
      });
    }

    // Fallback for non-Worker environments (Node tests)
    return new Promise(function (resolve, reject) {
      const id = ++nextReqId;
      const fakeScope = {
        postMessage: function (res) {
          if (typeof res.progress === 'number') {
            if (onProgress) onProgress(res.progress);
            return;
          }
          if (res.ok) resolve(res.result);
          else reject(new Error(res.error || 'Worker error'));
        },
      };
      const lameFn = (typeof lamejs === 'function')
        ? lamejs
        : (root && typeof root.lamejs === 'function' ? root.lamejs : null);
      workerMain(fakeScope, VFX.DSP, VFX.SC, lameFn);
      fakeScope.onmessage({ data: Object.assign({}, payload, { id: id, type: type }) });
    });
  }

  function terminateWorker() {
    for (let s = 0; s < POOL_SIZE; s++) dropWorker(s);
    pendingReqs.forEach(function (entry) { clearTimeout(entry.timer); });
    pendingReqs.clear();
  }
  VFX.WORKER_POOL_SIZE = POOL_SIZE;

  VFX.workerMain = workerMain;
  VFX.workerSource = workerSource;
  VFX.call = call;
  VFX.terminateWorker = terminateWorker;

  if (typeof module === 'object' && module.exports) {
    module.exports = VFX;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : window));
