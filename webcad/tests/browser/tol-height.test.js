// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Tolerance text height browser test: deviation tolerances are drawn stacked, upper over
 * lower, at DIMTFAC x the dimension text height (default 0.7); symmetric ± tolerances are smaller
 * too; a factor of 1 keeps full height; the plain label (reports) is unchanged.
 * Run with: node webcad/tests/browser/tol-height.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) fails++; };
const near = (a, b, t = 1e-6) => Math.abs(a - b) < t;
(async () => {
  const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 2 });
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await page.route('http://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
  await page.goto('http://webcad.test/index.html'); await page.waitForTimeout(2000);

  // like the tester's part: a 12.75 linear and an R1.10 radius, both +0.02/-0.00
  const doc = {
    layers: [{ name: '0', color: 7 }],
    entities: [
      { id: 1, type: 'dim', kind: 'lin', layer: '0', x1: 0, y1: 0, x2: 0, y2: 12.75, ox: -5, oy: 6, dimstyle: 'ISO-25', tolMode: 'deviation', tolUpper: 0.02, tolLower: 0 },
      { id: 2, type: 'dim', kind: 'rad', layer: '0', x1: 12, y1: 11.65, r: 1.1, ox: 18, oy: 18, dimstyle: 'ISO-25', tolMode: 'deviation', tolUpper: 0.02, tolLower: 0 },
      { id: 3, type: 'dim', kind: 'lin', layer: '0', x1: 0, y1: -4, x2: 12.75, y2: -4, ox: 6, oy: -9, dimstyle: 'ISO-25', tolMode: 'symmetric', tolUpper: 0.05 },
      { id: 4, type: 'dim', kind: 'lin', layer: '0', x1: 0, y1: 20, x2: 12.75, y2: 20, ox: 6, oy: 25, dimstyle: 'ISO-25', tolMode: 'deviation', tolUpper: 0.02, tolLower: 0.01, tolFac: 1 },
      { id: 5, type: 'line', layer: '0', x1: 0, y1: 0, x2: 12.75, y2: 0 },
      { id: 6, type: 'dim', kind: 'lin', layer: '0', x1: 16, y1: -4, x2: 26, y2: -4, ox: 21, oy: -9, dimstyle: 'ISO-25', tolMode: 'deviation', tolUpper: 0.02, tolLower: 0 },
    ],
    blocks: {}, currentLayer: '0', nextId: 7,
  };
  await page.evaluate((d) => { window.WebCAD.loadText('tol.json', JSON.stringify(d)); for (const x of ['ZOOM', 'W', '-14,-14', '30,30']) window.WebCAD.submit(x); }, doc);
  await page.waitForTimeout(300);

  const texts = (id) => page.evaluate((id) => {
    const e = window.WebCAD.doc.entities.find((q) => q.id === id);
    return { txt: Ent.dimStyleOf(e).txt, plain: Ent.dimLabel(e), t: Ent.prims(e).filter((p) => p.k === 'text').map((p) => ({ s: p.s, h: p.h, x: p.p.x, y: p.p.y })) };
  }, id);

  let r = await texts(1);
  const main = r.t.find((t) => t.s.includes('12.75')), up = r.t.find((t) => t.s === '+0.02'), lo = r.t.find((t) => t.s === '-0.00');
  check('linear: main value at full text height', main && near(main.h, r.txt), JSON.stringify(r.t));
  check('linear: upper and lower tolerance are separate texts', up && lo);
  check('linear: tolerance height is 0.7 x text height (DIMTFAC default)', up && lo && near(up.h, 0.7 * r.txt) && near(lo.h, 0.7 * r.txt), JSON.stringify([up, lo, r.txt]));
  // the dim is vertical (text rotated 90°): "up" in text space is -x
  check('linear: upper tolerance is stacked above the lower one', up && lo && up.x < lo.x - 0.3 * r.txt && near(up.y, lo.y, 0.2 * r.txt), JSON.stringify([up, lo]));
  check('plain label (reports) unchanged', r.plain === '12.75 +0.02/-0.00', r.plain);

  r = await texts(2);
  const rup = r.t.find((t) => t.s === '+0.02'), rmain = r.t.find((t) => /R1\.10/.test(t.s));
  check('radius: R value full height, tolerance smaller', rmain && rup && near(rmain.h, r.txt) && near(rup.h, 0.7 * r.txt), JSON.stringify(r.t));

  r = await texts(3);
  const sym = r.t.find((t) => t.s.includes('±'));
  check('symmetric: ± value is smaller than the main value', sym && near(sym.h, 0.7 * r.txt) && r.t.some((t) => t.s.includes('12.75') && near(t.h, r.txt)), JSON.stringify(r.t));

  r = await texts(4);
  const f1 = r.t.find((t) => t.s === '+0.02');
  check('tolFac 1 keeps the stack at full height', f1 && near(f1.h, r.txt), JSON.stringify(r.t));

  r = await texts(6);
  const low = r.t.find((t) => t.s === '-0.00');
  check('stacked tolerance clears the dimension line (text lifted)', low && low.y > -9 + 0.05 * r.txt, JSON.stringify(r.t));

  const styleFac = await page.evaluate(() => (window.WebCAD.doc.dimStyles || {})['ISO-25']?.tolFac ?? Ent.dimStyleOf({ type: 'dim', dimstyle: 'ISO-25' }).tolFac);
  check('built-in ISO-25 style has tolerance height factor 0.7', near(styleFac, 0.7), String(styleFac));

  // drawing shows something and no page errors
  fs.mkdirSync(path.join(__dirname, 'screenshots'), { recursive: true });
  await page.locator('#cv').screenshot({ path: path.join(__dirname, 'screenshots', 'tol-height.png') });

  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  await b.close(); process.exit(fails ? 1 : 0);
})();
