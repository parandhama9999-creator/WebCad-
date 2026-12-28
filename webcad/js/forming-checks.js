// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Defects of the part and life of the tools for Forming Studio. Every line says what it is based on: a formula, a solver result of
 * exactly this stage, or nothing yet ("OPEN"). An assumed value is named as such, and nothing is called safe that was not looked at.
 * Pure (webcad/tests/forming-checks.test.js). */
'use strict';

const FormingChecks = (() => {
  const load = (g, f) => { if (typeof window !== 'undefined' && window[g]) return window[g]; try { if (typeof require !== 'undefined') return require(f); } catch (e) { /* not there */ } return null; };
  const FP = () => load('FeaPhysics', './fea-physics.js'), FR = () => load('FeaRemesh', './fea-remesh.js');
  const ASSUMED = { wear: 1e-6, dieHV: 680, ringSigmaF: 2400, ringB: -0.09, ringYield: 1200 };
  const DISCLAIMER = 'These checks are a guide for the first trial, not a release of the tools. Wear and life use assumed values and were not compared with tests; cracks inside the part are not checked.';

  /* a stage as it was solved: the same text means the same job */
  const matId = (k) => { const o = k === 'OWN' && load('FeaMaterials', './fea-materials.js').DB.OWN; return o ? `OWN ${o.K} ${o.n} ${o.yieldMPa || 0} ${o.E} ${o.nu}` : k; };
  const stageKey = (p) => JSON.stringify([p.d0, p.l0, p.eps0, matId(p.matKey), p.tempC, p.reduction, p.friction, p.mode]);

  /* the few numbers of a 2D result that are kept: never the mesh. nodes: last time step, mesh: with bottomNodes, topNodes, outerNodes */
  function summary({ params, mesh, nodes, peakKN, reached, renewed = 0, good = true, density = '' }) {
    const S = FR().sides(mesh, nodes), h = S.z1 - S.z0, R = (params.d0 / 2) * Math.sqrt(params.l0 / h), pt = (l) => l.map((p) => ({ r: p[0], z: p[1] }));
    /* a straight cylinder of the same volume and height: how far the metal stays inside its edge */
    const line = []; for (const l of [S.bottom, S.side, [...S.top].reverse()]) for (let i = 1; i < l.length; i++) for (let k = 0; k < 8; k++) line.push([l[i - 1][0] + ((l[i][0] - l[i - 1][0]) * k) / 8, l[i - 1][1] + ((l[i][1] - l[i - 1][1]) * k) / 8]);
    line.push([S.bottom[S.bottom.length - 1][0], S.z0], [S.top[S.top.length - 1][0], S.z1]);
    const rim = [[R, S.z0], [R, S.z1]], gap = FP().detectUnderfill(pt(line), pt(rim), 0.05 * R), fold = FP().detectFolding(pt(S.side), 90), first = nodes.find((n) => n.id === mesh.bottomNodes[mesh.bottomNodes.length - 1]), side = S.side.slice(1).reduce((m, p, i) => Math.max(m, Math.hypot(p[0] - S.side[i][0], p[1] - S.side[i][1])), 0), r4 = (v) => +Number(v).toFixed(4);
    return { key: stageKey(params), peakKN: r4(peakKN), reached: r4(reached), renewed, good: Boolean(good), density: String(density).slice(0, 10), heightMm: r4(h), edgeGapMm: r4(gap.maxGapMm), cylinderR: r4(R), maxR: r4(Math.max(...S.side.map((p) => p[0]))), faceR: r4((S.bottom[S.bottom.length - 1][0] + S.top[S.top.length - 1][0]) / 2), rolledMm: r4(Math.max(0, S.bottom[S.bottom.length - 1][0] - (first.x + first.ux))),
      foldDeg: r4(fold.worstAngleDeg), elementMm: r4(side), maxMises: r4(nodes.reduce((m, n) => Math.max(m, n.mises), 0)), maxPeeq: r4(nodes.reduce((m, n) => Math.max(m, n.peeq), 0)) };
  }
  /* from a file: only known numbers come in */
  function clean(list) {
    const N = ['peakKN', 'reached', 'renewed', 'heightMm', 'edgeGapMm', 'cylinderR', 'maxR', 'faceR', 'rolledMm', 'foldDeg', 'elementMm', 'maxMises', 'maxPeeq'];
    return (Array.isArray(list) ? list : []).filter((q) => q && typeof q.key === 'string' && N.every((k) => Number.isFinite(q[k]))).slice(-8).map((q) => ({ key: q.key.slice(0, 300), good: q.good !== false, density: String(q.density || '').slice(0, 10), ...Object.fromEntries(N.map((k) => [k, q[k]])) }));
  }

  /* carbide insert in a steel ring with pressure in the bore: hoop stress at the bore and in the ring, without and with the pressure */
  function dieStress({ rIn, rInt, rOut, interferenceMm, pressureMPa, E1 = 540000, E2 = 210000 }) {
    const a = rIn * rIn, c = rInt * rInt, o = rOut * rOut, k1 = ((c + a) / (c - a) - 0.22) / E1, k2 = ((o + c) / (o - c) + 0.30) / E2, p0 = interferenceMm / (rInt * (k1 + k2)), p1 = p0 + (2 * pressureMPa * a) / ((c - a) * E1 * (k1 + k2));
    const bore = (p, w) => (w * (c + a)) / (c - a) - (p * 2 * c) / (c - a), ring = (p) => (p * (o + c)) / (o - c);
    return { boreRest: bore(p0, 0), boreLoad: bore(p1, pressureMPa), ringRest: ring(p0), ringLoad: ring(p1) };
  }

  const kilo = (n) => (n >= 1e7 ? 'over 10 million' : n >= 1e6 ? `about ${(n / 1e6).toFixed(1)} million` : n >= 1000 ? `about ${Math.round(n / 1000)} thousand` : `about ${Math.round(n)}`);

  /* st: stage of calcMultiStage; fea: its summary or null; fit: moldFit. -> [{ id, title, status, text }], status PASS | WARN | RISK | OPEN */
  function stageChecks(st, fea, fit = {}) {
    const p = st.params, out = [], add = (id, title, status, text) => out.push({ id, title, status, text }), extrude = p.mode === 'extrude', f = fea && fea.key === stageKey(p) ? fea : null, part = f && f.reached < 0.999, mm = (v) => `${v.toFixed(2)} mm`;
    /* edge */
    if (extrude) add('edge', 'Edge filled', 'OPEN', 'Not looked at: there is no solver model for extrusion.');
    else if (!f) add('edge', 'Edge filled', 'OPEN', 'Not looked at yet: run the 2D solver for this stage.');
    else if (part) add('edge', 'Edge filled', 'OPEN', `The solver stopped at ${(f.reached * 100).toFixed(0)}% of the stroke: no statement about the finished part.`);
    else { const share = f.edgeGapMm / f.cylinderR; add('edge', 'Edge filled', share > 0.05 ? 'WARN' : 'PASS', `Between flat dies the metal stays ${mm(f.edgeGapMm)} away from the edge of a straight cylinder Ø${(2 * f.cylinderR).toFixed(2)} (Ø${(2 * f.faceR).toFixed(2)} at the dies, Ø${(2 * f.maxR).toFixed(2)} at the widest place).${share > 0.05 ? ' A sharp edge needs a closed die, with more load.' : ''} A cavity is not part of this model.`); }
    /* folds */
    const ratio = st.inL / st.inD, bend = (st.notes || []).some((n) => /buckling/i.test(n)) ? st.status : 'PASS';
    if (extrude) add('fold', 'Folds', 'OPEN', 'Not looked at for extrusion.');
    else if (bend === 'RISK') add('fold', 'Folds', 'RISK', `The free length is ${ratio.toFixed(2)} times the diameter: it can bend and fold over. The solver model is round and cannot show bending.`);
    else if (!f || part) add('fold', 'Folds', bend === 'WARN' ? 'WARN' : 'OPEN', `Free length ${ratio.toFixed(2)} times the diameter${bend === 'WARN' ? ': it can bend and fold over in one blow.' : ': within the rule for this number of blows.'} The surface was not looked at yet: run the 2D solver.`);
    else add('fold', 'Folds', f.foldDeg >= 90 ? 'RISK' : f.foldDeg >= 45 || bend === 'WARN' ? 'WARN' : 'PASS', `Sharpest bend in the free surface ${f.foldDeg.toFixed(0)}°; ${mm(f.rolledMm)} of the side has rolled onto the die face.${bend === 'WARN' ? ` Free length ${ratio.toFixed(2)} times the diameter: it can bend, which this round model cannot show.` : ''} Folds smaller than an element (${mm(f.elementMm)}) are not seen.`);
    /* wear of the die face: the metal slides from the old rim to the new one; when extruding, the whole new length slides past */
    const slide = extrude ? st.outH : Math.max(0, (st.outD - st.inD) / 2), w = FP().archardWear(st.avgPressureMPa, slide, ASSUMED.dieHV, ASSUMED.wear).depthPer100kMm;
    add('wear', 'Die wear', w > 0.1 ? 'WARN' : 'PASS', `About ${w < 0.001 ? 'less than 0.001' : w.toFixed(3)} mm in 100 000 parts (${st.avgPressureMPa.toFixed(0)} MPa, ${slide.toFixed(1)} mm of sliding). The wear factor (one in a million) is assumed; ten times more or less is possible.`);
    /* insert and ring; the sizes are those the Dies page works with */
    const rIn = Math.max(1, (st.inD || p.d0) / 2), D = dieStress({ rIn, rInt: rIn * 2.4, rOut: rIn * 4.8, interferenceMm: Math.max(0, +fit.interferenceMm || 0), pressureMPa: st.avgPressureMPa }), sized = `Insert Ø${(2 * rIn).toFixed(1)}/${(4.8 * rIn).toFixed(1)}, ring Ø${(9.6 * rIn).toFixed(1)}, interference ${(+fit.interferenceMm || 0).toFixed(3)} mm; the mean pressure on the punch is taken in the bore too, which is the upper limit.`;
    add('insert', 'Carbide insert', D.boreLoad > 300 ? 'RISK' : D.boreLoad > 0 ? 'WARN' : 'PASS', `Hoop stress in the bore ${D.boreRest.toFixed(0)} MPa at rest, ${D.boreLoad.toFixed(0)} MPa under load${D.boreLoad > 0 ? ': carbide breaks under tension, use more interference or a lower load' : ': always in compression'}. ${sized}`);
    const amp = (D.ringLoad - D.ringRest) / 2, mean = (D.ringLoad + D.ringRest) / 2, sf = ASSUMED.ringYield / Math.max(1, D.ringLoad), n = mean < ASSUMED.ringSigmaF ? FP().basquinCycles(amp / (1 - mean / ASSUMED.ringSigmaF), ASSUMED.ringSigmaF, ASSUMED.ringB).cycles : 1;
    add('ring', 'Shrink ring', sf < 1.1 || n < 1e4 ? 'RISK' : sf < 1.35 || n < 1e5 ? 'WARN' : 'PASS', `Hoop stress ${D.ringRest.toFixed(0)} to ${D.ringLoad.toFixed(0)} MPa, yield ${ASSUMED.ringYield} MPa: safety ${sf.toFixed(2)}. Life ${kilo(n)} strokes with an assumed fatigue curve (${ASSUMED.ringSigmaF} MPa, ${ASSUMED.ringB}); notches and heat shorten it.`);
    return out;
  }
  function all(sum, project) {
    const F = clean(project.feaSummary);
    return sum.stages.map((st) => { const fea = F.find((q) => q.key === stageKey(st.params)) || null; return { index: st.index, name: st.name, fea, checks: stageChecks(st, fea, project.moldFit) }; });
  }
  const worst = (checks) => ['RISK', 'WARN', 'OPEN', 'PASS'].find((s) => checks.some((c) => c.status === s)) || 'OPEN';

  return { ASSUMED, DISCLAIMER, stageKey, summary, clean, dieStress, stageChecks, all, worst };
})();

if (typeof module !== 'undefined') module.exports = FormingChecks;
if (typeof window !== 'undefined') window.FormingChecks = FormingChecks;
