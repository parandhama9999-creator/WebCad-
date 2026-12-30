// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* PDFTO3D: an angle dimension continues a slanting edge of the part with a thin line. The edge itself, which ends on another edge, must stay an edge.
 * And a ring with a number at the blunt end of a pointer is a part number, while a hole with its size inside, which the arrow touches, is a hole.
 * And an edge that the file holds as a row of crumbs, each a few hundredths of a millimetre long, is one edge, while a curve in fine steps stays a curve.
 * The page is invented. Run with: node webcad/tests/pdf-edge-angle.test.js */
'use strict';
const assert = require('assert'), Pdf3D = require('../js/pdf3d.js'), P = (x, y) => ({ x, y });
const page = (gap) => {
  const paths = [], line = (a, b) => paths.push({ segs: [{ k: 'line', a, b }], closed: false, stroke: '#000000', fill: null, width: 0.25, dash: null, layer: null });
  const w = Math.atan2(20, 10), R = 50, at = (t, r) => P(90 + r * Math.cos(t), 40 + r * Math.sin(t)), head = 2.5;
  /* the part: a block with a slanting line from the bottom of a step to its right side */
  for (const [a, b] of [[P(60, 20), P(100, 20)], [P(100, 20), P(100, 80)], [P(100, 80), P(60, 80)], [P(60, 80), P(60, 20)], [P(60, 40), P(90, 40)], [P(90, 40), P(100, 60)]]) line(a, b);
  line(P(101, 40), P(142, 40)); line(at(w, Math.hypot(10, 20) + gap), at(w, R + 3));      // the two thin lines of the angle
  const d = head / R; paths.push({ segs: [{ k: 'arc', a: at(d, R), b: at(w - d, R), c: P(90, 40), r: R, sweep: w - 2 * d }], closed: false, stroke: '#000000', fill: null, width: 0.25, dash: null, layer: null });
  for (const [t, s] of [[0, 1], [w, -1]]) { const l = [at(t, R), at(t + s * d, R - 0.4), at(t + s * d, R + 0.4)]; paths.push({ segs: l.map((a, i) => ({ k: 'line', a, b: l[(i + 1) % 3] })), closed: true, stroke: null, fill: '#000000', width: 0, dash: null, layer: null }); }
  return { w: 210, h: 148, paths, texts: [{ s: '63.4°', x: 134, y: 68, h: 3, w: 9, rot: 0 }] };
};
for (const gap of [0.8, 1.5]) {
  const { S } = Pdf3D.understand(page(gap)), of = (x, y) => S.segs.find((s) => s.k === 'line' && Math.abs(s.a.x - x) < 1e-6 && Math.abs(s.a.y - y) < 1e-6 && Math.abs(s.b.y - s.a.y) > 1);
  assert.strictEqual(of(90, 40).role, 'line', `the slanting edge is an edge (gap ${gap})`);
  assert.strictEqual(S.segs.filter((s) => s.role === 'line').length, 6, 'the six edges of the part, nothing else'); assert.strictEqual(S.segs.filter((s) => s.role === 'dim').length, 3, 'two thin lines and the arc belong to the dimension');
}
/* rings: a part number with a pointer to the part, and a hole whose arrow comes from outside */
for (const said of ['11', 'Ø11']) {
  const paths = [], put = (segs, fill) => paths.push({ segs, closed: !!fill, stroke: fill ? null : '#000000', fill: fill || null, width: fill ? 0 : 0.25, dash: null, layer: null }), line = (a, b) => put([{ k: 'line', a, b }]), ring = (c, r) => put([{ k: 'arc', a: P(c.x + r, c.y), b: P(c.x + r, c.y), c, r, sweep: 2 * Math.PI }]);
  const arrow = (tip, from) => { const l = Math.hypot(from.x - tip.x, from.y - tip.y), u = P((from.x - tip.x) / l, (from.y - tip.y) / l), m = P(tip.x + 2.5 * u.x, tip.y + 2.5 * u.y), v = [tip, P(m.x - 0.4 * u.y, m.y + 0.4 * u.x), P(m.x + 0.4 * u.y, m.y - 0.4 * u.x)]; line(from, tip); put(v.map((a, i) => ({ k: 'line', a, b: v[(i + 1) % 3] })), '#000000'); };
  for (const [a, b] of [[P(60, 30), P(130, 30)], [P(130, 30), P(130, 90)], [P(130, 90), P(60, 90)], [P(60, 90), P(60, 30)]]) line(a, b);
  const hole = P(100, 60), mark = P(40, 115); ring(hole, 5.5); ring(mark, 5); arrow(P(105.5, 60), P(150, 60)); arrow(P(70, 80), P(40 + 5 * 0.65, 115 - 5 * 0.76));
  const { S } = Pdf3D.understand({ w: 210, h: 148, paths, texts: [{ s: said, x: 98, y: 59, h: 2.5, w: 4, rot: 0 }, { s: '3', x: 39, y: 114, h: 3, w: 2, rot: 0 }] }), role = (c) => S.segs.find((s) => s.k === 'arc' && Math.hypot(s.c.x - c.x, s.c.y - c.y) < 0.01).role;
  assert.strictEqual(role(hole), 'line', `the hole with ${said} inside is a hole`); assert.strictEqual(role(mark), 'dim', 'the ring with a 3 is a part number');
}
/* a round body from the side: its ends are written as crumbs beside one long line. Wherever the page puts them they are one edge, and the outline is closed */
for (let n = 0; n < 40; n++) {
  const x0 = 60 + n * 0.0037, y0 = 40 + n * 0.0053, paths = [], line = (a, b) => paths.push({ segs: [{ k: 'line', a, b }], closed: false, stroke: '#000000', fill: null, width: 0.35, dash: null, layer: null }), at = [0, 0.023, 0.046, 0.068, 0.091, 0.114, 0.137, 0.159, 47.841, 47.863, 47.886, 47.909, 47.932, 47.954, 48];
  for (const y of [y0, y0 + 14]) for (let i = 1; i < at.length; i++) line(P(x0 + at[i - 1], y), P(x0 + at[i], y)); line(P(x0, y0), P(x0, y0 + 14)); line(P(x0 + 48, y0), P(x0 + 48, y0 + 14));
  const { S } = Pdf3D.understand({ w: 210, h: 148, paths, texts: [] }), edges = S.segs.filter((s) => s.role === 'line'), found = Pdf3D.areas(edges);
  assert.strictEqual(edges.length, 4, `four edges, not ${edges.length} (place ${n})`); assert.ok(found.some((a) => Math.abs(a.area - 48 * 14) < 0.1), `the outline is closed (place ${n})`);
}
{ /* a wave with steps of 0.03 mm: no edge may leave it by more than the width of a hair */
  const paths = [], y = (x) => 60 + 3 * Math.sin(x / 9); for (let i = 0; i < 2000; i++) paths.push({ segs: [{ k: 'line', a: P(50 + i * 0.03, y(i * 0.03)), b: P(50 + (i + 1) * 0.03, y((i + 1) * 0.03)) }], closed: false, stroke: '#000000', fill: null, width: 0.35, dash: null, layer: null });
  const { S } = Pdf3D.understand({ w: 210, h: 148, paths, texts: [] }); let worst = 0, n = 0; for (const s of S.segs) if (s.role === 'line' && s.k === 'line') { n++; for (let t = 0; t <= 1; t += 0.1) { const x = s.a.x + (s.b.x - s.a.x) * t; worst = Math.max(worst, Math.abs(s.a.y + (s.b.y - s.a.y) * t - y(x - 50))); } }
  assert.ok(n > 10 && worst < 0.02, `the wave stays a wave: ${n} lines, ${worst.toFixed(3)} mm beside it`);
}
console.log('PASS an edge in crumbs is one edge, and a curve in fine steps stays a curve');
console.log('PASS a part number is not a hole and a hole is no part number');
console.log('PASS the edge beside an angle dimension stays an edge');
