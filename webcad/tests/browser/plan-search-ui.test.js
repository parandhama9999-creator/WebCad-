// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* "Find a plan that holds" in the PARTTOFORGE window. The pressing is answered by the test, so that the window itself is tested quickly; the real pressing is in plan-search.test.js. */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), { chromium } = require('playwright'), ROOT = path.join(__dirname, '..', '..'); let bad = 0;
const ok = (n, v, m = '') => { if (!v) bad++; console.log(v ? 'PASS' : 'FAIL', n, v ? '' : JSON.stringify(m)); };
(async () => {
  const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.json': 'application/json' };
  const sv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f.endsWith(path.sep) ? `${f}index.html` : f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': TYPE[path.extname(f) || '.html'] || 'application/octet-stream' }); r.end(d); }); }).listen(0);
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1400, height: 1000 }, deviceScaleFactor: process.env.SHOT ? 2 : 1 }), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`http://127.0.0.1:${sv.address().port}/index.html`); await p.waitForFunction(() => window.WebCAD && window.PartToForge && window.PlanSearch); await p.waitForTimeout(1000); await p.evaluate(() => WebCAD.submit('PARTTOFORGE')); await p.waitForSelector('#ptfFind', { state: 'attached' });
  const set = async (l, v) => { const i = p.locator(`#ptfBody label:has-text("${l}") input`).first(); await i.fill(String(v)); await i.dispatchEvent('change'); await p.waitForTimeout(100); };
  await set('Head Ø', 11); await set('Head H', 4); await set('Flange Ø', 0); await set('Shank Ø', 7); await set('Shank L', 18); await set('Own wire', 7); await set('Press kN', 900);
  /* answers in place of the solver: without a pocket the head is too large in some cases, with one it holds. window.never: nothing holds */
  await p.evaluate(() => {
    const RC = window.RobustCheck, FT = window.ForgeTools, body = { planes: [{ p: [[5.5, 0]] }] };
    FT.apart = (job) => { let go; const result = new Promise((ok, no) => { go = no; setTimeout(() => ok({ key: 'not the plan', solver: 'made up', runs: [{ kind: 'finish', name: 'Finish blow', station: 2, peak: 100, reached: 1, force: [], frames: [], body }], done: false, lost: 0, pocket: Boolean(job.head.pocket), fake: true }), window.slow || 30); }); return { result, stop: () => go(new Error('cancelled')) }; };
    RC.judge = (sim) => [{ state: sim.pocket && !window.never ? 'PASS' : 'RISK', what: 'Head diameter', has: 'Ø11.40', of: 'Ø11.00 ± 0.2', at: 2, fact: { size: 'head', lo: 10.9, hi: sim.pocket && !window.never ? 11 : 11.4, least: 10.8, most: 11.2 } }];
  });
  await p.evaluate(() => { window.slow = 3000; }); await p.click('#ptfFind'); await p.waitForSelector('#ptfCheckStop'); ok('says which plan is pressed', /Plan 1: 0 of 3/.test(await p.waitForFunction(() => { const t = document.querySelector('#ptfCheckRun').textContent; return /Plan/.test(t) ? t : null; }, null, { timeout: 9000 }).then((h) => h.jsonValue())));
  await p.click('#ptfCheckStop'); ok('can be cancelled', /search was cancelled/.test(await p.textContent('#ptfCheckRun')) && !(await p.$('#ptfFound'))); await p.evaluate(() => { window.slow = 30; });
  await p.click('#ptfFind'); await p.waitForSelector('#ptfFound', { state: 'attached', timeout: 30000 }); ok('found', /holds? in all five cases/.test(await p.textContent('#ptfFound')), await p.textContent('#ptfFound')); ok('what was changed', /pocket/.test(await p.textContent('#ptfFindLog')));
  ok('the plan on the screen is still the old one', !(await p.$('#ptfSpecial'))); if (process.env.SHOT) { await p.evaluate(() => document.querySelector('#ptfCheck').scrollIntoView()); await p.screenshot({ path: process.env.SHOT }); }
  await p.click('#ptfFindUse'); ok('taken: shown with its settings', /pocket of the punch/.test(await p.textContent('#ptfSpecial'))); ok('and its check', /^(READY|NOT RELEASED: 1 point)/.test(await p.textContent('#ptfCheckSays')), await p.textContent('#ptfCheckSays')); ok('the tools follow', /split at the bottom/.test(await p.textContent('#ptfBody')));
  await p.click('#ptfBefore'); ok('back to the plan before', !(await p.$('#ptfSpecial')) && !(await p.$('#ptfCheckSays')));
  await p.click('#ptfFind'); await p.waitForSelector('#ptfFindUse', { state: 'attached', timeout: 30000 }); await p.click('#ptfFindUse'); await p.click('#ptfRules'); ok('back to the rules', !(await p.$('#ptfSpecial')));
  await p.evaluate(() => { window.never = true; }); await p.click('#ptfFind'); await p.waitForSelector('#ptfFound', { state: 'attached', timeout: 60000 }); ok('says when nothing holds', /No (plan was found|change)/.test(await p.textContent('#ptfFound')) && /Head diameter/.test(await p.textContent('#ptfFoundLeft')), await p.textContent('#ptfFound'));
  ok('no error in the page', !errs.length, errs); await b.close(); sv.close(); console.log(bad ? `${bad} failed` : 'All passed'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('FAIL', e.message); process.exit(1); });
