// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* PARTTOFORGE in the real app: the drawing of the stations, one undo, the hand-over to the Forming Studio, what the page says.
 * Run with: node webcad/tests/browser/part-to-forge-ui.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const eq = (n, a, b) => { const ok = JSON.stringify(a) === JSON.stringify(b); console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : `  ${JSON.stringify(a)} instead of ${JSON.stringify(b)}`)); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch(), page = await b.newPage({ viewport: { width: 1280, height: 800 } }), errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.route('http://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
  await page.goto('http://webcad.test/index.html'); await page.waitForFunction(() => window.WebCAD && window.PartToForge && typeof Commands !== 'undefined' && !!Commands.defs.PARTTOFORGE, null, { timeout: 60000 });
  await page.evaluate(() => WebCAD.submit('PARTTOFORGE')); await page.waitForSelector('#ptfModal');
  const text = () => page.evaluate(() => document.querySelector('#ptfBody').innerText), count = () => page.evaluate(() => WebCAD.doc.entities.length);
  eq('the page says that nothing is verified', [/not verified by a solver or a trial/.test(await text()), /WINNER|OPTIMI[SZ]ED/i.test(await text())], [true, false]);
  eq('no die steel in the list of billets', await page.evaluate(() => [...document.querySelectorAll('#ptfBody select')][0].innerText.match(/H13|D2|Carbide/)), null);
  const plan = await page.evaluate(() => { const r = PartToForge.optimizeForging(PartToForge.DEFAULT_PART).best; return { n: r.stages.reduce((m, s) => m + s.segs.length + 2, 0), kN: r.stages.slice(1).map((s) => s.forceKN), w: r.dWire, l: r.lBlank }; });
  await page.click('#ptfBody button:has-text("Draw Stages")'); eq('every cylinder of every station is drawn, with two lines of text', await count(), plan.n);
  eq('the drawn wire has the right size', await page.evaluate(() => { const p = WebCAD.doc.entities.find((e) => e.type === 'polyline').pts, x = p.map((q) => q.x), y = p.map((q) => q.y); return [Math.max(...x) - Math.min(...x), +(Math.max(...y) - Math.min(...y)).toFixed(2)]; }), [plan.w, plan.l]);
  await page.evaluate(() => WebCAD.submit('U')); await page.waitForTimeout(150); eq('one undo takes all of it back', await count(), 0);
  await page.click('#ptfBody button:has-text("Open in FORMINGSTUDIO")'); await page.waitForSelector('#formingModal');
  eq('the studio shows the same loads', await page.evaluate(() => FormingStudio.calcMultiStage(WebCAD.doc.formingProject).stages.map((s) => +s.peakForceKN.toFixed(1))), plan.kN);
  await page.click('#fsNav button:has-text("Billet")'); eq('the shank is held in the die there', await page.evaluate(() => +document.querySelector('#fsHeld').value > 20), true);
  eq('no error in the page', errs, []); await b.close(); console.log(fails ? `${fails} failed` : 'All passed'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('STOP', e.message); process.exit(1); });
