// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Any shape pressed in 3D (solid-press.js), held against theory. What is expected is worked out here from the flow curve, not taken from the solver.
 * Run with: node webcad/tests/solid-press.test.js */
'use strict';
const path = require('path'), at = (f) => require(path.join(__dirname, '..', 'js', f)), P = at('solid-press.js'), M = at('fea-materials.js'), { turned, box } = require('./fixtures/tri-solids.js');
let fails = 0; const ok = (n, c, d) => { console.log(`${c ? 'PASS' : 'FAIL'} ${n}  (${d})`); if (!c) fails++; }, off = (a, b) => 100 * (a / b - 1);
const refused = async (n, spec, re) => { let why = 'it was taken'; try { await P.press({ stroke: 2, ...spec }); } catch (x) { why = x.message; } ok(n, re.test(why), why); };
(async () => {
  const mat = M.flowRow('C1018'), flow = (e) => mat.K * Math.pow(Math.max(e, 1e-9), mat.n), area = (d) => (Math.PI * d * d) / 4;
  /* without friction every place has the strain ln(h0/h); load = flow stress x area at the end. (The step uses the hardening at its end and the shape at its middle: that costs about 1 %) */
  const a = await P.press({ billet: { shape: 'cylinder', lx: 10, lz: 10 }, friction: 0, stroke: 1, matKey: 'C1018' }), eps = Math.log(10 / 9), F = (flow(eps) * area(10) * (10 / 9)) / 1000;
  ok('upsetting without friction: the load is flow stress x area', Math.abs(off(a.endKN, F)) < 2.5, `${a.endKN.toFixed(2)} kN, theory ${F.toFixed(2)}`);
  ok('the strain is the same everywhere', Math.abs(a.max.peeq - Math.log(10 / 9)) < 0.003 && a.values.peeq.every((x) => Math.abs(x - Math.log(10 / 9)) < 0.003), `${a.max.peeq.toFixed(4)}, theory ${Math.log(10 / 9).toFixed(4)}`);
  const s = (flow(eps) / mat.E) * 9; ok('spring back of the height: stress / E x height', Math.abs(off(a.springback.height, s)) < 3, `${a.springback.height.toFixed(4)} mm, theory ${s.toFixed(4)}`);
  ok('even pressing leaves no stress behind', a.max.stays < 0.01 * flow(eps), `${a.max.stays.toFixed(2)} MPa of ${flow(eps).toFixed(0)}`);
  /* with friction: slab formula p = Y (1 + mu d / 3 h) */
  const b = await P.press({ billet: { shape: 'cylinder', lx: 12, lz: 12 }, friction: 0.08, stroke: 4, matKey: 'C1018' }), h2 = (12 - b.curve[b.curve.length - 2][0] + 8) / 2, d2 = 12 * Math.sqrt(12 / h2), Fb = (flow(Math.log(12 / h2)) * area(d2) * (1 + (0.08 * d2) / (3 * h2))) / 1000;
  ok('upsetting with friction: slab formula', b.reached === 1 && Math.abs(off(b.endKN, Fb)) < 4, `${b.endKN.toFixed(1)} kN, formula ${Fb.toFixed(1)}`);
  ok('the metal is kept and the sides are in balance', Math.abs(b.volumeOff) < 0.001 && b.sideShare < 1e-4, `volume ${(100 * b.volumeOff).toFixed(3)} %, side force ${b.sideShare.toExponential(1)} of the load`);
  ok('barrelled part: stress stays, and its forces are in balance', b.max.stays > 5 && b.springback.left < 1e-6, `${b.max.stays.toFixed(0)} MPa, rest ${b.springback.left.toExponential(1)}`);
  /* plates drawn as solids are the same as ideal plates */
  const p = await P.press({ billet: { shape: 'cylinder', lx: 12, lz: 12 }, friction: 0.08, stroke: 1.5, matKey: 'C1018', punch: box(-20, -20, 31, 20, 20, 40), die: box(-20, -20, -19, 20, 20, -9) }), q = await P.press({ billet: { shape: 'cylinder', lx: 12, lz: 12 }, friction: 0.08, stroke: 1.5, matKey: 'C1018' });
  ok('drawn plates that stand away press like ideal plates', Math.abs(off(p.endKN, q.endKN)) < 0.1 && Math.abs(p.shift[0] + 0) > 1, `${p.endKN.toFixed(2)} and ${q.endKN.toFixed(2)} kN`);
  const f = P.surface(q, 'stays', 2); ok('the skin for the 3D view: in drawing units, one value for each point', f.positions.length === 3 * f.values.length && f.indices.every((i) => i < f.values.length) && Math.abs(Math.max(...f.positions) - Math.max(...q.X) / 2) < 1e-9, `${f.values.length} points`);
  /* what it cannot do is refused with the reason */
  await refused('a ring is refused', { billet: { mesh: turned([[3, 0], [6, 0], [6, 10], [3, 10], [3, 0]]) } }, /hol|solid|bore/i);
  await refused('too much stroke is refused', { billet: { shape: 'block', lx: 8, ly: 9, lz: 10 }, stroke: 9 }, /too much/);
  await refused('punch under the die is refused', { billet: { shape: 'block', lx: 8, ly: 9, lz: 10 }, punch: box(-20, -20, -30, 20, 20, -20), die: box(-20, -20, 20, 20, 20, 30) }, /above the die/);
  await refused('a punch beside the workpiece is refused', { billet: { shape: 'block', lx: 8, ly: 9, lz: 10 }, punch: box(50, 50, 20, 60, 60, 30) }, /does not stand over|pass each other/);
  await refused('an open mesh or no stroke is refused', { billet: { shape: 'block', lx: 8, ly: 9, lz: 10 }, stroke: 0 }, /no stroke/);
  const st = await P.press({ billet: { shape: 'cylinder', lx: 12, lz: 12 }, friction: 0.08, stroke: 4 }, () => {}, ((n) => () => n++ >= 2)(0)); ok('stopped on the way: it says so and does not count as finished', st.reached < 0.5 && /stopped/.test(st.why), `${st.reached.toFixed(2)}, ${st.why}`);
  console.log(fails ? `${fails} FAILED` : 'solid-press: all passed'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
