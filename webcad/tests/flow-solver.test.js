// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Cadora's own flow solver: upsetting against the formula, the equations, contact with pockets, whole heads. Invented parts only. */
'use strict';
const F = require('../js/flow-solver.js'), H = require('../js/fea-head.js'), P = require('../js/part-to-forge.js'), T = require('../js/forge-tools.js');
let n = 0, fails = 0; const ok = (name, c, info = '') => { n++; if (!c) { fails++; console.log('FAIL', name, info); } }, near = (a, b, t) => Math.abs(a - b) <= t;
(async () => {
  /* banded equations */
  { const N = 40, w = 7, A = new Float64Array(N * (w + 1)), first = new Int32Array(N), full = Array.from({ length: N }, () => new Array(N).fill(0)); for (let i = 0; i < N; i++) { first[i] = Math.max(0, i - w); for (let j = first[i]; j <= i; j++) { const v = i === j ? 20 + i : Math.sin(i * 3 + j); A[i * (w + 1) + w - i + j] = v; full[i][j] = full[j][i] = v; } }
    const x = Array.from({ length: N }, (_, i) => Math.cos(i)), b = Float64Array.from(full.map((r) => r.reduce((s, v, j) => s + v * x[j], 0))); ok('band matrix is positive', F.cholesky(A, N, w, first)); F.solveBand(A, N, w, first, b); ok('band equations', x.every((v, i) => near(v, b[i], 1e-10))); const Z = Float64Array.of(0, -1); ok('a matrix that is not positive is told', !F.cholesky(Z, 1, 1, Int32Array.of(0))); }
  /* which side of a tool */
  { const pocket = [[0, 0], [5, 0], [5, 4], [105, 4]]; ok('free point in the pocket', near(F.gap(() => pocket, 4, 0, 2, false)[0], 1, 1e-6)); const g = F.gap(() => pocket, 5.2, 0, 2, false); ok('metal behind the wall is inside the tool and is pushed inwards', near(g[0], -0.2, 1e-6) && near(g[1], -1, 1e-6), g.join()); }
  /* upsetting without friction: load = flow stress x area in the middle of the step */
  const mat = { K: 620, n: 0.22 }, flat = () => [[20, 0], [0, 0]], up = (h, dz, friction, stiff = 2e5) => F.step(H.blank(10, h, 8, 10, 4), flat, h, dz, { mat, friction, outer: 20, stiff });
  { const r = up(10, 1, 0), e = Math.log(10 / 9), want = (620 * e ** 0.22 * Math.PI * 25 * 10) / 9.5 / 1000; ok('step ends', r.time === 1, r.why); ok('load without friction', near(12 * r.force[0][1], want, 0.005 * want), `${12 * r.force[0][1]} ${want}`); ok('both tools carry the same load', near(r.force[0][1], r.die, 0.01 * r.die)); const s = [...r.nodes.values()].map((q) => q[3]); ok('even strain', near(Math.min(...s), e, 0.003) && near(Math.max(...s), e, 0.003), `${Math.min(...s)} ${Math.max(...s)}`); ok('one node per place on the axis', r.nodes.size === 5 * 8 * 11 + 11); }
  { const a = up(10, 1, 0.1), b = up(10, 1, 0), q = a.force[0][1] / b.force[0][1]; ok('friction raises the load as the slab formula says', near(q, 1 + (2 * 0.1 * 5.27) / (3 * 9), 0.015), q); }
  /* a round head and a flanged hexagon, whole way of the app */
  const spec = { name: 'Demo M10', matKey: '10B21', headShape: 'hex', headD: 15, headH: 8, flangeD: 21, flangeH: 1.6, flangeConeDeg: 20, thread: 'M10', shankL: 30, maxPressKN: 1000 }, job = T.headJob(P.withWire(P.optimizeForging(spec), 12.5)), said = [], sim = await T.simulate(job, 'coarse', null, (q) => said.push(q));
  /* figures of CalculiX for this part (docs/FEA-VALIDATION.md): 85 kN at half the stroke, 398 kN at the end with medium elements. They were made with a thick wire (13 mm), so a thick wire is
   * pressed here too, whichever wire the plan likes best */
  ok('the thick wire is pressed', near(job.d, 12.5, 1e-9), job.d);
  const at = (x) => sim.head.force.filter((p) => p[0] / sim.head.stroke <= x).at(-1)[1]; ok('flanged hexagon is finished', sim.done && sim.solver === 'Cadora'); ok('load at half the stroke like the other solver', near(at(0.5), 85, 10), at(0.5)); ok('load at the end like the other solver', near(sim.head.peak, 398, 40), sim.head.peak); ok('hexagon is filled', near(sim.size.corners, sim.size.cavity, 0.06), sim.size.corners); ok('no metal is lost', near(sim.lost, 0, 0.003), sim.lost); ok('it tells how far it is', said.length > 10);
  const early = (s) => T.told(s, job).some((l) => /stop a little earlier/.test(l)); ok('the cone punch has room left for more metal', sim.full > 0.9 && sim.full < 0.98 && !early(sim), sim.full); ok('a full cone punch is told', early({ ...sim, full: 0.999 }));
  ok('room of a plain cylinder', near(H.room(() => [[5, 0], [5, 3], [0, 3]], 1, 5), Math.PI * 25 * 4, 0.6), H.room(() => [[5, 0], [5, 3], [0, 3]], 1, 5));
  console.log(fails ? `flow-solver: ${fails} of ${n} FAILED` : `flow-solver: ${n} checks passed`); process.exit(fails ? 1 : 0);
})();
