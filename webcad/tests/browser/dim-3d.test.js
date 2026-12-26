// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* 3D view with real mouse: dimensions on solids (diameter, radius, height, edges, angle, smart DIM, continue) measured right and laid on
 * the right plane, readable over light faces; the right-click menus; and the temporary track point (TT) for points, distances and heights.
 * Run with: node webcad/tests/browser/dim-3d.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) fails++; };
const near = (a, b, t = 1e-4) => Math.abs(a - b) < t;
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const page = await b.newPage({ viewport: { width: 1300, height: 850 } });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.route('https://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404 }); });
  await page.goto('https://webcad.test/index.html'); await page.waitForTimeout(2000);
  const S = async (...a) => { for (const t of a) { await page.evaluate((x) => WebCAD.submit(x), t); await page.waitForTimeout(40); } };
  const stop = () => page.evaluate(() => { WebCAD.cancelCommand(); WebCAD.selection.clear(); });
  await page.evaluate(() => { Object.assign(WebCAD.S, { osnap: true, otrack: false, polar: false, ortho: false, snap: false, grid: false, dynamicUcs: false }); });
  await S('CYLINDER', '0,0,0', '50', '120', 'CYLINDER', '0,0,-1', '14', '130', 'BOX', '150,0,0', '230,60', '40');
  await S('SUBTRACT'); await page.evaluate(() => { const s = WebCAD.doc.entities.filter((e) => e.type === 'solid').map((e) => e.id); window.__s = s; WebCAD._int.step([s[0]]); }); await page.waitForTimeout(80); await page.evaluate(() => WebCAD._int.step([window.__s[1]]));
  await page.waitForFunction(() => !WebCAD.busy && WebCAD.doc.entities.length === 2, null, { timeout: 30000 });
  await page.evaluate(() => { WebCAD._int.setWorkspace('3d', true); View3D.setView('SE Isometric'); }); await page.waitForTimeout(700); await S('ZOOM', 'E'); await page.waitForTimeout(500);
  const scr = (p) => page.evaluate((p) => { const r = document.getElementById('cv3d').getBoundingClientRect(), q = View3D.toScreen(p); return [r.left + q[0], r.top + q[1]]; }, p);
  const move = async (p, dx = 0, dy = 0) => { const s = await scr(p); await page.mouse.move(s[0] + 25, s[1] + 25); await page.mouse.move(s[0] + dx, s[1] + dy); await page.waitForTimeout(90); return s; };
  const click = async (p, dx, dy) => { await move(p, dx, dy); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(90); };
  const count = () => page.evaluate(() => WebCAD.doc.entities.length);
  const last = () => page.evaluate(() => { const e = WebCAD.doc.entities[WebCAD.doc.entities.length - 1]; if (e.type !== 'dim') return { type: e.type }; const w = (x, y) => { const q = e.plane ? Ent.planeTo3D(e.plane, { x, y }) : { x, y, z: 0 }; return [q.x, q.y, q.z || 0]; }; return { type: e.type, kind: e.kind || 'lin', val: Ent.dimValue(e), r: e.r, p1: w(e.x1, e.y1), p2: e.x2 != null ? w(e.x2, e.y2) : null, plane: e.plane || null }; });
  const dim = async (name, cmd, picks, want) => { const n = await count(); await S(...[].concat(cmd)); for (const p of picks) typeof p === 'string' ? await S(p) : await click(...(Array.isArray(p[0]) ? p : [p])); const e = await last(), made = (await count()) === n + 1; check(name, made && want(e), JSON.stringify(made ? e : { made, prompt: await page.evaluate(() => WebCAD.prompt) })); await stop(); return e; };
  const at = (q, p) => q && near(q[0], p[0]) && near(q[1], p[1]) && near(q[2], p[2]);

  /* ---- dimensions ---- */
  const k = Math.SQRT1_2;
  await dim('diameter of the rim of a cylinder', 'DIMDIAMETER', [[50 * k, -50 * k, 120], [80, -60, 120]], (e) => e.kind === 'dia' && near(e.val, 100) && at(e.p1, [0, 0, 120]));
  await dim('radius of a hole, though another dimension crosses it', 'DIMRADIUS', [[14 * k, -14 * k, 120], [70, 20, 120]], (e) => e.kind === 'rad' && near(e.r, 14) && at(e.p1, [0, 0, 120]));
  await dim('radius by a click on the wall of the cylinder takes its rim', 'DIMRADIUS', [[50 * k, -50 * k, 70], [90, -40, 120]], (e) => e.kind === 'rad' && near(e.r, 50) && near(e.p1[2], 120));
  await dim('height between two points', 'DIMLINEAR', [[0, -50, 120], [0, -50, 0], [0, -80, 60]], (e) => near(e.val, 120) && at(e.p1, [0, -50, 120]) && at(e.p2, [0, -50, 0]));
  await dim('aligned between two points at different heights', 'DIMALIGNED', [[230, 0, 0], [230, 60, 40], [230, 60, 0]], (e) => near(e.val, Math.hypot(60, 40)) && at(e.p1, [230, 0, 0]) && at(e.p2, [230, 60, 40]));
  await dim('Enter and a click on a vertical edge gives its length', ['DIMLINEAR', ''], [[230, 0, 28], [[230, -30, 20]]], (e) => near(e.val, 40));
  await dim('Enter and a click on a top edge gives its length', ['DIMLINEAR', ''], [[205, 0, 40], [205, -30, 40]], (e) => near(e.val, 80) && near(e.p1[2], 40));
  await dim('angle between two edges of a side face', 'DIMANGULAR', [[205, 0, 40], [230, 0, 14], [218, 0, 26]], (e) => e.kind === 'ang' && near(e.val, 90, 1e-3) && e.plane && near(Math.abs(e.plane.y.z), 1));
  await dim('smart DIM on a round edge', 'DIM', [[50 * Math.cos(-0.5), 50 * Math.sin(-0.5), 0], [90, -50, 0]], (e) => e.kind === 'dia' && near(e.val, 100) && at(e.p1, [0, 0, 0]));
  await dim('smart DIM on a straight edge', 'DIM', [[230, 22, 40], [260, 22, 40]], (e) => near(e.val, 60) && near(e.p1[2], 40));
  const h1 = await dim('level dimension on the top of the box', 'DIMLINEAR', [[150, 60, 40], [190, 60, 40], [190, 75, 40]], (e) => near(e.val, 40) && near(e.p1[2], 40));
  await dim('DIMCONTINUE stays in that plane', 'DIMCONTINUE', [[230, 60, 40]], (e) => near(e.val, 40) && near(e.p2[2], 40) && JSON.stringify(e.plane) === JSON.stringify(h1.plane));
  await S('LINE', '100,-90', '140,-90', ''); await dim('drawn lines still work as before', 'DIMLINEAR', [[100, -90, 0], [140, -90, 0], [120, -110, 0]], (e) => near(e.val, 40) && !e.plane);
  const back = await page.evaluate(() => { const d = IO.fromDXF(IO.toDXF2000(WebCAD.doc)); return d.entities.filter((e) => e.type === 'dim').length + '/' + WebCAD.doc.entities.filter((e) => e.type === 'dim').length; });
  check('all dimensions are saved to DXF', back.split('/')[0] === back.split('/')[1], back);
  check('outline over shaded solids', await page.evaluate(() => View3D.halo));
  if (process.env.SHOT) { await page.mouse.move(600, 10); await page.waitForTimeout(200); await page.screenshot({ path: process.env.SHOT }); }
  await page.evaluate(() => View3D.setStyle('Wireframe')); await page.waitForTimeout(300); check('no outline in wireframe', !(await page.evaluate(() => View3D.halo)));
  await page.evaluate(() => View3D.setStyle('Shaded with edges')); await page.waitForTimeout(300);

  /* ---- right-click ---- */
  const menu = () => page.evaluate(() => { const m = document.getElementById('ctxMenu'); return getComputedStyle(m).display === 'none' ? '' : m.innerText; });
  const right = async (x, y, shift) => { await page.mouse.move(x, y); if (shift) await page.keyboard.down('Shift'); await page.mouse.click(x, y, { button: 'right' }); if (shift) await page.keyboard.up('Shift'); await page.waitForTimeout(150); return menu(); };
  await stop(); check('right-click with no command opens the menu', /Zoom Extents/.test(await right(900, 720)));
  await page.mouse.click(1000, 740); await page.waitForTimeout(100); check('a click elsewhere closes it', (await menu()) === ''); await stop(); await page.keyboard.press('Escape');
  await page.evaluate(() => { WebCAD.selection.add(WebCAD.doc.entities[0].id); }); check('right-click with a selection offers Erase, Move ...', /Erase/.test(await right(900, 720))); await page.keyboard.press('Escape'); await page.evaluate(() => WebCAD._int.hideMenus()); await stop();
  await S('LINE', '0,-90'); check('right-click in a command offers Enter and Cancel', /Enter[\s\S]*Cancel/.test(await right(900, 720)));
  await page.click('#ctxMenu .mitem:has-text("Cancel")'); await page.waitForTimeout(100); check('its Cancel ends the command', !(await page.evaluate(() => WebCAD.busy)));

  /* ---- temporary track point ---- */
  await S('LINE'); check('Shift + right-click opens the snap menu', /Temporary track point/.test(await right(900, 720, true)));
  await page.click('#ctxMenu .mitem:has-text("Temporary track point")'); await page.waitForTimeout(80);
  const nT = () => page.evaluate(() => WebCAD._int.tracked().length);
  await click([150, 0, 0], 2, 2);
  check('the click sets the track point, the command still waits', (await nT()) === 1 && /first point/i.test(await page.evaluate(() => WebCAD.prompt)));
  await S('TT'); await click([0, -50, 0], 2, 2); check('typed TT gives a second one', (await nT()) === 2);
  await move([150, -50, 0], 4, 3); let t = await page.evaluate(() => View3D.trackHit()); check('the pointer locks where their paths cross', t && t.lines === 2 && near(t.p[0], 150) && near(t.p[1], -50) && near(t.p[2], 0), JSON.stringify(t)); await stop();
  await S('3DPOLY', 'TT'); await click([150, 0, 40], 2, 2); await move([150, 0, 90], 4, 0); t = await page.evaluate(() => View3D.trackHit()); check('3D command: path straight up from the track point', t && near(t.p[0], 150) && near(t.p[1], 0) && Math.abs(t.p[2] - 90) < 2, JSON.stringify(t)); await stop();
  await S('CIRCLE', '0,-150', 'TT'); await click([230, 0, 0], 2, 2); const pr = await page.evaluate(() => WebCAD.prompt);
  check('while a radius is asked for: sets the point, the circle is not finished', (await nT()) === 1 && /radius/i.test(pr), pr); await stop();
  const n0 = await count(); await S('CYLINDER', '100,-120,0', '15', 'TT'); await click([230, 0, 40], 2, 2); await click([100, -120, 40], 3, 2); await page.waitForTimeout(150);
  const top = await page.evaluate(() => { const e = WebCAD.doc.entities[WebCAD.doc.entities.length - 1]; return e.type === 'solid' ? Math.max(...[...Solid3D.edgeSegs(e)].filter((v, i) => i % 3 === 2)) : null; });
  check('a height locks level with the track point', (await count()) === n0 + 1 && near(top, 40), String(top)); await stop();
  /* ---- the 3DMOVE gizmo: dragging an arrow moves along that axis only ---- */
  await page.evaluate(() => { WebCAD.S.osnap = false; }); await S('BOX', '-150,-60,0', '-110,-20', '30'); await page.waitForTimeout(150);
  const bx = () => page.evaluate(() => { const e = WebCAD.doc.entities[WebCAD.doc.entities.length - 1], g = Solid3D.edgeSegs(e), m = [1e9, 1e9, 1e9]; for (let i = 0; i < g.length; i++) m[i % 3] = Math.min(m[i % 3], g[i]); return m; });
  const b0 = await bx(); await S('ZOOM', 'E'); await page.waitForTimeout(400);
  await S('3DMOVE'); await page.evaluate(() => WebCAD._int.step([WebCAD.doc.entities[WebCAD.doc.entities.length - 1].id])); await page.waitForTimeout(80); await S('-110,-60,0');
  const len = await page.evaluate(() => View3D.state.halfH * 0.24), s0 = await scr([-110 + len * 0.7, -60, 0]), s1 = await scr([-110 + len * 0.7 + 25, -60, 0]);
  await page.mouse.move(s0[0] - 6, s0[1]); await page.mouse.move(s0[0], s0[1]); await page.waitForTimeout(80); await page.mouse.down(); await page.mouse.move((s0[0] + s1[0]) / 2, (s0[1] + s1[1]) / 2 + 9); await page.waitForTimeout(60); await page.mouse.move(s1[0], s1[1]); await page.waitForTimeout(80); await page.mouse.up(); await page.waitForTimeout(200);
  const b1 = await bx(); check('dragging the X arrow of the move gizmo moves along X only', Math.abs(b1[0] - b0[0] - 25) < 1 && near(b1[1], b0[1], 1e-3) && near(b1[2], b0[2], 1e-3), JSON.stringify([b0, b1])); await stop();
  check('no page errors', errs.length === 0, errs.join(' | ').slice(0, 300));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  await b.close(); process.exit(fails ? 1 : 0);
})();
