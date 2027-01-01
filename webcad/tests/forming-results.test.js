// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Forming Studio: are the numbers right? Loads against finite-element results of CalculiX 2.21 (the solver files of
 * fea-deck.js, whole part), extrusion against a textbook example, volume, work hardening, buckling, material values.
 * Run with: node webcad/tests/forming-results.test.js */
'use strict';
const path = require('path'); const js = (f) => require(path.join(__dirname, '..', 'js', f));
const FS = js('forming-studio.js'), FD = js('fea-deck.js'), FM = js('fea-materials.js');
let fails = 0; const say = (ok, n, t) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : '  ' + t)); if (!ok) fails++; };
const near = (n, a, b, part) => say(Math.abs(a / b - 1) <= part, n, `${a} instead of ${b}`), eq = (n, a, b) => say(JSON.stringify(a) === JSON.stringify(b), n, `${JSON.stringify(a)} instead of ${JSON.stringify(b)}`);
const up = (matKey, d0, l0, reduction, friction, eps0 = 0) => FS.calcStep({ mode: 'upset', matKey, d0, l0, reduction, friction, eps0 }, 1);

/* upsetting load [material, d, l, reduction, friction, earlier strain, solver kN] */
for (const [m, d, l, red, mu, e0, kn] of [['C1018', 12, 18, 0.45, 0.1, 0, 117.9], ['SS304', 12, 18, 0.45, 0.1, 0, 217.3], ['Ti6Al4V', 12, 18, 0.45, 0.1, 0, 244.3], ['Al6061', 12, 18, 0.45, 0.1, 0, 40.0], ['BrassC260', 12, 18, 0.45, 0.1, 0, 150.0], ['CopperC110', 12, 18, 0.45, 0.1, 0, 74.1],
  ['C1018', 10, 15, 0.4, 0, 0, 68.3], ['C1018', 10, 15, 0.4, 0.5, 0, 88.5], ['C1018', 10, 15, 0.75, 0.3, 0, 379.8], ['Al6061', 30, 8, 0.5, 0.15, 0, 482.7]]) near(`load ${m} d${d} l${l} ${red * 100}% mu ${mu}`, up(m, d, l, red, mu, e0).forceKN, kn, 0.03);
const two = FS.calcMultiStage(FS.defaultProject('twoBlow')); near('second blow: the metal is harder from the first', two.stages[1].peakForceKN, 212.1, 0.03);
eq('strain adds up over the stages', [two.stages[1].params.eps0.toFixed(3), two.stages[1].maxStrain.toFixed(3)], ['0.478', '1.346']);
const soft = FS.defaultProject('twoBlow'); soft.stages[1].anneal = true; const sf = FS.calcMultiStage(soft).stages[1]; eq('annealing before the second blow takes the hardness out', [sf.params.eps0, sf.peakForceKN < 0.95 * two.stages[1].peakForceKN], [0, true]);

/* pressure: the mean is force / area, the peak in the centre is higher */
for (const [d, l, red, mu] of [[4, 3.2, 0.8, 0.3], [10, 15, 0.4, 0.1], [10, 15, 0.4, 0]]) { const s = up('C1018', d, l, red, mu); near(`mean pressure = force / area, mu ${mu}`, s.avgPressureMPa, s.forceKN * 1000 / s.area, 1e-9); say(mu ? s.diePressureMPa > s.avgPressureMPa : Math.abs(s.diePressureMPa - s.sig) < 1e-9, `peak pressure, mu ${mu}`, `${s.diePressureMPa} ${s.avgPressureMPa}`); }
{ const a = up('C1018', 10, 15, 0.4, 1e-7), b = up('C1018', 10, 15, 0.4, 0.002), c = up('C1018', 10, 15, 0.4, 0.004); say(b.forceKN > a.forceKN && Math.abs((c.forceKN - a.forceKN) / (b.forceKN - a.forceKN) - 2) < 0.02, 'very small friction: no jump', [a, b, c].map((s) => s.forceKN).join()); }

