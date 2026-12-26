// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Undo and Redo go back through the views too (zoom, pan, Top / Front / orbit, 2D to 3D), in the order in which things were done.
 * Run with: node webcad/tests/browser/undo-view.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x && !ok ? '  ' + x : '')); if (!ok) fails++; };
const J = JSON.stringify, near = (a, b, t = 1e-6) => Math.abs(a - b) <= t * Math.max(1, Math.abs(a), Math.abs(b));
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] }), page = await b.newPage({ viewport: { width: 1300, height: 850 } });
  page.on('pageerror', (e) => check('no page errors', false, e.message));
  await page.route('https://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404 }); });
  await page.goto('https://webcad.test/index.html'); await page.waitForFunction(() => window.WebCAD && window.View3D); await page.waitForTimeout(2200);
  const now = () => page.evaluate(() => ({ n: WebCAD.doc.entities.length, three: View3D.active(), view: View3D.state.view, style: View3D.state.style, halfH: View3D.state.halfH, dir: View3D.state.dir, cx: WebCAD.view.cx, cy: WebCAD.view.cy, k: WebCAD.view.scale }));
  const sub = async (...v) => { await page.evaluate((v) => v.forEach((x) => WebCAD.submit(x)), v); await page.waitForTimeout(80); }, rest = async () => { await page.waitForTimeout(750); await page.waitForFunction(() => View3D.still(), null, { timeout: 60000, polling: 50 }); }, wheel = async (n) => { await page.mouse.move(700, 480); for (let i = 0; i < Math.abs(n); i++) await page.mouse.wheel(0, n > 0 ? -120 : 120); await rest(); };
  const flat = (a, b) => a.three === b.three && near(a.cx, b.cx) && near(a.cy, b.cy) && near(a.k, b.k), turned = (a, b) => a.three && b.three && a.dir.every((x, i) => near(x, b.dir[i], 1e-4)) && near(a.halfH, b.halfH, 1e-4);

  const v0 = await now(), said = () => page.evaluate(() => document.querySelector('#cmdHistory').textContent);
  await page.evaluate(() => { document.querySelector('#cmdHistory').textContent = ''; }); await sub('U'); check('a new drawing has nothing to undo, its view included', flat(await now(), v0) && /Nothing to undo/.test(await said()) && !/Undo:/.test(await said()), J([v0, await now(), await said()]));      // the whole text: other messages may come in between
  await sub('CIRCLE', '50,50', '20'); await wheel(3); await wheel(2); const v1 = await now(); check('zoomed with the wheel', v1.k > v0.k * 1.2, J([v0, v1]));
  await sub('LINE', '0,0', '80,10', ''); await wheel(-2); const v2 = await now();
  await sub('U'); let s = await now(); check('U after a zoom: the view before it, nothing taken away', flat(s, v1) && s.n === 2, J(s));
  await sub('U'); s = await now(); check('next U: the line, the view stays', flat(s, v1) && s.n === 1, J(s));
  await sub('U'); s = await now(); check('next U: the zooms made one after the other, in one step', flat(s, v0) && s.n === 1, J(s));
  await sub('U'); s = await now(); check('next U: the circle', s.n === 0 && flat(s, v0), J(s));
  await sub('REDO', 'REDO'); s = await now(); check('REDO: the circle, then the zoom', s.n === 1 && flat(s, v1), J(s)); await sub('REDO', 'REDO'); s = await now(); check('and on to the end', s.n === 2 && flat(s, v2), J(s));
  await wheel(1); await sub('U'); check('a zoom right after a redone zoom belongs to it', flat(await now(), v1)); await sub('REDO'); check('REDO: where it was', near((await now()).k, v2.k * (v1.k / v0.k) ** (1 / 5), 0.01)); await sub('U', 'REDO'); await page.evaluate((v) => { Object.assign(WebCAD.view, { cx: v.cx, cy: v.cy, scale: v.k }); WebCAD.refreshAll(); }, v2); await rest();
  await page.evaluate(() => { WebCAD.submit('POINT'); WebCAD.submit('70,5'); WebCAD.cancelCommand(); }); await page.waitForTimeout(80);      // something drawn ends the row of zooms
  await wheel(1); await page.keyboard.press('Control+z'); s = await now(); check('Ctrl+Z does the same', flat(s, v2), J(s)); await page.mouse.move(700, 480); await page.mouse.wheel(0, -120); await sub('U'); s = await now(); check('also right after a zoom', flat(s, v2), J(s));
  // zoom, then draw at once: the zoom is the step before the drawing
  await page.mouse.wheel(0, -120); await page.waitForTimeout(50); const v3 = await now(); await sub('POINT', '5,5'); await page.evaluate(() => WebCAD.cancelCommand()); s = await now(); check('a point drawn', s.n === 4, J(s)); await sub('U'); s = await now(); check('U takes the point first', s.n === 3 && !flat(s, v2) && near(s.k, v3.k), J([s, v3])); await sub('U'); check('then the zoom', flat(await now(), v2));
  // 2D to 3D, named views, orbit
  await page.evaluate(() => View3D.setStyle('Shaded with edges')); await rest(); await page.evaluate(() => View3D.setView('Front')); await rest(); await rest(); const f = await now(); await page.evaluate(() => View3D.setView('SW Isometric')); await rest(); await rest(); const iso = await now(); check('Front, then isometric', f.view === 'Front' && iso.view === 'SW Isometric', J([f, iso]));
  await wheel(3); await sub('U'); s = await now(); check('3D: U goes back over the zoom', turned(s, iso) && s.view === 'SW Isometric', J([s, iso])); await sub('U'); s = await now(); check('then to the Front view', turned(s, f) && s.view === 'Front' && s.n === 3, J([s, f]));
  await sub('REDO'); s = await now(); check('REDO turns it again', turned(s, iso) && s.view === 'SW Isometric', J(s)); for (let i = 0; i < 4 && (await now()).three; i++) await sub('U');      // a slow computer may take the style and the Front view as one step
  s = await now(); check('and back to the flat 2D view', flat(s, v2) && s.style === '2D Wireframe' && s.n === 3, J([s, v2]));
  // inside a command its own Undo takes back only its steps, also after a zoom
  await sub('LINE', '0,0', '10,0', '10,10', '20,10'); await wheel(2); await sub('U'); s = await now(); check('inside LINE: U takes the last segment, the view stays', s.n === 5 && !flat(s, v2), J(s)); await sub('', 'U'); s = await now(); check('after LINE: the zoom', flat(s, v2) && s.n === 5, J(s)); await sub('U', 'U'); s = await now(); check('then the segments', s.n === 3, J(s));
  // Zoom Previous is a step too, and works on after an undo
  await wheel(3); const z = await now(); await sub('ZOOM', 'P'); await rest(); s = await now(); check('Zoom Previous', flat(s, v2), J(s)); await sub('U'); s = await now(); check('is not mixed up by Undo', flat(s, z) || flat(s, v2), J(s));
  // another drawing: its own steps
  await page.evaluate(() => document.querySelector('#cmdHistory').textContent = ''); await sub('NEW'); await page.waitForTimeout(1800); const n0 = await now(); if (n0.n === 0) { await sub('U'); s = await now(); check('a drawing just opened: nothing to undo', flat(s, n0) && /Nothing to undo/.test(await page.evaluate(() => document.querySelector('#cmdHistory').textContent)), J([s, n0])); }
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
