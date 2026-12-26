// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* FILLETEDGE, CHAMFEREDGE and SWEEP with real mouse moves and clicks in the 3D view, and typed: what lights up, what is shown before
 * the click, and the exact volume and place of the result.
 * Run with: node webcad/tests/browser/solid-edges.test.js [fillet|chamfer|sweep] */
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
        WebCAD.cancelCommand(); WebCAD.selection.clear(); const K = Kernel, made = { box: () => K.prim.box(0, 0, 0, 100, 60, 40), two: () => K.prim.box(200, 0, 0, 240, 60, 40), cyl: () => K.prim.cylinder(0, 0, 0, 20, 50),
          slab: () => K.shapeOf({ brep: K.toEnt(K.extrude(K.faceOf({ type: 'pline', closed: true, pts: [[10, 0], [90, 0], [100, 10], [100, 50], [90, 60], [10, 60], [0, 50], [0, 10]].map(([x, y]) => ({ x, y })), bulges: [0, 1, 0, 1, 0, 1, 0, 1].map((k) => k * Math.tan(Math.PI / 8)) }), 20), 'Solid').brep }) };
        WebCAD.doc.ucs = o.ucs || null; WebCAD.doc.entities = [...(o.solids || []).map((k, i) => ({ ...(k === 'box' ? Features.stamp(K.toEnt(made[k](), 'Box'), { op: 'box', x: 0, y: 0, z: 0, L: 100, W: 60, H: 40 }) : K.toEnt(made[k](), 'Solid')), id: i + 1, layer: '0' })), ...ents.map((e, i) => ({ id: 10 + i, layer: '0', ...e }))];
        WebCAD.doc.nextId = 50; document.querySelector('#cmdHistory').textContent = ''; View3D.setStyle(o.flat ? '2D Wireframe' : 'Shaded with edges'); View3D.setView(o.flat ? 'Top' : o.view || 'SW Isometric');
      }, [ents, o]);
      await settled(); await page.evaluate(() => WebCAD.submit('ZE')); await settled(); await page.evaluate((c) => { WebCAD.submit('Z'); WebCAD.submit('0.6x'); WebCAD.submit(c); }, cmd); await settled(); await quiet();
    },
    pick: async (...ids) => { await page.evaluate((ids) => { ids.forEach((i) => WebCAD.selection.add(i)); WebCAD.submit(''); }, ids); await quiet(); },
    at: (p) => page.evaluate((p) => { const r = document.getElementById('cv3d').getBoundingClientRect(), q = View3D.toScreen(p); return [r.left + q[0], r.top + q[1]]; }, p),
    hover: async (p) => { const a = await t.at(p); await page.mouse.move(a[0] - 3, a[1] + 1); await page.mouse.move(a[0], a[1]); await quiet(); },
    click: async (p, ctrl) => { if (ctrl) await page.keyboard.down('Control'); if (p) await t.hover(p); await page.mouse.down(); await page.mouse.up(); if (ctrl) await page.keyboard.up('Control'); await quiet(); },
    type: async (...v) => { for (const x of v) { if (x) await page.keyboard.type(x); await page.keyboard.press('Enter'); await page.waitForTimeout(80); } await quiet(); },
    shot: (n) => page.screenshot({ path: path.join(os.tmpdir(), `solid-edges-${n}.png`), clip: { x: 0, y: 230, width: 1220, height: 560 } }),
    prompt: () => page.evaluate(() => (WebCAD._int.req() || {}).prompt || ''), log: () => page.evaluate(() => document.querySelector('#cmdHistory').textContent),
    all: () => page.evaluate(() => WebCAD.doc.entities.map((e) => { if (e.type !== 'solid') return e; const v = Solid3D.world(e).v, b = [0, 1, 2].map((k) => { let a = Infinity, z = -Infinity; for (let i = k; i < v.length; i += 3) { a = Math.min(a, v[i]); z = Math.max(z, v[i]); } return [a, z]; }), s = e.brep ? Kernel.shapeOf(e) : null, m = s && Kernel.massProps(s); return { id: e.id, type: 'solid', surface: !!e.surface, vol: m ? m.volume : 0, area: m ? m.area : 0, ok: !!s && Kernel.isValid(s), box: b, feat: e.feat && e.feat.op }; })),
    shown: () => page.evaluate(() => (window.__pv || []).map((e) => { let v = null; if (e.type === 'solid') v = Solid3D.world(e).v; else if (e.v) v = e.v; return { type: e.type, color: e.color, n: (e.polys || []).length, result: !!e._pvResult, box: v && v.length ? [0, 1, 2].map((k) => { let a = Infinity, z = -Infinity; for (let i = k; i < v.length; i += 3) { a = Math.min(a, v[i]); z = Math.max(z, v[i]); } return [a, z]; }) : null }; })),
  };
  await work(t); await page.close();
}

