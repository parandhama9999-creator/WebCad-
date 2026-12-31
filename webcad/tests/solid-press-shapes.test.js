// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Shaped tools and parts without symmetry in the 3D pressing (solid-press.js): held against the solver for round heads, and against itself turned round.
 * Run with: node webcad/tests/solid-press-shapes.test.js */
'use strict';
const path = require('path'), at = (f) => require(path.join(__dirname, '..', 'js', f)), P = at('solid-press.js'), { turned, prism, box, moved } = require('./fixtures/tri-solids.js');
let fails = 0; const ok = (n, c, d) => { console.log(`${c ? 'PASS' : 'FAIL'} ${n}  (${d})`); if (!c) fails++; }, off = (a, b) => 100 * (a / b - 1);
(async () => {
  const want = process.argv[2], part = async (k, f) => { if (!want || want === k) await f(); };
  await part('turn', async () => {      // a wedge punch on a block, drawn straight and drawn turned by 30 degrees at another place
    const wedge = prism([[-20, -20], [20, -20], [20, 20], [-20, 20]], 25, 35); wedge.v[2] += 3; wedge.v[11] += 3; const block = box(-6, -5, 0, 6, 5, 11), run = (f) => P.press({ billet: { mesh: f(block) }, punch: f(wedge), stroke: 1.8, friction: 0.1, matKey: 'C1018' });
    const a = await run((m) => m), b = await run((m) => moved(m, 40, -25, 7, Math.PI / 6)); ok('turned and shifted: the same load', a.reached === 1 && b.reached === 1 && Math.abs(off(a.endKN, b.endKN)) < 2, `${a.endKN.toFixed(2)} and ${b.endKN.toFixed(2)} kN`);
    ok('the metal is kept', Math.abs(a.volumeOff) < 0.001 && Math.abs(b.volumeOff) < 0.001, `${(100 * a.volumeOff).toFixed(3)} and ${(100 * b.volumeOff).toFixed(3)} %`);
    /* the punch goes deeper on one side: more strain there */
    let hi = 0, lo = 0, nh = 0, nl = 0; a.values.peeq.forEach((e, i) => { const x = a.X[3 * i]; if (x > 3) { hi += e; nh++; } else if (x < -3) { lo += e; nl++; } }); ok('more strain on the side where the wedge is deep', hi / nh > 1.2 * (lo / nl), `${(hi / nh).toFixed(3)} against ${(lo / nl).toFixed(3)}`);
  });
  await part('edge', async () => {      // the punch covers only a part of the bar: less load than a full plate, no metal in the tool
    const a = await P.press({ billet: { shape: 'cylinder', lx: 11, lz: 12 }, punch: box(-1, -15, 20, 15, 15, 30), stroke: 0.6, friction: 0.1, matKey: 'C1018' }), b = await P.press({ billet: { shape: 'cylinder', lx: 11, lz: 12 }, stroke: 0.6, friction: 0.1, matKey: 'C1018' });
    ok('punch on a part of the bar', a.reached === 1 && a.endKN < 0.95 * b.endKN && a.endKN > 0.4 * b.endKN, `${a.endKN.toFixed(1)} kN, whole plate ${b.endKN.toFixed(1)}`); ok('its edge does not cut through the mesh', a.overlap < 0.35 * a.brick, `${a.overlap.toFixed(3)} mm, brick ${a.brick.toFixed(2)}`); ok('it presses to the side too, and that is told', a.sideShare < 0.2, a.sideShare.toExponential(1));
  });
  await part('cone', async () => {      // round cavity with a cone: the solver for round heads calculates a sector of it
    const r = await P.press({ billet: { shape: 'cylinder', lx: 10, lz: 12 }, punch: turned([[0, 53.6], [4, 53.6], [8, 50], [20, 50], [20, 60], [0, 60]], 48), stroke: 2.5, friction: 0.1, matKey: 'C1018' });
    /* the same blow with the calculation for round heads (fea-head.js + flow-solver.js, a sector with its own mesh and contact) */
    const H = at('fea-head.js'), h = await H.blow(H.blank(10, 12, 8, 14, 2, 0, {}), () => [[20, 0], [8, 0], [4, 3.6], [0, 3.6]], 3.6, 12 - 2.7 - 2.5, { mat: H.metal('C1018'), friction: 0.1, outer: 20, mesh: 'coarse', own: at('flow-solver.js').step, elementKill: false }), [way, kN] = h.force[h.force.length - 1], i = r.curve.findIndex((q) => q[0] >= way), [p, q] = [r.curve[i - 1], r.curve[i]], here = p[1] + ((q[1] - p[1]) * (way - p[0])) / (q[0] - p[0]);
    ok('cone cavity: the same load as the calculation for round heads', Math.abs(off(here, kN)) < 5, `at ${way.toFixed(2)} mm ${here.toFixed(1)} and ${kN.toFixed(1)} kN`);
    ok('cone cavity: pressed to the end, the cavity is held', r.reached === 1 && r.deep < 0.02, `${r.endKN.toFixed(1)} kN, ${r.deep.toFixed(3)} mm in the tool`);
  });
  await part('snug', async () => {      // a billet that just fits into the bore: it must stand on the bottom, not on the rim, and the wall holds it, so a narrow punch needs much more
    const billet = { mesh: turned([[0, 0], [5, 0], [5, 9], [0, 9]], 64) }, punch = turned([[0, 20], [3, 20], [3, 40], [0, 40]], 48), die = turned([[0, -5], [12, -5], [12, 14], [5.04, 14], [5.04, 0], [0, 0]], 64), one = { billet, punch, stroke: 0.3, friction: 0.05, matKey: 'C1018' };
    const a = await P.press({ ...one, die }), b = await P.press(one), c = await P.press({ ...one, die: moved(die, 0, 0, -8) }); ok('in a snug bore the billet stands on the bottom', a.touch[1] > 60 && Math.abs(a.shift[1]) < 0.01, `${a.touch[1]} nodes on the die, moved ${a.shift[1].toFixed(3)}`);
    ok('the wall holds the metal: more load than without a die', a.endKN > 1.5 * b.endKN, `${a.endKN.toFixed(1)} and ${b.endKN.toFixed(1)} kN`); ok('a die drawn lower comes up to the metal', Math.abs(c.shift[1] - 8) < 0.02 && Math.abs(off(c.endKN, a.endKN)) < 3, `moved ${c.shift[1].toFixed(3)}, ${c.endKN.toFixed(1)} kN`);
  });
  console.log(fails ? `${fails} FAILED` : 'solid-press-shapes: all passed'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
