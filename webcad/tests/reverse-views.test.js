// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Reverse engineering from 2D views: region picking, the front/top/right extrusions and
 * their intersection (visual hull), for boxes, L-shapes, holes, cylinders and partial views.
 * Run with: node webcad/tests/reverse-views.test.js */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'csg.js'), 'utf8') + '\n;globalThis.__csg = CSG3;', { filename: 'csg.js' });
const C = globalThis.__csg;
vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'reverse.js'), 'utf8') + '\n;globalThis.__reverse = Reverse;', { filename: 'reverse.js' });
const R = globalThis.__reverse;

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const near = (a, b, t, m) => ok(Math.abs(a - b) <= t, `${m} (${a} vs ${b})`);
const rect = (x1, y1, x2, y2) => [[x1, y1], [x2, y1], [x2, y2], [x1, y2]];
const region = (outer, holes = []) => ({ outer, holes });
const ring = (cx, cy, r, n = 64) => Array.from({ length: n }, (_, i) => [cx + r * Math.cos(2 * Math.PI * i / n), cy + r * Math.sin(2 * Math.PI * i / n)]);
const polyArea = (l) => Math.abs(R.signedArea(l));
function bounds(m) {
  let x1 = Infinity, y1 = Infinity, z1 = Infinity, x2 = -Infinity, y2 = -Infinity, z2 = -Infinity;
  for (let i = 0; i < m.v.length; i += 3) {
    x1 = Math.min(x1, m.v[i]); x2 = Math.max(x2, m.v[i]);
    y1 = Math.min(y1, m.v[i + 1]); y2 = Math.max(y2, m.v[i + 1]);
    z1 = Math.min(z1, m.v[i + 2]); z2 = Math.max(z2, m.v[i + 2]);
  }
  return { x1, y1, z1, x2, y2, z2 };
}
const view = (front, top, right) => R.reconstruct({ front, top, right });

/* ---------------- region picking ---------------- */
{
  const outer = rect(0, 0, 20, 20), hole = rect(8, 8, 12, 12);
  const r = R.regionAt([outer, hole], { x: 2, y: 2 });
  ok(r && r.holes.length === 1, 'a click in the material area: outer loop with one hole');
  near(polyArea(r.outer), 400, 1e-9, 'the outer loop is the 20x20 rectangle');
  /* a drawing frame around everything must not become the region's outer loop */
  const framed = R.regionAt([rect(-50, -50, 150, 150), outer, hole], { x: 2, y: 2 });
  ok(framed && polyArea(framed.outer) === 400 && framed.holes.length === 1, 'a surrounding drawing frame is ignored');
  const inHole = R.regionAt([outer, hole], { x: 10, y: 10 });
  ok(inHole && inHole.holes.length === 0 && polyArea(inHole.outer) === 16, 'a click inside a hole returns the hole itself (documented behaviour)');
  ok(R.regionAt([outer], { x: 100, y: 100 }) === null, 'a click outside every loop returns null');
}

/* ---------------- box ---------------- */
{
  const v = view([region(rect(0, 0, 20, 10))], [region(rect(0, 0, 20, 6))], [region(rect(0, 0, 6, 10))]);
  ok(!v.error, 'box: reconstructs');
  near(C.volume(v.mesh), 1200, 1e-3, 'box volume 20x6x10');
  const b = bounds(v.mesh);
  near(b.x1, 0, 1e-6, 'box min x'); near(b.y1, 0, 1e-6, 'box min y'); near(b.z1, 0, 1e-6, 'box min z');
  near(b.x2, 20, 1e-6, 'box max x'); near(b.y2, 6, 1e-6, 'box max y'); near(b.z2, 10, 1e-6, 'box max z');
  ok(v.warnings.length === 0, 'matching views produce no warnings');
}

/* ---------------- views are drawn away from the origin ---------------- */
{
  const v = view([region(rect(100, 200, 120, 210))], [region(rect(100, 300, 120, 306))], [region(rect(180, 200, 186, 210))]);
  ok(!v.error, 'offset views: reconstructs');
  near(C.volume(v.mesh), 1200, 1e-3, 'offset views give the same box');
  const b = bounds(v.mesh);
  near(b.x1, 0, 1e-6, 'views are normalised to the model box');
}

/* ---------------- L-shaped front ---------------- */
{
  const L = [[0, 0], [20, 0], [20, 5], [10, 5], [10, 10], [0, 10]];
  const v = view([region(L)], [region(rect(0, 0, 20, 6))], [region(rect(0, 0, 6, 10))]);
  ok(!v.error, 'L-shape: reconstructs');
  near(C.volume(v.mesh), 150 * 6, 1e-3, 'L-shape volume = L area x depth');
  const b = bounds(v.mesh);
  near(b.z2, 10, 1e-6, 'L-shape keeps its full height');
  near(b.x2, 20, 1e-6, 'L-shape keeps its full width');
}

/* ---------------- hole through the part ---------------- */
{
  const hole = ring(10, 3, 2);
  const v = view([region(rect(0, 0, 20, 10))], [region(rect(0, 0, 20, 6), [hole])], [region(rect(0, 0, 6, 10))]);
  ok(!v.error, 'hole: reconstructs');
  near(C.volume(v.mesh), 1200 - polyArea(hole) * 10, 1e-2, 'hole is subtracted through the full height');
}

/* ---------------- cylinder ---------------- */
{
  const c = ring(0, 0, 5);
  const v = view([region(rect(-5, 0, 5, 10))], [region(c)], [region(rect(-5, 0, 5, 10))]);
  ok(!v.error, 'cylinder: reconstructs');
  near(C.volume(v.mesh), polyArea(c) * 10, 0.02, 'cylinder volume = polygon area x height');
}

/* ---------------- two views, and one view ---------------- */
{
  const L = [[0, 0], [20, 0], [20, 5], [10, 5], [10, 10], [0, 10]];
  const v = view([region(L)], [region(rect(0, 0, 20, 6))], []);
  ok(!v.error, 'front + top: reconstructs');
  near(C.volume(v.mesh), 150 * 6, 1e-3, 'front + top still gives the L prism');
  const one = view([region(L)], [], []);
  assert.ok(one.error, 'a single view is refused');
  checks++;
}

/* ---------------- mismatched extents warn but still build ---------------- */
{
  const v = view([region(rect(0, 0, 20, 10))], [region(rect(0, 0, 18, 6))], [region(rect(0, 0, 6, 10))]);
  ok(!v.error, 'mismatched width: still reconstructs');
  ok(v.warnings.some((w) => /Width/.test(w)), 'the width mismatch is reported');
  near(C.volume(v.mesh), 18 * 6 * 10, 1e-3, 'the smaller width bounds the result');
}

console.log(`reverse-views: ${checks} checks passed`);