const HOVER = 0x34d1ff, PICKED = 0xff8c1a, BAD = 0xff5a5a, F = (r, l) => (1 - PI / 4) * r * r * l, F2 = (r) => r ** 3 * (5 / 3 - PI / 2);      // what a rounding of radius r takes off a straight edge; the correction where a closed outline turns
const result = (s) => s.filter((e) => e.result), solids = (s) => s.filter((e) => e.type === 'solid'), lit = (s, c) => s.filter((e) => e.type === 'hl3d' && e.color === c).reduce((n, e) => n + e.n, 0);

async function fillet(t) {
  const vol = async (n, want, tol = 0.5) => { const s = solids(await t.all()); check(n, s.length === 1 && s[0].ok && near(s[0].vol, want, tol), `${J(s)} want ${want} ${await t.log()}`); return s[0]; };
  // the front view of the box from the south west shows the faces x = 0, y = 0 and z = 40
  await t.start('FILLETEDGE', [], { solids: ['box'] }); await t.hover([50, 0, 40]); let s = await t.shown(); check('the edge under the pointer is lit', lit(s, HOVER) === 1 && !lit(s, PICKED), J(s));
  await t.click(); s = await t.shown(); check('a chosen edge is lit and its result is shown at once', lit(s, PICKED) === 1 && result(s).length === 1, J(s)); check('the prompt counts it', /1 selected/.test(await t.prompt()), await t.prompt());
  await t.click([50, 0, 40]); s = await t.shown(); check('a second click leaves it out again', !lit(s, PICKED) && !result(s).length, J(s));
  await t.type('U'); s = await t.shown(); check('Undo brings it back', lit(s, PICKED) === 1, J(s));
  await t.type('R'); await t.page.keyboard.type('5'); await t.page.waitForTimeout(300); await t.quiet(); await t.shot('fillet-typed'); await t.type('', '', ''); let r = await vol('radius 5 on one edge', BOX - F(5, 100)); check('the step is recorded', r && r.feat === 'fillet', J(r));
  await t.page.evaluate(() => WebCAD.submit('U')); await t.page.waitForTimeout(200); await vol('one undo', BOX);
  // the radius shown by the pointer
  await t.start('FILLETEDGE', [], { solids: ['box'] }); await t.click([50, 0, 40]); await t.type('R'); await t.hover([50, 0, 28]); s = await t.shown(); const tip = await t.page.evaluate(() => document.querySelector('#tooltip').textContent); check('the pointer shows a radius, and its result', result(s).length === 1 && /radius <.*>.*\d/.test(tip), `${tip} ${J(s)}`); const px = +tip.trim().split(/\s+/).pop(); await t.click(); await t.type('', ''); await vol('a click takes that radius', BOX - F(px, 100)); check('it is about as far as the pointer was from the edge', px > 6 && px < 13, String(px));
  // typed at once, corner of three edges
  await t.start('FILLETEDGE', [], { solids: ['box'] }); await t.type('4'); for (const p of [[50, 0, 40], [0, 30, 40], [0, 0, 20]]) await t.click(p); s = await t.shown(); await t.shot('fillet-corner'); check('three edges at a corner', lit(s, PICKED) === 3 && result(s).length === 1, J(s)); await t.type('', ''); r = 4; await vol('a rounded corner', BOX - F(r, 100 - r) - F(r, 60 - r) - F(r, 40 - r) - (r ** 3 - PI / 6 * r ** 3), 0.5);
  // hidden edges
  await t.start('FILLETEDGE', [], { solids: ['box'] }); await t.hover([100, 60, 20]); s = await t.shown(); check('an edge behind the solid does not light up', !lit(s, HOVER), J(s)); await t.page.evaluate(() => View3D.setStyle('Wireframe')); await t.settled(); await t.hover([100, 60, 20]); s = await t.shown(); check('in the wireframe style it does', lit(s, HOVER) === 1, J(s));
  // smooth chains
  await t.start('FILLETEDGE', [], { solids: ['slab'] }); await t.hover([50, 0, 20]); s = await t.shown(); check('all edges that run on smoothly light up together', lit(s, HOVER) === 8, J(s)); await t.type('3'); await t.click([50, 0, 20]); await t.type('', ''); await vol('and are rounded together', (6000 - F(10, 4)) * 20 - F(3, 240 + 20 * PI) + PI * F2(3)); check('all eight of them', /8 edge/.test(await t.log()), await t.log());
  await t.start('FILLETEDGE', [], { solids: ['slab'] }); await t.hover([0.2, 10, 10]); s = await t.shown(); check('a joint that is smooth already is not offered', !lit(s, HOVER), J(s));
  // loop
  await t.start('FILLETEDGE', [], { solids: ['box'] }); await t.type('2', 'L'); await t.hover([50, 0.8, 40]); s = await t.shown(); check('Loop: the edges round the face under the pointer light up', lit(s, HOVER) === 4, J(s)); await t.click(); check('there are two faces to choose from', /Accept\/Next/.test(await t.prompt()), await t.prompt()); await t.type('N'); s = await t.shown(); check('Next: the other face', lit(s, HOVER) === 4, J(s)); await t.type('N', ''); await t.type('', ''); await vol('the top is rounded all round', BOX - F(2, 320) + 4 * F2(2));
  // too large
  await t.start('FILLETEDGE', [], { solids: ['box'] }); await t.type('70'); await t.click([50, 0, 40]); s = await t.shown(); check('a radius that does not fit: the edge turns red', lit(s, BAD) === 1 && !result(s).length, J(s)); await t.type(''); const L = await t.log(), max = parseFloat((/largest that fits is ([\d.]+)/.exec(L) || [])[1]); check('it is refused with the largest that fits, and asked again', max > 39 && max <= 40 && /radius/.test(await t.prompt()), `${L} ${await t.prompt()}`); await t.type('', ''); await vol('Enter takes the largest one', BOX - F(max, 100), 1);
  // a round rim, a seam, two solids, a locked layer, typed points
  await t.start('FILLETEDGE', [], { solids: ['cyl'] }); await t.type('3'); await t.click([-14.142, -14.142, 50]); await t.type('', ''); await vol('the rim of a cylinder', PI * 400 * 50 - F(3, 40 * PI) + PI * F2(3));
  await t.start('FILLETEDGE', [], { solids: ['box', 'two'] }); await t.type('5'); await t.click([50, 0, 40]); await t.click([220, 0, 40]); await t.type('', ''); r = solids(await t.all()); check('edges of two solids at once', r.length === 2 && near(r[0].vol, BOX - F(5, 100)) && near(r[1].vol, 96000 - F(5, 40)), J(r)); await t.page.evaluate(() => WebCAD.submit('U')); await t.page.waitForTimeout(200); r = solids(await t.all()); check('one undo for both', near(r[0].vol, BOX) && near(r[1].vol, 96000), J(r));
  await t.start('ID', [], { solids: ['box'] }); await t.page.evaluate(() => { WebCAD.cancelCommand(); WebCAD.doc.layers[0].locked = true; WebCAD.submit('FILLETEDGE'); }); check('a solid on a locked layer is left alone', /locked layers/.test(await t.log()) && !(await t.prompt()), await t.log()); await t.page.evaluate(() => { WebCAD.doc.layers[0].locked = false; });
  await t.start('FILLETEDGE', [], { solids: ['box'] }); await t.type('R', '5', '50,0,40', '100,60,20', '', ''); await vol('typed points', BOX - F(5, 140)); await t.start('FILLETEDGE', [], { solids: ['box'], flat: true }); await t.type('5'); await t.hover([50, 0, 0]); await t.type('50,0', '', ''); await vol('in the 2D view the highest edge at the point is taken', BOX - F(5, 100));
  await t.start('FILLETEDGE', [], { solids: ['box'] }); await t.click([50, 0, 40]); await t.page.keyboard.press('Escape'); await t.quiet(); s = await t.page.evaluate(() => [WebCAD.api.previewHide, !!WebCAD.api.preview]); check('Esc leaves nothing behind', !s[0] && !s[1], J(s)); await vol('and changes nothing', BOX);
}

