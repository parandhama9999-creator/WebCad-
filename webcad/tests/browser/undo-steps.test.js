// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
/* Undo goes back one step at a time: each LINE segment, each COPY, each object drawn is its own
 * undo step; U / Ctrl+Z inside LINE takes back only the last segment and LINE keeps going; REDO
 * brings steps back one at a time.
 * Run with: node webcad/tests/browser/undo-steps.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1400, height: 900 } });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.route('http://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
  await page.goto('http://webcad.test/index.html'); await page.waitForTimeout(2000);
  await page.evaluate(() => window.WebCAD.loadText('u.json', JSON.stringify({ layers: [{ name: '0', color: 7 }], blocks: {}, currentLayer: '0', nextId: 1, entities: [] })));
  const sub = (...xs) => page.evaluate((xs) => { for (const x of xs) window.WebCAD.submit(x); }, xs);
  const count = () => page.evaluate(() => window.WebCAD.doc.entities.length);

  // LINE with 4 segments, then a circle
  await sub('LINE', '0,0', '10,0', '10,10', '0,10', '0,20', '');
  await sub('CIRCLE', '50,50', '5');
  check('drew 4 lines and a circle', await count() === 5);
  await sub('U'); check('U removes only the circle', await count() === 4);
  await sub('U'); check('next U removes only the last line segment', await count() === 3);
  await sub('U'); await sub('U'); check('two more U: one line left', await count() === 1);
  await sub('REDO'); check('REDO brings back one segment', await count() === 2);
  await sub('REDO', 'REDO', 'REDO'); check('REDO again brings back everything', await count() === 5);

  // inside LINE: U takes back the last segment, LINE continues from its start point
  await sub('LINE', '100,0', '110,0', '110,10', '110,20');
  check('3 new segments while LINE is running', await count() === 8);
  await sub('U'); check('U inside LINE removes only the last segment', await count() === 7);
  await page.keyboard.press('Control+z'); check('Ctrl+Z inside LINE removes only the previous segment', await count() === 6);
  await sub('120,0', '');
  const last = await page.evaluate(() => window.WebCAD.doc.entities[window.WebCAD.doc.entities.length - 1]);
  check('LINE continues from the right point', last.x1 === 110 && last.y1 === 0 && last.x2 === 120, JSON.stringify(last));
  await sub('U'); check('after LINE: U removes its last segment only', await count() === 6);
  await sub('U'); check('the in-command undos left no extra steps', await count() === 5);

  // COPY multiple: each copy is a step
  await page.evaluate(() => window.WebCAD.api.setSelection([window.WebCAD.doc.entities[0].id]));
  await sub('COPY', '0,0', '0,100', '0,200', '0,300', '');
  check('3 copies made', await count() === 8);
  await sub('U'); check('U removes only the last copy', await count() === 7);
  check('no page errors', errs.length === 0, errs.join(' | '));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  await b.close(); process.exit(fails ? 1 : 0);
})();