/* extrusion: billet 25 x 75 to 12.5, K 415, n 0.18; ram pressure 373 (0.8 + 1.5 ln 4 + 2L/D) with a sticking container */
FS.MATERIALS.TESTBAR = { ...FS.MATERIALS.C1018, key: 'TESTBAR', K: 415, n: 0.18, yieldMPa: 1 };
const ex = (friction, f, o = {}) => FS.calcStep({ mode: 'extrude', matKey: 'TESTBAR', d0: 25, l0: 75, dExit: 12.5, pushFrac: 1, friction, ...o }, f);
near('extrusion, sticking container, L 75', ex(0.5, 0.5).diePressureMPa, 3312, 0.005); near('extrusion, sticking container, L 25', ex(0.5, 2 / 3).avgPressureMPa, 1820, 0.005); near('extrusion without friction', ex(0, 0.5).avgPressureMPa, 1074, 0.005);
say(ex(0.05, 0.5).diePressureMPa > 1074 && ex(0.05, 0.5).diePressureMPa < ex(0.1, 0.5).diePressureMPa && ex(0.1, 0.5).diePressureMPa < 3312, 'friction lies between', ''); near('work = force x way without friction', ex(0, 1).workKJ, 1074 * Math.PI * 156.25 * 75 / 1e6, 0.005);
/* cold wire instead of a billet: its own formula, only when it is asked for */
{ const w = (wire, o) => ex(0.1, 0.5, { d0: 10, l0: 40, dExit: 7, wire, ...o }), M = { K: 415, n: 0.18 }; near('free wire', w(0).diePressureMPa, FS.wirePressure(M, 0.1, 10, 7, 0), 1e-9); near('held wire: the load falls as less of it rubs', w(40).avgPressureMPa, FS.wirePressure(M, 0.1, 10, 7, 20), 1e-9); eq('held needs more than free, a billet stays as it was', [w(40).diePressureMPa > w(0).diePressureMPa, w(undefined).diePressureMPa === w(null).diePressureMPa, w(undefined).diePressureMPa > 2 * w(0).diePressureMPa], [true, true, true]);
  const keep = FS.sanitizeProject({ stages: [{ mode: 'extrude', wire: 0 }, { mode: 'extrude', wire: '12' }, { mode: 'extrude' }, { mode: 'extrude', wire: '' }] }).stages.map((q) => q.wire); eq('a project keeps it', keep, [0, 12, undefined, undefined]); }
delete FS.MATERIALS.TESTBAR;

/* no metal gets lost, whatever the order of the stages */
const E = FS.calcMultiStage(FS.defaultProject('extrude')); eq('extrusion: head and shank', E.stages.map((s) => [s.partIn, s.partOut]), [['Ø16.0×34.0', 'Ø16.0×17.0 + Ø12.0×30.2'], ['Ø16.0×17.0 + Ø12.0×30.2', 'Ø21.0×9.9 + Ø12.0×30.2']]);
eq('the head end was not strained by the extrusion', E.stages[1].params.eps0, 0); near('peak load is the load at the start', E.stages[0].peakForceKN, FS.calcStep(E.stages[0].params, 0).peakForceKN, 1e-9);
for (const modes of [['extrude', 'heading', 'upset'], ['extrude', 'extrude', 'heading'], ['upset', 'extrude', 'heading']]) for (const pushFrac of [0.3, 1]) { const p = FS.sanitizeProject({ d0: 20, l0: 40, stages: modes.map((mode, i) => ({ mode, pushFrac, dExit: 16 - 3 * i, reduction: 0.3 })) }); const s = FS.calcMultiStage(p); say(s.stages.every((q) => Math.abs(q.volumeOutMm3 / s.billet.volumeMm3 - 1) < 1e-9), `volume stays: ${modes.join(', ')} ${pushFrac}`, s.stages.map((q) => q.volumeOutMm3).join()); }
eq('an exit that is not smaller is refused', FS.calcMultiStage(FS.sanitizeProject({ d0: 10, l0: 20, stages: [{ mode: 'extrude', dExit: 12 }] })).overallStatus, 'RISK');

/* buckling counts for several blows too */
const bend = (n, q) => FS.calcMultiStage(FS.sanitizeProject({ d0: 10, l0: 10 * q, stages: Array.from({ length: n }, () => ({ mode: 'upset', reduction: 0.35, capacityKN: 50000 })) })).stages[0].status;
eq('buckling', [[1, 2], [1, 3], [1, 5], [2, 3.6], [2, 4.6], [2, 10], [3, 4], [3, 5], [3, 7]].map(([n, q]) => bend(n, q)), ['PASS', 'WARN', 'RISK', 'PASS', 'RISK', 'RISK', 'PASS', 'WARN', 'RISK']);

