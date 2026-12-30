// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Microstructure, Dynamic/Static Recrystallization (DRX/SRX), TTT/CCT Phase Transformation,
 * Quench Distortion/Warpage & Multi-Temp/Strain-Rate Tabular Flow Engine (Item 4). */
'use strict';

const Metallurgy = (() => {
  const load = (g, f) => { if (typeof window !== 'undefined' && window[g]) return window[g]; try { if (typeof require !== 'undefined') return require(f); } catch (e) { /* optional */ } return null; };
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const R_GAS = 8.3145;

  const MET_DATA = {
    Carbon:     { Q: 285000, Ac3: 840, Ms: 380, critRateCs: 38, maxHrc: 54 },
    Alloy:      { Q: 315000, Ac3: 825, Ms: 310, critRateCs: 12, maxHrc: 60 },
    Stainless:  { Q: 395000, Ac3: 980, Ms: 90,  critRateCs: 140, maxHrc: 45 },
    Superalloy: { Q: 430000, Ac3: 1020,Ms: -50, critRateCs: 999, maxHrc: 44 },
    Nickel:     { Q: 360000, Ac3: 950, Ms: -50, critRateCs: 999, maxHrc: 38 },
    Aluminium:  { Q: 155000, Ac3: 515, Ms: -273,critRateCs: 999, maxHrc: 18 },
    Titanium:   { Q: 215000, Ac3: 960, Ms: 550, critRateCs: 85, maxHrc: 42 },
    Copper:     { Q: 198000, Ac3: 650, Ms: -273,critRateCs: 999, maxHrc: 20 },
  };
  const COOL_H = { water: 4500, polymer: 2200, oil: 1100, air: 45 };

  function astmGrainG(dUm) {
    /* ASTM E112 approximation: G ~ -3.2877 - 6.6439 * log10(d_mm) */
    const dMm = Math.max(1e-3, dUm / 1000);
    return +clamp(-3.2877 - 6.6439 * Math.log10(dMm), 1, 14).toFixed(2);
  }

  /* Dynamic & Post-Deformation Static Recrystallization + ASTM Grain Size Evolution */
  function recrystallizeStep(spec = {}) {
    const Mats = load('FeaMaterials', './fea-materials.js');
    const row = Mats ? Mats.flowRow(spec.matKey || 'C1018') : { group: 'Carbon', Tm: 1510 };
    const md = MET_DATA[row.group] || MET_DATA.Carbon;
    const d0 = clamp(Number(spec.d0Um || 45), 3, 500);
    const eps = Math.max(0, Number(spec.eps || 0.8));
    const edot = Math.max(1e-3, Number(spec.edot || 10));
    const tempC = clamp(Number(spec.tempC || 920), 20, 1300);
    const dwellSec = Math.max(0, Number(spec.dwellSec || 0.5));
    const Tk = tempC + 273.15, Tmelt = (row.Tm || 1500) + 273.15;

    if (tempC < 0.38 * (row.Tm || 1500)) {
      /* Cold-worked pancaked grains without DRX */
      const dDef = clamp(d0 * Math.exp(-0.35 * eps), 4, d0);
      return { regime: 'Cold / Work Hardened', tempC, Xdrx: 0, Xsrx: 0, Xtotal: 0, grainSizeUm: +dDef.toFixed(1), astmG: astmGrainG(dDef), zenerHollomon: null };
    }

    const Z = edot * Math.exp(Math.min(75, md.Q / (R_GAS * Tk)));
    const epsP = 0.0025 * Math.pow(d0, 0.35) * Math.pow(Math.max(1, Z), 0.14);
    const epsC = 0.72 * epsP;
    const xDrx = eps > epsC ? 1 - Math.exp(-0.693 * Math.pow((eps - epsC) / Math.max(0.05, epsP), 1.8)) : 0;
    const dDrx = clamp(2400 * Math.pow(Math.max(1e4, Z), -0.15) * (0.7 + 0.3 * (Tk / Tmelt)), 4, d0);

    const kSrx = 0.08 * Math.exp(-md.Q * 0.45 / (R_GAS * Tk)) * Math.pow(Math.max(0.05, eps), 1.2) * (1 - xDrx);
    const xSrx = dwellSec > 0 ? clamp((1 - xDrx) * (1 - Math.exp(-kSrx * dwellSec * 1e6)), 0, 1 - xDrx) : 0;
    const xTot = clamp(xDrx + xSrx, 0, 1);
    const dFinal = d0 * (1 - xTot) + dDrx * xTot;

    return {
      regime: xTot > 0.85 ? 'Full Recrystallized' : xTot > 0.15 ? 'Partial DRX / Duplex' : 'Warm Recovery',
      tempC, Xdrx: +xDrx.toFixed(3), Xsrx: +xSrx.toFixed(3), Xtotal: +xTot.toFixed(3),
      grainSizeUm: +dFinal.toFixed(1), astmG: astmGrainG(dFinal),
      zenerHollomon: +Z.toExponential(2),
    };
  }

  /* TTT/CCT Phase Transformation, Quench Hardness & Residual Distortion Warpage */
  function quenchTransform(spec = {}) {
    const Mats = load('FeaMaterials', './fea-materials.js');
    const row = Mats ? Mats.flowRow(spec.matKey || 'AISI4140') : { group: 'Alloy', density: 7.85, cp: 473, hv: 200 };
    const md = MET_DATA[row.group] || MET_DATA.Alloy;
    const medium = COOL_H[spec.medium] ? spec.medium : 'oil';
    const hCool = COOL_H[medium];
    const diam = clamp(Number(spec.diamMm || 16), 2, 300);
    const startC = clamp(Number(spec.austenitizeC || md.Ac3 + 35), 400, 1250);
    const rhoCp = (row.density || 7.85) * 1e3 * (row.cp || 475); // J / (m^3 K)

    if (md.Ms < 0) {
      return { hardened: false, note: `${row.name || spec.matKey} does not form quench martensite.`, surface: { martensite: 0, ferrite: 0, pearlite: 0, bainite: 0, austenite: 1, hv: row.hv || 160, hrc: 0 }, core: { martensite: 0, ferrite: 0, pearlite: 0, bainite: 0, austenite: 1, hv: row.hv || 160, hrc: 0 }, warpageMm: 0, crackRisk: 'PASS' };
    }

    const rM = (diam / 2) * 1e-3;
    const rateSurf = (hCool * (startC - 25)) / (rhoCp * (rM * 0.25));
    const rateCore = rateSurf / (1 + 0.12 * diam * (hCool / 1100));

    const phasesAt = (rate) => {
      const fM_nose = clamp(rate / (rate + md.critRateCs), 0, 0.96);
      const km = 1 - Math.exp(-0.011 * Math.max(0, md.Ms - 25));
      const mFrac = clamp(fM_nose * km, 0, 0.95);
      const rem = 1 - mFrac;
      const bFrac = rem * (rate > md.critRateCs * 0.35 ? 0.65 : 0.3);
      const pFrac = (rem - bFrac) * 0.6;
      const fFrac = Math.max(0, rem - bFrac - pFrac);
      const aFrac = Math.max(0, 1 - mFrac - bFrac - pFrac - fFrac);
      const hvM = (md.maxHrc * 11.2) + 80;
      const hv = Math.round(mFrac * hvM + bFrac * 340 + pFrac * 240 + fFrac * 170 + aFrac * (row.hv || 160));
      const hrc = Math.max(0, Math.round((hv - 140) / 11.2));
      return { martensite: +mFrac.toFixed(3), bainite: +bFrac.toFixed(3), pearlite: +pFrac.toFixed(3), ferrite: +fFrac.toFixed(3), austenite: +aFrac.toFixed(3), hv, hrc };
    };

    const surf = phasesAt(rateSurf), core = phasesAt(rateCore);
    /* Thermal + transformation volume expansion gradient drives distortion warpage (mm) & quench crack risk */
    const diffM = Math.abs(surf.martensite - core.martensite);
    const warpMm = +(0.0025 * diam * (0.4 + diffM) * (hCool / 1100)).toFixed(3);
    const crackRisk = (medium === 'water' && surf.martensite > 0.7 && row.group === 'Alloy') ? 'RISK' : diffM > 0.45 ? 'WARN' : 'PASS';
    return { hardened: true, medium, diamMm: diam, rateSurfCs: +rateSurf.toFixed(1), rateCoreCs: +rateCore.toFixed(1), surface: surf, core, warpageMm: warpMm, crackRisk };
  }

  /* Simufact-style Multi-Temp × Multi-Strain-Rate Tabular Flow Stress Surface */
  function buildFlowTable(matKey = 'C1018', temps = [20, 250, 500, 750, 1000], rates = [0.1, 1, 10, 100], strains = [0.02, 0.1, 0.25, 0.5, 1.0, 2.0]) {
    const Mats = load('FeaMaterials', './fea-materials.js');
    const m = Mats ? Mats.flowRow(matKey) : { K: 620, n: 0.25, C: 0.02, m: 1.0, Tm: 1510 };
    const table = temps.map((T) => rates.map((ed) => strains.map((e) => {
      const f = Mats && Mats.rateTempFactor ? Mats.rateTempFactor(m, ed, T).factor : 1;
      return +(m.K * Math.pow(e, m.n) * f).toFixed(1);
    })));
    return { matKey, temps, rates, strains, table };
  }

  function evalFlowTable(tbl, eps, edot, tempC) {
    const bracket = (arr, x) => {
      if (x <= arr[0]) return [0, 0, 0];
      if (x >= arr[arr.length - 1]) return [arr.length - 1, arr.length - 1, 0];
      let i = 0; while (arr[i + 1] < x) i++;
      return [i, i + 1, (x - arr[i]) / Math.max(1e-9, arr[i + 1] - arr[i])];
    };
    const [t0, t1, wt] = bracket(tbl.temps, tempC);
    const [r0, r1, wr] = bracket(tbl.rates.map(Math.log10), Math.log10(Math.max(1e-4, edot)));
    const [e0, e1, we] = bracket(tbl.strains, eps);
    const at = (it, ir, ie) => tbl.table[it][ir][ie];
    const mixR = (it, ie) => at(it, r0, ie) * (1 - wr) + at(it, r1, ie) * wr;
    const mixE = (it) => mixR(it, e0) * (1 - we) + mixR(it, e1) * we;
    return +(mixE(t0) * (1 - wt) + mixE(t1) * wt).toFixed(1);
  }

  return { MET_DATA, astmGrainG, recrystallizeStep, quenchTransform, buildFlowTable, evalFlowTable };
})();

if (typeof module !== 'undefined') module.exports = Metallurgy;
if (typeof window !== 'undefined') window.Metallurgy = Metallurgy;
