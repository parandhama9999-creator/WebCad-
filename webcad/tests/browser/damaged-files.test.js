// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* A damaged drawing file (invalid numbers, a point list that is not a list, hostile names) opens without
 * stopping the app: the damaged objects are left out and reported, the rest loads, and names are shown as text.
 * Run with: node webcad/tests/browser/damaged-files.test.js */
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
  const good = [{ id: 1, type: 'line', layer: '0', x1: 0, y1: 0, x2: 10, y2: 5 }, { id: 2, type: 'circle', layer: '0', cx: 5, cy: 5, r: 3 }];
  const bad = [{ id: 3, type: 'line', layer: '0', x1: 'abc', y1: 0, x2: 1, y2: 1 }, { id: 4, type: 'pline', layer: '0', pts: null }, { id: 5, type: 'hatch', layer: '0', loops: 7 },
    { id: 6, type: 'leader', layer: '0', pts: {}, text: 'x' }, { id: 7, type: 'circle', layer: '0', cx: null, cy: 0, r: 1 }, { id: 8, type: 'table', layer: '0', x: 0, y: 0, rows: 1, cols: 1, cells: [] }, { id: 9, type: 'arc', layer: '0', cx: 0, cy: 0, r: 1e999, a1: 0, a2: 1 }, null];
  const P = '"><img src=x onerror="window.__xss=1">';
  const doc = { layers: [{ name: '0', color: 7 }, { name: 'L' + P, color: 1 }], currentLayer: '0', entities: [...good, ...bad, { id: 20, type: 'text', layer: 'L' + P, x: 0, y: 5, h: 2, text: P }], blocks: {}, textStyles: { ['S' + P]: { font: 'Arial', height: 0, width: 1 } } };
  await ev((t) => window.WebCAD.loadText('damaged.json', t), JSON.stringify(doc)); await page.waitForTimeout(500);
  const n = await ev(() => window.WebCAD.doc.entities.map((e) => e.id));
  check('the damaged objects are left out and the good ones stay', JSON.stringify(n) === '[1,2,20]', JSON.stringify(n));
  const log = await ev(() => document.getElementById('cmdHistory').textContent);
  check('the file reports how many were left out (8 including an empty entry)', /8 damaged object/.test(log), log.slice(-200));
  for (const c of ['ZOOM', 'E', 'SELECTALL', 'LIST', '', 'LAYER', 'STYLE', 'PROPERTIES']) { await ev((c) => window.WebCAD.submit(c), c); await page.waitForTimeout(120); }
  check('the app still answers after zooming, selecting and listing', await ev(() => { window.WebCAD.submit('LINE'); const r = !!window.WebCAD._int.req(); window.WebCAD.submit(''); return r; }));
  check('hostile names are shown as text, not run', (await ev(() => window.__xss || 0)) === 0 && (await ev(() => document.querySelectorAll('img[src="x"]').length)) === 0);
  /* damaged solids (no mesh, bad triangle indices) are left out: before, they stopped the 3D view from opening */
  const sol = [{ id: 2, type: 'solid' }, { id: 3, type: 'solid', mesh: { v: [0, 0, 0], t: [0, 1, 2] } }, { id: 4, type: 'solid', mesh: { v: [0, 0, 0, 1, 0, 0, 0, 1, 0], t: [0, 1, 2] }, m: [1, 2] }];
  await ev((t) => window.WebCAD.loadText('solids.json', t), JSON.stringify({ layers: [{ name: '0', color: 7 }], currentLayer: '0', entities: sol, blocks: {} })); await page.waitForTimeout(300);
  check('damaged solids are left out', (await ev(() => window.WebCAD.doc.entities.length)) === 0);
  check('the 3D view opens on such a file', await ev(() => { try { window.View3D.setView('SW Isometric'); return true; } catch (e) { return false; } }));
  /* damaged sketch records (wrong types) do not stop the Feature Manager or sketch commands */
  const msk = { layers: [{ name: '0', color: 7 }], currentLayer: '0', entities: [{ id: 1, type: 'line', layer: '0', x1: 0, y1: 0, x2: 5, y2: 5 }], blocks: {}, sketches: [null, 5, { id: 'a', ents: 'zz' }, { id: 'b', ents: [1, 'x'], name: { a: 1 }, planeName: 7, geom: 3 }] };
  await ev((t) => window.WebCAD.loadText('sk.json', t), JSON.stringify(msk)); await page.waitForTimeout(300);
  for (const c of ['FEATUREMGR', 'EDITSKETCH', '', 'APPEARANCE']) { await ev((c) => window.WebCAD.submit(c), c); await page.waitForTimeout(100); }
  check('damaged sketch records are cleaned up and the panel works', await ev(() => document.querySelectorAll('#palFeat .fm-row').length > 0));
  check('no page errors', errs.length === 0, errs.join(' | '));
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