/* material rows agree with themselves and with the other two lists */
for (const [k, m] of Object.entries(FS.MATERIALS)) { if (m.uts) { near(`${k}: tensile strength of the curve`, m.K * (m.n / Math.E) ** m.n, m.uts, 0.2); say(m.yieldMPa < m.uts, `${k}: yield below tensile strength`, ''); } for (const [n, o] of [['solver', FD.ELASTIC_PROPS[k]], ['database', FM.DB[k]]]) eq(`${k}: same curve in the ${n} list`, [o.K, o.n], [m.K, m.n]); eq(`${k}: same yield for the solver`, FD.ELASTIC_PROPS[k].yieldMPa, m.yieldMPa); }
eq('the tensile strength is given for these', Object.values(FS.MATERIALS).filter((m) => m.uts).length, 74);

/* the material that is picked is the material that is calculated: with the same n the load goes with K, and no two materials share a load */
const load = (matKey) => FS.calcMultiStage({ ...FS.defaultProject('heading'), matKey }).stages[0].peakForceKN, loads = Object.keys(FS.MATERIALS).map(load);
{ const all = Object.keys(FS.MATERIALS), first = all.filter((k) => !FM.DB[k].use), size = (l) => new Set(l).size;      // two pairs of the newer alloys are nearly the same steel and share a curve: 17-4 and 15-5 PH, 4130 and 34CrMo4
  eq('every material gives a load of its own', [first.length, size(first.map((k) => load(k).toFixed(6)))], [50, 50]); eq('every curve gives a load of its own', size(loads.map((x) => x.toFixed(6))), size(all.map((k) => `${FM.DB[k].K} ${FM.DB[k].n}`))); eq('only two pairs share a curve', all.length - size(all.map((k) => `${FM.DB[k].K} ${FM.DB[k].n}`)), 2); } near('1006 against copper', load('C1006') / load('CopperC110'), 1.325 * 0.7985 ** -0.04, 0.02);
near('6061 against 1100, both n = 0.20', load('Al6061') / load('Al1100'), 205 / 180, 1e-6); eq('die steel is no billet', FS.sanitizeProject({ matKey: 'H13' }).matKey, 'C1018');
eq('the report says when a material is not confirmed', ['SS304', 'SS316L'].map((matKey) => /not confirmed/.test(FS.reportCSV({ ...FS.defaultProject('heading'), matKey }))), [false, true]);

