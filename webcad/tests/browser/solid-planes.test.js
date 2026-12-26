// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* REVOLVE, MIRROR3D and SLICE with real mouse moves and clicks in the 3D view, and typed in the 2D view: every way to give the axis or the plane,
 * what is shown before the click, and the exact volume and place of the result.
 * Run with: node webcad/tests/browser/solid-planes.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path'); const os = require('os');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x && !ok ? '  ' + x : '')); if (!ok) fails++; };
const BOX = 240000, PI = Math.PI, J = JSON.stringify, near = (a, b, t = 1) => Math.abs(a - b) < t, boxIs = (b, want, tol = 0.05) => b && want.every((w, i) => near(b[i][0], w[0], tol) && near(b[i][1], w[1], tol));
async function session(b, work) {
  const page = await b.newPage({ viewport: { width: 1300, height: 850 } });
  page.on('pageerror', (e) => check('no page errors', false, e.message));
  await page.route('https://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404 }); });
  await page.goto('https://webcad.test/index.html'); await page.waitForFunction(() => window.Kernel && Kernel.ok(), null, { timeout: 60000 });
  await page.evaluate(() => {
    WebCAD._int.setWorkspace('3d', true); Object.assign(WebCAD.S, { osnap: false, otrack: false, ortho: false, polar: false, snap: false });
    const api = WebCAD.api; let fn = api.preview; Object.defineProperty(api, 'preview', { configurable: true, get: () => fn && ((c) => (window.__pv = fn(c) || [])), set: (f) => { fn = f; if (!f) window.__pv = []; } });
  });
  await page.waitForTimeout(800);
  const settled = () => page.evaluate(async () => { let k = '', t = performance.now(), n = 0; const t0 = t; while (performance.now() - t0 < 20000) { await new Promise((r) => requestAnimationFrame(() => setTimeout(r))); const q = JSON.stringify(View3D.state); if (q !== k) { k = q; t = performance.now(); n = 0; } else n++; if (n > 4 && performance.now() - t > 250) return; } });
  const quiet = () => page.evaluate(async () => { const f = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r))); await f(); await f(); await new Promise((r) => setTimeout(r, 150)); await f(); await f(); });
  const t = {
    page, quiet, settled,
    start: async (cmd, ents = [], o = {}) => {
      await page.evaluate(([ents, o]) => {
        WebCAD.cancelCommand(); WebCAD.selection.clear(); const K = Kernel, made = { box: () => K.prim.box(0, 0, 0, 100, 60, 40), two: () => K.prim.box(200, 0, 0, 240, 60, 40) };
        WebCAD.doc.ucs = o.ucs || null; WebCAD.doc.entities = [...(o.solids || []).map((k, i) => ({ ...K.toEnt(made[k](), 'Solid'), id: i + 1, layer: '0' })), ...ents.map((e, i) => ({ id: 10 + i, layer: '0', ...e }))];
        WebCAD.doc.nextId = 50; document.querySelector('#cmdHistory').textContent = ''; View3D.setStyle(o.flat ? '2D Wireframe' : 'Shaded with edges'); View3D.setView(o.flat ? 'Top' : o.view || 'SW Isometric');
      }, [ents, o]);
      await settled(); await page.evaluate(() => WebCAD.submit('ZE')); await settled(); await page.evaluate((c) => { WebCAD.submit('Z'); WebCAD.submit('0.6x'); WebCAD.submit(c); }, cmd);
    },
    pick: async (...ids) => { await page.evaluate((ids) => { ids.forEach((i) => WebCAD.selection.add(i)); WebCAD.submit(''); }, ids); await quiet(); },
    at: (p) => page.evaluate((p) => { const r = document.getElementById('cv3d').getBoundingClientRect(), q = View3D.toScreen(p); return [r.left + q[0], r.top + q[1]]; }, p),
    hover: async (p) => { const a = await t.at(p); await page.mouse.move(a[0] - 3, a[1] + 1); await page.mouse.move(a[0], a[1]); await quiet(); },
    click: async (p, ctrl) => { if (ctrl) await page.keyboard.down('Control'); if (p) await t.hover(p); await page.mouse.down(); await page.mouse.up(); if (ctrl) await page.keyboard.up('Control'); await quiet(); },
    type: async (...v) => { for (const x of v) { if (x) await page.keyboard.type(x); await page.keyboard.press('Enter'); await page.waitForTimeout(80); } await quiet(); },
    shot: (n) => page.screenshot({ path: path.join(os.tmpdir(), `solid-planes-${n}.png`), clip: { x: 0, y: 230, width: 1220, height: 560 } }),
    prompt: () => page.evaluate(() => (WebCAD._int.req() || {}).prompt || ''), log: () => page.evaluate(() => document.querySelector('#cmdHistory').textContent),
    all: () => page.evaluate(() => WebCAD.doc.entities.map((e) => { if (e.type !== 'solid') return e; const v = Solid3D.world(e).v, b = [0, 1, 2].map((k) => { let a = Infinity, z = -Infinity; for (let i = k; i < v.length; i += 3) { a = Math.min(a, v[i]); z = Math.max(z, v[i]); } return [a, z]; }), s = e.brep ? Kernel.shapeOf(e) : null, m = s && Kernel.massProps(s); return { id: e.id, type: 'solid', surface: !!e.surface, vol: m ? m.volume : 0, area: m ? m.area : 0, ok: !!s && Kernel.isValid(s), box: b, feat: e.feat && e.feat.op }; })),
    shown: () => page.evaluate(() => (window.__pv || []).map((e) => { let v = null; if (e.type === 'solid') v = Solid3D.world(e).v; else if (e.v) v = e.v; return { type: e.type, color: e.color, n: (e.polys || []).length, result: !!e._pvResult, box: v && v.length ? [0, 1, 2].map((k) => { let a = Infinity, z = -Infinity; for (let i = k; i < v.length; i += 3) { a = Math.min(a, v[i]); z = Math.max(z, v[i]); } return [a, z]; }) : null }; })),
  };
  await work(t); await page.close();
}
const RECT = { type: 'pline', closed: true, pts: [{ x: 10, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 30 }, { x: 10, y: 30 }] }, RING = PI * (400 - 100) * 30, LINE = { type: 'line', x1: 0, y1: 0, x2: 0, y2: 30 };
const result = (s) => s.filter((e) => e.result), solids = (s) => s.filter((e) => e.type === 'solid');

