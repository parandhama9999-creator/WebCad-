// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* OCRTEXT: optional offline full-text OCR for scanned drawings, photos and image-only PDF pages.
 * Uses Tesseract.js (Apache-2.0) loaded lazily only from user-imported local files or after explicit
 * one-time download consent (cached in IndexedDB for offline reuse). Never silently overwrites measured
 * dimensions: recognized text is placed as editable TEXT on layer "Text (OCR)", with low-confidence
 * words marked in red (color 1). */
'use strict';
const OCRText = (() => {
  const LAYER = 'Text (OCR)', DEFAULT_LANGS = 'eng+rus', CONF_MIN = 60, DB_NAME = 'cadora_ocr_packs', STORE = 'files';
  const CDN_JS = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
  const CDN_LANG = (lang) => `https://cdn.jsdelivr.net/npm/@tesseract-ocr/tessdata_fast@4.1.0/${lang}.traineddata.gz`;
  const W = () => window.WebCAD, opt = (r) => (r && r.option) || null, req = (type, prompt, o = {}) => ({ type, prompt, ...o });
  const wait = (p) => window.DrawingViews.waitFor(p);
  const P = (x, y) => ({ x, y });
  let waiting = null, loadedMod = null;

  /* ================= pure helpers (unit-tested in Node) ================= */
  function parseLangs(raw) {
    const src = String(raw || '').toLowerCase().trim();
    if (!src) return DEFAULT_LANGS.split('+');
    const seen = new Set(), out = [];
    for (const part of src.split(/[+,\s]+/)) {
      const code = part.trim();
      if (!code || !/^[a-z]{3}(?:_[a-z]+)?$/.test(code) || seen.has(code)) continue;
      seen.add(code);
      out.push(code);
    }
    return out.length ? out : DEFAULT_LANGS.split('+');
  }

  function extractCallouts(text) {
    const s = String(text || '');
    const uniq = (m) => [...new Set((m || []).map((v) => v.replace(/\s+/g, ' ').trim()).filter(Boolean))];
    return {
      threads: uniq(s.match(/\bM\d+(?:\.\d+)?(?:\s*[x×]\s*\d+(?:\.\d+)?)?(?:\s*-\s*[4-8][A-Za-z]{1,2})?\b/g)),
      diameters: uniq(s.match(/[Øø⌀]\s*\d+(?:[.,]\d+)?(?:\s*[±+-]\s*\d+(?:[.,]\d+)?)?/g)),
      radii: uniq(s.match(/\bR\s*\d+(?:[.,]\d+)?(?:\s*[±+-]\s*\d+(?:[.,]\d+)?)?\b/g)),
      roughness: uniq(s.match(/\bRa\s*\d+(?:[.,]\d+)?\b/gi)),
      quantities: uniq(s.match(/\b\d+\s*(?:places?|holes?|отв\.?|места?|[x×])(?=$|[\s,.;:)\]])(?![\s-]+(?:GOST|ГОСТ|DIN|ISO|ASTM|EN|SAE|AISI)\b)/gi)),
    };
  }

  /* Map OCR word/line boxes (top-down pixels) to CAD TEXT entities (y-up drawing coordinates). */
  function placeWords(words, meta, opts = {}) {
    const k = meta.k > 0 ? meta.k : 1;
    const w = meta.w || 1, h = meta.h || 1;
    const ox = meta.x || 0, oy = meta.y || 0;
    const rot = meta.rot || 0, co = Math.cos(rot), si = Math.sin(rot);
    const scaleX = opts.scaleX || 1, scaleY = opts.scaleY || 1;
    const confMin = typeof opts.confMin === 'number' ? opts.confMin : CONF_MIN;
    const layer = opts.layer || LAYER;
    const out = [];
    for (const item of words || []) {
      const text = String((item && item.text) || '').replace(/\s+/g, ' ').trim();
      if (!text) continue;
      const bb = item.bbox || item;
      if (![bb.x0, bb.y0, bb.x1, bb.y1].every((v) => typeof v === 'number' && Number.isFinite(v))) continue;
      const conf = typeof item.confidence === 'number' ? item.confidence : 100;
      const xPx = bb.x0 / scaleX;
      const yBottomPx = h - bb.y1 / scaleY;
      const hPx = Math.max(4, (bb.y1 - bb.y0) / scaleY);
      const lx = xPx * k, ly = yBottomPx * k;
      const tx = ox + lx * co - ly * si;
      const ty = oy + lx * si + ly * co;
      const ent = {
        type: 'text',
        x: tx,
        y: ty,
        h: Math.max(0.5, +(hPx * k * 0.85).toPrecision(4)),
        text,
        rot,
        layer,
        ocrConf: Math.round(conf),
      };
      if (conf < confMin) ent.color = 1;
      out.push(ent);
    }
    return out;
  }

  /* ================= image pre-processing for small/soft scans ================= */
  function preprocessCanvas(src, opts = {}) {
    const minW = opts.minWidth || 1600, maxW = opts.maxWidth || 3200;
    const scale = src.width < minW ? Math.min(2.5, Math.min(maxW, minW) / Math.max(1, src.width)) : 1;
    const cw = Math.max(1, Math.round(src.width * scale));
    const ch = Math.max(1, Math.round(src.height * scale));
    const c = document.createElement('canvas');
    c.width = cw; c.height = ch;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, cw, ch);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, 0, 0, cw, ch);
    /* mild grayscale + percentile contrast stretch for clearer OCR */
    const img = ctx.getImageData(0, 0, cw, ch), d = img.data, hist = new Uint32Array(256);
    const n = cw * ch;
    for (let i = 0, j = 0; i < n; i++, j += 4) {
      const g = (d[j] * 77 + d[j + 1] * 151 + d[j + 2] * 28) >> 8;
      d[j] = g;
      if ((i & 3) === 0) hist[g]++;
    }
    const total = Math.ceil(n / 4);
    let acc = 0, lo = 0, hi = 255;
    while (lo < 250 && (acc += hist[lo]) < total * 0.01) lo++;
    acc = 0;
    while (hi > lo + 20 && (acc += hist[hi]) < total * 0.02) hi--;
    const span = Math.max(40, hi - lo);
    for (let i = 0, j = 0; i < n; i++, j += 4) {
      let v = Math.round(((d[j] - lo) * 255) / span);
      if (v < 0) v = 0; else if (v > 255) v = 255;
      d[j] = d[j + 1] = d[j + 2] = v;
    }
    ctx.putImageData(img, 0, 0);
    return { canvas: c, scaleX: cw / src.width, scaleY: ch / src.height };
  }

  /* ================= IndexedDB offline pack cache ================= */
  function openDB() {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') { reject(new Error('IndexedDB is unavailable in this environment')); return; }
      const r = indexedDB.open(DB_NAME, 1);
      r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE); };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error || new Error('Could not open OCR pack store'));
    });
  }
  async function dbPut(key, val) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(val, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
  async function dbGet(key) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const r = tx.objectStore(STORE).get(key);
      r.onsuccess = () => resolve(r.result || null);
      r.onerror = () => reject(r.error);
    });
  }
  async function dbKeys() {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const r = tx.objectStore(STORE).getAllKeys();
      r.onsuccess = () => resolve(r.result || []);
      r.onerror = () => reject(r.error);
    });
  }
  async function dbClear() {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  /* ================= runtime engine loader ================= */
  async function loadEngineFromCode(code) {
    if (loadedMod) return loadedMod;
    if (typeof window !== 'undefined' && window.Tesseract) { loadedMod = window.Tesseract; return loadedMod; }
    const blob = new Blob([code], { type: 'application/javascript' });
    const url = URL.createObjectURL(blob);
    try {
      await new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = url;
        s.onload = resolve;
        s.onerror = () => reject(new Error('Could not initialize Tesseract.js'));
        document.head.appendChild(s);
      });
    } finally { URL.revokeObjectURL(url); }
    if (!window.Tesseract) throw new Error('Tesseract.js loaded without exposing window.Tesseract');
    loadedMod = window.Tesseract;
    return loadedMod;
  }

  async function pickLocalFiles() {
    return new Promise((resolve) => {
      const inp = document.createElement('input');
      inp.type = 'file';
      inp.multiple = true;
      inp.accept = '.js,.traineddata,.gz';
      inp.onchange = () => resolve([...(inp.files || [])]);
      inp.click();
    });
  }

  function* importPackFiles(api) {
    const files = yield* wait(pickLocalFiles());
    if (!files || !files.length) return false;
    let saved = 0;
    for (const f of files) {
      const buf = new Uint8Array(yield* wait(f.arrayBuffer()));
      if (/tesseract.*\.js$/i.test(f.name)) {
        yield* wait(dbPut('engine:tesseract.min.js', new TextDecoder().decode(buf)));
        saved++;
      } else if (/\.traineddata(\.gz)?$/i.test(f.name)) {
        const lang = f.name.replace(/\.traineddata(\.gz)?$/i, '').toLowerCase();
        if (/^[a-z]{3}(?:_[a-z]+)?$/.test(lang)) {
          yield* wait(dbPut('lang:' + lang, buf));
          saved++;
        }
      }
    }
    api.log(saved ? `OCR pack imported: ${saved} file(s) stored offline.` : 'No tesseract.min.js or *.traineddata files were selected.', saved ? undefined : 'hint');
    return saved > 0;
  }

  async function fetchPack(langs) {
    const engCode = await dbGet('engine:tesseract.min.js');
    if (!engCode) {
      const r = await fetch(CDN_JS);
      if (!r.ok) throw new Error(`Tesseract.js download failed (HTTP ${r.status})`);
      await dbPut('engine:tesseract.min.js', await r.text());
    }
    for (const lang of langs) {
      const have = await dbGet('lang:' + lang);
      if (have) continue;
      const r = await fetch(CDN_LANG(lang));
      if (!r.ok) throw new Error(`Language pack "${lang}" download failed (HTTP ${r.status})`);
      await dbPut('lang:' + lang, new Uint8Array(await r.arrayBuffer()));
    }
  }

  function ensureLayer(api) {
    if (!api.layerExists(LAYER)) api.allLayers().push(W().newLayer(LAYER, 2));
  }

  function* OCRTEXT(api) {
    const src = waiting; waiting = null;
    const keys = yield* wait(dbKeys().catch(() => []));
    const hasEngine = keys.includes('engine:tesseract.min.js') || !!(typeof window !== 'undefined' && window.Tesseract);
    const cachedLangs = keys.filter((k) => String(k).startsWith('lang:')).map((k) => k.slice(5));
    let langs = cachedLangs.length ? cachedLangs : parseLangs(DEFAULT_LANGS);

    const mode = opt(yield req('keyword', `OCR (${langs.join('+')}) [Run/Languages/Import/Download/Clear] <Run>`, { options: ['Run', 'Languages', 'Import', 'Download', 'Clear'], default: { option: 'Run' } }));
    if (!mode) return;
    if (mode === 'Clear') {
      yield* wait(dbClear());
      loadedMod = null;
      api.log('Offline OCR pack cache cleared.');
      return;
    }
    if (mode === 'Import') {
      yield* importPackFiles(api);
      return;
    }
    if (mode === 'Languages' || mode === 'Download') {
      const raw = yield req('string', `Languages separated by + (e.g. eng+rus, eng, deu, tel) <${langs.join('+')}>`, { default: langs.join('+') });
      if (!raw) return;
      langs = parseLangs(raw);
      if (mode === 'Download') {
        const A = typeof AIProviders !== 'undefined' ? AIProviders : null;
        if (A && A.companyBlocked && A.companyBlocked('openai')) {
          api.log('Company mode is on: downloads are blocked. Use Import to load local Tesseract.js + *.traineddata files offline.', 'err');
          return;
        }
        const ok = opt(yield req('keyword', `Download Tesseract.js (Apache-2.0) + [${langs.join('+')}] once from jsDelivr for offline use? [Yes/No] <No>`, { options: ['Yes', 'No'], default: { option: 'No' } }));
        if (ok !== 'Yes') { api.log('Download cancelled. Nothing was fetched.', 'muted'); return; }
        api.log(`Downloading OCR pack (${langs.join('+')})…`, 'muted');
        yield* wait(fetchPack(langs));
        api.log(`Offline OCR pack ready: ${langs.join('+')}. Recognition runs locally with no internet.`);
        return;
      }
    }

    if (!hasEngine) {
      api.log('No offline OCR pack is installed yet. Use OCRTEXT → Download (one-time, Apache-2.0 Tesseract.js) or Import (air-gapped local files).', 'hint');
      return;
    }

    const pic = yield* window.TraceImage.picture(api, src);
    if (!pic) return;
    const { got, ppi, name } = pic;
    api.log(`Preparing ${name} for offline OCR (${langs.join('+')})…`, 'muted');

    const engCode = loadedMod || window.Tesseract ? null : yield* wait(dbGet('engine:tesseract.min.js'));
    const Tess = loadedMod || window.Tesseract || (yield* wait(loadEngineFromCode(engCode)));
    const prep = preprocessCanvas(got.c);
    const worker = yield* wait(Tess.createWorker(langs.join('+'), 1, {
      logger: (m) => { if (m && m.status === 'recognizing text' && Math.round((m.progress || 0) * 100) % 25 === 0) api.log(`OCR: ${Math.round((m.progress || 0) * 100)}%`, 'muted'); },
    }));
    let data;
    try {
      const res = yield* wait(worker.recognize(prep.canvas));
      data = res && res.data;
    } finally {
      try { yield* wait(worker.terminate()); } catch (e) { /* already stopped */ }
    }
    if (!data || !data.text || !data.text.trim()) {
      api.log('OCR found no readable text in this image.', 'hint');
      return;
    }

    const e0 = src && src.ent;
    const k = e0 ? e0.w / got.pic.w : (ppi ? 25.4 / ppi : 297 / Math.max(got.pic.w, got.pic.h));
    const old = !e0 && W().doc.entities.length ? W().extents() : null;
    const meta = {
      k,
      w: got.pic.w,
      h: got.pic.h,
      x: e0 ? e0.x : (old && Number.isFinite(old.x2) ? old.x2 + got.pic.w * k * 0.08 : 0),
      y: e0 ? e0.y : (old && Number.isFinite(old.y1) ? old.y1 : 0),
      rot: e0 ? (e0.rot || 0) : 0,
    };
    const items = (data.lines && data.lines.length ? data.lines : (data.words || []));
    const entities = placeWords(items, meta, { scaleX: prep.scaleX, scaleY: prep.scaleY, confMin: CONF_MIN, layer: LAYER });
    if (!entities.length) {
      api.log('OCR read text, but no bounding boxes could be placed.', 'hint');
      return;
    }

    ensureLayer(api);
    for (const ent of entities) api.add(ent);
    api.markDirty();
    const low = entities.filter((e) => e.ocrConf < CONF_MIN).length;
    api.log(`OCRTEXT: placed ${entities.length} editable text line(s) on layer "${LAYER}"${low ? ` (${low} low-confidence < ${CONF_MIN}% marked red)` : ''}. Measured dimensions were not changed.`);

    const c = extractCallouts(data.text);
    const parts = [];
    if (c.threads.length) parts.push(`Threads: ${c.threads.join(', ')}`);
    if (c.diameters.length) parts.push(`Diameters: ${c.diameters.join(', ')}`);
    if (c.radii.length) parts.push(`Radii: ${c.radii.join(', ')}`);
    if (c.roughness.length) parts.push(`Finish: ${c.roughness.join(', ')}`);
    if (c.quantities.length) parts.push(`Qty: ${c.quantities.join(', ')}`);
    if (parts.length) api.log('Detected callouts — ' + parts.join(' | '));
    api.log('Verify every OCR value (especially tolerances, decimals and low-confidence red text) against the original drawing.', 'hint');
  }

  function open(o) { waiting = o; W().startCommand('OCRTEXT'); }
  if (typeof Commands !== 'undefined') {
    Commands.defs.OCRTEXT = [OCRTEXT, 'Reads full text, notes and callouts from a scanned drawing or PDF page using an optional offline Tesseract.js (Apache-2.0) OCR pack'];
    Object.assign(Commands.aliases, { READTEXT: 'OCRTEXT', IMAGEREC: 'OCRTEXT', OCRPACK: 'OCRTEXT' });
  }
  return { open, LAYER, DEFAULT_LANGS, CONF_MIN, parseLangs, extractCallouts, placeWords, preprocessCanvas, P };
})();
if (typeof module !== 'undefined') module.exports = OCRText;
if (typeof window !== 'undefined') window.OCRText = OCRText;
