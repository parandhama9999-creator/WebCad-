// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* What is typed while UNION, SUBTRACT or SLICE still work on their result waits for it: the result must not end the next command.
 * Run with: node webcad/tests/browser/type-ahead.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..'), MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (!ok && x !== '' ? '  ' + JSON.stringify(x) : '')); if (!ok) fails++; }, near = (a, b, t = 0.01) => Math.abs(a - b) < t;
(async () => {
  const b = await chromium.launch(), page = await b.newPage({ viewport: { width: 1200, height: 800 } }); page.on('pageerror', (e) => check('no page errors', false, e.message));
  await page.route('https://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'text/plain', body: fs.readFileSync(p) }) : r.fulfill({ status: 404 }); });
  await page.goto('https://webcad.test/index.html'); await page.waitForFunction(() => window.WebCAD && window.Kernel && Kernel.ok(), null, { timeout: 60000 }); await page.waitForTimeout(500);
  /* all words at once, as a fast hand, a script or a pasted text gives them */
  const all = async (...l) => { await page.evaluate((l) => { WebCAD.cancelCommand(); for (const c of l) WebCAD.submit(c); }, l); await page.waitForTimeout(1200); return page.evaluate(() => ({ v: WebCAD.doc.entities.map((e) => Kernel.massProps(Kernel.shapeOf(e)).volume), busy: WebCAD.busy, said: document.querySelector('#cmdHistory').textContent })); }, clean = () => page.evaluate(() => { WebCAD.cancelCommand(); for (const e of [...WebCAD.doc.entities]) WebCAD.api.remove(e.id); });
  let r = await all('BOX', '0,0', '20,20', '20', 'BOX', '10,0', '40,20', '20', 'UNION', 'ALL', '', 'BOX', '100,0', '110,10', '10'); check('a command typed right after UNION is carried out', r.v.length === 2 && r.v.some((v) => near(v, 16000)) && r.v.some((v) => near(v, 1000)) && !r.busy, r.v);
  check('it is said that the word waits', /Waiting for the 3D result/.test(r.said));
  await clean(); r = await all('BOX', '0,0', '20,20', '20', 'BOX', '10,0', '40,20', '20', 'BOX', '30,0', '60,20', '20', 'UNION', '10,0,20', '40,0,20', '', 'UNION', 'ALL', '', 'SLICE', 'ALL', '', 'YZ', '10,0,0', 'Both', 'BOX', '100,0', '110,10', '10'); check('three results one after another, then a box', r.v.some((v) => near(v, 1000)) && near(r.v.reduce((a, v) => a + v, 0), 25000) && !r.busy, r.v);
  await clean(); await page.evaluate(() => { for (const c of ['BOX', '0,0', '20,20', '20', 'BOX', '10,0', '40,20', '20', 'UNION', 'ALL', '', 'BOX', '100,0', '110,10', '10']) WebCAD.submit(c); document.activeElement.blur(); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); }); await page.waitForTimeout(900); r = await page.evaluate(() => WebCAD.doc.entities.length); check('Esc drops what waits, the result still comes', r === 1, r);
  await b.close(); console.log(fails ? `\n${fails} check(s) failed.` : '\nAll checks passed.'); process.exit(fails ? 1 : 0);
})();
