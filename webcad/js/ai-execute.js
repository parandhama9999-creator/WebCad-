// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
/* WebCAD — Precise Text-to-Drawing: execute validated geometry JSON through the cad.* API. */
'use strict';

(() => {
function addViaCad(cad, e, api) {
  switch (e.type) {
    case 'line': return cad.line(e.x1, e.y1, e.x2, e.y2);
    case 'circle': return cad.circle(e.cx, e.cy, e.r);
    case 'arc': return cad.arc(e.cx, e.cy, e.r, e.start, e.end);
    case 'rect': return cad.rect(e.x, e.y, e.x + e.w, e.y + e.h);
    case 'pline': case 'polyline': {
      const raw = (e.points || e.pts || []).map((p) => (Array.isArray(p) ? { x: p[0], y: p[1] } : { x: p.x, y: p.y }));
      let pts = raw, closed = !!e.closed;
      let bulges = Array.isArray(e.bulges) ? e.bulges.slice() : null;
      if (pts.length > 1) {
        const a = pts[0], b = pts[pts.length - 1];
        if (Math.hypot(a.x - b.x, a.y - b.y) < 1e-9) {
          closed = true;
          pts = pts.slice(0, -1);
          /* the dropped vertex's segment is gone: keep one bulge per remaining segment */
          if (bulges) bulges = bulges.slice(0, closed ? pts.length : pts.length - 1);
        }
      }
      const ent = { type: 'pline', closed, pts };
      if (bulges && bulges.some((b) => Math.abs(b || 0) > 1e-12)) ent.bulges = bulges;
      return cad.add ? cad.add(ent) : cad.pline(ent.pts, ent.closed);
    }
    case 'text': return cad.text(e.x, e.y, e.height, e.text, 0);
    case 'hatch': return cad.hatch(e.points, e.pattern, e.scale);
    case 'dim': return addDimension(cad, e, api);
    default: throw new Error('WebCADAIExecute: unsupported entity type "' + e.type + '"');
  }
}

function shift(e, dx, dy) {
  const c = Object.assign({}, e);
  if (c.type === 'circle') { c.cx = (c.cx || 0) + dx; c.cy = (c.cy || 0) + dy; }
  else if (c.type === 'rect') { c.x = (c.x || 0) + dx; c.y = (c.y || 0) + dy; }
  else if (c.type === 'line') { c.x1 = (c.x1 || 0) + dx; c.y1 = (c.y1 || 0) + dy; c.x2 = (c.x2 || 0) + dx; c.y2 = (c.y2 || 0) + dy; }
  else if (c.type === 'polyline') { c.points = (c.points || []).map((p) => [p[0] + dx, p[1] + dy]); }
  else if (c.type === 'text') { c.x = (c.x || 0) + dx; c.y = (c.y || 0) + dy; }
  else if (c.type === 'arc') { c.cx = (c.cx || 0) + dx; c.cy = (c.cy || 0) + dy; }
  return c;
}

function expandArray(cad, e) {
  const out = [];
  const rows = e.rows || 0, cols = e.cols || 0, dx = e.dx || 0, dy = e.dy || 0;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) out.push(shift(e.of, c * dx, r * dy));
  return out;
}

function addDimension(cad, d, api) {
  let ent;
  if (d.type === 'linear') {
    const x1 = d.p1[0], y1 = d.p1[1], x2 = d.p2[0], y2 = d.p2[1];
    const dx = x2 - x1, dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    const ox = (x1 + x2) / 2 + nx * d.offset, oy = (y1 + y2) / 2 + ny * d.offset;
    const horiz = Math.abs(dy) < 1e-9, vert = Math.abs(dx) < 1e-9;
    ent = { type: 'dim', x1, y1, x2, y2, ox, oy, rot: horiz ? 0 : vert ? Math.PI / 2 : null, dimstyle: (api && api.S && api.S.dimStyle) };
  }
  else if (d.type === 'radius') ent = { type: 'dim', kind: 'rad', cx: d.cx, cy: d.cy, r: d.r, ox: d.cx + d.r, oy: d.cy, dimstyle: (api && api.S && api.S.dimStyle) };
  else if (d.type === 'diameter') ent = { type: 'dim', kind: 'dia', cx: d.cx, cy: d.cy, r: d.r, ox: d.cx + d.r, oy: d.cy, dimstyle: (api && api.S && api.S.dimStyle) };
  else throw new Error('WebCADAIExecute: unsupported dimension type "' + d.type + '"');
  cad.add(ent);
  return ent;
}

/* Execute a validated drawing: layers first, then entities (arrays expanded), then dimensions,
   all inside a single undo group so one Ctrl+Z removes everything. Returns the REAL entities
   that the cad.* calls created (diff of api.allEntities() across the undo group). */
function appRef(deps) {
  const d = deps || {};
  const w = (d.window) || ((typeof window !== 'undefined' && window.WebCAD) || globalThis.WebCAD) || globalThis;
  if (!w) throw new Error('WebCADAIExecute: the WebCAD application object is not available');
  return w;
}
function executeEntities(cad, entities, layers, dimensions, deps) {
  const w = appRef(deps);
  const beforeArr = (w.api && w.api.allEntities) ? w.api.allEntities() : [];
  const before = new Set(beforeArr.map((e) => e.id));
  w.recordChange(() => {
    for (const l of (layers || [])) cad.layer(l.name, l.color);
    for (const e of entities || []) {
      if (e.type === 'array') { for (const copy of expandArray(cad, e)) addViaCad(cad, copy, w.api); continue; }
      addViaCad(cad, e, w.api);
    }
    for (const d of dimensions || []) addDimension(cad, d, w.api);
  });
  const afterArr = (w.api && w.api.allEntities) ? w.api.allEntities() : [];
  const after = afterArr || [];
  const created = after.filter((e) => !before.has(e.id)).map((e) => Object.assign({}, e));
  return { added: created, layers: (layers || []).map((l) => l.name) };
}

function executeDrawing(spec, deps) {
  const w = appRef(deps);
  const Auto = (w && w.WebCADAutomation) || (typeof window !== 'undefined' && window.WebCADAutomation) || null;
  if (!Auto || !Auto.makeCad) throw new Error('WebCAD execution is not available');
  const { cad } = Auto.makeCad();
  return executeEntities(cad, (spec && spec.entities) || [], (spec && spec.layers) || [], (spec && spec.dimensions) || [], deps);
}

function esc2(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function entitySummary(e) {
  switch (e.type) {
    case 'line': return `line (${e.x1},${e.y1})→(${e.x2},${e.y2})`;
    case 'polyline': return `polyline closed=${e.closed} pts=${(e.points || []).map((p) => p[0] + ',' + p[1]).join(';')}`;
    case 'rect': return `rect x=${e.x} y=${e.y} w=${e.w} h=${e.h}`;
    case 'circle': return `circle cx=${e.cx} cy=${e.cy} r=${e.r}`;
    case 'arc': return `arc cx=${e.cx} cy=${e.cy} r=${e.r} ${e.start}→${e.end}`;
    case 'text': return `text "${e.text}" at (${e.x},${e.y}) h=${e.height}`;
    case 'array': return `array of ${e.of.type} rows=${e.rows} cols=${e.cols} dx=${e.dx} dy=${e.dy}`;
    default: return String(e.type || 'entity');
  }
}
function proposalCardHTML(spec) {
  const s = spec || {};
  const entities = s.entities || [];
  const assumptions = (s.assumptions || []).filter((a) => typeof a === 'string').map((a) => `<li>${esc2(a)}</li>`).join('');
  const questions = (s.questions || []).filter((q) => typeof q === 'string').map((q) => `<li>${esc2(q)}</li>`).join('');
  const hasQuestions = (s.questions || []).some((q) => typeof q === 'string');
  const rows = entities.map((e) => `<tr><td>${esc2(e.type)}</td><td>${esc2(entitySummary(e))}</td></tr>`).join('');
  const table = `<table class="t2d-table"><tbody>${rows || '<tr><td colspan="2">No entities.</td></tr>'}</tbody></table>`;
  const body = `<b>${esc2(s.title || 'AI drawing')}</b> — ${entities.length} object(s)` +
    (assumptions ? `<div><b>Assumptions:</b><ul>${assumptions}</ul></div>` : '') +
    (hasQuestions ? `<div class="err"><b>Questions — the AI could not determine these, no drawing was produced:</b><ul>${questions}</ul></div>` : '') +
    `<div><b>Entities:</b>${table}</div>`;
  if (hasQuestions) return body + `<div class="muted small">Answer the questions and ask again to generate this drawing.</div>`;
  return body + `<div class="t2d-btns"><button class="btn primary" data-ins>Insert…</button><button class="btn" data-again>Regenerate</button></div><div class="small muted">To change it, type what to change and click Generate.</div>`;
}
function verifierPanelHTML(v) {
  const lines = (v && v.results || []).map((r) => `<div>${r.ok ? '✅' : '❌'} expected ${JSON.stringify(r.expected)} — measured ${JSON.stringify(r.measured)}</div>`).join('');
  const fail = (v && v.failures) || [];
  const actions = fail.length ? `<div class="t2d-btns"><button class="btn" id="aiVerifyUndo">Undo</button><button class="btn" id="aiVerifyFix">Ask AI to fix</button></div>` : `<div class="small muted">Verification passed.</div>`;
  return `<b>Verification:</b>${lines}${actions}`;
}

const api = { executeEntities, executeDrawing, addViaCad, expandArray, addDimension, shift, esc2, entitySummary, proposalCardHTML, verifierPanelHTML };
const g = typeof window !== 'undefined' ? window : globalThis;
g.WebCADAIExecute = api;
if (g.WebCAD) g.WebCAD.WebCADAIExecute = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
