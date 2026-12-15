// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* The command history stays hidden: running commands, focusing or clicking the command line do not
 * bring it up. Only its own button (or F2) opens it; an error shows just its own line for a few seconds.
 * Run with: node webcad/tests/browser/cmd-history.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.json': 'application/json' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) fails++; };

(async () => {
  const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1400, height: 900 } });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.route('https://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
  await page.goto('https://webcad.test/index.html'); await page.waitForTimeout(2500);
  const ev = (f, a) => page.evaluate(f, a);
  const shown = () => ev(() => { const h = document.getElementById('cmdHistory'); return { cls: h.className, vis: [...h.children].filter((c) => getComputedStyle(c).display !== 'none').length, op: +getComputedStyle(h).opacity }; });
  await ev(() => { const S = window.WebCAD.submit; S('LINE'); S('0,0'); S('10,10'); S(''); S('CIRCLE'); S('5,5'); S('2'); });
  await page.focus('#cmd'); await page.waitForTimeout(700);
  let s = await shown();
  check('after commands and focusing the command line the history is hidden', /faded/.test(s.cls) && s.op === 0, JSON.stringify(s));
  await page.click('#cmdLineInner', { force: true }); await page.waitForTimeout(700);
  s = await shown();
  check('clicking the command line does not open the history', !/expanded/.test(s.cls) && s.op === 0, JSON.stringify(s));
  await ev(() => window.WebCAD.log('Something is wrong', 'err')); await page.waitForTimeout(700);
  s = await shown();
  check('an error shows only its own line', /peek/.test(s.cls) && s.vis === 1 && s.op > 0.9, JSON.stringify(s));
  await page.waitForTimeout(5600);
  s = await shown();
  check('the error line goes away again', s.op === 0, JSON.stringify(s));
  await page.evaluate(() => document.getElementById('cmdHistToggle').click()); await page.waitForTimeout(700);
  s = await shown();
  check('the history button opens the whole history', /expanded/.test(s.cls) && s.vis > 5 && s.op === 1, JSON.stringify(s));
  await page.evaluate(() => document.getElementById('cmdHistToggle').click()); await page.waitForTimeout(700);
  s = await shown();
  check('the history button closes it again', !/expanded/.test(s.cls) && s.op === 0, JSON.stringify(s));
  await page.keyboard.press('F2'); await page.waitForTimeout(700);
  s = await shown();
  check('F2 opens the history', /expanded/.test(s.cls) && s.op === 1, JSON.stringify(s));
  await page.waitForTimeout(300);
  check('no page errors', errs.length === 0, errs.join(' | '));
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
