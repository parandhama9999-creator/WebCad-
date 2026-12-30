// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Two-Way Coupled Multi-Body Tool Stack (Punch + Carbide Insert + Shrink Ring + Bolster + Press Frame)
 * Solves axial & radial elastic equilibrium between forming load, ram stretch, bolster dish,
 * shrink-fit bore growth, and Coffin-Manson / Basquin low-cycle fatigue life (N_f cycles). */
'use strict';

const CoupledToolFea = (() => {
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const num = (v, fb = 0) => { const x = Number(v); return Number.isFinite(x) ? x : fb; };

  /* Coffin-Manson & Basquin fatigue constants (representative handbook baselines; verify with supplier) */
  const FATIGUE = {
    WCCo: { E: 540000, sigF: 1180, b: -0.095, epsF: 0.0025, c: -0.55, limitMPa: 1000 },
    M2:   { E: 210000, sigF: 2850, b: -0.092, epsF: 0.045, c: -0.58, limitMPa: 1650 },
    H13:  { E: 210000, sigF: 2250, b: -0.088, epsF: 0.140, c: -0.60, limitMPa: 1200 },
    D2:   { E: 210000, sigF: 2550, b: -0.090, epsF: 0.055, c: -0.56, limitMPa: 1450 },
  };

  function fatigueLife(peakStressMPa, meanStressMPa = 0, matKey = 'WCCo') {
    const f = FATIGUE[matKey] || FATIGUE.WCCo;
    const amp = Math.max(20, Math.abs(peakStressMPa) * 0.5);
    const sigCorr = Math.max(20, (amp * f.sigF) / Math.max(200, f.sigF - clamp(meanStressMPa, -0.4 * f.sigF, 0.7 * f.sigF)));
    /* Solve Basquin+Manson total strain amplitude: sigCorr / E + eps_p vs target */
    let lo = 1, hi = 1e8;
    for (let i = 0; i < 42; i++) {
      const m = Math.sqrt(lo * hi), revs = 2 * m;
      const sigRevs = f.sigF * Math.pow(revs, f.b) + f.E * f.epsF * Math.pow(revs, f.c) * 0.15;
      if (sigRevs > sigCorr) lo = m; else hi = m;
    }
    return Math.round(clamp(Math.sqrt(lo * hi), 100, 5e7));
  }

  function stackStiffness(spec = {}) {
    const pressKN = clamp(num(spec.pressKN, 1000), 50, 50000);
    const punchD = clamp(num(spec.punchD, 16), 2, 300), punchL = clamp(num(spec.punchL, 65), 10, 400);
    const bolsterThick = clamp(num(spec.bolsterThickMm, 75), 15, 400), eTool = num(spec.E_tool, 210000);
    const rIn = clamp(num(spec.rIn, 6), 0.5, 150), rInt = clamp(num(spec.rInt, rIn * 2.4), rIn + 2, 300), rOut = clamp(num(spec.rOut, rIn * 4.8), rInt + 2, 500);
    const eCarbide = num(spec.E_carbide, 540000), eRing = num(spec.E_ring, 210000);

    const kPunchKNmm = (eTool * Math.PI * (punchD / 2) ** 2) / Math.max(10, punchL) / 1000;
    const kFrameKNmm = Math.max(400, pressKN * 2.6); // progressive horizontal header frame stiffness (~kN/mm)
    const kBolsterKNmm = ((eTool * Math.PI * (bolsterThick ** 2) * 0.35) / Math.max(20, rOut)) / 1000;
    const invAx = 1 / kPunchKNmm + 1 / kFrameKNmm + 1 / kBolsterKNmm;
    const kTotalAxKNmm = 1 / invAx;

    /* Radial compliance of compound WC-Co insert + H13 ring (mm per MPa internal pressure) */
    const k2 = (rInt / rIn) ** 2, k3 = (rOut / rInt) ** 2;
    const ringFactor = (rIn / eCarbide) * ((k2 + 1) / (k2 - 1) + 0.22) + (rIn / eRing) * 0.35 * ((k3 + 1) / (k3 - 1) + 0.3);
    const kDieRadMPaMm = 1 / Math.max(1e-6, ringFactor);
    return {
      kPunchKNmm: +kPunchKNmm.toFixed(1),
      kFrameKNmm: +kFrameKNmm.toFixed(1),
      kBolsterKNmm: +kBolsterKNmm.toFixed(1),
      kTotalAxKNmm: +kTotalAxKNmm.toFixed(1),
      kDieRadMPaMm: +kDieRadMPaMm.toFixed(1),
      dieComplianceMmMPa: +(1 / kDieRadMPaMm).toExponential(3),
    };
  }

  /* 2-Way coupled elastic feedback between forming load F_rigid(h) and multi-body press+tool stretch */
  function solveCoupledStack(spec = {}) {
    const stiff = stackStiffness(spec);
    const F0 = Math.max(1, num(spec.peakForceKN, 180));
    const boreMPa = Math.max(10, num(spec.borePressureMPa, 950));
    const strokeMm = Math.max(1, num(spec.strokeMm, 12));
    const insertTensionMPa = num(spec.insertTensionMPa, boreMPa * 0.72);
    const meanStressMPa = num(spec.meanStressMPa, -180);

    /* Gauss-Seidel 2-way coupling: axial ram/frame stretch increases gap deltaH, relieving peak closed-lockup slightly */
    let fCoupled = F0, dzTotal = 0;
    for (let iter = 0; iter < 12; iter++) {
      dzTotal = fCoupled / stiff.kTotalAxKNmm;
      const relax = 1 / (1 + 0.18 * (dzTotal / strokeMm));
      const fNext = F0 * relax;
      if (Math.abs(fNext - fCoupled) < 1e-4) { fCoupled = fNext; break; }
      fCoupled = 0.5 * fCoupled + 0.5 * fNext;
    }

    const punchCompMm = fCoupled / stiff.kPunchKNmm;
    const frameStretchMm = fCoupled / stiff.kFrameKNmm;
    const bolsterDishMm = fCoupled / stiff.kBolsterKNmm;
    const pCoupledMPa = boreMPa * (fCoupled / F0);
    const dieBoreOpenMm = (2 * pCoupledMPa) / stiff.kDieRadMPaMm;

    const coupledTensionMPa = insertTensionMPa * (fCoupled / F0);
    const lifeInsert = fatigueLife(coupledTensionMPa, meanStressMPa, 'WCCo');
    const punchStressMPa = (fCoupled * 1000) / Math.max(4, Math.PI * (num(spec.punchD, 16) / 2) ** 2);
    const lifePunch = fatigueLife(punchStressMPa, 0, 'M2');
    const status = lifeInsert < 35000 || coupledTensionMPa > 1000 || punchStressMPa > 2200 ? 'RISK' : lifeInsert < 120000 || dzTotal > 0.35 ? 'WARN' : 'PASS';

    return {
      stiff,
      rigidForceKN: +F0.toFixed(1),
      coupledForceKN: +fCoupled.toFixed(1),
      punchCompMm: +punchCompMm.toFixed(4),
      frameStretchMm: +frameStretchMm.toFixed(4),
      bolsterDishMm: +bolsterDishMm.toFixed(4),
      totalAxDeflectMm: +dzTotal.toFixed(4),
      dieBoreOpenMm: +dieBoreOpenMm.toFixed(4),
      punchStressMPa: Math.round(punchStressMPa),
      cyclesInsert: lifeInsert,
      cyclesPunch: lifePunch,
      status,
    };
  }

  return { FATIGUE, fatigueLife, stackStiffness, solveCoupledStack };
})();

if (typeof module !== 'undefined') module.exports = CoupledToolFea;
if (typeof window !== 'undefined') window.CoupledToolFea = CoupledToolFea;
