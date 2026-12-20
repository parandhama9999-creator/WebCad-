// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* A linear dimension whose text was placed by hand keeps that place, shows a grip on the text, the grip moves only
 * the text, and the place survives move and save.
 * Run with: node webcad/tests/browser/dim-text-position.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) fails++; };
const dxf = ['0', 'SECTION', '2', 'ENTITIES', '0', 'DIMENSION', '8', '0', '2', '*D1', '10', '100', '20', '20', '30', '0', '11', '150', '21', '60', '31', '0', '70', String(32 | 128), '1', '', '3', 'Standard',
  '100', 'AcDbAlignedDimension', '13', '0', '23', '0', '33', '0', '14', '100', '24', '0', '34', '0', '100', 'AcDbRotatedDimension', '50', '90', '0', 'ENDSEC', '0', 'EOF', ''].join('\n');
(async () => {
  const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1400, height: 900 } });
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await page.route('http://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'text/plain', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
  await page.goto('http://webcad.test/index.html'); await page.waitForTimeout(2000);
  await page.evaluate((t) => window.WebCAD.loadText('d.dxf', t), dxf); await page.waitForTimeout(1000);
  const r = await page.evaluate(() => {
    const d = WebCAD.doc.entities.find((e) => e.type === 'dim');
    const txtAt = (e) => { const t = Ent.prims(e).find((p) => p.k === 'text'); return t ? { x: t.p.x, y: t.p.y } : null; };
    const g = Ent.grips(d), tg = g.find((q) => Math.abs(q.x - 150) < 1e-6 && Math.abs(q.y - 60) < 1e-6);
    const before = txtAt(d);
    const t = JSON.parse(JSON.stringify(d)); tg && tg.move(t, { x: 170, y: 90 });
    const after = txtAt(t);
    const mv = Ent.transform(d, [1, 0, 0, 1, 10, 5]);
    return { tp: [d.tpx, d.tpy], hasGrip: !!tg, before, after, moved: [mv.tpx, mv.tpy], text: Ent.dimValue ? Ent.dimValue(d) : null };
  });
  check('imported text position is kept', r.tp[0] === 150 && r.tp[1] === 60, JSON.stringify(r.tp));
  check('text is drawn at that place', r.before && Math.abs(r.before.x - 150) < 20 && Math.abs(r.before.y - 60) < 20, JSON.stringify(r.before));
  check('text has its own grip', r.hasGrip);
  check('dragging the grip moves the text', r.after && Math.abs(r.after.x - 170) < 20 && Math.abs(r.after.y - 90) < 20, JSON.stringify(r.after));
  check('moving the dimension moves the text place', r.moved[0] === 160 && r.moved[1] === 65, JSON.stringify(r.moved));
  const rt = await page.evaluate(() => { const d = WebCAD.doc.entities.find((e) => e.type === 'dim'); d.tpx = 170; d.tpy = 90; const back = IO.fromDXF(IO.toDXF2000(WebCAD.doc)); const q = back.entities.find((e) => e.type === 'dim'); return q ? [q.tpx, q.tpy] : null; });
  check('the text place survives save and reopen', rt && Math.abs(rt[0] - 170) < 1e-6 && Math.abs(rt[1] - 90) < 1e-6, JSON.stringify(rt));
  await b.close(); process.exit(fails ? 1 : 0);
})();
