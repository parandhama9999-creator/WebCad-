// SPDX-License-Identifier: GPL-3.0-or-later
/* WebCAD — Precise Text-to-Drawing: verify executed geometry against the expected drawing. */
'use strict';

const TOL = 0.001;

function verifyDrawing(spec, entities) {
  const list = entities || [];
  const results = [];
  const okAll = [];
  for (const it of (spec && spec.expected) || []) {
    const what = it && it.what;
    let ok = true, measured = {};
    if (what === 'rect') {
      const rects = list.filter((e) => e.type === 'rect');
      const w = rects.length ? Math.max.apply(null, rects.map((r) => r.w)) : 0;
      const h = rects.length ? Math.max.apply(null, rects.map((r) => r.h)) : 0;
      measured = { w, h };
      ok = Math.abs(w - (it.w || 0)) <= TOL && Math.abs(h - (it.h || 0)) <= TOL;
    } else if (what === 'circle') {
      const found = list.filter((e) => e.type === 'circle' && Math.abs(e.r - (it.r || 0)) <= TOL);
      measured = { count: found.length, r: it.r };
      ok = it.count ? found.length === it.count : found.length > 0;
    } else {
      measured = { what };
      ok = true;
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
