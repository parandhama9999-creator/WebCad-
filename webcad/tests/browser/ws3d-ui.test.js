// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* 3D Modeling workspace interface: ribbon panels, default isometric view, UCS ribbon presets.
 * Run with: node webcad/tests/browser/ws3d-ui.test.js */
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
  await page.evaluate(() => WebCAD._int.setWorkspace('3d', true)); await page.waitForTimeout(1500);
  const tabs = await page.$$eval('#ribbonTabs > *', (es) => es.filter((e) => e.offsetParent !== null).map((e) => e.textContent.trim()));
  check('3D tabs: one Home, then Solid/Surface/Mesh/Visualize', tabs.filter((t) => t === 'Home').length === 1 && ['Solid', 'Surface', 'Mesh', 'Visualize'].every((t) => tabs.includes(t)), tabs.join('|'));
  const has = async (tab, cmds) => { await page.evaluate((t) => { [...document.querySelectorAll('#ribbonTabs > *')].find((e) => e.textContent.trim() === t).click(); }, tab); await page.waitForTimeout(200);
    const got = await page.$$eval('#ribbonBody [data-cmd]', (es) => es.map((e) => e.dataset.cmd)); return cmds.filter((c) => !got.includes(c)); };
  let miss = await has('Solid', ['POLYSOLID', 'TAPER', 'SEPARATE', 'OFFSETEDGE', '3DFACE', '3DALIGN', 'ROTATE3D', 'UCS']);
  check('Solid tab has the new solid tools', !miss.length, miss.join());
  miss = await has('Surface', ['REVSURF', 'TABSURF', 'RULESURF', 'EDGESURF']); check('Surface tab has surface tools', !miss.length, miss.join());
  miss = await has('Visualize', ['SPOTLIGHT', 'DISTANTLIGHT', 'CONSTRAINEDORBIT', 'CONTINUOUSORBIT', 'WALKFLY', 'VPOINT', 'SHADEMODE']); check('Visualize tab has lights and navigation', !miss.length, miss.join());
  miss = await has('Home', ['UCS', 'UCS:FACE']); check('Home tab has Coordinates', !miss.length, miss.join());
  const v = await page.evaluate(() => View3D.state.view); check('workspace opens in SE Isometric', v === 'SE Isometric', v);
  const nb = await page.$$eval('#navbar .n3d', (es) => es.filter((e) => e.offsetParent !== null).map((e) => e.dataset.cmd));
  check('navigation bar shows Orbit, Constrained Orbit, Walk/Fly in 3D', ['3DORBIT', 'CONSTRAINEDORBIT', 'WALKFLY'].every((c) => nb.includes(c)), nb.join());
  await page.evaluate(() => WebCAD._int.setWorkspace('2d', true)); await page.waitForTimeout(300);
  const nb2 = await page.$$eval('#navbar .n3d', (es) => es.filter((e) => e.offsetParent !== null).length);
  check('3D navigation buttons hidden in 2D workspace', nb2 === 0, String(nb2));
  check('no page errors', !errs.length, errs.join(' | '));
  await b.close(); process.exit(fails ? 1 : 0);
})();
