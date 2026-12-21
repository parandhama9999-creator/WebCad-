// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* The ribbon minimise button cycles: full -> panel titles only -> tabs only -> hidden -> full.
 * Run with: node webcad/tests/browser/ribbon-min.test.js */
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
  const state = () => page.evaluate(() => {
    const r = document.getElementById('ribbon'), body = document.getElementById('ribbonBody');
    const pb = document.querySelector('.rpanel .rp-body'), tab = document.querySelector('.rtab');
    return {
      cls: r.className,
      h: Math.round(r.getBoundingClientRect().height),
      bodyShown: !!body && getComputedStyle(body).display !== 'none',
      panelBodyShown: !!pb && getComputedStyle(pb).display !== 'none',
      tabShown: !!tab && tab.getBoundingClientRect().height > 0,
    };
  });
  let s = await state();
  check('the ribbon starts full', s.bodyShown && s.panelBodyShown && s.h > 100, JSON.stringify(s));
  await page.click('#ribbonMin'); await page.waitForTimeout(150);
  s = await state();
  check('1st click: panel titles only', s.bodyShown && !s.panelBodyShown && s.h > 0 && s.h < 60, JSON.stringify(s));
  await page.click('#ribbonMin'); await page.waitForTimeout(150);
  s = await state();
  check('2nd click: tabs only', !s.bodyShown && s.tabShown, JSON.stringify(s));
  await page.click('#ribbonMin'); await page.waitForTimeout(150);
  s = await state();
  check('3rd click: ribbon hidden', s.h === 0, JSON.stringify(s));
  await page.evaluate(() => window.WebCAD.submit('RIBBON')); await page.waitForTimeout(150);
  s = await state();
  check('RIBBON brings the full ribbon back', s.bodyShown && s.panelBodyShown && s.h > 100, JSON.stringify(s));
  check('no page errors', errs.length === 0, errs.join('; '));
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'ribbon-min: all checks passed');
  process.exit(fails ? 1 : 0);
})();
