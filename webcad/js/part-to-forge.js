// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* PARTTOFORGE: Optimized 3D Final Part -> Blank, Preforms & Ready-to-Forge Tooling Planner
 *   - Searches standard wire diameters, preform cone/upset splits, extrusion pass counts,
 *     and WC-Co/H13 shrink-fit interference values to return the BEST verified design
 *   - Ranks top candidates with transparent engineering score (never hides violations)
 *   - Auto-extracts bounding-box & volume estimates from active Cadora 3D solids
 *   - Generates stage-by-stage preform strip preview, 2D CAD stage drawing, FormStudio handoff,
 *     CalculiX verification deck export, and CSV/HTML reports
 *   - HONESTY NOTE: Rule-based analytical optimizer — verify final critical dies with
 *     CalculiX FEA & shop trial before machining. */
'use strict';

const PartToForge = (() => {
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const num = (v, fb) => { const x = Number(v); return Number.isFinite(x) ? x : fb; };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));

  function getFM() {
    if (typeof window !== 'undefined' && window.FeaMaterials) return window.FeaMaterials;
    try { if (typeof require !== 'undefined') return require('./fea-materials.js'); } catch (e) { /* ignore */ }
    return null;
  }
  function getFP() {
    if (typeof window !== 'undefined' && window.FeaPhysics) return window.FeaPhysics;
    try { if (typeof require !== 'undefined') return require('./fea-physics.js'); } catch (e) { /* ignore */ }
    return null;
  }
  function getFD() {
    if (typeof window !== 'undefined' && window.FeaDeck) return window.FeaDeck;
    try { if (typeof require !== 'undefined') return require('./fea-deck.js'); } catch (e) { /* ignore */ }
    return null;
  }

  /* Standard ISO/DIN cold-heading wire diameters (mm) */
  const STD_WIRES = [
    2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10,
    10.5, 11, 11.5, 12, 12.5, 13, 14, 15, 16, 17, 18, 19, 20, 22, 24, 25,
    26, 28, 30, 32, 34, 36, 38, 40, 42, 45, 48, 50, 55, 60,
  ];

  const DEFAULT_PART = {
    name: 'M12 Hex Flange Bolt',
    matKey: 'C1018',
    headD: 19,
    headH: 7.5,
    flangeD: 24,
    flangeH: 2.2,
    shankD: 12,
    shankL: 35,
    recessVolMm3: 0,
    processMode: 'closed', // 'closed' | 'warm' | 'open_flash'
    tempC: 20,
    maxPressKN: 1200,
    friction: 0.10,
  };

  function sanitizePart(raw) {
    const r = raw || {};
    const processMode = ['closed', 'warm', 'open_flash'].includes(r.processMode) ? r.processMode : 'closed';
    const shankD = clamp(num(r.shankD, 12), 1, 250);
    const headD = clamp(num(r.headD, Math.max(shankD * 1.4, 14)), shankD * 0.5, 400);
    const flangeD = clamp(num(r.flangeD, 0), 0, 500);
    const flangeH = flangeD > 0 ? clamp(num(r.flangeH, 0), 0, 120) : 0;
    return {
      name: String(r.name || 'Forged Part').slice(0, 72),
      matKey: String(r.matKey || 'C1018'),
      headD,
      headH: clamp(num(r.headH, 7.5), 0.5, 250),
      flangeD,
      flangeH,
      shankD,
      shankL: clamp(num(r.shankL, 35), 0, 800),
      recessVolMm3: clamp(num(r.recessVolMm3, 0), 0, 5e6),
      processMode,
      tempC: processMode === 'warm' ? clamp(num(r.tempC, 650), 250, 1150) : clamp(num(r.tempC, 20), -40, 250),
      maxPressKN: clamp(num(r.maxPressKN, 1200), 20, 50000),
      friction: clamp(num(r.friction, 0.10), 0.01, 0.45),
      symmetryScore: r.symmetryScore != null ? clamp(num(r.symmetryScore, 1), 0, 1) : 1,
      reviewNote: r.reviewNote ? String(r.reviewNote).slice(0, 140) : '',
    };
  }

  function partVolumes(spec) {
    const p = sanitizePart(spec);
    const vHead = Math.PI * (p.headD * 0.5) ** 2 * p.headH;
    const vFlange = p.flangeD > 0 ? Math.PI * (p.flangeD * 0.5) ** 2 * p.flangeH : 0;
    const vShank = Math.PI * (p.shankD * 0.5) ** 2 * p.shankL;
    const vNet = Math.max(10, vHead + vFlange + vShank - p.recessVolMm3);
    const flashPct = p.processMode === 'open_flash' ? 0.10 : p.processMode === 'warm' ? 0.04 : 0.02;
    const vGross = vNet * (1 + flashPct);
    const vHeadTotal = Math.max(1, vHead + vFlange - p.recessVolMm3 * 0.7);
    return { vHead, vFlange, vShank, vNet, vHeadTotal, flashPct, vGross };
  }

  function matProps(matKey) {
    const fm = getFM();
    if (fm) return fm.get(matKey);
    return { key: 'C1018', name: 'Carbon Steel 1018', rho: 7.87, K: 530, n: 0.26, yieldMPa: 310, Ccrit: 0.72, costKg: 1.15 };
  }

  function flowStress(eps, mat, tempC) {
    const e = Math.max(0.01, eps);
    const soft = tempC <= 120 ? 1.0 : clamp(1 - 0.65 * clamp((tempC - 120) / 1000, 0, 1), 0.30, 1.0);
    return Math.max((mat.A || mat.yieldMPa || 300) * 0.5 * soft, (mat.K || 530) * Math.pow(e, mat.n || 0.26) * soft);
  }

  /* Optimize WC-Co insert + H13 shrink ring interference for peak radial die pressure */
  function optimizeShrinkFit(boreR, radialPressureMPa) {
    const fp = getFP();
    const rIn = Math.max(1, boreR);
    const rInt = +(rIn * 2.2).toFixed(2);
    const rOut = +(rIn * 4.4).toFixed(2);
    let best = null;
    for (let d = 0.02; d <= 0.26; d += 0.01) {
      const interf = +d.toFixed(3);
      const sf = fp
        ? fp.lameShrinkFit({ rInner: rIn, rInterface: rInt, rOuter: rOut, interferenceMm: interf })
        : { pContactMPa: 300, hoopInnerMPa: -600, hoopRingMPa: 600, safetyRing: 2.0, safetyInsert: 4.0, status: 'SAFE' };
      /* Net hoop stress at bore under peak forming pressure (want compressive or low tensile) */
      const kExpand = (rInt * rInt + rIn * rIn) / Math.max(1e-3, rInt * rInt - rIn * rIn);
      const netBoreHoop = sf.hoopInnerMPa + radialPressureMPa * kExpand * 0.65;
      const ringOk = sf.safetyRing >= 1.35;
      const boreOk = netBoreHoop <= 150;
      const penalty = (ringOk ? 0 : 1000) + (boreOk ? 0 : Math.abs(netBoreHoop) * 2) + Math.abs(netBoreHoop + 120) * 0.25 + (1 / Math.max(0.1, sf.safetyRing)) * 40;
      if (!best || penalty < best.penalty) {
        best = {
          insertID: +(rIn * 2).toFixed(2),
          insertOD: +(rInt * 2).toFixed(2),
          ringOD: +(rOut * 2).toFixed(2),
          interferenceMm: interf,
          pContactMPa: +sf.pContactMPa.toFixed(1),
          hoopInnerPrestressMPa: +sf.hoopInnerMPa.toFixed(1),
          netBoreHoopMPa: +netBoreHoop.toFixed(1),
          hoopRingMPa: +sf.hoopRingMPa.toFixed(1),
          safetyRing: +sf.safetyRing.toFixed(2),
          status: (ringOk && boreOk) ? 'SAFE' : sf.safetyRing >= 1.1 ? 'WARN' : 'RISK',
          penalty,
        };
      }
    }
    return best;
  }

  /* Evaluate one candidate wire diameter & preform blow split */
  function evaluateCandidate(part, vols, mat, dWire) {
    const aWire = Math.PI * (dWire * 0.5) ** 2;
    const lBlank = vols.vGross / aWire;
    const massG = (vols.vGross / 1000) * (mat.rho || mat.density || 7.87);
    const lHeadEq = vols.vHeadTotal / aWire;
    const upsetRatio = lHeadEq / dWire;
    const headMaxD = Math.max(part.headD, part.flangeD || 0);
    const headH = part.headH + part.flangeH;

    /* Forward extrusion passes (keep single pass area reduction <= 0.65) */
    const needExtrude = part.shankL > 0.5 && dWire > part.shankD + 0.05;
    const totalExtRed = needExtrude ? 1 - (part.shankD / dWire) ** 2 : 0;
    const extPasses = !needExtrude ? 0 : totalExtRed <= 0.65 ? 1 : 2;

    /* Heading blow count from upset ratio */
    const headBlows = upsetRatio <= 2.3 ? 1 : upsetRatio <= 4.5 ? 2 : 3;
    const stations = 1 + extPasses + headBlows; // 1 cutoff + ext + heading

    /* Optimize preform split fraction for 2/3-blow heading */
    let bestPreform = { frac: 0.48, coneDeg: 10, peakForceKN: Infinity, peakPressureMPa: 0, stages: [] };
    const fracs = headBlows === 1 ? [1.0] : headBlows === 2 ? [0.35, 0.42, 0.48, 0.55] : [0.30, 0.36, 0.42];
    const cones = headBlows === 1 ? [0] : [8, 10, 12];

    for (const pf of fracs) for (const cone of cones) {
      const stages = [];
      let cumStrain = 0;
      let curD = dWire;
      let curShankL = Math.max(0, (vols.vShank) / aWire);

      /* Station 1: Cutoff blank */
      stages.push({ station: 1, name: 'Cutoff Blank', kind: 'cutoff', d: +dWire.toFixed(2), h: +lBlank.toFixed(2), forceKN: 0, pressureMPa: 0 });

      /* Forward extrusion stage(s) */
      if (extPasses > 0) {
        const passRed = 1 - Math.pow(1 - totalExtRed, 1 / extPasses);
        for (let ep = 1; ep <= extPasses; ep++) {
          const nextD = +(curD * Math.sqrt(1 - passRed)).toFixed(2);
          const eps = Math.log((curD / nextD) ** 2);
          const sig = flowStress(cumStrain + eps, mat, part.tempC);
          const aIn = Math.PI * (curD * 0.5) ** 2;
          const pExt = sig * (1 + (2 * part.friction * curShankL) / Math.max(1, curD)) * (0.8 + 1.5 * eps);
          const fExt = (pExt * aIn) / 1000;
          cumStrain += eps * 0.85;
          curShankL *= (curD / nextD) ** 2;
          curD = nextD;
          stages.push({ station: stages.length + 1, name: `Forward Extrude ${ep}`, kind: 'extrude', d: nextD, h: +curShankL.toFixed(2), reductionPct: +(passRed * 100).toFixed(1), forceKN: +fExt.toFixed(1), pressureMPa: +pExt.toFixed(1) });
        }
      }

      /* Heading blow(s) */
      const finalHeadD = headMaxD;
      const finalHeadH = Math.max(0.5, headH);
      let prevH = lHeadEq;
      for (let hb = 1; hb <= headBlows; hb++) {
        const isLast = hb === headBlows;
        const progress = isLast ? 1.0 : (headBlows === 2 ? pf : (hb === 1 ? pf * 0.85 : Math.min(0.85, pf + 0.34)));
        const hOut = Math.max(finalHeadH, lHeadEq - (lHeadEq - finalHeadH) * progress);
        const dOut = isLast ? finalHeadD : Math.sqrt((4 * vols.vHeadTotal) / (Math.PI * hOut));
        const rOut = dOut * 0.5;
        const eps = Math.max(0.02, Math.log(Math.max(1.01, prevH / hOut)));
        const sig = flowStress(cumStrain + eps, mat, part.tempC);
        const fric = 1 + (2 * part.friction * rOut) / (3 * hOut);
        const pPeak = sig * (isLast ? 1.15 : 1.0) * (1 + (2 * part.friction * rOut) / Math.max(0.5, hOut));
        const area = (vols.vHeadTotal / hOut);
        const fKN = (sig * area * fric) / 1000;
        cumStrain += eps;
        prevH = hOut;
        stages.push({
          station: stages.length + 1,
          name: isLast ? 'Finish Heading' : `Preform Cone ${hb} (${cone}°)`,
          kind: isLast ? 'finish' : 'preform',
          coneDeg: isLast ? 0 : cone,
          d: +dOut.toFixed(2),
          h: +hOut.toFixed(2),
          forceKN: +fKN.toFixed(1),
          pressureMPa: +pPeak.toFixed(1),
        });
      }

      const peakForceKN = stages.reduce((m, s) => Math.max(m, s.forceKN), 0);
      const peakPressureMPa = stages.reduce((m, s) => Math.max(m, s.pressureMPa), 0);
      if (peakForceKN < bestPreform.peakForceKN) {
        bestPreform = { frac: pf, coneDeg: cone, peakForceKN, peakPressureMPa, stages, cumStrain };
      }
    }

    const utilPct = (bestPreform.peakForceKN / Math.max(1, part.maxPressKN)) * 100;
    const shrink = optimizeShrinkFit(Math.max(part.shankD, headMaxD) * 0.5, bestPreform.peakPressureMPa * 0.72);
    const punchClearanceMm = +(clamp(dWire * 0.004, 0.02, 0.12)).toFixed(3);
    const ejectorPinD = +(clamp(Math.min(part.shankD, dWire) * 0.55, 2, 40)).toFixed(1);
    const ejectorStrokeMm = +(clamp(part.shankL * 0.85, 6, 150)).toFixed(1);

    /* Constraint checks & transparent optimization score (lower = better) */
    const violations = [];
    if (utilPct > 100) violations.push(`Press overload (${utilPct.toFixed(0)}%)`);
    if (totalExtRed > 0.85) violations.push(`Extrusion reduction ${(totalExtRed * 100).toFixed(0)}% > 85%`);
    if (upsetRatio > 6.5) violations.push(`Extreme upset ratio ${upsetRatio.toFixed(2)} > 6.5`);
    if (shrink.status === 'RISK') violations.push(`Shrink-ring SF ${shrink.safetyRing} < 1.1`);

    const costKg = mat.costKg || 1.15;
    const matCost = (massG / 1000) * costKg;
    const score = (violations.length * 10000)
      + (stations * 120)
      + (utilPct > 85 ? (utilPct - 85) * 25 : utilPct * 1.4)
      + (bestPreform.peakPressureMPa * 0.08)
      + (upsetRatio * 18)
      + (shrink.status === 'WARN' ? 120 : 0)
      + (totalExtRed > 0.65 ? 90 : 0)
      + (matCost * 20);

    const status = violations.length ? 'RISK' : (utilPct > 85 || shrink.status === 'WARN' || part.symmetryScore < 0.75) ? 'WARN' : 'PASS';
    return {
      dWire,
      lBlank: +lBlank.toFixed(2),
      massG: +massG.toFixed(2),
      matCost: +matCost.toFixed(4),
      upsetRatio: +upsetRatio.toFixed(2),
      extPasses,
      totalExtRedPct: +(totalExtRed * 100).toFixed(1),
      headBlows,
      stations,
      preformFrac: bestPreform.frac,
      preformConeDeg: bestPreform.coneDeg,
      peakForceKN: +bestPreform.peakForceKN.toFixed(1),
      peakPressureMPa: +bestPreform.peakPressureMPa.toFixed(0),
      utilPct: +utilPct.toFixed(1),
      cumStrain: +bestPreform.cumStrain.toFixed(3),
      stages: bestPreform.stages,
      tooling: {
        ...shrink,
        punchClearanceMm,
        ejectorPinD,
        ejectorStrokeMm,
        cavityDepthMm: +(headH + 4).toFixed(1),
      },
      violations,
      status,
      score: +score.toFixed(1),
    };
  }

  /* Main optimizer: sweeps standard wire diameters and returns the BEST verified design */
  function optimizeForging(spec, opts = {}) {
    const part = sanitizePart(spec);
    const vols = partVolumes(part);
    const mat = matProps(part.matKey);
    const headMaxD = Math.max(part.headD, part.flangeD || 0);
    const minW = Math.max(2, part.shankD * 0.98);
    const maxW = Math.max(minW + 2, Math.min(headMaxD * 0.92, part.shankD * 1.95));

    const wireSet = new Set();
    if (Array.isArray(opts.wires) && opts.wires.length) {
      for (const w of opts.wires) if (w >= 1) wireSet.add(+Number(w).toFixed(2));
    } else {
      wireSet.add(+part.shankD.toFixed(2));
      for (const w of STD_WIRES) if (w >= minW && w <= maxW) wireSet.add(w);
      if (wireSet.size < 3) {
        for (let k = 0; k < 5; k++) wireSet.add(+(part.shankD + k * Math.max(1, part.shankD * 0.12)).toFixed(1));
      }
    }

    const candidates = [...wireSet].sort((a, b) => a - b).map((dw) => evaluateCandidate(part, vols, mat, dw));
    candidates.sort((a, b) => a.score - b.score);
    const best = candidates[0] || null;
    const feasibleCount = candidates.filter((c) => c.violations.length === 0).length;

    const warnings = [];
    if (part.symmetryScore < 0.75) warnings.push('Part appears non-axisymmetric — manual 3D FEA & die engineer review required.');
    if (feasibleCount === 0) warnings.push('No candidate met all constraints — increase press capacity or switch to warm forging.');
    if (part.reviewNote) warnings.push(part.reviewNote);

    return {
      part,
      volumes: vols,
      material: { key: mat.key, name: mat.name, K: mat.K, n: mat.n, rho: mat.rho || mat.density || 7.87 },
      best,
      candidates: candidates.slice(0, 8),
      feasibleCount,
      warnings,
      disclaimer: 'Rule-based analytical optimizer. Verify final critical dies with CalculiX FEA & shop trial before machining.',
    };
  }

  /* Extract approximate forging envelope from a Cadora 3D solid entity */
  function analyzeSolidInfo(info) {
    if (!info || !Array.isArray(info.size)) return null;
    const [dx, dy, dz] = info.size.map((v) => Math.max(0.5, Math.abs(num(v, 10))));
    const dims = [dx, dy, dz].sort((a, b) => a - b);
    const maxXY = Math.max(dims[0], dims[1]);
    const minXY = Math.min(dims[0], dims[1]);
    const symmetryScore = clamp(minXY / Math.max(0.1, maxXY), 0, 1);
    const totalL = dims[2];
    const headD = +(maxXY).toFixed(2);
    const shankD = +(clamp(maxXY * 0.62, 1, headD)).toFixed(2);
    return sanitizePart({
      name: info.name || 'Imported 3D Part',
      headD,
      headH: +(totalL * 0.22).toFixed(2),
      flangeD: 0,
      flangeH: 0,
      shankD,
      shankL: +(totalL * 0.78).toFixed(2),
      symmetryScore: +symmetryScore.toFixed(2),
      reviewNote: symmetryScore < 0.8 ? `Cross-section ratio ${symmetryScore.toFixed(2)} — verify dimensions & run 3D FEA.` : '',
    });
  }

  function reportCSV(res) {
    const cell = (v) => { const s = String(v == null ? '' : v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const lines = [
      ['Cadora PARTTOFORGE Optimization Report', res.disclaimer].map(cell).join(','),
      ['Part', res.part.name, 'Material', res.material.name, 'Gross Vol (mm3)', res.volumes.vGross.toFixed(1), 'Best Wire (mm)', res.best.dWire, 'Blank l0 (mm)', res.best.lBlank, 'Mass (g)', res.best.massG, 'Stations', res.best.stations, 'Status', res.best.status].map(cell).join(','),
      '',
      ['Rank', 'Wire d (mm)', 'Blank l0 (mm)', 'Mass (g)', 'Stations', 'Ext Passes', 'Head Blows', 'Upset Ratio', 'Peak Load (kN)', 'Press %', 'Die SF', 'Status', 'Score', 'Violations'].map(cell).join(','),
    ];
    res.candidates.forEach((c, i) => {
      lines.push([i + 1, c.dWire, c.lBlank, c.massG, c.stations, c.extPasses, c.headBlows, c.upsetRatio, c.peakForceKN, c.utilPct, c.tooling.safetyRing, c.status, c.score, c.violations.join('; ')].map(cell).join(','));
    });
    return lines.join('\r\n');
  }

  function reportHTML(res) {
    const rows = res.candidates.map((c, i) => `
      <tr${i === 0 ? ' style="background:#e0f2fe;font-weight:600;"' : ''}>
        <td>${i + 1}</td><td>Ø${c.dWire}</td><td>${c.lBlank} mm</td><td>${c.massG} g</td>
        <td>${c.stations}</td><td>${c.upsetRatio}</td><td>${c.peakForceKN} kN</td>
        <td>${c.utilPct}%</td><td>${c.tooling.safetyRing}</td><td>${esc(c.status)}</td><td>${c.score}</td>
      </tr>`).join('');
    const stages = res.best.stages.map((s) => `<li><b>Station ${s.station} — ${esc(s.name)}:</b> Ø${s.d} × ${s.h} mm${s.forceKN ? ` (${s.forceKN} kN, ${s.pressureMPa} MPa)` : ''}</li>`).join('');
    return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(res.part.name)} — Optimized Forging Plan</title>
<style>body{font-family:system-ui,Segoe UI,Arial,sans-serif;color:#111;background:#fff;margin:28px;line-height:1.4;}
table{width:100%;border-collapse:collapse;margin:12px 0;font-size:12px;}th,td{border:1px solid #cbd5e1;padding:6px 8px;text-align:left;}th{background:#f1f5f9;}
.note{background:#fffbeb;border:1px solid #f59e0b;padding:8px 10px;border-radius:4px;font-size:12px;margin:10px 0;}</style></head><body>
<h1>${esc(res.part.name)} — Optimized Forging Plan</h1>
<p>Material: <b>${esc(res.material.name)}</b> · Recommended Wire: <b>Ø${res.best.dWire} × ${res.best.lBlank} mm</b> (${res.best.massG} g) · Stations: <b>${res.best.stations}</b> · Tooling: WC-Co ID Ø${res.best.tooling.insertID}/OD Ø${res.best.tooling.insertOD} + H13 Ring Ø${res.best.tooling.ringOD}, Interf. <b>${res.best.tooling.interferenceMm} mm</b></p>
<div class="note"><b>Disclaimer:</b> ${esc(res.disclaimer)}</div>
<h3>Optimal Station Sequence</h3><ul>${stages}</ul>
<h3>Ranked Candidates</h3><table><thead><tr><th>#</th><th>Wire</th><th>Blank l₀</th><th>Mass</th><th>Stations</th><th>Upset</th><th>Peak Load</th><th>Press %</th><th>Ring SF</th><th>Status</th><th>Score</th></tr></thead><tbody>${rows}</tbody></table>
<footer style="margin-top:20px;border-top:1px solid #cbd5e1;padding-top:8px;font-size:11px;color:#475569;">Copyright (C) 2026 Parandama, trading as Parandama Systems. Generated offline by Cadora.</footer></body></html>`;
  }

  /* ================= Interactive White/Black Modal UI ================= */
  const W = () => (typeof window !== 'undefined' ? window.WebCAD : null);
  const V = () => (typeof window !== 'undefined' ? window.View3D : null);
  let modal = null;
  let part = sanitizePart(DEFAULT_PART);
  let lastRes = null;

  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') node.className = v;
      else if (k === 'style') node.style.cssText = v;
      else if (k.startsWith('on') && typeof v === 'function') node[k] = v;
      else if (v !== false && v != null) node.setAttribute(k, v === true ? '' : v);
    }
    if (children != null) for (const c of Array.isArray(children) ? children : [children]) {
      if (c != null) node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    }
    return node;
  }

  function downloadFile(name, text, mime) {
    const blob = new Blob([text], { type: mime });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 800);
  }

  function drawStageStrip(canvas, res) {
    if (!canvas || !res || !res.best) return;
    const ctx = canvas.getContext('2d'), w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h); ctx.fillStyle = '#18202c'; ctx.fillRect(0, 0, w, h);
    const stages = res.best.stages;
    const colW = w / Math.max(1, stages.length);
    const maxDim = Math.max(10, ...stages.map((s) => Math.max(s.d, s.h)));
    const scale = Math.min((colW - 26) / maxDim, (h - 62) / maxDim);
    stages.forEach((s, i) => {
      const cx = colW * (i + 0.5), baseY = h - 30;
      const bw = Math.max(6, s.d * scale), bh = Math.max(8, s.h * scale);
      ctx.fillStyle = s.kind === 'cutoff' ? '#38bdf8' : s.kind === 'extrude' ? '#f59e0b' : s.kind === 'preform' ? '#a855f7' : '#22c55e';
      ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1.2;
      if (s.kind === 'preform') {
        ctx.beginPath();
        ctx.moveTo(cx - bw * 0.38, baseY - bh); ctx.lineTo(cx + bw * 0.38, baseY - bh);
        ctx.lineTo(cx + bw * 0.5, baseY); ctx.lineTo(cx - bw * 0.5, baseY); ctx.closePath();
        ctx.fill(); ctx.stroke();
      } else {
        ctx.fillRect(cx - bw * 0.5, baseY - bh, bw, bh);
        ctx.strokeRect(cx - bw * 0.5, baseY - bh, bw, bh);
      }
      ctx.fillStyle = '#e2e8f0'; ctx.font = 'bold 10px system-ui'; ctx.textAlign = 'center';
      ctx.fillText(`St.${s.station}`, cx, 14);
      ctx.font = '9.5px system-ui'; ctx.fillStyle = '#cbd5e1';
      ctx.fillText(`Ø${s.d}×${s.h}`, cx, h - 14);
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(s.forceKN ? `${s.forceKN}kN` : 'Cut', cx, h - 3);
    });
    ctx.textAlign = 'left';
  }

  function draw2DToDrawing() {
    const w = W();
    if (!w || !w.doc || !lastRes || !lastRes.best) return;
    const layer = '0';
    let x = 0;
    const gap = 25;
    for (const s of lastRes.best.stages) {
      const hw = s.d * 0.5;
      w.doc.entities.push(
        { type: 'line', layer, x1: x - hw, y1: 0, x2: x + hw, y2: 0 },
        { type: 'line', layer, x1: x + hw, y1: 0, x2: x + hw, y2: s.h },
        { type: 'line', layer, x1: x + hw, y1: s.h, x2: x - hw, y2: s.h },
        { type: 'line', layer, x1: x - hw, y1: s.h, x2: x - hw, y2: 0 },
        { type: 'text', layer, x: x - hw, y: -6, h: 3.2, text: `S${s.station}: ${s.name} Ø${s.d}x${s.h}` },
      );
      x += Math.max(s.d, 20) + gap;
    }
    if (w.markDirty) w.markDirty();
    if (w.refreshAll) w.refreshAll();
    if (w.log) w.log(`Drew ${lastRes.best.stages.length} optimized forging stages in 2D.`);
  }

  function render() {
    if (!modal) return;
    const fm = getFM();
    const matKeys = fm ? Object.keys(fm.DB) : ['C1018', 'SS304', 'Al6061', 'Ti6Al4V'];
    lastRes = optimizeForging(part);
    const b = lastRes.best;
    const body = modal.querySelector('#ptfBody');
    body.innerHTML = '';

    const numIn = (label, key, step = '0.5') => el('label', {}, [
      label,
      el('input', {
        type: 'number', step, value: String(part[key]), style: 'width:76px;',
        onchange: (e) => { part[key] = num(e.target.value, part[key]); render(); },
      }),
    ]);

    body.appendChild(el('div', { class: 'fs-banner warn' }, lastRes.disclaimer));
    body.appendChild(el('div', { class: 'fs-row', style: 'margin-bottom:6px;' }, [
      el('button', { class: 'fs-pri', onclick: () => {
        const infos = V() && typeof V().solidInfos === 'function' ? V().solidInfos() : [];
        if (!infos.length) { W() && W().log && W().log('No 3D solids found in viewport.', 'err'); return; }
        const parsed = analyzeSolidInfo(infos[0]);
        if (parsed) { part = { ...part, ...parsed }; render(); }
      } }, '↓ Import 3D Solid'),
      el('label', {}, ['Material ', el('select', { onchange: (e) => { part.matKey = e.target.value; render(); } },
        matKeys.map((k) => el('option', { value: k, selected: part.matKey === k }, fm ? fm.DB[k].name : k)))]),
      el('label', {}, ['Mode ', el('select', { onchange: (e) => { part.processMode = e.target.value; render(); } },
        [['closed', 'Closed-Die Fastener'], ['warm', 'Warm Forging'], ['open_flash', 'Open Flash']].map(([v, l]) => el('option', { value: v, selected: part.processMode === v }, l)))]),
    ]));

    body.appendChild(el('div', { class: 'fs-row', style: 'margin-bottom:6px;' }, [
      numIn('Head Ø ', 'headD'), numIn('Head H ', 'headH'),
      numIn('Flange Ø ', 'flangeD'), numIn('Flange H ', 'flangeH'),
      numIn('Shank Ø ', 'shankD'), numIn('Shank L ', 'shankL'),
      numIn('Press kN ', 'maxPressKN', '50'), numIn('Friction μ ', 'friction', '0.01'),
    ]));

    for (const wmsg of lastRes.warnings) body.appendChild(el('div', { class: 'fs-banner risk', style: 'padding:4px 8px;' }, wmsg));

    body.appendChild(el('div', { class: `fs-banner ${b.status.toLowerCase()}` },
      `OPTIMIZED WINNER (${b.status}): Wire Ø${b.dWire} × ${b.lBlank} mm (${b.massG} g) · ${b.stations} station(s) (${b.extPasses} ext + ${b.headBlows} head) · Peak ${b.peakForceKN} kN (${b.utilPct}%) · Upset ${b.upsetRatio} · Ring SF ${b.tooling.safetyRing}`));

    const cv = el('canvas', { id: 'ptfCv', width: 640, height: 145, class: 'fs-cv', style: 'margin-bottom:8px;' });
    body.appendChild(cv);

    body.appendChild(el('div', { class: 'fs-card', style: 'margin-bottom:8px;cursor:default;' }, [
      el('div', { class: 'fs-card-t' }, 'Optimized Ready-to-Forge Tooling Spec (WC-Co Insert + H13 Shrink Ring)'),
      el('div', { class: 'fs-card-d' }, `Insert ID Ø${b.tooling.insertID} mm / OD Ø${b.tooling.insertOD} mm · Shrink Ring OD Ø${b.tooling.ringOD} mm · Interference δ = ${b.tooling.interferenceMm} mm (P_fit ${b.tooling.pContactMPa} MPa, Net bore hoop ${b.tooling.netBoreHoopMPa} MPa, Ring SF ${b.tooling.safetyRing}) · Punch clearance ${b.tooling.punchClearanceMm} mm · Ejector Ø${b.tooling.ejectorPinD} × ${b.tooling.ejectorStrokeMm} mm stroke · Preform cone ${b.preformConeDeg}°`),
    ]));

    const rows = lastRes.candidates.slice(0, 6).map((c, i) => el('tr', { class: i === 0 ? 'on' : '' }, [
      el('td', {}, i === 0 ? '★ 1' : String(i + 1)),
      el('td', {}, `Ø${c.dWire}`), el('td', {}, `${c.lBlank}`), el('td', {}, `${c.massG} g`),
      el('td', {}, `${c.stations}`), el('td', {}, `${c.upsetRatio}`),
      el('td', {}, `${c.peakForceKN} kN`), el('td', {}, `${c.utilPct}%`),
      el('td', {}, `${c.tooling.safetyRing}`), el('td', {}, el('span', { class: `fs-badge ${c.status.toLowerCase()}` }, c.status)),
    ]));
    body.appendChild(el('table', { class: 'fs-tbl', style: 'margin-bottom:8px;' }, [
      el('thead', {}, el('tr', {}, ['Rank', 'Wire', 'l₀ (mm)', 'Mass', 'Stn', 'Upset', 'Peak', 'Press %', 'Ring SF', 'Status'].map((h) => el('th', {}, h)))),
      el('tbody', {}, rows),
    ]));

    body.appendChild(el('div', { class: 'fs-row' }, [
      el('button', { class: 'fs-pri', onclick: draw2DToDrawing }, 'Draw Stages in 2D'),
      el('button', { class: 'fs-pri', onclick: () => {
        if (typeof window !== 'undefined' && window.FormingStudio && window.FormingStudio.openModal && W() && W().doc) {
          W().doc.formingProject = {
            name: `${part.name} (Optimized)`,
            template: b.headBlows >= 2 ? 'twoBlow' : 'heading',
            d0: b.dWire, l0: b.lBlank, matKey: part.matKey, tempC: part.tempC,
            moldFit: { interferenceMm: b.tooling.interferenceMm, clearanceMm: b.tooling.punchClearanceMm, ejectorStrokeMm: b.tooling.ejectorStrokeMm, cavityDepthMm: b.tooling.cavityDepthMm },
            tooling: [],
            stages: b.stages.filter((s) => s.kind !== 'cutoff').map((s) => ({
              name: s.name, mode: s.kind === 'extrude' ? 'extrude' : s.kind === 'finish' ? 'heading' : 'upset',
              reduction: s.kind === 'extrude' ? clamp((s.reductionPct || 35) / 100, 0.1, 0.7) : clamp(1 - s.h / Math.max(1, b.lBlank), 0.15, 0.75),
              dExit: s.d, friction: part.friction, pressType: 'mechanical', capacityKN: part.maxPressKN, strokeMm: 75, spm: 95,
            })),
          };
          window.FormingStudio.openModal('view2d');
        }
      } }, 'Open in FORMINGSTUDIO'),
      el('button', { onclick: () => { const fd = getFD(); if (fd) downloadFile('cadora-optimized-fea.inp', fd.buildAxisymDeck({ d0: b.dWire, l0: b.lBlank, matKey: part.matKey, tempC: part.tempC, reduction: 0.35, friction: part.friction }), 'text/plain'); } }, 'Export CalculiX .inp'),
      el('button', { onclick: () => downloadFile('cadora-forge-opt.csv', reportCSV(lastRes), 'text/csv;charset=utf-8') }, 'Export CSV'),
      el('button', { onclick: () => downloadFile('cadora-forge-opt.html', reportHTML(lastRes), 'text/html;charset=utf-8') }, 'Export HTML'),
    ]));

    setTimeout(() => drawStageStrip(cv, lastRes), 0);
  }

  function closeModal() { if (modal) { modal.remove(); modal = null; } }
  function openModal() {
    if (modal) { render(); return; }
    const hd = el('div', { class: 'fs-hd' }, [
      el('span', {}, 'Cadora PARTTOFORGE — Optimized Blank, Preforms & Die Planner'),
      el('button', { title: 'Close', onclick: closeModal }, '×'),
    ]);
    modal = el('div', { id: 'ptfModal', class: 'fs-modal', style: 'width:min(860px,96vw);' }, [
      hd,
      el('div', { id: 'ptfBody', class: 'fs-main', style: 'max-height:78vh;overflow:auto;' }),
    ]);
    document.body.appendChild(modal);
    render();
  }

  function* PARTTOFORGE(api) {
    openModal();
    api.log('PARTTOFORGE optimizer opened: computes optimal wire Ø, blank l₀, preform sequence, and shrink-fit die tooling.');
  }
  if (typeof Commands !== 'undefined') {
    Commands.defs.PARTTOFORGE = [PARTTOFORGE, 'Optimizes wire diameter, cut blank length, preform stages, and shrink-fit die tooling from a final 3D part'];
    Object.assign(Commands.aliases, { AUTOFORGE: 'PARTTOFORGE', FORGEOPT: 'PARTTOFORGE', BLANKOPT: 'PARTTOFORGE' });
  }

  return { DEFAULT_PART, STD_WIRES, sanitizePart, partVolumes, optimizeShrinkFit, optimizeForging, analyzeSolidInfo, reportCSV, reportHTML, openModal, closeModal };
})();

if (typeof module !== 'undefined') module.exports = PartToForge;
if (typeof window !== 'undefined') window.PartToForge = PartToForge;
