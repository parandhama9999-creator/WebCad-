// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Dialog dragging browser test: a dialog moves by its title bar to every edge of the window
 * (over the ribbon too), its title bar stays reachable, double-click centres it, a palette opened
 * later comes to the front, in-app dialogs (askbox) move as well.
 * Run with: node webcad/tests/browser/dialogdrag.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1600, height: 950 } });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.route('http://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
  await page.goto('http://webcad.test/index.html'); await page.waitForTimeout(2000);
  const drag = async (sel, dx, dy) => { const bb = await page.locator(sel).first().boundingBox(); const gx = Math.max(bb.x, 0) + 40; await page.mouse.move(gx, bb.y + 6); await page.mouse.down(); await page.mouse.move(gx + dx, bb.y + 6 + dy, { steps: 6 }); await page.mouse.up(); };
  const bb = (sel) => page.locator(sel).first().boundingBox();

  await page.evaluate(() => window.WebCAD.submit('DIMSTYLE')); await page.waitForTimeout(200);
  const D = '#dlgDimStyle', H = '#dlgDimStyle .pal-head';
  await drag(H, -3000, -3000);
  let r = await bb(D);
  check('moves to the top-left corner, over the ribbon', r.y === 0 && r.x < 0 && r.x + r.width >= 120, JSON.stringify(r));
  const onTop = await page.evaluate(() => { const e = document.elementFromPoint(60, 10); return !!(e && e.closest('#dlgDimStyle')); });
  check('the dialog is drawn above the ribbon', onTop);
  await drag(H, 4000, 4000);
  r = await bb(D); const h = await bb(H);
  check('moves to the bottom-right corner, title bar still reachable', r.x === 1600 - 120 && h.y + h.height <= 950 && h.y >= 950 - h.height - 1, JSON.stringify([r, h]));
  await drag(H, -700, -500);
  r = await bb(D);
  check('moves freely in between', r.x > 0 && r.y > 0, JSON.stringify(r));
  const hb = await bb(H); await page.mouse.dblclick(Math.max(hb.x, 0) + 60, hb.y + 6);
  r = await bb(D);
  check('double-click on the title bar centres it', Math.abs(r.x + r.width / 2 - 800) <= 2, JSON.stringify(r));

  await page.evaluate(() => window.WebCAD.submit('LAYER')); await page.waitForTimeout(200);
  const z = await page.evaluate(() => [+getComputedStyle(document.querySelector('#dlgDimStyle')).zIndex, +getComputedStyle(document.querySelector('#palLayers')).zIndex]);
  check('a palette opened later is in front of the moved dialog', z[1] > z[0], JSON.stringify(z));
  { const hb2 = await bb(H); await page.mouse.move(hb2.x + hb2.width - 120, hb2.y + 6); await page.mouse.down(); await page.mouse.move(hb2.x + hb2.width - 110, hb2.y + 16, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(100); }   // grab the title bar on its right, away from the Layers palette
  const z2 = await page.evaluate(() => [+getComputedStyle(document.querySelector('#dlgDimStyle')).zIndex, +getComputedStyle(document.querySelector('#palLayers')).zIndex]);
  check('dragging a dialog brings it to the front', z2[0] > z2[1], JSON.stringify(z2));

  await page.keyboard.press('Escape');
  await page.evaluate(() => { window.WebCAD.submit('MATCHPROP'); window.WebCAD.submit('S'); }); await page.waitForSelector('.mp-box'); await page.waitForTimeout(500);
  const m0 = await bb('.mp-box');
  await drag('.mp-box .askbox-title', 400, -300);
  const m1 = await bb('.mp-box');
  check('in-app dialogs (askbox) move by their title', Math.abs(m1.x - m0.x - 400) <= 2 && Math.abs(m1.y - Math.max(0, m0.y - 300)) <= 1 && Math.abs(m1.width - m0.width) <= 1, JSON.stringify([m0, m1]));
  check('no page errors', errs.length === 0, errs.join(' | '));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  await b.close(); process.exit(fails ? 1 : 0);
})();
