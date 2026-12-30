// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Navigation wheel: Zoom, Pan, Orbit, Rewind in 2D and 3D. Run with: node webcad/tests/browser/navwheel.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const page = await b.newPage({ viewport: { width: 1600, height: 900 } });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.route('http://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'text/plain', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
  await page.goto('http://webcad.test/index.html'); await page.waitForTimeout(2500);
  await page.evaluate(() => WebCAD.submit('STEERINGWHEEL')); await page.waitForTimeout(300);
  check('wheel shown by STEERINGWHEEL', await page.evaluate(() => NavWheel.isOn() && !document.querySelector('#navWheel').hidden));
  const c = async (id) => page.evaluate((id) => { const r = document.querySelector(`#navWheel [data-w="${id}"]`).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, id);
  const drag = async (id, dx, dy) => { const p = await c(id); await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.move(p.x + dx / 2, p.y + dy / 2, { steps: 4 }); await page.mouse.move(p.x + dx, p.y + dy, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(200); };
  check('full wheel has 8 wedges', await page.evaluate(() => document.querySelectorAll('#navWheel .nw-wedge').length === 8));
  // 2D
  const v0 = await page.evaluate(() => ({ ...WebCAD.view }));
  await drag('pan', 60, 40);
  const v1 = await page.evaluate(() => ({ ...WebCAD.view })); check('2D pan moves the view', Math.abs(v1.cx - v0.cx) > 1e-6 && Math.abs(v1.cy - v0.cy) > 1e-6, JSON.stringify(v1));
  await drag('zoom', 0, -60);
  const v2 = await page.evaluate(() => ({ ...WebCAD.view })); check('2D zoom drag up zooms in', v2.scale > v1.scale * 1.05, `${v1.scale} -> ${v2.scale}`);
  const p = await c('rewind'); await page.mouse.click(p.x, p.y); await page.waitForTimeout(200);
  const v3 = await page.evaluate(() => ({ ...WebCAD.view })); check('Rewind steps back', Math.abs(v3.scale - v1.scale) < 1e-9, `${v3.scale} vs ${v1.scale}`);
  { const q = await c('center'); const v0c = await page.evaluate(() => ({ ...WebCAD.view })); await page.mouse.move(q.x, q.y); await page.mouse.down(); await page.mouse.move(400, 500, { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(200);
    const v1c = await page.evaluate(() => ({ ...WebCAD.view })); check('Center recentres the 2D view on the release point', Math.abs(v1c.cx - v0c.cx) + Math.abs(v1c.cy - v0c.cy) > 1, JSON.stringify(v1c)); }
  // 3D
  await page.evaluate(async () => { await Kernel.load(); WebCAD._int.setWorkspace('3d', true); WebCAD.submit('BOX'); }); await page.waitForTimeout(300);
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  if (!(await page.evaluate(() => NavWheel.isOn()))) await page.evaluate(() => WebCAD.submit('SW'));
  await page.waitForTimeout(300);
  const d0 = await page.evaluate(() => Array.from(View3D.state.dir));
  await drag('orbit', 50, 20);
  const d1 = await page.evaluate(() => Array.from(View3D.state.dir)); check('orbit changes the 3D view direction', d0.some((v, i) => Math.abs(v - d1[i]) > 1e-3), d1.join());
  const t0 = await page.evaluate(() => Array.from(View3D.state.target)); await drag('pan', 40, 30);
  const t1 = await page.evaluate(() => Array.from(View3D.state.target)); check('3D pan moves the target', t0.some((v, i) => Math.abs(v - t1[i]) > 1e-6));
  const h0 = await page.evaluate(() => View3D.state.halfH); await drag('zoom', 0, 50);
  const h1 = await page.evaluate(() => View3D.state.halfH); check('3D zoom drag down zooms out', h1 > h0, `${h0} -> ${h1}`);
  const dd = async (id, dx, dy, key) => { const b0 = await page.evaluate(() => ({ d: Array.from(View3D.state.dir), t: Array.from(View3D.state.target) })); await drag(id, dx, dy); const b1 = await page.evaluate(() => ({ d: Array.from(View3D.state.dir), t: Array.from(View3D.state.target) })); return { dd: b0.d.some((v, i) => Math.abs(v - b1.d[i]) > 1e-4), dt: b0.t.some((v, i) => Math.abs(v - b1.t[i]) > 1e-4), b0, b1 }; };
  { const r = await dd('walk', 30, -40); check('Walk moves/turns in 3D', r.dd && r.dt); }
  { const r = await dd('look', 40, 10); check('Look turns the view about the eye', r.dd); }
  { const r = await dd('updown', 0, 30); check('Up/Down moves along Z', Math.abs(r.b1.t[2] - r.b0.t[2]) > 1e-6, `${r.b0.t[2]} -> ${r.b1.t[2]}`); }
  await page.screenshot({ path: '/tmp/wheel.png' });
  // thumbnails strip: three recorded views, scrub to the first one
  await page.evaluate(() => View3D.setView('SE Isometric', { instant: true })); await page.waitForTimeout(300);
  const dirA = await page.evaluate(() => Array.from(View3D.state.dir));
  await drag('orbit', 60, 0); await drag('orbit', 0, 40); await page.waitForTimeout(200);
  const th = await page.evaluate(() => NavWheel.thumbs()); check('views are recorded with thumbnails', th.length >= 3 && th.every((t) => t.startsWith('data:image/jpeg')) && th[th.length - 1].length > 800, String(th.length));
  const dirsBefore = await page.evaluate(() => NavWheel.dirs());
  { const q = await c('rewind'); await page.mouse.move(q.x, q.y); await page.mouse.down(); await page.mouse.move(q.x + 2, q.y - 30, { steps: 3 }); await page.waitForTimeout(150);
    const n = await page.$$eval('#navWheelStrip .nws-th', (es) => es.length); check('strip shows thumbnails while Rewind is held', n >= 3, String(n));
    await page.screenshot({ path: '/tmp/strip.png' });
    const pos = await page.evaluate(() => { const e = [...document.querySelectorAll('#navWheelStrip .nws-th')].find((x) => +x.dataset.i === 0 || x === document.querySelector('#navWheelStrip .nws-th')); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, i: +e.dataset.i }; });
    await page.mouse.move(pos.x, pos.y, { steps: 5 }); await page.waitForTimeout(150); await page.mouse.up(); await page.waitForTimeout(300);
    const dnow = await page.evaluate(() => Array.from(View3D.state.dir)); const want = dirsBefore[pos.i]; check('releasing over a thumbnail returns to that view', !!want && dnow.every((v, i) => Math.abs(v - want[i]) < 1e-3), dnow.join() + ' want ' + (want || []).join());
    check('strip hides after release', await page.evaluate(() => getComputedStyle(document.querySelector('#navWheelStrip')).display === 'none')); }
  { const q = await c('zoom'); await page.mouse.move(q.x, q.y); await page.mouse.click(q.x, q.y, { button: 'right' }); await page.waitForTimeout(200); }
  check('right-click switches to the basic wheel', await page.evaluate(() => NavWheel.mode() === 'basic' && document.querySelectorAll('#navWheel .nw-wedge').length === 4));
  { const q = await c('close'); await page.mouse.move(q.x, q.y); await page.mouse.down(); await page.mouse.up(); } await page.waitForTimeout(100);
  check('✕ closes the wheel', await page.evaluate(() => !NavWheel.isOn()));
  check('no page errors', !errs.length, errs.join(' | '));
  await b.close(); process.exit(fails ? 1 : 0);
})();
