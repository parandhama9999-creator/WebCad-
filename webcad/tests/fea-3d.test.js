// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* From the meshes of real solids to a solver file: which mesh is which solid, direction of the punch, touching, skin, rigid tools.
 * The meshes are made here in the form gmsh writes them. Run with: node webcad/tests/fea-3d.test.js */
'use strict';
const F = require('../js/fea-3d.js');
let fails = 0; const eq = (n, a, b) => { const ok = JSON.stringify(a) === JSON.stringify(b); console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : `  ${JSON.stringify(a)} instead of ${JSON.stringify(b)}`)); if (!ok) fails++; };
const fault = (f) => { try { f(); return 'no fault'; } catch (e) { return e.message; } };

const gmshText = require('./fixtures/gmsh-boxes.js');
/* workpiece 10 x 10 x 20 standing on a die, punch 1.5 above it, die 0.5 below it; the axis can be turned */
const turn = (p, q) => [0, 1, 2].map((k) => p[(k + q) % 3]), solid = (role, lo, hi) => ({ role, name: role, lo, hi, size: hi.map((x, k) => x - lo[k]), center: hi.map((x, k) => (x + lo[k]) / 2) });
const make = (q = 0, flip = 1) => { const S = (role, lo, hi) => { const a = turn([lo[0], lo[1], lo[2] * flip], q), b = turn([hi[0], hi[1], hi[2] * flip], q); return solid(role, a.map((x, k) => Math.min(x, b[k])), a.map((x, k) => Math.max(x, b[k]))); }; return [S('punch', [-12, -12, 21.5], [12, 12, 30]), S('billet', [-5, -5, 0], [5, 5, 20]), S('die', [-12, -12, -8], [12, 12, -0.5])]; };
const meshOf = (S) => F.readMesh(gmshText([{ tag: 2, ...S[1] }], 2), gmshText([{ tag: 1, ...S[0] }, { tag: 3, ...S[2] }], 1));

const S = make(), m = meshOf(S);
eq('three solids, 48 tetrahedra each, in the order of the STEP file', m.vols.map((v) => [v.tag, v.tets.length, v.tets[0].length]), [[1, 48, 4], [2, 48, 10], [3, 48, 4]]);
eq('skin: two triangles on every outer square', F.skin(m.vols[1].tets).length, 48);
const p = F.plan(m, S); eq('punch comes down along Z; both tools are brought into touch', [p.axis, p.dir, +p.toPunch.toFixed(6), +p.toDie.toFixed(6), p.height], [2, -1, 1.5, 0.5, 20]);
for (const [q, flip, want] of [[1, 1, [1, -1]], [2, 1, [0, -1]], [0, -1, [2, 1]]]) { const s = make(q, flip), r = F.plan(meshOf(s), s); eq(`direction of the punch: ${'XYZ'[r.axis]} ${r.dir}`, [r.axis, r.dir, +r.toPunch.toFixed(6), +r.toDie.toFixed(6)], [...want, 1.5, 0.5]); }

const shift = (s, k, d) => s.map((x, i) => (i === k ? solid(x.role, x.lo.map((v, a) => v + (a === 2 ? d : 0)), x.hi.map((v, a) => v + (a === 2 ? d : 0))) : x));
const low = shift(S, 0, -4); eq('solids inside each other are told', /overlap by 2\.50 mm/.test(fault(() => F.plan(meshOf(low), low))), true);
const wrong = [S[1], S[0], S[2]].map((x, i) => ({ ...x, role: S[i].role })); eq('a mesh that does not fit its solid is told', /does not fit the solid/.test(fault(() => F.plan(m, wrong))), true);
eq('missing or double roles are told', [fault(() => F.plan(m, S.map((x) => ({ ...x, role: x.role === 'die' ? 'punch' : x.role })))), fault(() => F.plan(m, S.slice(0, 2)))], ['exactly one solid must be the punch', 'gmsh meshed 3 volumes, the drawing has 2 solids']);
const side = S.map((x, i) => (i ? x : solid('punch', [20, -5, 21.5], [30, 5, 30]))); eq('a punch that would pass the workpiece is told', /punch does not meet/.test(fault(() => F.plan(meshOf(side), side))), true);