async function revolve(t) {
  const one = async (n, vol, box, tol = 1) => { const a = await t.all(), s = solids(a); check(n, s.length === 1 && s[0].ok && near(s[0].vol, vol, tol) && (!box || boxIs(s[0].box, box, 0.3)), `${J(a)} want ${vol} ${J(box)} ${await t.log()}`); return s[0]; };
  await t.start('REVOLVE', [RECT]); await t.pick(10); let s = await t.shown(); check('the chosen profile stays lit', s.some((e) => e.type === 'hl3d' && e.color === 0xff8c1a), J(s));
  await t.type('Y'); s = await t.shown(); check('the whole turn is shown first', result(s).length === 1 && boxIs(result(s)[0].box, [[-20, 20], [0, 30], [-20, 20]], 0.2), J(s)); await t.shot('revolve-full'); await t.type(''); await one('Enter: a full turn about Y', RING, [[-20, 20], [0, 30], [-20, 20]]);
  // the pointer round the axis: about +Y the profile at +X goes down (-Z) first
  await t.start('REVOLVE', [RECT], { view: 'SE Isometric' }); await t.pick(10); await t.type('Y'); await t.hover([0, 0, -12]); s = await t.shown(); await t.shot('revolve-90'); check('the result follows the pointer round the axis', result(s).length === 1 && boxIs(result(s)[0].box, [[0, 20], [0, 30], [-20, 0]], 0.5), J(s));
  await t.click(); let r = await one('a click takes that angle: a quarter', RING / 4, [[0, 20], [0, 30], [-20, 0]], 30); check('the recipe is recorded', r && r.feat === 'revolve', J(r));
  await t.page.evaluate(() => WebCAD.submit('U')); await t.page.waitForTimeout(200); r = await t.all(); check('one undo brings the profile back', r.length === 1 && r[0].type === 'pline', J(r));
  await t.start('REVOLVE', [RECT]); await t.pick(10); await t.type('Y'); await t.page.keyboard.type('180'); await t.page.waitForTimeout(300); await t.quiet(); s = await t.shown(); check('a typed angle is shown before Enter', result(s).length === 1 && boxIs(result(s)[0].box, [[-20, 20], [0, 30], [-20, 0]], 0.2), J(s)); await t.type(''); await one('180', RING / 2, [[-20, 20], [0, 30], [-20, 0]]);
  await t.start('REVOLVE', [RECT]); await t.pick(10); await t.type('Y', 'R', '90'); await one('Reverse turns the other way', RING / 4, [[0, 20], [0, 30], [0, 20]]);
  await t.start('REVOLVE', [RECT]); await t.pick(10); await t.type('Y', 'ST', '90', '90'); await one('STart angle', RING / 4, [[-20, 0], [0, 30], [-20, 0]]);
  await t.start('REVOLVE', [RECT]); await t.pick(10); await t.type('X', ''); await one('about X', PI * 900 * 10, [[10, 20], [-30, 30], [-30, 30]]);
  await t.start('REVOLVE', [RECT]); await t.pick(10); await t.type('Z'); check('an axis square to the profile is refused and asked again', /square to the profile/.test(await t.log()) && /axis start/.test(await t.prompt()), await t.log());
  await t.type('15,0', '15,30'); check('an axis through the profile is refused', /crosses the axis/.test(await t.log()) && /axis start/.test(await t.prompt()), await t.log()); await t.type('0,0', '0,10', '360'); await one('then two points', RING);
  // object: line, end nearest to the click is the start
  await t.start('REVOLVE', [RECT, LINE]); await t.pick(10); await t.type(''); check('Enter asks for an object as the axis', /Select a line/.test(await t.prompt()), await t.prompt()); await t.hover([0, 5, 0]); s = await t.shown(); check('the line under the pointer is lit', s.some((e) => e.type === 'hl3d' && e.color === 0x34d1ff), J(s)); await t.click(); await t.type('90'); await one('a line picked near its lower end', RING / 4, [[0, 20], [0, 30], [-20, 0]]);
  await t.start('REVOLVE', [RECT, LINE]); await t.pick(10); await t.type('O'); await t.click([0, 26, 0]); await t.type('90'); await one('picked near its upper end: the other way', RING / 4, [[0, 20], [0, 30], [0, 20]]);
  await t.start('REVOLVE', [RECT, { type: 'pline', pts: [{ x: 0, y: 0 }, { x: 0, y: 30 }, { x: 30, y: 50 }] }]); await t.pick(10); await t.type('O'); await t.click([0, 6, 0]); await t.type(''); await one('a straight part of a polyline', RING);
  const F = { plane: { o: { x: 0, y: 0, z: 0 }, x: { x: 1, y: 0, z: 0 }, y: { x: 0, y: 0, z: 1 } } };
  await t.start('REVOLVE', [{ ...RECT, ...F }]); await t.pick(10); await t.type('Z', ''); await one('a profile on the front plane about Z', RING, [[-20, 20], [-20, 20], [0, 30]]);
  await t.start('REVOLVE', [{ ...RECT, ...F }]); await t.pick(10); await t.type('Y', ''); await one('Y stands for the axis of the sketch there', RING, [[-20, 20], [-20, 20], [0, 30]]);
  await t.start('REVOLVE', [{ type: 'region', loops: [RECT.pts, [{ x: 12, y: 10 }, { x: 18, y: 10 }, { x: 18, y: 20 }, { x: 12, y: 20 }]] }]); await t.pick(10); await t.type('Y', ''); await one('a region keeps its hole', RING - PI * (324 - 144) * 10);
  await t.start('REVOLVE', [{ ...RECT, pts: RECT.pts.map((p) => ({ x: p.x + 30, y: p.y + 5 })) }], { ucs: { ox: 30, oy: 5, ang: 0 } }); await t.pick(10); await t.type('Y', ''); await one('X and Y are those of the user coordinate system', RING, [[10, 50], [5, 35], [-20, 20]]);
  // faces and edges of solids
  await t.start('REVOLVE', [], { solids: ['box'] }); await t.click([50, 0, 20], true); await t.type('', 'O'); await t.hover([50, 0, 0.3]); s = await t.shown(); check('the edge under the pointer is lit', s.some((e) => e.type === 'hl3d' && e.color === 0x34d1ff), J(s)); await t.click(); await t.type('90'); r = solids(await t.all());
  check('a face turned about its own edge: a quarter of a round', r.length === 2 && near(r[0].vol, BOX) && r[1].ok && near(r[1].vol, PI * 1600 / 4 * 100, 2), `${J(r)} ${await t.log()}`);
  // open curves and surfaces
  await t.start('REVOLVE', [{ type: 'line', x1: 10, y1: 0, x2: 10, y2: 30 }]); await t.pick(10); await t.type('Y'); s = await t.shown(); check('an open line: its surface is shown', result(s).length === 1, J(s)); await t.type(''); r = await t.all(); check('an open line becomes a surface', r.length === 1 && r[0].surface && near(r[0].area, 2 * PI * 10 * 30, 0.5), J(r));
  await t.start('SURFREVOLVE', [RECT]); await t.pick(10); await t.type('Y', '180'); r = await t.all(); check('SURFREVOLVE makes a surface from a closed curve', r.length === 1 && r[0].surface && near(r[0].area, PI * (20 * 30 + 10 * 30 + 2 * 15 * 10), 1), J(r));
  // the 2D view
  await t.start('REVOLVE', [RECT], { flat: true }); await t.pick(10); await t.type('Y', '270'); await one('in the 2D view', RING * 0.75, [[-20, 20], [0, 30], [-20, 20]]);
}
async function mirror(t) {
  const two = async (n, box, more = '', tol = 0.3) => { const a = await t.all(), s = solids(a); check(n, s.length === 2 && near(s[0].vol, BOX) && s[1].ok && near(s[1].vol, BOX) && boxIs(s[1].box, box, tol), `${J(s)} want ${J(box)} ${await t.prompt()} ${await t.log()} ${more}`); };
  const go = async (o = {}, ents = []) => { await t.start('MIRROR3D', ents, { solids: ['box'], ...o }); await t.pick(1); };
  await go(); await t.click([0, 0, 0]); await t.click([0, 60, 0]); await t.hover([0, 30, 40]); let s = await t.shown(); await t.shot('mirror-3p'); check('the plane and the mirrored solid are shown while the plane is given', s.some((e) => e.type === 'tint3d') && s.some((e) => e.type === 'solid' && boxIs(e.box, [[-100, 0], [0, 60], [0, 40]], 1.5)), J(s));
  await t.click(); check('then the question about the source', /Delete source/.test(await t.prompt()), await t.prompt()); await t.type(''); await two('three clicked points; the source stays', [[-100, 0], [0, 60], [0, 40]], '', 1.5);
  await go(); await t.type('YZ', '-10,0,0', 'Y'); let a = solids(await t.all()); check('YZ with a point, source deleted', a.length === 1 && a[0].id === 1 && boxIs(a[0].box, [[-120, -20], [0, 60], [0, 40]]), J(a));
  await go(); await t.type('ZX', ''); s = await t.shown(); check('the result stays shown at the last question', s.some((e) => e.type === 'solid'), J(s)); await t.type(''); await two('ZX, Enter: through the origin', [[0, 100], [-60, 0], [0, 40]]);
  await go(); await t.type('XY', '0,0,50', ''); await two('XY at a height', [[0, 100], [0, 60], [60, 100]]);
  await go(); await t.type('Z', '0,0,0', '1,1,0', ''); await two('Zaxis: a sloping plane', [[-60, 0], [-100, 0], [0, 40]]);
  await go(); await t.type('L', 'N'); await two('Last: the same plane again', [[-60, 0], [-100, 0], [0, 40]]);
  await go({ view: 'Front' }); await t.type('V', '0,-20,0', ''); await two('View: the plane of the screen', [[0, 100], [-100, -40], [0, 40]]);
  await go(); await t.type('O'); await t.hover([0, 30, 20]); s = await t.shown(); check('Object: the face under the pointer is lit', s.some((e) => e.type === 'tint3d'), J(s)); await t.click(); await t.type(''); await two('Object: a flat face of the solid', [[-100, 0], [0, 60], [0, 40]]);
  await go({}, [{ type: 'circle', cx: 0, cy: 0, r: 20, plane: { o: { x: 150, y: 30, z: 20 }, x: { x: 0, y: 1, z: 0 }, y: { x: 0, y: 0, z: 1 } } }]); await t.type('O'); await t.click([150, 50, 20]); await t.type(''); await two('Object: a drawn circle', [[200, 300], [0, 60], [0, 40]]);
  await go(); await t.type('3', '0,0,0', '0,60,0', '0,30,0'); check('three points in a line are refused', /one line/.test(await t.log()) && /mirror plane/.test(await t.prompt()), await t.log()); await t.type('', '0,0,0', '0,60,0', '', ''); await two('Enter for the third point: square to the drawing plane', [[-100, 0], [0, 60], [0, 40]]);
  await t.start('MIRROR3D', [{ type: 'line', x1: 0, y1: 10, x2: 30, y2: 40 }, { type: 'text', x: 5, y: 5, h: 5, s: 'AB', text: 'AB', rot: 0 }]); await t.pick(10, 11); await t.type('0,0,0', '10,0,0', '0,0,10', 'Y'); a = await t.all(); check('flat objects about an upright plane stay flat', a.length === 2 && !a[0].plane && near(a[0].y1, -10, 1e-6) && near(a[0].y2, -40, 1e-6), J(a));
  await t.start('MIRROR3D', [{ type: 'line', x1: 0, y1: 10, x2: 30, y2: 40 }, { type: 'text', x: 5, y: 5, h: 5, s: 'AB', text: 'AB', rot: 0 }]); await t.pick(10, 11); await t.type('0,0,0', '10,0,0', '0,10,10', ''); a = await t.all(); check('about a sloping plane: lines go, texts stay and are named', a.length === 3 && !!a[2].plane && /1 flat object/.test(await t.log()), `${J(a)} ${await t.log()}`);
  await go({ flat: true }); await t.type('YZ', '0,0,0', ''); await two('in the 2D view', [[-100, 0], [0, 60], [0, 40]]);
}
async function slice(t) {
  const go = async (o = {}, ents = []) => { await t.start('SLICE', ents, { solids: ['box'], ...o }); await t.pick(...(o.solids || ['box']).map((_, i) => i + 1)); };
  const vols = async (n, want, box) => { const s = solids(await t.all()).filter((e) => !e.surface); check(n, s.length === want.length && s.every((e, i) => e.ok && near(e.vol, want[i], 2)) && (!box || boxIs(s[0].box, box, 0.2)), `${J(s)} want ${J(want)} ${await t.prompt()} ${await t.log()}`); };
  await go(); await t.click([50, 0, 40]); await t.hover([50, 60, 40]); let s = await t.shown(); await t.shot('slice-line'); check('two points: the plane and the cut are shown', s.some((e) => e.type === 'tint3d') && s.some((e) => e.type === 'hl3d' && e.color === 0xff8c1a && e.n >= 4), J(s));
  await t.click(); check('no third point is asked', /side to keep/.test(await t.prompt()), await t.prompt()); await t.hover([80, 30, 40]); s = await t.shown(); await t.shot('slice-side'); check('the side under the pointer is shown as it will stay, the other in red', result(s).length === 1 && boxIs(result(s)[0].box, [[50, 100], [0, 60], [0, 40]], 0.2) && s.some((e) => e.type === 'tint3d' && e.color === 0xff5a5a && boxIs(e.box, [[0, 50], [0, 60], [0, 40]], 0.2)), J(s));
  await t.hover([44, 30, 40]); s = await t.shown(); check('the side is that of the solid under the pointer, not of the ground behind it', boxIs((result(s)[0] || {}).box, [[0, 50], [0, 60], [0, 40]], 0.2), J(s)); await t.hover([80, 30, 40]); await t.click(); await vols('that half stays', [BOX / 2], [[50, 100], [0, 60], [0, 40]]); await t.page.evaluate(() => WebCAD.submit('U')); await t.page.waitForTimeout(200); await vols('one undo brings it back', [BOX]);
  // the preview must not build its shaders anew on every pointer move (that made it five times slower)
  await go(); await t.type('YZ', '50,0,0'); await t.hover([20, 30, 40]); await t.hover([80, 30, 40]); await t.page.evaluate(() => { window.__links = 0; for (const C of [window.WebGL2RenderingContext, window.WebGLRenderingContext]) if (C) { const f = C.prototype.linkProgram; C.prototype.linkProgram = function (...a) { window.__links++; return f.apply(this, a); }; } });
  for (let i = 0; i < 8; i++) await t.hover([15 + i * 10, 30, 40]); const links = await t.page.evaluate(() => window.__links); check('moving the pointer builds no new shaders', links === 0, String(links)); await t.page.keyboard.press('Escape');
  await go(); await t.type('30,0,0', '30,60,0', ''); await vols('typed points, Enter keeps both', [BOX * 0.7, BOX * 0.3]);
  await go(); await t.type('YZ', '25,0,0', 'B'); await vols('YZ and B', [BOX * 0.75, BOX * 0.25]); await go(); await t.type('XY', '0,0,10', '0,0,0'); await vols('XY, the lower part by a typed point', [BOX / 4], [[0, 100], [0, 60], [0, 10]]); await go(); await t.type('ZX', '0,15,0', '0,50,0'); await vols('ZX', [BOX * 0.75], [[0, 100], [15, 60], [0, 40]]);
  await go(); await t.type('', '0,0,0', '0,60,0', '100,0,40', '100,0,0'); await vols('3 points: a sloping cut', [BOX / 2]); await go(); await t.type('Z', '50,0,0', '60,0,0', '0,0,0'); await vols('Zaxis', [BOX / 2], [[0, 50], [0, 60], [0, 40]]); await go({ view: 'Front' }); await t.type('V', '0,20,0', '0,50,0'); await vols('View', [BOX * 2 / 3], [[0, 100], [20, 60], [0, 40]]);
  await go({ view: 'Front' }); await t.type('0,0,10', '100,0,10', '0,0,0'); await vols('two points in the front view cut straight away from the eye', [BOX / 4], [[0, 100], [0, 60], [0, 10]]);
  await go({}, [{ type: 'circle', cx: 0, cy: 0, r: 20, plane: { o: { x: 0, y: 0, z: 15 }, x: { x: 1, y: 0, z: 0 }, y: { x: 0, y: 1, z: 0 } } }]); await t.type('O'); await t.page.evaluate(() => WebCAD._int.step({ id: 10, pt: { x: 0, y: 0 } })); await t.quiet(); await t.type(''); await vols('planar Object', [BOX * 25 / 40, BOX * 15 / 40]);
  await go(); await t.type('YZ', '50,0,0', '50,20,20'); check('a point on the plane is asked again', /lies on the plane/.test(await t.log()) && /side to keep/.test(await t.prompt()), await t.log()); await t.page.keyboard.press('Escape'); await vols('Esc leaves the solid', [BOX]);
  await go(); await t.type('YZ', '500,0,0'); check('a plane beside the solid says so', /does not cut/.test(await t.log()), await t.log()); await vols('and changes nothing', [BOX]);
  await go({ solids: ['box', 'two'] }); await t.type('YZ', '50,0,0', ''); await vols('of two solids only the one that is met is cut', [40 * 60 * 40, BOX / 2, BOX / 2]); check('the other is named', /1 solid\(s\) not cut/.test(await t.log()), await t.log());
  await go(); await t.page.evaluate(() => { WebCAD.cancelCommand(); const s = Kernel.extrudeSurface({ type: 'arc', cx: 50, cy: -60, r: 90, a1: 0.1, a2: Math.PI - 0.1 }, [0, 0, 60]); WebCAD.doc.entities.push({ ...Kernel.toEnt(s.translate ? s.translate([0, 0, -10]) : s, 'Surface', { surface: true }), id: 20, layer: '0', surface: true }); WebCAD.submit('SLICE'); }); await t.pick(1); await t.type('S'); await t.page.evaluate(() => WebCAD._int.step({ id: 20, pt: { x: 50, y: 30, z: 40 } })); await t.quiet();
  await t.hover([50, 55, 40]); s = await t.shown(); await t.shot('slice-surface'); check('a curved surface: the kept piece is shown', result(s).length === 1, `${J(s)} ${await t.prompt()} ${await t.log()}`); await t.type(''); s = solids(await t.all()).filter((e) => !e.surface); check('a curved surface cuts it in two', s.length === 2 && near(s[0].vol + s[1].vol, BOX, 2) && s.every((e) => e.ok && e.vol > 1000), J(s));
  await go({ flat: true }); await t.type('30,-10', '30,70', '0,0'); await vols('in the 2D view', [BOX * 0.3], [[0, 30], [0, 60], [0, 40]]);
  await go({ ucs: { ox: 20, oy: 0, ang: 0 } }); await t.type('YZ', '', ''); await vols('the planes of the user coordinate system', [BOX * 0.8, BOX * 0.2]);
  await t.page.evaluate(() => { WebCAD.doc.ucs = null; WebCAD.cancelCommand(); const m = CSG3.box(0, 0, 0, 100, 60, 40); WebCAD.doc.entities = [{ type: 'solid', kind: 'Solid', mesh: { v: Array.from(m.v), t: Array.from(m.t) }, id: 1, layer: '0' }]; WebCAD.submit('SLICE'); }); await t.pick(1); await t.type('YZ', '50,0,0', '0,0,0'); await t.page.waitForTimeout(400); s = solids(await t.all()); check('a solid without exact geometry', s.length === 1 && boxIs(s[0].box, [[0, 50], [0, 60], [0, 40]]), `${J(s)} ${await t.log()}`);
}
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] }), parts = { revolve, mirror, slice }, only = process.argv[2];
  await Promise.all(Object.keys(parts).filter((k) => !only || k === only).map((k) => session(b, parts[k]).catch((e) => check(`${k} runs to the end`, false, e.stack))));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
