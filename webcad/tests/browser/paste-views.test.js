// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Copy in one view, paste in another one: the pasted objects must look in the new view exactly as the copied ones looked in the old view,
 * and lie at the point that is clicked. Real mouse moves and clicks; flat objects, text, dimensions, blocks and solids.
 * Run with: node webcad/tests/browser/paste-views.test.js [views|more] */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x && !ok ? '  ' + x : '')); if (!ok) fails++; };
const J = JSON.stringify, near = (a, b, t = 0.02) => Math.abs(a - b) < t, same = (a, b, t) => a && b && a.length === b.length && a.every((v, i) => near(v, b[i], t));
const AX = { Top: [[1, 0, 0], [0, 1, 0]], Bottom: [[-1, 0, 0], [0, 1, 0]], Front: [[1, 0, 0], [0, 0, 1]], Back: [[-1, 0, 0], [0, 0, 1]], Right: [[0, 1, 0], [0, 0, 1]], Left: [[0, -1, 0], [0, 0, 1]] };
const V = ([x, y, z]) => ({ x, y, z }), planeOf = (v) => (v === 'Top' ? {} : { plane: { o: V([0, 0, 0]), x: V(AX[v][0]), y: V(AX[v][1]) } });
const L = { type: 'pline', closed: false, pts: [{ x: 10, y: 5 }, { x: 50, y: 5 }, { x: 50, y: 25 }, { x: 30, y: 45 }] };      // no symmetry: every wrong turn or mirroring shows
const MIX = [L, { type: 'circle', cx: 20, cy: 30, r: 6 }, { type: 'arc', cx: 40, cy: 15, r: 5, a1: 0, a2: 2 }, { type: 'text', x: 12, y: 8, h: 4, rot: 0, text: 'ABC' }, { type: 'dim', x1: 10, y1: 5, x2: 50, y2: 5, ox: 30, oy: -5, rot: 0, dimstyle: 'Standard' }, { type: 'insert', name: 'PART', x: 60, y: 10, sx: 1, sy: 1, rot: 0.5 }];

