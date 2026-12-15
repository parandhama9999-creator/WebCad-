// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Dimension Style Manager browser test: it opens on the style of the selected dimensions,
 * a change there changes those dimensions, it says how many dimensions use the style and which
 * have their own overrides (and can clear them), and it fits in a short window (buttons reachable).
 * Run with: node webcad/tests/browser/dimstyle-dlg.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1500, height: 680 } });   // a short window
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.route('http://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
  await page.goto('http://webcad.test/index.html'); await page.waitForTimeout(2000);
  const doc = {
    layers: [{ name: '0', color: 7 }], blocks: {}, currentLayer: '0', nextId: 10,
    entities: [
      { id: 1, type: 'dim', layer: '0', x1: 0, y1: 0, x2: 0, y2: 90, ox: -10, oy: 45, rot: Math.PI / 2, dimstyle: 'ISO-25' },
      { id: 2, type: 'dim', layer: '0', x1: 100, y1: 0, x2: 100, y2: 90, ox: 110, oy: 45, rot: Math.PI / 2, dimstyle: 'ISO-25' },
      { id: 3, type: 'dim', layer: '0', x1: 0, y1: -20, x2: 100, y2: -20, ox: 50, oy: -30, rot: 0, dimstyle: 'ISO-25', h: 1 },
    ],
  };
  await page.evaluate((d) => { const W = window.WebCAD; W.loadText('ds.json', JSON.stringify(d)); W._int.step && 0; }, doc);
  const hasISO = await page.evaluate(() => !!window.WebCAD.doc.dimStyles['ISO-25']);
  check('drawing has the ISO-25 style', hasISO);
  // select the two dimensions, then open the manager
  await page.evaluate(() => { const W = window.WebCAD; W.S.dimStyle = 'Standard'; W.api.setSelection([1, 2]); });   // current style is another one
  await page.evaluate(() => window.WebCAD.submit('DIMSTYLE')); await page.waitForTimeout(400);
  const on = await page.evaluate(() => (document.querySelector('#dsList .sitem.on') || {}).textContent);
  check('opens on the style the selected dimensions use', /ISO-25/.test(on || ''), on);
  const info = await page.evaluate(() => document.querySelector('#dsInfo').textContent);
  check('says how many dimensions use the style', /Used by 3 dimensions/.test(info) && !/current/.test(info), info);
  check('warns about own overrides', /1 of them have their own settings/.test(info) && /text height/.test(info), info);

  // change the text height: the dimensions without an override follow
  const before = await page.evaluate(() => Ent.dimStyleOf(window.WebCAD.doc.entities[0]).txt);
  await page.click('.dstab[data-tab="2"]'); await page.fill('#dsFields input[data-k="txt"]', '7'); await page.dispatchEvent('#dsFields input[data-k="txt"]', 'change');
  const after = await page.evaluate(() => window.WebCAD.doc.entities.map((e) => Ent.dimStyleOf(e).txt));
  check('changing the style changes its dimensions', after[0] === 7 && after[1] === 7 && before !== 7, JSON.stringify([before, after]));
  check('a dimension with its own height keeps it', after[2] === 1, JSON.stringify(after));
  await page.click('#dsClearOvr');
  const cleared = await page.evaluate(() => [window.WebCAD.doc.entities[2].h, Ent.dimStyleOf(window.WebCAD.doc.entities[2]).txt]);
  check('"Make them follow the style" removes the override', cleared[0] === undefined && cleared[1] === 7, JSON.stringify(cleared));
  await page.evaluate(() => window.WebCAD.submit('U'));
  check('one U brings the override back', await page.evaluate(() => window.WebCAD.doc.entities[2].h === 1));

  // the dialog fits in the window: the Close button can be clicked
  const r = await page.locator('#dlgDimStyle').boundingBox();
  check('the dialog fits in the window', r.y >= 0 && r.y + r.height <= 680, JSON.stringify(r));
  const close = await page.locator('#dsClose').boundingBox();
  const vis = await page.evaluate(() => { const b = document.querySelector('#dsClose'); b.scrollIntoView({ block: 'nearest' }); const q = b.getBoundingClientRect(); const e = document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2); return e === b; });
  check('the Close button is reachable', vis, JSON.stringify(close));

  // nothing selected: opens on the current style
  await page.click('#dsClose');
  await page.evaluate(() => { window.WebCAD.api.setSelection([]); window.WebCAD.S.dimStyle = 'Standard'; });
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.WebCAD.submit('DIMSTYLE')); await page.waitForTimeout(300);
  const on2 = await page.evaluate(() => (document.querySelector('#dsList .sitem.on') || {}).textContent);
  const info2 = await page.evaluate(() => document.querySelector('#dsInfo').textContent);
  check('no selection: opens on the current style', /Standard/.test(on2 || ''), on2);
  check('an unused style says changing it changes nothing', /No dimension uses this style/.test(info2), info2);
  check('no page errors', errs.length === 0, errs.join(' | '));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  await b.close(); process.exit(fails ? 1 : 0);
})();
