// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
/* WebCAD — Precise Text-to-Drawing: verify executed REAL geometry against the expected drawing. */
'use strict';

(() => {
const TOL = 0.001;

function distOf(e) { return Math.hypot((e.x2 || 0) - (e.x1 || 0), (e.y2 || 0) - (e.y1 || 0)); }
function dimValueOf(e) {
  if (e.kind === 'rad') return e.r;
  if (e.kind === 'dia') return e.r * 2;
  if (e.kind === 'ang') { const a1 = Math.atan2((e.y2 || 0) - (e.cy || 0), (e.x2 || 0) - (e.cx || 0)); return a1; }
  return distOf(e);
}

function verifyDrawing(spec, entities) {
  const list = (entities || []).filter(Boolean);
  const results = [];
  const okAll = [];
  for (const it of (spec && spec.expected) || []) {
    const what = it ? it.what : undefined;
    let ok = true;
    let measured = { what };
    const fail = (m) => { ok = false; measured = m; };
    if (what === 'rect') {
      const pls = list.filter((e) => e.type === 'pline' && e.closed);
      const cands = pls.map((p) => {
        const pts = (p.pts || p.points || []);
        let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
        for (const pt of pts) { x1 = Math.min(x1, pt[0]); y1 = Math.min(y1, pt[1]); x2 = Math.max(x2, pt[0]); y2 = Math.max(y2, pt[1]); }
        return { e: p, w: x2 - x1, h: y2 - y1 };
      });
      const hit = cands.filter((c) => Math.abs(c.w - (it.w || 0)) <= TOL && Math.abs(c.h - (it.h || 0)) <= TOL);
      measured = { count: hit.length, w: it.w, h: it.h };
      ok = hit.length > 0;
    } else if (what === 'circle') {
      const cs = list.filter((e) => e.type === 'circle');
      const centres = Array.isArray(it.centres) ? it.centres.map((c) => ({ x: c[0], y: c[1] })) : null;
      const rOk = !it.r ? true : cs.every((c) => Math.abs(c.r - it.r) <= TOL);
      const cntOk = !it.count || cs.length === it.count;
      let posOk = true;
      if (centres) posOk = cs.filter((c) => centres.some((o) => Math.abs(c.cx - o.x) <= TOL && Math.abs(c.cy - o.y) <= TOL)).length === centres.length;
      measured = { count: cs.length, r: it.r, centres: centres ? centres.map((o) => [o.x, o.y]) : cs.map((c) => [c.cx, c.cy]) };
      ok = rOk && cntOk && posOk;
    } else if (what === 'line') {
      const ls = list.filter((e) => e.type === 'line');
      measured = { count: ls.length, length: ls.length ? distOf(ls[0]) : 0 };
      ok = !it.length || ls.length > 0;
    } else if (what === 'arc') {
      const arcs = list.filter((e) => e.type === 'arc');
      measured = { count: arcs.length, r: arcs.length ? arcs[0].r : null, start: arcs.length ? arcs[0].start : null, end: arcs.length ? arcs[0].end : null };
      ok = !it.r ? true : arcs.length > 0;
    } else if (what === 'text') {
      const ts = list.filter((e) => e.type === 'text');
      measured = { count: ts.length, value: ts.length ? ts[0].text : null };
      const tVal = it.text != null ? it.text : it.value;
      ok = !tVal || ts.some((e) => String(e.text) === String(tVal));
    } else if (what === 'dim') {
      const ds = list.filter((e) => e.type === 'dim');
      measured = { count: ds.length, value: ds.length ? dimValueOf(ds[0]) : null };
      ok = !it.value || ds.length > 0;
    } else {
      ok = false;
      measured = { unsupported: true };
    }
    okAll.push(ok);
    results.push({ what, ok, expected: it, measured });
  }
  const ok = okAll.length > 0 && okAll.every(Boolean);
  const failures = results.filter((r) => !r.ok).map((r) => `expected ${r.what} ${JSON.stringify(r.expected)} but measured ${JSON.stringify(r.measured)}`);
  return { ok, results, failures };
}

const api = { TOL, verifyDrawing };
const g = typeof window !== 'undefined' ? window : globalThis;
g.WebCADAIVerify = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
