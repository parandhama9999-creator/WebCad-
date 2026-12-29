// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* PARTTOFORGE: from the finished part to a proposal for wire, blows and die
 *   - tries the usual wire diameters and ranks them by a score of press load, number of stations, upset ratio and price
 *   - loads, strains and lengths come from the Forming Studio formulas (forming-studio.js): both windows say the same
 *   - rules: 2.3 / 4.5 / 6.5 diameters free length for one / two / three blows, 65 % area reduction in one extrusion
 *   - it is a proposal by rules. Nothing in it is verified by a solver or a trial, and the page says so */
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
  function getFS() {
    if (typeof window !== 'undefined' && window.FormingStudio) return window.FormingStudio;
    try { if (typeof require !== 'undefined') return require('./forming-studio.js'); } catch (e) { /* ignore */ }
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
    headShape: 'round', // 'round' | 'hex'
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
    const headShape = r.headShape === 'hex' ? 'hex' : 'round';
    const shankD = clamp(num(r.shankD, 12), 1, 250);
    const headD = clamp(num(r.headD, Math.max(shankD * 1.4, 14)), shankD * 0.5, 400);
    const flangeD = clamp(num(r.flangeD, 0), 0, 500);
    const flangeH = flangeD > 0 ? clamp(num(r.flangeH, 0), 0, 120) : 0;
    return {
      name: String(r.name || 'Forged Part').slice(0, 72),
      matKey: getFM().billetKeys().includes(r.matKey) ? r.matKey : 'C1018',
      headShape,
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
      reviewNote: r.reviewNote ? String(r.reviewNote).slice(0, 260) : '',
    };
  }

  function partVolumes(spec) {
    const p = sanitizePart(spec);
    const hexArea = (Math.sqrt(3) / 2) * p.headD * p.headD;
    const cylArea = Math.PI * (p.headD * 0.5) ** 2;
    const vHead = (p.headShape === 'hex' ? hexArea : cylArea) * p.headH;
    const vFlange = p.flangeD > 0 ? Math.PI * (p.flangeD * 0.5) ** 2 * p.flangeH : 0;
    const vShank = Math.PI * (p.shankD * 0.5) ** 2 * p.shankL;
    const vNet = Math.max(10, vHead + vFlange + vShank - p.recessVolMm3);
    const flashPct = p.processMode === 'open_flash' ? 0.10 : p.processMode === 'warm' ? 0.04 : 0.02;
    const vGross = vNet * (1 + flashPct);
    const vHeadTotal = Math.max(1, vHead + vFlange - p.recessVolMm3 * 0.7);
    const acrossCorners = p.headShape === 'hex' ? +(p.headD * 2 / Math.sqrt(3)).toFixed(2) : p.headD;
    const equivHeadD = p.headShape === 'hex' ? +Math.sqrt((4 * hexArea) / Math.PI).toFixed(2) : p.headD;
    return { vHead, vFlange, vShank, vNet, vHeadTotal, flashPct, vGross, acrossCorners, equivHeadD };
  }

  /* Hex-head corner-filling analysis & die remedies (rules only; closed-cavity pressure is higher than flat upsetting) */
  function analyzeHexFill(part, dWire, flatPressureMPa, headBlows) {
    const p = sanitizePart(part);
    const af = p.headD;
    const ac = +(af * 2 / Math.sqrt(3)).toFixed(2);
    const hHex = Math.max(0.5, p.headH);
    const recommendedPreformD = +Math.max(dWire * 1.05, Math.min(ac * 0.92, af * 0.94)).toFixed(2);
    const radialTravelMm = Math.max(0, (ac - recommendedPreformD) * 0.5);
    const cornerFilletMinMm = +clamp(af * 0.04, 0.35, 2.5).toFixed(2);
    const ventHoleMm = +clamp(af * 0.08, 0.8, 2.0).toFixed(1);
    /* Constrained lateral corner flow adds hydrostatic resistance (~15–45% above flat die pressure) */
    const cornerFactor = +(1 + clamp(0.18 + (0.28 * radialTravelMm) / hHex + p.friction * 0.6, 0.15, 0.65)).toFixed(2);
    const cornerFillPressureMPa = +(Math.max(10, num(flatPressureMPa, 0)) * cornerFactor).toFixed(0);
    const extraVolVsCylPct = +(((Math.sqrt(3) / 2) / (Math.PI / 4) - 1) * 100).toFixed(1);
    const needsButtonPreform = headBlows < 2 && (ac / Math.max(1, dWire) > 1.38 || p.flangeD > 0);
    let cornerFillStatus = 'GOOD';
    if (cornerFillPressureMPa > 2400) cornerFillStatus = 'HIGH_CORNER_PRESSURE';
    else if (needsButtonPreform || ac / Math.max(1, dWire) > 1.5) cornerFillStatus = 'PREFORM_NEEDED';
    const solutions = [
      `Size carbide insert bore for AC Ø${ac} mm (not AF Ø${af} mm) and add ${extraVolVsCylPct}% hex corner volume to blank.`,
      `Form a round/tapered button preform Ø${recommendedPreformD} mm (cone 8–12°) so corners need only ${radialTravelMm.toFixed(2)} mm radial flow.`,
      `Keep hex corner fillet radius ≥ R${cornerFilletMinMm} mm (sharp corners trap air and overload edges).`,
      `Drill ${ventHoleMm} mm vent hole(s) in upper hex punch to bleed trapped air/lube out of corners.`,
    ];
    if (cornerFillPressureMPa > 2200) {
      solutions.push(`High corner pressure (${cornerFillPressureMPa} MPa): use double shrink ring, oxalate/MoS2 coating, or warm heading.`);
    }
    return {
      af, acrossCornersMm: ac, recommendedPreformD, radialTravelMm: +radialTravelMm.toFixed(2),
      cornerFilletMinMm, ventHoleMm, cornerFactor, cornerFillPressureMPa, extraVolVsCylPct,
      needsButtonPreform, cornerFillStatus, solutions,
    };
  }

  const matProps = (matKey) => getFM().flowRow(matKey);

  /* Carbide insert in a steel ring (outer diameters 2.2 and 4.4 times the bore, a usual start): interference from Lame's
   * formulas for both parts. The pressure in the bore stretches the insert against the ring as well. */
  function optimizeShrinkFit(boreR, borePressureMPa) {
    const fp = getFP(), rIn = Math.max(1, boreR), rInt = +(rIn * 2.2).toFixed(2), rOut = +(rIn * 4.4).toFixed(2), a = rIn * rIn, c = rInt * rInt, o = rOut * rOut;
    const E1 = 540000, E2 = 210000, k1 = ((c + a) / (c - a) - 0.22) / E1, k2 = ((o + c) / (o - c) + 0.30) / E2, pWork = (2 * borePressureMPa * a) / ((c - a) * E1 * (k1 + k2));
    let best = null;
    for (let i = 1; i <= 60; i++) {
      const interf = +(rInt * 0.0002 * i).toFixed(4), sf = fp.lameShrinkFit({ rInner: rIn, rInterface: rInt, rOuter: rOut, interferenceMm: interf, E1, E2, nu1: 0.22, nu2: 0.30 });
      const pAll = sf.pContactMPa + pWork, bore = (borePressureMPa * (c + a)) / (c - a) - (pAll * 2 * c) / (c - a), ring = (pAll * (o + c)) / (o - c), safety = 1200 / Math.max(1, ring), ringOk = safety >= 1.35, boreOk = bore <= 0;
      const penalty = (ringOk ? 0 : 1000 * (1.35 - safety) + 1000) + (boreOk ? 0 : 200 + bore) + interf / rInt;      // the smallest interference that keeps the bore in compression
      if (!best || penalty < best.penalty) best = { insertID: +(rIn * 2).toFixed(2), insertOD: +(rInt * 2).toFixed(2), ringOD: +(rOut * 2).toFixed(2), interferenceMm: +interf.toFixed(3), pContactMPa: +sf.pContactMPa.toFixed(1), hoopInnerPrestressMPa: +sf.hoopInnerMPa.toFixed(1), borePressureMPa: +borePressureMPa.toFixed(0), netBoreHoopMPa: +bore.toFixed(1), hoopRingMPa: +ring.toFixed(1), safetyRing: +safety.toFixed(2), status: ringOk && boreOk ? 'SAFE' : safety >= 1.1 && bore <= 300 ? 'WARN' : 'RISK', penalty };      // carbide breaks under tension
    }
    return best;
  }

  /* One wire diameter: the studio project that makes the part, and what it needs */
  function evaluateCandidate(part, vols, mat, dWire) {
    const FS = getFS(), aWire = Math.PI * (dWire * 0.5) ** 2, lBlank = vols.vGross / aWire, massG = (vols.vGross / 1000) * mat.density;
    const lShank = vols.vShank / aWire, lHead = Math.max(0.5, lBlank - lShank), upsetRatio = lHead / dWire;
    /* the head as a disc of its largest diameter with the same volume: the punch presses on all of it */
    const effHeadD = part.headShape === 'hex' ? vols.equivHeadD : part.headD;
    const headMaxD = Math.max(effHeadD, part.flangeD || 0), dieHeadBoreD = Math.max(vols.acrossCorners || headMaxD, part.flangeD || 0);
    const hEnd = (vols.vGross - vols.vShank) / (Math.PI * (headMaxD / 2) ** 2), headH = part.headH + part.flangeH;
    const needExtrude = part.shankL > 0.5 && dWire > part.shankD + 0.05, totalExtRed = needExtrude ? 1 - (part.shankD / dWire) ** 2 : 0, extPasses = !needExtrude ? 0 : totalExtRed <= 0.65 ? 1 : 2;
    const minBlowsForHex = (part.headShape === 'hex' && (dieHeadBoreD / dWire > 1.38 || part.flangeD > 0)) ? 2 : 1;
    const headBlows = Math.max(minBlowsForHex, upsetRatio <= 2.3 ? 1 : upsetRatio <= 4.5 ? 2 : 3), stations = 1 + extPasses + headBlows, press = { friction: part.friction, pressType: 'mechanical', capacityKN: part.maxPressKN, strokeMm: 75, spm: 95 };
    const red = 1 - Math.pow(Math.min(1, hEnd / lHead), 1 / headBlows), plan = [];      // the same strain in every blow
    for (let k = 1; k <= extPasses; k++) plan.push({ ...press, name: `Forward Extrude ${k}`, mode: 'extrude', kind: 'extrude', dExit: dWire * Math.pow(part.shankD / dWire, k / extPasses), pushFrac: 1 });      // the shank alone rubs in the die, the head end stands outside
    for (let k = 1; k <= headBlows; k++) plan.push({ ...press, name: k === headBlows ? (part.headShape === 'hex' ? 'Finish Hex Heading' : 'Finish Heading') : (part.headShape === 'hex' && k === headBlows - 1 ? 'Button Preform (Hex)' : `Preform Cone ${k}`), mode: k === headBlows ? 'heading' : 'upset', kind: k === headBlows ? 'finish' : 'preform', reduction: red });
    const project = { name: `${part.name} (proposal)`, template: headBlows >= 2 ? 'twoBlow' : 'heading', d0: dWire, l0: lBlank, heldMm: lShank, matKey: part.matKey, tempC: part.tempC, tooling: [], stages: plan };
    const sum = FS.calcMultiStage(project), stages = [{ station: 1, name: 'Cutoff Blank', kind: 'cutoff', d: +dWire.toFixed(2), h: +lBlank.toFixed(2), segs: [{ d: dWire, l: lBlank }], forceKN: 0, pressureMPa: 0 }];
    sum.stages.forEach((q, i) => stages.push({ station: i + 2, name: q.name, kind: plan[i].kind, d: +q.outD.toFixed(2), h: +q.outH.toFixed(2), segs: q.segs, reductionPct: +q.areaRedPct.toFixed(1), forceKN: +q.peakForceKN.toFixed(1), pressureMPa: +q.diePressureMPa.toFixed(1) }));
    const hexFill = part.headShape === 'hex' ? analyzeHexFill(part, dWire, sum.stages[sum.stages.length - 1].diePressureMPa, headBlows) : null;
    const peakForceKN = Math.max(...sum.stages.map((q) => q.peakForceKN)) * (hexFill ? 1 : 1), peakPressureMPa = Math.max(...sum.stages.map((q) => q.diePressureMPa), hexFill ? hexFill.cornerFillPressureMPa : 0), strain = Math.max(...sum.stages.map((q) => q.maxStrain)), utilPct = (peakForceKN / part.maxPressKN) * 100;

    /* the die that is worked hardest: the container of the first extrusion, or the head cavity. The mean punch pressure is
     * taken as pressure on the wall, which is the upper limit */
    const dies = [[dieHeadBoreD / 2, sum.stages[sum.stages.length - 1].avgPressureMPa * (hexFill ? hexFill.cornerFactor : 1)], ...(extPasses ? [[dWire / 2, sum.stages[0].avgPressureMPa]] : [])].map(([q, pr]) => optimizeShrinkFit(q, pr)), shrink = dies.reduce((m, q) => (q.safetyRing < m.safetyRing ? q : m));
    const punchClearanceMm = +clamp(dWire * 0.004, 0.02, 0.12).toFixed(3), ejectorPinD = +clamp(Math.min(part.shankD, dWire) * 0.55, 2, 40).toFixed(1), ejectorStrokeMm = +clamp(part.shankL * 0.85, 6, 150).toFixed(1);

    const violations = [];
    if (utilPct > 100) violations.push(`Press overload (${utilPct.toFixed(0)}%)`);
    if (totalExtRed > 0.85) violations.push(`Extrusion reduction ${(totalExtRed * 100).toFixed(0)}% > 85%`);
    if (upsetRatio > 6.5) violations.push(`Upset ratio ${upsetRatio.toFixed(2)} > 6.5`);
    if (red > 0.85) violations.push(`Height reduction ${(red * 100).toFixed(0)}% in one blow > 85%`);
    if (hEnd > lHead) violations.push('The wire is thicker than the head');
    if (shrink.status === 'RISK') violations.push(shrink.netBoreHoopMPa > 300 ? `Tension of ${shrink.netBoreHoopMPa.toFixed(0)} MPa in the carbide insert` : `Shrink ring: safety ${shrink.safetyRing} < 1.1`);
    const matCost = (massG / 1000) * (mat.costKg || 1.15), score = violations.length * 10000 + stations * 120 + (utilPct > 85 ? (utilPct - 85) * 25 + 119 : utilPct * 1.4) + peakPressureMPa * 0.08 + upsetRatio * 18 + (shrink.status === 'WARN' ? 120 : 0) + (totalExtRed > 0.65 ? 150 : 0) + matCost * 20;      // two extrusions in a row: often annealed in between, so a second blow comes first
    const status = violations.length ? 'RISK' : (utilPct > 85 || shrink.status === 'WARN' || part.symmetryScore < 0.75) ? 'WARN' : 'PASS';
    return {
      dWire, lBlank: +lBlank.toFixed(2), massG: +massG.toFixed(2), matCost: +matCost.toFixed(4), upsetRatio: +upsetRatio.toFixed(2), extPasses, totalExtRedPct: +(totalExtRed * 100).toFixed(1), headBlows, stations,
      peakForceKN: +peakForceKN.toFixed(1), peakPressureMPa: +peakPressureMPa.toFixed(0), utilPct: +utilPct.toFixed(1), cumStrain: +strain.toFixed(3), stages, hexFill, finish: sum.stages[sum.stages.length - 1].params,
      project: { ...project, moldFit: { interferenceMm: shrink.interferenceMm, clearanceMm: punchClearanceMm, ejectorStrokeMm, cavityDepthMm: +(headH + 4).toFixed(1) } },
      tooling: { ...shrink, punchClearanceMm, ejectorPinD, ejectorStrokeMm, cavityDepthMm: +(headH + 4).toFixed(1) },
      violations, status, score: +score.toFixed(1),
    };
  }

  /* Main optimizer: sweeps standard wire diameters and puts the best score first */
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
    const note = getFS().matNote(part.matKey); if (note) warnings.push(note);

    return {
      part,
      volumes: vols,
      material: { key: mat.key, name: mat.name, K: mat.K, n: mat.n, rho: mat.density },
      best,
      candidates: candidates.slice(0, 8),
      feasibleCount,
      warnings,
      disclaimer: 'A proposal by rules and formulas, not verified by a solver or a trial. Loads are for open flat dies: filling a closed cavity needs more. The ring of the die is taken with a yield strength of 1200 MPa. Check the critical stage with the solver and prove the tools with a trial.',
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
      ['Cadora PARTTOFORGE Report', res.disclaimer].map(cell).join(','),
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
    const hexHtml = res.best.hexFill
      ? `<h3>Hex Corner-Filling Notes (AC Ø${res.best.hexFill.acrossCornersMm} mm · ${esc(res.best.hexFill.cornerFillStatus)})</h3><ul>${res.best.hexFill.solutions.map((q) => `<li>${esc(q)}</li>`).join('')}</ul>`
      : '';
    return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(res.part.name)} — Forging Plan (proposal)</title>
