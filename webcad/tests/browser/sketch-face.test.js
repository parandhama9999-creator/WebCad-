// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Sketch on a solid face: click a flat face of a box in a 3D view, sketch on it, extrude outwards.
 * A curved face and empty space are refused. Run with: node webcad/tests/browser/sketch-face.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.json': 'application/json', '.svg': 'image/svg+xml' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const page = await b.newPage({ viewport: { width: 1400, height: 850 } });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.route('https://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
  await page.goto('https://webcad.test/index.html'); await page.waitForTimeout(3000);
  const S = async (t) => { await page.evaluate((x) => window.WebCAD.submit(x), t); await page.waitForTimeout(250); };
  const ev = (f, a) => page.evaluate(f, a);
  for (const t of ['BOX', '0,0,0', '100,60', '40']) await S(t);
  await S('CYLINDER'); await S('200,30,0'); await S('20'); await S('50');
  await ev(() => window.View3D.setView('SW Isometric')); await page.waitForTimeout(800);
  await S('ZOOM'); await S('E'); await page.waitForTimeout(1500);
  const rc = await ev(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return [r.left, r.top]; });
  /* the view turns in steps, on a slow machine for longer than any fixed time: wait until it stands still over several frames */
  const still = () => ev(async () => { const at = () => JSON.stringify([[0, 0, 0], [50, 0, 20]].map((q) => window.View3D.toScreen(q).map((v) => v.toFixed(2)))), frame = () => new Promise((r) => requestAnimationFrame(r)); let was = at(); for (let n = 0, i = 0; n < 8 && i < 600; i++) { await frame(); const now = at(); n = now === was ? n + 1 : 0; was = now; } });
  const clickAt = async (p) => { await still(); const s = await ev((p) => window.View3D.toScreen(p), p); await page.mouse.move(rc[0] + s[0], rc[1] + s[1]); await page.mouse.click(rc[0] + s[0], rc[1] + s[1]); await page.waitForTimeout(500); };
  const sk = () => ev(() => { const a = FeatureMgr.current(); return a ? { name: a.planeName, pl: a.plane } : null; });

  await S('SKETCHFACE');
  check('the face picker asks for a click', await ev(() => !document.getElementById('faceHint').hidden));
  await clickAt([200, 30, 25]);   // side of the cylinder
  check('a curved face is refused and picking goes on', (await sk()) === null && await ev(() => !document.getElementById('faceHint').hidden));
  await clickAt([50, 30, 40]);    // top face of the box
  let a = await sk();
  check('clicking the top face starts a sketch on it (normal +Z, at height 40)', a && a.name === 'Face' && Math.abs(a.pl.o.z - 40) < 1e-6 && Math.abs(a.pl.x.x - 1) < 1e-6 && Math.abs(a.pl.y.y - 1) < 1e-6, JSON.stringify(a && a.pl));
  check('the sketch bar names the face', await ev(() => /Face/.test(document.querySelector('#sketchBar .sb-title').textContent)));
  await S('RECTANG'); await S('10,10'); await S('40,30');
  const ent = await ev(() => window.WebCAD.doc.entities.find((e) => e.type === 'pline'));
  check('the rectangle lies on the face plane', ent && ent.plane && Math.abs(ent.plane.o.z - 40) < 1e-6);
  await S('FINISHSKETCH');
  await ev(() => FeatureMgr.useSketch(window.WebCAD.doc.sketches[0], 'EXTRUDE')); await page.waitForTimeout(300); await S('15'); await page.waitForTimeout(1200);
  const z = await ev(() => { const e = window.WebCAD.doc.entities.filter((x) => x.type === 'solid').find((x) => x.srcSketch); if (!e) return null; const m = e.m, v = e.mesh.v; let lo = Infinity, hi = -Infinity; for (let i = 0; i < v.length; i += 3) { const q = m[2] * v[i] + m[6] * v[i + 1] + m[10] * v[i + 2] + m[14]; lo = Math.min(lo, q); hi = Math.max(hi, q); } return [lo, hi]; });
  check('extruding adds material outwards from the face (z 40 to 55)', z && Math.abs(z[0] - 40) < 1e-3 && Math.abs(z[1] - 55) < 1e-3, JSON.stringify(z));

  /* a side face of the box: normal -Y */
  await ev(() => window.View3D.setView('SW Isometric')); await page.waitForTimeout(1200);
  await S('SKETCHFACE'); await clickAt([50, 0, 20]);
  a = await sk(); if (!a) console.log('hint:', await ev(() => document.getElementById('faceHint').textContent));
  check('the front face gives a plane facing -Y', a && Math.abs(a.pl.y.z - 1) < 1e-6 && Math.abs(a.pl.o.y) < 1e-6 && a.pl.x.x > 0.99, JSON.stringify(a && a.pl));
  await S('DISCARDSKETCH');
  await S('SKETCHFACE'); await ev(() => { window.WebCAD.submit('X'); }); await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  check('Esc cancels the picker', await ev(() => document.getElementById('faceHint').hidden));
  check('no page errors', errs.length === 0, errs.join(' | '));
  await b.close(); process.exit(fails ? 1 : 0);
})();
