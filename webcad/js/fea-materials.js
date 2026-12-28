// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Metal-Forming & Tooling Material Database: the one list all calculations and solver files use
 *   - Representative published reference values (verify with mill cert / lab test before final production!)
 *   - Elastic (E, nu), density, thermal (k, cp, alpha), Hollomon (K, n), Johnson-Cook (A, B, n, C, m, Tm, Tref),
 *     Cockcroft-Latham critical damage (Ccrit), hardness (HV), and cost/kg.
 *   - published: true = K and n agree with a published source (docs/FEA-VALIDATION.md); the others are typical values
 *     that nobody has confirmed yet, and the pages say so
 *   - yieldMPa and uts only where known; otherwise yield is the curve at 0.2 % strain (flowRow)
 *   - group Tool: die materials, not for the billet
 *   - Pure JS module with custom CSV stress-strain curve importer. */
'use strict';

const FeaMaterials = (() => {
  const DB = {
    /* ---- Carbon & Cold-Heading Steels ---- */
    C1006:     { key: 'C1006',     group: 'Carbon',    name: 'Carbon Steel 1006 (annealed)',   E: 205000, nu: 0.29, rho: 7.87, k: 52,   cp: 480, alpha: 1.2e-5, K: 530,  n: 0.26, yieldMPa: 170, uts: 300, published: true, A: 280, B: 410, jcn: 0.28, C: 0.022, m: 1.00, Tm: 1520, Ccrit: 0.85, hv: 110, costKg: 1.05, color: '#60a5fa' },
    C1010:     { key: 'C1010',     group: 'Carbon',    name: 'Carbon Steel 1010 (CHQ)',   E: 205000, nu: 0.29, rho: 7.87, k: 52,   cp: 480, alpha: 1.2e-5, K: 500,  n: 0.26, A: 300, B: 440, jcn: 0.29, C: 0.021, m: 1.00, Tm: 1515, Ccrit: 0.80, hv: 120, costKg: 1.10, color: '#3b82f6' },
    C1018:     { key: 'C1018',     group: 'Carbon',    name: 'Carbon Steel 1018 (annealed)',         E: 205000, nu: 0.29, rho: 7.87, k: 51.9, cp: 486, alpha: 1.2e-5, K: 620,  n: 0.25, yieldMPa: 220, uts: 341, A: 310, B: 490, jcn: 0.27, C: 0.020, m: 1.00, Tm: 1510, Ccrit: 0.72, hv: 130, costKg: 1.15, color: '#38bdf8' },
    C1022:     { key: 'C1022',     group: 'Carbon',    name: 'Carbon Steel 1022 (CHQ)',   E: 205000, nu: 0.29, rho: 7.86, k: 51,   cp: 486, alpha: 1.2e-5, K: 580,  n: 0.24, A: 350, B: 520, jcn: 0.26, C: 0.020, m: 1.00, Tm: 1500, Ccrit: 0.68, hv: 145, costKg: 1.22, color: '#0284c7' },
    C1035:     { key: 'C1035',     group: 'Carbon',    name: 'Carbon Steel 1035',         E: 205000, nu: 0.29, rho: 7.85, k: 49,   cp: 486, alpha: 1.15e-5,K: 660,  n: 0.22, A: 420, B: 560, jcn: 0.25, C: 0.018, m: 1.00, Tm: 1495, Ccrit: 0.58, hv: 165, costKg: 1.32, color: '#0369a1' },
    C1045:     { key: 'C1045',     group: 'Carbon',    name: 'Carbon Steel 1045',         E: 206000, nu: 0.29, rho: 7.85, k: 49.8, cp: 486, alpha: 1.12e-5,K: 760,  n: 0.19, A: 553, B: 601, jcn: 0.23, C: 0.013, m: 1.00, Tm: 1490, Ccrit: 0.48, hv: 190, costKg: 1.40, color: '#1d4ed8' },
    /* ---- Alloy & Boron Fastener Steels ---- */
    '10B21':   { key: '10B21',     group: 'Alloy',     name: 'Boron Steel 10B21 (CHQ)',   E: 205000, nu: 0.29, rho: 7.85, k: 48,   cp: 480, alpha: 1.2e-5, K: 620,  n: 0.22, A: 390, B: 540, jcn: 0.25, C: 0.019, m: 1.00, Tm: 1500, Ccrit: 0.65, hv: 155, costKg: 1.45, color: '#818cf8' },
    AISI4140:  { key: 'AISI4140',  group: 'Alloy',     name: 'Alloy Steel 4140 (Anneal)', E: 210000, nu: 0.29, rho: 7.85, k: 42.6, cp: 473, alpha: 1.22e-5,K: 820,  n: 0.18, A: 598, B: 768, jcn: 0.21, C: 0.014, m: 1.03, Tm: 1416, Ccrit: 0.50, hv: 200, costKg: 2.10, color: '#6366f1' },
    AISI4340:  { key: 'AISI4340',  group: 'Alloy',     name: 'Alloy Steel 4340 (Anneal)', E: 210000, nu: 0.29, rho: 7.85, k: 44.5, cp: 475, alpha: 1.23e-5,K: 910,  n: 0.17, A: 792, B: 510, jcn: 0.26, C: 0.014, m: 1.03, Tm: 1520, Ccrit: 0.45, hv: 225, costKg: 2.85, color: '#4f46e5' },
    AISI8620:  { key: 'AISI8620',  group: 'Alloy',     name: 'Case-Harden 8620',          E: 205000, nu: 0.29, rho: 7.85, k: 46.6, cp: 475, alpha: 1.15e-5,K: 690,  n: 0.21, A: 420, B: 580, jcn: 0.24, C: 0.016, m: 1.00, Tm: 1480, Ccrit: 0.58, hv: 170, costKg: 2.25, color: '#7c3aed' },
    SCM435:    { key: 'SCM435',    group: 'Alloy',     name: 'Cr-Mo Steel SCM435 (10.9)', E: 206000, nu: 0.29, rho: 7.85, k: 43,   cp: 470, alpha: 1.2e-5, K: 800,  n: 0.19, A: 540, B: 650, jcn: 0.22, C: 0.015, m: 1.02, Tm: 1450, Ccrit: 0.54, hv: 195, costKg: 2.30, color: '#9333ea' },
    /* ---- Stainless & Superalloys ---- */
    SS304:     { key: 'SS304',     group: 'Stainless', name: 'Stainless 304 (annealed)',       E: 193000, nu: 0.29, rho: 8.00, k: 16.2, cp: 500, alpha: 1.72e-5,K: 1275, n: 0.45, yieldMPa: 215, uts: 515, published: true, A: 310, B: 1000,jcn: 0.65, C: 0.070, m: 1.00, Tm: 1400, Ccrit: 0.62, hv: 160, costKg: 3.40, color: '#f97316' },
    SS316L:    { key: 'SS316L',    group: 'Stainless', name: 'Stainless Steel 316L',      E: 193000, nu: 0.30, rho: 8.00, k: 16.3, cp: 500, alpha: 1.60e-5,K: 1180, n: 0.42, A: 280, B: 920, jcn: 0.62, C: 0.068, m: 1.00, Tm: 1390, Ccrit: 0.66, hv: 155, costKg: 4.30, color: '#fb923c' },
    SS430:     { key: 'SS430',     group: 'Stainless', name: 'Ferritic Stainless 430',    E: 200000, nu: 0.28, rho: 7.75, k: 26.1, cp: 460, alpha: 1.04e-5,K: 760,  n: 0.23, A: 330, B: 560, jcn: 0.30, C: 0.030, m: 1.00, Tm: 1450, Ccrit: 0.60, hv: 165, costKg: 2.95, color: '#ea580c' },
    A286:      { key: 'A286',      group: 'Superalloy',name: 'Aerospace A286 (Anneal)',   E: 201000, nu: 0.30, rho: 7.94, k: 15.1, cp: 460, alpha: 1.65e-5,K: 1420, n: 0.38, A: 380, B: 1100,jcn: 0.50, C: 0.025, m: 1.05, Tm: 1390, Ccrit: 0.52, hv: 210, costKg: 18.5, color: '#c026d3' },
    /* ---- Non-Ferrous ---- */
    Al1100:    { key: 'Al1100',    group: 'Aluminium', name: 'Aluminium 1100-O',          E: 68900,  nu: 0.33, rho: 2.71, k: 222,  cp: 904, alpha: 2.36e-5,K: 180,  n: 0.20, yieldMPa: 34, uts: 90, published: true, A: 35,  B: 130, jcn: 0.30, C: 0.015, m: 1.34, Tm: 650,  Ccrit: 0.95, hv: 28,  costKg: 2.80, color: '#4ade80' },
    Al6061:    { key: 'Al6061',    group: 'Aluminium', name: 'Aluminium 6061-O',          E: 68900,  nu: 0.33, rho: 2.70, k: 180,  cp: 896, alpha: 2.36e-5,K: 205,  n: 0.20, yieldMPa: 55, uts: 125, published: true, A: 55,  B: 180, jcn: 0.34, C: 0.012, m: 1.34, Tm: 652,  Ccrit: 0.80, hv: 35,  costKg: 3.10, color: '#22c55e' },
    Al7075:    { key: 'Al7075',    group: 'Aluminium', name: 'Aluminium 7075-O',          E: 71700,  nu: 0.33, rho: 2.81, k: 130,  cp: 960, alpha: 2.34e-5,K: 400,  n: 0.17, yieldMPa: 103, uts: 228, published: true, A: 105, B: 310, jcn: 0.29, C: 0.015, m: 1.40, Tm: 635,  Ccrit: 0.55, hv: 62,  costKg: 5.40, color: '#16a34a' },
    CPTi:      { key: 'CPTi',      group: 'Titanium',  name: 'Titanium CP Grade 2',       E: 105000, nu: 0.34, rho: 4.51, k: 16.4, cp: 523, alpha: 8.6e-6, K: 650,  n: 0.18, A: 345, B: 500, jcn: 0.28, C: 0.025, m: 0.90, Tm: 1665, Ccrit: 0.52, hv: 155, costKg: 21.0, color: '#c084fc' },
    Ti6Al4V:   { key: 'Ti6Al4V',   group: 'Titanium',  name: 'Titanium Ti-6Al-4V (annealed)',        E: 114000, nu: 0.34, rho: 4.43, k: 6.7,  cp: 526, alpha: 8.6e-6, K: 1160, n: 0.05, yieldMPa: 880, uts: 950, published: true, A: 862, B: 331, jcn: 0.34, C: 0.012, m: 0.80, Tm: 1650, Ccrit: 0.38, hv: 330, costKg: 28.0, color: '#a855f7' },
    BrassC260: { key: 'BrassC260', group: 'Copper',    name: 'Brass C260 (annealed)',      E: 110000, nu: 0.34, rho: 8.53, k: 120,  cp: 375, alpha: 1.99e-5,K: 900,  n: 0.49, yieldMPa: 110, uts: 325, published: true, A: 112, B: 505, jcn: 0.42, C: 0.009, m: 1.68, Tm: 915,  Ccrit: 0.78, hv: 75,  costKg: 6.20, color: '#eab308' },
    CopperC110:{ key: 'CopperC110',group: 'Copper',    name: 'Copper C110 (annealed)',        E: 115000, nu: 0.34, rho: 8.94, k: 391,  cp: 385, alpha: 1.65e-5,K: 400,  n: 0.30, yieldMPa: 70, uts: 210, published: true, A: 90,  B: 292, jcn: 0.31, C: 0.025, m: 1.09, Tm: 1083, Ccrit: 1.05, hv: 50,  costKg: 8.90, color: '#ef4444' },
    /* ---- Die & Tooling Steels / Carbide ---- */
    H13:       { key: 'H13',       group: 'Tool',      name: 'Tool Steel H13 (48 HRC)',   E: 210000, nu: 0.30, rho: 7.80, k: 24.3, cp: 460, alpha: 1.04e-5,K: 1750, n: 0.08, A: 1450,B: 450, jcn: 0.25, C: 0.010, m: 1.10, Tm: 1427, Ccrit: 0.30, hv: 485, costKg: 7.50, color: '#94a3b8' },
    M2:        { key: 'M2',        group: 'Tool',      name: 'High-Speed Steel M2',       E: 210000, nu: 0.30, rho: 8.16, k: 24.0, cp: 420, alpha: 1.01e-5,K: 2200, n: 0.06, A: 1900,B: 400, jcn: 0.20, C: 0.008, m: 1.05, Tm: 1400, Ccrit: 0.22, hv: 760, costKg: 14.0, color: '#64748b' },
    D2:        { key: 'D2',        group: 'Tool',      name: 'Cold-Work Die Steel D2',    E: 210000, nu: 0.30, rho: 7.70, k: 20.0, cp: 460, alpha: 1.04e-5,K: 2050, n: 0.06, A: 1750,B: 380, jcn: 0.20, C: 0.008, m: 1.05, Tm: 1421, Ccrit: 0.20, hv: 680, costKg: 9.80, color: '#475569' },
    WCCo:      { key: 'WCCo',      group: 'Tool',      name: 'Tungsten Carbide WC-15Co',  E: 540000, nu: 0.22, rho: 14.0, k: 75.0, cp: 240, alpha: 5.5e-6, K: 3500, n: 0.04, A: 2800,B: 200, jcn: 0.20, C: 0.005, m: 1.00, Tm: 2870, Ccrit: 0.10, hv: 1200,costKg: 65.0, color: '#334155' },
  };

  /* Parse custom tensile/compression stress-strain CSV: "strain,stress" per line */
  function parseMaterialCSV(csvText) {
    const pts = [];
    const lines = String(csvText || '').split(/\r?\n/);
    for (const raw of lines) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      const parts = line.split(/[,\t;]/).map((s) => Number(s.trim()));
      if (parts.length >= 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1]) && parts[0] >= 0 && parts[1] > 0) {
        pts.push({ strain: parts[0], stress: parts[1] });
      }
    }
    pts.sort((a, b) => a.strain - b.strain);
    return pts;
  }

  function listByGroup(group) {
    return Object.values(DB).filter((m) => !group || m.group === group);
  }

  function get(key) {
    return DB[key] || DB.C1018;
  }

  /* What the calculations need of a row. An unknown yield strength is the curve itself at 0.2 % strain. */
  function flowRow(key) {
    const m = DB[key];
    return {
      key, name: m.name, group: m.group, E: m.E, nu: m.nu, K: m.K, n: m.n, density: m.rho, cp: m.cp, k: m.k, alpha: m.alpha,
      yieldMPa: m.yieldMPa || Math.round(m.K * Math.pow(0.002, m.n)), yieldKnown: Boolean(m.yieldMPa), uts: m.uts || null,
      published: Boolean(m.published), costKg: m.costKg, color: m.color,
    };
  }

  /* Everything a billet can be made of */
  const billetKeys = () => Object.keys(DB).filter((k) => DB[k].group !== 'Tool');

  return { DB, get, flowRow, billetKeys, listByGroup, parseMaterialCSV };
})();

if (typeof module !== 'undefined') module.exports = FeaMaterials;
if (typeof window !== 'undefined') window.FeaMaterials = FeaMaterials;
