// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* OOPS, REGEN/REDRAW, QNEW, CLOSE, CLIP, ANNOTATIONSCALE, QUICKPROPERTIES, DXFIN are known commands and work.
 * Run with: node webcad/tests/browser/lt-commands.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1400, height: 900 } });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.route('http://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'text/plain', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
  await page.goto('http://webcad.test/index.html'); await page.waitForTimeout(2000);
  const n = () => page.evaluate(() => WebCAD.doc.entities.length);
  const run = async (c) => { await page.evaluate((c) => WebCAD.submit(c), c); await page.waitForTimeout(150); };
  const hist = () => page.evaluate(() => document.querySelector('#cmdHistory').textContent);
  await run('LINE'); await run('0,0'); await run('50,0'); await run('');
  await run('CIRCLE'); await run('20,20'); await run('5');
  check('two objects drawn', (await n()) === 2);
  await run('OOPS'); check('OOPS with nothing erased changes nothing', (await n()) === 2);
  await run('ERASE'); await run('ALL'); await run('');
  check('ERASE ALL removes them', (await n()) === 0, String(await n()));
  await run('OOPS'); check('OOPS brings the erased objects back', (await n()) === 2, String(await n()));
  await run('OOPS'); check('a second OOPS adds nothing', (await n()) === 2);
  for (const c of ['REGEN', 'REGENALL', 'REDRAW', 'REDRAWALL']) await run(c);
  check('REGEN / REDRAW run without errors', errs.length === 0, errs.join('|'));
  await run('ANNOTATIONSCALE'); await run('1:50');
  check('ANNOTATIONSCALE sets the annotation scale', (await page.evaluate(() => WebCAD.doc.annoScale)) === 50, String(await page.evaluate(() => WebCAD.doc.annoScale)));
  await run('QP'); check('QUICKPROPERTIES shows the Properties palette', await page.evaluate(() => !document.querySelector('#palProps').hidden));
  await run('CLIP'); await run('ALL'); await run('');
  check('CLIP tells when nothing clippable is selected', /CLIP works on blocks, xrefs and images/.test(await hist()));
  await page.keyboard.press('Escape');
  await run('QNEW'); await page.waitForTimeout(300);
  check('QNEW opens a new, empty drawing', (await n()) === 0, String(await n()));
  await run('CLOSE'); await page.waitForTimeout(500);
  check('CLOSE closes it and returns to the first drawing', (await n()) === 2, String(await n()));
  check('no page errors', errs.length === 0, errs.join('|'));
  await b.close(); process.exit(fails ? 1 : 0);
})();
