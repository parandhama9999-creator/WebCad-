// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* New mesh for a half-formed part: shape, volume, strain and stroke are kept. The solver is played by a function that bulges and skews
 * the mesh it is given (the real one is used by tools/run-fea-benchmarks.js). Run with: node webcad/tests/fea-remesh.test.js */
'use strict';
const R = require('../js/fea-remesh.js'), D = require('../js/fea-deck.js'), V = require('../js/fea-view.js');
let fails = 0; const ok = (n, v, note = '') => { console.log((v ? 'PASS ' : 'FAIL ') + n + (v ? '' : `  ${note}`)); if (!v) fails++; }, near = (n, a, b, e) => ok(n, Math.abs(a - b) <= e, `${a} instead of ${b}`);

const P = { d0: 12, l0: 18, matKey: 'C1018', tempC: 20, friction: 0.2, reduction: 0.6, meshDensity: 'medium' }, m0 = D.axisymMesh(P);
const list = (inp, re) => inp.match(re)[1].split('\n').map((l) => l.split(',').map(Number));
/* presses every node down in proportion, keeps the volume, bulges; skew: how much the elements lean at the end of the job */
const calls = []; let skewOf = () => 0, stopAt = () => 1;
async function solve(inp) {
  const n = calls.length, nodes = list(inp, /NSET=NALL\n([\s\S]*?)\n\*/), quads = list(inp, /TYPE=CAX4, ELSET=EBILLET\n([\s\S]*?)\n\*/), used = new Set(quads.flatMap((q) => q.slice(1))), H = Math.max(...nodes.filter((q) => used.has(q[0])).map((q) => q[2])), stroke = (+inp.match(/red=([\d.]+)/)[1] / 100) * H, till = stopAt(n);
  calls.push({ inp, H, stroke, materials: (inp.match(/\*MATERIAL, NAME=C1018/g) || []).length });
  const at = ([i, r, z], t) => { if (!used.has(i)) return [0, 0, 0, 0, 0]; const k = 1 - (stroke * t) / H, s = z / H, f = 1 / Math.sqrt(k), lean = skewOf(n) * t * t * r * Math.sin(Math.PI * 2 * s); return [r * (f - 1) + lean, z * (k - 1), 0, 500, -Math.log(k)]; };
  const times = Array.from({ length: 20 }, (_, i) => (i + 1) / 20).filter((t) => t <= till), end = times[times.length - 1], row = new Map(nodes.map((q, i) => [q[0], i]));
  return { nodes: nodes.map((q) => { const [ux, uy, uz, mises, peeq] = at(q, end); return { id: q[0], x: q[1], y: q[2], z: 0, ux, uy, uz, mises, peeq }; }), frames: times.map((time) => ({ time, data: nodes.flatMap((q) => at(q, time)) })), surface: { node_ids: nodes.map((q) => q[0]), indices: quads.flatMap(([, a, b, c, d]) => [a, b, c, a, c, d]).map((i) => row.get(i)) },
    forces: times.map((time) => ({ time, force_kn: 100 + 100 * time })), last_time: end, elapsed_ms: 5, max_mises: 1, max_peeq: 1, max_disp: 1 };
}