async function session(b, work) {
  const page = await b.newPage({ viewport: { width: 1200, height: 800 } }); page.on('pageerror', (e) => check('no page errors', false, e.message));
  await page.route('https://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404 }); });
  await page.goto('https://webcad.test/index.html'); await page.waitForFunction(() => window.Kernel && Kernel.ok(), null, { timeout: 60000 });
  await page.evaluate(() => {
    Object.assign(WebCAD.S, { osnap: false, otrack: false, ortho: false, polar: false, snap: false });
    /* points of an object in space */
    window.__pts = (e) => { if (e.type === 'solid') return Array.from({ length: e.mesh.v.length / 3 }, (_, i) => [...Solid3D.world(e).v.slice(3 * i, 3 * i + 3)]); const out = []; for (const q of Ent.prims({ ...e, plane: undefined })) { if (q.k === 'text') { out.push(...[[0, 0], [q.h, 0], [0, q.h]].map(([x, y]) => [q.p.x + x * Math.cos(q.rot) - y * Math.sin(q.rot), q.p.y + x * Math.sin(q.rot) + y * Math.cos(q.rot)])); continue; } for (const l of Ent.tessAll(q)) for (const p of l) out.push([p.x, p.y]); }
      return out.map(([x, y]) => { const w = Ent.hasPlane(e) ? Ent.planeTo3D(e.plane, { x, y }) : { x, y, z: e.z || 0 }; return [w.x, w.y, w.z || 0]; }); };
    const api = WebCAD.api; let fn = api.preview; Object.defineProperty(api, 'preview', { configurable: true, get: () => fn && ((c) => (window.__pv = fn(c) || [])), set: (f) => { fn = f; } });
  });
  const settled = () => page.evaluate(async () => { let k = '', t = performance.now(), n = 0; const t0 = t; while (performance.now() - t0 < 20000) { await new Promise((r) => requestAnimationFrame(() => setTimeout(r))); const q = JSON.stringify(View3D.state) + JSON.stringify(WebCAD.view); if (q !== k) { k = q; t = performance.now(); n = 0; } else n++; if (n > 4 && performance.now() - t > 200) return; } });
  const quiet = () => page.evaluate(async () => { const f = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r))); await f(); await f(); await new Promise((r) => setTimeout(r, 60)); await f(); });
  const t = {
    page, quiet, settled,
    /* the drawing, seen from a view */
    start: async (ents, view, o = {}) => {
      await page.evaluate(([ents, o]) => { WebCAD.cancelCommand(); WebCAD.selection.clear(); const d = WebCAD.doc; d.ucs = null; d.blocks = { PART: { base: { x: 0, y: 0 }, ents: [{ type: 'line', layer: '0', x1: 0, y1: 0, x2: 8, y2: 0 }, { type: 'line', layer: '0', x1: 8, y1: 0, x2: 8, y2: 3 }] } };
        d.entities = ents.map((e, i) => (e.box ? { ...Kernel.toEnt(Kernel.prim.box(...e.box), 'Solid'), id: i + 1, layer: '0' } : { id: i + 1, layer: '0', ...e })); d.nextId = 50; document.querySelector('#cmdHistory').textContent = ''; if (o.style) View3D.setStyle(o.style); }, [ents, o]); await t.view(view); },
    view: async (v) => { await page.evaluate((v) => { if (v === 'Flat') { View3D.setStyle('2D Wireframe'); View3D.setView('Top'); } else { if (View3D.state.style === '2D Wireframe') View3D.setStyle('Shaded with edges'); View3D.setView(v); } }, v); await settled(); await page.evaluate(() => { WebCAD.submit('ZE'); WebCAD.submit('Z'); WebCAD.submit('0.3x'); }); await settled(); },
    at: (p) => page.evaluate((p) => { if (!View3D.active()) { const v = WebCAD.view, r = document.getElementById('cv').getBoundingClientRect(); return [r.left + r.width / 2 + (p[0] - v.cx) * v.scale, r.top + r.height / 2 - (p[1] - v.cy) * v.scale]; } const r = document.getElementById('cv3d').getBoundingClientRect(), q = View3D.toScreen(p); return [r.left + q[0], r.top + q[1]]; }, p),
    hover: async (p) => { const a = await t.at(p); await page.mouse.move(a[0] - 3, a[1] + 1); await page.mouse.move(a[0], a[1]); await quiet(); },
    click: async (p) => { await t.hover(p); await page.mouse.down(); await page.mouse.up(); await quiet(); },
    cmd: async (c, ...sel) => { await page.evaluate(([c, sel]) => { sel.forEach((i) => WebCAD.selection.add(i)); WebCAD.submit(c); }, [c, sel]); await quiet(); },
    type: async (...v) => { for (const x of v) await page.evaluate((x) => WebCAD.submit(x), x); await quiet(); },
    ents: () => page.evaluate(() => WebCAD.doc.entities.map((e) => ({ id: e.id, type: e.type, plane: e.plane || null, assoc: e.assoc || null, pts: window.__pts(e), brep: !!e.brep }))),
    shown: () => page.evaluate(() => (window.__pv || []).map((e) => ({ type: e.type, pts: window.__pts(e) }))),
    /* a point that is well inside the view */
    spot: async (v) => { const s = await page.evaluate(() => (View3D.active() ? { c: View3D.state.target, h: View3D.state.halfH } : { c: [WebCAD.view.cx, WebCAD.view.cy, 0], h: document.getElementById('cv').clientHeight / WebCAD.view.scale / 2 })); return AX[v].map((a, i) => Math.round(dot(a, s.c) + s.h * [0.5, 0.35][i])); },
    log: () => page.evaluate(() => document.querySelector('#cmdHistory').textContent),
  };
  await work(t); await page.close();
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/* what a view shows of some objects: right and up on the screen, measured from the lower left corner of them all; and that corner */
function look(list, v) { const q = list.map((e) => e.pts.map((p) => AX[v].map((a) => dot(p, a)))), all = q.flat(), lo = [0, 1].map((k) => Math.min(...all.map((p) => p[k]))); return { lo, rel: q.map((l) => l.flatMap((p) => p.map((c, k) => c - lo[k]))) }; }
const alike = (a, b, t) => a.rel.length === b.rel.length && a.rel.every((l, i) => same(l, b.rel[i], t));
const inPlane = (v, right, up) => [0, 1, 2].map((k) => AX[v][0][k] * right + AX[v][1][k] * up);

async function views(t) {
  const pairs = [['Top', 'Front'], ['Top', 'Right'], ['Front', 'Right'], ['Front', 'Top'], ['Front', 'Left'], ['Right', 'Front'], ['Back', 'Top'], ['Left', 'Back'], ['Front', 'Front'], ['Bottom', 'Right'], ['Front', 'Flat'], ['Flat', 'Right']];
  for (const [a, b] of pairs) {
    const A = a === 'Flat' ? 'Top' : a, B = b === 'Flat' ? 'Top' : b, ents = MIX.map((e) => ({ ...e, ...planeOf(A) })), n = ents.length, ids = ents.map((_, i) => i + 1);
    await t.start(ents, a); await t.cmd('COPYCLIP', ...ids); await t.view(b); await t.cmd('PASTECLIP'); const [pr, pu] = await t.spot(B), p = inPlane(B, pr, pu);
    await t.hover(p); const s = await t.shown(); await t.click(p); const e = await t.ents(), was = look(e.slice(0, n), A), got = look(e.slice(n), B), pv = look(s, B);
    // the click goes to the lower left corner of the boxes round the objects, which for text and dimensions is a little outside the lines
    check(`${a} -> ${b}: looks the same`, e.length === 2 * n && alike(was, got, 0.05), `${e.length} ${J(was.rel[0])} ${J(got.rel[0])}`);
    check(`${a} -> ${b}: lies flat in that view, at the click`, e.slice(n).every((x) => x.pts.every((q) => near(dot(q, [0, 1, 2].map((k) => AX[B][0][(k + 1) % 3] * AX[B][1][(k + 2) % 3] - AX[B][0][(k + 2) % 3] * AX[B][1][(k + 1) % 3])), 0))) && near(got.lo[0], pr, 4) && near(got.lo[1], pu, 4), J([got.lo, pr, pu]));
    check(`${a} -> ${b}: the preview is the result`, s.length === n && alike(pv, got, 0.05) && near(pv.lo[0], got.lo[0], 0.6) && near(pv.lo[1], got.lo[1], 0.6), J([pv.lo, got.lo]));
  }
}

