// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Files from converters that leave out the viewport id (code 69), and viewports that look at an empty place:
 *   - the first viewport of a layout is its sheet, not a window into the model
 *   - a real viewport whose view holds none of the model shows the whole model instead
 *   - a filled triangle (SOLID with 3 corners, the arrowhead of imported dimensions) is drawn
 * Run with: node webcad/tests/browser/layout-viewport.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) fails++; };

const vp = (w, h, cx, cy, status, vh, extra = []) => ['0', 'VIEWPORT', '8', '0', '67', '1', '10', '100', '20', '80', '30', '0', '40', String(w), '41', String(h), '68', String(status),
  '12', String(cx), '22', String(cy), '45', String(vh), ...extra];
const dxf = ['0', 'SECTION', '2', 'ENTITIES',
  '0', 'LINE', '8', '0', '10', '1000', '20', '1000', '30', '0', '11', '1200', '21', '1100', '31', '0',
  '0', 'SOLID', '8', '0', '10', '1050', '20', '1050', '30', '0', '11', '1060', '21', '1050', '31', '0', '12', '1055', '22', '1054', '32', '0', '13', '1055', '23', '1054', '33', '0',
  ...vp(200, 160, 100, 80, 1, 160), ...vp(120, 90, 50, 40, 2, 90, ['17', '999', '27', '888']),
  '0', 'ENDSEC', '0', 'EOF', ''].join('\n');

(async () => {
  const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1400, height: 900 } });
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await page.route('http://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'text/plain', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
  await page.goto('http://webcad.test/index.html'); await page.waitForTimeout(2000);
  await page.evaluate((t) => window.WebCAD.loadText('vp.dxf', t), dxf); await page.waitForTimeout(1500);
  const r = await page.evaluate(() => {
    const d = window.WebCAD.doc;
    const vps = d.layouts.flatMap((L) => L.ents.filter((e) => e.type === 'vport'));
    const tri = d.entities.find((e) => e.type === 'solid2d');
    return { n: vps.length, vp: vps[0] && { cx: vps[0].cx, cy: vps[0].cy, k: vps[0].k, w: vps[0].x2 - vps[0].x1, h: vps[0].y2 - vps[0].y1 }, tri: tri ? Ent.prims(tri).filter((p) => p.k === 'tri').length : -1 };
  });
  check('the sheet viewport (first, no id) is not a window into the model', r.n === 1, JSON.stringify(r));
  check('the viewport that looked at an empty place now shows the whole model', r.vp && Math.abs(r.vp.cx - 1100) < 1 && Math.abs(r.vp.cy - 1050) < 1 && r.vp.k > 0 && 120 / r.vp.k >= 200 && 90 / r.vp.k >= 100, JSON.stringify(r.vp));
  check('a filled triangle (3-corner SOLID) is drawn', r.tri === 1, String(r.tri));

  const r2 = await page.evaluate(() => {
    const vp = (id, extra) => ['0','VIEWPORT','8','0','67','1','69',String(id),'68','1','10','100','20','80','30','0','40','200','41','160','45','160', ...extra];
    const dxf = ['0','SECTION','2','ENTITIES', ...vp(2,[12,12,22,22,17,17,27,27]), ...vp(3,[17,5,27,6]), '0','ENDSEC','0','EOF',''].join('\n');
    const res = IO.fromDXF(dxf);
    return res.paper.filter((e) => e.type === 'vport').map((v) => ({ cx: v.cx, cy: v.cy }));
  });
  check('viewport centre uses 12/22 when 17/27 are also present', !!r2[0] && Math.abs(r2[0].cx - 12) < 1e-6 && Math.abs(r2[0].cy - 22) < 1e-6, JSON.stringify(r2[0]));
  check('viewport centre falls back to 17/27 only when 12/22 are absent', !!r2[1] && Math.abs(r2[1].cx - 5) < 1e-6 && Math.abs(r2[1].cy - 6) < 1e-6, JSON.stringify(r2[1]));
  await b.close();
  if (fails) { console.log(fails + ' FAILED'); process.exit(1); }
  console.log('ALL PASSED');
})().catch((e) => { console.error(e); process.exit(1); });
