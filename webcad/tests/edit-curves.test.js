// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* TRIM, EXTEND, BREAK, FILLET, CHAMFER and AREA on every kind of curve: what stays keeps its kind, its arcs and its
   shape, roundings touch both objects, and areas agree with the formula. Run with: node webcad/tests/edit-curves.test.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
global.window = global;
for (const rel of ['geometry.js', 'mtext.js', 'entities.js', 'commands.js']) { const full = path.join(__dirname, '..', 'js', rel); vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: full }); }
let pass = 0, bad = 0;
const ok = (c, m, got) => { if (c) { pass++; return; } bad++; console.log('FAIL', m, got === undefined ? '' : JSON.stringify(got)); };
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t * Math.max(1, Math.abs(b)), P = (x, y) => ({ x, y }), K = (o) => ({ option: o }), pick = (id, x, y) => ({ id, pt: P(x, y) });
const L = (id, x1, y1, x2, y2) => ({ id, type: 'line', layer: '0', x1, y1, x2, y2 }), C = (id, cx, cy, r) => ({ id, type: 'circle', layer: '0', cx, cy, r }), A = (id, cx, cy, r, a1, a2) => ({ id, type: 'arc', layer: '0', cx, cy, r, a1: G.rad(a1), a2: G.rad(a2) }), PL = (id, pts, closed, bulges) => ({ id, type: 'pline', layer: '0', closed: !!closed, pts: pts.map((p) => P(...p)), ...(bulges ? { bulges } : {}) });
function run(cmd, init, answers, S = {}) {
  let next = 1000; const ents = init.map((e) => JSON.parse(JSON.stringify(e))), at = (id) => ents.findIndex((x) => x.id === id), logs = [], prompts = [];
  const api = { S: { filletRadius: 0, chamferDist: 5, ...S }, highlight: [], visibleEntities: () => ents, get: (id) => { const e = ents[at(id)]; return e ? JSON.parse(JSON.stringify(e)) : null; }, editable: () => true, pickAt: () => null, remove: (id) => ents.splice(at(id), 1), add: (e) => { const n = { ...e, id: next++ }; ents.push(n); return n; }, replace: (id, e) => { ents[at(id)] = { ...e, id }; }, log: (m) => logs.push(m) };
  const gen = Commands.defs[cmd][0](api); let r = gen.next(), i = 0;
  while (!r.done && i < answers.length) { prompts.push(r.value.prompt); r = gen.next(answers[i++]); } if (!r.done) gen.return();
  return { ents, logs, prompts, api, id: (id) => ents[at(id)], of: (t) => ents.filter((e) => e.type === t), made: () => ents.filter((e) => e.id >= 1000) };
}
const poly = (e) => (e.type === 'spline' ? Ent.splinePts(e) : Ent.tessAll ? Ent.prims(e).flatMap((p) => Ent.tessAll(p).flat()) : []), box = (e) => { const b = Ent.bbox(e); return [b.x1, b.y1, b.x2, b.y2].map((v) => +v.toFixed(6)); };

