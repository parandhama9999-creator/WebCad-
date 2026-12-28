// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Values of a solver result at any place, along a line, in every time step, and turned round the axis. Run with: node webcad/tests/fea-view.test.js */
'use strict';
const V = require('../js/fea-view.js');
let fails = 0; const eq = (n, a, b) => { const ok = JSON.stringify(a) === JSON.stringify(b); console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : `  ${JSON.stringify(a)} instead of ${JSON.stringify(b)}`)); if (!ok) fails++; };
const near = (n, a, b, e = 1e-6) => eq(n, Math.abs(a - b) <= e, true) || (Math.abs(a - b) > e && console.log(`   ${a} / ${b}`));

/* a bar of radius 4 and height 6, two elements high, stress = 10 r + z, squeezed to half its height; the last node belongs to a die */
const nodes = [], ids = (i, j) => j * 2 + i + 1; for (let j = 0; j < 3; j++) for (let i = 0; i < 2; i++) nodes.push({ id: ids(i, j), x: i * 4, y: j * 3, z: 0 });
nodes.push({ id: 7, x: 50, y: 50, z: 0 });
const state = (t) => nodes.flatMap((n) => [n.x * 0.1 * t, -n.y * 0.5 * t, 0, n.id === 7 ? 999 : (10 * n.x + n.y) * t, 0.2 * t]), full = state(1);
nodes.forEach((n, i) => { [n.ux, n.uy, n.uz, n.mises, n.peeq] = full.slice(i * 5, i * 5 + 5); });
const quads = [[ids(0, 0), ids(1, 0), ids(1, 1), ids(0, 1)], [ids(0, 1), ids(1, 1), ids(1, 2), ids(0, 2)]];
const res = { last_time: 1, nodes, frames: [0.5, 1].map((time) => ({ time, data: state(time) })), surface: { node_ids: [1, 2, 3, 4, 5, 6], indices: quads.flatMap(([a, b, c, d]) => [a, b, c, a, c, d]).map((i) => i - 1) } };
const m = V.model(res, 6);
eq('only the part, not the die', [m.tris.length, m.frames[0].nodes.length, m.frames.map((f) => f.time)], [4, 6, [0.5, 1]]);
eq('size in every step', [V.bounds(m, [m.frames[0]]), V.bounds(m, [m.frames[1]])], [{ minZ: 0, maxZ: 4.5, maxR: 4.2 }, { minZ: 0, maxZ: 3, maxR: 4.4 }]);
const a = V.sample(m, 1, 2.2, 1.5); near('exact value between the nodes', a.mises, 10 * 2 + 3); near('and the place it came from', a.x, 2); near('the left half is the mirror image', V.sample(m, 1, -2.2, 1.5).mises, a.mises);
eq('no value outside the metal', [V.sample(m, 1, 5, 1), V.sample(m, 1, 1, 3.5), V.sample(m, 0, 1, 3.5) === null], [null, null, false]);
const p = V.path(m, 1, [0, 1.5], [8.8, 1.5], 8); eq('path: inside has values, outside none', p.map((q) => q.at !== null), [true, true, true, true, true, false, false, false, false]); near('path: distance', p[8].s, 8.8); near('path: value on the way', p[2].at.mises, 23);
eq('range over all steps', V.range(m, (n) => n.mises), [0, 46]);
eq('without time steps the end state is shown', V.model({ ...res, frames: [] }, 6).frames.length, 1);

const s = V.revolve(m, 1, 72, 2 * Math.PI); let vol = 0; const P = (i) => [0, 1, 2].map((k) => s.positions[i * 3 + k] + s.displacements[i * 3 + k]);
for (let i = 0; i < 72 * 6 * 4; i += 3) { const [x, y, z] = [0, 1, 2].map((k) => P(s.indices[i + k])); vol += (x[0] * (y[1] * z[2] - y[2] * z[1]) - x[1] * (y[0] * z[2] - y[2] * z[0]) + x[2] * (y[0] * z[1] - y[1] * z[0])) / 6; }
near('turned round the axis: volume of the formed part', Math.abs(vol) / (Math.PI * 4.4 ** 2 * 3), 1, 0.003); eq('the values come along', [Math.max(...s.mises), s.src.length * 3 === s.positions.length], [46, true]);

/* the picture: right colour at the right pixel, below the limit grey, the same place back */
const W = 60, H = 40, data = new Uint8ClampedArray(W * H * 4), ctx = { getImageData: () => ({ data }), putImageData() {} }, at = (x, y) => [...data.slice((Math.round(y) * W + Math.round(x)) * 4, (Math.round(y) * W + Math.round(x)) * 4 + 3)];
const v = V.paint(ctx, m, 1, (n) => n.mises, { lo: 0, hi: 46, cut: 20, box: { x: 0, y: 0, w: W, h: H } }), lo = v.toPixel(0.6, 1.5), hi = v.toPixel(4.2, 1.5);
eq('picture: grey below the limit, red at the top', [at(...lo), at(...hi)[0] > 200 && at(...hi)[2] === 0], [[71, 85, 105], true]); eq('from the pixel back to the part', v.toPart(...hi).map((q) => +q.toFixed(6)), [4.2, 1.5]);
console.log(fails ? `${fails} failed` : 'All passed'); process.exit(fails ? 1 : 0);
