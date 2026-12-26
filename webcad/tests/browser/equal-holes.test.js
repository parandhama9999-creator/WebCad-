// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Areas with several holes of the same size: each of them is left out of a hatch and cut through a part rebuilt from its views.
 * Run with: node webcad/tests/browser/equal-holes.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..'), MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x && !ok ? '  ' + x : '')); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] }), page = await b.newPage({ viewport: { width: 1300, height: 850 } });
  page.on('pageerror', (e) => check('no page errors', false, e.message));
  await page.route('https://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404 }); });
  await page.goto('https://webcad.test/index.html'); await page.waitForFunction(() => window.WebCAD && window.Kernel);
  const r = await page.evaluate(() => {
    const L = (x1, y1, x2, y2) => ({ type: 'line', x1, y1, x2, y2 }), C = (cx, cy, r) => ({ type: 'circle', cx, cy, r }), rect = (x, y, w, h) => [L(x, y, x + w, y), L(x + w, y, x + w, y + h), L(x + w, y + h, x, y + h), L(x, y + h, x, y)], box = rect(0, 0, 100, 60);
    const slot = (x, y) => [L(x, y, x + 20, y), L(x, y + 8, x + 20, y + 8), { type: 'arc', cx: x + 20, cy: y + 4, r: 4, a1: -Math.PI / 2, a2: Math.PI / 2 }, { type: 'arc', cx: x, cy: y + 4, r: 4, a1: Math.PI / 2, a2: -Math.PI / 2 }];
    const put = (ents) => { WebCAD.cancelCommand(); WebCAD.doc.entities = ents.map((e, i) => ({ id: i + 1, layer: '0', ...e })); WebCAD.doc.nextId = 500; WebCAD.api.markDirty(); WebCAD.zoomExtents(); };
    const net = (ents, p) => { put(ents); const f = Commands.findBoundary(WebCAD.api, p), a = f.loops.map((l) => Math.abs(G.polyArea(l))); return [a.length - 1, a[0] - a.slice(1).reduce((s, v) => s + v, 0)]; };
    const out = { four: net([...box, C(20, 15, 5), C(80, 15, 5), C(20, 45, 5), C(80, 45, 5)], { x: 50, y: 30 }), slots: net([...box, ...slot(30, 10), ...slot(30, 40)], { x: 10, y: 30 }), nested: net([...box, C(30, 30, 10), C(30, 30, 5), C(70, 30, 10)], { x: 50, y: 55 }), twice: net([...box, C(30, 30, 10), C(30, 30, 10)], { x: 50, y: 55 }), loose: net([...box, L(20, 20, 40, 20), L(30, 20, 30, 40), C(70, 30, 10)], { x: 50, y: 55 }) };
    // a plate 100 x 60 x 10 with four holes from its three views
    put([...rect(200, 100, 100, 10), ...rect(200, 0, 100, 60), C(220, 15, 5), C(280, 15, 5), C(220, 45, 5), C(280, 45, 5), ...rect(350, 100, 60, 10)]);
    WebCAD.submit('REBUILD'); for (const p of [[250, 105], null, [250, 30], null, [380, 105], null, null]) { if (p) WebCAD._int.feedPoint({ x: p[0], y: p[1] }); else WebCAD.submit(''); }
    const s = WebCAD.doc.entities.find((e) => e.type === 'solid'); out.volume = s ? CSG3.volume(CSG3.make ? CSG3.make(s.mesh) : s.mesh) : 0; out.log = document.querySelector('#cmdHistory').textContent.slice(-400); return out;
  });
  const PI = Math.PI, near = (a, b, t) => Math.abs(a - b) < t, is = (n, v, holes, area) => check(n, v[0] === holes && near(v[1], area, 1.5), JSON.stringify(v));
  is('four equal holes are all left out', r.four, 4, 6000 - 100 * PI); is('two slots made of lines and arcs are left out', r.slots, 2, 6000 - 2 * (160 + 16 * PI)); is('a circle inside a hole is no second hole', r.nested, 2, 6000 - 200 * PI);
  is('a circle drawn twice counts once', r.twice, 1, 6000 - 100 * PI); is('loose lines are no hole', r.loose, 1, 6000 - 100 * PI);
  check('REBUILD cuts all four holes', near(r.volume, 60000 - 1000 * PI, 15), `${r.volume} ${r.log}`);
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