(async () => {
  const flat = m0.nodes.map((n) => ({ id: n.id, x: n.r, y: n.z, ux: 0, uy: 0 })), q0 = R.quality(m0, flat);
  ok('a new mesh has right angles', Math.abs(q0.angle - 90) < 1e-6 && q0.inverted === 0 && R.good(q0)); near('volume of the bar', R.volume(m0), Math.PI * 36 * 18, 1e-6);
  const turned = flat.map((n) => (n.id === 1 ? { ...n, ux: 3, uy: 5 } : n)); ok('an element turned inside out is found', R.quality(m0, turned).inverted > 0 && !R.good(R.quality(m0, turned)));

  let r = await R.run(P, solve); ok('good elements: solved once, nothing is changed', calls.length === 1 && r.log.remeshed === 0 && r.log.good && r.reached > 0.999); near('the job has the whole stroke', calls[0].stroke, 18 * 0.6, 0.02); ok('one hardness for a fresh bar', calls[0].materials === 1);

  calls.length = 0; skewOf = (n) => (n ? 0 : 0.9); const said = []; r = await R.run(P, solve, (t) => said.push(t));
  ok('skew elements: solved again with a new mesh', calls.length === 2 && r.log.remeshed === 1 && said.length === 1, JSON.stringify([calls.length, r.log])); ok('to the end of the stroke, with good elements', r.reached > 0.999 && r.log.good, JSON.stringify(r.log));
  const [from, good] = r.log.runIn[0]; ok('the new mesh starts before the old one became bad', from < good && good < 1, JSON.stringify(r.log.runIn));
  near('height of the part in the new job', calls[1].H, 18 * (1 - 0.6 * from), 1e-3); near('and the rest of the stroke', calls[1].stroke, 18 * 0.6 * (1 - from), 0.02);
  const F = r.model.frames; ok('time only goes on, and no step is there twice', F.every((f, i) => !i || f.time > F[i - 1].time) && r.forces.every((f, i) => !i || f.time > r.forces[i - 1].time));
  near('the steps end with the stroke', F[F.length - 1].time, 1, 1e-6); const B = V.bounds(r.model, [F[F.length - 1]]); near('formed height', B.maxZ - B.minZ, 18 * 0.4, 0.02); near('it stands on the die', B.minZ, 0, 0.01);
  near('strain of the earlier steps is kept', V.sample(r.model, F.length - 1, 2, 3.5).peeq, Math.log(1 / 0.4), 0.03); const s = V.sample(r.model, F.length - 1, 3, 3.6); near('every point knows where it came from', s.y, 9, 0.3); ok('volume is kept', r.log.volume.every((v) => Math.abs(v) < 0.02));

  calls.length = 0; skewOf = () => 0; stopAt = (n) => (n ? 1 : 0.7); r = await R.run(P, solve); ok('the solver stopped early: a new mesh takes over', calls.length === 2 && r.reached > 0.999 && r.log.remeshed === 1, JSON.stringify([calls.length, r.reached]));
  calls.length = 0; stopAt = () => 0.4; r = await R.run(P, solve); ok('no way on: it stops and says how far it came', calls.length <= R.LIMIT.rounds + 1 && r.reached < 0.999 && !r.log.good, JSON.stringify([calls.length, r.reached]));
  calls.length = 0; stopAt = () => 1; let e = null; try { await R.run(P, async () => { throw new Error('cancelled'); }); } catch (x) { e = x; } ok('a stop by the user stops it', e && /cancel/.test(e.message));
  const plain = await R.run(P, async (t) => ({ ...(await solve(t)), surface: null })); ok('an answer without elements is passed on as it is', Boolean(plain.plain));

  /* a solver that broke down: pictures with absurd numbers or none are no ground for a new mesh */
  for (const bad of [5e9, NaN]) { calls.length = 0; stopAt = () => 0.01; const broken = await R.run(P, async (t) => { const a = await solve(t); return { ...a, frames: null, nodes: a.nodes.map((q) => ({ ...q, ux: bad, uy: bad })) }; }); ok(`numbers without sense (${bad}) end the job, no new mesh`, Boolean(broken.plain) && calls.length === 1, String(calls.length)); }

  const inp = D.buildAxisymDeck({ ...P, mesh: m0, peeqEl: m0.elements.map((_, i) => i / 200), strokeMm: 3 }), sec = [...inp.matchAll(/\*SOLID SECTION, ELSET=EGROUP/g)].length, el = [...inp.matchAll(/\*ELSET, ELSET=EGROUP\d+\n([\s\S]*?)\n\*/g)].flatMap((q) => q[1].split(/[,\n]/).map(Number).filter(Boolean));
  ok('elements of different hardness get their own material, each element once', sec > 10 && sec <= 42 && el.length === m0.elements.length && new Set(el).size === el.length, `${sec} ${el.length}`);
  console.log(fails ? `${fails} FAILED` : 'All passed'); process.exit(fails ? 1 : 0);
})();
