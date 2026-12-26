// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Typed answers while objects are being selected: L takes the object made last, P what the previous command was given; a part drawn with typed commands only.
 * Run with: node webcad/tests/browser/select-words.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..'), MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x && !ok ? '  ' + x : '')); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] }), page = await b.newPage({ viewport: { width: 1300, height: 850 } });
  page.on('pageerror', (e) => check('no page errors', false, e.message));
  await page.route('https://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404 }); });
  await page.goto('https://webcad.test/index.html'); await page.waitForFunction(() => window.WebCAD && window.Kernel);
  const type = async (...l) => { for (const t of l) { await page.evaluate((v) => WebCAD.submit(v), t); await page.waitForTimeout(t === '' ? 200 : 30); } }, J = JSON.stringify;
  const ents = () => page.evaluate(() => WebCAD.doc.entities.map((e) => ({ id: e.id, type: e.type, x: e.cx, vol: e.type === 'solid' ? +Kernel.massProps(Kernel.shapeOf(e)).volume.toFixed(1) : 0 })));
  const text = () => page.evaluate(() => { const h = document.querySelector('#cmdHistory'), t = h.textContent; h.textContent = ''; return t; });
  await page.evaluate(() => { WebCAD.doc.entities = []; WebCAD.api.markDirty(); });
  await type('MOVE', 'L'); check('an empty drawing has no last object', /There is no object yet/.test(await text())); await type('P'); check('and no previous selection', /no previous selection/.test(await text())); await page.evaluate(() => WebCAD.cancelCommand());
  await page.evaluate(() => { const c = (id, cx) => ({ id, type: 'circle', cx, cy: 0, r: 2, layer: '0' }); WebCAD.doc.entities = [c(3, 30), c(1, 10), c(2, 20)]; WebCAD.doc.nextId = 4; WebCAD.api.markDirty(); });
  await type('MOVE', 'L', '', '0,0', '5,0'); let e = await ents(); check('L is the newest object, wherever it lies in the drawing order', J(e.map((q) => q.x)) === J([35, 10, 20]), J(e));
  await type('MOVE', '10,2', '20,2', '', '0,0', '0,0'); await type('COPY', 'P', '', '0,0', '100,0', ''); e = await ents(); check('P is what the previous command was given', J(e.map((q) => q.x)) === J([35, 10, 20, 110, 120]), J(e));
  await type('ERASE', 'last', 'PREVIOUS', ''); e = await ents(); check('both words can be written out and add up', J(e.map((q) => q.x)) === J([35, 110]), J(e));
  await type('MOVE', 'X'); check('another word is refused with the list of answers', /L \(last\), P \(previous\) or ALL/.test(await text())); await page.evaluate(() => WebCAD.cancelCommand());

  /* a bushing with a hexagon hole, typed from beginning to end; the centre mark of the polygon is not the last object */
  await page.waitForFunction(() => Kernel.ok()); await page.evaluate(() => { WebCAD.doc.entities = []; WebCAD.api.markDirty(); });
  await type('RECTANG', '0,0', '40,15', 'REVOLVE', 'L', '', '0,0', '40,0', '360', 'UCS', 'Y', '90', 'POLYGON', '6', '0,0', 'C', '6', 'EXTRUDE', 'L', '', '50', 'UCS', 'W'); await page.waitForTimeout(300); e = (await ents()).filter((q) => q.type === 'solid');
  check('REVOLVE and EXTRUDE take L', e.length === 2 && Math.abs(e[0].vol - Math.PI * 225 * 40) < 1 && Math.abs(e[1].vol - 72 * Math.sqrt(3) * 50) < 1, J(e));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
