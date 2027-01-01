// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Metal-Forming & Tooling Material Database: the one list all calculations and solver files use
 *   - Representative published reference values (verify with mill cert / lab test before final production!)
 *   - Elastic (E, nu), density, thermal (k, cp, alpha), Hollomon (K, n), Johnson-Cook (A, B, n, C, m, Tm, Tref),
 *     Cockcroft-Latham critical damage (Ccrit), hardness (HV), and cost/kg.
 *   - published: true = K and n agree with a published source (docs/FEA-VALIDATION.md); the others are typical values
 *     that nobody has confirmed yet, and the pages say so
 *   - yieldMPa and uts only where known; otherwise yield is the curve at 0.2 % strain (flowRow)
 *   - group Tool: die materials, not for the billet
 *   - OWN: a material the user gives, from K and n, from a certificate or from a test curve (setOwn)
 *   - Pure JS module with custom CSV stress-strain curve importer. */
'use strict';

const FeaMaterials = (() => {
  const DB = {
    /* ---- Carbon & Cold-Heading Steels ---- */
    C1006:     { key: 'C1006',     group: 'Carbon',    name: 'Carbon Steel 1006 (annealed)',   E: 205000, nu: 0.29, rho: 7.87, k: 52,   cp: 480, alpha: 1.2e-5, K: 530,  n: 0.26, yieldMPa: 170, uts: 300, published: true, A: 280, B: 410, jcn: 0.28, C: 0.022, m: 1.00, Tm: 1520, Ccrit: 0.85, hv: 110, costKg: 1.05, color: '#60a5fa' },
    C1008:     { key: 'C1008',     group: 'Carbon',    name: 'Carbon Steel 1008 (CHQ)',        E: 205000, nu: 0.29, rho: 7.87, k: 52,   cp: 480, alpha: 1.2e-5, K: 520,  n: 0.26, yieldMPa: 185, A: 290, B: 425, jcn: 0.28, C: 0.021, m: 1.00, Tm: 1518, Ccrit: 0.83, hv: 115, costKg: 1.07, color: '#60a5fa' },
    C1010:     { key: 'C1010',     group: 'Carbon',    name: 'Carbon Steel 1010 (CHQ)',   E: 205000, nu: 0.29, rho: 7.87, k: 52,   cp: 480, alpha: 1.2e-5, K: 500,  n: 0.26, A: 300, B: 440, jcn: 0.29, C: 0.021, m: 1.00, Tm: 1515, Ccrit: 0.80, hv: 120, costKg: 1.10, color: '#3b82f6' },
    C1015:     { key: 'C1015',     group: 'Carbon',    name: 'Carbon Steel 1015 (CHQ)',        E: 205000, nu: 0.29, rho: 7.87, k: 51.9, cp: 484, alpha: 1.2e-5, K: 560,  n: 0.25, yieldMPa: 205, A: 305, B: 470, jcn: 0.27, C: 0.020, m: 1.00, Tm: 1512, Ccrit: 0.76, hv: 125, costKg: 1.13, color: '#38bdf8' },
    C1018:     { key: 'C1018',     group: 'Carbon',    name: 'Carbon Steel 1018 (annealed)',         E: 205000, nu: 0.29, rho: 7.87, k: 51.9, cp: 486, alpha: 1.2e-5, K: 620,  n: 0.25, yieldMPa: 220, uts: 341, A: 310, B: 490, jcn: 0.27, C: 0.020, m: 1.00, Tm: 1510, Ccrit: 0.72, hv: 130, costKg: 1.15, color: '#38bdf8' },
    C1022:     { key: 'C1022',     group: 'Carbon',    name: 'Carbon Steel 1022 (CHQ)',   E: 205000, nu: 0.29, rho: 7.86, k: 51,   cp: 486, alpha: 1.2e-5, K: 580,  n: 0.24, A: 350, B: 520, jcn: 0.26, C: 0.020, m: 1.00, Tm: 1500, Ccrit: 0.68, hv: 145, costKg: 1.22, color: '#0284c7' },
    C1035:     { key: 'C1035',     group: 'Carbon',    name: 'Carbon Steel 1035',         E: 205000, nu: 0.29, rho: 7.85, k: 49,   cp: 486, alpha: 1.15e-5,K: 660,  n: 0.22, A: 420, B: 560, jcn: 0.25, C: 0.018, m: 1.00, Tm: 1495, Ccrit: 0.58, hv: 165, costKg: 1.32, color: '#0369a1' },
    C1038:     { key: 'C1038',     group: 'Carbon',    name: 'Carbon Steel 1038 (8.8 Bolt)',   E: 205000, nu: 0.29, rho: 7.85, k: 49,   cp: 486, alpha: 1.15e-5,K: 705,  n: 0.21, yieldMPa: 295, A: 445, B: 575, jcn: 0.24, C: 0.017, m: 1.00, Tm: 1492, Ccrit: 0.55, hv: 172, costKg: 1.35, color: '#0369a1' },
    C1045:     { key: 'C1045',     group: 'Carbon',    name: 'Carbon Steel 1045',         E: 206000, nu: 0.29, rho: 7.85, k: 49.8, cp: 486, alpha: 1.12e-5,K: 760,  n: 0.19, A: 553, B: 601, jcn: 0.23, C: 0.013, m: 1.00, Tm: 1490, Ccrit: 0.48, hv: 190, costKg: 1.40, color: '#1d4ed8' },
    C1045HR:   { key: 'C1045HR',   group: 'Carbon',    name: 'Carbon Steel 1045 (hot rolled)', E: 206000, nu: 0.29, rho: 7.85, k: 49.8, cp: 486, alpha: 1.12e-5, K: 965, n: 0.14, yieldMPa: 310, uts: 565, published: true, A: 620, B: 680, jcn: 0.19, C: 0.013, m: 1.00, Tm: 1490, Ccrit: 0.44, hv: 215, costKg: 1.40, color: '#1e3a8a' },
    /* ---- Alloy & Boron Fastener Steels ---- */
    '10B21':   { key: '10B21',     group: 'Alloy',     name: 'Boron Steel 10B21 (CHQ)',   E: 205000, nu: 0.29, rho: 7.85, k: 48,   cp: 480, alpha: 1.2e-5, K: 620,  n: 0.22, A: 390, B: 540, jcn: 0.25, C: 0.019, m: 1.00, Tm: 1500, Ccrit: 0.65, hv: 155, costKg: 1.45, color: '#818cf8' },
    '10B33':   { key: '10B33',     group: 'Alloy',     name: 'Boron Steel 10B33 (CHQ)',   E: 205000, nu: 0.29, rho: 7.85, k: 47.0, cp: 480, alpha: 1.2e-5, K: 710,  n: 0.20, yieldMPa: 310, A: 410, B: 610, jcn: 0.23, C: 0.017, m: 1.00, Tm: 1495, Ccrit: 0.56, hv: 175, costKg: 1.55, color: '#6366f1' },
    '10B38':   { key: '10B38',     group: 'Alloy',     name: 'Boron Steel 10B38 (10.9)',  E: 205000, nu: 0.29, rho: 7.85, k: 46.5, cp: 480, alpha: 1.2e-5, K: 745,  n: 0.19, yieldMPa: 330, A: 435, B: 635, jcn: 0.22, C: 0.016, m: 1.00, Tm: 1490, Ccrit: 0.53, hv: 185, costKg: 1.60, color: '#6366f1' },
    '15B25':   { key: '15B25',     group: 'Alloy',     name: 'Mn-Boron 15B25 (CHQ)',      E: 205000, nu: 0.29, rho: 7.85, k: 45.0, cp: 480, alpha: 1.2e-5, K: 685,  n: 0.21, yieldMPa: 290, A: 395, B: 585, jcn: 0.23, C: 0.018, m: 1.00, Tm: 1495, Ccrit: 0.60, hv: 168, costKg: 1.58, color: '#818cf8' },
    '16MnCr5': { key: '16MnCr5',   group: 'Alloy',     name: 'Case-Harden 16MnCr5',       E: 206000, nu: 0.29, rho: 7.85, k: 44.0, cp: 475, alpha: 1.15e-5,K: 720,  n: 0.20, yieldMPa: 315, A: 430, B: 605, jcn: 0.22, C: 0.016, m: 1.01, Tm: 1480, Ccrit: 0.58, hv: 178, costKg: 2.15, color: '#7c3aed' },
    '20MnCr5': { key: '20MnCr5',   group: 'Alloy',     name: 'Case-Harden 20MnCr5',       E: 206000, nu: 0.29, rho: 7.85, k: 43.5, cp: 475, alpha: 1.15e-5,K: 755,  n: 0.19, yieldMPa: 335, A: 455, B: 630, jcn: 0.21, C: 0.015, m: 1.01, Tm: 1475, Ccrit: 0.54, hv: 188, costKg: 2.20, color: '#7c3aed' },
    AISI4037:  { key: 'AISI4037',  group: 'Alloy',     name: 'Alloy Steel 4037 (Socket CHQ)', E: 206000, nu: 0.29, rho: 7.85, k: 45.0, cp: 475, alpha: 1.2e-5, K: 740, n: 0.19, yieldMPa: 325, A: 440, B: 620, jcn: 0.22, C: 0.016, m: 1.01, Tm: 1485, Ccrit: 0.55, hv: 185, costKg: 1.95, color: '#8b5cf6' },
    AISI4140:  { key: 'AISI4140',  group: 'Alloy',     name: 'Alloy Steel 4140 (Anneal)', E: 210000, nu: 0.29, rho: 7.85, k: 42.6, cp: 473, alpha: 1.22e-5,K: 820,  n: 0.18, A: 598, B: 768, jcn: 0.21, C: 0.014, m: 1.03, Tm: 1416, Ccrit: 0.50, hv: 200, costKg: 2.10, color: '#6366f1' },
    '42CrMo4': { key: '42CrMo4',   group: 'Alloy',     name: 'Cr-Mo Steel 42CrMo4 (12.9)',E: 210000, nu: 0.29, rho: 7.85, k: 42.5, cp: 473, alpha: 1.22e-5,K: 830,  n: 0.18, yieldMPa: 360, A: 590, B: 775, jcn: 0.21, C: 0.014, m: 1.03, Tm: 1420, Ccrit: 0.50, hv: 205, costKg: 2.25, color: '#6366f1' },
    AISI4135:  { key: 'AISI4135',  group: 'Alloy',     name: 'Alloy Steel 4135 (annealed)', E: 205000, nu: 0.29, rho: 7.85, k: 42.6, cp: 473, alpha: 1.22e-5, K: 1015, n: 0.17, yieldMPa: 340, uts: 550, published: true, A: 560, B: 780, jcn: 0.20, C: 0.014, m: 1.02, Tm: 1430, Ccrit: 0.50, hv: 205, costKg: 2.10, color: '#4338ca' },
    AISI4340:  { key: 'AISI4340',  group: 'Alloy',     name: 'Alloy Steel 4340 (Anneal)', E: 210000, nu: 0.29, rho: 7.85, k: 44.5, cp: 475, alpha: 1.23e-5,K: 910,  n: 0.17, A: 792, B: 510, jcn: 0.26, C: 0.014, m: 1.03, Tm: 1520, Ccrit: 0.45, hv: 225, costKg: 2.85, color: '#4f46e5' },
    AISI5140:  { key: 'AISI5140',  group: 'Alloy',     name: 'Cr Steel 5140 (Anneal)',    E: 206000, nu: 0.29, rho: 7.85, k: 44.0, cp: 475, alpha: 1.20e-5,K: 790,  n: 0.18, yieldMPa: 340, A: 510, B: 670, jcn: 0.21, C: 0.015, m: 1.02, Tm: 1450, Ccrit: 0.52, hv: 192, costKg: 1.98, color: '#6366f1' },
    AISI52100: { key: 'AISI52100', group: 'Alloy',     name: 'Bearing Steel 52100 (Spher.)', E: 210000, nu: 0.29, rho: 7.81, k: 46.6, cp: 475, alpha: 1.19e-5, K: 880, n: 0.16, yieldMPa: 375, A: 580, B: 740, jcn: 0.19, C: 0.013, m: 1.02, Tm: 1424, Ccrit: 0.44, hv: 210, costKg: 2.65, color: '#4338ca' },
    AISI8620:  { key: 'AISI8620',  group: 'Alloy',     name: 'Case-Harden 8620',          E: 205000, nu: 0.29, rho: 7.85, k: 46.6, cp: 475, alpha: 1.15e-5,K: 690,  n: 0.21, A: 420, B: 580, jcn: 0.24, C: 0.016, m: 1.00, Tm: 1480, Ccrit: 0.58, hv: 170, costKg: 2.25, color: '#7c3aed' },
    SCM435:    { key: 'SCM435',    group: 'Alloy',     name: 'Cr-Mo Steel SCM435 (10.9)', E: 206000, nu: 0.29, rho: 7.85, k: 43,   cp: 470, alpha: 1.2e-5, K: 800,  n: 0.19, A: 540, B: 650, jcn: 0.22, C: 0.015, m: 1.02, Tm: 1450, Ccrit: 0.54, hv: 195, costKg: 2.30, color: '#9333ea' },
    /* ---- Stainless & Superalloys ---- */
    SS302HQ:   { key: 'SS302HQ',   group: 'Stainless', name: 'Stainless 302HQ (Cu-CHQ)',  E: 193000, nu: 0.29, rho: 8.00, k: 16.0, cp: 500, alpha: 1.72e-5,K: 1120, n: 0.36, yieldMPa: 205, A: 260, B: 850, jcn: 0.52, C: 0.060, m: 1.00, Tm: 1420, Ccrit: 0.72, hv: 150, costKg: 3.80, color: '#fb7185' },
    SS304:     { key: 'SS304',     group: 'Stainless', name: 'Stainless 304 (annealed)',       E: 193000, nu: 0.29, rho: 8.00, k: 16.2, cp: 500, alpha: 1.72e-5,K: 1275, n: 0.45, yieldMPa: 215, uts: 515, published: true, A: 310, B: 1000,jcn: 0.65, C: 0.070, m: 1.00, Tm: 1400, Ccrit: 0.62, hv: 160, costKg: 3.40, color: '#f97316' },
    SS316Cu:   { key: 'SS316Cu',   group: 'Stainless', name: 'Stainless 316Cu (CHQ)',     E: 193000, nu: 0.30, rho: 8.00, k: 16.2, cp: 500, alpha: 1.60e-5,K: 1090, n: 0.34, yieldMPa: 210, A: 265, B: 820, jcn: 0.48, C: 0.058, m: 1.00, Tm: 1390, Ccrit: 0.74, hv: 152, costKg: 4.50, color: '#f472b6' },
    SS316L:    { key: 'SS316L',    group: 'Stainless', name: 'Stainless Steel 316L',      E: 193000, nu: 0.30, rho: 8.00, k: 16.3, cp: 500, alpha: 1.60e-5,K: 1180, n: 0.42, A: 280, B: 920, jcn: 0.62, C: 0.068, m: 1.00, Tm: 1390, Ccrit: 0.66, hv: 155, costKg: 4.30, color: '#fb923c' },
    SS321:     { key: 'SS321',     group: 'Stainless', name: 'Stainless Steel 321 (Ti)',  E: 193000, nu: 0.30, rho: 8.00, k: 16.1, cp: 500, alpha: 1.66e-5,K: 1210, n: 0.40, yieldMPa: 225, A: 295, B: 940, jcn: 0.56, C: 0.062, m: 1.00, Tm: 1400, Ccrit: 0.64, hv: 162, costKg: 4.40, color: '#fb923c' },
    SS410:     { key: 'SS410',     group: 'Stainless', name: 'Martensitic SS 410 (Anneal)', E: 200000, nu: 0.28, rho: 7.75, k: 24.9, cp: 460, alpha: 9.9e-6, K: 810, n: 0.21, yieldMPa: 290, A: 350, B: 610, jcn: 0.27, C: 0.028, m: 1.00, Tm: 1480, Ccrit: 0.56, hv: 175, costKg: 3.10, color: '#ea580c' },
    SS420:     { key: 'SS420',     group: 'Stainless', name: 'Martensitic SS 420 (Anneal)', E: 200000, nu: 0.28, rho: 7.75, k: 24.9, cp: 460, alpha: 1.02e-5,K: 890,  n: 0.19, yieldMPa: 345, A: 400, B: 675, jcn: 0.24, C: 0.026, m: 1.00, Tm: 1460, Ccrit: 0.48, hv: 195, costKg: 3.30, color: '#dc2626' },
    SS430:     { key: 'SS430',     group: 'Stainless', name: 'Ferritic Stainless 430',    E: 200000, nu: 0.28, rho: 7.75, k: 26.1, cp: 460, alpha: 1.04e-5,K: 760,  n: 0.23, A: 330, B: 560, jcn: 0.30, C: 0.030, m: 1.00, Tm: 1450, Ccrit: 0.60, hv: 165, costKg: 2.95, color: '#ea580c' },
    A286:      { key: 'A286',      group: 'Superalloy',name: 'Aerospace A286 (Anneal)',   E: 201000, nu: 0.30, rho: 7.94, k: 15.1, cp: 460, alpha: 1.65e-5,K: 1420, n: 0.38, A: 380, B: 1100,jcn: 0.50, C: 0.025, m: 1.05, Tm: 1390, Ccrit: 0.52, hv: 210, costKg: 18.5, color: '#c026d3' },
    Inconel718:{ key: 'Inconel718',group: 'Superalloy',name: 'Inconel 718 (Solution)',    E: 200000, nu: 0.29, rho: 8.19, k: 11.4, cp: 435, alpha: 1.30e-5,K: 1680, n: 0.34, yieldMPa: 480, A: 450, B: 1350,jcn: 0.42, C: 0.017, m: 1.30, Tm: 1336, Ccrit: 0.44, hv: 265, costKg: 42.0, color: '#a21caf' },
    Monel400:  { key: 'Monel400',  group: 'Nickel',    name: 'Monel 400 (Ni-Cu Alloy)',   E: 179000, nu: 0.32, rho: 8.80, k: 21.8, cp: 427, alpha: 1.39e-5,K: 850,  n: 0.33, yieldMPa: 240, A: 240, B: 650, jcn: 0.36, C: 0.032, m: 1.05, Tm: 1350, Ccrit: 0.65, hv: 145, costKg: 26.0, color: '#d946ef' },
    /* ---- Non-Ferrous ---- */
    Al1100:    { key: 'Al1100',    group: 'Aluminium', name: 'Aluminium 1100-O',          E: 68900,  nu: 0.33, rho: 2.71, k: 222,  cp: 904, alpha: 2.36e-5,K: 180,  n: 0.20, yieldMPa: 34, uts: 90, published: true, A: 35,  B: 130, jcn: 0.30, C: 0.015, m: 1.34, Tm: 650,  Ccrit: 0.95, hv: 28,  costKg: 2.80, color: '#4ade80' },
    Al5052O:   { key: 'Al5052O',   group: 'Aluminium', name: 'Aluminium 5052-O (Rivet)',  E: 70300,  nu: 0.33, rho: 2.68, k: 138,  cp: 880, alpha: 2.38e-5,K: 265,  n: 0.16, yieldMPa: 90, A: 90, B: 215, jcn: 0.26, C: 0.014, m: 1.32, Tm: 649,  Ccrit: 0.74, hv: 47,  costKg: 3.40, color: '#22c55e' },
    Al5056O:   { key: 'Al5056O',   group: 'Aluminium', name: 'Aluminium 5056-O (Rivet)',  E: 71000,  nu: 0.33, rho: 2.64, k: 117,  cp: 904, alpha: 2.41e-5,K: 390,  n: 0.22, yieldMPa: 150, A: 150, B: 290, jcn: 0.32, C: 0.015, m: 1.30, Tm: 638,  Ccrit: 0.68, hv: 65,  costKg: 4.10, color: '#10b981' },
    Al6061:    { key: 'Al6061',    group: 'Aluminium', name: 'Aluminium 6061-O',          E: 68900,  nu: 0.33, rho: 2.70, k: 180,  cp: 896, alpha: 2.36e-5,K: 205,  n: 0.20, yieldMPa: 55, uts: 125, published: true, A: 55,  B: 180, jcn: 0.34, C: 0.012, m: 1.34, Tm: 652,  Ccrit: 0.80, hv: 35,  costKg: 3.10, color: '#22c55e' },
    Al6061T6:  { key: 'Al6061T6',  group: 'Aluminium', name: 'Aluminium 6061-T6',         E: 68900,  nu: 0.33, rho: 2.70, k: 167,  cp: 896, alpha: 2.36e-5, K: 410, n: 0.05, yieldMPa: 276, uts: 310, published: true, A: 280, B: 170, jcn: 0.28, C: 0.011, m: 1.34, Tm: 652, Ccrit: 0.42, hv: 105, costKg: 3.10, color: '#15803d' },
    Al2024O:   { key: 'Al2024O',   group: 'Aluminium', name: 'Aluminium 2024-O (Rivet)',  E: 73100,  nu: 0.33, rho: 2.78, k: 193,  cp: 875, alpha: 2.32e-5,K: 350,  n: 0.21, yieldMPa: 75,  A: 95,  B: 280, jcn: 0.31, C: 0.014, m: 1.35, Tm: 638,  Ccrit: 0.65, hv: 48,  costKg: 5.30, color: '#84cc16' },
    Al2024T4:  { key: 'Al2024T4',  group: 'Aluminium', name: 'Aluminium 2024-T4',         E: 73100,  nu: 0.33, rho: 2.78, k: 121,  cp: 875, alpha: 2.32e-5, K: 690, n: 0.16, yieldMPa: 324, uts: 469, published: true, A: 325, B: 410, jcn: 0.30, C: 0.014, m: 1.30, Tm: 638, Ccrit: 0.45, hv: 135, costKg: 5.40, color: '#65a30d' },
    Al7075:    { key: 'Al7075',    group: 'Aluminium', name: 'Aluminium 7075-O',          E: 71700,  nu: 0.33, rho: 2.81, k: 130,  cp: 960, alpha: 2.34e-5,K: 400,  n: 0.17, yieldMPa: 103, uts: 228, published: true, A: 105, B: 310, jcn: 0.29, C: 0.015, m: 1.40, Tm: 635,  Ccrit: 0.55, hv: 62,  costKg: 5.40, color: '#16a34a' },
    CPTi:      { key: 'CPTi',      group: 'Titanium',  name: 'Titanium CP Grade 2',       E: 105000, nu: 0.34, rho: 4.51, k: 16.4, cp: 523, alpha: 8.6e-6, K: 650,  n: 0.18, A: 345, B: 500, jcn: 0.28, C: 0.025, m: 0.90, Tm: 1665, Ccrit: 0.52, hv: 155, costKg: 21.0, color: '#c084fc' },
    Ti6Al4V:   { key: 'Ti6Al4V',   group: 'Titanium',  name: 'Titanium Ti-6Al-4V (annealed)',        E: 114000, nu: 0.34, rho: 4.43, k: 6.7,  cp: 526, alpha: 8.6e-6, K: 1160, n: 0.05, yieldMPa: 880, uts: 950, published: true, A: 862, B: 331, jcn: 0.34, C: 0.012, m: 0.80, Tm: 1650, Ccrit: 0.38, hv: 330, costKg: 28.0, color: '#a855f7' },
    BrassC260: { key: 'BrassC260', group: 'Copper',    name: 'Brass C260 (annealed)',      E: 110000, nu: 0.34, rho: 8.53, k: 120,  cp: 375, alpha: 1.99e-5,K: 900,  n: 0.49, yieldMPa: 110, uts: 325, published: true, A: 112, B: 505, jcn: 0.42, C: 0.009, m: 1.68, Tm: 915,  Ccrit: 0.78, hv: 75,  costKg: 6.20, color: '#eab308' },
    CuZn37:    { key: 'CuZn37',    group: 'Copper',    name: 'Heading Brass CuZn37',      E: 110000, nu: 0.34, rho: 8.44, k: 120,  cp: 377, alpha: 2.0e-5, K: 760,  n: 0.42, yieldMPa: 135, A: 135, B: 465, jcn: 0.38, C: 0.010, m: 1.60, Tm: 905,  Ccrit: 0.74, hv: 82,  costKg: 6.40, color: '#ca8a04' },
    CopperC110:{ key: 'CopperC110',group: 'Copper',    name: 'Copper C110 (annealed)',        E: 115000, nu: 0.34, rho: 8.94, k: 391,  cp: 385, alpha: 1.65e-5,K: 400,  n: 0.30, yieldMPa: 70, uts: 210, published: true, A: 90,  B: 292, jcn: 0.31, C: 0.025, m: 1.09, Tm: 1083, Ccrit: 1.05, hv: 50,  costKg: 8.90, color: '#ef4444' },
    BronzeC510:{ key: 'BronzeC510',group: 'Copper',    name: 'Phosphor Bronze C510 (annealed)', E: 110000, nu: 0.34, rho: 8.86, k: 69, cp: 380, alpha: 1.78e-5, K: 720, n: 0.46, uts: 340, published: true, A: 150, B: 580, jcn: 0.44, C: 0.014, m: 1.25, Tm: 975, Ccrit: 0.72, hv: 85, costKg: 8.90, color: '#b45309' },
    /* ---- Die & Tooling Steels / Carbide ---- */
    H13:       { key: 'H13',       group: 'Tool',      name: 'Tool Steel H13 (48 HRC)',   E: 210000, nu: 0.30, rho: 7.80, k: 24.3, cp: 460, alpha: 1.04e-5,K: 1750, n: 0.08, A: 1450,B: 450, jcn: 0.25, C: 0.010, m: 1.10, Tm: 1427, Ccrit: 0.30, hv: 485, costKg: 7.50, color: '#94a3b8' },
    M2:        { key: 'M2',        group: 'Tool',      name: 'High-Speed Steel M2',       E: 210000, nu: 0.30, rho: 8.16, k: 24.0, cp: 420, alpha: 1.01e-5,K: 2200, n: 0.06, A: 1900,B: 400, jcn: 0.20, C: 0.008, m: 1.05, Tm: 1400, Ccrit: 0.22, hv: 760, costKg: 14.0, color: '#64748b' },
    D2:        { key: 'D2',        group: 'Tool',      name: 'Cold-Work Die Steel D2',    E: 210000, nu: 0.30, rho: 7.70, k: 20.0, cp: 460, alpha: 1.04e-5,K: 2050, n: 0.06, A: 1750,B: 380, jcn: 0.20, C: 0.008, m: 1.05, Tm: 1421, Ccrit: 0.20, hv: 680, costKg: 9.80, color: '#475569' },
    WCCo:      { key: 'WCCo',      group: 'Tool',      name: 'Tungsten Carbide WC-15Co',  E: 540000, nu: 0.22, rho: 14.0, k: 75.0, cp: 240, alpha: 5.5e-6, K: 3500, n: 0.04, A: 2800,B: 200, jcn: 0.20, C: 0.005, m: 1.00, Tm: 2870, Ccrit: 0.10, hv: 1200,costKg: 65.0, color: '#334155' },
  };

  /* Aerospace and automotive alloys, soft (annealed or solution treated) unless the name says otherwise: what a data sheet gives, yield and tensile strength, and the
   * uniform strain n typical of the alloy. K follows from the tensile strength, K = Rm (e/n)^n. Typical values, none confirmed (published stays false): the certificate of the bar counts.
   * [key, group, name, yield, tensile, n, E GPa, density, k, cp, alpha 1e-6, melting, critical damage, cost, use] */
  const MORE = [
    ['N06625', 'Superalloy', 'Nickel alloy 625, N06625 (annealed)', 460, 880, 0.37, 207, 8.44, 9.8, 410, 12.8, 1290, 0.5, 45, 'Aero'],
    ['N06600', 'Superalloy', 'Nickel alloy 600, N06600 (annealed)', 280, 655, 0.33, 214, 8.47, 14.9, 444, 13.3, 1354, 0.55, 32, 'Aero'],
    ['N07750', 'Superalloy', 'Nickel alloy X-750, N07750 (solution)', 350, 790, 0.34, 213, 8.28, 12, 431, 12.6, 1393, 0.5, 48, 'Aero'],
    ['N06002', 'Superalloy', 'Nickel alloy X, N06002 (solution)', 360, 755, 0.35, 205, 8.22, 9.1, 486, 13.9, 1260, 0.5, 50, 'Aero'],
    ['N10276', 'Superalloy', 'Nickel alloy C-276, N10276 (solution)', 355, 790, 0.40, 205, 8.89, 10.2, 427, 11.2, 1325, 0.5, 48, 'Aero'],
    ['N07001', 'Superalloy', 'Nickel alloy N07001 (solution)', 500, 980, 0.30, 213, 8.19, 10.7, 418, 12.2, 1330, 0.45, 75, 'Aero'],
    ['N07041', 'Superalloy', 'Nickel alloy 41, N07041 (solution)', 590, 1060, 0.28, 218, 8.25, 9, 452, 11.9, 1315, 0.42, 85, 'Aero'],
    ['N07080', 'Superalloy', 'Nickel alloy 80A, N07080 (solution)', 400, 800, 0.32, 222, 8.19, 11.2, 448, 12.7, 1320, 0.48, 55, 'Aero'],
    ['R30035', 'Superalloy', 'Co-Ni-Cr-Mo alloy R30035 (annealed)', 414, 1034, 0.47, 233, 8.43, 11.2, 410, 12.8, 1315, 0.5, 160, 'Aero'],
    ['R30605', 'Superalloy', 'Cobalt alloy 605, R30605 (solution)', 450, 1000, 0.42, 225, 9.13, 9.4, 385, 12.3, 1330, 0.48, 110, 'Aero'],
    ['N05500', 'Nickel', 'Nickel-copper alloy K-500, N05500 (annealed)', 310, 690, 0.30, 179, 8.44, 17.5, 419, 13.7, 1315, 0.55, 34, 'Aero'],
    ['SS174PH', 'Stainless', 'Stainless 17-4 PH (solution, cond. A)', 760, 1030, 0.05, 197, 7.80, 18.4, 460, 10.8, 1404, 0.4, 6.5, 'Aero'],
    ['SS155PH', 'Stainless', 'Stainless 15-5 PH (solution, cond. A)', 760, 1030, 0.05, 197, 7.80, 17.8, 420, 10.8, 1404, 0.42, 7, 'Aero'],
    ['SS138Mo', 'Stainless', 'Stainless PH 13-8 Mo (solution)', 830, 1100, 0.05, 195, 7.76, 14, 460, 10.6, 1404, 0.4, 14, 'Aero'],
    ['S45500', 'Stainless', 'Stainless S45500 (annealed)', 790, 1000, 0.04, 200, 7.78, 18, 460, 10.6, 1420, 0.4, 13, 'Aero'],
    ['SS347', 'Stainless', 'Stainless 347 (annealed)', 240, 620, 0.42, 193, 8.00, 16.1, 500, 16.6, 1398, 0.62, 4.6, 'Aero'],
    ['SS305', 'Stainless', 'Stainless 305 (CHQ)', 230, 580, 0.41, 193, 8.00, 16.3, 500, 17.3, 1400, 0.72, 3.8, 'Aero'],
    ['SS204Cu', 'Stainless', 'Stainless 204Cu, S20430 (CHQ)', 330, 650, 0.36, 200, 7.80, 15, 500, 17.2, 1400, 0.65, 2.9, 'Auto'],
    ['SS384', 'Stainless', 'Stainless 384 (CHQ)', 210, 510, 0.38, 193, 8.00, 16.2, 500, 17.3, 1400, 0.76, 4.4, 'Auto'],
    ['SS431', 'Stainless', 'Stainless 431 (annealed)', 655, 860, 0.09, 200, 7.80, 20.2, 460, 10.2, 1427, 0.4, 3.9, 'Aero'],
    ['S21800', 'Stainless', 'Stainless S21800 (annealed)', 415, 710, 0.34, 180, 7.62, 15, 500, 15.8, 1375, 0.5, 9, 'Aero'],
    ['Duplex2205', 'Stainless', 'Duplex 2205 (annealed)', 550, 780, 0.20, 200, 7.80, 19, 450, 13.7, 1385, 0.5, 6.2, 'Auto'],
    ['Maraging250', 'Alloy', 'Maraging 250 (solution)', 660, 965, 0.06, 186, 8.00, 25.3, 460, 10.1, 1413, 0.45, 18, 'Aero'],
    ['AISI300M', 'Alloy', 'Steel 300M (annealed)', 450, 760, 0.15, 205, 7.83, 38, 475, 11.4, 1430, 0.44, 6, 'Aero'],
    ['AISI9310', 'Alloy', 'Gear steel 9310 (annealed)', 440, 700, 0.15, 205, 7.85, 40, 475, 11.5, 1450, 0.5, 4.2, 'Aero'],
    ['AISI8740', 'Alloy', 'Steel 8740 (annealed)', 415, 695, 0.16, 205, 7.85, 42.7, 477, 12.3, 1427, 0.5, 2.6, 'Aero'],
    ['AISI4130', 'Alloy', 'Steel 4130 (annealed)', 360, 560, 0.18, 205, 7.85, 42.7, 477, 12.2, 1432, 0.55, 2.0, 'Aero'],
    ['20MnB4', 'Alloy', 'Boron steel 20MnB4 (CHQ)', 280, 480, 0.21, 206, 7.85, 47, 480, 12, 1500, 0.66, 1.45, 'Auto'],
    ['23MnB4', 'Alloy', 'Boron steel 23MnB4 (CHQ)', 290, 495, 0.21, 206, 7.85, 47, 480, 12, 1498, 0.64, 1.5, 'Auto'],
    ['30MnB4', 'Alloy', 'Boron steel 30MnB4 (CHQ)', 310, 520, 0.20, 206, 7.85, 46.5, 480, 12, 1495, 0.6, 1.5, 'Auto'],
    ['36MnB4', 'Alloy', 'Boron steel 36MnB4 (CHQ)', 325, 545, 0.19, 206, 7.85, 46, 480, 12, 1492, 0.55, 1.55, 'Auto'],
    ['34CrMo4', 'Alloy', 'Cr-Mo steel 34CrMo4 (CHQ)', 340, 560, 0.18, 206, 7.85, 42.5, 473, 12.2, 1425, 0.54, 2.2, 'Auto'],
    ['41Cr4', 'Alloy', 'Cr steel 41Cr4 (CHQ)', 345, 570, 0.18, 206, 7.85, 44, 475, 12, 1450, 0.52, 1.9, 'Auto'],
    ['18CrNiMo76', 'Alloy', 'Gear steel 18CrNiMo7-6 (annealed)', 400, 650, 0.16, 206, 7.85, 40, 475, 11.5, 1450, 0.52, 3.2, 'Auto'],
    ['AISI4320', 'Alloy', 'Gear steel 4320 (annealed)', 425, 580, 0.16, 205, 7.85, 44.5, 475, 11.4, 1460, 0.54, 2.6, 'Auto'],
    ['C10C', 'Carbon', 'Steel C10C (CHQ)', 210, 370, 0.24, 206, 7.87, 52, 480, 12, 1515, 0.8, 1.1, 'Auto'],
    ['C20C', 'Carbon', 'Steel C20C (CHQ)', 245, 430, 0.22, 206, 7.86, 51, 486, 12, 1505, 0.7, 1.2, 'Auto'],
    ['C35EC', 'Carbon', 'Steel C35EC (CHQ)', 300, 520, 0.19, 206, 7.85, 49, 486, 11.5, 1495, 0.58, 1.3, 'Auto'],
    ['DC04', 'Carbon', 'Deep drawing steel DC04', 175, 310, 0.22, 206, 7.87, 54, 480, 12, 1520, 0.9, 1.0, 'Auto'],
    ['HSLA340', 'Carbon', 'Fine grain steel HSLA 340', 370, 450, 0.14, 206, 7.85, 48, 480, 12, 1510, 0.6, 1.1, 'Auto'],
    ['DP600', 'Carbon', 'Dual phase steel DP600', 370, 630, 0.17, 206, 7.85, 44, 480, 12, 1500, 0.5, 1.2, 'Auto'],
    ['DP800', 'Carbon', 'Dual phase steel DP800', 480, 820, 0.13, 206, 7.85, 43, 480, 12, 1500, 0.42, 1.3, 'Auto'],
    ['CPTi1', 'Titanium', 'Titanium grade 1', 220, 330, 0.16, 103, 4.51, 16, 520, 8.6, 1670, 0.6, 22, 'Aero'],
    ['CPTi4', 'Titanium', 'Titanium grade 4', 530, 640, 0.09, 105, 4.51, 17.2, 540, 8.6, 1660, 0.45, 24, 'Aero'],
    ['Ti3Al25V', 'Titanium', 'Titanium Ti-3Al-2.5V (annealed)', 550, 650, 0.08, 100, 4.48, 8.3, 525, 9.6, 1700, 0.45, 32, 'Aero'],
    ['Ti64ELI', 'Titanium', 'Titanium Ti-6Al-4V ELI (annealed)', 830, 900, 0.05, 114, 4.43, 6.7, 526, 8.6, 1604, 0.4, 32, 'Aero'],
    ['Ti6242', 'Titanium', 'Titanium Ti-6Al-2Sn-4Zr-2Mo (annealed)', 900, 980, 0.05, 114, 4.54, 7, 460, 7.7, 1595, 0.36, 45, 'Aero'],
    ['Ti1023', 'Titanium', 'Titanium Ti-10V-2Fe-3Al (annealed)', 900, 970, 0.04, 107, 4.65, 7.8, 527, 8.6, 1605, 0.36, 50, 'Aero'],
    ['Ti38644', 'Titanium', 'Titanium Beta C (solution)', 830, 880, 0.04, 95, 4.82, 6.2, 515, 8.7, 1555, 0.45, 60, 'Aero'],
    ['Ti45Nb', 'Titanium', 'Titanium-niobium Ti-45Nb (rivet)', 450, 520, 0.06, 62, 5.70, 10, 427, 9, 1900, 0.8, 95, 'Aero'],
    ['Al2117T4', 'Aluminium', 'Aluminium 2117-T4 (rivet)', 165, 295, 0.24, 71, 2.75, 154, 880, 23.8, 554, 0.6, 5.4, 'Aero'],
    ['Al2219O', 'Aluminium', 'Aluminium 2219-O', 75, 175, 0.20, 73, 2.84, 171, 864, 22.3, 543, 0.65, 6, 'Aero'],
    ['Al2014O', 'Aluminium', 'Aluminium 2014-O', 95, 185, 0.18, 72.4, 2.80, 193, 880, 23, 507, 0.6, 5.2, 'Aero'],
    ['Al7050T74', 'Aluminium', 'Aluminium 7050-T74', 450, 510, 0.07, 71.7, 2.83, 157, 860, 23.5, 490, 0.38, 6.8, 'Aero'],
    ['Al7075T6', 'Aluminium', 'Aluminium 7075-T6', 505, 570, 0.07, 71.7, 2.81, 130, 960, 23.4, 477, 0.32, 5.6, 'Aero'],
    ['Al6082O', 'Aluminium', 'Aluminium 6082-O', 60, 130, 0.21, 70, 2.70, 180, 896, 23.4, 575, 0.78, 3.2, 'Auto'],
    ['Al3003O', 'Aluminium', 'Aluminium 3003-O', 42, 110, 0.23, 68.9, 2.73, 193, 893, 23.2, 643, 0.9, 2.9, 'Auto'],
    ['Al5083O', 'Aluminium', 'Aluminium 5083-O', 145, 290, 0.24, 71, 2.66, 117, 900, 23.8, 574, 0.6, 3.6, 'Auto'],
    ['Al5754O', 'Aluminium', 'Aluminium 5754-O', 100, 215, 0.25, 70, 2.67, 132, 900, 23.8, 595, 0.7, 3.5, 'Auto'],
    ['CuBe2', 'Copper', 'Beryllium copper C17200 (solution)', 220, 470, 0.35, 128, 8.25, 105, 420, 16.7, 865, 0.7, 28, 'Aero'],
  ];
  for (const [key, group, name, yieldMPa, uts, n, E, rho, k, cp, al, Tm, Ccrit, costKg, use] of MORE) {
    /* the rate and heat law of Johnson and Cook with the same curve: yield, K at a strain of 1, and one point between them */
    const K = +(uts * Math.pow(Math.E / n, n)).toFixed(0), A = yieldMPa, B = Math.max(20, K - A), at = Math.max(0.05 * B, K * Math.pow(0.15, n) - A), like = Object.values(DB).find((q) => q.group === group);
    DB[key] = { key, group, name, E: E * 1000, nu: like.nu, rho, k, cp, alpha: al * 1e-6, K, n, yieldMPa, uts, A, B, jcn: +Math.min(0.9, Math.max(0.05, Math.log(at / B) / Math.log(0.15))).toFixed(3), C: like.C, m: like.m, Tm, Ccrit, hv: Math.round(uts / 3.2), costKg, color: like.color, use };
  }

  /* Parse custom tensile/compression stress-strain CSV: "strain,stress" per line */
  function parseMaterialCSV(csvText) {
    const pts = [];
    const lines = String(csvText || '').split(/\r?\n/);
    for (const raw of lines) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      /* with ; or tab between the columns a comma is a decimal comma */
      const parts = (/[;\t]/.test(line) ? line.replace(/(\d),(\d)/g, '$1.$2').split(/[;\t]/) : line.split(',')).map((s) => Number(s.trim()));
      if (parts.length >= 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1]) && parts[0] >= 0 && parts[1] > 0) {
        pts.push({ strain: parts[0], stress: parts[1] });
      }
    }
    pts.sort((a, b) => a.strain - b.strain);
    return pts;
  }

  /* ---- a material the user gives ---- */
  /* elastic and thermal values that go with a kind of metal; they hardly change the loads of cold forming */
  const KIND = { Steel: 'C1018', Stainless: 'SS304', Nickel: null, Aluminium: 'Al6061', Titanium: 'Ti6Al4V', Copper: 'BrassC260' };
  const NICKEL = { E: 179000, nu: 0.32, rho: 8.80, k: 21.8, cp: 427, alpha: 1.39e-5, costKg: 30 };
  const pos = (v) => { const x = typeof v === 'string' ? Number(v.replace(',', '.')) : Number(v); return Number.isFinite(x) && x > 0 ? x : null; };
  const tensile = (K, n) => K * Math.pow(n / Math.E, n);      // largest force where the strain equals n (Considere)

  /* K and n from a certificate. With the uniform elongation (at the largest force) both are fixed by the tensile strength.
   * Without it the yield strength has to do; for stainless steel and brass that gives up to 30 % too low a stress. */
  function fromCertificate({ rm, rp, ag, E = 205000 }) {
    const Rm = pos(rm), Rp = pos(rp), Ag = pos(ag);
    if (!Rm) return { error: 'The tensile strength is missing.' };
    if (Rp && Rp >= Rm) return { error: 'The yield strength must be lower than the tensile strength.' };
    if (Ag) {
      if (Ag < 0.5 || Ag > 100) return { error: 'The uniform elongation must be between 0.5 and 100 %.' };
      const n = Math.log(1 + Ag / 100); return { K: Rm / Math.pow(n / Math.E, n), n, how: 'certificate' };
    }
    if (!Rp) return { error: 'Enter the uniform elongation or the yield strength as well.' };
    let a = 0.003, b = 0.8; const off = (n) => (Rm / tensile(1, n)) * Math.pow(0.002 + Rp / E, n) - Rp;
    if (off(a) < 0 || off(b) > 0) return { error: 'No curve fits this yield and tensile strength.' };
    for (let i = 0; i < 60; i++) { const m = (a + b) / 2; if (off(m) > 0) a = m; else b = m; }
    const n = (a + b) / 2; return { K: Rm / tensile(1, n), n, how: 'strengths' };
  }

  /* K and n from a test curve: straight line through log stress over log plastic strain, from 2 % strain on.
   * engineering: force / first area over elongation; then only the part up to the largest stress counts. */
  function fitCurve(points, { engineering = false, E = 205000 } = {}) {
    let p = (points || []).filter((q) => q && q.strain >= 0 && q.stress > 0).map((q) => ({ e: q.strain, s: q.stress })).sort((x, y) => x.e - y.e);
    if (p.length < 5) return { error: 'The file needs at least 5 lines with strain and stress.' };
    const percent = p[p.length - 1].e > 3; if (percent) p = p.map((q) => ({ e: q.e / 100, s: q.s }));
    if (engineering) { const top = p.reduce((m, q, i) => (q.s > p[m].s ? i : m), 0); p = p.slice(0, top + 1).map((q) => ({ e: Math.log(1 + q.e), s: q.s * (1 + q.e) })); }
    p = p.map((q) => ({ e: q.e - q.s / E, s: q.s }));
    const use = [0.02, 0.005].map((lo) => p.filter((q) => q.e >= lo)).find((l) => l.length >= 5 && l[l.length - 1].e >= 2 * l[0].e);
    if (!use) return { error: 'The curve is too short: it needs at least 5 points of plastic strain, from about 2 % on.' };
    const x = use.map((q) => Math.log(q.e)), y = use.map((q) => Math.log(q.s)), mx = x.reduce((a, b) => a + b, 0) / x.length, my = y.reduce((a, b) => a + b, 0) / y.length;
    const n = x.reduce((a, v, i) => a + (v - mx) * (y[i] - my), 0) / x.reduce((a, v) => a + (v - mx) ** 2, 0), K = Math.exp(my - n * mx);
    if (!(n > 0.001 && n < 0.9)) return { error: 'The stress does not rise with the strain as it does in cold forming. Check the columns: strain, stress in MPa.' };
    const i2 = p.findIndex((q) => q.e >= 0.002), a = p[i2 - 1], b = p[i2];
    return { K, n, how: 'curve', percent, strainTo: use[use.length - 1].e, offPct: Math.max(...use.map((q) => Math.abs((K * Math.pow(q.e, n)) / q.s - 1))) * 100, points: use.length,
      yieldMPa: a && b && b.e < 0.01 ? a.s + ((b.s - a.s) * (0.002 - a.e)) / Math.max(1e-9, b.e - a.e) : null };
  }

  /* Puts the user's material into the list as OWN (null takes it out). Everything that reads the list then works with it. */
  function setOwn(def) {
    const K = pos(def && def.K), n = pos(def && def.n);
    if (!K || !n || K < 20 || K > 6000 || n > 0.9) { delete DB.OWN; return null; }
    const kind = Object.prototype.hasOwnProperty.call(KIND, def.kind) ? def.kind : 'Steel', B = KIND[kind] ? DB[KIND[kind]] : NICKEL, y = pos(def.yieldMPa), lim = (v, lo, hi, fb) => (pos(v) ? Math.min(hi, Math.max(lo, pos(v))) : fb);
    DB.OWN = { key: 'OWN', group: 'Own', kind, name: `Own: ${String(def.name || 'material').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, 40) || 'material'}`, E: lim(def.E, 10000, 700000, B.E), nu: B.nu, rho: lim(def.rho, 1, 25, B.rho), k: B.k, cp: B.cp, alpha: B.alpha,
      K: +K.toFixed(1), n: +n.toFixed(4), ...(y && y < K * 1.5 ? { yieldMPa: +y.toFixed(1) } : {}), how: ['values', 'certificate', 'strengths', 'curve'].includes(def.how) ? def.how : 'values',
      ...(pos(def.strainTo) ? { strainTo: +pos(def.strainTo).toFixed(3) } : {}), ...(Number.isFinite(+def.offPct) && def.how === 'curve' ? { offPct: +(+def.offPct).toFixed(1) } : {}), published: false, costKg: B.costKg, color: '#db2777' };
    return DB.OWN;
  }
  /* what is saved with a study */
  const ownDef = () => { const o = DB.OWN; return o ? { name: o.name.slice(5), kind: o.kind, K: o.K, n: o.n, yieldMPa: o.yieldMPa || null, E: o.E, rho: o.rho, how: o.how, strainTo: o.strainTo || null, offPct: o.offPct ?? null } : null; };
  /* one sentence for pages and reports */
  function ownNote() {
    const o = DB.OWN; if (!o) return '';
    const T = { values: 'K and n were entered by hand.', certificate: 'K and n come from the tensile strength and the uniform elongation of the certificate; at larger strains the curve is only continued.',
      strengths: 'K and n come from the yield and tensile strength only. For stainless steel and brass the loads can really be up to 30 % higher: enter the uniform elongation or a test curve.',
      curve: `K and n were fitted to a test curve up to a strain of ${o.strainTo ?? '?'}, at most ${o.offPct ?? '?'} % off; at larger strains the curve is only continued.` };
    return `Own material: ${T[o.how]}`;
  }

  function listByGroup(group) {
    return Object.values(DB).filter((m) => !group || m.group === group);
  }

  function get(key) {
    return DB[key] || DB.C1018;
  }

  /* Rate (Johnson-Cook logarithmic strain-rate) and homologous thermal softening factors */
  function rateTempFactor(mat, edot = 1, tempC = 20, tref = 20) {
    const m = mat || DB.C1018;
    const C = Number.isFinite(m.C) ? m.C : 0.015;
    const tmExp = Number.isFinite(m.m) ? m.m : 1.0;
    const Tm = Number.isFinite(m.Tm) ? m.Tm : 1450;
    const rate = edot > 1 ? 1 + C * Math.log(edot) : 1;
    const hom = tempC > tref ? Math.min(0.95, Math.max(0, (tempC - tref) / Math.max(100, Tm - tref))) : 0;
    const thermal = hom > 0 ? Math.max(0.12, 1 - Math.pow(hom, tmExp)) : 1;
    return { rate, thermal, factor: rate * thermal };
  }

  /* Post-forming local Vickers hardness from work hardening + thermal softening/recovery */
  function hardnessHV(mat, eps = 0, tempC = 20) {
    const m = mat || DB.C1018;
    const hv0 = Number.isFinite(m.hv) ? m.hv : Math.round((m.yieldMPa || 200) * 0.45);
    const sig0 = Math.max(m.yieldMPa || 200, m.K * Math.pow(0.004, m.n));
    const sigE = Math.max(sig0, m.K * Math.pow(Math.max(0.004, eps), m.n));
    const Tm = Number.isFinite(m.Tm) ? m.Tm : 1450;
    const rec = tempC > 0.45 * Tm ? Math.max(0.25, 1 - (tempC - 0.45 * Tm) / Math.max(150, 0.4 * Tm)) : 1;
    return +(hv0 + (rec * Math.max(0, sigE - sig0)) / 3.1).toFixed(1);
  }

  /* What the calculations need of a row. An unknown yield strength is the curve itself at 0.2 % strain. */
  function flowRow(key) {
    const m = DB[key];
    return {
      key, name: m.name, group: m.group, E: m.E, nu: m.nu, K: m.K, n: m.n, density: m.rho, cp: m.cp, k: m.k, alpha: m.alpha,
      yieldMPa: m.yieldMPa || Math.round(m.K * Math.pow(0.002, m.n)), yieldKnown: Boolean(m.yieldMPa), uts: m.uts || null,
      A: m.A, B: m.B, jcn: m.jcn, C: m.C ?? 0.015, m: m.m ?? 1.0, Tm: m.Tm ?? 1450, Ccrit: m.Ccrit ?? 0.65, hv: m.hv ?? 140,
      published: Boolean(m.published), costKg: m.costKg, color: m.color,
    };
  }

  /* Everything a billet can be made of */
  const billetKeys = () => Object.keys(DB).filter((k) => DB[k].group !== 'Tool');

  return { DB, KIND, get, flowRow, billetKeys, listByGroup, rateTempFactor, hardnessHV, parseMaterialCSV, fromCertificate, fitCurve, setOwn, ownDef, ownNote };
})();

if (typeof module !== 'undefined') module.exports = FeaMaterials;
if (typeof window !== 'undefined') window.FeaMaterials = FeaMaterials;
