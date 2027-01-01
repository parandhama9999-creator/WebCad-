// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* "Check the limits" in the PARTTOFORGE window: five pressed cases, the answer, the stamp on the sheets. */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), { chromium } = require('playwright'), ROOT = path.join(__dirname, '..', '..'); let bad = 0;
const ok = (n, v, m = '') => { if (!v) bad++; console.log(v ? 'PASS' : 'FAIL', n, v ? '' : JSON.stringify(m)); };
(async () => {
  const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.json': 'application/json' };
  const sv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f.endsWith(path.sep) ? `${f}index.html` : f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': TYPE[path.extname(f) || '.html'] || 'application/octet-stream' }); r.end(d); }); }).listen(0);
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1400, height: 1000 }, deviceScaleFactor: process.env.SHOT ? 2 : 1 }), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`http://127.0.0.1:${sv.address().port}/index.html`); await p.waitForFunction(() => window.WebCAD && window.PartToForge && window.RobustCheck); await p.waitForTimeout(1000); await p.evaluate(() => WebCAD.submit('PARTTOFORGE')); await p.waitForSelector('#ptfCheckGo', { state: 'attached' });
  const set = async (l, v) => { const i = p.locator(`#ptfBody label:has-text("${l}") input`).first(); await i.fill(String(v)); await i.dispatchEvent('change'); await p.waitForTimeout(100); }, put = async (id, v) => { await p.fill(`#ptfCk_${id}`, String(v)); await p.dispatchEvent(`#ptfCk_${id}`, 'change'); await p.waitForTimeout(100); };
  await set('Head Ø', 11); await set('Head H', 4); await set('Flange Ø', 0); await set('Shank Ø', 7); await set('Shank L', 18); await set('Own wire', 7); await set('Press kN', 900);
  const stamps = () => p.evaluate(() => WebCAD.doc.entities.filter((e) => e.type === 'text' && RobustCheck.isStamp(e.text)).map((e) => e.text));
  await p.click('#ptfBody button:has-text("Draw Stages in 2D")'); await p.click('#ptfBody button:has-text("Draw Tools in 2D")'); let t = await stamps(); ok('sheets before the check', t.length === 2 && t.every((q) => q === 'NOT RELEASED: THE LIMITS WERE NOT CHECKED.'), t);
  await put('rmFrom', 5); await put('rmTo', 9); ok('a tensile strength that cannot be', /does not fit this material/.test(await p.textContent('#ptfCheck'))); await put('rmFrom', ''); await put('rmTo', '');
  await p.click('#ptfCheckGo'); await p.waitForSelector('#ptfCheckStop'); await p.click('#ptfCheckStop'); ok('can be cancelled', /cancelled/.test(await p.textContent('#ptfCheckRun')));
  await put('head', 2); await p.click('#ptfCheckGo'); await p.waitForSelector('#ptfCheckSays', { timeout: 280000, state: 'attached' }); const says = await p.textContent('#ptfCheck');
  ok('without a certificate it is not released', /NOT RELEASED/.test(await p.textContent('#ptfCheckSays')) && /no tensile strength from the wire certificate/.test(says), says.slice(0, 600)); ok('every limit in the table', (await p.$$('#ptfCheckTable tr')).length > 5);
  ok('no case failed', !/the calculation failed|of 5 cases were/.test(says), says); t = await stamps(); ok('the sheets say it too', t.length === 2 && t.every((q) => /^NOT RELEASED: \d+ POINT/.test(q)), t); ok('the plan itself is shown as pressed', await p.evaluate(() => Boolean(document.querySelector('#ptfSim'))));
  if (process.env.SHOT) { await p.evaluate(() => document.querySelector('#ptfCheck').scrollIntoView()); await p.waitForTimeout(300); await p.screenshot({ path: process.env.SHOT }); }
  await put('head', 1.9); t = await stamps(); ok('a change makes it unchecked again', t.every((q) => /NOT CHECKED/.test(q)) && !(await p.$('#ptfCheckSays')), t); ok('no error in the page', !errs.length, errs);
  await b.close(); sv.close(); console.log(bad ? `${bad} failed` : 'All passed'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('FAIL', e.message); process.exit(1); });
