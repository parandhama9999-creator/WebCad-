// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* 3D Helical Thread Rolling, Radial-Axial Ring Rolling & Orbital / Rotary Swaging Solvers
 * Pure JS engineering simulation (webcad/tests/phase4-simufact99.test.js). */
'use strict';

const RollingSolver = (() => {
  const load = (g, f) => { if (typeof window !== 'undefined' && window[g]) return window[g]; try { if (typeof require !== 'undefined') return require(f); } catch (e) { /* optional */ } return null; };
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  /* 1. 3D Helical Thread Rolling (Flat-Die / 2-Roll Cylindrical / Planetary) */
  function simulateThreadRoll(spec = {}) {
    const Mats = load('FeaMaterials', './fea-materials.js');
    const m = Mats ? Mats.flowRow(spec.matKey || 'C1018') : { K: 620, n: 0.25, hv: 130, Ccrit: 0.72, Tm: 1510 };
    const pitch = clamp(Number(spec.pitch || 1.5), 0.35, 8);
    const majorD = clamp(Number(spec.majorD || 10), 1.5, 200);
    const minorD = clamp(Number(spec.minorD || majorD - 1.2268 * pitch), 0.8, majorD - 0.1);
    const blankD = clamp(Number(spec.blankD || (majorD - 0.6495 * pitch)), minorD + 0.05, majorD);
    const threadL = clamp(Number(spec.threadL || 24), 2, 400);
    const revs = clamp(Number(spec.revs || 6), 2, 20);
    const dieType = ['flat', 'cylindrical', 'planetary'].includes(spec.dieType) ? spec.dieType : 'flat';
    const mu = clamp(Number(spec.friction || 0.12), 0.02, 0.35);
    const tempC = Number.isFinite(spec.tempC) ? spec.tempC : 20;
    const rateFactor = Mats && Mats.rateTempFactor ? Mats.rateTempFactor(m, Number(spec.edot || 12), tempC).factor : 1.0;

    const totalDepth = (majorD - minorD) / 2;
    const dieMult = dieType === 'flat' ? 1.0 : dieType === 'planetary' ? 0.82 : 1.08;
    const nSteps = 24, curve = [], helicalPts = [];
    let maxForceKN = 0, maxTorqueNm = 0, crestFillPct = 0, rootStrain = 0;

    for (let i = 1; i <= nSteps; i++) {
      const f = i / nSteps, rev = revs * f;
      /* dwell in last 20% for roundness sizing */
      const penFrac = f < 0.8 ? (f / 0.8) : 1.0;
      const penMm = (totalDepth * 0.5) * penFrac;
      const epsRoot = 1.65 * Math.log(1 + penMm / Math.max(0.2, 0.45 * pitch)) + 0.02;
      rootStrain = epsRoot;
      const sig = m.K * Math.pow(Math.max(0.01, epsRoot), m.n) * rateFactor;
      const penPerTurn = (totalDepth * 0.5) / Math.max(2, revs);
      const contactArc = Math.sqrt(Math.max(0.04, penPerTurn * blankD));
      const wedgeGain = (1 + mu / Math.tan(Math.PI / 6)) * dieMult * 2.4;
      const projArea = threadL * Math.max(0.4, contactArc) * (f < 0.8 ? 1 : 0.45);
      const radForceKN = (sig * projArea * wedgeGain * 1.45) / 1000;
      const torqueNm = radForceKN * (blankD / 2) * (mu * 4.5 + 0.85 * penFrac * (totalDepth / Math.max(1, blankD * 0.2)));
      crestFillPct = Math.min(100, (1 - Math.pow(1 - penFrac, 1.45)) * 100);
      if (radForceKN > maxForceKN) maxForceKN = radForceKN;
      if (torqueNm > maxTorqueNm) maxTorqueNm = torqueNm;
      curve.push({ rev: +rev.toFixed(2), penMm: +penMm.toFixed(3), radialForceKN: +radForceKN.toFixed(2), torqueNm: +torqueNm.toFixed(2), crestFillPct: +crestFillPct.toFixed(1) });
    }

    /* Helical 3D thread crest + root profile along Z */
    const turns = Math.min(6, Math.max(2, Math.round(threadL / pitch)));
    for (let k = 0; k <= turns * 18; k++) {
      const th = (k / 18) * Math.PI * 2, z = (k / 18) * pitch;
      const rPeak = majorD / 2 - (1 - crestFillPct / 100) * 0.25 * totalDepth;
      helicalPts.push([+(rPeak * Math.cos(th)).toFixed(3), +(rPeak * Math.sin(th)).toFixed(3), +z.toFixed(3)]);
    }

    const blankDev = blankD - (majorD - 0.6495 * pitch);
    const lapRisk = blankDev > 0.08 * pitch ? 'RISK' : Math.abs(blankDev) > 0.03 * pitch ? 'WARN' : 'PASS';
    const rootCompMPa = Math.round(-Math.min(0.65 * m.K, 0.42 * m.K * Math.pow(Math.max(0.05, rootStrain), m.n)));
    const rootHV = Mats && Mats.hardnessHV ? Mats.hardnessHV(m, rootStrain, tempC) : 220;

    return {
      dieType, majorD, minorD, blankD: +blankD.toFixed(3), pitch, threadL, revs,
      peakForceKN: +maxForceKN.toFixed(1),
      peakTorqueNm: +maxTorqueNm.toFixed(1),
      crestFillPct: +crestFillPct.toFixed(1),
      rootStrain: +rootStrain.toFixed(3),
      rootHV,
      rootCompressiveResidualMPa: rootCompMPa,
      lapRisk,
      note: lapRisk !== 'PASS' ? `Blank Ø${blankD.toFixed(3)} deviates ${blankDev > 0 ? '+' : ''}${blankDev.toFixed(3)} mm from pitch optimum: thread crest flaking/seam risk.` : 'Thread flank & crest fill balanced with compressive root stress benefit.',
      curve,
      helicalPts,
    };
  }

  /* 2. Radial-Axial Ring Rolling */
  function simulateRingRoll(spec = {}) {
    const Mats = load('FeaMaterials', './fea-materials.js');
    const m = Mats ? Mats.flowRow(spec.matKey || 'AISI4140') : { K: 820, n: 0.18, density: 7.85 };
    const od0 = clamp(Number(spec.od0 || 80), 15, 2000);
    const id0 = clamp(Number(spec.id0 || 40), 5, od0 - 6);
    const h0 = clamp(Number(spec.h0 || 35), 4, 800);
    const od1 = clamp(Number(spec.od1 || 140), od0 + 2, 4000);
    const h1 = clamp(Number(spec.h1 || h0 * 0.88), 3, h0 * 1.1);
    const vol = Math.PI * ((od0 / 2) ** 2 - (id0 / 2) ** 2) * h0;
    const id1 = 2 * Math.sqrt(Math.max(4, (od1 / 2) ** 2 - vol / (Math.PI * h1)));
    const mainRollD = Number(spec.mainRollD || 450), mandrelD = Number(spec.mandrelD || Math.max(12, id0 * 0.72));
    const passes = clamp(Math.round(spec.passes || 12), 4, 40), tempC = Number.isFinite(spec.tempC) ? spec.tempC : 950;
    const rateMul = Mats && Mats.rateTempFactor ? Mats.rateTempFactor(m, Number(spec.edot || 4), tempC).factor : 0.45;
    const t0 = (od0 - id0) / 2, t1 = (od1 - id1) / 2, curve = [];
    let maxRadKN = 0, maxAxKN = 0;

    for (let p = 1; p <= passes; p++) {
      const f = p / passes;
      const tCur = t0 + (t1 - t0) * f, odCur = od0 + (od1 - od0) * f, hCur = h0 + (h1 - h0) * f;
      const dt = Math.abs(t0 - t1) / passes, eqR = 2 / (1 / (mainRollD / 2) + 1 / (mandrelD / 2));
      const contactL = Math.sqrt(Math.max(0.1, eqR * dt));
      const eps = Math.log(t0 / Math.max(1, tCur)) + 0.05;
      const sig = m.K * Math.pow(Math.max(0.01, eps), m.n) * rateMul;
      const radKN = (sig * contactL * hCur * 1.25) / 1000, axKN = (sig * (tCur * contactL * 0.8) * 1.15) / 1000;
      if (radKN > maxRadKN) maxRadKN = radKN;
      if (axKN > maxAxKN) maxAxKN = axKN;
      curve.push({ pass: p, odMm: +odCur.toFixed(1), wallMm: +tCur.toFixed(2), radialKN: +radKN.toFixed(1), axialKN: +axKN.toFixed(1) });
    }
    const fishTailRatio = +((t0 / h0) / Math.max(0.1, t1 / h1)).toFixed(2);
    return {
      od0, id0, h0, od1: +od1.toFixed(1), id1: +id1.toFixed(1), h1: +h1.toFixed(1),
      wallReductionPct: +(((t0 - t1) / t0) * 100).toFixed(1),
      peakRadialKN: +maxRadKN.toFixed(1), peakAxialKN: +maxAxKN.toFixed(1),
      growthRatio: +(od1 / od0).toFixed(2),
      fishTailStatus: fishTailRatio > 1.65 ? 'WARN' : 'PASS',
      curve,
    };
  }

  /* 3. Orbital Forging / Rotary Swaging Incremental Process */
  function simulateRotary(spec = {}) {
    const Mats = load('FeaMaterials', './fea-materials.js');
    const m = Mats ? Mats.flowRow(spec.matKey || 'C1018') : { K: 620, n: 0.25 };
    const blankD = clamp(Number(spec.blankD || 14), 2, 250);
    const flangeD = clamp(Number(spec.flangeD || 26), blankD + 1, 400);
    const h0 = clamp(Number(spec.h0 || 16), 2, 200), h1 = clamp(Number(spec.h1 || h0 * (blankD / flangeD) ** 2), 1, h0);
    const tiltDeg = clamp(Number(spec.tiltDeg || 3.5), 1.0, 10.0), tempC = Number.isFinite(spec.tempC) ? spec.tempC : 20;
    const mode = spec.mode === 'swaging' ? 'swaging' : 'orbital';
    const rateMul = Mats && Mats.rateTempFactor ? Mats.rateTempFactor(m, Number(spec.edot || 8), tempC).factor : 1.0;

    const fullArea = Math.PI * (flangeD / 2) ** 2, epsFull = Math.log(h0 / Math.max(0.5, h1));
    const sigFull = m.K * Math.pow(Math.max(0.01, epsFull), m.n) * rateMul;
    const closedForceKN = (sigFull * fullArea * 1.35) / 1000;
    /* Instantaneous contact patch under inclined orbital peen or swaging dies is only 15%..32% of full face */
    const contactFrac = mode === 'swaging' ? 0.22 : clamp(0.14 + 0.025 * tiltDeg, 0.16, 0.35);
    const orbitalForceKN = closedForceKN * contactFrac * 1.15;
    const revs = clamp(Math.round(spec.revs || 14), 4, 50), curve = [];
    for (let r = 1; r <= revs; r++) {
      const f = r / revs, curD = blankD + (flangeD - blankD) * Math.sqrt(f);
      const curForce = orbitalForceKN * (0.35 + 0.65 * Math.pow(f, 0.7));
      curve.push({ rev: r, odMm: +curD.toFixed(2), forceKN: +curForce.toFixed(1) });
    }
    return {
      mode, tiltDeg, contactFrac: +contactFrac.toFixed(3),
      closedHeadingKN: +closedForceKN.toFixed(1),
      orbitalForceKN: +orbitalForceKN.toFixed(1),
      forceReductionPct: +((1 - orbitalForceKN / Math.max(1, closedForceKN)) * 100).toFixed(1),
      maxStrain: +epsFull.toFixed(3),
      curve,
    };
  }

  return { simulateThreadRoll, simulateRingRoll, simulateRotary };
})();

if (typeof module !== 'undefined') module.exports = RollingSolver;
if (typeof window !== 'undefined') window.RollingSolver = RollingSolver;
