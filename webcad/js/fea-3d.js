// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* The real solids of the drawing pressed together in 3D: gmsh (installed by the user) meshes their STEP file, this module finds out which mesh
 * belongs to which solid, brings punch and die into touch with the billet and writes the CalculiX file. The billet is elastic-plastic, the
 * tools are rigid. Pure functions, no DOM (webcad/tests/fea-3d.test.js). */
'use strict';

const Fea3D = (() => {
  const Deck = typeof FeaDeck !== 'undefined' ? FeaDeck : (typeof require === 'function' ? require('./fea-deck.js') : null);
  const SIZE = { coarse: 0.34, medium: 0.25, fine: 0.18 };      // length of an element, as a share of the billet's smallest size
  const FACES = [[0, 1, 2], [0, 3, 1], [1, 3, 2], [2, 3, 0]];    // S1 .. S4 of a tetrahedron, as CalculiX counts them
  const f = (x) => (Math.abs(x) < 1e-12 ? 0 : +x.toFixed(6));

  /* Two gmsh scripts for one STEP file, because gmsh knows only one rule for round faces at a time: the billet in even elements, the tools with
   * many small faces where they are round. solids: [{ role, size: [x,y,z] }] in the order in which they stand in the STEP file */
  function meshGeo(solids, density = 'medium') {
    const lc = Math.min(...solids.find((s) => s.role === 'billet').size) * (SIZE[density] || SIZE.medium);
    const script = (billet) => { const tag = (want) => solids.map((s, i) => ((s.role === 'billet') === want ? i + 1 : 0)).filter(Boolean).join(', ');
      return ['// Cadora Forming Studio: mesh of the ' + (billet ? 'workpiece' : 'tools'), 'SetFactory("OpenCASCADE");', 'Merge "assembly.step";', 'v() = Volume{:};', 'If (#v() != ' + solids.length + ')', '  Error("wrong number of solids");', '  Abort;', 'EndIf', `Recursive Delete { Volume{${tag(!billet)}}; }`,
        `Mesh.ElementOrder = ${billet ? 2 : 1};`, 'Mesh.SecondOrderLinear = 0;', `Mesh.MeshSizeFromCurvature = ${billet ? Math.round(6.8 / (SIZE[density] || SIZE.medium)) : 40};`, `Mesh.MeshSizeMax = ${f(billet ? lc : lc * 3)};`, 'Physical Volume("ALL") = {Volume{:}};', ''].join('\n'); };
    return { billet: script(true), tools: script(false) };
  }

  /* texts that gmsh wrote -> nodes and one list of tetrahedra per solid */
  function readMesh(...texts) {
    const nodes = new Map(), vols = [];
    texts.forEach((text, q) => {
      const base = q * 1e7; let mode = '', cur = null, part = [], per = 0;
      for (const raw of String(text).split('\n')) {
        const l = raw.trim(); if (!l) continue;
        if (l[0] === '*') { mode = ''; const m = /^\*ELEMENT\s*,\s*type\s*=\s*C3D(10|4)\s*,\s*ELSET\s*=\s*Volume(\d+)/i.exec(l); if (/^\*NODE\b/i.test(l)) mode = 'n'; else if (m) { mode = 'e'; per = +m[1]; cur = { tag: +m[2], tets: [] }; vols.push(cur); part = []; } continue; }
        if (!mode) continue; const v = l.split(',').filter((x) => x.trim()).map(Number);
        if (mode === 'n') nodes.set(base + v[0], v.slice(1, 4)); else { part.push(...v); if (part.length > per) { cur.tets.push(part.slice(1, per + 1).map((n) => base + n)); part = []; } }
      }
    });
    vols.sort((a, b) => a.tag - b.tag); for (const v of vols) { v.min = [1, 1, 1].map(() => Infinity); v.max = [1, 1, 1].map(() => -Infinity); for (const t of v.tets) for (const id of t) nodes.get(id).forEach((x, k) => { v.min[k] = Math.min(v.min[k], x); v.max[k] = Math.max(v.max[k], x); }); }
    return { nodes, vols };
  }
  /* faces that belong to one tetrahedron only: [tetrahedron, face number, corner nodes] */
  function skin(tets) {
    const seen = new Map(); tets.forEach((t, e) => FACES.forEach((q, i) => { const c = q.map((k) => t[k]), key = c.slice().sort((a, b) => a - b).join(); seen.set(key, seen.has(key) ? null : [e, i, c]); }));
    return [...seen.values()].filter(Boolean);
  }
  /* the way a face looks, out of its tetrahedron, length 1 */
  function outward(nodes, tet, corners) {
    const [A, B, C] = corners.map((i) => nodes.get(i)), D = nodes.get(tet.find((i, k) => k < 4 && !corners.includes(i))), n = [0, 1, 2].map((k) => (B[(k + 1) % 3] - A[(k + 1) % 3]) * (C[(k + 2) % 3] - A[(k + 2) % 3]) - (B[(k + 2) % 3] - A[(k + 2) % 3]) * (C[(k + 1) % 3] - A[(k + 1) % 3]));
    const s = Math.sign(n[0] * (A[0] - D[0]) + n[1] * (A[1] - D[1]) + n[2] * (A[2] - D[2])) / Math.max(1e-30, Math.hypot(...n)); return n.map((x) => x * s);
  }
  const box = (v) => v.min.map((lo, k) => ({ lo, hi: v.max[k], mid: (lo + v.max[k]) / 2 }));

  /* how far apart two skins are along an axis: the smallest way from a node of a (going in direction dir) to a face of b */
  function gap(nodes, a, b, axis, dir) {
    const [u, v] = [0, 1, 2].filter((k) => k !== axis), P = (id) => nodes.get(id), one = (from, faces, sign) => {
      const cell = new Map(), lo = [Infinity, Infinity], hi = [-Infinity, -Infinity]; for (const [, , c] of faces) for (const id of c) { const p = P(id); lo[0] = Math.min(lo[0], p[u]); lo[1] = Math.min(lo[1], p[v]); hi[0] = Math.max(hi[0], p[u]); hi[1] = Math.max(hi[1], p[v]); }
      const N = 40, at = (x, k) => Math.max(0, Math.min(N - 1, Math.floor(((x - lo[k]) / Math.max(1e-9, hi[k] - lo[k])) * N)));
      for (const fc of faces) { const p = fc[2].map(P), x = p.map((q) => at(q[u], 0)), y = p.map((q) => at(q[v], 1)); for (let i = Math.min(...x); i <= Math.max(...x); i++) for (let j = Math.min(...y); j <= Math.max(...y); j++) { const k = i * N + j; if (!cell.has(k)) cell.set(k, []); cell.get(k).push(p); } }
      let best = Infinity; const e = 1e-7;
      for (const id of from) {
        const p = P(id); if (p[u] < lo[0] - e || p[u] > hi[0] + e || p[v] < lo[1] - e || p[v] > hi[1] + e) continue;
        for (const [A, B, C] of cell.get(at(p[u], 0) * N + at(p[v], 1)) || []) {
          const d = (B[v] - C[v]) * (A[u] - C[u]) + (C[u] - B[u]) * (A[v] - C[v]); if (Math.abs(d) < 1e-9) continue;
          const w0 = ((B[v] - C[v]) * (p[u] - C[u]) + (C[u] - B[u]) * (p[v] - C[v])) / d, w1 = ((C[v] - A[v]) * (p[u] - C[u]) + (A[u] - C[u]) * (p[v] - C[v])) / d; if (w0 < -e || w1 < -e || w0 + w1 > 1 + e) continue;
          const s = (w0 * A[axis] + w1 * B[axis] + (1 - w0 - w1) * C[axis] - p[axis]) * dir * sign; best = Math.min(best, s);
        }
      }
      return best;
    }, ids = (s) => new Set(s.flatMap((q) => q[2]));
    /* faces that look at each other only: seen along the way, a must come before b */
    const looks = (s, tets, sign) => s.filter(([e, , c]) => outward(nodes, tets[e], c)[axis] * dir * sign > 0.2);
    const fa = looks(skin(a), a, 1), fb = looks(skin(b), b, -1);
    return Math.min(one(ids(fa), fb, 1), one(ids(fb), fa, -1));
  }

  /* Checks mesh against solids, finds the direction of the punch and what has to be moved until everything touches.
   * solids: [{ role: 'billet' | 'punch' | 'die', name, size, center }] */
  function plan(mesh, solids) {
    if (mesh.vols.length !== solids.length) throw new Error(`gmsh meshed ${mesh.vols.length} volumes, the drawing has ${solids.length} solids`);
    mesh.vols.forEach((v, i) => box(v).forEach((b, k) => { const tol = 0.02 * Math.max(...solids[i].size) + 0.01; if (Math.abs(b.mid - solids[i].center[k]) > tol || Math.abs(b.hi - b.lo - solids[i].size[k]) > 2 * tol) throw new Error(`the mesh of "${solids[i].name}" does not fit the solid`); }));
    const of = (role) => mesh.vols.filter((_, i) => solids[i].role === role), [billet, more] = of('billet'), [punch, morePunch] = of('punch'), dies = of('die');
    if (!billet || more) throw new Error('exactly one solid must be the workpiece'); if (!punch || morePunch) throw new Error('exactly one solid must be the punch'); if (!dies.length) throw new Error('a die is missing');
    const d = box(billet).map((b, k) => box(punch)[k].mid - b.mid), axis = d.reduce((m, x, k) => (Math.abs(x) > Math.abs(d[m]) ? k : m), 0), dir = d[axis] > 0 ? -1 : 1;
    const toPunch = gap(mesh.nodes, punch.tets, billet.tets, axis, dir), toDie = Math.min(...dies.map((q) => gap(mesh.nodes, billet.tets, q.tets, axis, dir)));
    if (!Number.isFinite(toPunch)) throw new Error('the punch does not meet the workpiece'); if (!Number.isFinite(toDie)) throw new Error('no die lies under the workpiece');
    const size = box(billet)[axis]; if (Math.min(toPunch, toDie) < -0.02 * (size.hi - size.lo)) throw new Error(`the solids overlap by ${(-Math.min(toPunch, toDie)).toFixed(2)} mm`);
    return { axis, dir, toPunch, toDie, height: size.hi - size.lo, billet, punch, dies };
  }

  /* The solver file. job: { matKey, tempC, eps0, friction, strokeMm, springback } */
  function deck(mesh, p, job) {
    const mat = Deck.getMat(job.matKey), out = [], row = (a) => { for (let i = 0; i < a.length; i += 12) out.push(a.slice(i, i + 12).join(', ') + (i + 12 < a.length ? ',' : '')); }, N = new Map(), nodes = [];
    const id = (old, key, shift) => { const k = `${key}:${old}`; if (!N.has(k)) { const q = mesh.nodes.get(old).slice(); q[p.axis] += shift; nodes.push(q); N.set(k, nodes.length); } return N.get(k); };
    /* the billet stays where it is; the dies come up to it and the punch down to it */
    const B = p.billet.tets.map((t) => t.map((n) => id(n, 'b', 0))), nB = nodes.length, eB = B.length, tools = [{ name: 'PUNCH', vols: [p.punch], shift: p.dir * p.toPunch }, { name: 'DIE', vols: p.dies, shift: -p.dir * p.toDie }];
    /* faces of the tools that look away from the workpiece are left out */
    const bb = box(p.billet), corners = [0, 1, 2, 3, 4, 5, 6, 7].map((q) => bb.map((b, k) => ((q >> k) & 1 ? b.hi : b.lo))); let e = eB;
    for (const T of tools) { T.el = []; T.surf = []; T.vols.forEach((v, q) => { const S = skin(v.tets).filter(([i, , c]) => { const n = outward(mesh.nodes, v.tets[i], c), a = mesh.nodes.get(c[0]); return corners.some((w) => n[0] * (w[0] - a[0]) + n[1] * (w[1] - a[1]) + n[2] * (w[2] - a[2]) > 1e-6); }), num = new Map(); for (const [i, face] of S) { if (!num.has(i)) { num.set(i, ++e); T.el.push([e, ...v.tets[i].slice(0, 4).map((n) => id(n, `${T.name}${q}`, T.shift))]); } T.surf.push(`${num.get(i)}, S${face + 1}`); } }); }
    out.push('** Cadora Forming Studio: solids of the drawing pressed together', `** ${job.matKey}, stroke ${f(job.strokeMm)} mm along ${'XYZ'[p.axis]}, friction ${job.friction}`, '*HEADING', 'Cadora 3D forming', '*NODE, NSET=NALL', ...nodes.map((q, i) => `${i + 1}, ${q.map(f).join(', ')}`), '*NSET, NSET=NBILLET, GENERATE', `1, ${nB}, 1`);
    out.push('*ELEMENT, TYPE=C3D10, ELSET=EBILLET'); B.forEach((t, i) => out.push([i + 1, ...t].join(', ')));
    for (const T of tools) { out.push(`*ELEMENT, TYPE=C3D4, ELSET=E${T.name}`, ...T.el.map((t) => t.join(', ')), `*NSET, NSET=N${T.name}`); row([...new Set(T.el.flatMap((t) => t.slice(1)))]); }
    /* three nodes on the die hang on soft springs (20 N/mm) until friction holds the billet: some N against many kN */
    const foot = Math.max(...nodes.slice(0, nB).map((q) => q[p.axis] * p.dir)), on = [...Array(nB).keys()].filter((i) => nodes[i][p.axis] * p.dir > foot - 1e-3 * p.height), far = (i, l) => Math.min(...l.map((q) => Math.hypot(...nodes[i].map((x, k) => x - nodes[q][k])))), hold = [on[0]];
    while (hold.length < 3 && hold.length < on.length) hold.push(on.reduce((m, i) => (far(i, hold) > far(m, hold) ? i : m), on[0]));
    [1, 2, 3].forEach((dof) => { out.push(`*ELEMENT, TYPE=SPRING1, ELSET=ESPR${dof}`); hold.forEach((n) => out.push(`${++e}, ${n + 1}`)); out.push(`*SPRING, ELSET=ESPR${dof}`, `${dof}`, '20.0'); });
    out.push('*SURFACE, NAME=SBILLET, TYPE=ELEMENT', ...skin(p.billet.tets).map(([i, face]) => `${i + 1}, S${face + 1}`)); for (const T of tools) out.push(`*SURFACE, NAME=S${T.name}, TYPE=ELEMENT`, ...T.surf);
    out.push('*MATERIAL, NAME=BILLET', '*DENSITY', mat.density.toExponential(4), '*ELASTIC', `${mat.E}, ${mat.nu}`, '*PLASTIC', ...Deck.plasticTable(job.matKey, job.tempC, 30, job.eps0).map((q) => `${q.stress.toFixed(3)}, ${q.pstrain.toFixed(6)}`), '*MATERIAL, NAME=TOOL', '*ELASTIC', '210000, 0.3', '*SOLID SECTION, ELSET=EBILLET, MATERIAL=BILLET');
    for (const T of tools) out.push(`*SOLID SECTION, ELSET=E${T.name}, MATERIAL=TOOL`);
    out.push('*SURFACE INTERACTION, NAME=DIEFACE', '*SURFACE BEHAVIOR, PRESSURE-OVERCLOSURE=LINEAR', String(job.stiff || 50000), ...(job.friction > 0 ? ['*FRICTION', `${f(job.friction)}, ${job.stick || 1000}`] : []));      // CalculiX refuses a friction of 0
    for (const T of tools) out.push(`*CONTACT PAIR, INTERACTION=DIEFACE, TYPE=${job.contact || 'NODE TO SURFACE'}`, `SBILLET, S${T.name}`);
    const fix = (T, move) => [1, 2, 3].map((k) => `N${T.name}, ${k}, ${k}, ${k === p.axis + 1 ? f(move) : '0.0'}`);
    const show = ['*NODE FILE, NSET=NBILLET, FREQUENCY=2', 'U', '*EL FILE, NSET=NBILLET, FREQUENCY=2', 'S, PEEQ', '*NODE PRINT, NSET=NPUNCH, TOTALS=ONLY', 'RF', '*END STEP'];
    /* At the edge of a die single nodes keep jumping between two faces of the tool. With the usual limits (0.5 % force, 16 iterations, 5 cuts) the
     * solver gives up there. Here: 2 % at first; from the 10th iteration on 20 % of the mean nodal force is enough for the worst single node. The
     * force on the punch stayed the same to 0.4 % with 5 and 20 %. */
    out.push('*STEP, NLGEOM, INC=2000', '*CONTROLS, PARAMETERS=TIME INCREMENTATION', '11, 14, 9, 40, 14, 4, , 25', '0.4, 0.5, 0.75, 0.85, , , 1.5', '*CONTROLS, PARAMETERS=FIELD', '0.02, 0.05, , , 0.2', '*STATIC', '0.005, 1.0, 1e-7, 0.05', '*BOUNDARY', ...fix(tools[1], 0), ...fix(tools[0], p.dir * job.strokeMm), ...show);
    /* second step: the tools are gone, the part springs back */
    if (job.springback) { out.push('*STEP, NLGEOM, INC=500', '*STATIC', '0.1, 1.0, 1e-7, 0.5'); for (const T of tools) out.push('*MODEL CHANGE, TYPE=CONTACT PAIR, REMOVE', `SBILLET, S${T.name}`); out.push(...show); }
    return { text: out.join('\n') + '\n', nBillet: nB, eBillet: eB, nodes: nodes.length };
  }

  return { meshGeo, readMesh, skin, gap, plan, deck };
})();

if (typeof module !== 'undefined') module.exports = Fea3D;
if (typeof window !== 'undefined') window.Fea3D = Fea3D;
