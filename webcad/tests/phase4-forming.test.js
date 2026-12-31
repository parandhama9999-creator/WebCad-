// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Phase 4 Suite Verification Tests:
 *   Item 1: Non-Symmetric Full 3D Free-Form Forging + Adaptive Refinement + Open-Die Flash + View3D Bridge
 *   Item 2: 3D Helical Thread Rolling, Radial-Axial Ring Rolling & Orbital / Rotary Swaging
 *   Item 3: 2-Way Coupled Multi-Body Tool Stack (Punch + Carbide + Ring + Bolster + Frame) & S-N Fatigue + ForgeAfter wiring
 *   Item 4: Metallurgy (DRX/SRX grain evolution, TTT/CCT quench phase/HRC/warpage & tabular flow evaluation)
 *   Item 5: Moving-Knife Wire Cutoff Shearing, Physical Crack Splitting & Self-Contact Lap-Fold Resolution
 *   Item 6B: 24-Case Published Literature & Standard Cold-Heading Benchmark Pack + ShopCal bridge
 * Run with: node webcad/tests/phase4-forming.test.js */
'use strict';

const fs = require('fs');
const path = require('path');
const at = (f) => require(path.join(__dirname, '..', 'js', f));
const F3D = at('free3d-solver.js');
const RS = at('rolling-solver.js');
const CTF = at('coupled-tool-fea.js');
const MET = at('metallurgy.js');
const FSH = at('fracture-shear.js');
const T3D = at('tet3d-solver.js');
const BP = at('bench-pack.js');
const SC = at('shop-cal.js');
const FA = at('forge-after.js');
const PTF = at('part-to-forge.js');
const FT = at('forge-tools.js');

