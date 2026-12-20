// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* A drawing placed under a block (a sheet whose lettering runs over the views): clicking on the plain geometry
 * selects that geometry, and a double click edits it; the block is still picked where only the block is.
 * Run with: node webcad/tests/browser/pick-prefers-geometry.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) fails++; };
/* a block with a long horizontal line at y = 0.3 and a part drawing: a vertical line at x = 50 that crosses it */
const dxf = ['0', 'SECTION', '2', 'BLOCKS',
  '0', 'BLOCK', '8', '0', '2', 'SHEET', '70', '0', '10', '0', '20', '0', '30', '0', '3', 'SHEET',
  '0', 'LINE', '8', '0', '10', '0', '20', '0.3', '30', '0', '11', '100', '21', '0.3', '31', '0',
  '0', 'ENDBLK', '8', '0', '0', 'ENDSEC',
  '0', 'SECTION', '2', 'ENTITIES',
  '0', 'LINE', '8', '0', '10', '50', '20', '-20', '30', '0', '11', '50', '21', '20', '31', '0',
  '0', 'INSERT', '8', '0', '2', 'SHEET', '10', '0', '20', '0', '30', '0',
  '0', 'ENDSEC', '0', 'EOF', ''].join('\n');
(async () => {
  const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1400, height: 900 } });
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await page.route('http://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'text/plain', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
  await page.goto('http://webcad.test/index.html'); await page.waitForTimeout(2000);
  await page.evaluate((t) => { window.WebCAD.loadText('pick.dxf', t); window.WebCAD.submit('ZOOM'); window.WebCAD.submit('E'); }, dxf); await page.waitForTimeout(1200);
  const scr = (wx, wy) => page.evaluate(([x, y]) => { const v = window.WebCAD.view, c = document.getElementById('cv'), r = c.getBoundingClientRect(), W = parseFloat(c.style.width), H = parseFloat(c.style.height); return { x: r.left + (x * v.scale + W / 2 - v.cx * v.scale), y: r.top + (-y * v.scale + H / 2 + v.cy * v.scale) }; }, [wx, wy]);
  const selTypes = () => page.evaluate(() => [...window.WebCAD.selection].map((id) => window.WebCAD.doc.entities.find((e) => e.id === id).type).join(','));
  const sc = await page.evaluate(() => window.WebCAD.view.scale);
  let p = await scr(50 + 1.0 / sc, 0.3);   // one pixel beside the vertical line, exactly on the block line
  await page.mouse.click(p.x, p.y); await page.waitForTimeout(200);
  check('a click where plain geometry and a block are about equally close selects the geometry', (await selTypes()) === 'line', await selTypes());
  await page.mouse.dblclick(p.x, p.y); await page.waitForTimeout(500);
  check('and a double click does not open the Block Editor', !(await page.evaluate(() => window.WebCAD.tabsInfo().some((t) => /Block Editor/.test(t.name)))));
  await page.keyboard.press('Escape');
  p = await scr(20, 0.3);       // on the block's line only
  await page.mouse.click(p.x, p.y); await page.waitForTimeout(200);
  check('where only the block is, the block is picked', (await selTypes()) === 'insert', await selTypes());
  await b.close();
  if (fails) { console.log(fails + ' FAILED'); process.exit(1); }
  console.log('ALL PASSED');
})().catch((e) => { console.error(e); process.exit(1); });
