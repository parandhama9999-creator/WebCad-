// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Tool life: the fatigue line, the wear law, and what a record of the user's own tool does with them. Cases that can be checked by hand; no comparison with real tools. */
'use strict';
const L = require('../js/tool-life.js'), FM = require('../js/fea-materials.js'), AS = require('../js/auto-stage.js'), Head = require('../js/fea-head.js'), Flow = require('../js/flow-solver.js');
let bad = 0; const ok = (n, c, x = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${n}${x === '' ? '' : `: ${x}`}`); if (!c) bad++; }, near = (n, a, b, t) => ok(n, Math.abs(a - b) <= t * Math.abs(b), `${a} / ${b}`);

near('tension and pressure alike count as they are', L.equal(900, -900), 900, 1e-9); near('from nothing to 1000 MPa', L.equal(1000, 0), 1000 / Math.SQRT2, 1e-9); ok('no tension, no crack', L.equal(-50, -900) === 0);
ok('a shrink fit that leaves pressure is better than one without for the same way of the stress', L.equal(700, -500) < L.equal(1200, 0));
near('10 million blows at the strength for 10 million', L.blows(1300), 1e7, 1e-9); near('one blow at the bending strength', L.blows(2600), 1, 1e-6); ok('more stress, fewer blows', L.blows(1500) < L.blows(1400) && L.blows(1400) < 1e7);
{ const t = { top: 1700, low: -100 }, open = L.crack(t), eq = L.equal(1700, -100), own = L.learn([{ eq, crackedAfter: 40000 }]), set = L.crack(t, own);
  ok('without a record the band is very wide, and says so', open.high / open.low > 100 && !open.own, `${open.low.toFixed(0)} to ${open.high.toExponential(1)}`); near('a record comes back as it was', set.mid, 40000, 1e-6); ok('with a record the band is narrow', set.high / set.low < 15 && set.low < 40000 && set.high > 40000, `${set.low.toFixed(0)} to ${set.high.toFixed(0)}`);
  ok('less stress than the recorded tool: longer life', L.crack({ top: 1500, low: -100 }, own).mid > 3 * 40000); }
near('wear by hand: 1e-6 × 2000 MPa × 3 mm / hardness', L.depth(6000), (1e-6 * 6000) / (1200 * 9.81), 1e-9);
{ const w = L.wear(6000), own = L.learn([{ work: 6000, worn: 0.03, after: 50000 }]), s = L.wear(6000, own); near('blows to the limit', w.mid, 0.05 / L.depth(6000), 1e-9); near('a worn tool sets the factor: 0.05 mm after', s.mid, (50000 * 0.05) / 0.03, 1e-6); near('half the way of the metal, twice the life', L.wear(3000, own).mid, 2 * s.mid, 1e-6); }
ok('a crack at very little stress does not set the other tools', L.learn([{ eq: 200, crackedAfter: 40000 }]).s7 === null && L.record({ name: 'x', cycle: { eq: 200 } }, { crackedAfter: 40000 }) === 'odd'); ok('a usual crack does', L.learn([{ eq: 1500, crackedAfter: 40000 }]).s7 > 1000);
ok('nonsense is not learnt', L.learn([null, {}, { eq: -1, crackedAfter: 5 }, { work: 1, worn: 'x', after: 3 }]).s7 === null);
{ const t = { name: 'Finish punch', kind: 'finish', cycle: { top: 1900, low: 0 }, slide: { work: 4000, at: [6, 3] } }, a = L.told(t, null).map((q) => q[1]).join(' '); ok('the page gives a band and names its source', /between .* and .* blows/.test(a) && /strength tests of carbide/.test(a) && /factor from the literature/.test(a), a); ok('a note asks for a record', /only a wide band, not a promise/.test(L.note(null))); }

/* materials */
const more = FM.billetKeys().filter((k) => FM.DB[k].use); ok('60 aerospace and automotive alloys more', more.length === 60, more.length);
ok('none of them is called published', more.every((k) => !FM.DB[k].published)); ok('every curve has the tensile strength of its row', more.every((k) => { const m = FM.DB[k]; return Math.abs((m.K * Math.pow(m.n / Math.E, m.n)) / m.uts - 1) < 0.01; }));
ok('every value a calculation needs is a number', more.every((k) => { const r = FM.flowRow(k); return ['E', 'nu', 'K', 'n', 'density', 'cp', 'k', 'alpha', 'yieldMPa', 'A', 'B', 'jcn', 'C', 'm', 'Tm', 'Ccrit', 'hv'].every((q) => Number.isFinite(r[q]) && r[q] > 0); }));
for (const [t, k] of [['MATL: 17-4 PH', 'SS174PH'], ['ALLOY 625', 'N06625'], ['WASPALOY', 'N07001'], ['MP35N', 'R30035'], ['23MnB4', '23MnB4'], ['MAT 34CrMo4', '34CrMo4'], ['SCM435', 'SCM435'], ['7075-T6', 'Al7075T6'], ['Ti-45Nb', 'Ti45Nb'], ['TI-6AL-4V', 'Ti6Al4V'], ['A286', 'A286']]) ok(`read from a drawing: ${t}`, AS.materialIn([t]) === k, AS.materialIn([t]));

/* every new alloy is really pressed: a cylinder without friction, load = flow stress × area. One layer of bricks in 30°: a polygon with 12 sides, area 3 R²; the solver takes it at the middle of the step */
(async () => {
  const D = 10, H = 10, dz = 0.4; let worst = [0, ''];
  for (const k of more) {
    const mat = Head.metal(k), body = Head.blank(D, H, 4, 4, 1, 0, { tempC: 20 }), r = Flow.step(body, () => [[12, 0], [0, 0]], H, dz, { mat: { ...mat, C: 0 }, friction: 0, outer: 12, die: null }), e = Math.log(H / (H - dz)), want = (mat.K * Math.pow(e, mat.n) * D * D * 3 * H) / (4 * (H - dz / 2)) / 1000, got = r.force.length ? r.force[0][1] * 12 : NaN, off = Math.abs(got / want - 1); if (!(off <= worst[0])) worst = [off, k, got, want];
  }
  ok('all new alloys pressed 4 %: load within 0.5 % of flow stress × area', worst[0] < 0.005, worst.join(' '));
  if (bad) { console.log(`${bad} failed`); process.exit(1); } console.log('All passed');
})();
