(function (root) {
  'use strict';

  // Saved data that comes back from outside the running page (localStorage, preset files from coworkers,
  // session files, older versions of the app) is checked and rebuilt here before the app uses it: only known
  // fields, of the right types, within limits. Nothing in here touches the DOM, so it is tested in Node.
  const VFX = (root.VFX = root.VFX || {});

  // The app's version (About, saved files) and the newest session format it reads and writes
  VFX.APP_VERSION = '1.2.1';
  VFX.SESSION_VERSION = 1;

  // Throws when a session (browser, file or autosave) is in a newer format than this app understands
  function checkSessionVersion(s) {
    const v = Number(s && s.version);
    if (Number.isFinite(v) && v > VFX.SESSION_VERSION) {
      throw new Error('This session was saved by a newer version of Voice FX Studio' + (s.app ? ' (' + cleanName(s.app, 20) + ')' : '') +
        '. Open it with that version.');
    }
  }
  VFX.checkSessionVersion = checkSessionVersion;

  const MAX_PRESETS = 500;
  const NAME_MAX = 60;
  const VOICE_NAME_MAX = 40;
  const ID_MAX = 80;

  function isObj(v) {
    return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
  }
  function own(o, k) {
    return Object.prototype.hasOwnProperty.call(o, k);
  }
  // Display name: no control characters, single spaces, trimmed, at most `max` characters
  function cleanName(v, max) {
    if (typeof v !== 'string' && typeof v !== 'number') return '';
    return String(v).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max || NAME_MAX);
  }
  // A preset id as stored (unknown ids are dropped later, when the layers are looked up)
  function presetId(v) {
    return typeof v === 'string' && v.length > 0 && v.length <= ID_MAX ? v : null;
  }
  function soundIds(v) {
    const n = (VFX.SOUND_SLOTS || []).length || 5;
    const list = Array.isArray(v) ? v : [v];
    const out = [];
    for (let k = 0; k < n; k++) out.push(k < list.length ? presetId(list[k]) : null);
    return out;
  }

  // Known, non-export settings of src (that pass `test`), clamped to their schema
  function cleanParams(src, test) {
    const out = {};
    if (!isObj(src)) return out;
    for (let i = 0; i < VFX.PARAMS.length; i++) {
      const schema = VFX.PARAMS[i];
      if (schema.kind === 'export' || !own(src, schema.id)) continue;
      if (test && !test(schema.id)) continue;
      out[schema.id] = VFX.sanitizeParam(schema, src[schema.id]);
    }
    return out;
  }
  const isVoice = function (id) { return VFX.paramScope(id) === 'voice'; };
  const isPlace = function (id) { return VFX.isPlaceParam(id); };
  const isGlobal = function (id) { return !isVoice(id) && !isPlace(id); };

  // { character: id, expression: id, ..., background: [id, ...] } for the given layer ids
  function cleanLayers(src, layerIds) {
    const out = {};
    if (!isObj(src)) return out;
    for (let i = 0; i < VFX.LAYERS.length; i++) {
      const layer = VFX.LAYERS[i];
      if (layerIds && layerIds.indexOf(layer.id) === -1) continue;
      if (!own(src, layer.id)) continue;
      out[layer.id] = layer.multi ? soundIds(src[layer.id]) : presetId(src[layer.id]);
    }
    return out;
  }

  // Part-time layers: { layerId: { from, to } } in seconds of the recording
  function cleanRanges(src) {
    const out = {};
    if (!isObj(src)) return out;
    for (let k = 0; k < VFX.VOICE_LAYERS.length; k++) {
      const id = VFX.VOICE_LAYERS[k];
      const r = src[id];
      if (!isObj(r)) continue;
      const from = Number(r.from);
      const to = Number(r.to);
      if (Number.isFinite(from) && Number.isFinite(to) && from >= 0 && to > from && to <= 86400) out[id] = { from: from, to: to };
    }
    return out;
  }

  // Preset definitions saved with a combo or a session ({ id: { name, layer, params } }, see presetDefs): known
  // ids only (at most 16), a name, a layer that exists, settings clamped to their schema
  const DEFS_MAX = 16;
  function cleanDefs(src) {
    const out = {};
    if (!isObj(src)) return out;
    const ids = Object.keys(src);
    let n = 0;
    for (let i = 0; i < ids.length && n < DEFS_MAX; i++) {
      const id = presetId(ids[i]);
      const d = src[ids[i]];
      if (!id || !isObj(d) || !isObj(d.params)) continue;
      const layer = typeof d.layer === 'string' && isObj(VFX.LAYER_MAP) && own(VFX.LAYER_MAP, d.layer) ? d.layer : null;
      out[id] = { name: cleanName(d.name), layer: layer, params: cleanParams(d.params) };
      n++;
    }
    return out;
  }

  // A place (shared, or a voice's own): { layers: { space, background: [...] }, presets, tweaks }
  function cleanPlace(src) {
    if (!isObj(src)) return null;
    const layers = isObj(src.layers) ? src.layers : {};
    return {
      layers: { space: presetId(layers.space), background: soundIds(layers.background) },
      presets: cleanDefs(src.presets),
      tweaks: cleanParams(src.tweaks, isPlace),
    };
  }

  // One voice of a combo preset or a session (without its recording)
  function cleanVoiceSetup(src) {
    return {
      name: cleanName(src.name, VOICE_NAME_MAX),
      layers: cleanLayers(src.layers, VFX.VOICE_LAYERS),
      presets: cleanDefs(src.presets),
      tweaks: cleanParams(src.tweaks, isVoice),
      ranges: cleanRanges(src.ranges),
      place: cleanPlace(src.place),
    };
  }

  // A saved preset ({ name, layers, params } or a whole combo with voices / shared / globalTweaks), or null
  // when it is not one
  function normalizeCustomPreset(raw) {
    if (!isObj(raw)) return null;
    const name = cleanName(raw.name, NAME_MAX);
    if (!name) return null;
    const entry = { name: name, params: cleanParams(raw.params) };
    if (isObj(raw.layers)) entry.layers = cleanLayers(raw.layers);
    if (Array.isArray(raw.voices)) {
      const voices = raw.voices.slice(0, VFX.MAX_VOICES || 6).filter(isObj).map(cleanVoiceSetup);
      // A combo needs two voices or more; a single voice is just its layers and params
      if (voices.length > 1) {
        entry.voices = voices;
        entry.shared = cleanPlace(raw.shared) || { layers: { space: null, background: soundIds([]) }, tweaks: {} };
        entry.globalTweaks = cleanParams(raw.globalTweaks, isGlobal);
      }
    }
    return entry;
  }

  // A list of saved presets: the valid ones, one per name (the last wins), at most MAX_PRESETS.
  // Returns { presets, skipped }.
  function normalizePresetList(list) {
    const byName = new Map();
    let skipped = 0;
    const src = Array.isArray(list) ? list : [];
    for (let i = 0; i < src.length; i++) {
      const p = normalizeCustomPreset(src[i]);
      if (!p) {
        skipped++;
        continue;
      }
      byName.delete(p.name);
      byName.set(p.name, p);
    }
    let presets = Array.from(byName.values());
    if (presets.length > MAX_PRESETS) {
      skipped += presets.length - MAX_PRESETS;
      presets = presets.slice(presets.length - MAX_PRESETS);
    }
    return { presets: presets, skipped: skipped };
  }

  // The presets in a shared presets file ({ version, presets: [...] } or a bare list); throws when it is not one
  function parsePresetsFile(text) {
    let data;
    try {
      data = JSON.parse(text);
    } catch (_) {
      throw new Error('This is not a presets file (it is not valid JSON).');
    }
    const list = Array.isArray(data) ? data : (isObj(data) && Array.isArray(data.presets) ? data.presets : null);
    if (!list) throw new Error('This is not a presets file (no list of presets in it).');
    return normalizePresetList(list);
  }

  // Preset definitions saved with a session, so it reopens with the sound it was saved with after a newer
  // version of the app retunes or removes a built-in preset.
  // { presetId: { name, layer, params } } for the presets in slots ({ layerId: preset, or a list of them })
  function presetDefs(slots) {
    const out = {};
    if (!isObj(slots)) return out;
    const keys = Object.keys(slots);
    for (let i = 0; i < keys.length; i++) {
      const v = slots[keys[i]];
      const list = Array.isArray(v) ? v : [v];
      for (let k = 0; k < list.length; k++) {
        const p = list[k];
        if (!isObj(p) || typeof p.id !== 'string' || own(out, p.id)) continue;
        out[p.id] = { name: cleanName(p.name), layer: VFX.presetLayer ? VFX.presetLayer(p) : null, params: Object.assign({}, p.params) };
      }
    }
    return out;
  }

  function sameParams(a, b) {
    const ka = Object.keys(a);
    if (ka.length !== Object.keys(b).length) return false;
    for (let i = 0; i < ka.length; i++) {
      if (!own(b, ka[i]) || String(a[ka[i]]) !== String(b[ka[i]])) return false;
    }
    return true;
  }

  // The preset for an id saved in a session: the app's own, or, when the definition saved with the session
  // differs from it (or the app no longer has that preset), a copy with the saved values marked savedVersion.
  // null when neither is known.
  function presetFromSaved(id, defs) {
    const found = typeof id === 'string' && VFX.findPreset ? VFX.findPreset(id) : null;
    const def = typeof id === 'string' && isObj(defs) && own(defs, id) && isObj(defs[id]) ? defs[id] : null;
    if (!def || !isObj(def.params)) return found;
    const params = cleanParams(def.params);
    if (found && sameParams(cleanParams(found.params), params)) return found;
    const layer = found ? VFX.presetLayer(found)
      : (typeof def.layer === 'string' && isObj(VFX.LAYER_MAP) && own(VFX.LAYER_MAP, def.layer) ? def.layer : null);
    if (!layer) return found;
    const base = found || { id: id, name: cleanName(def.name) || id, category: '', desc: '' };
    return Object.assign({}, base, { layer: layer, params: params, savedVersion: true });
  }

  VFX.normalizeCustomPreset = normalizeCustomPreset;
  VFX.normalizePresetList = normalizePresetList;
  VFX.parsePresetsFile = parsePresetsFile;
  VFX.Store = {
    presetDefs: presetDefs,
    presetFromSaved: presetFromSaved,
    cleanDefs: cleanDefs,
    cleanName: cleanName,
    cleanParams: cleanParams,
    cleanLayers: cleanLayers,
    cleanRanges: cleanRanges,
    cleanPlace: cleanPlace,
    cleanVoiceSetup: cleanVoiceSetup,
    MAX_PRESETS: MAX_PRESETS,
  };

  if (typeof module === 'object' && module.exports) {
    module.exports = VFX;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : window));