<style>body{font-family:system-ui,Segoe UI,Arial,sans-serif;color:#111;background:#fff;margin:28px;line-height:1.4;}
table{width:100%;border-collapse:collapse;margin:12px 0;font-size:12px;}th,td{border:1px solid #cbd5e1;padding:6px 8px;text-align:left;}th{background:#f1f5f9;}
.note{background:#fffbeb;border:1px solid #f59e0b;padding:8px 10px;border-radius:4px;font-size:12px;margin:10px 0;}</style></head><body>
<h1>${esc(res.part.name)} — Forging Plan (proposal)</h1>
<p>Material: <b>${esc(res.material.name)}</b> · Wire with the best score: <b>Ø${res.best.dWire} × ${res.best.lBlank} mm</b> (${res.best.massG} g) · Stations: <b>${res.best.stations}</b> · Tooling: WC-Co ID Ø${res.best.tooling.insertID}/OD Ø${res.best.tooling.insertOD} + H13 Ring Ø${res.best.tooling.ringOD}, Interf. <b>${res.best.tooling.interferenceMm} mm</b></p>
<div class="note"><b>Disclaimer:</b> ${esc(res.disclaimer)}</div>
<h3>Stations</h3><ul>${stages}</ul>${hexHtml}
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
    const stages = res.best.stages, colW = w / Math.max(1, stages.length);
    const scale = Math.min((colW - 26) / Math.max(10, ...stages.flatMap((q) => q.segs.map((g) => g.d))), (h - 62) / Math.max(10, ...stages.map((q) => q.segs.reduce((m, g) => m + g.l, 0))));
    stages.forEach((s, i) => {
      const cx = colW * (i + 0.5); let y = 22;
      ctx.fillStyle = s.kind === 'cutoff' ? '#38bdf8' : s.kind === 'extrude' ? '#f59e0b' : s.kind === 'preform' ? '#a855f7' : '#22c55e';
      ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1.2;
      for (const g of s.segs) { const bw = Math.max(3, g.d * scale), bh = Math.max(2, g.l * scale); ctx.fillRect(cx - bw / 2, y, bw, bh); ctx.strokeRect(cx - bw / 2, y, bw, bh); y += bh; }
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
    const layer = w.doc.currentLayer || '0', add = [];
    let x = 0;
    for (const s of lastRes.best.stages) {
      let y = 0; const wide = Math.max(...s.segs.map((g) => g.d));
      for (const g of s.segs) { const a = x - g.d / 2, b = x + g.d / 2; add.push({ type: 'polyline', layer, closed: true, pts: [{ x: a, y }, { x: b, y }, { x: b, y: y - g.l }, { x: a, y: y - g.l }] }); y -= g.l; }
      add.push({ type: 'text', layer, x: x - wide / 2, y: 6, h: 2.5, rot: 0, text: `${s.station}: ${s.name}` }, { type: 'text', layer, x: x - wide / 2, y: 2, h: 2.5, rot: 0, text: s.segs.map((g) => `%%c${g.d.toFixed(1)}x${g.l.toFixed(1)}`).join(' + ') });
      x += Math.max(wide, 45) + 25;
    }
    w.recordChange(() => { for (const e of add) w.api.add(e); });      // one step for undo
    if (w.log) w.log(`Drew ${lastRes.best.stages.length} optimized forging stages in 2D.`);
  }

  function render() {
    if (!modal) return;
    const fm = getFM();
    const matKeys = fm.billetKeys();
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
        if (parsed) { part = { ...part, ...parsed, matKey: part.matKey, maxPressKN: part.maxPressKN, friction: part.friction, processMode: part.processMode, tempC: part.tempC, reviewNote: `Only the outer size ${infos[0].size.map((q) => q.toFixed(1)).join(' × ')} was read${infos.length > 1 ? ' (first solid)' : ''}: head and shank are guesses, correct them. ${parsed.reviewNote}`.trim() }; render(); }
      } }, '↓ Import 3D Solid'),
      el('label', {}, ['Material ', el('select', { onchange: (e) => { part.matKey = e.target.value; render(); } },
        matKeys.map((k) => el('option', { value: k, selected: part.matKey === k }, fm.DB[k].name)))]),
      el('label', {}, ['Head ', el('select', { onchange: (e) => { part.headShape = e.target.value; render(); } },
        [['round', 'Round / Cylinder'], ['hex', 'Hexagon (AF)']].map(([v, l]) => el('option', { value: v, selected: part.headShape === v }, l)))]),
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
      `Best score of ${lastRes.candidates.length} (${b.status}): wire Ø${b.dWire} × ${b.lBlank} mm (${b.massG} g) · ${b.stations} station(s) (${b.extPasses} ext + ${b.headBlows} head) · Peak ${b.peakForceKN} kN (${b.utilPct}%) · Upset ${b.upsetRatio} · Ring SF ${b.tooling.safetyRing}`));

    const cv = el('canvas', { id: 'ptfCv', width: 640, height: 145, class: 'fs-cv', style: 'margin-bottom:8px;' });
    body.appendChild(cv);

    body.appendChild(el('div', { class: 'fs-card', style: 'margin-bottom:8px;cursor:default;' }, [
      el('div', { class: 'fs-card-t' }, 'Start values for the die: carbide insert in a steel ring'),
      el('div', { class: 'fs-card-d' }, `Insert ID Ø${b.tooling.insertID} mm / OD Ø${b.tooling.insertOD} mm · Shrink Ring OD Ø${b.tooling.ringOD} mm · Interference δ = ${b.tooling.interferenceMm} mm (P_fit ${b.tooling.pContactMPa} MPa, bore under ${b.tooling.borePressureMPa} MPa: hoop ${b.tooling.netBoreHoopMPa} MPa, ring safety ${b.tooling.safetyRing}) · Punch clearance ${b.tooling.punchClearanceMm} mm · Ejector Ø${b.tooling.ejectorPinD} × ${b.tooling.ejectorStrokeMm} mm stroke${b.headBlows > 1 ? ' · Preform cone: 8 to 12° is usual (not calculated)' : ''}`),
    ]));
    if (b.hexFill) {
      body.appendChild(el('div', { class: 'fs-card', style: 'margin-bottom:8px;cursor:default;' }, [
        el('div', { class: 'fs-card-t' }, `Hex Corner-Filling Solutions (AF ${b.hexFill.af} → AC Ø${b.hexFill.acrossCornersMm} mm · ${b.hexFill.cornerFillStatus})`),
        el('div', { class: 'fs-card-d' }, `Preform button Ø${b.hexFill.recommendedPreformD} mm · Corner flow ${b.hexFill.radialTravelMm} mm · Est. corner pressure ${b.hexFill.cornerFillPressureMPa} MPa (${b.hexFill.cornerFactor}× flat) · Min fillet R${b.hexFill.cornerFilletMinMm} mm · Vent hole Ø${b.hexFill.ventHoleMm} mm`),
        el('ul', { class: 'fs-checks', style: 'margin:4px 0 0;' }, b.hexFill.solutions.map((txt) => el('li', {}, txt))),
      ]));
    }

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
          W().doc.formingProject = window.FormingStudio.sanitizeProject(b.project);
          window.FormingStudio.openModal('view2d');
        }
      } }, 'Open in FORMINGSTUDIO'),
      el('button', { title: b.finish.reduction > getFD().MAX_AXISYM_REDUCTION ? 'The 2D solver model was checked up to 75% height reduction' : 'The finishing blow between flat dies', disabled: b.finish.reduction > getFD().MAX_AXISYM_REDUCTION, onclick: () => downloadFile('cadora-finish-heading.inp', getFD().buildAxisymDeck(b.finish), 'text/plain') }, 'Export finishing blow .inp'),
      el('button', { onclick: () => downloadFile('cadora-forge-opt.csv', reportCSV(lastRes), 'text/csv;charset=utf-8') }, 'Export CSV'),
      el('button', { onclick: () => downloadFile('cadora-forge-opt.html', reportHTML(lastRes), 'text/html;charset=utf-8') }, 'Export HTML'),
    ]));

    setTimeout(() => drawStageStrip(cv, lastRes), 0);
  }

  function closeModal() { if (modal) { modal.remove(); modal = null; } }
  function openModal() {
    if (modal) { render(); return; }
    const hd = el('div', { class: 'fs-hd' }, [
      el('span', {}, 'Cadora PARTTOFORGE — Blank, Blows & Die Proposal'),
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
    api.log('PARTTOFORGE: proposes wire Ø, blank length, blows and the shrink-fit die for a headed part.');
  }
  if (typeof Commands !== 'undefined') {
    Commands.defs.PARTTOFORGE = [PARTTOFORGE, 'Proposes wire diameter, cut length, blows and the shrink-fit die for a finished headed part'];
    Object.assign(Commands.aliases, { AUTOFORGE: 'PARTTOFORGE', FORGEOPT: 'PARTTOFORGE', BLANKOPT: 'PARTTOFORGE' });
  }

  return { DEFAULT_PART, STD_WIRES, sanitizePart, partVolumes, analyzeHexFill, optimizeShrinkFit, optimizeForging, analyzeSolidInfo, reportCSV, reportHTML, openModal, closeModal };
})();

if (typeof module !== 'undefined') module.exports = PartToForge;
if (typeof window !== 'undefined') window.PartToForge = PartToForge;
