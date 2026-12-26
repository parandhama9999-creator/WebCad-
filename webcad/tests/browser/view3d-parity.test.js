// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* 2D -> 3D parity: a drawing opened in 2D and then shown in 3D keeps its layer and entity colours, linetypes (dash patterns),
 * block contents with their own colours (including nested blocks and BYBLOCK), images inside blocks, and solid fills.
 * Run with: node webcad/tests/browser/view3d-parity.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const page = await b.newPage({ viewport: { width: 1300, height: 850 } });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.route('http://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404 }); });
  await page.goto('http://webcad.test/index.html'); await page.waitForTimeout(2000);
  const tiny = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const doc = {
    layers: [{ name: '0', color: 7 }, { name: 'RED', color: 1 }, { name: 'GRN', color: 3, lt: 'DASHED' }],
    entities: [
      { id: 1, type: 'line', layer: 'RED', x1: 0, y1: 0, x2: 50, y2: 0 },                                 // layer colour red
      { id: 2, type: 'line', layer: 'GRN', x1: 0, y1: 10, x2: 50, y2: 10 },                                // green and dashed
      { id: 3, type: 'line', layer: '0', x1: 0, y1: 20, x2: 50, y2: 20, color: 6 },                        // own colour magenta
      { id: 4, type: 'line', layer: '0', x1: 0, y1: 30, x2: 50, y2: 30 },                                  // plain white, continuous
      { id: 5, type: 'insert', name: 'OUTER', x: 100, y: 0, sx: 1, sy: 1, rot: 0, layer: 'RED' },          // nested blocks inside a red insert
      { id: 6, type: 'hatch', layer: 'GRN', pattern: 'SOLID', loops: [[{ x: 0, y: 40 }, { x: 10, y: 40 }, { x: 10, y: 50 }, { x: 0, y: 50 }]] },
    ],
    blocks: {
      INNER: { base: { x: 0, y: 0 }, ents: [
        { type: 'line', layer: '0', x1: 0, y1: 0, x2: 10, y2: 0, color: 2 },       // yellow, its own
        { type: 'line', layer: '0', x1: 0, y1: 5, x2: 10, y2: 5, color: 0 },        // BYBLOCK: takes the insert's colour
        { type: 'image', layer: '0', x: 0, y: 8, w: 4, h: 4, rot: 0, src: tiny },
      ] },
      OUTER: { base: { x: 0, y: 0 }, ents: [
        { type: 'insert', name: 'INNER', x: 0, y: 0, sx: 1, sy: 1, rot: 0, layer: '0' },
        { type: 'line', layer: '0', x1: 0, y1: 20, x2: 10, y2: 20 },
      ] },
    },
    currentLayer: '0', nextId: 20,
  };
  await page.evaluate((d) => { window.WebCAD.loadText('p.json', JSON.stringify(d)); }, doc);
  await page.waitForTimeout(400);
  await page.evaluate(() => { window.WebCAD._int.setWorkspace('3d', true); View3D.setView('Top'); });
  await page.waitForTimeout(1500);
  const st = await page.evaluate(() => View3D.sceneStats());
  const hex = (k) => st.colours[k] || 0;
  check('layer colour red kept in 3D', hex('ff0000') > 0, JSON.stringify(st.colours));
  check('layer colour green kept (dashed line + fill edge)', hex('00ff00') > 0);
  check('entity colour magenta kept', hex('ff00ff') > 0);
  check('block content with its own colour (yellow) kept', hex('ffff00') > 0);
  check('BYBLOCK content in a nested block takes the red insert colour', hex('ff0000') >= 2);
  // dashes: the DASHED line (50 long, pattern 12 on / 6 off) is cut into several pieces, the continuous ones stay single segments
  // 1 red + 1 magenta + 1 white + 2 yellow-ish lines in blocks (3 lines) ... the green line is the only source of green segments
  check('dashed linetype is drawn with its dash pattern', st.dashed >= 1, String(st.dashed));
  check('image inside a nested block is shown in 3D', st.images >= 1, JSON.stringify({ images: st.images }));
  check('solid fill is drawn', st.fillTriangles >= 2, String(st.fillTriangles));
  check('drawing lines and fills are not tone-mapped (colours stay true in Enhanced mode)', st.toneMapped === false, String(st.toneMapped));
  check('no page errors', errs.length === 0, errs.join(' | '));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  await b.close(); process.exit(fails ? 1 : 0);
})();
