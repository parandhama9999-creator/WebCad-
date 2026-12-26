// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* SWEEP with real mouse moves and clicks: placing the profile, corners, scale and twist, holes, surfaces, refusals, and the recorded step.
 * Run with: node webcad/tests/browser/sweep.test.js [sweep|sweep2|sweep3] */
'use strict';
const { run, check, near, boxIs, J, PI, BOX, HOVER, BAD, result, solids, lit } = require('./solid-tools.js');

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

run({ sweep, sweep2, sweep3 });