/* a material of the user */
{ const c = FM.fromCertificate({ rm: 568, rp: 215, ag: 56.8, E: 193000 }); near('certificate: n is the true uniform strain', c.n, Math.log(1.568), 1e-9); near('certificate: the curve has that tensile strength', c.K * (c.n / Math.E) ** c.n, 568, 1e-9); near('certificate of 304 gives the published K', c.K, 1275, 0.01); }
{ const c = FM.fromCertificate({ rm: 300, rp: 150 }); near('yield and tensile strength only: both are met', c.K * (0.002 + 150 / 205000) ** c.n, 150, 1e-6); near('... and the tensile strength', c.K * (c.n / Math.E) ** c.n, 300, 1e-6); }
eq('a certificate that cannot be is refused', [{ rm: 300, rp: 310 }, { rp: 200 }, { rm: 300 }, { rm: 300, ag: 200 }].map((q) => Boolean(FM.fromCertificate(q).error)), [true, true, true, true]);
{ const T = []; for (let e = 0.001; e < 0.6; e += 0.01) T.push({ strain: e, stress: 700 * e ** 0.22 }); const tru = T.map((q) => ({ strain: q.strain + q.stress / 205000, stress: q.stress })), eng = tru.map((q) => ({ strain: (Math.exp(q.strain) - 1) * 100, stress: q.stress / Math.exp(q.strain) }));
  const a = FM.fitCurve(tru), b = FM.fitCurve(eng, { engineering: true }), bad = FM.fitCurve(T.map((q) => ({ strain: q.strain, stress: 500 - 300 * q.strain })));
  near('test curve, true values: K', a.K, 700, 1e-3); near('test curve, true values: n', a.n, 0.22, 1e-3); near('test curve, force / first area, percent: K', b.K, 700, 1e-3); near('... n', b.n, 0.22, 2e-3); eq('... only up to the largest force', [b.percent, b.strainTo < 0.24], [true, true]);
  eq('CSV with comma, semicolon and decimal comma, tab', ['a,b\n0.1,200.5', 'a;b\n0,1;200,5', '0.1\t200.5'].map((t) => FM.parseMaterialCSV(t)), Array(3).fill([{ strain: 0.1, stress: 200.5 }]));
  eq('a falling or too short curve is refused', [Boolean(bad.error), Boolean(FM.fitCurve(tru.slice(0, 3)).error)], [true, true]); }
{ const base = FS.defaultProject('heading'), as = (o) => ({ ...base, matKey: 'OWN', ownMat: { name: 'Bar 7', kind: 'Steel', K: 620, n: 0.25, yieldMPa: 220, how: 'values', ...o } }), kn = (p) => FS.calcMultiStage(p).stages[0].peakForceKN;
  near('own material with the values of 1018 gives the load of 1018', kn(as({})), load('C1018'), 1e-9); near('the load goes with K', kn(as({ K: 1240, yieldMPa: 440 })) / load('C1018'), 2, 1e-9);
  const p = FS.sanitizeProject(as({ K: 900, n: 0.3 })), q = FS.sanitizeProject(JSON.parse(JSON.stringify(p))); eq('own material is saved with the study', [q.matKey, q.ownMat], ['OWN', p.ownMat]); eq('the solver file has it', +FD.buildAxisymDeck({ d0: 10, l0: 15, matKey: 'OWN', reduction: 0.4, eps0: 0.5 }).match(/\*PLASTIC\n([\d.]+)/)[1], +(900 * 0.5 ** 0.3).toFixed(3));
  const key = () => js('forming-checks.js').stageKey({ d0: 10, matKey: 'OWN' }), k1 = key(); FS.sanitizeProject(as({ K: 901, n: 0.3 })); eq('a solved stage no longer counts when the own material changes', key() === k1, false);
  eq('the report names it and says where it comes from', /Own: Bar 7/.test(FS.reportCSV(as({ how: 'strengths' }))) && /up to 30 % higher/.test(FS.reportCSV(as({ how: 'strengths' }))), true);
  FS.sanitizeProject(as({ name: '<img src=x onerror=alert(1)>' })); eq('no markup in the name', /[<>]/.test(FM.DB.OWN.name), false);
  eq('nonsense is not taken', [FS.sanitizeProject(as({ K: -5 })).matKey, FM.DB.OWN], ['C1018', undefined]); eq('the list has no own material now', FM.billetKeys().length, 110); }

/* solver files */
const deck = (o) => FD.buildAxisymDeck({ d0: 10, l0: 15, matKey: 'C1018', reduction: 0.4, ...o });
eq('friction goes into the solver file', [0, 0.1, 0.3].map((mu) => (deck({ friction: mu }).match(/\*FRICTION\n([\d.]+)/) || [0, NaN])[1]).map(Number), [NaN, 0.1, 0.3]);
eq('earlier strain goes into the solver file', [0, 0.5].map((e) => +deck({ eps0: e }).match(/\*PLASTIC\n([\d.]+)/)[1]), [220, +(620 * 0.5 ** 0.25).toFixed(3)]);
{ const t = deck({ friction: 0.1 }), n = t.match(/\*NODE, NSET=NALL\n([\s\S]*?)\n\*/)[1].split('\n').map((l) => +l.split(',')[0]); eq('nodes are numbered without gaps', n, n.map((_, i) => i + 1)); eq('one heading', t.match(/\*HEADING/g).length, 1); }
eq('the ring has a bore', /^1, 4\.50*, 0, 0$/m.test(FD.buildBenchmarkDeck('ring').inp), true);
const dat = ' total force (fx,fy,fz) for set NTOP and time  1.0000000E+00\n\n        1.0E-12 -3.209490E+02 -4.0E-12\n'; near('forces of the 2 degree slice become those of the part', FD.parseDatForces(dat, FD.AXISYM_FORCE_SCALE)[0].forceKN, 57.77, 0.001);
near('self-test: solver gave 36.13 kN', FD.selfTestForceKN(), 36.13, 0.01);
console.log(fails ? `${fails} failed` : 'All passed'); process.exit(fails ? 1 : 0);
