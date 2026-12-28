// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Solves the solver files of Forming Studio with the CalculiX that is installed on this computer and compares the results with
 * formulas. Nothing is made up: without ccx it says so and stops.
 *   node tools/run-fea-benchmarks.js            prints the table (about a minute)
 *   node tools/run-fea-benchmarks.js --long     also three heading dies with bore and pin in 3D (about 15 minutes)
 *   node tools/run-fea-benchmarks.js --write    also writes it into docs/FEA-VALIDATION.md
 * With gmsh on the computer the 3D cases are solved too.
 *   CCX=C:\path\ccx.exe GMSH=C:\path\gmsh.exe node tools/...     when they are not on the PATH */
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), { spawn, spawnSync } = require('child_process');
const js = (f) => require(path.join(__dirname, '..', 'webcad', 'js', f));
const FD = js('fea-deck.js'), FS = js('forming-studio.js'), FP = js('fea-physics.js'), F3 = js('fea-3d.js'), FV = js('fea-view.js'), FR = js('fea-remesh.js');
const CCX = process.env.CCX || 'ccx', DOC = path.join(__dirname, '..', 'docs', 'FEA-VALIDATION.md');
const ver = spawnSync(CCX, ['-v'], { encoding: 'utf8' });
if (ver.error) { console.log(`CalculiX was not found (${CCX}). Nothing was solved. Install ccx, or set CCX to its path, and run this again.`); process.exit(2); }
const GMSH = process.env.GMSH || 'gmsh', gv = spawnSync(GMSH, ['--version'], { encoding: 'utf8' }), gmsh = gv.error ? '' : `${gv.stdout || ''}${gv.stderr || ''}`.trim(), LONG = process.argv.includes('--long');
const version = ((ver.stdout || '') + (ver.stderr || '')).match(/Version\s+([\d.]+)/i);