let fails = 0;
function ok(name, cond, detail = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${cond ? '' : `  (${detail})`}`);
  if (!cond) fails++;
}

(async () => {
  /* ---------------- Item 1: Free 3D Asymmetric + Adaptive Refinement + Flash + View3D ---------------- */
  const block = F3D.blockGrid({ shape: 'conrod', lx: 22, ly: 14, lz: 28, nx: 5, ny: 5, nz: 5 });
  const q0 = F3D.quality3D(block);
  ok('Item 1: Conrod 3D hex grid created with positive volume & 0 inverted elements',
    block.elements === undefined && block.els.length === 125 && q0.totalVol > 100 && q0.inverted === 0,
    `els=${block.els.length}, vol=${q0.totalVol}, inv=${q0.inverted}`);

  const conrodRes = F3D.forge3D({ shape: 'conrod', lx: 22, ly: 14, lz: 28, nx: 5, ny: 5, nz: 5, reduction: 0.48, friction: 0.14, matKey: 'AISI4140', tempC: 1050, cavityX: 25, cavityY: 17, flashGapMm: 0.8 });
  ok('Item 1: Free3DSolver asymmetrical 3D forging runs with open flash & adaptive refines',
    conrodRes.peakForceKN > 10 && conrodRes.remeshed >= 3 && conrodRes.asymmetryRatio > 1.05 && Math.abs(conrodRes.volumeErrPct) < 6 && conrodRes.flashFraction > 0,
    JSON.stringify({ peak: conrodRes.peakForceKN, remesh: conrodRes.remeshed, asym: conrodRes.asymmetryRatio, volErr: conrodRes.volumeErrPct, flash: conrodRes.flashFraction }));

  const surf = conrodRes.toView3DSurface(conrodRes.frames.length - 1, 'temp');
  ok('Item 1: Free3DSolver exports View3D surface buffers cleanly',
    surf.positions.length > 0 && surf.indices.length > 0 && surf.values.length === surf.temp.length && !surf.values.some(Number.isNaN));

  const triBox = {
    v: [0, 0, 0, 10, 0, 0, 10, 10, 0, 0, 10, 0, 0, 0, 10, 10, 0, 10, 10, 10, 10, 0, 10, 10],
    t: [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7],
  };
  const fromTri = F3D.fromMesh(triBox, 4, 4, 4);
  ok('Item 1: fromMesh ray-cast voxelizes triangle solid grid', fromTri.occupiedFrac > 0.25 && fromTri.els.length === 64, `frac=${fromTri.occupiedFrac}`);

  /* ---------------- Item 2: Helical Thread Roll, Ring Roll & Orbital Swaging ---------------- */
  const thrOpt = RS.simulateThreadRoll({ matKey: 'C1018', majorD: 10, pitch: 1.5, threadL: 24, dieType: 'flat' });
  const thrOver = RS.simulateThreadRoll({ matKey: 'C1018', majorD: 10, pitch: 1.5, blankD: 9.28, threadL: 24, dieType: 'flat' });
  ok('Item 2: Thread rolling computes force, torque, crest fill, root compression & flags oversize seam risk',
    thrOpt.peakForceKN > 15 && thrOpt.peakTorqueNm > 50 && thrOpt.crestFillPct >= 95 && thrOpt.rootCompressiveResidualMPa < -100 && thrOpt.lapRisk === 'PASS' && thrOver.lapRisk === 'RISK',
    JSON.stringify({ f: thrOpt.peakForceKN, t: thrOpt.peakTorqueNm, fill: thrOpt.crestFillPct, lapOpt: thrOpt.lapRisk, lapOver: thrOver.lapRisk }));

  const ringRes = RS.simulateRingRoll({ matKey: 'AISI4140', od0: 80, id0: 40, h0: 35, od1: 140, tempC: 950 });
  ok('Item 2: Radial-axial ring rolling preserves OD growth, wall reduction & radial/axial loads',
    ringRes.growthRatio === 1.75 && ringRes.wallReductionPct > 10 && ringRes.peakRadialKN > ringRes.peakAxialKN && ringRes.curve.length === 12,
    JSON.stringify({ gr: ringRes.growthRatio, wr: ringRes.wallReductionPct, rad: ringRes.peakRadialKN, ax: ringRes.peakAxialKN }));

  const orbRes = RS.simulateRotary({ matKey: 'Al6061', blankD: 14, flangeD: 26, h0: 16, mode: 'orbital' });
  ok('Item 2: Orbital forging achieves >60% force reduction vs closed-die heading',
    orbRes.orbitalForceKN < orbRes.closedHeadingKN && orbRes.forceReductionPct >= 60,
    JSON.stringify({ orb: orbRes.orbitalForceKN, closed: orbRes.closedHeadingKN, red: orbRes.forceReductionPct }));

  /* ---------------- Item 3: 2-Way Coupled Multi-Body Stack & Coffin-Manson S-N + ForgeAfter ---------------- */
  const stackLow = CTF.solveCoupledStack({ pressKN: 1000, peakForceKN: 120, borePressureMPa: 600, insertTensionMPa: 420 });
  const stackHigh = CTF.solveCoupledStack({ pressKN: 1000, peakForceKN: 380, borePressureMPa: 1550, insertTensionMPa: 1120 });
  ok('Item 3: Coupled tool stack computes ram/bolster/die compliance & monotonic Coffin-Manson S-N drop under high tension',
    stackLow.coupledForceKN < stackLow.rigidForceKN && stackHigh.totalAxDeflectMm > stackLow.totalAxDeflectMm && stackLow.cyclesInsert > stackHigh.cyclesInsert && stackHigh.status === 'RISK',
    JSON.stringify({ lowC: stackLow.cyclesInsert, highC: stackHigh.cyclesInsert, highSt: stackHigh.status }));

  /* Verify ForgeAfter passes coupled stack info & valid told() lines */
  const resOpt = PTF.optimizeForging(PTF.DEFAULT_PART);
  const job = FT.headJob(resOpt);
  const sim = await FT.simulate(job, { radial: 5, axial: 5, planes: 3, steps: 4 });
  ok('Item 3: ForgeAfter attaches stack deflection & S-N fatigue output cleanly',
    Boolean(sim.after && sim.after.stack && sim.after.stack.cyclesInsert >= 100) &&
    FA.told(sim.after, job).every(([s, q]) => ['', 'PASS', 'WARN', 'RISK', 'OPEN'].includes(s) && q.length > 20 && !/NaN|undefined|Infinity/.test(q)),
    JSON.stringify(sim.after && sim.after.stack));

  /* ---------------- Item 4: Metallurgy (DRX/SRX, Quench HRC/Warpage, Tabular Flow) ---------------- */
  const drxCold = MET.recrystallizeStep({ matKey: 'C1018', eps: 0.9, tempC: 25 });
  const drxHot = MET.recrystallizeStep({ matKey: 'AISI4140', d0Um: 50, eps: 1.4, edot: 5, tempC: 1050, dwellSec: 0.8 });
  ok('Item 4: DRX/SRX differentiates cold work-hardening (X=0) from hot dynamic recrystallization (grain refined)',
    drxCold.Xtotal === 0 && drxHot.Xtotal > 0.25 && drxHot.grainSizeUm < 50 && drxHot.astmG > 5,
    JSON.stringify({ cold: drxCold.Xtotal, hotX: drxHot.Xtotal, d: drxHot.grainSizeUm, G: drxHot.astmG }));

  const qOil = MET.quenchTransform({ matKey: 'AISI4140', diamMm: 16, medium: 'oil' });
  const qWater = MET.quenchTransform({ matKey: 'AISI4140', diamMm: 16, medium: 'water' });
  const qAl = MET.quenchTransform({ matKey: 'Al6061', diamMm: 16, medium: 'water' });
  ok('Item 4: TTT/CCT quench models martensite/HRC gradient, water quench crack risk & non-martensitic Al alloy',
    qOil.hardened && qOil.surface.hrc > 35 && qWater.warpageMm > qOil.warpageMm && qWater.crackRisk === 'RISK' && !qAl.hardened,
    JSON.stringify({ oilHrc: qOil.surface.hrc, warpO: qOil.warpageMm, warpW: qWater.warpageMm, riskW: qWater.crackRisk }));

  const fTbl = MET.buildFlowTable('C1018');
  const sLowT = MET.evalFlowTable(fTbl, 0.5, 10, 20);
  const sHighT = MET.evalFlowTable(fTbl, 0.5, 10, 900);
  ok('Item 4: Multi-temp/rate 3D tabular flow surface softens properly with temperature',
    sLowT > sHighT * 1.8 && sHighT > 40, `s20=${sLowT}, s900=${sHighT}`);

  /* ---------------- Item 5: Moving-Knife Cutoff Shear, Fracture Split & Fold Contact ---------------- */
  const cutOpt = FSH.simulateCutoffShear({ matKey: 'C1018', wireD: 10, blankL: 28, clearancePct: 7 });
  const cutWide = FSH.simulateCutoffShear({ matKey: 'C1018', wireD: 10, blankL: 28, clearancePct: 18 });
  ok('Item 5: Moving-knife wire cutoff produces separate slug/stock, load drop & larger burr/angle at wide clearance',
    cutOpt.splitOk && cutOpt.slugNodes.length > 50 && cutOpt.stockNodes.length > 50 && cutWide.squarenessDeg > cutOpt.squarenessDeg && cutWide.burrMm > cutOpt.burrMm,
    JSON.stringify({ a1: cutOpt.squarenessDeg, a2: cutWide.squarenessDeg, b1: cutOpt.burrMm, b2: cutWide.burrMm }));

  const mockBody = {
    nr: 2, nz: 1,
    planes: [{ p: [[0, 0], [2, 0], [4, 0], [0, 3], [2, 3], [4, 3]], cl: [0.1, 0.85, 0.2, 0.1, 0.2, 0.1], cracked: [0, 1, 0, 0, 0, 0] }],
  };
  const splitRes = FSH.splitFracturedBody(mockBody, 0.65);
  ok('Item 5: splitFracturedBody opens physical crack gap at damaged node',
    splitRes.splitCount === 1 && splitRes.openMm > 0 && splitRes.body.planes[0].p[2][0] > 4.0,
    JSON.stringify({ cnt: splitRes.splitCount, x2: splitRes.body.planes[0].p[2][0] }));

  const pinched = [[0, 0], [5, 0], [5, 2], [3, 2], [5, 4], [5, 2.01], [3, 2.01], [0, 4]];
  const foldRes = FSH.resolveFoldContact(pinched, 0.05);
  ok('Item 5: resolveFoldContact separates near-touching fold faces without zero push',
    foldRes.pushCount >= 1 && foldRes.maxPushMm > 0, JSON.stringify({ cnt: foldRes.pushCount, push: foldRes.maxPushMm }));

  /* ---------------- Item 6A & 6B: Rust Forming Solver Presence + 24 Reference Benchmarks ---------------- */
  const rustSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'webcad-desktop', 'src-tauri', 'src', 'forming_solver.rs'), 'utf8');
  const sumPack = BP.summary();
  const benchTrials = BP.toShopTrials();
  const cal = SC.calibrate(benchTrials);
  ok('Item 6: Rust parallel 3D solver + 24 literature benchmarks cleanly flagged & calibrated by ShopCal',
    rustSrc.includes('solve_parallel_3d') &&
    sumPack.count === 24 && sumPack.meanAbsErrPct < 4 && sumPack.sourceFlag.includes('not a shop trial') &&
    benchTrials.length === 24 && benchTrials.every((t) => t.notes.includes('not a shop trial')) &&
    cal.count === 24 && Math.abs(cal.avgLoadErrPct) < 5,
    JSON.stringify({ sumPack, calCount: cal.count, avgErr: cal.avgLoadErrPct }));

  /* ---------------- Item 7: True Unstructured 3D Tet FEM + Edge-Split Remesher + BVH Die Contact + Residual/Springback ---------------- */
  const tetRes = T3D.forgeTet3D({ shape: 'bevel_gear', lx: 18, ly: 18, lz: 20, nx: 4, ny: 4, nz: 4, reduction: 0.45, friction: 0.12, matKey: 'AISI4140', tempC: 20 });
  ok('Item 7A: Unstructured 3D tet FEM runs adaptive edge-split remeshing, BVH die contact & preserves volume',
    tetRes.tetCount > 384 && tetRes.totalSplits > 0 && tetRes.dieContacts > 0 && tetRes.invertedTets === 0 && Math.abs(tetRes.volumeErrPct) < 4 && tetRes.minTetQuality > 0.05,
    JSON.stringify({ tets: tetRes.tetCount, splits: tetRes.totalSplits, contacts: tetRes.dieContacts, inv: tetRes.invertedTets, volErr: tetRes.volumeErrPct, minQ: tetRes.minTetQuality }));

  ok('Item 7B: Unloaded PCG elastic springback computes 6-tensor residual stresses & physical deflection',
    tetRes.springback && tetRes.springback.maxSpringbackMm > 0 && tetRes.springback.residualMisesMaxMPa > 10 && Number.isFinite(tetRes.springback.residualMaxPrincipalMPa),
    JSON.stringify(tetRes.springback && { maxSB: tetRes.springback.maxSpringbackMm, resVM: tetRes.springback.residualMisesMaxMPa, maxP: tetRes.springback.residualMaxPrincipalMPa }));

  const tetCadRes = T3D.forgeTet3D({ workpieceMesh: triBox, upperDieMesh: T3D.parametricDieMesh('hex_cavity', 7, 7, 10, 14), lowerDieMesh: T3D.parametricDieMesh('bevel_gear', 8, 8, -4, 0.2), nx: 3, ny: 3, nz: 3, steps: 6, reduction: 0.4 });
  const tetSurf = tetCadRes.toView3DSurface('residual_mises');
  ok('Item 7C: Arbitrary imported CAD triangle mesh & View3D surface export work end-to-end',
    tetCadRes.shape === 'step_solid' && tetCadRes.tetCount > 0 && tetSurf.positions.length > 0 && tetSurf.indices.length > 0 && !tetSurf.values.some(Number.isNaN),
    JSON.stringify({ shape: tetCadRes.shape, tets: tetCadRes.tetCount, pos: tetSurf.positions.length }));

  const tetRustSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'webcad-desktop', 'src-tauri', 'src', 'tet_forming_solver.rs'), 'utf8');
  const libRsSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'webcad-desktop', 'src-tauri', 'src', 'lib.rs'), 'utf8');
  const deskJsSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'desktop.js'), 'utf8');
  ok('Item 7D: Native Rust tet_forming_solver + forming_solve_tet3d Tauri command wired cleanly',
    tetRustSrc.includes('solve_tet_3d') && tetRustSrc.includes('parallel_matvec_k') && libRsSrc.includes('forming_solve_tet3d') && deskJsSrc.includes('formingSolveTet3D'));

  console.log(fails ? `${fails} FAILED` : 'phase4-forming: All passed');
  process.exit(fails ? 1 : 0);
})();
