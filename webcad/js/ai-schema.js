// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
/* WebCAD — Precise Text-to-Drawing: the geometry JSON schema, constants and validator core.
 * The AI must output ONLY JSON that conforms to this schema; WebCAD validates it, executes it
 * (via the cad.* API) and verifies it. No expressions, no strings in numeric fields. */
'use strict';

(() => {
  const UNITS = ['mm', 'm', 'in'];
  const LAYER_NAME_RE = /[<>/\\":;?*|=,]/g;
  const ENTITY_TYPES = ['line', 'polyline', 'rect', 'circle', 'arc', 'text', 'array'];
  const DIMENSION_TYPES = ['linear', 'radius', 'diameter', 'angular'];
  const EPS = 0.001;

  const isNum = (v) => typeof v === 'number' && isFinite(v);
  const layerName = (s) => (String(s || '0').replace(/[<>/\\":;?*|=,]/g, '_').trim().slice(0, 60) || '0');
  const pt = (p) => (Array.isArray(p) && p.length >= 2 && isNum(p[0]) && isNum(p[1]))
    ? { x: p[0], y: p[1] }
    : (p && typeof p === 'object' && isNum(p.x) && isNum(p.y)) ? { x: p.x, y: p.y } : null;
  const fmt = (v) => (v === undefined ? 'missing' : JSON.stringify(v));

  const bad = (what, m) => ({ ok: false, error: `${what}: ${m}` });

  function validateEntity(e, i) {
    const what = `entity #${i + 1}`;
    const base = bad(what, 'expected a JSON object');
    if (!e || typeof e !== 'object') return { ok: false, error: base.error };
    const t = String(e.type || '').toLowerCase();
    const err = (m) => ({ ok: false, error: `${what} (${t || 'unknown'}): ${m}` });
    const numErr = (key) => {
      const v = e[key];
      if (v === undefined) return `${what}: field "${key}" is required and must be a number (got ${fmt(v)})`;
      if (typeof v !== 'number' || !isFinite(v)) return `${what}: field "${key}" must be a number (got ${fmt(v)})`;
      return null;
    };
    const reqNum = (...keys) => { for (const k of keys) { const m = numErr(k); if (m) return m; } return null; };
    const layerErr = () => { if (typeof e.layer !== 'string' || !e.layer.trim()) return `${what}: field "layer" is required`; return null; };

    if (t === 'line') {
      const m = reqNum('x1', 'y1', 'x2', 'y2');
      if (m) return { ok: false, error: m };
      const le = layerErr(); if (le) return { ok: false, error: le };
      return { ok: true, entity: { type: 'line', layer: layerName(e.layer), x1: e.x1, y1: e.y1, x2: e.x2, y2: e.y2 } };
    }
    if (t === 'polyline') {
      const le = layerErr(); if (le) return { ok: false, error: le };
      if (!Array.isArray(e.points) || e.points.length < 2) return { ok: false, error: `${what}: field "points" must be an array of at least 2 [x,y] pairs` };
      const pts = [];
      for (let j = 0; j < e.points.length; j++) { const q = pt(e.points[j]); if (!q) return { ok: false, error: `${what}: point ${j} of "points" must be an [x,y] numeric pair` }; pts.push(q); }
      const closed = e.closed === true;
      if (closed && e.points.length < 3) return { ok: false, error: `${what}: a closed polyline needs at least 3 points` };
      return { ok: true, entity: { type: 'polyline', layer: layerName(e.layer), closed, points: e.points.map((p) => [p[0].x, p[0].y]) } };
    }
    if (t === 'rect') {
      const m = reqNum('x', 'y', 'w', 'h');
      if (m) return { ok: false, error: m };
      if (!(e.w > 0)) return { ok: false, error: `${what}: field "w" must be greater than 0` };
      if (!(e.h > 0)) return { ok: false, error: `${what}: field "h" must be greater than 0` };
      const le = layerErr(); if (le) return { ok: false, error: le };
      return { ok: true, entity: { type: 'rect', layer: layerName(e.layer), x: e.x, y: e.y, w: e.w, h: e.h } };
    }
    if (t === 'circle') {
      const m = reqNum('cx', 'cy', 'r');
      if (m) return { ok: false, error: m };
      if (!(e.r > 0)) return { ok: false, error: `${what}: field "r" must be greater than 0` };
      const le = layerErr(); if (le) return { ok: false, error: le };
      return { ok: true, entity: { type: 'circle', layer: layerName(e.layer), cx: e.cx, cy: e.cy, r: e.r } };
    }
    if (t === 'arc') {
      const m = reqNum('cx', 'cy', 'r', 'start', 'end');
      if (m) return { ok: false, error: m };
      if (!(e.r > 0)) return { ok: false, error: `${what}: field "r" must be greater than 0` };
      const le = layerErr(); if (le) return { ok: false, error: le };
      return { ok: true, entity: { type: 'arc', layer: layerName(e.layer), cx: e.cx, cy: e.cy, r: e.r, start: e.start, end: e.end } };
    }
    if (t === 'text') {
      const m = reqNum('x', 'y', 'height');
      if (m) return { ok: false, error: m };
      const txt = (typeof e.text === 'string') ? e.text : (typeof e.value === 'string' ? e.value : null);
      if (txt === null) return { ok: false, error: `${what}: field "text" must be a string` };
      if (!(e.height > 0)) return { ok: false, error: `${what}: field "height" must be greater than 0` };
      const le = layerErr(); if (le) return { ok: false, error: le };
      return { ok: true, entity: { type: 'text', layer: layerName(e.layer), x: e.x, y: e.y, height: e.height, text: txt } };
    }
    if (t === 'array') {
      const m = reqNum('rows', 'cols', 'dx', 'dy');
      if (m) return { ok: false, error: m };
      if (!(e.rows > 0) || !(e.cols > 0) || !Number.isInteger(e.rows) || !Number.isInteger(e.cols)) return { ok: false, error: `${what}: fields "rows" and "cols" must be positive integers` };
      const le = layerErr(); if (le) return { ok: false, error: le };
      const inner = validateEntity(e.of, 0);
      if (!inner.ok) return { ok: false, error: `${what}: inner entity: ${inner.error}` };
      return { ok: true, entity: { type: 'array', layer: layerName(e.layer), of: inner.entity, rows: e.rows, cols: e.cols, dx: e.dx, dy: e.dy } };
    }
    if (t === 'dim') return { ok: true, dimension: e };
    return { ok: false, error: err(`unknown entity type "${e.type}" (expected one of: ${ENTITY_TYPES.join(', ')})`).error };
  }

  function validateDimension(d, i) {
    const what = `dimension #${i + 1}`;
    const base = bad(what, 'expected a JSON object');
    if (!d || typeof d !== 'object') return { ok: false, error: base.error };
    const t = String(d.type || '').toLowerCase();
    const fail = (m) => ({ ok: false, error: `${what} (${t || 'unknown'}): ${m}` });
    if (!DIMENSION_TYPES.includes(t)) return { ok: false, error: fail(`unknown dimension type "${d.type}" (expected one of: ${DIMENSION_TYPES.join(', ')})`).error };
    if (t === 'linear') {
      const p1 = pt(d.p1), p2 = pt(d.p2);
      if (!p1 || !p2) return { ok: false, error: `${what}: fields "p1" and "p2" must be [x,y] numeric arrays` };
      const v = d.offset;
      if (v === undefined || typeof v !== 'number' || !isFinite(v)) return { ok: false, error: `${what}: field "offset" must be a number` };
      return { ok: true, dimension: { type: 'linear', p1: [p1.x, p1.y], p2: [p2.x, p2.y], offset: v } };
    }
    const keys = ['cx', 'cy', 'r'];
    for (const k of keys) { const v = d[k]; if (v === undefined || typeof v !== 'number' || !isFinite(v)) return { ok: false, error: `${what}: field "${k}" is required and must be a number` }; }
    if (!(d.r > 0)) return { ok: false, error: `${what}: field "r" must be greater than 0` };
    return { ok: true, dimension: { type: t, cx: d.cx, cy: d.cy, r: d.r } };
  }

  function keyOf(e) {
    switch (e.type) {
      case 'line': return `line|${e.x1}|${e.y1}|${e.x2}|${e.y2}`;
      case 'polyline': return `polyline|${e.closed ? 1 : 0}|${e.points.map((p) => p[0] + ',' + p[1]).join(';')}`;
      case 'rect': return `rect|${e.x}|${e.y}|${e.w}|${e.h}`;
      case 'circle': return `circle|${e.cx}|${e.cy}|${e.r}`;
      case 'arc': return `arc|${e.cx}|${e.cy}|${e.r}|${e.start}|${e.end}`;
      case 'text': return `text|${e.x}|${e.y}|${e.height}|${e.text}`;
      case 'array': return `array|${e.of.type}|${e.rows}|${e.cols}|${e.dx}|${e.dy}`;
      default: return `unknown|${JSON.stringify(e)}`;
    }
  }

  function checkDuplicates(entities) {
    const errors = [];
    const seen = new Map();
    entities.forEach((e, i) => { const k = keyOf(e); if (seen.has(k)) errors.push(`duplicate entity at index ${seen.get(k) + 1} and ${i + 1} (within ${EPS}).`); else seen.set(k, i); });
    return errors;
  }

  function checkHoles(entities) {
    const errors = [];
    const rects = entities.filter((e) => e.type === 'rect');
    const circles = entities.filter((e) => e.type === 'circle');
    if (!rects.length || !circles.length) return errors;
    const plate = rects.reduce((a, b) => (b.w * b.h > a.w * a.h ? b : a));
    for (const c of circles) {
      const ok = c.cx - c.r >= plate.x - EPS && c.cx + c.r <= plate.x + plate.w + EPS && c.cy - c.r >= plate.y - EPS && c.cy + c.r <= plate.y + plate.h + EPS;
      if (!ok) errors.push(`circle at (${c.cx}, ${c.cy}) r=${c.r} falls outside the largest plate rect (${plate.x}, ${plate.y}, ${plate.w} × ${plate.h}).`);
    }
    return errors;
  }

  function validateSpec(spec) {
    const errors = [];
    const data = { units: null, layers: [], entities: [], dimensions: [], expected: [], assumptions: [], questions: [] };
    if (!spec || typeof spec !== 'object') return { ok: false, errors: ['the drawing must be a JSON object'], data };
    if (!UNITS.includes(spec.units)) errors.push(`field "units" must be one of: ${UNITS.join(', ')} (got ${fmt(spec.units)})`);
    else data.units = spec.units;
    if (!Array.isArray(spec.layers)) errors.push('field "layers" must be an array of {name, color}');
    else {
      for (let i = 0; i < spec.layers.length; i++) {
        const l = spec.layers[i];
        if (!l || typeof l !== 'object') { errors.push(`layer #${i}: must be an object`); continue; }
        if (typeof l.name !== 'string' || !l.name.trim()) errors.push(`layer #${i}: field "name" must be a non-empty string`);
        const c = (l && l.color !== undefined) ? l.color : 7;
        if (typeof c !== 'number' || !isFinite(c) || c < 1 || c > 255) errors.push(`layer ${l && l.name}: field "color" must be a number between 1 and 255`);
      }
      data.layers = spec.layers.map((l) => ({ name: layerName(l && l.name), color: isNum(l && l.color) ? Math.max(1, Math.min(255, Math.round(l.color))) : 7 }));
    }
    if (!Array.isArray(spec.entities)) errors.push('field "entities" must be an array');
    else {
      const clean = [];
      spec.entities.forEach((e, i) => { const r = validateEntity(e, i); if (r.ok) clean.push(r.entity); else errors.push(r.error); });
      data.entities = clean;
      errors.push(...checkDuplicates(clean));
      errors.push(...checkHoles(clean));
    }
    if (!Array.isArray(spec.dimensions)) errors.push('field "dimensions" must be an array');
    else spec.dimensions.forEach((d, i) => { const r = validateDimension(d, i); if (r.ok) data.dimensions.push(r.dimension); else errors.push(r.error); });
    if (!Array.isArray(spec.expected)) errors.push('field "expected" must be an array');
    else {
      const exp = [];
      for (let i = 0; i < spec.expected.length; i++) {
        const it = spec.expected[i];
        if (!it || typeof it !== 'object') { errors.push(`expected #${i}: must be an object`); continue; }
        if (typeof it.what !== 'string') errors.push(`expected #${i}: field "what" must be a string`);
        for (const k of Object.keys(it)) { if (k === 'what') continue; const v = it[k]; if (v !== undefined && typeof v !== 'number') errors.push(`expected #${i} (${it.what}): field "${k}" must be a number (got ${fmt(v)})`); }
        exp.push(it);
      }
      data.expected = exp;
    }
    if (spec.assumptions !== undefined) { if (!Array.isArray(spec.assumptions)) errors.push('field "assumptions" must be an array of strings'); else data.assumptions = spec.assumptions.map((a) => String(a)); }
    if (spec.questions !== undefined) { if (!Array.isArray(spec.questions)) errors.push('field "questions" must be an array of strings'); else data.questions = spec.questions.map((q) => String(q)); }
    return { ok: errors.length === 0, errors, data };
  }

  const api = { UNITS, LAYER_NAME_RE, ENTITY_TYPES, DIMENSION_TYPES, EPS, isNum, layerName, pt, validateEntity, validateDimension, validateSpec, checkDuplicates, checkHoles };
  const g = typeof window !== 'undefined' ? window : globalThis;
  g.WebCADAISchema = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
