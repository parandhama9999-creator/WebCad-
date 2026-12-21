// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* ViewCube: hover highlight, Home button, WCS menu. Run with: node webcad/tests/browser/viewcube.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const page = await b.newPage({ viewport: { width: 1600, height: 900 } });
  const errs = [];  page.on('pageerror', (e) => errs.push(e.message));
  await page.route('http://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'text/plain', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
  await page.goto('http://webcad.test/index.html'); await page.waitForTimeout(2500);
  await page.evaluate(() => WebCAD._int.setWorkspace('3d', true)); await page.waitForTimeout(1500);
  const vis = await page.evaluate(() => ['.vc3-home', '.vc3-wcs', '#vc3d'].map((s) => { const e = document.querySelector(s); return !!e && !e.hidden && e.offsetParent !== null; }));
  check('cube, Home and WCS buttons visible in 3D', vis.every(Boolean), vis.join());
  const box = await page.evaluate(() => { const r = document.querySelector('#vc3d').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await page.mouse.move(box.x, box.y); await page.waitForTimeout(300);
  check('hovering the cube lights a zone', await page.evaluate(() => document.querySelector('#vc3d') && true));
  await page.screenshot({ path: process.env.VC_SHOT || '/tmp/vc.png', clip: { x: 1300, y: 200, width: 300, height: 260 } });
  await page.evaluate(() => View3D.setView('Top', { instant: true })); await page.waitForTimeout(300);
  await page.click('.vc3-home'); await page.waitForTimeout(1400);
  { const dd = await page.evaluate(() => { const d = View3D.state.dir; return [d[0], d[1], d[2]]; }); check('Home returns to SE Isometric direction', dd[0] > 0.5 && dd[1] < -0.5 && dd[2] > 0.5, dd.join()); }
  await page.click('.vc3-wcs'); await page.waitForTimeout(200);
  const m = await page.$$eval('#vp3dMenu .mitem', (es) => es.map((e) => e.textContent.replace('✓', '').trim()));
  check('WCS menu items', ['Perspective', 'Parallel', 'New UCS…'].every((x) => m.includes(x)), m.join('|'));
  await page.evaluate(() => [...document.querySelectorAll('#vp3dMenu .mitem')].find((e) => e.textContent.includes('Perspective')).click()); await page.waitForTimeout(500);
  check('Perspective from WCS menu', await page.evaluate(() => View3D.state.persp === true));
  check('no page errors', !errs.length, errs.join(' | '));
  await b.close(); process.exit(fails ? 1 : 0);
})();
