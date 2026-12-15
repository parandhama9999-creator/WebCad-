// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* RECTANG with Chamfer and Fillet corners (as in AutoCAD: remembered, one style at a time),
   and CENTERMARK on rectangles and polygons.
   Run with: node webcad/tests/rect-corners.test.js */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

global.window = global;
for (const rel of ['geometry.js', 'mtext.js', 'entities.js', 'commands.js']) {
  const full = path.join(__dirname, '..', 'js', rel);
  vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: full });
}
let pass = 0;
const ok = (c, m) => { assert.ok(c, m); pass++; console.log('ok -', m); };
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;
const P = (x, y) => ({ x, y });
const K = (o) => ({ option: o });

const api = {
  S: {}, preview: null, ents: [], logs: [], groupsMap: {}, nextId: 1,
  add(e) { const t = { ...e, id: this.nextId++ }; this.ents.push(t); return t; },
  get(id) { return this.ents.find((e) => e.id === id); },
  log(s) { this.logs.push(s); },
  groups() { return this.groupsMap; },
  setGroup(n, ids) { this.groupsMap[n] = ids; },
};
function run(name, answers) {
  const gen = Commands.defs[name][0](api);
  let r = gen.next(), i = 0;
  while (!r.done) {
    if (typeof api.preview === 'function') api.preview(P(37, 23)).forEach((e) => Ent.prims(e));   // previews must draw
    assert.ok(i < answers.length, `${name}: unexpected prompt "${r.value.prompt}"`);
    r = gen.next(answers[i++]);
  }
  assert.strictEqual(i, answers.length, `${name}: ${answers.length - i} answers left over`);
  api.preview = null;
  return api.ents[api.ents.length - 1];
}
const area = (e) => {   // area of a closed polyline with bulges (shoelace + circular segments)
  let A = 0;
  e.pts.forEach((p, i) => {
    const q = e.pts[(i + 1) % e.pts.length], b = (e.bulges && e.bulges[i]) || 0;
    A += (p.x * q.y - q.x * p.y) / 2;
    if (b) { const c = Math.hypot(q.x - p.x, q.y - p.y), th = 4 * Math.atan(b), r = c / (2 * Math.sin(Math.abs(th) / 2)); A += Math.sign(b) * r * r * (Math.abs(th) - Math.sin(Math.abs(th))) / 2; }
  });
  return Math.abs(A);
};
const bbox = (e) => { const ps = Ent.prims(e).flatMap((p) => (p.k === 'seg' ? [p.a, p.b] : p.pts || [])); return { x0: Math.min(...ps.map((p) => p.x)), x1: Math.max(...ps.map((p) => p.x)), y0: Math.min(...ps.map((p) => p.y)), y1: Math.max(...ps.map((p) => p.y)) }; };

/* ---- plain rectangle (unchanged) ---- */
let e = run('RECTANG', [P(0, 0), P(40, 20)]);
ok(e.type === 'pline' && e.closed && e.pts.length === 4 && !e.bulges && near(area(e), 800), 'plain rectangle 40 × 20');

/* ---- fillet radius 5 ---- */
e = run('RECTANG', [K('Fillet'), 5, P(0, 0), P(40, 20)]);
ok(e.pts.length === 8 && e.bulges.filter((b) => near(Math.abs(b), Math.tan(Math.PI / 8))).length === 4, 'fillet: 8 points, 4 quarter-circle arcs');
ok(near(area(e), 800 - (4 - Math.PI) * 25, 1e-6), 'fillet R5: area = 800 − (4 − π)·25');
{ const b = bbox(e); ok(near(b.x0, 0, 1e-3) && near(b.x1, 40, 1e-3) && near(b.y0, 0, 1e-3) && near(b.y1, 20, 1e-3), 'the rounded corners stay inside the 40 × 20 outline'); }
e = run('RECTANG', [P(0, 0), P(-40, -20)]);
ok(near(area(e), 800 - (4 - Math.PI) * 25, 1e-6) && e.bulges.every((b) => b === 0 || near(Math.abs(b), Math.tan(Math.PI / 8))), 'fillet is remembered, and bends the right way drawn in any direction');
{ const b = bbox(e); ok(near(b.x0, -40, 1e-3) && near(b.y0, -20, 1e-3) && near(b.x1, 0, 1e-3) && near(b.y1, 0, 1e-3), 'arcs bulge outwards to the corners, not inwards'); }

/* ---- chamfer 5 x 3 ---- */
e = run('RECTANG', [K('Chamfer'), 5, 3, P(0, 0), P(40, 20)]);
ok(e.pts.length === 8 && !e.bulges && near(area(e), 800 - 4 * (5 * 3) / 2), 'chamfer 5 × 3: 8 corners, area = 800 − 4 · ½ · 5 · 3');
ok(api.S.rectFillet === 0, 'setting a chamfer clears the fillet, as in AutoCAD');
e = run('RECTANG', [K('Chamfer'), 4, '', P(0, 0), P(40, 20)].map((x) => (x === '' ? 4 : x)));
ok(near(area(e), 800 - 4 * 8) && e.pts.every((p) => e.pts.filter((q) => near(q.x, p.x) && near(q.y, p.y)).length === 1), 'equal chamfer 4: 45° corners');
e = run('RECTANG', [K('Fillet'), 0, P(0, 0), P(10, 10)]);
ok(e.pts.length === 4 && !api.S.rectChamfer, 'fillet 0: square corners again');

/* ---- too small: drawn square with a message; exactly fitting: a slot ---- */
e = run('RECTANG', [K('Fillet'), 6, P(0, 0), P(40, 10)]);
ok(e.pts.length === 4 && /too small for Fillet=6/.test(api.logs.pop()), 'fillet larger than half the short side: square corners and a message');
e = run('RECTANG', [K('Fillet'), 5, P(0, 0), P(40, 10)]);
ok(e.pts.length === 6 && near(area(e), 30 * 10 + Math.PI * 25, 1e-6), 'fillet = half the short side: a slot with round ends');

/* ---- Dimensions option still works with corners ---- */
e = run('RECTANG', [K('Fillet'), 2, P(0, 0), K('Dimensions'), 30, 15, P(5, 5)]);
ok(near(area(e), 450 - (4 - Math.PI) * 4, 1e-6), 'Dimensions 30 × 15 with fillet R2');

/* ---- CENTERMARK on a rectangle and a circle ---- */
api.S.rectFillet = 0;
const r = run('RECTANG', [P(0, 0), P(40, 20)]);
const c = api.add({ type: 'circle', cx: 100, cy: 0, r: 10 });
const n0 = api.ents.length;
run('CENTERMARK', [[r.id, c.id]]);
const lines = api.ents.slice(n0);
ok(lines.length === 12 && lines.slice(0, 6).every((l) => near(l.x1, 20) && near(l.x2, 20) || near(l.y1, 10) && near(l.y2, 10)), 'CENTERMARK on a rectangle: the cross is at its centre (20, 10)');
ok(Object.keys(api.groupsMap).length === 2, 'each mark is grouped');
ok(/2 center mark/.test(api.logs.pop()), 'two marks reported');

console.log(`rect-corners: ${pass} checks passed`);
