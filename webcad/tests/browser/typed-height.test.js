// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* A flat object lies at the height that is typed for its first point (x,y,z): circles and polygons in every way of drawing
 * them, rectangles, arcs, ellipses, donuts ..., in the 2D and the 3D view and with a UCS, in the right size, with the preview
 * and the pointer at that height, and it stays there after undo, saving and DXF.
 * Run with: node webcad/tests/browser/typed-height.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..'), MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x && !ok ? '  ' + x : '')); if (!ok) fails++; }, J = JSON.stringify, near = (a, b, t = 1e-6) => a != null && b != null && Math.abs(a - b) < t;
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const page = await b.newPage({ viewport: { width: 1300, height: 850 } }); page.on('pageerror', (e) => check('no page errors', false, e.message));
  await page.route('https://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404 }); });
  await page.goto('https://webcad.test/index.html'); await page.waitForFunction(() => window.Kernel && Kernel.ok(), null, { timeout: 60000 });
  await page.evaluate(() => {
    const W = WebCAD; W.api.S.polyMark = false;
    /* the objects a series of answers makes: centre and corners in space, and the size */
    window.look = (l) => l.map((e) => { const f = (x, y) => { const w = e.plane ? Ent.planeTo3D(e.plane, { x, y }) : { x, y, z: 0 }; return [w.x, w.y, w.z || 0].map((v) => +v.toFixed(5) + 0); }; return { id: e.id, type: e.type, r: e.r, c: e.cx != null ? f(e.cx, e.cy) : e.x1 != null ? f(e.x1, e.y1) : e.x != null ? f(e.x, e.y) : null, pts: (e.pts || (e.loops && e.loops[0]) || []).map((p) => f(p.x, p.y)), z: e.pts && e.pts.some((p) => p.z) }; });
    window.make = (...c) => { W.cancelCommand(); const n = W.doc.nextId; for (const t of c) W.submit(t); W.cancelCommand(); return look(W.doc.entities.filter((e) => e.id >= n)); };
    window.clear = () => { W.cancelCommand(); W.doc.entities = []; W.api.markDirty(); };
  });
  const ev = (f, a) => page.evaluate(f, a), make = (...c) => ev((c) => make(...c), c), mid = (p) => [0, 1, 2].map((i) => p.reduce((s, q) => s + q[i], 0) / p.length), far = (a, q) => Math.hypot(...a.map((v, i) => v - q[i])), at = (a, q, t = 1e-4) => !!a && far(a, q) < t;
  const view = (v) => ev((v) => { if (v === '2d') WebCAD._int.setWorkspace('2d', true); else { WebCAD._int.setWorkspace('3d', false); View3D.setView(v, { instant: true }); } }, v);

  /* circles and polygons in every way, in every view */
  for (const v of ['2d', 'SE Isometric', 'Front']) {
    await view(v); await page.waitForTimeout(200);
    const ways = [[['CIRCLE', '5,7,100', '10'], [5, 7, 100]], [['CIRCLE', '5,7,100', 'D', '20'], [5, 7, 100]], [['CIRCLE:D', '5,7,100', '20'], [5, 7, 100]], [['CIRCLE', '2P', '0,0,100', '20,0,100'], [10, 0, 100]], [['CIRCLE', '3P', '0,0,100', '20,0,100', '10,10,100'], [10, 0, 100]], [['CIRCLE', '5,7,-40', '10'], [5, 7, -40]]], bad = [];
    for (const [c, q] of ways) { const [e, more] = await make(...c); if (!e || more || !at(e.c, q) || !near(e.r, 10)) bad.push([c.join(' '), e]); }
    check(`${v}: CIRCLE (radius, diameter, 2P, 3P) lies at the typed height`, !bad.length, J(bad));
    const flat = (e, r, c) => e && e.type === 'pline' && !e.z && e.pts.length === 6 && at(mid(e.pts), c) && e.pts.every((p) => near(far(p, c), r, 1e-4)), poly = [[['POLYGON', '6', '5,7,100', 'I', '10'], 10], [['POLYGON', '6', '5,7,100', 'C', '10'], 20 / Math.sqrt(3)], [['POLYGON', '6', '5,7,100', 'I', '@10,0'], 10], [['POLYGON', '6', '5,7,100', 'I', 'S', '20'], 10], [['POLYGON', '6', '5,7,100', 'C', 'S', '20'], 20 / Math.sqrt(3)]], wrong = [];
    for (const [c, r] of poly) { const [e] = await make(...c); if (!flat(e, r, [5, 7, 100])) wrong.push([c.join(' '), e]); }
    { const [e] = await make('POLYGON', '6', 'E', '0,0,100', '10,0,100'); if (!flat(e, 10, [5, 8.66025, 100])) wrong.push(['edge', e]); }
    check(`${v}: POLYGON (in and around a circle, by its size, by an edge) lies at the typed height in the right size`, !wrong.length, J(wrong));
  }
  { await view('SE Isometric'); const [e] = await make('POLYGON', '6', '0,0,100', 'I', '10'), low = Math.min(...e.pts.map((p) => p[1])); check('a typed radius keeps the bottom side of the polygon level', e.pts.filter((p) => near(p[1], low, 1e-4)).length === 2, J(e)); }
  { const [e] = await make('CIRCLE', '3,4', '10'), raw = await ev(() => { const e = WebCAD.doc.entities[WebCAD.doc.entities.length - 1]; return !!e.plane; }); check('without a height nothing changes', at(e.c, [3, 4, 0]) && !raw, J(e)); }

  /* the other flat objects */
  { const o = { rect: await make('RECTANG', '0,0,100', '20,10,100'), rel: await make('RECTANG', '0,0,100', '@20,10'), arc: await make('ARC', '0,0,100', '10,5,100', '20,0,100'), ell: await make('ELLIPSE', '0,0,100', '20,0,100', '5'), line: await make('LINE', '0,0,100', '20,0,100', ''), text: await make('TEXT', '0,0,100', '2.5', '0', 'abc'), donut: await make('DONUT', '5', '10', '0,0,100', '50,0,20', '90,0', ''), point: await make('POINT', '5,5,100', '6,6,30', '') };
    const zs = Object.fromEntries(Object.entries(o).map(([k, l]) => [k, l.map((e) => (e.c || e.pts[0])[2])]));
    check('RECTANG, ARC, ELLIPSE, LINE, TEXT, DONUT and POINT too, each donut and point at its own height', J(zs) === J({ rect: [100], rel: [100], arc: [100], ell: [100], line: [100], text: [100], donut: [100, 20, 0], point: [100, 30] }), J(zs)); }
  { const [e] = await make('LINE', '0,0,100', '20,0,50', ''), said = await ev(() => /put level with the first one\. For lines that rise or fall use 3DPOLY/.test(document.querySelector('#cmdHistory').textContent)); check('a second point at another height is not dropped in silence', at(e.c, [0, 0, 100]) && said, J([e, said])); }
  { await make('CIRCLE', '0,0,100', '10'); const [e] = await make('CIRCLE', '@30,0', '4'); check('the next command goes on from there (@) at the same height', at(e.c, [30, 0, 100]), J(e)); }

  /* with a UCS */
  await ev(() => { WebCAD.doc.ucs = { ox: 100, oy: 50, ang: Math.PI / 6 }; });
  { const [c] = await make('CIRCLE', '10,0,100', '10'), [p] = await make('POLYGON', '6', '10,0,100', 'I', '10'), q = [100 + 10 * Math.cos(Math.PI / 6), 55, 100]; check('with a moved and turned UCS', at(c.c, q) && near(c.r, 10) && at(mid(p.pts), q) && p.pts.every((w) => near(far(w, q), 10, 1e-4)), J([c, p])); }
  await ev(() => { WebCAD.doc.ucs = { ox: 0, oy: 0, ang: 0, pl: { o: { x: 10, y: 0, z: 5 }, x: { x: 1, y: 0, z: 0 }, y: { x: 0, y: 0, z: 1 } } }; });
  { const [c] = await make('CIRCLE', '3,4,25', '10'), [p] = await make('POLYGON', '6', '3,4,25', 'I', '10'), q = [13, -25, 9]; check('with a tilted UCS the height goes along its Z axis', at(c.c, q) && near(c.r, 10) && at(mid(p.pts), q) && p.pts.every((w) => near(w[1], -25, 1e-4) && near(far(w, q), 10, 1e-4)), J([c, p])); }
  await ev(() => { WebCAD.doc.ucs = null; });

  /* a sketch stays flat on its plane */
  { const z = await ev(() => { FeatureMgr.startSketch('Face', 0, null, { o: { x: 0, y: 0, z: 40 }, x: { x: 1, y: 0, z: 0 }, y: { x: 0, y: 1, z: 0 } }); const r = make('CIRCLE', '0,0,100', '5'); FeatureMgr.finishSketch(); return r; }); check('inside a sketch the circle stays on the plane of the sketch', z.length === 1 && at(z[0].c, [0, 0, 40]), J(z)); }

  /* preview and pointer in the 3D view */
  await ev(() => { clear(); WebCAD.S.osnap = false; }); await view('SE Isometric'); await ev(() => { make('RECTANG', '-60,-60', '60,60'); make('RECTANG', '-60,-60,100', '60,60,100'); WebCAD.zoomExtents(); });
  const scr = (p) => ev((p) => { const r = document.getElementById('cv3d').getBoundingClientRect(), q = View3D.toScreen(p); return [r.left + q[0], r.top + q[1]]; }, p);
  for (let was = '', i = 0; i < 100; i++) { await page.waitForTimeout(100); const now = J(await scr([30, 0, 100])); if (now === was) break; was = now; }      // the view glides to its place, slowly on a busy machine
  for (const [n, c] of [['CIRCLE', ['CIRCLE', '0,0,100']], ['POLYGON', ['POLYGON', '6', '0,0,100', 'I']]]) {
    const id = await ev((c) => { WebCAD.cancelCommand(); const n = WebCAD.doc.nextId; for (const t of c) WebCAD.submit(t); return n; }, c), to = await scr([30, 0, 100]); await page.mouse.move(to[0] - 8, to[1]); await page.mouse.move(...to); await page.waitForTimeout(150);
    const pre = await ev(() => { const cm = WebCAD._int.cmd(), p = WebCAD.api.preview({ x: 30, y: 0 })[0]; return { z: cm && cm.plane && cm.plane.o.z, r: p.r || Math.hypot(p.pts[0].x, p.pts[0].y) }; });
    await page.mouse.click(...to); await page.waitForTimeout(150); const [e] = await ev((id) => look(WebCAD.doc.entities.filter((e) => e.id >= id)), id); await ev(() => WebCAD.cancelCommand());
    const size = e && (e.r || far(e.pts[0], [0, 0, 100])); check(`3D: the preview of ${n} is at the typed height and a click there sets the size`, near(pre.z, 100) && near(pre.r, 30) && e && at(e.c || mid(e.pts), [0, 0, 100], 1e-3) && near(size, 30, 0.6), J([pre, e]));
  }

  /* tangent circles */
  { const t = await ev(async () => { clear(); make('CIRCLE', '0,0,100', '10'); make('CIRCLE', '40,0,100', '10'); make('CIRCLE', '0,0,60', '3'); const [a, b] = WebCAD.doc.entities.map((e) => e.id), n = WebCAD.doc.nextId; WebCAD.submit('CIRCLE:TTR'); WebCAD._int.step({ id: a, pt: { x: 6, y: 8 } }); WebCAD._int.step({ id: b, pt: { x: 34, y: 8 } }); WebCAD.submit('20'); WebCAD.cancelCommand(); return look(WebCAD.doc.entities.filter((e) => e.id >= n)); }); check('a circle tangent to two raised circles lies at their height', t.length === 1 && near(t[0].c[2], 100) && near(t[0].r, 20) && near(Math.hypot(t[0].c[0], t[0].c[1]), 30, 1e-3), J(t)); }

  /* 2D view: click it, move it; then undo, saving, DXF, EXTRUDE */
  await view('2d');
  { const r = await ev(() => { clear(); const [e] = make('CIRCLE', '0,0,100', '10'), hit = WebCAD.api.pickAt({ x: 10, y: 0 }, true); WebCAD.submit('MOVE'); WebCAD._int.step([e.id]); WebCAD.submit('0,0'); WebCAD.submit('5,0'); WebCAD.cancelCommand(); return { hit: hit === e.id, now: look(WebCAD.doc.entities) }; }); check('2D: it is found by a click and stays at its height when it is moved', r.hit && at(r.now[0].c, [5, 0, 100]), J(r)); }
  { const n = await ev(() => { clear(); make('LINE', '0,0', '5,5', ''); make('POLYGON', '6', '0,0,100', 'I', '10'); const a = WebCAD.doc.entities.length; WebCAD.submit('U'); const b = WebCAD.doc.entities.length; WebCAD.submit('REDO'); return [a, b, look(WebCAD.doc.entities).map((e) => (e.pts[0] || e.c)[2])]; }); check('one undo takes it back, redo brings it back at its height', J(n) === J([2, 1, [0, 100]]), J(n)); }
  { const r = await ev(() => {
      clear(); make('CIRCLE', '1,2,100', '10'); make('POLYGON', '6', '1,2,100', 'I', '10'); const codes = (t, type) => { const l = t.split(/\r?\n/), i = l.findIndex((v, k) => v === type && l[k - 1].trim() === '0' && k > l.indexOf('ENTITIES')), o = {}; for (let k = i + 1; l[k].trim() !== '0'; k += 2) if (!(l[k].trim() in o)) o[l[k].trim()] = +l[k + 1]; return o; }, n = WebCAD.dxf2000(), o = IO.toDXF(WebCAD.doc);
      return { circle: codes(n, 'CIRCLE')[30], polygon: codes(n, 'LWPOLYLINE')[38], circle12: codes(o, 'CIRCLE')[30], polygon12: codes(o, 'VERTEX')[30], back: look(IO.fromDXF(n).entities).map((e) => (e.c || e.pts[0])[2]), json: look(JSON.parse(JSON.stringify(WebCAD.doc)).entities).map((e) => (e.c || e.pts[0])[2]) }; });
    check('DXF has the height in its own codes, for other programs too, and it is there again when the drawing is opened', J(r) === J({ circle: 100, polygon: 100, circle12: 100, polygon12: 100, back: [100, 100], json: [100, 100] }), J(r)); }
  { const r = await ev(() => { const V = (x, y, z) => ({ x, y, z }), planes = { level: { o: V(0, 0, 100), x: V(1, 0, 0), y: V(0, 1, 0) }, moved: { o: V(30, 5, 100), x: V(0, 1, 0), y: V(-1, 0, 0) }, front: { o: V(0, -7, 0), x: V(1, 0, 0), y: V(0, 0, 1) }, slant: { o: V(3, 4, 5), x: V(0.6, 0.8, 0), y: V(0, 0, 1) } }, bad = [];
      for (const [n, plane] of Object.entries(planes)) {
        const l = [{ type: 'circle', cx: 10, cy: 20, r: 5 }, { type: 'arc', cx: 10, cy: 20, r: 5, a1: 0, a2: 1 }, { type: 'pline', closed: true, pts: [V(10, 20), V(30, 20), V(30, 25)].map(({ x, y }) => ({ x, y })), bulges: [0, 0.5, 0] }, { type: 'line', x1: 10, y1: 20, x2: 30, y2: 25 }, { type: 'text', x: 10, y: 20, h: 3, rot: 0, text: 'a', align: 'left', anno: true }, { type: 'text', x: 10, y: 20, h: 3, rot: 0.5, text: 'b', align: 'center' }, { type: 'mtext', x: 10, y: 20, h: 3, w: 40, rot: 0, text: 'c', align: 'center' }, { type: 'ellipse', cx: 10, cy: 20, ra: 5, rb: 3, rot: 0.3 }, { type: 'point', x: 10, y: 20 }, { type: 'xline', x: 10, y: 20, dx: 0.6, dy: 0.8 }, { type: 'spline', pts: [{ x: 10, y: 20 }, { x: 15, y: 25 }, { x: 20, y: 20 }] }, { type: 'hatch', pattern: 'SOLID', loops: [[{ x: 10, y: 20 }, { x: 15, y: 20 }, { x: 15, y: 25 }]] }].map((e, i) => ({ ...e, id: i + 1, layer: '0', plane }));
        WebCAD.doc.entities = l; WebCAD.api.markDirty(); const back = IO.fromDXF(WebCAD.dxf2000()).entities; const key = (e) => JSON.stringify(look([{ ...e, id: 0 }]).map((q) => ({ ...q, r: q.r && +q.r.toFixed(5), pts: q.pts.map((p) => p.map((v) => +v.toFixed(4))), c: q.c && q.c.map((v) => +v.toFixed(4)), d: e.dx != null ? [e.dx, e.dy].map((v) => +v.toFixed(4)) : 0, b: (e.bulges || []).some((v) => v) ? e.bulges.map((v) => +(v || 0).toFixed(4)) : 0 })));
        l.forEach((e, i) => { if (!back[i] || key(e) !== key(back[i])) bad.push([n, key(e), back[i] && key(back[i])]); });
      } clear(); return bad; });
    check('objects on a raised, moved, upright or slanting plane come back from DXF where they were', !r.length, J(r.slice(0, 3))); }
  { const r = await ev(() => { clear(); const [e] = make('CIRCLE', '0,0,100', '10'); WebCAD.submit('EXTRUDE'); WebCAD._int.step([e.id]); WebCAD.submit('30'); WebCAD.cancelCommand(); const s = WebCAD.doc.entities.find((x) => x.type === 'solid'), b = s && Kernel.shapeOf(s).boundingBox.bounds; return b && [b[0][2], b[1][2]].map((v) => +v.toFixed(3)); }); check('EXTRUDE starts from that height', J(r) === '[100,130]', J(r)); }

  await b.close(); console.log(fails ? `\n${fails} FAILED` : '\nAll typed height tests passed.'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL the test ran to its end  ' + (e.stack || e)); process.exit(1); });
