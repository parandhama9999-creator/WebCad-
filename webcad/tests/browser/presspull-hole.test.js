// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* PRESSPULL: a closed shape sketched on a solid's face cuts a hole when pulled down (negative) and adds a boss when pulled up;
 * clicking a flat face directly presses or pulls it. Run with: node webcad/tests/browser/presspull-hole.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.json': 'application/json', '.svg': 'image/svg+xml' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const page = await b.newPage({ viewport: { width: 1400, height: 850 } });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.route('https://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'text/plain', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
  await page.goto('https://webcad.test/index.html'); await page.waitForTimeout(3000);
  const S = async (t) => { await page.evaluate((x) => window.WebCAD.submit(x), t); await page.waitForTimeout(300); };
  const ev = (f, a) => page.evaluate(f, a);
  const solids = () => ev(() => window.WebCAD.doc.entities.filter((e) => e.type === 'solid').map((e) => { let vol = 0; const v = e.mesh.v, t = e.mesh.t; for (let i = 0; i < t.length; i += 3) { const a = t[i] * 3, b = t[i + 1] * 3, c = t[i + 2] * 3; vol += (v[a] * (v[b + 1] * v[c + 2] - v[b + 2] * v[c + 1]) - v[a + 1] * (v[b] * v[c + 2] - v[b + 2] * v[c]) + v[a + 2] * (v[b] * v[c + 1] - v[b + 1] * v[c])) / 6; } return Math.abs(vol); }));
  const box0 = 100 * 60 * 40;
  await S('BOX'); await S('0,0,0'); await S('100,60'); await S('40');
  const vols = async () => (await solids());
  check('box created', Math.abs((await vols())[0] - box0) < 1);

  // circle on the top face (face sketch), then press it down
  await ev(() => window.View3D.setView('SW Isometric')); await page.waitForTimeout(800);
  await ev(() => { const e = window.WebCAD.doc.entities.find((x) => x.type === 'solid'); window.FeatureMgr.startSketch('Face', 0, null, { o: { x: 0, y: 0, z: 40 }, x: { x: 1, y: 0, z: 0 }, y: { x: 0, y: 1, z: 0 } }); });
  await page.waitForTimeout(400);
  await S('CIRCLE'); await S('50,30'); await S('10');
  await S('FINISHSKETCH');
  await S('PRESSPULL'); await S('50,30,40'); await S('-15'); await page.waitForTimeout(1500);
  let v = await vols();
  const hole = Math.PI * 100 * 15;
  check('one solid after pressing', v.length === 1, JSON.stringify(v));
  check('pulling the circle down removes a hole (volume drops by pi r2 h)', v.length === 1 && Math.abs(box0 - v[0] - hole) < box0 * 0.002, JSON.stringify(v));
  await S('');

  // boss: pull a rectangle upward from the top face
  await ev(() => { window.FeatureMgr.startSketch('Face', 0, null, { o: { x: 0, y: 0, z: 40 }, x: { x: 1, y: 0, z: 0 }, y: { x: 0, y: 1, z: 0 } }); });
  await page.waitForTimeout(400);
  await S('RECTANG'); await S('5,5'); await S('20,20');
  await S('FINISHSKETCH');
  await S('PRESSPULL'); await S('10,10,40'); await S('10'); await page.waitForTimeout(1500);
  v = await vols();
  check('pulling up adds a boss joined to the solid', v.length === 1 && Math.abs(v[0] - (box0 - hole + 15 * 15 * 10)) < box0 * 0.002, JSON.stringify(v));

  // direct face click: press the top face in by 5
  await S('PRESSPULL'); await S('80,50,40'); await S('-5'); await page.waitForTimeout(1500);
  v = await vols();
  check('clicking a flat face presses it in', v.length === 1 && v[0] < box0 - hole + 15 * 15 * 10 - 1000, JSON.stringify(v));
  check('no page errors', errs.length === 0, errs.join(' | '));
  await b.close(); process.exit(fails ? 1 : 0);
})();
