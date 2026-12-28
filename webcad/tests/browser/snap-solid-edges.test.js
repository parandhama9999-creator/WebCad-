// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Calculated object snaps on the edges of solids, with real mouse moves: intersection (straight, round, solid with a drawn line),
 * perpendicular, tangent, nearest and apparent intersection; round edges snap on the true circle and give quadrants, not an endpoint at
 * every little piece. Run with: node webcad/tests/browser/snap-solid-edges.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const page = await b.newPage({ viewport: { width: 1300, height: 850 } });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.route('https://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404 }); });
  await page.goto('https://webcad.test/index.html'); await page.waitForTimeout(2000);
  const S = async (...a) => { for (const t of a) { await page.evaluate((x) => WebCAD.submit(x), t); await page.waitForTimeout(40); } };
  await page.evaluate(() => { Object.assign(WebCAD.S, { osnap: true, otrack: false, polar: false, ortho: false, snap: false, grid: false, dynamicUcs: false }); });
  await S('BOX', '0,0,0', '100,60', '40');                 // A: top at z = 40
  await S('BOX', '30,-20,40', '45,28', '25');              // B: stands on A, its lower edge crosses A's top front edge at (30, 0, 40)
  await S('CYLINDER', '220,0,0', '30', '50');              // C: top rim centre (220, 0, 50), radius 30
  await S('BOX', '180,10,50', '215,60', '20');             // D: its lower front edge (y = 10, z = 50) crosses the rim of C
  await S('LINE', '70,-30', '70,45', '');                  // drawn on the ground, crosses A's lower front edge at (70, 0, 0)
  await page.evaluate(() => View3D.setView('SE Isometric')); await page.waitForTimeout(700); await S('ZOOM', 'E'); await page.waitForTimeout(700);
  const n = await page.evaluate(() => WebCAD.doc.entities.filter((e) => e.type === 'solid').length); check('four solids made', n === 4, String(n));
  const hover = async (p, dx = 2, dy = 2) => {
    const s = await page.evaluate((p) => { const r = document.getElementById('cv3d').getBoundingClientRect(), q = View3D.toScreen(p); return [r.left + q[0], r.top + q[1]]; }, p);
    await page.mouse.move(s[0] + 40, s[1] + 40); await page.mouse.move(s[0] + dx, s[1] + dy); await page.evaluate(() => new Promise((q) => requestAnimationFrame(() => requestAnimationFrame(q)))); await page.waitForTimeout(120);
    return page.evaluate(() => View3D.snapHit());
  };
  const is = (h, k, p, t = 1e-4) => !!h && h[3] === k && Math.hypot(h[0] - p[0], h[1] - p[1], h[2] - p[2]) < t;
  const only = (o) => page.evaluate((o) => { WebCAD.S.osnapModes = { end: false, mid: false, cen: false, gcen: false, quad: false, int: false, node: false, ins: false, per: false, tan: false, nea: false, ...o }; }, o);
  const all = { end: true, mid: true, cen: true, quad: true, int: true, per: true, tan: true };
  const expect = async (name, k, p, dx, dy) => { const h = await hover(p, dx, dy); check(name, is(h, k, p), JSON.stringify(h) + ' want ' + k + ' ' + p.map((v) => +v.toFixed(4))); };

  await only(all); await S('3DPOLY');
  await expect('intersection of edges of two boxes', 'int', [30, 0, 40]);
  const x = 220 - Math.sqrt(900 - 100);
  await expect('intersection of a round rim and a straight edge is on the true circle', 'int', [x, 10, 50]);
  await expect('intersection of a solid edge and a drawn line', 'int', [70, 0, 0]);
  await expect('quadrant of a round edge', 'quad', [220, -30, 50]);
  const a0 = -Math.PI / 4 + 0.11, rim = [220 + 30 * Math.cos(a0), 30 * Math.sin(a0), 50];
  check('no false endpoint or midpoint along a round edge', (await hover(rim, 1, 1)) === null, JSON.stringify(await hover(rim, 1, 1)));
  await expect('box corners still snap', 'end', [100, 0, 40]);

  await S('83,-40,90');                                    // the polyline's first point: the base for perpendicular
  await expect('perpendicular to a straight edge in space', 'per', [83, 0, 40]);
  await S('', ''); await page.evaluate(() => WebCAD.cancelCommand());
  await S('3DPOLY', '290,-55,50');                         // in the plane of the rim
  const u = [70, -55], L = Math.hypot(...u), foot = [220 + 30 * u[0] / L, 30 * u[1] / L, 50];
  await expect('perpendicular to a round edge is on the true circle', 'per', foot);
  const c = 30 / L, g = Math.sqrt(1 - c * c), ux = u[0] / L, uy = u[1] / L, tan = [220 + 30 * (ux * c + uy * g), 30 * (uy * c - ux * g), 50];
  await expect('tangent to a round edge', 'tan', tan);
  await S('PER'); await expect('one-time PER override', 'per', foot);
  await page.evaluate(() => WebCAD.cancelCommand());

  await S('LINE', '83,-40'); await expect('perpendicular while drawing a 2D line', 'per', [83, 0, 0]);
  await page.evaluate(() => WebCAD.cancelCommand());

  await only({ nea: true }); await S('3DPOLY');
  let h = await hover(rim, 1, 1); check('nearest lies on the true circle', h && h[3] === 'nea' && Math.abs(Math.hypot(h[0] - 220, h[1]) - 30) < 1e-6 && Math.abs(h[2] - 50) < 1e-6, JSON.stringify(h));
  await only({ appint: true });
  // A's top front edge and its hidden lower left edge cross only on screen: the nearer edge gives the point
  await expect('apparent intersection', 'appint', [40, 0, 40]);
  await only({ int: false, per: false, end: true }); h = await hover([30, 0, 40]); check('intersection switched off: none', h === null, JSON.stringify(h));
  await page.evaluate(() => WebCAD.cancelCommand());
  // the click takes exactly the snapped point
  await only(all); await S('3DPOLY'); await hover([x, 10, 50]); await page.mouse.down(); await page.mouse.up(); await S('300,0,0', '');
  const e = await page.evaluate(() => { const l = WebCAD.doc.entities[WebCAD.doc.entities.length - 1]; return l.pts; });
  check('a click uses the snapped intersection', e && Math.hypot(e[0].x - x, e[0].y - 10, e[0].z - 50) < 1e-4, JSON.stringify(e));
  // speed: many moves over the edges
  await S('3DPOLY', '0,0,90'); await hover([50, 0, 40]);
  const moves = () => page.evaluate(async () => { const cv = document.getElementById('cv3d'), r = cv.getBoundingClientRect(), t = performance.now(); for (let i = 0; i < 40; i++) { cv.dispatchEvent(new PointerEvent('pointermove', { clientX: r.left + 300 + i * 12, clientY: r.top + 330 + (i % 5) * 8, bubbles: true })); await new Promise((q) => requestAnimationFrame(q)); } return (performance.now() - t) / 40; });
  // a busy or slow machine needs long for every picture: what counts is what the snaps add to it
  const best = async () => Math.min(await moves(), await moves(), await moves()); const ms = await best(); await page.evaluate(() => { WebCAD.S.osnap = false; }); const plain = await best(); await page.evaluate(() => { WebCAD.S.osnap = true; });
  check('pointer stays light', ms < Math.max(40, plain + 20), `${ms.toFixed(1)} ms per move, ${plain.toFixed(1)} without snaps`);
  if (process.env.SHOT) { await page.evaluate(() => WebCAD.cancelCommand()); await S('3DPOLY', '290,-55,50'); await hover(foot); await page.screenshot({ path: process.env.SHOT }); }
  check('no page errors', errs.length === 0, errs.join(' | ').slice(0, 300));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  await b.close(); process.exit(fails ? 1 : 0);
})();