async function more(t) {
  let R = 0, U = 0; const spot = async (v) => { [R, U] = await t.spot(v); return inPlane(v, R, U); };
  // turned views: the direction in space stays
  for (const [a, b] of [['Front', 'SW Isometric'], ['SW Isometric', 'SE Isometric']]) { await t.start([{ ...L, ...planeOf('Front') }], a); await t.cmd('COPYCLIP', 1); await t.view(b); await t.cmd('PASTECLIP'); await t.click([90, 40, 0]); const e = await t.ents(); check(`${a} -> ${b}: still upright, its corner at the click`, e.length === 2 && alike(look([e[0]], 'Front'), look([e[1]], 'Front')) && near(look([e[1]], 'Front').lo[0], 90, 0.6) && near(look([e[1]], 'Front').lo[1], 0) && near(e[1].pts[0][1], 40, 0.6), J(e[1])); }
  await t.start([{ ...L, ...planeOf('Front') }], 'SW Isometric'); await t.cmd('COPYCLIP', 1); await t.view('Right'); await t.cmd('PASTECLIP'); await t.click(await spot('Right')); let e = await t.ents(); check('copied in a turned view, pasted in Right: as it looks from the front', e.length === 2 && alike(look([e[0]], 'Front'), look([e[1]], 'Right')) && near(look([e[1]], 'Right').lo[0], R, 0.6), J(e[1]));
  // on the face of a solid, with Dynamic UCS
  await t.page.evaluate(() => { WebCAD.S.dynamicUcs = true; });
  await t.start([L, { box: [100, 0, 0, 160, 80, 60] }], 'SW Isometric'); await t.cmd('COPYCLIP', 1); await t.cmd('PASTECLIP'); await t.hover([100, 60, 10]); let s = await t.shown(); await t.click([100, 60, 10]); e = await t.ents(); check('in a turned view a flat shape lies down on the face under the pointer', e.length === 3 && e[2].pts.every((q) => near(q[0], 100)) && s.length === 1 && s[0].pts.every((q) => near(q[0], 100)), J(e[2]));
  await t.start([L, { box: [100, 0, 0, 160, 80, 60] }], 'SW Isometric'); await t.cmd('COPYCLIP', 1); await t.cmd('PASTECLIP'); await t.click([110, 10, 60]); e = await t.ents(); check('on a top face it only moves', e.length === 3 && e[2].pts.every((q) => near(q[2], 60)) && alike(look([e[0]], 'Top'), look([e[2]], 'Top')), J(e[2]));
  await t.page.evaluate(() => { delete WebCAD.S.dynamicUcs; });
  // solids
  const B = { box: [0, 0, 0, 40, 20, 10] }, span = (x) => [0, 1, 2].map((k) => { const v = x.pts.map((q) => q[k]); return [Math.min(...v), Math.max(...v)]; });
  await t.start([B], 'Front'); await t.cmd('COPYCLIP', 1); await t.view('Right'); await t.cmd('PASTECLIP'); await t.click(await spot('Right')); e = await t.ents(); let q = e[1] && span(e[1]); check('a solid copied in Front and pasted in Right shows its front there', e.length === 2 && e[1].brep && near(q[1][0], R, 0.6) && near(q[1][1] - q[1][0], 40) && near(q[2][1] - q[2][0], 10) && near(q[0][1] - q[0][0], 20), J(q));
  await t.start([B], 'SW Isometric'); await t.cmd('COPYCLIP', 1); await t.cmd('PASTECLIP'); await t.click([90, 40, 0]); e = await t.ents(); q = e[1] && span(e[1]); check('pasted in the same turned view it is not turned', e.length === 2 && near(q[0][0], 90, 0.6) && near(q[0][1] - q[0][0], 40) && near(q[1][1] - q[1][0], 20) && near(q[2][0], 0) && near(q[2][1], 10), J(q));
  // base point, typed points, cut
  await t.start([{ ...L, ...planeOf('Front') }], 'Front'); await t.cmd('COPYBASE'); await t.click([50, 0, 5]); await t.cmd('', 1); await t.view('Right'); await t.cmd('PASTECLIP'); await t.click(await spot('Right')); e = await t.ents(); check('COPYBASE: the base point goes to the click', e.length === 2 && e[1].pts.some((x) => same(x, [0, R, U], 0.8)) && alike(look([e[0]], 'Front'), look([e[1]], 'Right')), J(e[1]));
  await t.start([L], 'Top'); await t.cmd('COPYCLIP', 1); await t.view('Right'); await t.cmd('PASTECLIP'); await t.type('70,30'); e = await t.ents(); check('typed coordinates count on the plane of the view', e.length === 2 && same(look([e[1]], 'Right').lo, [70, 30]) && e[1].pts.every((x) => near(x[0], 0)), J(e[1]));
  await t.start([{ ...L, ...planeOf('Front') }], 'Front'); await t.cmd('CUTCLIP', 1); e = await t.ents(); check('CUTCLIP takes the object away', e.length === 0); await t.view('Top'); await t.cmd('PASTECLIP'); await t.click(await spot('Top')); e = await t.ents(); check('and it is pasted flat in Top, as an ordinary flat object', e.length === 1 && !e[0].plane && same(look(e, 'Top').lo, [R, U], 0.6), J(e)); await t.type('U'); check('one undo takes the paste back', (await t.ents()).length === 0);
  // block
  await t.start([L, { type: 'circle', cx: 20, cy: 30, r: 6 }], 'Top'); await t.cmd('COPYCLIP', 1, 2); await t.view('Front'); await t.cmd('PASTEBLOCK'); const p = await spot('Front'); await t.hover(p); s = await t.shown(); await t.click(p); e = await t.ents(); const one = (l) => [{ pts: l.flatMap((x) => x.pts) }]; check('PASTEBLOCK: one block that looks the same in Front', e.length === 3 && e[2].type === 'insert' && e[2].pts.every((x) => near(x[1], 0)) && alike(look(one(e.slice(0, 2)), 'Top'), look([e[2]], 'Front'), 0.05) && s.length === 1, J(e[2]));
  // dimensions follow the copy, not the original
  await t.start([{ type: 'line', x1: 0, y1: 0, x2: 40, y2: 0 }, { type: 'dim', x1: 0, y1: 0, x2: 40, y2: 0, ox: 20, oy: 10, rot: 0, dimstyle: 'Standard', assoc: { p1: { id: 1, i: 0, at: { x: 0, y: 0 } }, p2: { id: 1, i: 1, at: { x: 40, y: 0 } } } }], 'Flat'); await t.cmd('COPYCLIP', 1, 2); await t.cmd('PASTECLIP'); await t.click(await spot('Top')); e = await t.ents(); const d = e.find((x, i) => i > 1 && x.type === 'dim'), l = e.find((x, i) => i > 1 && x.type === 'line'); check('a pasted dimension belongs to the pasted line', d && l && d.assoc && Object.values(d.assoc).every((x) => x.id === l.id), J(e.map((x) => [x.id, x.type, x.assoc])));
  await t.start([{ type: 'line', x1: 0, y1: 0, x2: 40, y2: 0 }, { type: 'dim', x1: 0, y1: 0, x2: 40, y2: 0, ox: 20, oy: 10, rot: 0, dimstyle: 'Standard', assoc: { p1: { id: 1, i: 0, at: { x: 0, y: 0 } }, p2: { id: 1, i: 1, at: { x: 40, y: 0 } } } }], 'Flat'); await t.cmd('COPYCLIP', 2); await t.cmd('PASTECLIP'); await t.click(await spot('Top')); e = await t.ents(); check('pasted without its line it is free', e.length === 3 && !e[2].assoc, J(e[2]));
  // a turned UCS
  await t.start([L], 'Flat'); await t.cmd('COPYCLIP', 1); await t.page.evaluate(() => { WebCAD.doc.ucs = { ox: 0, oy: 0, ang: Math.PI / 2 }; }); await t.cmd('PASTECLIP'); await t.click(await spot('Top')); e = await t.ents(); check('a UCS turned by 90 degrees turns the paste', e.length === 2 && near(e[1].pts[1][1] - e[1].pts[0][1], 40) && near(e[1].pts[1][0], e[1].pts[0][0]), J(e[1]));
}

(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] }), parts = { views, more }, only = process.argv[2];
  try { await Promise.all(Object.entries(parts).filter(([k]) => !only || k === only).map(([, f]) => session(b, f))); } catch (e) { check('the test ran to its end', false, e.stack); }
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
