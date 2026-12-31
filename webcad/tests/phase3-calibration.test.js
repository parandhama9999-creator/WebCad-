// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Phase 3 & Post-Processing & Shop Calibration verification suite:
 *   1. 50+ billet alloys & AutoStage text matching
 *   2. Coupled elastic die deflection during metal flow (FlowSolver)
 *   3. Element-kill crack propagation when Cockcroft-Latham damage >= Ccrit
 *   4. Inter-station air/radiative dwell cooling & induction reheat
 *   5. Open-flash gutter flow simulation (headJob + simulate)
 *   6. ForgeTools -> View3D surface mesh bridge & interactive section path sampling
 *   7. Shop Trial Calibration (ShopCal) round-trip CSV, kFactor & friction back-calculation
 * Run with: node webcad/tests/phase3-calibration.test.js */
'use strict';

const path = require('path');
const at = (f) => require(path.join(__dirname, '..', 'js', f));
const Mats = at('fea-materials.js');
const AS = at('auto-stage.js');
const Head = at('fea-head.js');
const Flow = at('flow-solver.js');
const PTF = at('part-to-forge.js');
const FT = at('forge-tools.js');
const FS = at('forming-studio.js');
const SC = at('shop-cal.js');

let fails = 0;
function ok(name, cond, detail = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${cond ? '' : `  (${detail})`}`);
  if (!cond) fails++;
}

(async () => {
  /* 1. 50+ Billet Alloys & AutoStage */
  const billets = Mats.billetKeys();
  ok('109 billet alloys loaded in FeaMaterials', billets.length === 109, `got ${billets.length}`);
  const addedAlloys = ['C1008', 'C1015', 'C1038', '10B38', '15B25', '16MnCr5', '20MnCr5', '42CrMo4', 'AISI5140', 'AISI52100', 'SS321', 'SS410', 'SS420', 'Inconel718', 'Al5052O', 'CuZn37'];
  ok('all 16 Phase 3 alloys have valid J-C/damage/HV parameters', addedAlloys.every((k) => {
    const r = Mats.flowRow(k);
    return r && r.K > 100 && r.Tm > 500 && r.Ccrit > 0.2 && r.hv > 20;
  }));
  ok('AutoStage detects 42CrMo4 & Inconel 718 from drawing texts',
    AS.materialIn(['MAT: 42CrMo4 QT']) === '42CrMo4' && AS.materialIn(['ALLOY Inconel 718']) === 'Inconel718');

  /* 2. Coupled Elastic Die Deflection During Flow */
  const mat = Head.metal('C1018');
  const bPock = Head.blank(10, 10, 6, 8, 2, 0, { tempC: 20 });
  const closedDie = [[0, 0], [5.05, 0], [5.05, 14], [15, 14]];
  const flatPunch = () => [[15, 0], [0, 0]];
  const jobBase = { matKey: 'C1018', mat, friction: 0.1, outer: 15, die: closedDie, tempC: 20, stiff: 1e5 };
  const sRigid = Flow.step(bPock, flatPunch, 10, 0.35, { ...jobBase, dieCompliance: 0 });
  const sComp = Flow.step(bPock, flatPunch, 10, 0.35, { ...jobBase, dieCompliance: 5e-5 });
  ok('coupled die compliance converges and predicts positive radial wall growth',
    sRigid.time === 1 && sComp.time === 1 && sComp.summary.maxDieDeflectMm > 0,
    `def=${sComp.summary.maxDieDeflectMm}`);
  ok('coupled compliant die softens closed-pocket lockup load vs rigid',
    sComp.force[0][1] <= sRigid.force[0][1] + 1e-6,
    `comp=${sComp.force[0][1]} vs rigid=${sRigid.force[0][1]}`);

  /* 3. Element-Kill Crack Propagation on Critical Damage */
  const bDam = Head.blank(10, 10, 6, 8, 2, 0.1, { tempC: 20 });
  bDam.planes.forEach((pl) => pl.p.forEach(([r], q) => { if (r >= 4.0) pl.cl[q] = 1.2 * mat.Ccrit; }));
  const sDam = Flow.step(bDam, flatPunch, 10, 0.3, { matKey: 'C1018', mat, friction: 0.1, outer: 15, tempC: 20, elementKill: true });
  const sNoKill = Flow.step(bDam, flatPunch, 10, 0.3, { matKey: 'C1018', mat, friction: 0.1, outer: 15, tempC: 20, elementKill: false });
  ok('element-kill marks fractured rim bricks & softens residual strength',
    sDam.time === 1 && sDam.summary.killedCount > 0 && sDam.force[0][1] < sNoKill.force[0][1] * 0.85,
    `killed=${sDam.summary.killedCount}, F=${sDam.force[0][1].toFixed(1)} vs ${sNoKill.force[0][1].toFixed(1)}`);

  /* 4. Inter-Station Dwell Cooling & Induction Reheat */
  const bHot = Head.blank(12, 14, 6, 8, 2, 0.2, { tempC: 650 });
  const cooled = Flow.coolDwell(bHot, { dwellSec: 6.0, ambientC: 20, mat });
  const minAfter = Math.min(...cooled.planes[0].T), maxAfter = Math.max(...cooled.planes[0].T);
  ok('inter-station dwell cooling lowers surface below core & 650 C',
    minAfter < maxAfter && minAfter < 635,
    `min=${minAfter.toFixed(1)}, max=${maxAfter.toFixed(1)}`);
  const reheated = Flow.coolDwell(cooled, { dwellSec: 0, reheatC: 850, mat });
  ok('induction reheat raises billet back toward target 850 C',
    Math.min(...reheated.planes[0].T) > 780,
    `minReheat=${Math.min(...reheated.planes[0].T).toFixed(1)}`);

  /* 5. Open-Flash Gutter Simulation */
  const resFlash = PTF.optimizeForging({ matKey: 'C1018', headShape: 'round', headD: 19, headH: 7.5, flangeD: 0, flangeH: 0, shankD: 12, shankL: 25, processMode: 'open_flash', tempC: 650, maxPressKN: 1200, friction: 0.12 });
  const jobFlash = FT.headJob(resFlash);
  ok('open-flash process mode builds valid job with flash land radius',
    !jobFlash.why && jobFlash.flashRadiusMm > 0 && jobFlash.blows.some((b) => b.flashLand > 0),
    jobFlash.why || `flashR=${jobFlash.flashRadiusMm}`);
  const simFlash = await FT.simulate(jobFlash, 'coarse');
  ok('open-flash simulation runs to completion with warm/flash reporting',
    simFlash.done && simFlash.runs.every((r) => r.reached > 0.999) && simFlash.after && simFlash.after.thermal.startC === 650,
    `done=${simFlash.done}, runs=${simFlash.runs.length}`);

  /* 6. View3D Surface Bridge & Interactive Section Path Plot */
  const surf = FT.toView3DSurface(simFlash, jobFlash, { step: FT.steps(simFlash).length - 1, open: true, field: 'temp' });
  const nVert = surf ? surf.positions.length / 3 : 0;
  ok('toView3DSurface exports synchronized WebGL attributes & indices',
    Boolean(surf) && nVert > 100 && surf.temp.length === nVert && surf.damage.length === nVert && surf.hv.length === nVert && surf.cracked.length === nVert && surf.indices.length % 3 === 0,
    `verts=${nVert}`);
  const sCenter = FT.sampleSection(simFlash, jobFlash, FT.steps(simFlash).length - 1, 1.0, 2.0);
  const sOut = FT.sampleSection(simFlash, jobFlash, FT.steps(simFlash).length - 1, 50.0, 50.0);
  const pLine = FT.sectionPath(simFlash, jobFlash, FT.steps(simFlash).length - 1, [0, 3.0], [8.0, 3.0], 20);
  ok('sampleSection & sectionPath sample inside metal and return null outside',
    Boolean(sCenter && sCenter.temp > 200 && sCenter.hv > 50) && sOut === null && pLine.filter((p) => p.at).length > 5);

  /* 7. Shop Trial Calibration Manager (ShopCal) & FormingStudio Integration */
  const t1 = SC.sanitizeTrial({ label: 'Run #1', matKey: 'C1018', wireD: 12, measuredLoadKN: 132, predictedLoadKN: 110, measuredFlangeD: 21.8, predictedFlangeD: 22.1, friction: 0.10, outcome: 'PASS' });
  const c1 = SC.compare(t1);
  ok('ShopCal computes load delta %, kFactor, recommended mu & tag',
    c1.loadErrPct > 15 && Math.abs(c1.kFactor - 1.2) < 0.01 && c1.recommendedMu > 0.10 && c1.tag === 'TUNE',
    JSON.stringify(c1));
  const cal = SC.calibrate([t1, { ...t1, label: 'Run #2', measuredLoadKN: 112 }], 'C1018');
  ok('ShopCal aggregate calibrate yields sensible average kFactor',
    cal.count === 2 && cal.kFactor > 1.05 && cal.kFactor < 1.18, JSON.stringify(cal));
  const round = SC.parseCSV(SC.toCSV([t1]));
  ok('ShopCal CSV round-trip preserves label, alloy and measured load',
    round.length === 1 && round[0].label === 'Run #1' && round[0].measuredLoadKN === 132);
  const pClean = FS.sanitizeProject({ ...FS.defaultProject(), kFactor: cal.kFactor, shopTrials: [t1] });
  const mBase = FS.calcMultiStage({ ...pClean, kFactor: 1.0 }), mCal = FS.calcMultiStage(pClean);
  ok('FormingStudio persists shopTrials and scales predicted stage load by kFactor',
    pClean.shopTrials.length === 1 && Math.abs(mCal.stages[0].peakForceKN / mBase.stages[0].peakForceKN - cal.kFactor) < 0.02);

  console.log(fails ? `${fails} FAILED` : 'phase3-calibration: All passed');
  process.exit(fails ? 1 : 0);
})();
