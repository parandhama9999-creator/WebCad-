// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Command line options are clickable links, also when the prompt text already lists them in
 * brackets (TOLERANCE, UCS); a long list wraps instead of being cut off.
 * Run with: node webcad/tests/browser/prompt-links.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1200, height: 700 } });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.route('http://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
  await page.goto('http://webcad.test/index.html'); await page.waitForTimeout(2000);
  await page.evaluate(() => window.WebCAD.submit('TOLERANCE')); await page.waitForTimeout(150);
  const t = await page.evaluate(() => ({ links: [...document.querySelectorAll('#prompt a')].map((a) => a.textContent), text: document.querySelector('#prompt').textContent }));
  check('TOLERANCE: all 14 characteristics are links', t.links.length === 14 && t.links.includes('Perpendicularity') && t.links.includes('TotalRunout'), t.links.join(','));
  check('options are not listed twice', (t.text.match(/Flatness/g) || []).length === 1, t.text);
  const vis = await page.evaluate(() => { const a = document.querySelector('#prompt a[data-opt="TotalRunout"]').getBoundingClientRect(); return a.width > 0 && a.right <= innerWidth && a.bottom <= innerHeight; });
  check('the last option is visible (the line wraps)', vis);
  await page.click('#prompt a[data-opt="Flatness"]'); await page.waitForTimeout(100);
  check('clicking an option answers the prompt', /Tolerance value/.test(await page.textContent('#prompt')));
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.WebCAD.submit('FILLET')); await page.waitForTimeout(100);
  check('FILLET shows its options (incl. Radius) as links', await page.evaluate(() => { const l = [...document.querySelectorAll('#prompt a')].map((a) => a.textContent); return l.includes('Radius') && l.includes('Polyline') && l.includes('Trim'); }));
  check('no page errors', errs.length === 0, errs.join(' | '));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  await b.close(); process.exit(fails ? 1 : 0);
})();
