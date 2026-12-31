// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Tet 3D (sparse-ldl.js, tet-fill.js, tet-press.js): the solver of the equations, the division of any solid into tetrahedra, and the pressing held against
 * theory. The longer cases are in tet-press-shapes.test.js. Run with: node webcad/tests/tet-press.test.js */
'use strict';
const path = require('path'), at = (f) => require(path.join(__dirname, '..', 'js', f)), P = at('tet-press.js'), Fill = at('tet-fill.js'), LDL = at('sparse-ldl.js'), M = at('fea-materials.js'), { turned, box } = require('./fixtures/tri-solids.js');
let fails = 0; const ok = (n, c, d) => { console.log(`${c ? 'PASS' : 'FAIL'} ${n}  (${d})`); if (!c) fails++; }, off = (a, b) => 100 * (a / b - 1);
const m = M.flowRow('C1018'), flow = (e) => m.K * Math.pow(e, m.n), area = (d) => (Math.PI * d * d) / 4;

/* a made-up system (three movements and a pressure at each point) with a known answer */
function equations(n, plain) {
  const id = (i, j, k) => i + n * (j + n * k), X = [], E = []; for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) X.push(i, j, k);
  for (let k = 0; k < n - 1; k++) for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const c = [id(i, j, k), id(i + 1, j, k), id(i + 1, j + 1, k), id(i, j + 1, k), id(i, j, k + 1), id(i + 1, j, k + 1), id(i + 1, j + 1, k + 1), id(i, j + 1, k + 1)]; for (const t of [[0, 1, 2, 6], [0, 2, 3, 6], [0, 3, 7, 6], [0, 7, 4, 6], [0, 4, 5, 6], [0, 5, 1, 6]]) E.push(t.map((q) => c[q])); }
  const N = n ** 3, S = LDL.plan(N, E, X, 4); let s = 1; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, y = new Float64Array(4 * N).map(rnd), b = new Float64Array(4 * N); S.plain = plain;
  for (let a = 0; a < N; a++) for (let q = S.start[a]; q < S.start[a + 1]; q++) { const r = S.rows[q], v = S.val, o = q * 16; for (let x = 0; x < 4; x++) for (let c = 0; c < 4; c++) if (r !== a) v[o + 4 * x + c] = rnd() - 0.5; else if (c <= x) { const w = x === c ? (x === 3 ? -60 : 60) : rnd(); v[o + 4 * x + c] = w; v[o + 4 * c + x] = w; }
    for (let x = 0; x < 4; x++) for (let c = 0; c < 4; c++) { const w = v[o + 4 * x + c]; b[4 * r + x] += w * y[4 * a + c]; if (r !== a) b[4 * a + c] += w * y[4 * r + x]; } }
  const good = LDL.factor(S, [1, 1, 1, -1]); LDL.solve(S, b); return { good, x: b, error: b.reduce((t, v, i) => Math.max(t, Math.abs(v - y[i])), 0) };
}
{ const a = equations(8, false), b = equations(8, true); ok('the equations are solved to the last digits', a.good !== false && a.error < 1e-10, a.error.toExponential(1)); ok('with and without the fast kernel: the same answer', b.error < 1e-10 && a.x.every((v, i) => Math.abs(v - b.x[i]) < 1e-10), b.error.toExponential(1)); }

/* every edge of the skin has two triangles, and corners - edges + triangles tells how many holes go through */
const skinCheck = (r) => { const n = new Map(); for (const f of r.skin) for (let i = 0; i < 3; i++) { const k = [f[i], f[(i + 1) % 3]].sort((x, y) => x - y).join(); n.set(k, (n.get(k) || 0) + 1); } return { odd: [...n.values()].filter((x) => x !== 2).length, euler: new Set(r.skin.flat()).size - n.size + r.skin.length }; };
for (const [name, mesh, a, euler] of [['round bar', turned([[0, 0], [5, 0], [5, 12], [0, 12]], 48), 1.6, 2], ['block', box(-6, -5, 0, 6, 5, 11), 1.6, 2], ['ring', turned([[3, 0], [7, 0], [7, 8], [3, 8], [3, 0]], 48), 1.5, 0], ['cup', turned([[0, 0], [6, 0], [6, 10], [4, 10], [4, 3], [0, 3]], 48), 1.4, 2]]) {
  const r = Fill.fill(mesh, a), k = skinCheck(r); ok(`${name}: closed skin, right number of holes, no flat tetrahedra`, k.odd === 0 && k.euler === euler && r.low > 0.05 && Math.abs(off(r.V, r.volume)) < 1.2, `${r.els.length} tetrahedra, lowest quality ${r.low.toFixed(2)}, volume ${off(r.V, r.volume).toFixed(2)} %`);
}

