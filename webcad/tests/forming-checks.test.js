// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Defects and tool life: what a solver result says, what a formula says, and what is honestly left open.
 * Run with: node webcad/tests/forming-checks.test.js */
'use strict';
const C = require('../js/forming-checks.js'), FS = require('../js/forming-studio.js'), D = require('../js/fea-deck.js'), FP = require('../js/fea-physics.js');
let fails = 0; const ok = (n, v, note = '') => { console.log((v ? 'PASS ' : 'FAIL ') + n + (v ? '' : `  ${note}`)); if (!v) fails++; }, near = (n, a, b, e) => ok(n, Math.abs(a - b) <= e, `${a} instead of ${b}`);

const project = (o = {}) => FS.sanitizeProject({ name: 'Pin', d0: 12, l0: 18, matKey: 'C1018', moldFit: { interferenceMm: 0.08 }, stages: [{ name: 'Head', mode: 'heading', reduction: 0.5, friction: 0.1, capacityKN: 900 }], ...o });
const P = project(), st = FS.calcMultiStage(P).stages[0], get = (l, id) => l.find((q) => q.id === id);

/* the solved part, made by hand: 9 mm high; radius at the faces 7, in the middle R + bulge; the outermost side node lies on the die */
const mesh = D.axisymMesh({ d0: 12, l0: 18, nr: 6, nz: 12 }), R = 6 * Math.sqrt(2);
const solved = (face, wide, notch = 0) => mesh.nodes.map((n) => { const s = n.z / 18, w = face + (wide - face) * Math.sin(Math.PI * s), rim = Math.abs(n.r - 6) < 1e-9, r = (n.r / 6) * w - (rim && Math.abs(s - 0.5) < 0.01 ? notch : 0); return { id: n.id, x: n.r, y: n.z, ux: r - n.r, uy: -n.z / 2, mises: 700 + n.r, peeq: 0.7 }; });
const sum = (nodes, o = {}) => C.summary({ params: st.params, mesh, nodes, peakKN: 150, reached: 1, density: 'medium', ...o });

const a = sum(solved(7.6, 8.9)); near('height of the formed part', a.heightMm, 9, 1e-6); near('cylinder of the same volume', a.cylinderR, R, 1e-3); ok('edge stays inside it: shortest way to the metal', a.edgeGapMm > 0.75 && a.edgeGapMm < R - 7.6, String(a.edgeGapMm)); near('widest place', a.maxR, 8.9, 1e-6); near('largest stress', a.maxMises, 706, 1e-6);
ok('only numbers are kept, no mesh', JSON.stringify(a).length < 600 && !Object.values(a).some((v) => v && typeof v === 'object'));
const none = C.stageChecks(st, null, P.moldFit); ok('without the solver: edge and folds are left open, not passed', get(none, 'edge').status === 'OPEN' && get(none, 'fold').status === 'OPEN');
const L = C.stageChecks(st, a, P.moldFit); ok('the edge misses 0.8 mm: warning with the size', get(L, 'edge').status === 'WARN' && /0\.81 mm/.test(get(L, 'edge').text), JSON.stringify(get(L, 'edge'))); ok('smooth side: no fold, and it says how small one could be', get(L, 'fold').status === 'PASS' && /smaller than an element/.test(get(L, 'fold').text), JSON.stringify(get(L, 'fold')));
ok('an even cylinder passes', get(C.stageChecks(st, sum(solved(R, R)), P.moldFit), 'edge').status === 'PASS');
ok('a deep notch in the side is a risk', get(C.stageChecks(st, sum(solved(7.6, 8.9, 3)), P.moldFit), 'fold').status === 'RISK', JSON.stringify(sum(solved(7.6, 8.9, 3))));
ok('stopped half way: no statement about the part', get(C.stageChecks(st, { ...a, reached: 0.6 }, P.moldFit), 'edge').status === 'OPEN');
const other = FS.calcMultiStage(project({ stages: [{ ...P.stages[0], reduction: 0.55 }] })).stages[0]; ok('a changed stage does not take the old result', get(C.stageChecks(other, a, P.moldFit), 'edge').status === 'OPEN');
const slim = FS.calcMultiStage(project({ l0: 60 })).stages[0]; ok('too long for one blow: folds are a risk without any solver', get(C.stageChecks(slim, null, {}), 'fold').status === 'RISK');

/* tools */
const q = { rIn: 6, rInt: 14.4, rOut: 28.8, interferenceMm: 0.06, pressureMPa: 900 }, s = C.dieStress(q), lame = FP.lameShrinkFit({ rInner: 6, rInterface: 14.4, rOuter: 28.8, interferenceMm: 0.06 }); near('without load: the shrink fit of the Dies page', s.boreRest, lame.hoopInnerMPa, 1e-6); near('and its ring', s.ringRest, lame.hoopRingMPa, 1e-6);
const one = C.dieStress({ ...q, interferenceMm: 0, E1: 210000, E2: 210000 }); ok('ring and insert are pushed outwards by the load', one.boreLoad > 0 && one.ringLoad > 0 && one.ringRest === 0);
ok('no interference: tension in the carbide is a risk', get(C.stageChecks(st, null, { interferenceMm: 0 }), 'insert').status === 'RISK', JSON.stringify(get(C.stageChecks(st, null, { interferenceMm: 0 }), 'insert')));
ok('too much interference: the ring is a risk', get(C.stageChecks(st, null, { interferenceMm: 0.3 }), 'ring').status === 'RISK'); ok('wear and life are called assumed', /assumed/.test(get(L, 'wear').text) && /assumed/.test(get(L, 'ring').text) && /not a release/.test(C.DISCLAIMER));
const ex = FS.calcMultiStage(project({ stages: [{ name: 'Shank', mode: 'extrude', dExit: 9, pushFrac: 0.5, friction: 0.05, capacityKN: 900 }] })).stages[0]; ok('extrusion: not looked at', ['edge', 'fold'].every((id) => get(C.stageChecks(ex, null, {}), id).status === 'OPEN'));

/* kept with the project and shown in the reports */
const kept = FS.sanitizeProject(JSON.parse(JSON.stringify({ ...P, feaSummary: [a, { key: 'x' }, null, { ...a, peakKN: 'much' }] }))); ok('the numbers survive saving; broken ones do not', kept.feaSummary.length === 1 && JSON.stringify(kept.feaSummary[0]) === JSON.stringify(C.clean([a])[0])); ok('many results: only the last ones', C.clean(Array(50).fill(a)).length === 8);
const csv = FS.reportCSV(kept), html = FS.reportHTML({ ...kept, name: '<b>x' }); ok('CSV: checks, solver numbers, disclaimer', /Edge filled,WARN/.test(csv) && /150\.0 kN/.test(csv) && csv.includes('not a release')); ok('HTML: the same, and names stay text', /Defects &amp; Tool Life/.test(html) && /150\.0 kN/.test(html) && !html.includes('<b>x')); ok('report without a solver run says open', /Edge filled,OPEN/.test(FS.reportCSV(P)));
console.log(fails ? `${fails} FAILED` : 'All passed'); process.exit(fails ? 1 : 0);