/* solves one file in a folder of its own */
function solve(inp) {
  return new Promise((done) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cadora-bench-')); fs.writeFileSync(path.join(dir, 'job.inp'), inp);
    const p = spawn(CCX, ['job'], { cwd: dir, env: { ...process.env, OMP_NUM_THREADS: '1' } }), t = setTimeout(() => p.kill(), LONG ? 5400000 : 180000); let log = '';
    p.stdout.on('data', (d) => { log = (log + d).slice(-20000); }); p.stderr.on('data', () => {});
    p.on('close', () => { clearTimeout(t); const f = (x) => { try { return fs.readFileSync(path.join(dir, 'job.' + x), 'utf8'); } catch { return ''; } }; const r = { frd: f('frd'), dat: f('dat'), ok: /Job finished/.test(log), log }; fs.rmSync(dir, { recursive: true, force: true }); done(r); });
  });
}
/* last block of a result: { node: [values] } */
function field(frd, name) {
  const o = {}; let on = false;
  for (const l of frd.split('\n')) {
    if (l.startsWith(' -4  ' + name)) { on = true; for (const k in o) delete o[k]; } else if (l.startsWith(' -3')) on = false; else if (on && l.startsWith(' -1')) o[+l.slice(3, 13)] = (l.slice(13).match(/.{12}/g) || []).map(Number);
  }
  return o;
}
/* solids made by gmsh, written as STEP, meshed and pressed together like those of the drawing */
function press3D(shapes, solids, job) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cadora-bench-')), run = (...a) => { const q = spawnSync(GMSH, a, { cwd: dir, encoding: 'utf8' }); if (q.status) throw new Error('gmsh: ' + (q.stdout + q.stderr).split('\n').filter((l) => /^Error/.test(l)).join(' ')); };
  try {
    fs.writeFileSync(path.join(dir, 'parts.geo'), `SetFactory("OpenCASCADE");\n${shapes}\n`); run('parts.geo', '-0', '-o', 'assembly.step', '-format', 'step'); const G = F3.meshGeo(solids, 'coarse');
    const texts = ['billet', 'tools'].map((k) => { fs.writeFileSync(path.join(dir, k + '.geo'), G[k]); run('-3', k + '.geo', '-o', k + '.inp', '-format', 'inp'); return fs.readFileSync(path.join(dir, k + '.inp'), 'utf8'); });
    const mesh = F3.readMesh(...texts), deck = F3.deck(mesh, F3.plan(mesh, solids), { matKey: 'C1018', tempC: 20, eps0: 0, friction: 0.1, ...job }); return solve(deck.text).then((r) => ({ ...r, nBillet: deck.nBillet }));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
/* result files in the form the desktop app gives them to the page: every time step and the elements */
function answer(r) {
  const nodes = [], quads = [], frames = []; let mode = '', now = null, el = false; const vals = (l) => (l.slice(13).match(/.{12}/g) || []).map(Number);
  for (const l of r.frd.split('\n')) {
    if (l.startsWith('    2C')) mode = 'n'; else if (l.startsWith('    3C')) mode = 'e'; else if (l.startsWith('  100C')) { const t = +l.slice(12, 24); if (!now || now.time !== t) frames.push(now = { time: t, U: {}, S: {}, P: {} }); mode = ''; }
    else if (l.startsWith(' -4')) mode = / DISP/.test(l) ? 'U' : / STRESS/.test(l) ? 'S' : / PE/.test(l) ? 'P' : ''; else if (l.startsWith(' -3')) mode = '';
    else if (mode === 'n' && l.startsWith(' -1')) { const v = vals(l); nodes.push({ id: +l.slice(3, 13), x: v[0], y: v[1], z: 0 }); }
    else if (mode === 'e') { if (l.startsWith(' -1')) el = +l.trim().split(/\s+/)[2] === 9; else if (el && l.startsWith(' -2')) quads.push(l.trim().split(/\s+/).slice(1, 5).map(Number)); }
    else if (now && mode && l.startsWith(' -1')) now[mode][+l.slice(3, 13)] = vals(l);
  }
  const mis = (s) => (s ? Math.sqrt(((s[0] - s[1]) ** 2 + (s[1] - s[2]) ** 2 + (s[2] - s[0]) ** 2) / 2 + 3 * (s[3] ** 2 + s[4] ** 2 + s[5] ** 2)) : 0), data = (f) => nodes.flatMap(({ id }) => { const u = f.U[id] || [0, 0, 0]; return [u[0], u[1], u[2], mis(f.S[id]), (f.P[id] || [0])[0]]; });
  const row = new Map(nodes.map((n, i) => [n.id, i])), fr = frames.filter((f) => f.time > 0).map((f) => ({ time: f.time, data: data(f) }));
  return { nodes, frames: fr, last_time: fr.length ? fr[fr.length - 1].time : 0, surface: { node_ids: nodes.map((n) => n.id), indices: quads.flatMap(([p, q, s, t]) => [p, q, s, p, s, t]).map((i) => row.get(i)) }, forces: forces(r).map((q) => ({ time: q.time, force_kn: q.forceKN })), elapsed_ms: 0 };
}
const box3 = (role, size, center) => ({ role, name: role, size, center }), plates = [box3('punch', [28, 28, 6], [0, 0, 20]), box3('die', [28, 28, 6], [0, 0, -5])], PLATES = 'Cylinder(2)={0,0,17, 0,0,6, 14}; Cylinder(3)={0,0,-8, 0,0,6, 14};';
const forces3 = (r) => FD.parseDatForces(r.dat.replace(/^\s*(\S+)\s+\S+\s+(\S+)\s*$/gm, '$1 $2 0'), 1), peak3 = (r) => { const f = forces3(r); return f.length && f[f.length - 1].time > 0.999 ? Math.max(...f.map((q) => q.forceKN)) : NaN; };      // the punch goes along Z
const forces = (r) => FD.parseDatForces(r.dat, FD.AXISYM_FORCE_SCALE).filter((q) => q.time <= 1 + 1e-9), peak = (r) => Math.max(0, ...forces(r).map((q) => q.forceKN));
const rows = [], add = (what, solver, ref, limit, unit, note = '') => rows.push({ what, solver, ref, dev: solver / ref - 1, limit, unit, note, ok: Number.isFinite(solver) && Math.abs(solver / ref - 1) <= limit });
const says = (what, value, ok) => rows.push({ what, text: value, ok });
const up = (o) => ({ d0: 10, l0: 15, matKey: 'C1018', reduction: 0.3, friction: 0.1, meshDensity: 'medium', ...o });
const load = (p) => FS.calcStep({ mode: 'upset', ...p }, 1).forceKN;

const jobs = [
  async () => add('Self-test, 15 % without friction', peak(await solve(FD.buildSelfTestDeck())), FD.selfTestForceKN(), 0.03, 'kN', 'exact force'),
  ...[['1018, 30 %, friction 0.10', {}], ['1018, 60 %, friction 0.12', { reduction: 0.6, friction: 0.12 }], ['1018, 75 %, friction 0.30', { reduction: 0.75, friction: 0.3 }], ['1018, 40 %, friction 0.50', { reduction: 0.4, friction: 0.5 }], ['1018, second blow 58 % after a strain of 0.478', { d0: 12.7, l0: 22.32, reduction: 0.58, friction: 0.08, eps0: 0.478 }]]
    .map(([n, o]) => async () => { const p = up(o); add(`Upsetting ${n}`, peak(await solve(FD.buildAxisymDeck(p))), load(p), 0.05, 'kN', 'formula of Forming Studio'); }),
  ...Object.keys(FD.ELASTIC_PROPS).map((matKey) => async () => { const p = up({ matKey, meshDensity: 'coarse' }); add(`Upsetting ${matKey}, 30 %, friction 0.10`, peak(await solve(FD.buildAxisymDeck(p))), load(p), 0.05, 'kN', 'formula of Forming Studio'); }),
  async () => {
    const p = up({ d0: 18, dInner: 9, l0: 6, matKey: 'Al6061', reduction: 0.35 }), m = FD.axisymMesh(p), mid = Math.round(m.nz / 2) * (m.nr + 1) + 1, out = [];
    for (const friction of [0.02, 0.1, 0.25]) out.push(9 + 2 * field((await solve(FD.buildAxisymDeck({ ...p, friction }))).frd, 'DISP')[mid][0]);
    says('Ring 18 x 9 x 6 mm, 35 %: bore at half height for friction 0.02 / 0.10 / 0.25', out.map((v) => v.toFixed(2)).join(' / ') + ' mm (was 9.00)', out[0] > 9 && out[2] < 9 && out[0] > out[1] && out[1] > out[2]);
  },
  async () => {
    const q = { rInner: 6, rInterface: 16, rOuter: 34, interferenceMm: 0.06 }, S = field((await solve(FD.buildShrinkFitDeck(q))).frd, 'STRESS'), L = FP.lameShrinkFit(q), { nr, nz } = FD.SHRINK_MESH, mid = nz / 2 * (nr + 1);
    add('Shrink fit, hoop stress in the bore', S[mid + 1][2], L.hoopInnerMPa, 0.03, 'MPa', 'Lamé formula'); add('Shrink fit, hoop stress in the ring', S[(nz + 1) * (nr + 1) + mid + 1][2], L.hoopRingMPa, 0.03, 'MPa', 'Lamé formula');
  },
  async () => {
    const p = up({ friction: 0, meshDensity: 'coarse' }), m = FD.axisymMesh(p), r = await solve(FD.buildSpringbackDeck(p)), U = field(r.frd, 'DISP'), s = FS.calcStep({ mode: 'upset', ...p }, 1);
    add('Springback without friction', p.l0 + U[m.topNodes[0]][1] - U[m.bottomNodes[0]][1] - s.h, (s.sig / FD.ELASTIC_PROPS.C1018.E) * s.h, 0.05, 'mm', 'stress / E x height');
  },
  async () => {      // heat from the strain field against the work of the press
    const p = up({ reduction: 0.5, friction: 0 }), m = FD.axisymMesh(p), r = await solve(FD.buildAxisymDeck(p)), P = field(r.frd, 'PE'), F = [{ time: 0, forceKN: 0 }, ...forces(r)];
    let work = 0; for (let i = 1; i < F.length; i++) work += (F[i].forceKN + F[i - 1].forceKN) / 2 * (F[i].time - F[i - 1].time) * p.l0 * p.reduction;      // J
    let heat = 0; for (const e of m.elements) { const c = e.n.map((id) => m.nodes[id - 1]), rr = (c[0].r + c[1].r) / 2, v = 2 * Math.PI * rr * (c[1].r - c[0].r) * (c[3].z - c[0].z), pe = e.n.reduce((a, id) => a + P[id][0], 0) / 4, k = FD.ELASTIC_PROPS.C1018; heat += FD.adiabaticRise('C1018', pe) * k.density * 1e3 * k.cp * v; }      // t/mm3 x 1000 = kg/mm3
    add('Heat from the strain, 50 % without friction', heat, 0.9 * work, 0.03, 'J', '90 % of force x way'); says('  temperature in that part, from 20 °C', `${(20 + FD.adiabaticRise('C1018', P[1][0])).toFixed(0)} °C`, FD.adiabaticRise('C1018', P[1][0]) > 0);
  },
];
if (gmsh) {
  jobs.unshift(async () => add('3D: round bar 10 x 15 between plates, 30 %', peak3(await press3D(`Cylinder(1)={0,0,0, 0,0,15, 5}; ${PLATES}`, [box3('billet', [10, 10, 15], [0, 0, 7.5]), ...plates], { strokeMm: 4.5 })), load(up({})), 0.05, 'kN', 'formula of Forming Studio'),
    async () => {
      const a = 9, area = 6 * (a / 2) ** 2 * Math.tan(Math.PI / 6), pts = Array.from({ length: 6 }, (_, i) => `Point(${i + 101})={${(a / Math.sqrt(3)) * Math.cos((i * Math.PI) / 3)},${(a / Math.sqrt(3)) * Math.sin((i * Math.PI) / 3)},0};`).join('') + Array.from({ length: 6 }, (_, i) => `Line(${i + 101})={${i + 101},${((i + 1) % 6) + 101}};`).join(''), hex = `${pts}Curve Loop(101)={101:106};Plane Surface(101)={101};Extrude{0,0,15}{Surface{101};}`;
      add('3D: hexagonal bar 9 x 15 between plates, 30 %', peak3(await press3D(`${hex} ${PLATES.replace('(2)', '(12)').replace('(3)', '(13)')}`, [box3('billet', [(2 * a) / Math.sqrt(3), a, 15], [0, 0, 7.5]), ...plates], { strokeMm: 4.5 })), load(up({ d0: Math.sqrt((4 * area) / Math.PI) })), 0.05, 'kN', 'formula for a round bar of the same area');
    },
    async () => {
      const r = await press3D(`Cylinder(1)={0,0,0, 0,0,15, 5}; ${PLATES}`, [box3('billet', [10, 10, 15], [0, 0, 7.5]), ...plates], { strokeMm: 4.5, friction: 0, springback: true }), top = [], U = field(r.frd, 'DISP');
      let on = false; for (const l of r.frd.split('\n')) { if (l.startsWith('    2C')) on = true; else if (l.startsWith(' -3')) on = false; else if (on && l.startsWith(' -1')) { const v = (l.slice(13).match(/.{12}/g) || []).map(Number), id = +l.slice(3, 13); if (id <= r.nBillet && U[id]) { if (Math.abs(v[2] - 15) < 1e-6) top.push(15 + U[id][2]); else if (Math.abs(v[2]) < 1e-6) top.push(-U[id][2]); } } }
      const h = top.reduce((x, y) => x + y, 0) / (top.length / 2); says('3D: height after springback, 10.5 mm in the dies, without friction', `${h.toFixed(3)} mm (expected ${(10.5 * (1 + load(up({ friction: 0 })) / ((Math.PI * 25 * 15) / 10.5) * 1000 / FD.ELASTIC_PROPS.C1018.E)).toFixed(3)})`, Math.abs(h - 10.5245) < 0.02);
    });
  /* dies with a bore and a pin: closed, so the metal can only go up into the head. The force at the end is held against the formula of an open head */
  const PIN = 'Cylinder(1)={0,0,-22, 0,0,40, 5}; Cylinder(2)={0,0,20, 0,0,8, 14}; Cylinder(4)={0,0,-32, 0,0,8, 4.8};', HEADS = {
    'bore with chamfer': `${PIN} Cylinder(3)={0,0,-22, 0,0,22, 15}; Cylinder(10)={0,0,-22, 0,0,22, 5.05}; Cone(11)={0,0,-1, 0,0,1, 5.05, 6.05}; BooleanDifference(20)={Volume{3};Delete;}{Volume{10,11};Delete;};`,
    'bore with rounded edge': `${PIN} Point(101)={5.05,0,-22}; Point(102)={15,0,-22}; Point(103)={15,0,0}; Point(104)={6.55,0,0}; Point(105)={6.55,0,-1.5}; Point(106)={5.05,0,-1.5}; Line(101)={101,102}; Line(102)={102,103}; Line(103)={103,104}; Circle(104)={104,105,106}; Line(105)={106,101}; Curve Loop(101)={101:105}; Plane Surface(101)={101}; Extrude{{0,0,1},{0,0,0},2*Pi}{Surface{101};} Recursive Delete{Surface{101};}` };
  if (LONG) for (const [name, shapes, matKey, friction] of [['bore with chamfer', HEADS['bore with chamfer'], 'C1018', 0.1], ['bore with chamfer', HEADS['bore with chamfer'], 'SS304', 0.2], ['bore with rounded edge', HEADS['bore with rounded edge'], 'C1018', 0.1]]) jobs.unshift(async () => {
    const r = await press3D(shapes, [box3('billet', [10, 10, 40], [0, 0, -2]), box3('punch', [28, 28, 8], [0, 0, 24]), box3('die', [9.6, 9.6, 8], [0, 0, -28]), box3('die', [30, 30, 22], [0, 0, -11])], { strokeMm: 9, matKey, friction }), f = forces3(r), z = f[f.length - 1] || { time: 0, forceKN: 0 }, F = load({ mode: 'heading', d0: 10, l0: 18, matKey, reduction: Math.max(0.05, 0.5 * z.time), friction });
    says(`3D: head on a shank, ${name}, pin; 18 to 9 mm, ${FD.ELASTIC_PROPS[matKey].name}, friction ${friction.toFixed(2)}`, `${z.time > 0.999 ? 'to the end' : `**stopped at ${(z.time * 100).toFixed(0)} % of the stroke**`}; force there ${z.forceKN.toFixed(1)} kN, formula of an open head ${F.toFixed(1)} kN`, z.time > 0.999 && Math.abs(z.forceKN / F - 1) < 0.15);
  });
}
/* new elements on the way against one mesh to the end: the limit is set so high that a new mesh is needed */
for (const [name, o] of [['304 stainless, 70 %, friction 0.40', { l0: 22, matKey: 'SS304', reduction: 0.7, friction: 0.4 }], ['1018, 75 %, friction 0.30', { reduction: 0.75, friction: 0.3 }]]) jobs.push(async () => {
  const ask = async (t) => answer(await solve(t)), one = Math.max(...(await ask(FD.buildAxisymDeck(up(o)))).forces.map((q) => q.force_kn)), skew = FR.LIMIT.skew; FR.LIMIT.skew = 50; let r; try { r = await FR.run(up(o), ask); } finally { FR.LIMIT.skew = skew; }
  add(`New mesh on the way (${r.log.remeshed}x), ${name}`, r.log.remeshed && r.reached > 0.999 ? Math.max(...r.forces.map((q) => q.force_kn)) : NaN, one, 0.05, 'kN', 'same stage with one mesh');
});
(async () => {
  let i = 0; const order = jobs.map(() => []), t0 = Date.now();
  const worker = async () => { while (i < jobs.length) { const k = i++, n = rows.length; try { await jobs[k](); } catch (e) { rows.push({ what: `Case ${k + 1}`, text: `no result: ${e.message}`, ok: false }); } order[k] = n; } };
  await Promise.all(Array.from({ length: Math.min(4, os.cpus().length) }, worker));
  rows.sort((a, b) => a.what.trim().localeCompare(b.what.trim()));
  const bad = rows.filter((r) => !r.ok).length, dig = (v) => (Math.abs(v) < 1 ? v.toFixed(4) : v.toFixed(1));
  const table = ['| Case | Solver | Reference | Difference | Allowed | |', '|---|---|---|---|---|---|', ...rows.map((r) => (r.text ? `| ${r.what} | ${r.text} | | | | ${r.ok ? 'ok' : '**NOT OK**'} |` : `| ${r.what} | ${dig(r.solver)} ${r.unit} | ${dig(r.ref)} ${r.unit} (${r.note}) | ${(r.dev * 100).toFixed(1)} % | ${r.limit * 100} % | ${r.ok ? 'ok' : '**NOT OK**'} |`))].join('\n');
  console.log(`CalculiX ${version ? version[1] : '?'}, ${gmsh ? `gmsh ${gmsh}` : 'no gmsh: 3D cases left out'}, ${process.platform}, ${((Date.now() - t0) / 1000).toFixed(0)} s\n${table}\n${bad ? `${bad} NOT OK` : `All ${rows.length} ok`}`);
  if (process.argv.includes('--write')) { const s = fs.readFileSync(DOC, 'utf8'), a = '<!-- results -->', b = '<!-- /results -->'; fs.writeFileSync(DOC, s.slice(0, s.indexOf(a) + a.length) + `\nCalculiX ${version ? version[1] : '?'}${gmsh ? `, gmsh ${gmsh}` : ''} on ${process.platform}, ${new Date().toISOString().slice(0, 10)}.\n\n${table}\n` + s.slice(s.indexOf(b))); }
  process.exit(bad ? 1 : 0);
})();