/* ---- TRIM */
{ // a slot: two lines and two half circles, cut by two verticals
  const slot = PL(1, [[0, 0], [40, 0], [40, 20], [0, 20]], true, [0, 1, 0, 1]);
  let h = run('TRIM', [slot, L(8, 10, -9, 10, 29), L(9, 30, -9, 30, 29)], [null, pick(1, 50, 10), null]), e = h.made()[0];
  ok(h.made().length === 1 && e.type === 'pline' && !e.closed && near(Ent.length(e), 60 + Math.PI * 10) && e.bulges.filter((b) => b).length === 1, 'TRIM: the round end of a slot goes, the rest stays one polyline with its other arc', e);
  h = run('TRIM', [slot, L(9, 45, -9, 45, 29)], [null, pick(1, 50, 10), null]); e = h.made()[0];
  const ang = 2 * Math.acos(5 / 10); ok(near(Ent.length(e), 80 + 2 * Math.PI * 10 - 10 * ang) && e.pts.some((p) => near(p.x, 45) && near(p.y, 10 + Math.sqrt(75))), 'TRIM: an arc of a polyline is cut inside, exactly on the edge', [e, Ent.length(e)]);
  h = run('TRIM', [PL(1, [[0, 0], [10, 0], [10, 10], [30, 10]]), L(9, 5, -5, 5, 5), L(8, 20, 5, 20, 15)], [null, pick(1, 10, 5), null]);
  ok(JSON.stringify(h.made().map((q) => q.pts.map((p) => [p.x, p.y]))) === '[[[0,0],[5,0]],[[20,10],[30,10]]]', 'TRIM: an open polyline is cut between two edges, round its corners', h.made());
  h = run('TRIM', [{ id: 1, type: 'ellipse', cx: 0, cy: 0, ra: 20, rb: 10, rot: 0.3 }, L(9, -40, 0, 40, 0)], [null, pick(1, -10 * Math.sin(0.3), 10 * Math.cos(0.3)), null]); e = h.made()[0];
  const c = { ...e, a1: undefined, a2: undefined }, ends = [e.a1, e.a2].map((a) => P(20 * Math.cos(a) * Math.cos(0.3) - 10 * Math.sin(a) * Math.sin(0.3), 20 * Math.cos(a) * Math.sin(0.3) + 10 * Math.sin(a) * Math.cos(0.3)));
  ok(e.type === 'ellipse' && c.ra === 20 && ends.every((p) => Math.abs(p.y) < 1e-9) && near(G.normAng(e.a2 - e.a1), Math.PI), 'TRIM: half an ellipse stays an ellipse, its ends exactly on the edge', [e, ends]);
  const wave = { id: 1, type: 'spline', pts: [[0, 0], [10, 8], [20, 0], [30, -8], [40, 0], [50, 8], [60, 0]].map((p) => P(...p)) };
  h = run('TRIM', [wave, L(9, 14, -20, 14, 20), L(8, 33, -20, 33, 20)], [null, pick(1, 20, 0), null]); const two = h.made(), old = Ent.splinePts(wave);
  const off = Math.max(...two.flatMap((q) => Ent.splinePts(q)).map((p) => Math.min(...old.slice(1).map((b, i) => G.distPtSeg(p, old[i], b)))));
  ok(two.length === 2 && two.every((q) => q.type === 'spline') && near(two[0].pts.at(-1).x, 14) && near(two[1].pts[0].x, 33) && off < 0.03, 'TRIM: a spline stays a spline and runs where it ran', [two.map((q) => q.pts.length), off]);
  h = run('TRIM', [wave], [null, pick(1, 20, 0), null]); ok(!h.ents.length, 'TRIM: what nothing crosses goes whole');
}
/* ---- EXTEND */
{
  let h = run('EXTEND', [PL(1, [[0, 0], [0, 10], [20, 10]]), L(9, 50, 0, 50, 40)], [null, pick(1, 18, 10), null]); ok(JSON.stringify(h.id(1).pts.at(-1)) === '{"x":50,"y":10}' && h.id(1).pts.length === 3, 'EXTEND: the end of a polyline', h.id(1));
  h = run('EXTEND', [PL(1, [[0, 0], [10, 10]], false, [Math.tan(Math.PI / 8)]), L(9, -20, 5, 20, 5)], [[9], pick(1, 10, 10), null]);
  h = run('EXTEND', [PL(1, [[0, 0], [10, 10]], false, [Math.tan(Math.PI / 8)]), L(9, 0, 15, 20, 15)], [null, pick(1, 9.9, 9), null]); const e = h.id(1), arc = Ent.bulgeArc(e.pts[0], e.pts[1], e.bulges[0]);
  ok(near(arc.r, 10) && near(arc.c.x, 0) && near(arc.c.y, 10) && near(e.pts[1].y, 15) && near(e.pts[1].x, Math.sqrt(75)), 'EXTEND: a polyline that ends in an arc goes on along its circle', [e, arc]);
  h = run('EXTEND', [{ id: 1, type: 'ellipse', cx: 0, cy: 0, ra: 20, rb: 10, rot: 0, a1: 0, a2: Math.PI / 2 }, L(9, -30, 5, 0, 5)], [null, pick(1, 1, 10), null]); ok(near(h.id(1).a2, Math.PI - Math.asin(0.5)), 'EXTEND: an elliptical arc', h.id(1));
}
/* ---- BREAK */
{
  let h = run('BREAK', [PL(1, [[0, 0], [40, 0], [40, 20], [0, 20]], false, [0, 1, 0])], [pick(1, 10, 0), P(30, 0)]);
  ok(h.made().length === 2 && near(Ent.length(h.made()[0]), 10) && near(Ent.length(h.made()[1]), 10 + 10 * Math.PI + 40) && h.made()[1].bulges[1] === 1, 'BREAK: a polyline keeps its arc', h.made());
  h = run('BREAKATPOINT', [PL(1, [[0, 0], [20, 0]], false, [1])], [pick(1, 10, -10), P(10, -10)]); ok(h.made().length === 2 && h.made().every((e) => near(Ent.length(e), 5 * Math.PI)), 'BREAK: inside an arc of a polyline', h.made());
  h = run('BREAK', [{ id: 1, type: 'ellipse', cx: 0, cy: 0, ra: 20, rb: 10, rot: 0 }], [pick(1, 20, 0), P(0, 10)]); ok(h.made().length === 1 && h.made()[0].type === 'ellipse' && near(h.made()[0].a1, Math.PI / 2) && near(G.normAng(h.made()[0].a2), 0), 'BREAK: an ellipse stays an ellipse', h.made());
  h = run('BREAK', [PL(1, [[0, 0], [10, 0], [10, 10], [0, 10]], true)], [pick(1, 5, 0), P(10, 5)]); ok(near(Ent.length(h.made()[0]), 30), 'BREAK: a closed polyline is opened from the first point to the second', h.made());
}
/* ---- FILLET: the arc touches both objects and what stays runs on from its ends */
const touches = (h, a, r, what) => {
  const end = [G.polar(P(a.cx, a.cy), a.a1, a.r), G.polar(P(a.cx, a.cy), a.a2, a.r)]; let good = near(a.r, r) && G.arcSpan(a.a1, a.a2) <= Math.PI + 1e-9;
  for (const e of h.ents.filter((q) => q !== a)) {
    const d = e.type === 'line' ? Math.abs(G.cross(G.norm(P(e.x2 - e.x1, e.y2 - e.y1)), G.sub(P(a.cx, a.cy), P(e.x1, e.y1)))) - a.r : null; if (d != null) good = good && Math.abs(d) < 1e-6;
    else { const D = G.dist(P(e.cx, e.cy), P(a.cx, a.cy)); good = good && Math.min(Math.abs(D - e.r - a.r), Math.abs(D - Math.abs(e.r - a.r))) < 1e-6; }
    const tips = e.type === 'line' ? [P(e.x1, e.y1), P(e.x2, e.y2)] : e.type === 'arc' ? [G.polar(P(e.cx, e.cy), e.a1, e.r), G.polar(P(e.cx, e.cy), e.a2, e.r)] : null; if (tips) good = good && tips.some((t) => end.some((q) => G.dist(t, q) < 1e-6)); else good = good && end.some((q) => near(G.dist(q, P(e.cx, e.cy)), e.r));
  }
  ok(good, what, h.ents);
};
{
  let h = run('FILLET', [L(1, 0, 0, 50, 0), C(2, 60, 20, 15)], [pick(1, 20, 0), pick(2, 47, 12)], { filletRadius: 8 }); touches(h, h.made()[0], 8, 'FILLET: line and circle'); ok(h.id(2).type === 'circle' && h.id(1).x1 === 0 && h.id(1).x2 < 50, 'FILLET: the circle stays whole, the line is cut', h.ents);
  h = run('FILLET', [L(1, 0, 0, 50, 0), A(2, 50, 30, 20, 180, 300)], [pick(1, 10, 0), pick(2, 31, 24)], { filletRadius: 6 }); touches(h, h.made()[0], 6, 'FILLET: line and arc');
  h = run('FILLET', [C(1, 0, 0, 10), C(2, 30, 0, 8)], [pick(1, 5, 8.6), pick(2, 27, 7.4)], { filletRadius: 12 }); touches(h, h.made()[0], 12, 'FILLET: two circles, the arc between them'); ok(h.made()[0].cy > 0 && h.made().length === 1, 'FILLET: on the side of the picks', h.made());
  h = run('FILLET', [C(1, 0, 0, 10), C(2, 30, 0, 8)], [pick(1, -5, 8.6), pick(2, 33, 7.4)], { filletRadius: 60 }); touches(h, h.made()[0], 60, 'FILLET: two circles, the large arc over them'); ok(near(G.dist(P(0, 0), P(h.made()[0].cx, h.made()[0].cy)), 50), 'FILLET: … it goes round both', h.made());
  h = run('FILLET', [A(1, 0, 0, 20, 0, 90), A(2, 40, 0, 20, 90, 180)], [pick(1, 14.1, 14.1), pick(2, 25.9, 14.1)], { filletRadius: 5 }); touches(h, h.made()[0], 5, 'FILLET: two arcs'); ok(h.made()[0].cy > 0 && near(h.made()[0].cx, 20), 'FILLET: … in the valley between them', h.made());
  h = run('FILLET', [L(1, 0, 0, 50, 0), L(2, 5, 12, 50, 12)], [pick(1, 48, 0), pick(2, 40, 12)], { filletRadius: 3 }); const a = h.made()[0]; ok(near(a.r, 6) && near(a.cx, 50) && near(a.cy, 6) && near(G.normAng(a.a1), 1.5 * Math.PI) && near(a.a2, Math.PI / 2) && h.id(2).x2 === 50, 'FILLET: two parallel lines get a half circle', h.ents);
  h = run('FILLET', [L(1, 0, 0, 50, 0), C(2, 60, 200, 15)], [pick(1, 20, 0), pick(2, 47, 192)], { filletRadius: 8 }); ok(!h.made().length && /No rounding/.test(h.logs.join()), 'FILLET: too far apart is told', h.logs);
  h = run('FILLET', [L(1, 0, 0, 20, 0), A(2, 50, 0, 20, 90, 200)], [pick(1, 10, 0), pick(2, 36, 14)], { filletRadius: 0 }); ok(near(h.id(1).x2, 30) && near(G.normAng(h.id(2).a2), Math.PI), 'FILLET with radius 0: a line and an arc meet', h.ents);
  h = run('FILLET', [L(1, 0, 0, 50, 0), L(2, 50, 0, 50, 30)], [pick(1, 10, 0), pick(2, 50, 20)], { filletRadius: 5 }); touches(h, h.made()[0], 5, 'FILLET: two lines, as before');
  // polylines
  h = run('FILLET', [PL(1, [[0, 0], [40, 0], [40, 20], [0, 20]], true, [0, 1, 0, 0])], [K('Polyline'), pick(1, 5, 0)], { filletRadius: 5 }); const e = h.id(1); ok(e.pts.length === 6 && near(e.bulges.filter((b) => near(b, 1)).length, 1) && near(Ent.length(e), 40 + 40 + 20 + Math.PI * 10 - 4 * 5 + 5 * Math.PI) && /2 corners rounded/.test(h.logs.join()), 'FILLET Polyline: arcs stay, corners between lines are rounded', [e, h.logs]);
  h = run('FILLET', [PL(1, [[0, 0], [10, 0], [10, 10], [0, 10]], true)], [K('Polyline'), pick(1, 5, 0)], { filletRadius: 5 }); ok(near(Ent.length(h.id(1)), 10 * Math.PI) && h.id(1).pts.length === 4, 'FILLET Polyline: a square becomes a circle of four arcs', h.id(1));
  h = run('FILLET', [PL(1, [[0, 0], [10, 0], [10, 10], [0, 10]], true)], [K('Polyline'), pick(1, 5, 0)], { filletRadius: 6 }); ok(/no room/.test(h.logs.join()) && Ent.bbox(h.id(1)).x2 <= 10.000001, 'FILLET Polyline: no arcs over one another', [h.id(1), h.logs]);
  h = run('FILLET', [PL(1, [[0, 0], [30, 0], [30, 20], [0, 20]], true)], [pick(1, 20, 0), pick(1, 30, 9)], { filletRadius: 4 }); ok(h.id(1).pts.length === 5 && near(Ent.length(h.id(1)), 100 - 8 + 2 * Math.PI), 'FILLET: one corner of a polyline by its two sides', h.id(1));
}
/* ---- CHAMFER */
{
  let h = run('CHAMFER', [L(1, 0, 0, 50, 0), L(2, 50, 0, 50, 30)], [K('Distance'), 4, 9, pick(1, 10, 0), pick(2, 50, 20)]); let c = h.made()[0]; ok(near(c.x1, 46) && near(c.y2, 9) && near(h.id(1).x1 + h.id(1).x2, 46), 'CHAMFER: two distances', h.ents);
  h = run('CHAMFER', [L(1, 0, 0, 50, 0), L(2, 50, 0, 50, 30)], [K('Angle'), 6, 30, pick(1, 10, 0), pick(2, 50, 20)]); c = h.made()[0]; ok(near(c.x1, 44) && near(c.y2, 6 * Math.tan(Math.PI / 6)), 'CHAMFER: a length and an angle', h.ents); ok(/Length = 6.00, Angle = 30.00/.test(h.prompts.at(-2)), 'CHAMFER: … the prompt tells them', h.prompts);
  h = run('CHAMFER', [PL(1, [[0, 0], [30, 0], [30, 20], [0, 20]], true)], [K('Distance'), 5, 5, K('Polyline'), pick(1, 5, 0)]); ok(h.id(1).pts.length === 8 && near(Ent.length(h.id(1)), 100 - 40 + 4 * 5 * Math.SQRT2) && !h.id(1).bulges, 'CHAMFER Polyline', h.id(1));
}
/* ---- AREA */
{
  const says = (e, ...o) => { const h = run('AREA', [e], [K('Object'), pick(1, 0, 0), ...o]); return h.logs.join('|'); }, num = (s) => +/Area = ([\d.]+)/.exec(s)[1], per = (s) => +/(?:Perimeter|Circumference) = ([\d.]+)/.exec(s)[1];
  Ent.precision = 6; let s = says({ id: 1, type: 'ellipse', cx: 3, cy: 4, ra: 20, rb: 10, rot: 1 }); ok(near(num(s), 200 * Math.PI) && near(per(s), 96.884482, 1e-5), 'AREA: ellipse', s);
  s = says(PL(1, [[0, 0], [40, 0], [40, 20], [0, 20]], true, [0, 1, 0, 1])); ok(near(num(s), 800 + 100 * Math.PI) && near(per(s), 80 + 20 * Math.PI), 'AREA: a slot, its arcs exactly', s);
  s = says(PL(1, [[0, 0], [40, 0], [40, 20], [0, 20]], true, [0, -1, 0, 0])); ok(near(num(s), 800 - 50 * Math.PI), 'AREA: an arc that goes inwards', s);
  s = says(A(1, 5, 5, 10, 0, 90)); ok(near(num(s), 25 * Math.PI - 50), 'AREA: an arc and its chord', s);
  s = says({ id: 1, type: 'spline', closed: true, pts: Array.from({ length: 24 }, (_, i) => G.polar(P(9, 9), i * Math.PI / 12, 10)) }); ok(near(num(s), 100 * Math.PI, 2e-3), 'AREA: a closed spline', s);
  const h = run('AREA', [C(1, 0, 0, 10), C(2, 0, 0, 5)], [K('Add area'), K('Object'), pick(1, 10, 0), K('Subtract area'), K('Object'), pick(2, 5, 0), null]); ok(near(+/Total area = ([\d.]+)$/.exec(h.logs.join('|'))[1], 75 * Math.PI), 'AREA: added and subtracted', h.logs);
  Ent.precision = 2; ok(Ent.fmt(1.005) === '1.01' && Ent.fmt(-1.005) === '-1.01' && Ent.fmt(1.00499) === '1.00' && Ent.fmt(2.675) === '2.68' && Ent.fmt(-0.001) === '0.00', 'a half goes up', [Ent.fmt(1.005), Ent.fmt(-1.005)]); Ent.precision = 8; ok(Ent.fmt(123456.12345678) === '123456.12345678', '… and nothing else moves', Ent.fmt(123456.12345678)); Ent.precision = 2;
}
/* ---- hatches and tables that are moved, turned and mirrored */
{
  const H = { type: 'hatch', pattern: 'ANSI31', scale: 1, angle: 0, loops: [[P(0, 0), P(30, 0), P(30, 20), P(0, 20)]] }, segs = (e) => Ent.prims(e).map((s) => [s.a.x, s.a.y, s.b.x, s.b.y]), T = (m) => (s) => [...Object.values(G.ap(m, P(s[0], s[1]))), ...Object.values(G.ap(m, P(s[2], s[3])))];
  const same = (a, b) => a.length === b.length && a.every((s) => b.some((t) => Math.min(s.reduce((d, v, i) => d + Math.abs(v - t[i]), 0), s.reduce((d, v, i) => d + Math.abs(v - t[(i + 2) % 4]), 0)) < 1e-6));
  for (const [n, m] of [['moved', G.mTranslate(1.3, 2.9)], ['turned', G.mRotate(P(7, 1), 0.7)], ['scaled', G.mScale(P(3, 3), 1.7)]]) ok(same(segs(Ent.transform(H, m)), segs(H).map(T(m))), `a hatch that is ${n} takes its lines along`, segs(Ent.transform(H, m)).slice(0, 2));
  ok(same(segs(Ent.transform(Ent.transform(H, G.mTranslate(4, 1)), G.mRotate(P(0, 0), 0.4))), segs(H).map(T(G.mTranslate(4, 1))).map(T(G.mRotate(P(0, 0), 0.4)))), '… twice'); ok(same(segs(Ent.stretch(H, { x1: -1, y1: -1, x2: 31, y2: 21 }, 3.3, 0)), segs(H).map(T(G.mTranslate(3.3, 0)))), '… and stretched as a whole');
  const t = { type: 'table', x: 10, y: 50, cols: [20, 30], rows: [6, 5, 5], th: 2.5, titleRow: false, cells: [['A', 'B'], ['C', 'D'], ['E', 'F']], style: 'Standard' }, cell = (e, s) => { const q = Ent.prims(e).find((p) => p.k === 'text' && p.s === s); return [q.p.x, q.p.y, q.rot]; };
  const m = G.mRotate(P(10, 50), Math.PI / 2), r = Ent.transform(t, m), a = cell(t, 'D'), b = cell(r, 'D'), w = G.ap(m, P(a[0], a[1])); ok(near(b[0], w.x) && near(b[1], w.y) && near(b[2], Math.PI / 2) && near(r.rot, Math.PI / 2), 'ROTATE turns a table with its texts', [a, b]);
  ok(JSON.stringify(Ent.tableCellAt(r, G.ap(m, P(35, 41)))) === '{"r":1,"c":1}', '… its cells are found'); ok(box(r).join() === [10, 50, 26, 100].join(), '… and its frame', box(r));
  const M = [-1, 0, 0, 1, 0, 0], q = Ent.transform(t, M); ok(box(q).join() === [-60, 34, -10, 50].join() && !q.rot && cell(q, 'A')[0] < cell(q, 'B')[0], 'a mirrored table lies at its mirrored place and can be read', [box(q), q.rot]); const v = Ent.transform(t, [1, 0, 0, -1, 0, 0]); ok(box(v).join() === [10, -50, 60, -34].join() && !v.rot, '… also upside down', [box(v), v.rot]);
}
console.log(bad ? `${bad} FAILED, ${pass} passed` : `edit-curves: ${pass} checks passed`); process.exit(bad ? 1 : 0);
