// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Solves the solver files of Forming Studio with the CalculiX that is installed on this computer and compares the results with
 * formulas. Nothing is made up: without ccx it says so and stops.
 *   node tools/run-fea-benchmarks.js            prints the table (about half a minute)
 *   node tools/run-fea-benchmarks.js --write    also writes it into docs/FEA-VALIDATION.md
 *   CCX=C:\path\ccx.exe node tools/...          when ccx is not on the PATH */
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), { spawn, spawnSync } = require('child_process');
const js = (f) => require(path.join(__dirname, '..', 'webcad', 'js', f));
const FD = js('fea-deck.js'), FS = js('forming-studio.js'), FP = js('fea-physics.js'), FM = js('fea-materials.js');
const CCX = process.env.CCX || 'ccx', DOC = path.join(__dirname, '..', 'docs', 'FEA-VALIDATION.md');
const ver = spawnSync(CCX, ['-v'], { encoding: 'utf8' });
if (ver.error) { console.log(`CalculiX was not found (${CCX}). Nothing was solved. Install ccx, or set CCX to its path, and run this again.`); process.exit(2); }
const version = ((ver.stdout || '') + (ver.stderr || '')).match(/Version\s+([\d.]+)/i);

/* solves one file in a folder of its own */
function solve(inp) {
  return new Promise((done) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cadora-bench-')); fs.writeFileSync(path.join(dir, 'job.inp'), inp);
    const p = spawn(CCX, ['job'], { cwd: dir, env: { ...process.env, OMP_NUM_THREADS: '1' } }), t = setTimeout(() => p.kill(), 120000); let log = '';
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
(async () => {
  let i = 0; const order = jobs.map(() => []), t0 = Date.now();
  const worker = async () => { while (i < jobs.length) { const k = i++, n = rows.length; try { await jobs[k](); } catch (e) { rows.push({ what: `Case ${k + 1}`, text: `no result: ${e.message}`, ok: false }); } order[k] = n; } };
  await Promise.all(Array.from({ length: Math.min(4, os.cpus().length) }, worker));
  rows.sort((a, b) => a.what.trim().localeCompare(b.what.trim()));
  const bad = rows.filter((r) => !r.ok).length, dig = (v) => (Math.abs(v) < 1 ? v.toFixed(4) : v.toFixed(1));
  const table = ['| Case | Solver | Reference | Difference | Allowed | |', '|---|---|---|---|---|---|', ...rows.map((r) => (r.text ? `| ${r.what} | ${r.text} | | | | ${r.ok ? 'ok' : '**NOT OK**'} |` : `| ${r.what} | ${dig(r.solver)} ${r.unit} | ${dig(r.ref)} ${r.unit} (${r.note}) | ${(r.dev * 100).toFixed(1)} % | ${r.limit * 100} % | ${r.ok ? 'ok' : '**NOT OK**'} |`))].join('\n');
  console.log(`CalculiX ${version ? version[1] : '?'}, ${process.platform}, ${((Date.now() - t0) / 1000).toFixed(0)} s\n${table}\n${bad ? `${bad} NOT OK` : `All ${rows.length} ok`}`);
  if (process.argv.includes('--write')) { const s = fs.readFileSync(DOC, 'utf8'), a = '<!-- results -->', b = '<!-- /results -->'; fs.writeFileSync(DOC, s.slice(0, s.indexOf(a) + a.length) + `\nCalculiX ${version ? version[1] : '?'} on ${process.platform}, ${new Date().toISOString().slice(0, 10)}.\n\n${table}\n` + s.slice(s.indexOf(b))); }
  process.exit(bad ? 1 : 0);
})();
