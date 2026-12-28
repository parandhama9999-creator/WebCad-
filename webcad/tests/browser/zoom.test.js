// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* ZOOM with all its options, typed and with the mouse, in the 2D view, the 3D view, a sheet and a layout viewport; 'ZOOM inside another command.
 * Run with: node webcad/tests/browser/zoom.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path'); const os = require('os');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x && !ok ? '  ' + x : '')); if (!ok) fails++; };
const J = JSON.stringify, near = (a, b, rel = 1e-3) => Math.abs(a - b) <= Math.max(Math.abs(b), 1) * rel;
async function session(b, work) {
  const page = await b.newPage({ viewport: { width: 1300, height: 850 } });
  page.on('pageerror', (e) => check('no page errors', false, e.message));
  await page.route('https://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404 }); });
  await page.goto('https://webcad.test/index.html'); await page.waitForFunction(() => window.Kernel && Kernel.ok(), null, { timeout: 60000 });
  await page.evaluate(() => { Object.assign(WebCAD.S, { osnap: true, otrack: false, ortho: false, polar: false, snap: false }); });
  await page.waitForTimeout(600);
  const t = {
    page,
    settled: () => page.evaluate(async () => { let k = '', t = performance.now(), n = 0; const t0 = t; while (performance.now() - t0 < 20000) { await new Promise((r) => requestAnimationFrame(() => setTimeout(r))); const q = JSON.stringify([View3D.state, WebCAD.view]); if (q !== k) { k = q; t = performance.now(); n = 0; } else n++; if (n > 4 && performance.now() - t > 250) return; } }),
    type: async (...v) => { for (const x of v) { if (x) await page.keyboard.type(x); await page.keyboard.press('Enter'); await page.waitForTimeout(60); } await t.settled(); },
    keep: () => page.waitForTimeout(800),      // a view that stands still becomes a step for Previous
    prompt: () => page.evaluate(() => (WebCAD._int.req() || {}).prompt || ''),
    cmd: () => page.evaluate(() => (WebCAD._int.cmd() || {}).name || ''),
    log: () => page.evaluate(() => document.querySelector('#cmdHistory').textContent),
    rect: () => page.evaluate(() => WebCAD.api.viewRect()),
    /* corner to corner on the canvas, as fractions of its size */
    drag: async (a, b, twoClicks) => {
      const r = await page.evaluate(() => { const c = [...document.querySelectorAll('#cv3d, #cv')].find((c) => c.offsetWidth && !c.hidden) || document.querySelector('canvas'), q = c.getBoundingClientRect(); return [q.left, q.top, q.width, q.height]; });
      const at = (p) => [r[0] + p[0] * r[2], r[1] + p[1] * r[3]];
      await page.mouse.move(...at(a)); await page.waitForTimeout(60); await page.mouse.down(); if (twoClicks) await page.mouse.up();
      await page.mouse.move(...at([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])); await page.mouse.move(...at(b)); await page.waitForTimeout(120); if (twoClicks) await page.mouse.down(); await page.mouse.up(); await t.settled(); return r;
    },
    shot: (n) => page.screenshot({ path: path.join(os.tmpdir(), `zoom-${n}.png`) }),
  };
  await work(t); await page.close();
}
const mid = (r) => [(r.x1 + r.x2) / 2, (r.y1 + r.y2) / 2], hOf = (r) => r.y2 - r.y1, wOf = (r) => r.x2 - r.x1;
const shows = (r, x1, y1, x2, y2) => r.x1 < x1 && r.y1 < y1 && r.x2 > x2 && r.y2 > y2 && near(mid(r)[0], (x1 + x2) / 2, 1e-6) && near(mid(r)[1], (y1 + y2) / 2, 1e-6);
const same = (a, b) => ['x1', 'y1', 'x2', 'y2'].every((k) => near(a[k], b[k], 1e-6));

async function flat(t) {
  const { page } = t, ents = () => page.evaluate(() => { WebCAD.cancelCommand(); WebCAD.doc.entities = [{ id: 1, layer: '0', type: 'line', x1: 1000, y1: 1000, x2: 1200, y2: 1100 }, { id: 2, layer: '0', type: 'circle', cx: 1100, cy: 1300, r: 40 }]; WebCAD.doc.nextId = 5; WebCAD.doc.limits = null; WebCAD.submit('REGEN'); });
  await ents(); const away = () => page.evaluate(() => { Object.assign(WebCAD.view, { cx: -500, cy: 0, scale: 3 }); WebCAD._int.render ? WebCAD._int.render() : WebCAD.refreshAll(); });
  await away(); await t.type('Z'); const p = await t.prompt(); check('Z offers every option', ['All', 'Center', 'Dynamic', 'Extents', 'Previous', 'Scale', 'Window', 'Object'].every((o) => p.includes(o)) && /<real time>/.test(p), p);
  await t.type('A'); let r = await t.rect(); check('Z Enter, A Enter shows the whole drawing', shows(r, 1000, 1000, 1200, 1340) && (await t.cmd()) === '', J(r));
  await page.evaluate(() => { WebCAD.doc.limits = { x1: 0, y1: 0, x2: 420, y2: 297 }; }); await t.type('Z', 'ALL'); r = await t.rect(); check('All also shows the limits of the drawing', shows(r, 0, 0, 1200, 1340), J(r));
  await t.type('Z', 'E'); r = await t.rect(); check('Extents shows only what is drawn', shows(r, 1000, 1000, 1200, 1340) && r.x1 > 420, J(r));
  await page.evaluate(() => { WebCAD.doc.limits = null; });
  await away(); for (const k of ['z', 'Space', 'a', 'Space']) await page.keyboard.press(k); await t.settled(); r = await t.rect(); check('the space bar works as Enter: z, space, a, space', shows(r, 1000, 1000, 1200, 1340), J(r));
  // real time
  await t.type('Z', ''); check('Z Enter Enter starts real-time zoom', /Drag up/.test(await t.prompt()), await t.prompt());
  const h0 = hOf(await t.rect()), m0 = mid(await t.rect()); await t.drag([0.5, 0.75], [0.5, 0.25]); r = await t.rect(); check('dragging up by half the view doubles the size, the middle stays', near(hOf(r), h0 / 2, 0.02) && near(mid(r)[0], m0[0], 1e-6) && near(mid(r)[1], m0[1], 1e-6), `${h0} ${J(r)}`);
  await t.drag([0.5, 0.25], [0.5, 0.75]); r = await t.rect(); check('dragging down goes back out', near(hOf(r), h0, 0.02) && /Drag up/.test(await t.prompt()), J(r)); await page.keyboard.press('Escape'); check('Esc ends it', (await t.cmd()) === '');
  await t.type('Z', '', ''); check('Enter ends it as well', (await t.cmd()) === '', await t.cmd());
  // window, two clicks and typed corners
  await t.type('Z', 'E'); r = await t.rect(); await t.type('Z'); await t.drag([0.25, 0.25], [0.75, 0.75], true); let q = await t.rect(); check('two corners picked at the prompt zoom to exactly that window', near(hOf(q), hOf(r) / 2, 0.02) && near(wOf(q), wOf(r) / 2, 0.02) && near(mid(q)[0], mid(r)[0], 0.002) && (await t.cmd()) === '', `${J(r)} ${J(q)}`);
  await t.type('Z', 'W', '1000,1000', '1200,1050'); r = await t.rect(); check('typed corners', near(r.x1, 1000, 1e-6) && near(r.x2, 1200, 1e-6) && near(mid(r)[1], 1025, 1e-6), J(r));
  // factors
  const s0 = hOf(await t.rect()), mm = mid(await t.rect()); await t.type('Z', '2x'); r = await t.rect(); check('2x: twice as large as now', near(hOf(r), s0 / 2, 1e-6) && near(mid(r)[0], mm[0], 1e-6), J(r));
  await t.type('Z', 'S', '0.5X'); r = await t.rect(); check('Scale, 0.5x', near(hOf(r), s0, 1e-6), J(r));
  await t.type('Z', 'A'); const hA = hOf(await t.rect()); await t.type('Z', '3x', 'Z', '1'); r = await t.rect(); check('1: the size of All', near(hOf(r), hA, 1e-6), `${hA} ${J(r)}`); await t.type('Z', '4'); r = await t.rect(); check('4: four times the size of All', near(hOf(r), hA / 4, 1e-6), J(r));
  // center
  await t.type('Z', 'C', '1100,1300', '100'); r = await t.rect(); check('Center: point and height', near(hOf(r), 100, 1e-6) && near(mid(r)[0], 1100, 1e-6) && near(mid(r)[1], 1300, 1e-6), J(r));
  await t.type('Z', 'C', '1000,1000', '2x'); r = await t.rect(); check('Center: point and nX', near(hOf(r), 50, 1e-6) && near(mid(r)[0], 1000, 1e-6), J(r));
  // object
  await t.type('Z', 'O'); await page.evaluate(() => { WebCAD.selection.add(2); }); await t.type(''); r = await t.rect(); check('Object: the chosen circle fills the view', shows(r, 1060, 1260, 1140, 1340) && hOf(r) < 110, J(r));
  // previous
  await t.type('Z', 'E'); await t.keep(); const v1 = await t.rect(); await t.type('Z', 'W', '1000,1000', '1100,1100'); const v2 = await t.rect(); await t.type('Z', '3x'); await t.type('Z', 'P'); check('Previous goes back one view', same(await t.rect(), v2), J(await t.rect())); await t.type('Z', 'P'); check('Previous again', same(await t.rect(), v1), J(await t.rect()));
  const c = await page.evaluate(() => { const q = document.querySelector('#cv').getBoundingClientRect(); return [q.left + q.width * 0.3, q.top + q.height * 0.4]; }); await page.mouse.move(...c); for (let i = 0; i < 5; i++) { await page.mouse.wheel(0, -120); await page.waitForTimeout(40); }
  await t.settled(); check('the wheel changed the view', !same(await t.rect(), v1)); await t.keep(); await t.type('Z', 'P'); check('several wheel clicks are one step back', same(await t.rect(), v1), `${J(await t.rect())} ${J(v1)}`);
  await page.mouse.move(...c); for (let i = 0; i < 5; i++) { if (i === 2) { page.evaluate(() => { setTimeout(() => { const t0 = performance.now(); while (performance.now() - t0 < 800); }, 0); }); await page.waitForTimeout(30); } await page.mouse.wheel(0, -120); await page.waitForTimeout(40); }
  await t.settled(); await t.keep(); await t.type('Z', 'P'); check('also when the computer is held up for a moment between them', same(await t.rect(), v1), `${J(await t.rect())} ${J(v1)}`);
  for (let i = 0; i < 14; i++) await t.type('Z', 'P'); check('no more views: a message', /No previous view/.test(await t.log()), await t.log());
  // dynamic
  await t.type('Z', 'E'); const e0 = await t.rect(); await t.type('Z', '4x', 'Z', 'D'); r = await t.rect(); check('Dynamic shows the whole drawing', hOf(r) >= hOf(e0) * 0.8, J(r));
  const cv = await page.evaluate(() => { const q = document.querySelector('#cv').getBoundingClientRect(); return [q.left, q.top, q.width, q.height]; }); const px = (x, y) => [cv[0] + (x - r.x1) / (r.x2 - r.x1) * cv[2], cv[1] + (r.y2 - y) / (r.y2 - r.y1) * cv[3]];
  await page.mouse.move(...px(1100, 1300)); await page.waitForTimeout(150); await t.shot('dynamic'); await page.keyboard.press('Enter'); await t.settled(); q = await t.rect(); check('the box goes with the pointer; Enter zooms to it', near(mid(q)[0], 1100, 0.002) && near(mid(q)[1], 1300, 0.002) && near(hOf(q), hOf(e0) / 4, 1e-6), J(q));
  await t.type('Z', 'D'); await page.keyboard.press('Escape'); await t.settled(); check('Esc leaves Dynamic with the view as it was', same(await t.rect(), q), J(await t.rect()));
  // inside another command
  await t.type('Z', 'E', 'LINE', '1000,1200', "'Z"); check("'Z inside LINE", (await t.cmd()) === 'ZOOM', await t.cmd()); await t.type('W', '1000,1000', '1050,1050'); r = await t.rect(); check('LINE goes on after the zoom', (await t.cmd()) === 'LINE' && near(wOf(r) > 50 ? 1 : 0, 1) && /next point|Specify/.test(await t.prompt()), `${await t.cmd()} ${J(r)}`);
  await t.type("'Z", ''); await page.keyboard.press('Escape'); await page.waitForTimeout(60); check("Esc leaves only the 'Z", (await t.cmd()) === 'LINE', await t.cmd()); await t.type('1050,1200', ''); const n = await page.evaluate(() => WebCAD.doc.entities.filter((e) => e.type === 'line' && e.y1 === 1200 && e.x1 === 1000 && e.x2 === 1050).length); check('the line is drawn between the two points', n === 1, String(n));
  await t.type('MOVE'); await page.evaluate(() => { WebCAD.selection.add(2); }); await t.type("'ZOOM", 'O'); await page.evaluate(() => { WebCAD.selection.add(1); }); await t.type(''); const sel = await page.evaluate(() => [...WebCAD.selection]); check('the selection of MOVE is still there', (await t.cmd()) === 'MOVE' && J(sel) === '[2]', `${await t.cmd()} ${J(sel)}`); await page.keyboard.press('Escape');
  await t.type('LINE', "'CIRCLE"); check('a drawing command is refused there', (await t.cmd()) === 'LINE' && /cannot be used/.test(await t.log()), await t.log()); await page.keyboard.press('Escape');
  // an empty drawing
  await page.evaluate(() => { WebCAD.doc.entities = []; }); await t.type('Z', 'A'); r = await t.rect(); check('All in an empty drawing shows a sheet', shows(r, 0, 0, 420, 297), J(r));
}
async function layout(t) {
  const { page } = t; await page.evaluate(() => { WebCAD.doc.entities = [{ id: 1, layer: '0', type: 'line', x1: 0, y1: 0, x2: 400, y2: 200 }]; WebCAD.doc.nextId = 5; });
  await page.click('.ltab[data-li="0"]'); await t.settled();
  const vp = () => page.evaluate(() => { const v = WebCAD.api.currentViewport(); return v && { cx: v.cx, cy: v.cy, k: v.k, w: v.x2 - v.x1, h: v.y2 - v.y1 }; });
  const s0 = await t.rect(); await t.type('Z', '4x'); let r = await t.rect(); check('a sheet zooms by a factor', near(hOf(r), hOf(s0) / 4, 1e-6), J(r)); await t.type('Z', 'A'); r = await t.rect(); const pap = await page.evaluate(() => WebCAD._int.paperSize ? WebCAD._int.paperSize(WebCAD.doc.layouts[0]) : null); check('All shows the whole sheet', !pap || (r.x1 < 0 && r.y1 < 0 && r.x2 > pap[0] && r.y2 > pap[1]), J([r, pap])); await t.type('Z', 'P'); check('Previous on the sheet', near(hOf(await t.rect()), hOf(s0) / 4, 1e-6), J(await t.rect()));
  await t.type('Z', 'E', 'MSPACE'); let v = await vp(); check('inside a viewport', !!v, J(v)); if (!v) return;
  await t.type('Z', '0.5xp'); v = await vp(); check('0.5xp sets the scale of the viewport against the paper', near(v.k, 0.5, 1e-9), J(v));
  await t.type('Z', '2x'); v = await vp(); check('2x', near(v.k, 1, 1e-9), J(v)); await t.type('Z', 'C', '100,50', '50'); v = await vp(); check('Center in the viewport', near(v.cx, 100, 1e-9) && near(v.cy, 50, 1e-9) && near(v.h / v.k, 50, 1e-6), J(v));
  await t.type('Z', 'P'); v = await vp(); check('Previous in the viewport', near(v.k, 1, 1e-9), J(v)); await t.type('Z', 'A'); v = await vp(); check('All in the viewport', near(v.cx, 200, 1e-9) && near(v.cy, 100, 1e-9) && v.w / v.k > 400 && v.h / v.k > 200, J(v));
}
async function solid(t) {
  const { page } = t; const fresh = async (view, persp) => { await page.evaluate(([view, persp]) => { WebCAD.cancelCommand(); WebCAD.selection.clear(); const K = Kernel; WebCAD.doc.entities = [{ ...K.toEnt(K.prim.box(0, 0, 0, 100, 60, 40), 'Solid'), id: 1, layer: '0' }, { ...K.toEnt(K.prim.cylinder(400, 300, 0, 10, 80), 'Solid'), id: 2, layer: '0' }]; WebCAD.doc.nextId = 9; WebCAD._int.setWorkspace('3d', true); View3D.setStyle('Shaded with edges'); View3D.setView(view); if (View3D.state.persp !== persp) { WebCAD.submit('PERSPECTIVE'); WebCAD.submit(persp ? '1' : '0'); } }, [view, persp]); await t.settled(); };
  const st = () => page.evaluate(() => { const s = View3D.state; return { h: s.halfH, t: s.target, d: s.dir }; });
  const box = () => page.evaluate(() => { const r = document.getElementById('cv3d').getBoundingClientRect(), o = []; for (const [x1, y1, z1, x2, y2, z2] of [[0, 0, 0, 100, 60, 40], [390, 290, 0, 410, 310, 80]]) for (const x of [x1, x2]) for (const y of [y1, y2]) for (const z of [z1, z2]) { const q = View3D.toScreen([x, y, z]); o.push([q[0] / r.width, q[1] / r.height]); } const X = o.map((q) => q[0]), Y = o.map((q) => q[1]); return [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)]; });
  const fits = (b) => b[0] > 0 && b[1] > 0 && b[2] < 1 && b[3] < 1 && Math.max(b[2] - b[0], b[3] - b[1]) > 0.55;
  for (const [view, persp] of [['SW Isometric', false], ['Front', false], ['NE Isometric', true]]) for (const o of ['A', 'E']) { await fresh(view, persp); await t.type('Z', '9x', 'Z', o); const b = await box(); check(`Z ${o} in the ${view} view${persp ? ' with perspective' : ''} shows everything, filling the view`, fits(b), J(b)); }
  await fresh('SW Isometric', false); await page.evaluate(() => { View3D.setView('Front'); WebCAD.submit('ZE'); }); await t.settled(); let b = await box(); check('Extents while the view is still turning fits the view it ends in', fits(b), J(b));
  await fresh('SW Isometric', false); await t.type('Z', 'E'); await t.keep(); const s0 = await st(); await t.type('Z', '2x'); let s = await st(); check('2x in 3D', near(s.h, s0.h / 2, 1e-6) && J(s.t) === J(s0.t), J(s)); await t.type('Z', 'P'); s = await st(); check('Previous in 3D', near(s.h, s0.h, 1e-6), J(s));
  await page.evaluate(() => View3D.setView('Front')); await t.settled(); await t.keep(); await t.type('Z', 'P'); s = await st(); check('Previous also brings the direction back', s.d.every((x, i) => near(x, s0.d[i], 1e-4)), J([s, s0]));
  await t.type('Z', ''); const h1 = (await st()).h; await t.drag([0.5, 0.75], [0.5, 0.25]); s = await st(); check('real-time zoom in 3D', near(s.h, h1 / 2, 0.02), `${h1} ${s.h}`); await page.keyboard.press('Escape'); check('Esc ends it in 3D', (await t.cmd()) === '');
  await t.type('Z', 'E', 'Z', '0.5x'); const mark = await page.evaluate(() => { const r = document.getElementById('cv3d').getBoundingClientRect(), q = View3D.toScreen([400, 300, 80]); return [q[0] / r.width, q[1] / r.height]; }), h2 = (await st()).h; await t.type('Z', 'W'); await t.drag([mark[0] - 0.1, mark[1] - 0.1], [mark[0] + 0.1, mark[1] + 0.1], true);
  let q = await page.evaluate(() => { const r = document.getElementById('cv3d').getBoundingClientRect(), q = View3D.toScreen([400, 300, 80]); return [q[0] / r.width, q[1] / r.height]; }); s = await st(); check('a window drawn in 3D becomes the view', near(q[0], 0.5, 0.01) && near(q[1], 0.5, 0.01) && near(s.h, h2 / 5, 0.03), J([q, s.h, h2]));
  await t.type('Z', 'O'); await page.evaluate(() => WebCAD.selection.add(1)); await t.type(''); b = await page.evaluate(() => { const r = document.getElementById('cv3d').getBoundingClientRect(), a = View3D.toScreen([0, 0, 0]), c = View3D.toScreen([100, 60, 40]); return [(a[0] + c[0]) / 2 / r.width, (a[1] + c[1]) / 2 / r.height, View3D.state.halfH]; }); check('Object in 3D', near(b[0], 0.5, 0.01) && near(b[1], 0.5, 0.01) && b[2] < 100, J(b));
  await t.type('Z', 'C', '50,30,40', '30'); s = await st(); check('Center in 3D with a height', near(s.h, 15, 1e-6) && J(s.t.map((x) => Math.round(x))) === '[50,30,40]', J(s)); await t.type('Z', 'D'); check('Dynamic in 3D asks for a window', /corner/.test(await t.prompt()), await t.prompt()); await page.keyboard.press('Escape');
  await t.type('CYLINDER', '0,0,100', "'Z", 'E'); check("'Z E inside CYLINDER", (await t.cmd()) === 'CYLINDER', await t.cmd()); await t.type('5', '10'); const n = await page.evaluate(() => WebCAD.doc.entities.length); check('CYLINDER goes on', n === 3, String(n));
}
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] }), parts = { flat, layout, solid }, only = process.argv[2];
  await Promise.all(Object.keys(parts).filter((k) => !only || k === only).map((k) => session(b, parts[k]).catch((e) => check(`${k} runs to the end`, false, e.stack))));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
