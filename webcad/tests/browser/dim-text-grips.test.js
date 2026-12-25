// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Every dimension kind (linear, aligned, radius, diameter, angular, arc length, ordinate) can be edited by its grips:
 * each grip moves something and leaves valid geometry, and one grip drags the dimension text to where it is dropped.
 * Run with: node webcad/tests/browser/dim-text-grips.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1200, height: 800 } });
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await page.route('http://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404 }); });
  await page.goto('http://webcad.test/index.html'); await page.waitForTimeout(2000);
  const res = await page.evaluate(() => {
    const ds = window.WebCAD.S.dimStyle;
    const base = { type: 'dim', dimstyle: ds };
    const dims = {
      linear: { ...base, kind: 'lin', x1: 0, y1: 0, x2: 40, y2: 0, ox: 20, oy: 12, rot: 0 },
      aligned: { ...base, kind: 'ali', x1: 0, y1: 0, x2: 30, y2: 20, ox: 10, oy: 30 },
      radius: { ...base, kind: 'rad', x1: 0, y1: 0, r: 8, ox: 20, oy: 14, a1: 0, a2: 1.5 },
      radiusPlain: { ...base, kind: 'rad', x1: 0, y1: 0, r: 8, ox: 20, oy: 14 },
      diameter: { ...base, kind: 'dia', x1: 0, y1: 0, r: 8, ox: 14, oy: 10 },
      angular: { ...base, kind: 'ang', vx: 0, vy: 0, x1: 20, y1: 0, x2: 0, y2: 20, ox: 14, oy: 14 },
      arclength: { ...base, kind: 'arcl', cx: 0, cy: 0, r: 15, a1: 0.2, a2: 1.4, ox: 17, oy: 17 },
      ordinate: { ...base, kind: 'ord', axis: 'x', x1: 10, y1: 5, ox: 22, oy: 25, bx: 0, by: 0 },
    };
    const textCentre = (e) => {
      const t = Ent.prims(e).filter((p) => p.k === 'text');
      if (!t.length) return null;
      const r = t.map((p) => Ent.textRect(p)).flat();
      return { x: r.reduce((s, q) => s + q.x, 0) / r.length, y: r.reduce((s, q) => s + q.y, 0) / r.length };
    };
    const sane = (e) => { try { return Ent.prims(e).every((p) => JSON.stringify(p).indexOf('null') < 0 && !/NaN/.test(JSON.stringify(p))) && Object.values(e).every((v) => typeof v !== 'number' || isFinite(v)); } catch (x) { return false; } };
    const out = {};
    for (const [name, e] of Object.entries(dims)) {
      const g = Ent.grips(e);
      const r = { grips: g.length, valid: sane(e), moved: 0, bad: 0, textGrip: false, textDist: null, textBefore: textCentre(e) };
      for (const q of g) {
        const t = JSON.parse(JSON.stringify(e)); q.move(t, { x: q.x + 6, y: q.y + 4 });
        if (!sane(t)) r.bad++;
        if (JSON.stringify(t) !== JSON.stringify(e)) r.moved++;
      }
      // one of the grips drags the text to a dropped point
      const target = { x: e.ox != null ? e.ox + 25 : 40, y: (e.oy != null ? e.oy : 10) + 25 };
      let best = Infinity;
      for (const q of g) {
        const t = JSON.parse(JSON.stringify(e)); q.move(t, target);
        const c = textCentre(t); if (!c) continue;
        const d = Math.hypot(c.x - target.x, c.y - target.y);
        if (d < best) best = d;
      }
      r.textDist = best; r.textGrip = best < 6;
      out[name] = r;
    }
    return out;
  });
  for (const [name, r] of Object.entries(res)) {
    check(`${name}: has grips and valid geometry`, r.grips >= 2 && r.valid && r.bad === 0, JSON.stringify(r));
    check(`${name}: every grip changes the dimension`, r.moved === r.grips, JSON.stringify(r));
    check(`${name}: a grip drags the text to where it is dropped`, r.textGrip, `${r.grips} grips, text lands ${r.textDist && r.textDist.toFixed(2)} from the drop point`);
  }
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  await b.close(); process.exit(fails ? 1 : 0);
})();
