// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
/* Ordinate datum: DIMORDINATE measures from the world origin, from a point set with its Datum
 * option or DIMDATUM (saved in the drawing, undoable), or from the UCS origin.
 * Run with: node webcad/tests/browser/ord-datum.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1400, height: 900 } });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.route('http://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
  await page.goto('http://webcad.test/index.html'); await page.waitForTimeout(2000);
  const o = await page.evaluate(() => {
    const W = window.WebCAD; W.loadText('o.json', JSON.stringify({ layers: [{ name: '0', color: 7 }], blocks: {}, currentLayer: '0', nextId: 1, entities: [] }));
    const sub = (...x) => x.forEach((v) => W.submit(v));
    const dims = () => W.doc.entities.filter((e) => e.type === 'dim');
    sub('DIMORDINATE', '30,20', '30,40');
    sub('DIMORDINATE', 'D', '10,5', '30,20', '50,20');
    const saved = W.doc.ordDatum && { ...W.doc.ordDatum };
    sub('DIMDATUM', 'U'); const reset = W.doc.ordDatum || null;
    sub('UCS', '100,100', ''); sub('DIMORDINATE', '30,0', '30,20');
    sub('DIMDATUM', '5,5'); const inUcs = W.doc.ordDatum && { ...W.doc.ordDatum }; sub('U'); const undone = W.doc.ordDatum || null;
    return { d: dims().map((e) => [e.axis, e.bx, e.by, Ent.dimMeasure ? Ent.dimMeasure(e) : null]), saved, reset, inUcs, undone };
  });
  check('no datum set: world origin', o.d[0][1] === 0 && o.d[0][2] === 0, JSON.stringify(o.d[0]));
  check('Datum option sets the 0,0 point and the dimension measures from it', o.d[1][0] === 'y' && o.d[1][1] === 10 && o.d[1][2] === 5 && o.saved && o.saved.x === 10, JSON.stringify([o.d[1], o.saved]));
  check('DIMDATUM Ucs removes the datum point', o.reset === null);
  check('with a UCS the datum is the UCS origin', o.d[2][1] === 100 && o.d[2][2] === 100, JSON.stringify(o.d[2]));
  check('a datum typed in a UCS is in UCS coordinates', o.inUcs && o.inUcs.x === 105 && o.inUcs.y === 105, JSON.stringify(o.inUcs));
  check('U takes the datum change back', o.undone === null);
  check('no page errors', errs.length === 0, errs.join(' | '));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  await b.close(); process.exit(fails ? 1 : 0);
})();
