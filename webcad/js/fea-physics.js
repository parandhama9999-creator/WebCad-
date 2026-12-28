// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Metal-Forming Physics & Defect Engine (pure, DOM-free, unit-tested in fea-physics.test.js)
 *   - Johnson-Cook strain-rate & temperature constitutive law
 *   - Cockcroft-Latham ductile damage & crack-risk evaluator
 *   - Hybrid Coulomb + Shear (m) friction traction
 *   - Archard die-wear depth & Basquin S-N fatigue life estimates
 *   - Exact Lamé thick-cylinder shrink-fit die prestress
 *   - Press-frame elastic deflection
 *   - 2D Axisymmetric grain-flow / fiber-line tracker
 *   - Quad mesh Jacobian/aspect quality check (flags when remeshing is required)
 *   - Deformed 3D surface -> ASCII STL exporter (CAD springback compensation) */
'use strict';

const FeaPhysics = (() => {
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const num = (v, fb) => { const x = Number(v); return Number.isFinite(x) ? x : fb; };

  /* Johnson-Cook flow stress (MPa): (A + B*eps^n) * (1 + C*ln(epsDot/epsDot0)) * (1 - T*^m) */
  function jcFlowStress(mat, eps, epsDot = 1.0, tempC = 20, Tref = 20, epsDot0 = 1.0) {
    const m = mat || {};
    const A = num(m.A, 310), B = num(m.B, 490), n = num(m.jcn, 0.26);
    const C = num(m.C, 0.02), expM = num(m.m, 1.0), Tm = Math.max(Tref + 50, num(m.Tm, 1500));
    const e = Math.max(0, num(eps, 0));
    const ed = Math.max(1e-4, num(epsDot, 1.0));
    const termStrain = A + B * Math.pow(e, n);
    const termRate = 1 + C * Math.log(ed / Math.max(1e-4, epsDot0));
    const Tstar = clamp((num(tempC, Tref) - Tref) / (Tm - Tref), 0, 0.99);
    const termTemp = 1 - Math.pow(Tstar, expM);
    return Math.max(10, termStrain * Math.max(0.4, termRate) * termTemp);
  }

  /* Cockcroft-Latham ductile damage: integral( max(sigma1, 0) / sigmaEq * dEps ) */
  function cockcroftLatham(samples, cCrit = 0.72) {
    let D = 0;
    const arr = Array.isArray(samples) ? samples : [];
    for (let i = 1; i < arr.length; i++) {
      const a = arr[i - 1], b = arr[i];
      const dEps = Math.max(0, num(b.eps, 0) - num(a.eps, 0));
      const sig1 = Math.max(0, num(b.sigma1, 0));
      const sigEq = Math.max(1, num(b.sigmaEq, 1));
      D += (sig1 / sigEq) * dEps;
    }
    const crit = Math.max(0.05, num(cCrit, 0.72));
    const ratio = D / crit;
    const status = ratio >= 1.0 ? 'CRACK_RISK' : ratio >= 0.75 ? 'WARN' : 'SAFE';
    return { damage: D, critical: crit, ratio, status };
  }

  /* Hybrid Coulomb (mu * p) capped by Shear friction (m * tauY) */
  function frictionShear(pressureMPa, yieldMPa, mu = 0.10, mFactor = 0.18) {
    const p = Math.max(0, num(pressureMPa, 0));
    const tauY = Math.max(1, num(yieldMPa, 300)) / Math.sqrt(3);
    const coulomb = Math.max(0, num(mu, 0.10)) * p;
    const shear = clamp(num(mFactor, 0.18), 0, 1) * tauY;
    return { tractionMPa: Math.min(coulomb, shear), regime: coulomb <= shear ? 'coulomb' : 'shear' };
  }

  /* Archard wear depth (um per stroke & per 100k parts): h = K * P * s / H */
  function archardWear(pressureMPa, slideMm, hardnessHV = 680, kWear = 1e-6) {
    const H_MPa = Math.max(50, num(hardnessHV, 680)) * 9.81;
    const depthMm = (Math.max(0, num(kWear, 1e-6)) * Math.max(0, num(pressureMPa, 0)) * Math.max(0, num(slideMm, 0))) / H_MPa;
    return {
      depthPerStrokeUm: depthMm * 1000,
      depthPer100kMm: depthMm * 100000,
    };
  }

  /* Exact Lamé shrink-fit thick-cylinder prestress (carbide/H13 insert + steel shrink ring) */
  function lameShrinkFit(opts = {}) {
    const ri = Math.max(0.5, num(opts.rInner, 6));
    const rc = Math.max(ri + 0.5, num(opts.rInterface, 16));
    const ro = Math.max(rc + 0.5, num(opts.rOuter, 34));
    const delta = Math.max(0, num(opts.interferenceMm, 0.06));
    const E1 = Math.max(1000, num(opts.E1, 540000)), nu1 = clamp(num(opts.nu1, 0.22), 0.05, 0.49);
    const E2 = Math.max(1000, num(opts.E2, 210000)), nu2 = clamp(num(opts.nu2, 0.30), 0.05, 0.49);
    const k1 = ((rc * rc + ri * ri) / (rc * rc - ri * ri) - nu1) / E1;
    const k2 = ((ro * ro + rc * rc) / (ro * ro - rc * rc) + nu2) / E2;
    const pContactMPa = delta / Math.max(1e-9, rc * (k1 + k2));
    /* Compressive hoop stress at insert bore (negative = protective compression!) */
    const hoopInnerMPa = -pContactMPa * (2 * rc * rc) / (rc * rc - ri * ri);
    /* Tensile hoop stress at inner wall of outer shrink ring */
    const hoopRingMPa = pContactMPa * (ro * ro + rc * rc) / (ro * ro - rc * rc);
    const ringYield = Math.max(100, num(opts.ringYieldMPa, 1200));
    const insertCompLimit = Math.max(500, num(opts.insertCompLimitMPa, 2800));
    const safetyRing = ringYield / Math.max(1, hoopRingMPa);
    const safetyInsert = insertCompLimit / Math.max(1, Math.abs(hoopInnerMPa));
    const status = (safetyRing < 1.1 || safetyInsert < 1.0) ? 'RISK' : (safetyRing < 1.35 || safetyInsert < 1.25) ? 'WARN' : 'SAFE';
    return { pContactMPa, hoopInnerMPa, hoopRingMPa, safetyRing, safetyInsert, status };
  }

  /* Elastic press frame deflection (mm) */
  function pressDeflection(forceKN, stiffnessKNmm = 1500) {
    return Math.max(0, num(forceKN, 0)) / Math.max(10, num(stiffnessKNmm, 1500));
  }

  /* Basquin S-N fatigue life estimate: sigmaAmp = sigmaF * (2*Nf)^b */
  function basquinCycles(stressAmpMPa, sigmaF = 2400, b = -0.09) {
    const s = Math.max(1, num(stressAmpMPa, 500));
    const sf = Math.max(s * 0.5, num(sigmaF, 2400));
    const expB = num(b, -0.09) < 0 ? num(b, -0.09) : -0.09;
    const nf = 0.5 * Math.pow(s / sf, 1 / expB);
    return { cycles: Math.min(1e12, Math.max(1, nf)), infiniteLife: nf >= 1e7 };
  }

  /* 2D Axisymmetric grain-flow / forging fiber lines (tracks vertical lines through bulge) */
  function traceFlowLines(d0 = 10, l0 = 20, reduction = 0.5, frac = 1.0, friction = 0.1, cols = 5, rows = 12) {
    const r0 = Math.max(0.5, num(d0, 10) * 0.5);
    const h0 = Math.max(0.5, num(l0, 20));
    const red = clamp(num(reduction, 0.5), 0.05, 0.85);
    const f = clamp(num(frac, 1), 0, 1);
    const h = Math.max(0.5, h0 * (1 - red * f));
    const rAvg = r0 * Math.sqrt(h0 / h);
    const bulge = 0.14 * f * (clamp(num(friction, 0.1), 0, 0.5) / 0.10);
    const lines = [];
    for (let c = 0; c < cols; c++) {
      const xi = cols === 1 ? 0 : -1 + (2 * c) / (cols - 1);
      const pts = [];
      for (let r = 0; r <= rows; r++) {
        const v = r / rows;
        const shape = 1 + bulge * Math.sin(v * Math.PI);
        pts.push({ r: xi * rAvg * shape, z: v * h });
      }
      lines.push(pts);
    }
    return lines;
  }

  /* Quad mesh quality check (aspect ratio & minimum edge angle proxy; flags remeshing trigger) */
  function checkQuadQuality(nodes, elements) {
    const byId = new Map();
    for (const n of nodes || []) byId.set(n.id, n);
    let maxAspect = 1, minArea = Infinity, inverted = 0;
    for (const el of elements || []) {
      const pts = (el.n || []).map((id) => byId.get(id)).filter(Boolean);
      if (pts.length !== 4) continue;
      const lens = [];
      for (let i = 0; i < 4; i++) {
        const a = pts[i], b = pts[(i + 1) % 4];
        lens.push(Math.hypot((b.r ?? b.x ?? 0) - (a.r ?? a.x ?? 0), (b.z ?? b.y ?? 0) - (a.z ?? a.y ?? 0)));
      }
      const mn = Math.max(1e-9, Math.min(...lens)), mx = Math.max(...lens);
      maxAspect = Math.max(maxAspect, mx / mn);
      /* Signed shoelace area (negative = inverted!) */
      let area = 0;
      for (let i = 0; i < 4; i++) {
        const a = pts[i], b = pts[(i + 1) % 4];
        area += ((a.r ?? a.x ?? 0) * (b.z ?? b.y ?? 0) - (b.r ?? b.x ?? 0) * (a.z ?? a.y ?? 0)) * 0.5;
      }
      if (area <= 0) inverted++;
      minArea = Math.min(minArea, Math.abs(area));
    }
    const needsRemesh = inverted > 0 || maxAspect > 4.5;
    return { maxAspect, minArea: Number.isFinite(minArea) ? minArea : 0, inverted, needsRemesh };
  }

  /* Export deformed 3D FEA exterior surface mesh as ASCII STL (for CAD springback check) */
  function buildSTLFromSurface(surface, deformScale = 1, name = 'cadora_fea_deformed') {
    if (!surface || !surface.positions || !surface.indices) return '';
    const pos = surface.positions, disp = surface.displacements || [], idx = surface.indices;
    const sc = Number.isFinite(deformScale) ? deformScale : 1;
    const pt = (vi) => [
      (pos[vi * 3] || 0) + (disp[vi * 3] || 0) * sc,
      (pos[vi * 3 + 1] || 0) + (disp[vi * 3 + 1] || 0) * sc,
      (pos[vi * 3 + 2] || 0) + (disp[vi * 3 + 2] || 0) * sc,
    ];
    const out = [`solid ${String(name).replace(/\s+/g, '_')}`];
    for (let i = 0; i + 2 < idx.length; i += 3) {
      const a = pt(idx[i]), b = pt(idx[i + 1]), c = pt(idx[i + 2]);
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;
      out.push(`  facet normal ${nx.toExponential(5)} ${ny.toExponential(5)} ${nz.toExponential(5)}`);
      out.push('    outer loop');
      for (const p of [a, b, c]) out.push(`      vertex ${p[0].toFixed(5)} ${p[1].toFixed(5)} ${p[2].toFixed(5)}`);
      out.push('    endloop');
      out.push('  endfacet');
    }
    out.push(`endsolid ${String(name).replace(/\s+/g, '_')}`);
    return out.join('\n') + '\n';
  }

  return {
    jcFlowStress, cockcroftLatham, frictionShear, archardWear,
    lameShrinkFit, pressDeflection, basquinCycles,
    traceFlowLines, checkQuadQuality, buildSTLFromSurface,
  };
})();

if (typeof module !== 'undefined') module.exports = FeaPhysics;
if (typeof window !== 'undefined') window.FeaPhysics = FeaPhysics;
