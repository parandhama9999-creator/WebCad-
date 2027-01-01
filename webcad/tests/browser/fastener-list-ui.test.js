// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* FASTENERSTAGE in the real app: the list of heads opens, a click on a picture draws the three sheets and presses every blow; where the plan cannot be
 * pressed the sheets are drawn all the same and the reason is shown. Run with: node webcad/tests/browser/fastener-list-ui.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..'), MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const eq = (n, a, b) => { const ok = JSON.stringify(a) === JSON.stringify(b); console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : `  ${JSON.stringify(a)} instead of ${JSON.stringify(b)}`)); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch(), page = await b.newPage({ viewport: { width: 1280, height: 900 } }), errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.route('http://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
  await page.goto('http://webcad.test/index.html'); await page.waitForFunction(() => window.WebCAD && window.FastenerCatalog && typeof Commands !== 'undefined' && !!Commands.defs.FASTENERSTAGE, null, { timeout: 60000 });
  const sheets = () => page.evaluate(() => { const t = WebCAD.doc.entities.filter((e) => e.type === 'text').map((e) => e.text); return ['FORGING SEQUENCE', 'TOOLS IN THE PRESS', 'TOOL DRAWINGS'].map((n) => t.filter((q) => q.endsWith(n)).length); });
  await page.evaluate(() => WebCAD.submit('FASTENERSTAGE')); await page.waitForSelector('#ptfShelf');
  for (const field of ['aero', 'auto']) { await page.click(`#ptfField-${field}`); eq(`${field}: a picture for every kind`, await page.evaluate((f) => [...document.querySelectorAll('.ptfKind')].length === FastenerCatalog.list(f).length, field), true); }
  /* a pin without thread is the quickest to press */
  await page.selectOption('#ptfSize', 'M6'); await page.click('[data-kind=pinhead]'); await page.waitForFunction(() => WebCAD.doc.entities.some((e) => e.type === 'text' && /^CALCULATED \d+ kN AT 95 %/.test(e.text)), null, { timeout: 180000 });
  eq('one click: three sheets and the calculated load', await sheets(), [1, 1, 1]); eq('no blow left out', await page.evaluate(() => WebCAD.doc.entities.filter((e) => e.type === 'text' && /NOT YET CALCULATED/.test(e.text)).length), 0);
  /* a large flange bolt in a strong alloy: no shape for the first blow */
  await page.evaluate(() => { WebCAD.doc.entities = []; WebCAD.refreshAll(); PartToForge.closeModal(); WebCAD.submit('FASTENERSTAGE'); }); await page.waitForSelector('#ptfShelf'); await page.click('#ptfField-aero'); await page.selectOption('#ptfSize', 'M16'); await page.selectOption('#ptfMat', 'A286'); await page.click('[data-kind=hexflange]');
  await page.waitForFunction(() => WebCAD.doc.entities.some((e) => e.type === 'text' && /TOOL DRAWINGS$/.test(e.text)), null, { timeout: 30000 }); await page.waitForTimeout(500);
  eq('not pressable: the sheets are there', await sheets(), [1, 1, 1]); eq('and the reason is shown', await page.evaluate(() => /wire is too thick for a cone preform/.test(document.querySelector('#ptfBody').innerText)), true);
  eq('no error in the page', errs, []); await b.close(); console.log(fails ? `${fails} failed` : 'All passed'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('STOP', e.message); process.exit(1); });