async function chamfer(t) {
  const vol = async (n, want, box, tol = 0.5) => { const s = solids(await t.all()); check(n, s.length === 1 && s[0].ok && near(s[0].vol, want, tol) && (!box || boxIs(s[0].box, box)), `${J(s)} want ${want} ${await t.log()}`); return s[0]; };
  await t.start('CHAMFEREDGE', [], { solids: ['box'] }); await t.type('D', '6', ''); await t.click([50, 0, 40]); let s = await t.shown(); check('one distance: the second one is the same', lit(s, PICKED) === 1 && result(s).length === 1 && /Distance/.test(await t.prompt()), `${J(s)} ${await t.prompt()}`); await t.type('', ''); let r = await vol('6 x 6', BOX - 18 * 100); check('the step is recorded', r && r.feat === 'chamfer', J(r));
  // two distances: the first one on the face that was pointed at, the top here
  const cutAt = () => t.page.evaluate(() => { const v = Solid3D.world(WebCAD.doc.entities[0]).v; let top = Infinity, front = -Infinity; for (let i = 0; i < v.length; i += 3) { if (Math.abs(v[i + 2] - 40) < 1e-4) top = Math.min(top, v[i + 1]); if (Math.abs(v[i + 1]) < 1e-4) front = Math.max(front, v[i + 2]); } return [+top.toFixed(3), +front.toFixed(3)]; });
  await t.start('CHAMFEREDGE', [], { solids: ['box'] }); await t.type('D', '10', '4'); await t.hover([50, 0.8, 40]); s = await t.shown(); check('two distances: the face of the first one is tinted', s.some((e) => e.type === 'tint3d') && lit(s, HOVER) === 1, J(s)); await t.shot('chamfer-side'); await t.click(); await t.type('', ''); await vol('10 x 4', BOX - 20 * 100); check('10 on the top, 4 on the front', J(await cutAt()) === '[10,36]', J(await cutAt()));
  await t.start('CHAMFEREDGE', [], { solids: ['box'] }); await t.type('D', '10', '4'); await t.click([50, 0, 39.2]); await t.type(''); s = await t.shown(); check('the result is shown before Enter', result(s).length === 1 && /Distance\/Flip/.test(await t.prompt()), `${J(s)} ${await t.prompt()}`); await t.type(''); check('pointed at the front: 10 on the front, 4 on the top', J(await cutAt()) === '[4,30]', J(await cutAt()));
  await t.start('CHAMFEREDGE', [], { solids: ['box'] }); await t.type('D', '10', '4'); await t.click([50, 0, 39.2]); await t.type('', 'F', ''); check('Flip changes the sides', J(await cutAt()) === '[10,36]', J(await cutAt()));
  // the loop round a face with two distances
  await t.start('CHAMFEREDGE', [], { solids: ['box'] }); await t.type('D', '5', '2', 'L'); await t.click([50, 0.8, 40]); await t.type('', '', ''); await vol('the loop round the top: 5 on the top, 2 down the sides', BOX - 12000 + (6000 + 4 * 95 * 55 + 90 * 50) / 3, [[0, 100], [0, 60], [0, 40]]); check('on every side of it', J(await cutAt()) === '[5,38]', J(await cutAt()));
  await t.start('CHAMFEREDGE', [], { solids: ['box'] }); await t.type('45'); await t.click([50, 0, 40]); await t.type(''); const L = await t.log(); check('too large: refused with the largest that fits', /largest that fits is (39|40)/.test(L), L); await t.type('10', '', ''); await vol('then a smaller one', BOX - 50 * 100);
}

