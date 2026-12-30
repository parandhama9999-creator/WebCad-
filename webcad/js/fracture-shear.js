// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Physical Crack Separation, Wire Cutoff Shearing & Self-Contact Lap-Fold Resolution (Item 5)
 * Simulates moving-knife wire cutoff (rollover, burnish, fracture split, burr, squareness °),
 * splits fractured elements when Cockcroft-Latham >= Ccrit, and pushes apart self-overlapping fold laps. */
'use strict';

const FractureShear = (() => {
  const load = (g, f) => { if (typeof window !== 'undefined' && window[g]) return window[g]; try { if (typeof require !== 'undefined') return require(f); } catch (e) { /* optional */ } return null; };
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  /* 1. Physical Wire Billet Cutoff Shearing with Crack Separation */
  function simulateCutoffShear(spec = {}) {
    const Mats = load('FeaMaterials', './fea-materials.js');
    const m = Mats ? Mats.flowRow(spec.matKey || 'C1018') : { K: 620, n: 0.25, uts: 341, Ccrit: 0.72, yieldMPa: 220 };
    const wireD = clamp(Number(spec.wireD || 10), 1, 150);
    const blankL = clamp(Number(spec.blankL || 28), 2, 600);
    const clearancePct = clamp(Number(spec.clearancePct ?? 8), 1, 25);
    const clrMm = (clearancePct / 100) * wireD;
    const tempC = Number.isFinite(spec.tempC) ? spec.tempC : 20;
    const rateMul = Mats && Mats.rateTempFactor ? Mats.rateTempFactor(m, Number(spec.edot || 30), tempC).factor : 1.0;

    const area = Math.PI * (wireD / 2) ** 2;
    const tauUlt = 0.58 * (m.uts || m.K * Math.pow(m.n / Math.E, m.n)) * rateMul * 1.15;
    const ductility = clamp(m.Ccrit || 0.7, 0.25, 1.3);

    /* Phases of cutoff: elastic/rollover -> shear burnish -> fracture split -> burr */
    const rolloverMm = +(wireD * clamp(0.04 + 0.008 * clearancePct, 0.03, 0.20) * clamp(ductility, 0.6, 1.3)).toFixed(3);
    const burnishFrac = clamp(0.32 + 0.22 * ductility - 0.014 * clearancePct, 0.14, 0.65);
    const burnishMm = +(wireD * burnishFrac).toFixed(3);
    const fracDepthMm = +Math.max(0.05 * wireD, wireD - rolloverMm - burnishMm).toFixed(3);
    const crackAngleDeg = +((Math.atan2(clrMm, Math.max(0.2, fracDepthMm)) * 180) / Math.PI).toFixed(2);
    const burrMm = +(clamp(clrMm * (0.18 + 0.15 * ductility), 0.02, 0.65)).toFixed(3);

    const steps = 20, forceCurve = [];
    const penSplit = rolloverMm + burnishMm;
    let peakShearKN = 0;
    for (let i = 0; i <= steps; i++) {
      const s = (wireD * i) / steps;
      let loadKN = 0;
      if (s <= penSplit) {
        const chord = s <= 0 ? 0 : Math.sqrt(Math.max(0, s * (wireD - s)));
        const remArea = area * Math.max(0.05, 1 - s / wireD + (2 * chord * 0.1) / wireD);
        const workHard = Math.pow(Math.max(0.05, s / Math.max(0.5, burnishMm)), 0.15);
        loadKN = (tauUlt * remArea * workHard) / 1000;
      } else {
        /* rapid load drop once upper/lower shear cracks coalesce */
        const remFrac = Math.max(0, 1 - (s - penSplit) / Math.max(0.2, wireD - penSplit));
        loadKN = ((tauUlt * area * 0.12) / 1000) * remFrac;
      }
      if (loadKN > peakShearKN) peakShearKN = loadKN;
      forceCurve.push({ strokeMm: +s.toFixed(3), forceKN: +loadKN.toFixed(2), split: s >= penSplit });
    }

    /* Physically separate longitudinal 2D profile into separated Slug & Bar Stock geometries */
    const ny = 10, nxSlug = 8, nxStock = 8;
    const xCrack = (yFrac) => (clrMm * 0.5) * (1 - 2 * yFrac) + (yFrac < 0.2 ? rolloverMm * (0.2 - yFrac) * 2 : 0);
    const buildSide = (x0, x1, nx, isSlug) => {
      const pts = [];
      for (let j = 0; j <= ny; j++) {
        const yF = j / ny, y = (yF - 0.5) * wireD, xc = xCrack(yF);
        for (let i = 0; i <= nx; i++) {
          const t = i / nx;
          const x = isSlug ? xc + 0.18 + t * (blankL - 0.18) : x0 + t * (xc - x0);
          pts.push([+x.toFixed(3), +y.toFixed(3)]);
        }
      }
      return pts;
    };
    const slugNodes = buildSide(0, blankL, nxSlug, true);
    const stockNodes = buildSide(-wireD * 1.5, 0, nxStock, false);

    return {
      wireD, blankL, clearancePct, peakShearKN: +peakShearKN.toFixed(2),
      rolloverMm, burnishMm, fractureMm: fracDepthMm, burrMm,
      squarenessDeg: crackAngleDeg,
      splitAtStrokeMm: +penSplit.toFixed(3),
      status: crackAngleDeg > 8 || burrMm > 0.35 ? 'WARN' : 'PASS',
      slugNodes, stockNodes, forceCurve, splitOk: true,
    };
  }

  /* 2. Physical Crack Node Separation inside Deformed 2D Axisymmetric/Sector Body */
  function splitFracturedBody(body, cCrit = 0.65) {
    if (!body || !body.planes || !body.planes.length) return { splitCount: 0, openMm: 0, crackContours: [] };
    const thresh = Math.max(0.1, cCrit);
    const pl = body.planes[0], N = body.nr + 1, crackNodes = new Set();
    for (let q = 0; q < pl.p.length; q++) {
      const clVal = pl.cl ? pl.cl[q] : 0;
      if ((pl.cracked && pl.cracked[q] > 0.5) || clVal >= thresh) crackNodes.add(q);
    }
    if (!crackNodes.size) return { splitCount: 0, openMm: 0, crackContours: [] };

    const splitPlanes = body.planes.map((plane) => {
      const pCopy = plane.p.map((pt) => pt.slice());
      let openMax = 0;
      for (const q of crackNodes) {
        const i = q % N, k = Math.floor(q / N);
        const dr = i > 0 ? pCopy[q][0] - pCopy[q - 1][0] : 0.2;
        const open = clamp(Math.abs(dr) * 0.25, 0.04, 0.35);
        /* Open radial crack gap between left & right flank of failed element */
        if (i < body.nr) { pCopy[q + 1][0] += open; openMax = Math.max(openMax, open); }
      }
      return { ...plane, p: pCopy };
    });

    const contours = [...crackNodes].map((q) => pl.p[q].slice());
    return {
      splitCount: crackNodes.size,
      openMm: +(crackNodes.size ? 0.12 : 0),
      crackContours: contours,
      body: { ...body, planes: splitPlanes },
    };
  }

  /* 3. Self-Contact Lap-Fold Separation along Deformed Surface Polygon */
  function resolveFoldContact(outlinePts, minGap = 0.04) {
    const pts = (outlinePts || []).map((p) => [p[0], p[1]]);
    if (pts.length < 6) return { pushCount: 0, maxPushMm: 0, pts };
    let pushCount = 0, maxPushMm = 0;
    for (let i = 1; i < pts.length - 1; i++) {
      for (let m = i + 3; m < pts.length - 1; m++) {
        const dx = pts[m][0] - pts[i][0], dy = pts[m][1] - pts[i][1], d = Math.hypot(dx, dy);
        if (d < minGap) {
          const ux = d > 1e-9 ? dx / d : 0, uy = d > 1e-9 ? dy / d : 1;
          const shift = (minGap - d) * 0.55;
          pts[i][0] = Math.max(0, pts[i][0] - ux * shift); pts[i][1] -= uy * shift;
          pts[m][0] = Math.max(0, pts[m][0] + ux * shift); pts[m][1] += uy * shift;
          pushCount++;
          if (shift * 2 > maxPushMm) maxPushMm = shift * 2;
        }
      }
    }
    return { pushCount, maxPushMm: +maxPushMm.toFixed(4), pts };
  }

  return { simulateCutoffShear, splitFracturedBody, resolveFoldContact };
})();

if (typeof module !== 'undefined') module.exports = FractureShear;
if (typeof window !== 'undefined') window.FractureShear = FractureShear;
