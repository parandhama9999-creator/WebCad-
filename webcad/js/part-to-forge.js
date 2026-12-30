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

  function getTS() {
    if (typeof ThreadStd !== 'undefined') return ThreadStd;
    try { if (typeof require !== 'undefined') return require('./threads.js').ThreadStd; } catch (e) { /* ignore */ }
    return null;
  }
  const getFT = () => { if (typeof window !== 'undefined' && window.ForgeTools) return window.ForgeTools; try { if (typeof require !== 'undefined') return require('./forge-tools.js'); } catch (e) { /* ignore */ } return null; };

  /* Diameter to roll a thread from: near the largest pitch diameter that is allowed (metric position g, grade 6), a quarter of the
   * tolerance below it. Rolling moves metal from the root to the crest, the pitch diameter stays about the same */
  function threadBlank(text) {
    const T = getTS(), t = T && String(text || '').trim() ? T.parse(String(text).trim()) : null; if (!t) return null;
    const d2 = T.dims(t).d2, es = (15 + 11 * t.P) / 1000, tol = (90 * Math.pow(t.P, 0.4) * Math.pow(t.d, 0.1)) / 1000;
    return { name: t.name, d: t.d, P: t.P, d2: +d2.toFixed(3), blank: +(d2 - es - tol / 4).toFixed(2) };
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
    const thread = String(r.thread || '').trim().slice(0, 24), tb = threadBlank(thread);
    const shankD = clamp(tb ? tb.blank : num(r.shankD, 12), 1, 250);      // a thread says from which diameter it is rolled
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
      flangeConeDeg: flangeD > headD ? clamp(num(r.flangeConeDeg, 0), 0, 45) : 0,
      thread,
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

  /* the cone on top of the flange, only what lies outside the head: for every height the circle less the hexagon or round head */
  function coneOutside(p) {
    const F = p.flangeD / 2, h = p.headD / 2, n = 200; if (!(p.flangeConeDeg > 0) || F <= h) return 0;
    const area = (q) => { if (q <= h) return 0; if (p.headShape !== 'hex') return Math.PI * (q * q - h * h); return q >= (2 * h) / Math.sqrt(3) ? Math.PI * q * q - 2 * Math.sqrt(3) * h * h : 6 * (q * q * Math.acos(h / q) - h * Math.sqrt(q * q - h * h)); };
    const t = Math.tan((p.flangeConeDeg * Math.PI) / 180), low = Math.max(h, F - p.headH / t); let v = 0; for (let i = 0; i < n; i++) v += area(low + ((F - low) * (i + 0.5)) / n); return (v * t * (F - low)) / n;
  }
  /* A cone that the finish punch can take: small end just over the wire, free length at most 1.75 diameters, wide end that still goes
   * into the head cavity. null when the wire is already too thick for it */
  function coneFor(part, dWire, lHead, vol) {
    const small = dWire * 1.03, limit = part.headD * 0.94, high = (D) => (12 * vol) / (Math.PI * (D * D + D * small + small * small)); if (limit <= small) return null;
    let D = small; while (D < limit && high(D) / ((D + small) / 2) > 1.75) D += 0.01; while (D < limit && high(D) > lHead * 0.92) D += 0.01;      // at least a small blow
    D = Math.min(D, limit); return high(D) < lHead * 0.98 ? { big: D, small, h: high(D) } : null;
  }

  function partVolumes(spec) {
    const p = sanitizePart(spec);
    const hexArea = (Math.sqrt(3) / 2) * p.headD * p.headD;
    const cylArea = Math.PI * (p.headD * 0.5) ** 2;
    const vHead = (p.headShape === 'hex' ? hexArea : cylArea) * p.headH;
    const vFlange = (p.flangeD > 0 ? Math.PI * (p.flangeD * 0.5) ** 2 * p.flangeH : 0) + coneOutside(p);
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
  function analyzeHexFill(part, dWire, flatPressureMPa, headBlows, preformD = 0) {
    const p = sanitizePart(part);
    const af = p.headD;
    const ac = +(af * 2 / Math.sqrt(3)).toFixed(2);
    const hHex = Math.max(0.5, p.headH);
    /* the preform has to go into the hexagon: never wider than 94 % across flats. preformD: the cone of this plan.
     * In one blow there is no preform, the wire itself has to go in */
    const single = headBlows < 2, widest = single ? af * 0.99 : af * 0.94, thickest = single ? widest : widest / 1.03, tooThick = dWire >= thickest, recommendedPreformD = +(single && !tooThick ? dWire : Math.min(preformD || widest, widest)).toFixed(2);
    const radialTravelMm = Math.max(0, (ac - recommendedPreformD) * 0.5);
    const cornerFilletMinMm = +clamp(af * 0.04, 0.35, 2.5).toFixed(2);
    const ventHoleMm = +clamp(af * 0.08, 0.8, 2.0).toFixed(1);
    /* Constrained lateral corner flow adds hydrostatic resistance (~15–45% above flat die pressure) */
    const cornerFactor = +(1 + clamp(0.18 + (0.28 * radialTravelMm) / hHex + p.friction * 0.6, 0.15, 0.65)).toFixed(2);
    const cornerFillPressureMPa = +(Math.max(10, num(flatPressureMPa, 0)) * cornerFactor).toFixed(0);
    const extraVolVsCylPct = +(((Math.sqrt(3) / 2) / (Math.PI / 4) - 1) * 100).toFixed(1);
    const needsButtonPreform = headBlows < 2 && (ac / Math.max(1, dWire) > 1.38 || p.flangeD > 0);
    let cornerFillStatus = 'GOOD';
    if (tooThick) cornerFillStatus = 'WIRE_TOO_THICK';
    else if (cornerFillPressureMPa > 2400) cornerFillStatus = 'HIGH_CORNER_PRESSURE';
    else if (needsButtonPreform || ac / Math.max(1, dWire) > 1.5) cornerFillStatus = 'PREFORM_NEEDED';
    const solutions = tooThick ? [
      `The wire Ø${+dWire.toFixed(2)} does not go into the hexagon${single ? '' : `: a preform may be at most Ø${recommendedPreformD} mm wide`}. It must be thinner than Ø${thickest.toFixed(2)} mm.`,
      p.shankD >= thickest ? `The shank Ø${p.shankD} is too thick for a head of ${af} mm across flats: check the shank diameter and the head size.` : 'Take a thinner wire from the list.',
    ] : [
      `Size carbide insert bore for AC Ø${ac} mm (not AF Ø${af} mm) and add ${extraVolVsCylPct}% hex corner volume to blank.`,
      single ? `One blow, no preform: the wire Ø${recommendedPreformD} goes straight into the hexagon; corners need ${radialTravelMm.toFixed(2)} mm radial flow.` : `Form a cone preform Ø${recommendedPreformD} mm wide at the die (at most Ø${widest.toFixed(2)} goes into the hexagon); corners then need ${radialTravelMm.toFixed(2)} mm radial flow.`,
      `Keep hex corner fillet radius ≥ R${cornerFilletMinMm} mm (sharp corners trap air and overload edges).`,
      `Drill ${ventHoleMm} mm vent hole(s) in upper hex punch to bleed trapped air/lube out of corners.`,
    ];
    if (!tooThick && cornerFillPressureMPa > 2200) {
      solutions.push(`High corner pressure (${cornerFillPressureMPa} MPa): use double shrink ring, oxalate/MoS2 coating, or warm heading.`);
    }
    return {
      af, acrossCornersMm: ac, recommendedPreformD, radialTravelMm: +radialTravelMm.toFixed(2),
      cornerFilletMinMm, ventHoleMm, cornerFactor, cornerFillPressureMPa, extraVolVsCylPct,
      needsButtonPreform, tooThick, cornerFillStatus, solutions,
    };
  }

  const matProps = (matKey) => getFM().flowRow(matKey);

  /* Carbide insert in a steel ring (outer diameters 2.4 and 4.8 times the bore, as the Forming Studio checks it): interference from Lame's
   * formulas for both parts. The pressure in the bore stretches the insert against the ring as well. interferenceMm is measured on the RADIUS
   * (as in Lame's formula and in the Forming Studio), interferenceDiaMm is the difference of the two diameters. leastR: the insert is
   * at least this big */
  function optimizeShrinkFit(boreR, borePressureMPa, leastR = 0) {
    const fp = getFP(), rIn = Math.max(1, boreR), rInt = +Math.max(rIn * 2.4, leastR).toFixed(2), rOut = +(rInt * 2).toFixed(2), a = rIn * rIn, c = rInt * rInt, o = rOut * rOut;
    const E1 = 540000, E2 = 210000, k1 = ((c + a) / (c - a) - 0.22) / E1, k2 = ((o + c) / (o - c) + 0.30) / E2, pWork = (2 * borePressureMPa * a) / ((c - a) * E1 * (k1 + k2));
    let best = null;
    for (let i = 1; i <= 60; i++) {
      const interf = +(rInt * 0.0002 * i).toFixed(4), sf = fp.lameShrinkFit({ rInner: rIn, rInterface: rInt, rOuter: rOut, interferenceMm: interf, E1, E2, nu1: 0.22, nu2: 0.30 });
      const pAll = sf.pContactMPa + pWork, bore = (borePressureMPa * (c + a)) / (c - a) - (pAll * 2 * c) / (c - a), ring = (pAll * (o + c)) / (o - c), safety = 1200 / Math.max(1, ring), ringOk = safety >= 1.35, boreOk = bore <= 0;
      const penalty = (ringOk ? 0 : 1000 * (1.35 - safety) + 1000) + (boreOk ? 0 : 200 + bore) + interf / rInt;      // the smallest interference that keeps the bore in compression
      if (!best || penalty < best.penalty) best = { insertID: +(rIn * 2).toFixed(2), insertOD: +(rInt * 2).toFixed(2), ringOD: +(rOut * 2).toFixed(2), interferenceMm: +interf.toFixed(3), interferenceDiaMm: +(2 * +interf.toFixed(3)).toFixed(3), pContactMPa: +sf.pContactMPa.toFixed(1), hoopInnerPrestressMPa: +sf.hoopInnerMPa.toFixed(1), borePressureMPa: +borePressureMPa.toFixed(0), netBoreHoopMPa: +bore.toFixed(1), hoopRingMPa: +ring.toFixed(1), safetyRing: +safety.toFixed(2), status: ringOk && boreOk ? 'SAFE' : safety >= 1.1 && bore <= 300 ? 'WARN' : 'RISK', penalty };      // carbide breaks under tension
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
    /* heights after every blow: the last preform is a cone that goes into the finish punch; without room for one the strain is shared evenly */
    const headVol = vols.vGross - vols.vShank, coneEnd = headBlows > 1 ? coneFor(part, dWire, lHead, headVol) : null, highs = [lHead];
    for (let k = 1; k < headBlows; k++) highs.push(coneEnd ? lHead * Math.pow(coneEnd.h / lHead, k / (headBlows - 1)) : lHead * Math.pow(Math.min(1, hEnd / lHead), k / headBlows)); highs.push(Math.min(hEnd, highs[highs.length - 1]));
    const reds = highs.slice(1).map((h, k) => 1 - h / highs[k]), red = Math.max(...reds), plan = [];
    const coneAt = (h) => { const small = dWire * 1.03, q = (12 * headVol) / (Math.PI * h) - small * small; return { big: +((-small + Math.sqrt(small * small + 4 * q)) / 2).toFixed(2), small: +small.toFixed(2), h: +h.toFixed(2) }; };
    for (let k = 1; k <= extPasses; k++) plan.push({ ...press, name: `Forward Extrude ${k}`, mode: 'extrude', kind: 'extrude', dExit: dWire * Math.pow(part.shankD / dWire, k / extPasses), pushFrac: 1 });      // the shank alone rubs in the die, the head end stands outside
    for (let k = 1; k <= headBlows; k++) plan.push({ ...press, name: k === headBlows ? (part.headShape === 'hex' ? 'Finish Hex Heading' : 'Finish Heading') : (part.headShape === 'hex' && k === headBlows - 1 ? 'Button Preform (Hex)' : `Preform Cone ${k}`), mode: k === headBlows ? 'heading' : 'upset', kind: k === headBlows ? 'finish' : 'preform', reduction: reds[k - 1], cone: k < headBlows && coneEnd ? coneAt(highs[k]) : null });
    const project = { name: `${part.name} (proposal)`, template: headBlows >= 2 ? 'twoBlow' : 'heading', d0: dWire, l0: lBlank, heldMm: lShank, matKey: part.matKey, tempC: part.tempC, tooling: [], stages: plan.map(({ cone, ...q }) => q) };
    const sum = FS.calcMultiStage(project), stages = [{ station: 1, name: 'Cutoff Blank', kind: 'cutoff', d: +dWire.toFixed(2), h: +lBlank.toFixed(2), segs: [{ d: dWire, l: lBlank }], forceKN: 0, pressureMPa: 0 }];
    sum.stages.forEach((q, i) => stages.push({ station: i + 2, name: q.name, kind: plan[i].kind, cone: plan[i].cone || null, d: +q.outD.toFixed(2), h: +q.outH.toFixed(2), segs: q.segs, reductionPct: +q.areaRedPct.toFixed(1), forceKN: +q.peakForceKN.toFixed(1), pressureMPa: +q.diePressureMPa.toFixed(1), meanMPa: +q.avgPressureMPa.toFixed(1) }));
    const hexFill = part.headShape === 'hex' ? analyzeHexFill(part, dWire, sum.stages[sum.stages.length - 1].diePressureMPa, headBlows, coneEnd ? coneEnd.big : 0) : null;
    const peakForceKN = Math.max(...sum.stages.map((q) => q.peakForceKN)) , peakPressureMPa = Math.max(...sum.stages.map((q) => q.diePressureMPa), hexFill ? hexFill.cornerFillPressureMPa : 0), strain = Math.max(...sum.stages.map((q) => q.maxStrain)), utilPct = (peakForceKN / part.maxPressKN) * 100;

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
    if (hexFill ? hexFill.tooThick : headBlows > 1 && part.headD * 0.94 <= dWire) violations.push('The wire is too thick to go into the finish punch');
    if (shrink.status === 'RISK') violations.push(shrink.netBoreHoopMPa > 300 ? `Tension of ${shrink.netBoreHoopMPa.toFixed(0)} MPa in the carbide insert` : `Shrink ring: safety ${shrink.safetyRing} < 1.1`);
    const matCost = (massG / 1000) * (mat.costKg || 1.15), score = violations.length * 10000 + stations * 120 + (utilPct > 85 ? (utilPct - 85) * 25 + 119 : utilPct * 1.4) + peakPressureMPa * 0.08 + upsetRatio * 18 + (shrink.status === 'WARN' ? 120 : 0) + (totalExtRed > 0.65 ? 150 : 0) + matCost * 20;      // two extrusions in a row: often annealed in between, so a second blow comes first
    const status = violations.length ? 'RISK' : (utilPct > 85 || shrink.status === 'WARN' || part.symmetryScore < 0.75) ? 'WARN' : 'PASS';
    return {
      dWire, lBlank: +lBlank.toFixed(2), massG: +massG.toFixed(2), matCost: +matCost.toFixed(4), upsetRatio: +upsetRatio.toFixed(2), extPasses, totalExtRedPct: +(totalExtRed * 100).toFixed(1), headBlows, stations,
      peakForceKN: +peakForceKN.toFixed(1), peakPressureMPa: +peakPressureMPa.toFixed(0), utilPct: +utilPct.toFixed(1), cumStrain: +strain.toFixed(3), stages, hexFill, headVol, finish: sum.stages[sum.stages.length - 1].params,
      project: { ...project, moldFit: { interferenceMm: shrink.interferenceMm, clearanceMm: punchClearanceMm, ejectorStrokeMm, cavityDepthMm: +(headH + 4).toFixed(1) } },
      tooling: { ...shrink, punchClearanceMm, ejectorPinD, ejectorStrokeMm, cavityDepthMm: +(headH + 4).toFixed(1) },
      violations, status, score: +score.toFixed(1),
    };
  }

  /* the result with another wire of the list instead of the best score */
  const withWire = (res, d) => { const c = d && res.candidates.find((q) => q.dWire === d); return c && c !== res.best ? { ...res, best: c, chosen: true } : res; };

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
    const tb = threadBlank(part.thread); if (tb) warnings.push(`${tb.name}: the shank is taken as Ø${tb.blank}, the diameter to roll the thread from (pitch diameter ${tb.d2}, metric tolerance 6g, without plating). A plain shank above the thread is not in the plan.`); else if (part.thread) warnings.push(`The thread "${part.thread}" was not understood: write for example M8, M8x1 or 1/4-20 UNC.`);
    const note = getFS().matNote(part.matKey); if (note) warnings.push(note);

    return {
      part,
      volumes: vols,
      material: { key: mat.key, name: mat.name, K: mat.K, n: mat.n, rho: mat.density },
      best,
      candidates: candidates.slice(0, 8),
      feasibleCount,
      warnings,
      disclaimer: 'A proposal by rules and formulas, not verified by a solver or a trial. Loads are for open flat dies: filling a closed cavity needs more. Radii, angles and gaps of the tools are usual start values. The ring of the die is taken with a yield strength of 1200 MPa. Check the critical stage with the solver and prove the tools with a trial.',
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

  const sizeOf = (s) => (s.cone ? `Ø${s.cone.big}/${s.cone.small} × ${s.cone.h} mm cone` : `Ø${s.d} × ${s.h} mm`);
  function reportCSV(res) {
    const cell = (v) => { const s = String(v == null ? '' : v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const lines = [
      ['Cadora PARTTOFORGE Report', res.disclaimer].map(cell).join(','),
      ['Part', res.part.name, 'Material', res.material.name, 'Gross Vol (mm3)', res.volumes.vGross.toFixed(1), 'Best Wire (mm)', res.best.dWire, 'Blank l0 (mm)', res.best.lBlank, 'Mass (g)', res.best.massG, 'Stations', res.best.stations, 'Status', res.best.status].map(cell).join(','),
      '',
      ['Rank', 'Wire d (mm)', 'Blank l0 (mm)', 'Mass (g)', 'Stations', 'Ext Passes', 'Head Blows', 'Upset Ratio', 'Peak Load (kN)', 'Press %', 'Die SF', 'Interference on radius (mm)', 'Interference on diameter (mm)', 'Status', 'Score', 'Violations'].map(cell).join(','),
    ];
    res.candidates.forEach((c, i) => {
      lines.push([i + 1, c.dWire, c.lBlank, c.massG, c.stations, c.extPasses, c.headBlows, c.upsetRatio, c.peakForceKN, c.utilPct, c.tooling.safetyRing, c.tooling.interferenceMm, c.tooling.interferenceDiaMm, c.status, c.score, c.violations.join('; ')].map(cell).join(','));
    });
    lines.push('', ['Station', 'Name', 'Head', 'Load (kN)', 'Mean pressure (MPa)'].map(cell).join(','), ...res.best.stages.map((s) => [s.station, s.name, sizeOf(s), s.forceKN, s.pressureMPa].map(cell).join(',')));
    if (getFT()) lines.push('', 'Tools', ...getFT().tools(res).map((t) => cell(getFT().words(t))));
    return lines.join('\r\n');
  }

  function reportHTML(res, sim) {
    const FT = getFT(), toolRows = FT ? FT.tools(res).map((t) => `<li>${esc(FT.words(t))}</li>`).join('') : '';
    const simHtml = sim && FT && sim.key === FT.keyOf(res) ? `<h3>Head pressed step by step (solver: ${esc(sim.solver)}, ${esc(sim.mesh)} mesh)</h3><ul>${FT.told(sim, FT.headJob(res)).map((q) => `<li>${esc(q)}</li>`).join('')}</ul>` : '';
    const rows = res.candidates.map((c, i) => `
      <tr${c === res.best ? ' style="background:#e0f2fe;font-weight:600;"' : ''}>
        <td>${i + 1}</td><td>Ø${c.dWire}</td><td>${c.lBlank} mm</td><td>${c.massG} g</td>
        <td>${c.stations}</td><td>${c.upsetRatio}</td><td>${c.peakForceKN} kN</td>
        <td>${c.utilPct}%</td><td>${c.tooling.safetyRing}</td><td>${esc(c.status)}</td><td>${c.score}</td>
      </tr>`).join('');
    const stages = res.best.stages.map((s) => `<li><b>Station ${s.station} — ${esc(s.name)}:</b> ${sizeOf(s)}${s.forceKN ? ` (${s.forceKN} kN, ${s.pressureMPa} MPa)` : ''}</li>`).join('');
    const hexHtml = res.best.hexFill
      ? `<h3>Hex Corner-Filling Notes (AC Ø${res.best.hexFill.acrossCornersMm} mm · ${esc(res.best.hexFill.cornerFillStatus.replace(/_/g, ' '))})</h3><ul>${res.best.hexFill.solutions.map((q) => `<li>${esc(q)}</li>`).join('')}</ul>`
      : '';
    return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(res.part.name)} — Forging Plan (proposal)</title>
<style>body{font-family:system-ui,Segoe UI,Arial,sans-serif;color:#111;background:#fff;margin:28px;line-height:1.4;}
table{width:100%;border-collapse:collapse;margin:12px 0;font-size:12px;}th,td{border:1px solid #cbd5e1;padding:6px 8px;text-align:left;}th{background:#f1f5f9;}
.note{background:#fffbeb;border:1px solid #f59e0b;padding:8px 10px;border-radius:4px;font-size:12px;margin:10px 0;}</style></head><body>
<h1>${esc(res.part.name)} — Forging Plan (proposal)</h1>
<p>Material: <b>${esc(res.material.name)}</b> · ${res.chosen ? 'Chosen wire' : 'Wire with the best score'}: <b>Ø${res.best.dWire} × ${res.best.lBlank} mm</b> (${res.best.massG} g) · Stations: <b>${res.best.stations}</b> · Tooling: WC-Co ID Ø${res.best.tooling.insertID}/OD Ø${res.best.tooling.insertOD} + H13 Ring Ø${res.best.tooling.ringOD}, Interference <b>${res.best.tooling.interferenceMm} mm on the radius (${res.best.tooling.interferenceDiaMm} mm on the diameter)</b></p>
<div class="note"><b>Disclaimer:</b> ${esc(res.disclaimer)}</div>
<h3>Stations</h3><ul>${stages}</ul><h3>Tools</h3><ul>${toolRows}</ul>${simHtml}${hexHtml}
<h3>Ranked Candidates</h3><table><thead><tr><th>#</th><th>Wire</th><th>Blank l₀</th><th>Mass</th><th>Stations</th><th>Upset</th><th>Peak Load</th><th>Press %</th><th>Ring SF</th><th>Status</th><th>Score</th></tr></thead><tbody>${rows}</tbody></table>
<footer style="margin-top:20px;border-top:1px solid #cbd5e1;padding-top:8px;font-size:11px;color:#475569;">Copyright (C) 2026 Parandama, trading as Parandama Systems. Generated offline by Cadora.</footer></body></html>`;
  }

  /* ================= Interactive White/Black Modal UI ================= */
  const W = () => (typeof window !== 'undefined' ? window.WebCAD : null);
  const V = () => (typeof window !== 'undefined' ? window.View3D : null);
  let modal = null;
  let part = sanitizePart(DEFAULT_PART);
  let lastRes = null, chosen = 0, sim = null, simNote = '', simMesh = 'coarse', simWith = 'own', run = null, look = {};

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
      for (const [n, g] of s.segs.entries()) { if (s.cone && !n) { const a = (s.cone.small * scale) / 2, q = (s.cone.big * scale) / 2, t = s.cone.h * scale; ctx.beginPath(); ctx.moveTo(cx - a, y); ctx.lineTo(cx + a, y); ctx.lineTo(cx + q, y + t); ctx.lineTo(cx - q, y + t); ctx.closePath(); ctx.fill(); ctx.stroke(); y += t; continue; } const bw = Math.max(3, g.d * scale), bh = Math.max(2, g.l * scale); ctx.fillRect(cx - bw / 2, y, bw, bh); ctx.strokeRect(cx - bw / 2, y, bw, bh); y += bh; }
      ctx.fillStyle = '#e2e8f0'; ctx.font = 'bold 10px system-ui'; ctx.textAlign = 'center';
      ctx.fillText(`St.${s.station}`, cx, 14);
      ctx.font = '9.5px system-ui'; ctx.fillStyle = '#cbd5e1';
      ctx.fillText(s.cone ? `Ø${s.cone.big}/${s.cone.small}×${s.cone.h}` : `Ø${s.d}×${s.h}`, cx, h - 14);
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
      s.segs.forEach((g, n) => { const c = s.cone && !n ? s.cone : { big: g.d, small: g.d, h: g.l }; add.push({ type: 'pline', layer, closed: true, pts: [{ x: x - c.small / 2, y }, { x: x + c.small / 2, y }, { x: x + c.big / 2, y: y - c.h }, { x: x - c.big / 2, y: y - c.h }] }); y -= c.h; });
      add.push({ type: 'text', layer, x: x - wide / 2, y: 6, h: 2.5, rot: 0, text: `${s.station}: ${s.name}` }, { type: 'text', layer, x: x - wide / 2, y: 2, h: 2.5, rot: 0, text: s.segs.map((g, n) => (s.cone && !n ? `%%c${s.cone.big}/${s.cone.small}x${s.cone.h}` : `%%c${g.d.toFixed(1)}x${g.l.toFixed(1)}`)).join(' + ') });
      x += Math.max(wide, 45) + 25;
    }
    w.recordChange(() => { for (const e of Ent.sized(add)) w.api.add(e); });      // one step for undo
    if (w.log) w.log(`Drew ${lastRes.best.stages.length} optimized forging stages in 2D.`);
  }

  function drawTools() {
    const w = W(), FT = getFT(); if (!w || !w.doc || !lastRes || !lastRes.best || !FT || typeof Ent === 'undefined') return;
    let low = 0; for (const e of w.doc.entities) { const b = Ent.bbox(e); if (b && Number.isFinite(b.y1)) low = Math.min(low, b.y1); }
    const list = FT.tools(lastRes), k = 1 / Ent.mm(), add = Ent.sized(FT.draw(list, 0, low / k - 60));
    w.recordChange(() => {
      const doc = w.doc, need = (n, c, lt) => { if (!w.api.layerExists(n)) w.api.allLayers().push({ ...w.newLayer(n, c), ...(lt ? { lt } : {}) }); }; need('INSERT', 4); need('RING', 8); need('CENTER', 1, 'CENTER'); need('DIMS', 3);
      if (!doc.dimStyles.FORGE) doc.dimStyles = { ...doc.dimStyles, FORGE: { ...(doc.dimStyles['ISO-25'] || doc.dimStyles.Standard), txt: 2.5 * k, asz: 2.5 * k, exo: 0.8 * k, exe: 1.25 * k, dec: k === 1 ? 2 : 4, scale: 1, lfac: 1, zsup: 'trail', anno: false } };
      for (const e of add) w.api.add(e);
    });
    if (w.log) w.log(`Drew ${list.length} tools with their sizes. They are start values by rules and formulas: check them before making a tool.`);
  }

  /* the head pressed with Cadora's own solver, or with CalculiX on the user's own computer to compare */
  const bridge = () => { const D = typeof window !== 'undefined' ? window.WebCADDesktop : null; return D && D.feaRunCcx ? D : null; };
  async function runHead() {
    const D = bridge(), FT = getFT(), res = lastRes, job = FT.headJob(res), own = simWith !== 'ccx' || !D; if (run || job.why) return;
    const me = run = { id: `ptf-${Date.now()}`, text: 'Starting...', stop: false, end: null }; sim = null; render();
    const solve = async (text) => { if (me.stop) throw new Error('cancelled'); const ask = (t, s) => D.feaRunCcx(me.id, t, s); return FT.answer(await (window.FeaSolve ? window.FeaSolve.ask(ask, text, 600) : ask(text, 600))); };
    try {
      const say = (q) => { me.text = `${q.blow}: ${(100 * q.way).toFixed(0)}% of the stroke${q.force ? `, ${q.force.toFixed(1)} kN` : ''}${q.failed ? ' (a step did not converge, trying a shorter one)' : ''}`; const n = modal && modal.querySelector('#ptfRun'); if (n) n.textContent = me.text; };
      if (own) { const a = FT.apart(job, simMesh, say); me.end = a.stop; sim = await a.result; } else sim = await FT.simulate(job, simMesh, solve, say);
      simNote = '';
    } catch (e) { simNote = me.stop ? 'The calculation was cancelled.' : `The calculation failed: ${e && e.message ? e.message : e}`; } finally { run = null; render(); }
  }
  /* 3D picture with all steps, and the load beside it; the step that is shown is marked in the load */
  function pictures(FT, job) {
    const s = sim, count = FT.steps(s).length, big = Math.min(2, Math.max(1, (typeof window !== 'undefined' && window.devicePixelRatio) || 1)), W = Math.round(420 * big), H = Math.round(330 * big), css = 'width:420px;height:330px;max-width:100%;border:1px solid #cbd5e1;border-radius:4px;'; if (look.of !== s) look = { of: s, step: count - 1, turn: 0.55, tilt: 0.45, open: true, zoom: 1 };
    const solid = el('canvas', { id: 'ptfSolid', width: W, height: H, title: 'Drag to turn, wheel to zoom', style: `${css}cursor:grab;touch-action:none;` }), load = el('canvas', { id: 'ptfLoad', width: W, height: H, style: css }), slide = el('input', { id: 'ptfStep', type: 'range', min: 0, max: count - 1, value: look.step, style: 'width:220px;', 'aria-label': 'Step of the blows' });
    let mouse = null, due = 0; const show = () => { if (due) return; due = requestAnimationFrame(() => { due = 0; FT.paint3D(solid, s, job, look); FT.paintLoad(load, s, { step: look.step, mouse }); }); };
    slide.addEventListener('input', () => { look.step = Number(slide.value); show(); });
    solid.addEventListener('pointerdown', (e) => { solid.setPointerCapture(e.pointerId); let x = e.clientX, y = e.clientY; const go = (m) => { look.turn += (m.clientX - x) * 0.01; look.tilt = Math.max(-1.4, Math.min(1.5, look.tilt + (m.clientY - y) * 0.01)); x = m.clientX; y = m.clientY; show(); }, off = () => { solid.removeEventListener('pointermove', go); }; solid.addEventListener('pointermove', go); solid.addEventListener('pointerup', off, { once: true }); solid.addEventListener('pointercancel', off, { once: true }); });
    solid.addEventListener('wheel', (e) => { e.preventDefault(); look.zoom = Math.max(0.5, Math.min(6, look.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15))); show(); }, { passive: false });
    load.addEventListener('pointermove', (e) => { const r = load.getBoundingClientRect(); mouse = ((e.clientX - r.left) * W) / r.width; show(); }); load.addEventListener('pointerleave', () => { mouse = null; show(); });
    const save = (cv, name) => cv.toBlob((b) => { if (b) downloadFile(name, b, 'image/png'); }); show();
    return [el('div', { class: 'fs-row', style: 'align-items:flex-start;gap:10px;' }, [solid, load]), el('div', { class: 'fs-row', style: 'margin:4px 0;' }, [el('label', {}, ['Step ', slide]), el('label', {}, [el('input', { id: 'ptfOpen', type: 'checkbox', checked: look.open, onchange: (e) => { look.open = e.target.checked; show(); } }), ' cut open']), el('button', { onclick: () => save(solid, 'cadora-head-3d.png') }, 'Save 3D picture'), el('button', { onclick: () => { mouse = null; FT.paintLoad(load, s, {}); save(load, 'cadora-head-load.png'); show(); } }, 'Save load graph'), el('button', { onclick: () => downloadFile('cadora-head-load.csv', FT.loadCSV(s), 'text/csv;charset=utf-8') }, 'Load as CSV')])];
  }
  function headCard(b) {
    const FT = getFT(), D = bridge(), job = FT.headJob(lastRes), shown = sim && sim.key === job.key, lines = [];
    if (job.why) lines.push(el('div', { class: 'fs-card-d' }, `Not possible for this plan: ${job.why}.`));
    else lines.push(el('div', { class: 'fs-row' }, [
      el('label', {}, ['Mesh ', el('select', { id: 'ptfMesh', disabled: Boolean(run), onchange: (e) => { simMesh = e.target.value; } }, [['coarse', 'Coarse'], ['medium', 'Medium (slower)']].map(([v, l]) => el('option', { value: v, selected: simMesh === v }, l)))]),
      D ? el('label', {}, ['Solver ', el('select', { id: 'ptfWith', disabled: Boolean(run), onchange: (e) => { simWith = e.target.value; } }, [['own', 'Cadora (built in)'], ['ccx', 'CalculiX (to compare)']].map(([v, l]) => el('option', { value: v, selected: simWith === v }, l)))]) : '',
      run ? el('button', { onclick: () => { run.stop = true; if (run.end) { run.end(); return; } try { Promise.resolve(D.feaCancel(run.id)).catch(() => {}); } catch (e) { /* already over */ } } }, 'Cancel') : el('button', { class: 'fs-pri', onclick: runHead }, 'Press the head'), el('span', { id: 'ptfRun' }, run ? run.text : ''),
    ]));
    if (simNote && !run) lines.push(el('div', { class: 'fs-banner risk', style: 'padding:4px 8px;' }, simNote));
    if (shown) { const cv = el('canvas', { id: 'ptfSim', width: 800, height: 300, class: 'fs-cv', style: 'margin:6px 0;max-width:100%;' }); lines.push(cv, ...pictures(FT, job), el('div', { class: `fs-banner ${sim.done ? 'warn' : 'risk'}`, style: 'padding:4px 8px;' }, sim.done ? 'Calculated, not proven by a trial.' : 'NOT COMPLETE: do not use this load.'), el('ul', { class: 'fs-checks', style: 'margin:4px 0 0;' }, FT.told(sim, job).map((q) => el('li', {}, q)))); setTimeout(() => FT.paint(cv, sim, job), 0); }
    return el('div', { class: 'fs-card', style: 'margin-bottom:8px;cursor:default;' }, [el('div', { class: 'fs-card-t' }, `Head pressed step by step: cone preform, then ${lastRes.part.headShape === 'hex' ? 'hexagon' : 'round head'}${lastRes.part.flangeD > lastRes.part.headD ? ' with flange' : ''} (3D)`), el('div', { class: 'fs-card-d' }, 'One twelfth of the head in stiff tools, cold. Nothing else has to be installed. The metal is taken as flowing without spring, so there is no springback. Folds, bending to one side and metal going into the shank are not seen.'), ...lines]);
  }

  function render() {
    if (!modal) return;
    const fm = getFM();
    const matKeys = fm.billetKeys();
    lastRes = withWire(optimizeForging(part), chosen); if (!lastRes.chosen) chosen = 0;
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
        const infos = V() && typeof V().solidInfos === 'function' ? V().solidInfos().map((q) => ({ ...q, size: q.size.map((v) => v * Ent.mm()) })) : [];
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
      numIn('Flange Ø ', 'flangeD'), numIn('Flange H ', 'flangeH'), numIn('Flange cone ° ', 'flangeConeDeg', '5'),
      el('label', { title: 'For example M8, M8x1 or 1/4-20 UNC. The shank then gets the diameter to roll the thread from.' }, ['Thread ', el('input', { id: 'ptfThread', value: part.thread || '', placeholder: 'none', style: 'width:84px;', onchange: (e) => { part.thread = e.target.value; render(); } })]),
      threadBlank(part.thread) ? el('span', {}, `Shank Ø ${lastRes.part.shankD} (from the thread)`) : numIn('Shank Ø ', 'shankD'), numIn('Shank L ', 'shankL'),
      numIn('Press kN ', 'maxPressKN', '50'), numIn('Friction μ ', 'friction', '0.01'),
    ]));

    for (const wmsg of lastRes.warnings) body.appendChild(el('div', { class: 'fs-banner risk', style: 'padding:4px 8px;' }, wmsg));

    body.appendChild(el('div', { class: `fs-banner ${b.status.toLowerCase()}` },
      `${lastRes.chosen ? 'Chosen wire, not the best score' : `Best score of ${lastRes.candidates.length}`} (${b.status}): wire Ø${b.dWire} × ${b.lBlank} mm (${b.massG} g) · ${b.stations} station(s) (${b.extPasses} ext + ${b.headBlows} head) · Peak ${b.peakForceKN} kN (${b.utilPct}%) · Upset ${b.upsetRatio} · Ring SF ${b.tooling.safetyRing}`));

    const cv = el('canvas', { id: 'ptfCv', width: 640, height: 145, class: 'fs-cv', style: 'margin-bottom:8px;' });
    body.appendChild(cv);

    body.appendChild(el('div', { class: 'fs-card', style: 'margin-bottom:8px;cursor:default;' }, [
      el('div', { class: 'fs-card-t' }, 'Start values for the die: carbide insert in a steel ring'),
      el('div', { class: 'fs-card-d' }, `Insert ID Ø${b.tooling.insertID} mm / OD Ø${b.tooling.insertOD} mm · Shrink Ring OD Ø${b.tooling.ringOD} mm · Interference ${b.tooling.interferenceMm} mm on the radius = ${b.tooling.interferenceDiaMm} mm on the diameter (P_fit ${b.tooling.pContactMPa} MPa, bore under ${b.tooling.borePressureMPa} MPa: hoop ${b.tooling.netBoreHoopMPa} MPa, ring safety ${b.tooling.safetyRing}) · Punch clearance ${b.tooling.punchClearanceMm} mm · Ejector Ø${b.tooling.ejectorPinD} × ${b.tooling.ejectorStrokeMm} mm stroke`),
    ]));
    if (getFT()) {
      body.appendChild(el('div', { class: 'fs-card', style: 'margin-bottom:8px;cursor:default;' }, [el('div', { class: 'fs-card-t' }, 'Tools of every station (start values)'), el('ul', { class: 'fs-checks', style: 'margin:4px 0 0;' }, getFT().tools(lastRes).map((t) => el('li', {}, getFT().words(t))))]));
      body.appendChild(headCard(b));
    }
    if (b.hexFill) {
      body.appendChild(el('div', { class: 'fs-card', style: 'margin-bottom:8px;cursor:default;' }, [
        el('div', { class: 'fs-card-t' }, `Hex Corner-Filling ${b.hexFill.tooThick ? 'not possible' : 'Solutions'} (AF ${b.hexFill.af} → AC Ø${b.hexFill.acrossCornersMm} mm · ${b.hexFill.cornerFillStatus.replace(/_/g, ' ')})`),
        b.hexFill.tooThick ? null : el('div', { class: 'fs-card-d' }, `${b.headBlows > 1 ? 'Preform' : 'Wire'} Ø${b.hexFill.recommendedPreformD} mm · Corner flow ${b.hexFill.radialTravelMm} mm · Est. corner pressure ${b.hexFill.cornerFillPressureMPa} MPa (${b.hexFill.cornerFactor}× flat) · Min fillet R${b.hexFill.cornerFilletMinMm} mm · Vent hole Ø${b.hexFill.ventHoleMm} mm`),
        el('ul', { class: 'fs-checks', style: 'margin:4px 0 0;' }, b.hexFill.solutions.map((txt) => el('li', {}, txt))),
      ]));
    }

    const rows = lastRes.candidates.slice(0, 6).map((c, i) => el('tr', { class: c === b ? 'on' : '', title: 'Click to use this wire', style: 'cursor:pointer;', onclick: () => { chosen = c.dWire; render(); } }, [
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
      el('button', { class: 'fs-pri', onclick: drawTools }, 'Draw Tools in 2D'),
      el('button', { class: 'fs-pri', onclick: () => {
        if (typeof window !== 'undefined' && window.FormingStudio && window.FormingStudio.openModal && W() && W().doc) {
          W().doc.formingProject = window.FormingStudio.sanitizeProject(b.project);
          window.FormingStudio.openModal('view2d');
        }
      } }, 'Open in FORMINGSTUDIO'),
      el('button', { title: b.finish.reduction > getFD().MAX_AXISYM_REDUCTION ? 'The 2D solver model was checked up to 75% height reduction' : 'The finishing blow between flat dies', disabled: b.finish.reduction > getFD().MAX_AXISYM_REDUCTION, onclick: () => downloadFile('cadora-finish-heading.inp', getFD().buildAxisymDeck(b.finish), 'text/plain') }, 'Export finishing blow .inp'),
      el('button', { onclick: () => downloadFile('cadora-forge-opt.csv', reportCSV(lastRes), 'text/csv;charset=utf-8') }, 'Export CSV'),
      el('button', { onclick: () => downloadFile('cadora-forge-opt.html', reportHTML(lastRes, sim), 'text/html;charset=utf-8') }, 'Export HTML'),
    ]));

    setTimeout(() => drawStageStrip(cv, lastRes), 0);
  }

  function closeModal() { if (run) { run.stop = true; const D = bridge(); if (run.end) run.end(); else if (D) Promise.resolve(D.feaCancel(run.id)).catch(() => {}); } if (modal) { modal.remove(); modal = null; } }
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

  return { DEFAULT_PART, STD_WIRES, threadBlank, coneFor, withWire, sanitizePart, partVolumes, analyzeHexFill, optimizeShrinkFit, optimizeForging, analyzeSolidInfo, reportCSV, reportHTML, openModal, closeModal };
})();

if (typeof module !== 'undefined') module.exports = PartToForge;
if (typeof window !== 'undefined') window.PartToForge = PartToForge;