const R = (w, h, x = 0, y = 0) => ({ type: 'pline', closed: true, pts: [[x - w / 2, y - h / 2], [x + w / 2, y - h / 2], [x + w / 2, y + h / 2], [x - w / 2, y + h / 2]].map(([x, y]) => ({ x, y })), bulges: [0, 0, 0, 0] }), PL = (pts, closed = false) => ({ type: 'pline', closed, pts: pts.map(([x, y]) => ({ x, y })), bulges: pts.map(() => 0) }), P3 = (...pts) => ({ type: 'poly3d', pts: pts.map(([x, y, z]) => ({ x, y, z })) });
const sweeper = (t) => {
  const vol = async (n, want, box, tol = 0.5) => { const s = solids(await t.all()); check(n, s.length === 1 && s[0].ok && near(s[0].vol, want, tol) && (!box || boxIs(s[0].box, box)), `${J(s)} want ${want} ${J(box)} ${await t.log()}`); return s[0]; };
  return { vol, path: async (p) => { await t.click(p); await t.quiet(); } };
};
async function sweep(t) {
  const { vol, path: along } = sweeper(t); let s, r;
  // a rectangle drawn flat beside a flat path with a corner: it stands up at the end that was pointed at, its upper side up
  const L = PL([[0, 0], [100, 0], [100, 80]]);
  await t.start('SWEEP', [R(20, 10, -60, 40), L]); await t.pick(10); check('after the profile it asks for the path', /Select sweep path/.test(await t.prompt()), await t.prompt());
  await t.hover([30, 0, 0]); s = await t.shown(); check('the path under the pointer lights up and the body is shown before the click', lit(s, HOVER) === 1 && result(s).length === 1 && boxIs(result(s)[0].box, [[0, 110], [-10, 80], [-5, 5]]), J(s)); await t.shot('sweep-hover');
  await along(); r = await vol('along an L: mitred at the corner', 200 * 180, [[0, 110], [-10, 80], [-5, 5]]); check('it is a recorded step', r && r.feat === 'sweep', J(r)); check('profile and path are used up', (await t.all()).length === 1);
  await t.page.evaluate(() => WebCAD.submit('U')); await t.page.waitForTimeout(200); r = await t.all(); check('one Undo brings both back', r.length === 2 && !solids(r).length, J(r));
  // a profile square to the path, the path starting inside it: it stays where it is
  await t.start('SWEEP', [R(20, 10, 5, 2), P3([0, 0, 0], [0, 0, 60])]); await t.pick(10); await along([0, 0, 50]); await vol('a path that starts inside the profile: it stays in place', 200 * 60, [[-5, 15], [-3, 7], [0, 60]]);
  await t.start('SWEEP', [R(20, 10, 50, 2), P3([0, 0, 0], [0, 0, 60])]); await t.pick(10); await along([0, 0, 50]); await vol('one that stands elsewhere: its middle goes to the nearer end of the path', 200 * 60, [[-10, 10], [-5, 5], [0, 60]]);
  // round and closed paths
  await t.start('SWEEP', [{ type: 'circle', cx: -90, cy: 0, r: 4 }, { type: 'circle', cx: 0, cy: 0, r: 40 }]); await t.pick(10); await along([0, -40, 0]); await vol('round a circle', 16 * PI * 80 * PI, [[-44, 44], [-44, 44], [-4, 4]]);
  await t.start('SWEEP', [R(6, 6, -60, 0), PL([[0, 0], [100, 0], [100, 80], [0, 80]], true)]); await t.pick(10); await along([50, 0, 0]); await vol('a closed frame', 36 * 360, [[-3, 103], [-3, 83], [-3, 3]]);
  // a spring
  const H = { type: 'helix', cx: 0, cy: 0, r1: 30, r2: 30, h: 60, turns: 3, a0: 0, ccw: true }, len = Math.hypot(60, 180 * PI); await t.start('SWEEP', [{ type: 'circle', cx: -80, cy: 0, r: 4 }, H]); await t.pick(10); await along([30 * Math.cos(-PI / 2), -30, 15]); r = await vol('a spring', 16 * PI * len, null, 16 * PI * len * 0.003); check('the helix is kept', (await t.all()).some((e) => e.type === 'helix'));
  // spline and arc
  await t.start('SWEEP', [{ type: 'circle', cx: -80, cy: 0, r: 4 }, { type: 'arc', cx: 0, cy: 0, r: 50, a1: 0, a2: PI / 2 }]); await t.pick(10); await along([50 * Math.cos(PI / 4), 50 * Math.sin(PI / 4), 0]); await vol('along an arc', 16 * PI * 25 * PI);
  // holes: a ring drawn as two circles, a face of a solid, an edge as the path
  await t.start('SWEEP', [{ type: 'circle', cx: -80, cy: 0, r: 10, sk: 5 }, { type: 'circle', cx: -80, cy: 0, r: 6, sk: 5 }, L]); await t.pick(10, 11); await along([30, 0, 0]); r = await vol('a pipe from two circles of one sketch', 64 * PI * 180, [[0, 110], [-10, 80], [-10, 10]]); check('also as a step', r && r.feat === 'sweep', J(r));
  await t.start('SWEEP', [R(10, 10, -60, 0)], { solids: ['box'] }); await t.pick(10); await t.hover([50, 0, 40]); s = await t.shown(); check('an edge of a solid lights up as a path', lit(s, HOVER) === 1 && result(s).length === 1, J(s)); await along(); r = solids(await t.all()); check('and can be used', r.length === 2 && near(r[1].vol, 10000) && boxIs(r[1].box, [[0, 100], [-5, 5], [35, 45]]) && near(r[0].vol, BOX), J(r));
}
async function sweep2(t) {
  const { vol, path: along } = sweeper(t), Z = P3([0, 0, 0], [0, 0, 60]), L = PL([[0, 0], [100, 0], [100, 80]]); let s, r;
  // scale and twist
  await t.start('SWEEP', [R(20, 10), Z]); await t.pick(10); await t.hover([0, 0, 50]); await t.type('S'); await t.page.keyboard.type('0.5'); await t.quiet(); s = await t.shown(); check('the scale shows while it is typed', result(s).length === 1, J(s)); await t.type(''); await along([0, 0, 50]); r = await vol('scaled to a half along a line', 200 * 60 * (1 + 0.5 + 0.25) / 3, [[-10, 10], [-5, 5], [0, 60]]);
  await t.page.evaluate(() => { const e = WebCAD.doc.entities[0], n = Features.list ? Features.list(e) : null; window.__n = n; });
  await t.start('SWEEP', [R(20, 10), Z]); await t.pick(10); await t.type('T', '90'); await along([0, 0, 50]); await t.shot('sweep-twist'); r = await vol('twisted by a quarter turn', 200 * 60, null, 1); check('exact, and a step', r && r.feat === 'sweep', J(r));
  await t.start('SWEEP', [R(10, 10, -60, 0), L]); await t.pick(10); await t.type('S', '2'); await along([30, 0, 0]); await vol('scaled through a corner', 100 * 180 * (1 + 2 + 4) / 3, null, 400);
  await t.start('SWEEP', [R(10, 10, -60, 0), L]); await t.pick(10); await t.type('T', '90'); await along([30, 0, 0]); r = solids(await t.all()); check('twisted through a corner: a solid all the same', r.length === 1 && r[0].type === 'solid', `${J(r)} ${await t.log()}`);
  await t.start('SWEEP', [R(10, 10, -60, 0), { type: 'circle', cx: 0, cy: 0, r: 40 }]); await t.pick(10); await t.type('S', '2'); await along([0, -40, 0]); check('a closed path cannot be scaled: said, and asked again', /two ends/.test(await t.log()) && /Select sweep path/.test(await t.prompt()), await t.log()); await t.type('S', '1'); await along([0, -40, 0]); await vol('then without the scale', 100 * 80 * PI);
  // base point, turn at the start, no alignment
  await t.start('SWEEP', [R(20, 10, -60, 0), Z]); await t.pick(10); await t.type('B', '-70,-5'); await along([0, 0, 50]); await vol('the base point is what follows the path', 200 * 60, [[0, 20], [0, 10], [0, 60]]);
  await t.start('SWEEP', [R(20, 10, -60, 0), Z]); await t.pick(10); await t.type('R', '90'); await along([0, 0, 50]); await vol('turned at the start', 200 * 60, [[-5, 5], [-10, 10], [0, 60]]);
  await t.start('SWEEP', [R(20, 10), P3([0, 0, 0], [30, 0, 60])]); await t.pick(10); await t.type('A', 'N'); await along([25, 0, 50]); await vol('not aligned: the profile keeps its position', 200 * 60, [[-10, 40], [-5, 5], [0, 60]]);
  // open curves
  await t.start('SWEEP', [{ type: 'line', x1: -80, y1: 0, x2: -60, y2: 0 }, L]); await t.pick(10); await along([30, 0, 0]); r = solids(await t.all()); check('an open curve becomes a surface', r.length === 1 && r[0].surface && near(r[0].area || 20 * 180, 20 * 180), `${J(r)} ${await t.log()}`);
  // refused with a reason
  await t.start('SWEEP', [{ type: 'circle', cx: -80, cy: 0, r: 20 }, { type: 'circle', cx: 0, cy: 0, r: 15 }]); await t.pick(10); await t.hover([0, -15, 0]); s = await t.shown(); check('a path that is too tight turns red', lit(s, BAD) === 1 && !result(s).length, J(s)); await along(); check('and is refused with the reason', /more sharply than the profile is wide/.test(await t.log()) && !solids(await t.all()).length, await t.log()); await t.click([-80, -20, 0]); check('the profile itself is no path', /That is the profile/.test(await t.log()), await t.log());
  // a flat drawing, and EXTRUDE along a path
  await t.start('SWEEP', [R(10, 10, -60, 0), L], { flat: true }); await t.pick(10); const at = await t.page.evaluate(() => { const r = document.getElementById('cv').getBoundingClientRect(), q = WebCAD._int.w2s({ x: 100, y: 70 }); return [r.left + q.x, r.top + q.y]; }); await t.page.mouse.move(at[0] - 3, at[1]); await t.page.mouse.move(...at); await t.quiet(); await t.page.mouse.down(); await t.page.mouse.up(); await t.quiet(); await vol('in the flat 2D view too, from the nearer end', 100 * 180, [[0, 105], [-5, 80], [-5, 5]]);
  await t.start('EXTRUDE', [R(20, 10, -60, 40), L]); await t.pick(10); await t.type('P'); await along([30, 0, 0]); await vol('EXTRUDE Path does the same', 200 * 180, [[0, 110], [-10, 80], [-5, 5]]);
}
async function sweep3(t) {
  const { vol, path: along } = sweeper(t), Z = P3([0, 0, 0], [0, 0, 60]), L = PL([[0, 0], [100, 0], [100, 80]]); let r;
  // the step can be edited
  await t.start('SWEEP', [R(20, 10), Z]); await t.pick(10); await along([0, 0, 50]); r = await t.page.evaluate(() => { const e = WebCAD.doc.entities[0], n = Features.setParam(Features.setParam(e.feat, [], 'scale', 0.5), [], 'twist', 0), s = Features.build(n), m = Features.setParam(e.feat, [], 'twist', 180), q = Features.build(m); return [Kernel.massProps(s).volume, Kernel.massProps(q).volume, Kernel.isValid(q), JSON.stringify(e.feat).length]; }); check('the scale and the twist of the step can be changed later', near(r[0], 200 * 60 * 1.75 / 3) && near(r[1], 12000) && r[2], J(r));
  await t.start('SWEEP', [R(20, 10, -60, 40), L]); await t.pick(10); await along([100, 75, 0]); r = await vol('from the other end', 200 * 180, [[0, 110], [-10, 80], [-5, 5]]); check('the step keeps that', await t.page.evaluate(() => { const e = WebCAD.doc.entities[0], m = Kernel.massProps(Features.build(e.feat)); return e.feat.flip && Math.abs(m.volume - 36000) < 1; }));
  // other paths: spline, part of an ellipse, corners in space, lines and arcs
  await t.start('SWEEP', [{ type: 'circle', cx: -80, cy: 0, r: 4 }, { type: 'spline', pts: [[0, 0], [40, 30], [80, -10], [120, 20]].map(([x, y]) => ({ x, y })) }]);
  const q = await t.page.evaluate(() => { const e = WebCAD.doc.entities[1], p = Solid3D.pathOf(e).pts; let l = 0; for (let i = 1; i < p.length; i++) l += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); return { p: p[p.length >> 1], l }; }); await t.pick(10); await along(q.p); await vol('along a spline', 16 * PI * q.l, null, 16 * PI * q.l * 0.003);
  await t.start('SWEEP', [R(8, 8, -60, 0), P3([0, 0, 0], [60, 0, 0], [60, 50, 0], [60, 50, 40])]); await t.pick(10); await along([30, 0, 0]); await vol('corners in space', 64 * 150);
  await t.start('SWEEP', [R(8, 8, -60, 0), { type: 'pline', closed: false, pts: [[0, 0], [60, 0], [80, 20], [80, 70]].map(([x, y]) => ({ x, y })), bulges: [0, Math.tan(PI / 8), 0, 0] }]); await t.pick(10); await along([30, 0, 0]); await vol('lines and an arc', 64 * (110 + 10 * PI));
  // a region with a hole, a curved profile, a face of a solid
  const ring = (r) => Array.from({ length: 4 }, (_, i) => ({ x: -60 + r * Math.cos(i * PI / 2 + PI / 4), y: r * Math.sin(i * PI / 2 + PI / 4) }));
  await t.start('SWEEP', [{ type: 'region', loops: [ring(10 * Math.SQRT2), ring(5 * Math.SQRT2)] }, L]); await t.pick(10); await along([30, 0, 0]); await vol('a region with a hole', 300 * 180, [[0, 110], [-10, 80], [-10, 10]]);
  await t.start('SWEEP', [P3([100, 30, 20], [160, 30, 20])], { solids: ['box'], view: 'SE Isometric' }); await t.click([100, 30, 12], true); await t.type(''); await along([140, 30, 20]); r = solids(await t.all()); check('a face of a solid, which stays', r.length === 2 && near(r[1].vol, 2400 * 60) && boxIs(r[1].box, [[100, 160], [0, 60], [0, 40]]), `${J(r)} ${await t.log()}`);
  // two profiles at once keep their places to each other; a plane of its own
  await t.start('SWEEP', [R(10, 10, -60, 0), R(10, 10, -40, 0), Z]); await t.pick(10, 11); await along([0, 0, 50]); r = solids(await t.all()); check('two profiles keep their distance', r.length === 2 && r.every((e) => near(e.vol, 6000)) && near(Math.abs(r[0].box[0][0] - r[1].box[0][0]), 20), J(r));
  await t.start('SWEEP', [{ ...R(10, 6), plane: { o: { x: 0, y: 0, z: 0 }, x: { x: 0, y: 1, z: 0 }, y: { x: 0, y: 0, z: 1 } } }, L]); await t.pick(10); await along([30, 0, 0]); await vol('a profile drawn on an upright plane at the start of the path', 60 * 180, [[0, 105], [-5, 80], [-3, 3]]);
  await t.start('SWEEP', [{ type: 'arc', cx: -80, cy: 0, r: 10, a1: 0, a2: PI }, Z]); await t.pick(10); await along([0, 0, 50]); r = solids(await t.all()); check('an arc becomes a curved surface', r.length === 1 && r[0].surface && near(r[0].area, 600 * PI), `${J(r)} ${await t.log()}`);
}

(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] }), parts = { fillet, chamfer, sweep, sweep2, sweep3 }, only = process.argv[2];
  try { await Promise.all(Object.entries(parts).filter(([k]) => !only || k === only).map(([, f]) => session(b, f))); } catch (e) { check('the test ran to its end', false, e.stack); }
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
