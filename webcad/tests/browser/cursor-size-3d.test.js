// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* The crosshair has the size of the settings in the 2D view and in the 3D view (CURSORSIZE).
 * Run with: node webcad/tests/browser/cursor-size-3d.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..'), MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (!ok && x !== '' ? '  ' + JSON.stringify(x) : '')); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] }), page = await b.newPage({ viewport: { width: 1200, height: 800 } }); page.on('pageerror', (e) => check('no page errors', false, e.message));
  await page.route('https://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404 }); });
  await page.goto('https://webcad.test/index.html'); await page.waitForFunction(() => window.WebCAD && WebCAD.submit && window.View3D && document.querySelector('#cv'), null, { timeout: 60000 }); await page.waitForTimeout(3500); const run = (f, x) => page.evaluate(f, x);
  const box = await run(() => { const r = document.querySelector('#cv').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }), at = [box.x + Math.round(box.w * 0.45), box.y + Math.round(box.h * 0.55)];
  /* how far the crosshair reaches left, right, up and down on the cursor layer; is there a box around the point */
  const reach = async () => { await page.mouse.move(at[0] + 3, at[1]); await page.mouse.move(...at); await page.waitForTimeout(250); return run(([X, Y]) => { const c = document.querySelector('#cv3dov'), r = c.getBoundingClientRect(), x = Math.round(X - r.left), y = Math.round(Y - r.top), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, on = (i, j) => i >= 0 && j >= 0 && i < c.width && j < c.height && d[(j * c.width + i) * 4 + 3] > 60; const go = (dx, dy) => { let n = 6; while (on(x + dx * (n + 1), y + dy * (n + 1))) n++; return n; }; return { l: go(-1, 0), r: go(1, 0), u: go(0, -1), d: go(0, 1), box: on(x + 4, y + 5) && on(x - 4, y - 5), W: c.width }; }, at); };
  const arm = (p) => Math.max(box.w, box.h) * p / 100, like = (q, p) => { const a = arm(p); return ['l', 'r', 'u', 'd'].every((k) => Math.abs(q[k] - a) <= 3); };
  const say = (...l) => run((s) => { for (const x of s) WebCAD.submit(x); }, l);
  await say('3DVIEW'); await run(() => { if (!View3D.active()) View3D.setView('SW Isometric'); }); check('the 3D view is on', await run(() => View3D.active()));
  let q = await reach(); check('5 percent, as in 2D', like(q, 5) && q.box, [q, arm(5)]);
  await say('CURSORSIZE', '15'); q = await reach(); check('CURSORSIZE 15 changes it in 3D', like(q, 15), [q, arm(15)]); check('and in the settings', await run(() => WebCAD.S.crossSize) === 15);
  await say('CURSORSIZE', '1'); q = await reach(); check('a small one', like(q, 1), [q, arm(1)]);
  await say('CURSORSIZE', '100'); q = await reach(); check('100 percent goes over the whole view', q.l + q.r >= box.w - 4 && q.u + q.d >= box.h - 4, [q, box]);
  await say('CURSORSIZE', '500'); check('never above 100', await run(() => WebCAD.S.crossSize) === 100);
  await run(() => { WebCAD.S.crossSize = 100; document.querySelector('[data-set="crossSize"]').value = 8; }); await run(() => { for (const el of document.querySelectorAll('#dlgSettings [data-set]')) if (el.dataset.set !== 'crossSize') { if (el.type === 'checkbox') el.checked = !!WebCAD.S[el.dataset.set]; else el.value = WebCAD.S[el.dataset.set]; } document.querySelector('#dsOk').click(); }); q = await reach(); check('the settings window changes it in 3D', like(q, 8), [q, arm(8)]);
  await say('LINE'); q = await reach(); check('lines without a box while a point is asked for', like(q, 8) && !q.box, q); await run(() => WebCAD.cancelCommand());
  await say('ERASE'); q = await reach(); check('a box without lines while objects are picked', q.l === 6 && q.r === 6 && q.box, q); await run(() => WebCAD.cancelCommand());
  await b.close(); console.log(fails ? `\n${fails} check(s) failed.` : '\nAll cursor size checks passed.'); process.exit(fails ? 1 : 0);
})();