/* divided anew several times, as happens on the way of a long stroke */
for (const [n, mesh, a] of [['round bar', turned([[0, 0], [5, 0], [5, 12], [0, 12]], 48), 1.6], ['block', box(-6, -5, 0, 6, 5, 11), 1.6]]) { let r = Fill.fill(mesh, a), low = r.low; const V = r.V; for (let i = 0; i < 4; i++) { r = Fill.fill({ v: r.X, t: r.skin.flat() }, a, { curved: true, keep: r.sharp, move: [1.2 + 0.07 * i, 1.3 - 0.05 * i, 1.1 + 0.1 * i] }); low = Math.min(low, r.low); } ok(`${n} divided anew four times: the shape is kept`, Math.abs(off(r.V, V)) < 0.5 && low > 0.1, `volume ${off(r.V, V).toFixed(2)} %, lowest quality ${low.toFixed(2)}`); }

(async () => {
  { const r = await P.press({ billet: { shape: 'cylinder', lx: 10, lz: 10 }, friction: 0, stroke: 1, matKey: 'C1018' }), e = Math.log(10 / 9), F = (flow(e) * area(10) * (10 / 9)) / 1000, s = (flow(e) / m.E) * 9;
    ok('upsetting without friction: the load is flow stress x area', r.reached === 1 && Math.abs(off(r.endKN, F)) < 3, `${r.endKN.toFixed(2)} kN, theory ${F.toFixed(2)}`); ok('spring back of the height: stress / E x height', Math.abs(off(r.springback.height, s)) < 4, `${r.springback.height.toFixed(4)} mm, theory ${s.toFixed(4)}`);
    ok('the metal is kept', Math.abs(r.volumeOff) < 0.001, `${(100 * r.volumeOff).toFixed(3)} %`); }
  { const A = (Math.PI * (49 - 9) * 8) / 6.4, F = (flow(Math.log(8 / 6.4)) * A) / 1000, r = await P.press({ billet: { mesh: turned([[3, 0], [7, 0], [7, 8], [3, 8], [3, 0]], 64) }, friction: 0, stroke: 1.6, matKey: 'C1018' }); let ri = 9, ro = 0; for (let i = 0; i < r.X.length; i += 3) { const q = Math.hypot(r.X[i], r.X[i + 1]); ri = Math.min(ri, q); ro = Math.max(ro, q); }
    let why = ''; try { await at('solid-press.js').press({ billet: { mesh: turned([[3, 0], [7, 0], [7, 8], [3, 8], [3, 0]], 64) }, stroke: 1, matKey: 'C1018' }); } catch (e) { why = e.message; } ok('the bricks refuse the ring and name Tet 3D', /Tet 3D/.test(why), why);
    ok('ring without friction: load by theory', r.reached === 1 && Math.abs(off(r.endKN, F)) < 4, `${r.endKN.toFixed(2)} kN, theory ${F.toFixed(2)}`); const g = Math.sqrt(1.25); ok('ring without friction: bore and outside both grow as in theory', Math.abs(off(ri, 3 * g)) < 2 && Math.abs(off(ro, 7 * g)) < 1, `radius ${ri.toFixed(3)} and ${ro.toFixed(3)}, theory ${(3 * g).toFixed(3)} and ${(7 * g).toFixed(3)}`); }
  const no = async (n, spec, want) => { try { await P.press(spec); ok(n, false, 'it was pressed'); } catch (e) { ok(n, want.test(e.message), e.message); } }, billet = { shape: 'cylinder', lx: 10, lz: 10 };
  await no('too much stroke is refused', { billet, stroke: 9, matKey: 'C1018' }, /too much/); await no('an open solid is refused', { billet: { mesh: { v: [0, 0, 0, 5, 0, 0, 0, 5, 0, 0, 0, 5], t: [0, 1, 2, 0, 1, 3] } }, stroke: 1, matKey: 'C1018' }, /closed|open|solid/);
  { const r = await P.press({ billet, stroke: 1, matKey: 'C1018' }, () => {}, ((n) => () => n++ >= 2)(0)); ok('stopped on the way: it says so and does not count as finished', r.reached < 1 && /stopped by you/.test(r.why), `${r.reached.toFixed(2)}, ${r.why}`); }
  console.log(fails ? `${fails} FAILED` : 'tet-press: all passed'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log(e.stack); process.exit(1); });
