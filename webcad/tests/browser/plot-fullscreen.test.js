// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* The Plot dialog fills the window, the preview takes the space, and the printer is chosen on the same page.
 * Run with: node webcad/tests/browser/plot-fullscreen.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1400, height: 900 } });
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await page.route('http://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'text/plain', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
  await page.goto('http://webcad.test/index.html'); await page.waitForTimeout(2000);
  await page.evaluate(() => { WebCAD.submit('LINE'); WebCAD.submit('0,0'); WebCAD.submit('100,50'); WebCAD.submit(''); WebCAD.submit('PLOT'); });
  await page.waitForTimeout(800);
  const r = await page.evaluate(() => {
    const d = document.querySelector('#dlgPlot').getBoundingClientRect(), c = document.querySelector('#plotPreview').getBoundingClientRect();
    return { dw: d.width, dh: d.height, cw: c.width, ch: c.height, vw: innerWidth, vh: innerHeight, printer: !!document.querySelector('#plPrinter'), pdfPrimary: document.querySelector('#plPdf').classList.contains('primary') };
  });
  check('dialog fills the window', Math.abs(r.dw - r.vw) < 2 && Math.abs(r.dh - r.vh) < 2, JSON.stringify(r));
  check('preview takes most of the window', r.cw > r.vw * 0.6 && r.ch > r.vh * 0.7, JSON.stringify(r));
  check('printer choice is on the plot page', r.printer);
  await page.selectOption('#plPrinter', 'system'); await page.waitForTimeout(200);
  const r2 = await page.evaluate(() => ({ printPrimary: document.querySelector('#plPrint').classList.contains('primary'), pdfPrimary: document.querySelector('#plPdf').classList.contains('primary'), kept: WebCAD.S ? WebCAD.S.plot.printer : 'n/a' }));
  check('choosing the system printer makes Print the main action', r2.printPrimary && !r2.pdfPrimary, JSON.stringify(r2));
  await b.close(); process.exit(fails ? 1 : 0);
})();
