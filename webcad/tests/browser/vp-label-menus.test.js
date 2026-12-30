// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* 3D viewport label menus ([-] [View] [Style] [Quality]). Run with: node webcad/tests/browser/vp-label-menus.test.js */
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
  const items = async (i) => { await page.evaluate((i) => document.querySelectorAll('#vpLabel span')[i].click(), i); await page.waitForTimeout(150); return page.$$eval('#vp3dMenu .mitem', (es) => es.map((e) => e.textContent.replace('✓', '').trim())); };
  const click = async (label) => { await page.evaluate((l) => [...document.querySelectorAll('#vp3dMenu .mitem')].find((e) => e.textContent.includes(l)).click(), label); await page.waitForTimeout(1300); };
  let m = await items(0); check('[-] menu: Orientation Cube, Navigation Bar, UCS Icon, orbits', ['Orientation Cube', 'Navigation Bar', 'UCS Icon', 'Constrained Orbit', 'Continuous Orbit', 'Perspective'].every((x) => m.includes(x)), m.join('|'));
  await click('Navigation Bar'); check('Navigation Bar toggles off', await page.evaluate(() => WebCAD.S.navBar === false));
  m = await items(0); await click('Navigation Bar');
  m = await items(1); check('View menu: 6 ortho + 4 iso + plan + manager', ['Top', 'Back', 'NW Isometric', 'Plan View (current UCS)', 'View Manager…'].every((x) => m.includes(x)), m.join('|'));
  await click('NE Isometric'); check('picking NE Isometric sets the view', await page.evaluate(() => View3D.state.view) === 'NE Isometric');
  m = await items(2); check('Style menu has Visual Styles…', m.includes('Visual Styles…') && m.includes('X-ray'), m.join('|'));
  await click('X-ray'); check('picking X-ray sets the style', await page.evaluate(() => View3D.state.style) === 'X-ray');
  check('no page errors', !errs.length, errs.join(' | '));
  await b.close(); process.exit(fails ? 1 : 0);
})();
