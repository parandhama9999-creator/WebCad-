// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Object snap in a 3D view: every corner of a solid box snaps (not only the start of each edge), the midpoint
 * snaps, a snap type switched off or Osnap off gives no snap, and a one-time override (END / NONE) is honoured.
 * Run with: node webcad/tests/browser/snap-3d.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.json': 'application/json', '.svg': 'image/svg+xml' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const page = await b.newPage({ viewport: { width: 1300, height: 800 } });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.route('https://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'text/plain', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
  await page.goto('https://webcad.test/index.html'); await page.waitForTimeout(2500);
  const S = (t) => page.evaluate((x) => window.WebCAD.submit(x), t);
  for (const t of ['BOX', '0,0,0', '100,60', '40']) await S(t);
  await page.evaluate(() => window.View3D.setView('SW Isometric')); await page.waitForTimeout(800);
  await S('ZOOM'); await S('E'); await page.waitForTimeout(1500);
  const rc = await page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return [r.left, r.top]; });
  const hover = async (p, dx = 3, dy = -3) => {
    const s = await page.evaluate((p) => window.View3D.toScreen(p), p);
    await page.mouse.move(rc[0] + s[0] + 30, rc[1] + s[1] + 30); await page.mouse.move(rc[0] + s[0] + dx, rc[1] + s[1] + dy); await page.waitForTimeout(300);
    return page.evaluate(() => window.View3D.snapHit());
  };
  await S('LINE');      // snaps are offered while a command asks for a point, as in the 2D view
  let all = true; const missed = [];
  for (const x of [0, 100]) for (const y of [0, 60]) for (const z of [0, 40]) { const h = await hover([x, y, z]); const ok = h && h[3] === 'end' && Math.abs(h[0] - x) < 1e-6 && Math.abs(h[1] - y) < 1e-6 && Math.abs(h[2] - z) < 1e-6; if (!ok) { all = false; missed.push([x, y, z].join(',')); } }
  check('all 8 corners of the box snap (END)', all, missed.join(' '));
  const m = await hover([50, 0, 0], 2, 2);
  check('the midpoint of an edge snaps (MID)', !!m && m[3] === 'mid' && Math.abs(m[0] - 50) < 1e-6);
  await page.evaluate(() => { window.WebCAD.S.osnapModes.mid = false; });
  check('MID switched off in the settings: no snap there', (await hover([50, 0, 0], 2, 2)) === null);
  await page.evaluate(() => { window.WebCAD.S.osnapModes.mid = true; window.WebCAD.S.osnap = false; });
  check('Osnap off: no snap', (await hover([50, 0, 0], 2, 2)) === null);
  await page.evaluate(() => { window.WebCAD.S.osnap = true; });
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  await S('LINE'); await S('NONE');
  check('one-time NONE override: no snap', (await hover([50, 0, 0], 2, 2)) === null);
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  await S('LINE'); await S('END');
  const e = await hover([100, 60, 40]);
  check('one-time END override still snaps to a corner', !!e && e[3] === 'end');
  check('one-time END override ignores the midpoint', (await hover([50, 0, 0], 2, 2)) === null);
  check('no page errors', errs.length === 0, errs.join(' | '));
  await b.close(); process.exit(fails ? 1 : 0);
})();