const d = F.deck(m, p, { matKey: 'SS304', tempC: 20, eps0: 0.2, friction: 0.12, strokeMm: 6 }), block = (h) => { const i = d.text.indexOf(h + '\n'); return d.text.slice(i + h.length + 1, d.text.indexOf('\n*', i + 1)).split('\n'); };
const nodes = new Map(block('*NODE, NSET=NALL').map((l) => { const v = l.split(',').map(Number); return [v[0], v.slice(1)]; })), Z = (set) => { const z = block(set).join(' ').split(',').map((x) => nodes.get(+x)[2]); return [Math.min(...z), Math.max(...z)]; };
eq('the tools touch the workpiece now, the workpiece stays', [Z('*NSET, NSET=NPUNCH')[0], Z('*NSET, NSET=NDIE')[1], Math.max(...[...nodes].filter(([i]) => i <= d.nBillet).map(([, q]) => q[2]))], [20, 0, 20]);
eq('every element has its nodes, every set its elements', [block('*ELEMENT, TYPE=C3D10, ELSET=EBILLET').length, d.text.match(/\d+(?=, S[1-4]\n)/g).every((x) => new RegExp(`\n${x}, \\d+, \\d+, \\d+, \\d+`).test(d.text))], [48, true]);
eq('only the side of a tool that can see the workpiece is there', [block('*SURFACE, NAME=SPUNCH, TYPE=ELEMENT').length, block('*SURFACE, NAME=SBILLET, TYPE=ELEMENT').length], [8, 48]);
eq('the solver gets the limits that bring a closed die to the end', d.text.split('*STEP, NLGEOM, INC=2000\n')[1].split('\n*STATIC')[0].split('\n'), ['*CONTROLS, PARAMETERS=TIME INCREMENTATION', '11, 14, 9, 40, 14, 4, , 25', '0.4, 0.5, 0.75, 0.85, , , 1.5', '*CONTROLS, PARAMETERS=FIELD', '0.02, 0.05, , , 0.2']);
eq('die stands still, punch goes the stroke', d.text.split('*STATIC')[1].split('*NODE FILE')[0].trim().split('\n').slice(2), ['NDIE, 1, 1, 0.0', 'NDIE, 2, 2, 0.0', 'NDIE, 3, 3, 0', 'NPUNCH, 1, 1, 0.0', 'NPUNCH, 2, 2, 0.0', 'NPUNCH, 3, 3, -6']);
eq('friction and strain-hardened material', [/\*FRICTION\n0\.12, /.test(d.text), +block('*PLASTIC')[0].split(',')[0] > 550], [true, true]);

const sb = F.deck(m, p, { matKey: 'C1018', tempC: 20, eps0: 0, friction: 0.1, strokeMm: 6, springback: true }).text; eq('springback: a second step without both tools', [sb.split('*END STEP').length - 1, (sb.split('*END STEP')[1].match(/REMOVE\nSBILLET, S(PUNCH|DIE)/g) || []).length], [2, 2]);
const held = [...d.text.matchAll(/\*ELEMENT, TYPE=SPRING1, ELSET=ESPR1\n(.*)\n(.*)\n(.*)\n/g)][0].slice(1).map((l) => nodes.get(+l.split(',')[1])); eq('the soft springs stand on the die, far apart', [held.map((q) => q[2]), Math.hypot(held[0][0] - held[1][0], held[0][1] - held[1][1]) > 9], [[0, 0, 0], true]);
const g = F.meshGeo(S, 'fine'); eq('gmsh scripts: each keeps its own solids', [/Volume\{1, 3\}; \}/.test(g.billet), /Volume\{2\}; \}/.test(g.tools), /ElementOrder = 2/.test(g.billet), /ElementOrder = 1/.test(g.tools), /MeshSizeMax = 1\.8;/.test(g.billet)], [true, true, true, true, true]);
console.log(fails ? `${fails} failed` : 'All passed'); process.exit(fails ? 1 : 0);
