// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* FORMINGSTUDIO: Cadora Forming Studio (Tier 1 Analytical Cold-Forming Engine)
 *   - 7-page white-bg / black-text interactive dialog with Process Tree sidebar
 *   - Hollomon flow stress (sigma = K * eps^n), volume constancy, friction-corrected press load,
 *     work energy, die radial pressure estimate, upset ratio buckling check, slider-crank velocity
 *   - Dies / Punch / Mold assignment connected to active 3D solids (View3D.solidInfos)
 *   - Animated 2D axisymmetric forming viewport with jet heatmap & flow arrows
 *   - Launch bridge to ANIMATE / EXPLODEVIEW for 3D WebM video export
 *   - Offline CSV, standalone HTML & Print report export (zero DLLs / external deps)
 *   - Pure math helpers exported for Node unit tests (webcad/tests/forming-studio.test.js)
 *
 *   HONESTY NOTE: Tier 1 computes analytical engineering estimates, NOT full 3D nonlinear FEA. */
'use strict';

const FormingStudio = (() => {
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const num = (v, fb) => { const x = Number(v); return Number.isFinite(x) ? x : fb; };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));

  /* ================= Material Library =================
   * One list for the tables, the formulas and the solver: fea-materials.js. Room temperature.
   * Typical values: a mill certificate of the bar in hand is always better. */
  const Mats = typeof FeaMaterials !== 'undefined' ? FeaMaterials : require('./fea-materials.js');
  const MATERIALS = Object.fromEntries(Mats.billetKeys().map((k) => [k, Mats.flowRow(k)]));
  const MAT_KEYS = Object.keys(MATERIALS);
  /* the user's own material can come, change and go; it is saved with the study (ownMat) */
  Object.defineProperty(MATERIALS, 'OWN', { enumerable: false, get: () => (Mats.DB.OWN ? Mats.flowRow('OWN') : undefined) });
  const matKeys = () => (Mats.DB.OWN ? ['OWN', ...MAT_KEYS] : MAT_KEYS);
  const TOOLING_ROLES = ['Upper Punch', 'Lower Die Insert', 'Shrink Ring', 'Ejector Pin', 'Workpiece / Billet', 'Unassigned'];

  const TEMPLATES = {
    heading: {
      id: 'heading', title: 'Cold Heading (1-Blow)', desc: 'Single-stage bolt head upsetting with buckling & press-tonnage check.',
      d0: 10, l0: 22, matKey: 'C1018', tempC: 20,
      stages: [{ name: 'Blow 1 — Finish Head', mode: 'heading', reduction: 0.55, dExit: 10, friction: 0.10, pressType: 'mechanical', capacityKN: 800, strokeMm: 60, spm: 110 }],
    },
    twoBlow: {
      id: 'twoBlow', title: '2-Blow Cold Heading', desc: 'Coning pre-form + final hex/flange heading for long wire blanks.',
      d0: 10, l0: 36, matKey: 'C1018', tempC: 20,
      stages: [
        { name: 'Blow 1 — Coning Preform', mode: 'upset', reduction: 0.38, dExit: 10, friction: 0.10, pressType: 'mechanical', capacityKN: 900, strokeMm: 75, spm: 95 },
        { name: 'Blow 2 — Finish Heading', mode: 'heading', reduction: 0.58, dExit: 10, friction: 0.08, pressType: 'mechanical', capacityKN: 1200, strokeMm: 75, spm: 95 },
      ],
    },
    upset: {
      id: 'upset', title: 'Open-Die Upsetting', desc: 'Axisymmetric cylinder compression with friction barreling & energy.',
      d0: 14, l0: 24, matKey: 'Al6061', tempC: 20,
      stages: [{ name: 'Stage 1 — Upset', mode: 'upset', reduction: 0.50, dExit: 14, friction: 0.12, pressType: 'hydraulic', capacityKN: 600, strokeMm: 80, spm: 30 }],
    },
    extrude: {
      id: 'extrude', title: 'Forward Extrusion', desc: 'Shank diameter reduction through conical die with reduction-limit check.',
      d0: 16, l0: 34, matKey: 'SS304', tempC: 20,
      stages: [
        { name: 'Stage 1 — Forward Extrude', mode: 'extrude', reduction: 0.44, dExit: 12, pushFrac: 0.5, friction: 0.07, pressType: 'mechanical', capacityKN: 1500, strokeMm: 90, spm: 70 },
        { name: 'Stage 2 — Light Heading', mode: 'heading', reduction: 0.42, dExit: 12, friction: 0.09, pressType: 'mechanical', capacityKN: 1500, strokeMm: 90, spm: 70 },
      ],
    },
  };

  const MAX_STAGES = 5;

  function defaultProject(templateKey = 'twoBlow') {
    const t = TEMPLATES[templateKey] || TEMPLATES.twoBlow;
    return sanitizeProject({
      name: `${t.title} — Study`,
      template: t.id,
      d0: t.d0,
      l0: t.l0,
      matKey: t.matKey,
      tempC: t.tempC,
      moldFit: { interferenceMm: 0.08, clearanceMm: 0.05, ejectorStrokeMm: 14, cavityDepthMm: 18 },
      tooling: [],
      stages: t.stages.map((s) => ({ ...s })),
    });
  }

  function sanitizeStage(raw, idx = 0) {
    const s = raw || {};
    const mode = ['upset', 'heading', 'extrude'].includes(s.mode) ? s.mode : 'upset';
    const pressType = s.pressType === 'hydraulic' ? 'hydraulic' : 'mechanical';
    return {
      name: String(s.name || `Stage ${idx + 1}`).slice(0, 60),
      mode,
      reduction: clamp(num(s.reduction, 0.45), 0.05, 0.85),
      dExit: clamp(num(s.dExit, 8), 1, 500),
      pushFrac: clamp(num(s.pushFrac, 0.5), 0.05, 1),
      ...(s.wire == null || s.wire === '' ? {} : { wire: clamp(num(s.wire, 0), 0, 1500) }),
      anneal: s.anneal === true,
      friction: clamp(num(s.friction, 0.10), 0.0, 0.50),
      pressType,
      capacityKN: clamp(num(s.capacityKN, 1000), 10, 50000),
      strokeMm: clamp(num(s.strokeMm, 70), 5, 1000),
      spm: clamp(num(s.spm, 90), 1, 600),
    };
  }

  /* Said wherever loads are shown, for materials whose curve nobody has confirmed */
  const matNote = (key) => (key === 'OWN' && Mats.DB.OWN ? Mats.ownNote() : MATERIALS[key] && MATERIALS[key].published ? '' : 'The K and n of this material are typical values that are not confirmed by a published source: decide only with the certificate of your bar.');

  const checksOf = () => { if (typeof window !== 'undefined' && window.FormingChecks) return window.FormingChecks; try { if (typeof require !== 'undefined') return require('./forming-checks.js'); } catch (e) { /* not there */ } return null; };
  const shopOf = () => { if (typeof window !== 'undefined' && window.ShopCal) return window.ShopCal; try { if (typeof require !== 'undefined') return require('./shop-cal.js'); } catch (e) { /* not there */ } return null; };

  function sanitizeProject(raw) {
    const r = raw || {};
    if (r.ownMat) Mats.setOwn(r.ownMat);
    const matKey = MATERIALS[r.matKey] ? r.matKey : 'C1018';
    const d0 = clamp(num(r.d0, 10), 0.5, 500);
    const l0 = clamp(num(r.l0, 30), 0.5, 1500);
    const mf = r.moldFit || {};
    const rawStages = Array.isArray(r.stages) && r.stages.length ? r.stages.slice(0, MAX_STAGES) : [{}];
    const tooling = Array.isArray(r.tooling) ? r.tooling.slice(0, 64).map((t) => ({
      id: String(t.id ?? ''),
      name: String(t.name || 'Solid').slice(0, 60),
      role: TOOLING_ROLES.includes(t.role) ? t.role : 'Unassigned',
      zOffset: clamp(num(t.zOffset, 0), -1000, 1000),
    })) : [];
    const sc = shopOf();
    const shopTrials = Array.isArray(r.shopTrials) && sc ? r.shopTrials.slice(0, 40).map(sc.sanitizeTrial) : [];
    return {
      name: String(r.name || 'Cadora Forming Study').slice(0, 80),
      template: TEMPLATES[r.template] ? r.template : 'twoBlow',
      d0,
      l0,
      heldMm: clamp(num(r.heldMm, 0), 0, l0 * 0.95),      // end of the wire that sits in the die and is not headed
      matKey,
      ownMat: r.ownMat || matKey === 'OWN' ? Mats.ownDef() : null,
      tempC: clamp(num(r.tempC, 20), -40, 1200),
      kFactor: clamp(num(r.kFactor, 1.0), 0.5, 2.0),
      moldFit: {
        interferenceMm: clamp(num(mf.interferenceMm, 0.08), 0, 2),
        clearanceMm: clamp(num(mf.clearanceMm, 0.05), 0, 5),
        ejectorStrokeMm: clamp(num(mf.ejectorStrokeMm, 14), 0, 300),
        cavityDepthMm: clamp(num(mf.cavityDepthMm, 18), 1, 500),
      },
      tooling,
      shopTrials,
      stages: rawStages.map((s, i) => sanitizeStage(s, i)),
      feaSummary: checksOf() ? checksOf().clean(r.feaSummary) : [],      // a few numbers of each solved stage, never the mesh
    };
  }

  /* ================= Pure Engineering Math (tested in Node) ================= */
  function tempSofteningFactor(tempC) {
    /* Simple conservative thermal softening factor for warm/hot forming estimates */
    if (tempC <= 120) return 1.0;
    const t = clamp((tempC - 120) / 1000, 0, 1);
    return clamp(1.0 - 0.65 * t, 0.30, 1.0);
  }

  /* Flow stress at the total true strain eps (strain of earlier stages included) */
  function flowStress(eps, mat, tempC = 20) {
    return Math.max(mat.yieldMPa, mat.K * Math.pow(Math.max(0, eps), mat.n)) * tempSofteningFactor(tempC);
  }

  /* Mean flow stress while the total strain grows from e0 to e1 */
  function meanFlowStress(e0, e1, mat, tempC = 20) {
    const steps = 40;
    if (!(e1 > e0)) return flowStress(e0, mat, tempC);
    let sum = 0;
    for (let i = 0; i < steps; i++) sum += flowStress(e0 + ((e1 - e0) * (i + 0.5)) / steps, mat, tempC);
    return sum / steps;
  }

  /* Pressure on a flat die face over a disc (slab method): it grows from the flow stress at the rim to the
   * centre; the friction stress is mu * pressure, but never more than the shear strength of the metal. */
  function discPressure(sig, mu, r, h) {
    const k = sig / Math.sqrt(3);
    const a = (2 * mu) / h;
    if (a * r < 1e-6) return { mean: sig, peak: sig };
    const xs = Math.max(0, Math.log(k / (mu * sig)) / a);
    const x1 = Math.min(r, xs);
    const p1 = sig * Math.exp(a * x1);
    let half = a * r < 1e-3
      ? sig * (r * r) * 0.5 * (1 + (a * r) / 3)
      : p1 * ((r - x1) / a + 1 / (a * a)) - sig * (r / a + 1 / (a * a));
    let peak = p1;
    if (r > xs) {
      const w = r - xs, slope = (2 * k) / h;
      half += p1 * w * w * 0.5 + (slope * w * w * w) / 6;
      peak = p1 + slope * w;
    }
    return { mean: (2 * half) / (r * r), peak };
  }

  /* Ram pressure of forward extrusion with the length L still in the container:
   * mean flow stress * (0.8 + 1.5 * strain) at the die, plus the friction on the container wall
   * (mu * pressure, at most half the flow stress: that limit is the usual textbook term 2L/D). */
  function ramPressure(yMean, epsStage, mu, L, D) {
    const p0 = yMean * (0.8 + 1.5 * epsStage);
    if (mu <= 0) return p0;
    const pLim = yMean / (2 * mu);
    const xs = pLim > p0 ? (Math.log(pLim / p0) * D) / (4 * mu) : 0;
    return L <= xs ? p0 * Math.exp((4 * mu * L) / D) : Math.max(p0, pLim) + ((L - xs) * 2 * yMean) / D;
  }

  /* Highest punch pressure when cold wire is pushed through a cone of 15 degrees with a land of 0.15 of the exit diameter: work of the shape, friction in the
   * cone and on the land, bending in and out. long: length of the wire that is held in the die (needed above 25 % reduction, or it would thicken before it goes
   * in). It fills the bore after a strain of about 0.01 and rubs on all of its length, so the pressure grows with exp(4 mu L / D) (slab method). long = 0: a free
   * wire that touches the cone and the land only. Compared with the own solver: see tests/part-to-forge.test.js */
  function wirePressure(mat, mu, from, to, long, eps0 = 0) {
    const eps = 2 * Math.log(from / to), up = (e) => (mat.K * Math.pow(e, 1 + mat.n)) / (1 + mat.n), mean = (up(eps0 + eps) - up(eps0)) / eps;
    const out = mean * (eps * (1 + mu / Math.tan((15 * Math.PI) / 180)) + 0.2) + 0.6 * mu * mat.K * Math.pow(eps0 + eps, mat.n), first = mat.K * Math.pow(eps0 + 0.01, mat.n);
    return out <= first || !(long > 0) ? out : first + (out - first) * Math.exp(Math.min(20, (4 * mu * long) / from));
  }

  function calcBillet(d0, l0, matKey = 'C1018', heldMm = 0) {
    const mat = MATERIALS[matKey] || MATERIALS.C1018;
    const D = clamp(num(d0, 10), 0.5, 500);
    const L = clamp(num(l0, 22), 0.5, 1500);
    const area0 = Math.PI * D * D * 0.25;
    const volumeMm3 = area0 * L;
    const massG = (volumeMm3 / 1000) * mat.density;
    const upsetRatio = (L - clamp(num(heldMm, 0), 0, L * 0.95)) / D;
    let bucklingStatus = 'SAFE';
    let recommendedBlows = 1;
    if (upsetRatio > 4.5) { bucklingStatus = 'MULTI_BLOW'; recommendedBlows = 3; }
    else if (upsetRatio > 2.3) { bucklingStatus = 'TWO_BLOW'; recommendedBlows = 2; }
    const matCost = (massG / 1000) * mat.costKg;
    return { d0: D, l0: L, matKey: mat.key, area0, volumeMm3, massG, upsetRatio, bucklingStatus, recommendedBlows, matCost };
  }

  function calcStep(params, frac = 1) {
    const p = params || {};
    const mat = MATERIALS[p.matKey] || MATERIALS.C1018;
    const d0 = clamp(num(p.d0, 10), 0.5, 500);
    const l0 = clamp(num(p.l0, 22), 0.5, 1500);
    const mu = clamp(num(p.friction, 0.10), 0, 0.5);
    const tempC = clamp(num(p.tempC, 20), -40, 1200);
    const mode = ['upset', 'heading', 'extrude'].includes(p.mode) ? p.mode : 'upset';
    const f = clamp(num(frac, 1), 0, 1);
    const eps0 = Math.max(0, num(p.eps0, 0));

    const area0 = Math.PI * d0 * d0 * 0.25;
    const vol = area0 * l0;

    if (mode === 'extrude') {
      const d1 = clamp(num(p.dExit, d0 * 0.75), 0.4, d0 * 0.99);
      const area1 = Math.PI * d1 * d1 * 0.25;
      const areaRed = clamp(1 - area1 / area0, 0.01, 0.95);
      const epsFull = Math.log(area0 / area1);
      const push = l0 * clamp(num(p.pushFrac, 0.5), 0.05, 1);
      const yMean = meanFlowStress(eps0, eps0 + epsFull, mat, tempC);
      const travelMm = push * f;
      const headLen = l0 - travelMm;
      const shankLen = travelMm * (area0 / area1);
      /* wire: cold wire instead of a billet in a container, with the length of it that rubs (0: free) */
      const wire = p.wire != null && tempC <= 100, held = wire ? Math.max(0, num(p.wire, 0)) : 0, pressure = (L) => (wire ? wirePressure(mat, mu, d0, d1, held > 0 ? Math.max(1e-3, held - (l0 - L)) : 0, eps0) : ramPressure(yMean, epsFull, mu, L, d0));
      const ram = pressure(headLen);
      const forceKN = ((ram * area0) / 1000) * Math.min(1, f / 0.04);
      let workKJ = 0;
      for (let i = 0; i < 24; i++) workKJ += (pressure(l0 - (travelMm * (i + 0.5)) / 24) * area0 * travelMm) / 24 / 1e6;
      const peakPressureMPa = pressure(l0);
      return {
        mode, h: headLen, d: d1, headLen, shankLen, strokeMm: travelMm,
        eps: f > 0 ? epsFull : 0, totalEps: eps0 + (f > 0 ? epsFull : 0), sig: flowStress(eps0 + epsFull, mat, tempC),
        area: area0, areaRed, fricFactor: ram / (yMean * (0.8 + 1.5 * epsFull)), forceKN, workKJ,
        avgPressureMPa: ram, diePressureMPa: peakPressureMPa, peakForceKN: (peakPressureMPa * area0) / 1000,
      };
    }

    const red = clamp(num(p.reduction, 0.50), 0.05, 0.85);
    const strokeMm = l0 * red * f;
    const h = Math.max(0.5, l0 - strokeMm);
    const area = vol / h;
    const d = Math.sqrt((4 * area) / Math.PI);
    const r = d * 0.5;
    const eps = Math.max(0, Math.log(l0 / h));
    const sig = flowStress(eps0 + eps, mat, tempC);
    const press = discPressure(sig, mu, r, h);
    const fricFactor = press.mean / sig;
    const forceKN = f <= 0 ? 0 : (press.mean * area) / 1000;

    /* Trapezoidal work integral in kJ */
    let workKJ = 0;
    if (f > 0) {
      const steps = 16;
      const ds = strokeMm / steps;
      let prevF = 0;
      for (let i = 1; i <= steps; i++) {
        const fi = (f * i) / steps;
        const hi = Math.max(0.5, l0 - l0 * red * fi);
        const ai = vol / hi;
        const ri = Math.sqrt(ai / Math.PI);
        const ei = Math.max(0, Math.log(l0 / hi));
        const si = flowStress(eps0 + ei, mat, tempC);
        const forcei = (discPressure(si, mu, ri, hi).mean * ai) / 1000;
        if (i === 1) prevF = (discPressure(flowStress(eps0, mat, tempC), mu, d0 * 0.5, l0).mean * area0) / 1000;
        workKJ += 0.5 * (prevF + forcei) * ds / 1000;
        prevF = forcei;
      }
    }
    return {
      mode, h, d, strokeMm, eps, totalEps: eps0 + eps, sig, area, areaRed: 1 - h / l0, fricFactor, forceKN, workKJ,
      avgPressureMPa: press.mean, diePressureMPa: press.peak, peakForceKN: forceKN,
    };
  }

  function calcForceCurve(params, samples = 40) {
    const n = Math.max(4, Math.floor(num(samples, 40)));
    const out = [];
    for (let i = 0; i <= n; i++) {
      const frac = i / n;
      const st = calcStep(params, frac);
      out.push({ frac, strokeMm: st.strokeMm, forceKN: st.forceKN, strain: st.eps, stressMPa: st.sig, energyKJ: st.workKJ });
    }
    return out;
  }

  function calcMultiStage(project) {
    const proj = sanitizeProject(project);
    const billet = calcBillet(proj.d0, proj.l0, proj.matKey, proj.heldMm);
    /* The part as cylinders from the head end to the tip, each with the strain it has got so far.
     * Heading and upsetting work on the head end, extrusion works on the tip. */
    let segs = [{ d: proj.d0, l: proj.l0 - proj.heldMm, eps: 0 }];
    if (proj.heldMm > 0) segs.push({ d: proj.d0, l: proj.heldMm, eps: 0 });
    const partText = (list) => list.map((g) => `\u00d8${g.d.toFixed(1)}\u00d7${g.l.toFixed(1)}`).join(' + ');
    const stages = [];
    for (let i = 0; i < proj.stages.length; i++) {
      const st = proj.stages[i];
      if (st.anneal) segs = segs.map((g) => ({ ...g, eps: 0 }));
      const extrude = st.mode === 'extrude';
      const at = extrude ? segs.length - 1 : 0;
      const seg = segs[at];
      const partIn = partText(segs);
      const stepParams = {
        matKey: proj.matKey,
        tempC: proj.tempC,
        d0: seg.d,
        l0: seg.l,
        eps0: seg.eps,
        mode: st.mode,
        reduction: st.reduction,
        dExit: extrude ? Math.min(st.dExit, seg.d * 0.98) : seg.d,
        pushFrac: st.pushFrac,
        wire: st.wire,
        friction: st.friction,
      };
      const kCal = Number.isFinite(proj.kFactor) && proj.kFactor > 0 ? proj.kFactor : 1.0;
      const curve = calcForceCurve(stepParams, 32).map((c) => kCal === 1.0 ? c : { ...c, forceKN: c.forceKN * kCal });
      const end = calcStep(stepParams, 1);
      const peakForceKN = curve.reduce((m, c) => Math.max(m, c.forceKN), end.peakForceKN * kCal);
      const utilPct = (peakForceKN / Math.max(1, st.capacityKN)) * 100;
      const stageUpset = seg.l / Math.max(0.5, seg.d);
      let status = 'PASS';
      const notes = [];
      const mark = (level, text) => { if (level === 'RISK' || status === 'PASS') status = level; notes.push(text); };
      if (utilPct > 100) mark('RISK', 'Press overloaded (>100%)');
      else if (utilPct > 85) mark('WARN', 'High press load (>85%)');
      if (!extrude) {
        /* Free length that can be upset without bending: about 2.3 d in one blow, 4.5 d in two, 6.5 d in three */
        let blows = 0;
        while (i + blows < proj.stages.length && proj.stages[i + blows].mode !== 'extrude') blows++;
        const ratio = stageUpset.toFixed(2);
        if (blows === 1 && stageUpset > 4.5) mark('RISK', `Upset ratio ${ratio} > 4.5 (buckling risk, needs three blows)`);
        else if (blows === 1 && stageUpset > 2.3) mark('WARN', `Upset ratio ${ratio} > 2.3 (buckling: use two blows)`);
        else if (blows === 2 && stageUpset > 4.5) mark('RISK', `Upset ratio ${ratio} > 4.5 for two blows (buckling risk)`);
        else if (blows >= 3 && stageUpset > 6.5) mark('RISK', `Upset ratio ${ratio} > 6.5 (buckling risk)`);
        else if (blows >= 3 && stageUpset > 4.5) mark('WARN', `Upset ratio ${ratio} > 4.5 (only with well-guided tools)`);
      }
      if (extrude && st.dExit >= seg.d) mark('RISK', `Exit \u00d8${st.dExit.toFixed(1)} is not smaller than the \u00d8${seg.d.toFixed(1)} that goes in`);
      if (extrude && end.areaRed > 0.70) mark('WARN', `Area reduction ${(end.areaRed * 100).toFixed(1)}% > 70%`);
      if (!notes.length) notes.push('Within the checked limits (press load, upset ratio, area reduction)');
      if (st.mode === 'heading') notes.push('Load of an open head: a closed cavity or recess needs more');
      if (proj.tempC > 120) notes.push('Effect of the temperature is only a rough estimate');
      const made = extrude
        ? [{ d: seg.d, l: end.headLen, eps: seg.eps }, { d: end.d, l: end.shankLen, eps: end.totalEps }].filter((g) => g.l > 1e-6)
        : [{ d: end.d, l: end.h, eps: end.totalEps }];
      segs = [...segs.slice(0, at), ...made, ...segs.slice(at + 1)];
      stages.push({
        index: i + 1,
        name: st.name,
        mode: st.mode,
        inD: seg.d,
        inL: seg.l,
        outD: end.d,
        outH: extrude ? end.shankLen : end.h,
        partIn,
        partOut: partText(segs),
        segs: segs.map((g) => ({ d: g.d, l: g.l })),
        volumeOutMm3: segs.reduce((v, g) => v + (Math.PI * g.d * g.d * g.l) / 4, 0),
        peakForceKN,
        capacityKN: st.capacityKN,
        utilPct,
        energyKJ: end.workKJ,
        stageStrain: end.eps,
        maxStrain: end.totalEps,
        maxStressMPa: end.sig,
        avgPressureMPa: end.avgPressureMPa,
        diePressureMPa: end.diePressureMPa,
        areaRedPct: end.areaRed * 100,
        status,
        notes,
        curve,
        params: stepParams,
      });
    }
    const totalEnergyKJ = stages.reduce((s, r) => s + r.energyKJ, 0);
    const overallStatus = stages.some((s) => s.status === 'RISK') ? 'RISK' : stages.some((s) => s.status === 'WARN') ? 'WARN' : 'PASS';
    return { billet, stages, totalEnergyKJ, overallStatus };
  }

  function punchVelocity(crankDeg, strokeMm, spm) {
    /* Slider-crank velocity magnitude (mm/s), rod ratio L/r = 4 */
    const r = Math.max(0.5, num(strokeMm, 70) * 0.5);
    const omega = (Math.max(1, num(spm, 90)) * 2 * Math.PI) / 60;
    const th = (num(crankDeg, 0) * Math.PI) / 180;
    return omega * r * (Math.sin(th) + (1 / 8) * Math.sin(2 * th));
  }

  /* ================= Report Builders (CSV & HTML) ================= */
  function csvCell(v) {
    const s = String(v == null ? '' : v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }
  function reportCSV(project, summary) {
    const proj = sanitizeProject(project);
    const sum = summary || calcMultiStage(proj);
    const mat = MATERIALS[proj.matKey];
    const note = matNote(proj.matKey);
    const lines = [
      ['Cadora Forming Studio Report', 'Tier 1 Analytical Estimate (Not full 3D FEA)'].map(csvCell).join(','),
      ['Project', proj.name, 'Material', mat.name, 'Billet d0 (mm)', proj.d0, 'Billet l0 (mm)', proj.l0, 'Temp (C)', proj.tempC].map(csvCell).join(','),
      ['Mass (g)', sum.billet.massG.toFixed(2), 'Upset Ratio', sum.billet.upsetRatio.toFixed(2), 'Buckling', sum.billet.bucklingStatus, 'Overall', sum.overallStatus].map(csvCell).join(','),
      '',
      ['Stage', 'Name', 'Mode', 'Part In (mm)', 'Part Out (mm)', 'Peak Force (kN)', 'Capacity (kN)', 'Util (%)', 'Energy (kJ)', 'Total Strain', 'Max Stress (MPa)', 'Peak Die Pressure (MPa)', 'Status', 'Notes'].map(csvCell).join(','),
    ];
    for (const st of sum.stages) {
      lines.push([
        st.index, st.name, st.mode,
        st.partIn, st.partOut,
        st.peakForceKN.toFixed(1), st.capacityKN.toFixed(0), st.utilPct.toFixed(1),
        st.energyKJ.toFixed(3), st.maxStrain.toFixed(3), st.maxStressMPa.toFixed(1),
        st.diePressureMPa.toFixed(1), st.status, st.notes.join('; '),
      ].map(csvCell).join(','));
    }
    const FC = checksOf();
    if (FC) {
      lines.push('', ['Stage', 'Check', 'Status', 'Based on'].map(csvCell).join(','));
      for (const q of FC.all(sum, proj)) {
        for (const c of q.checks) lines.push([q.index, c.title, c.status, c.text].map(csvCell).join(','));
        if (q.fea) lines.push([q.index, '2D solver', q.fea.reached > 0.999 ? 'solved' : 'stopped early', solverText(q.fea)].map(csvCell).join(','));
      }
      lines.push(csvCell(FC.DISCLAIMER));
    }
    if (note) lines.push('', csvCell(note));
    return lines.join('\r\n');
  }

  const solverText = (f) => `${f.peakKN.toFixed(1)} kN, height ${f.heightMm.toFixed(2)} mm, largest von Mises ${f.maxMises.toFixed(0)} MPa, largest plastic strain ${f.maxPeeq.toFixed(2)}, ${f.density} mesh${f.renewed ? `, ${f.renewed} new mesh${f.renewed > 1 ? 'es' : ''} on the way` : ''}${f.reached < 0.999 ? `, stopped at ${(f.reached * 100).toFixed(0)}% of the stroke` : ''}${f.good ? '' : ', some elements too skew at the end'}`;

  function reportHTML(project, summary) {
    const proj = sanitizeProject(project);
    const sum = summary || calcMultiStage(proj);
    const mat = MATERIALS[proj.matKey];
    const rows = sum.stages.map((st) => `
      <tr>
        <td>${st.index}</td><td>${esc(st.name)}</td><td>${esc(st.mode)}</td>
        <td>${esc(st.partIn)}</td>
        <td>${esc(st.partOut)}</td>
        <td>${st.peakForceKN.toFixed(1)} kN</td>
        <td>${st.utilPct.toFixed(1)}%</td>
        <td>${st.energyKJ.toFixed(3)} kJ</td>
        <td>${st.maxStrain.toFixed(3)}</td>
        <td>${st.maxStressMPa.toFixed(0)} MPa</td>
        <td><b>${esc(st.status)}</b></td>
      </tr>`).join('');
    const checks = sum.stages.map((st) => `<li><b>Stage ${st.index} (${esc(st.status)}):</b> ${esc(st.notes.join(' · '))}</li>`).join('');
    const FC = checksOf(), life = !FC ? '' : `
  <h3>Defects &amp; Tool Life</h3>
  <table><thead><tr><th>#</th><th>Check</th><th>Status</th><th>Based on</th></tr></thead><tbody>${FC.all(sum, proj).map((q) => q.checks.map((c) => `
      <tr><td>${q.index}</td><td>${esc(c.title)}</td><td><b>${esc(c.status)}</b></td><td>${esc(c.text)}</td></tr>`).join('') + (q.fea ? `
      <tr><td>${q.index}</td><td>2D solver</td><td></td><td>${esc(solverText(q.fea))}</td></tr>` : '')).join('')}</tbody></table>
  <div class="note">${esc(FC.DISCLAIMER)} OPEN means: not looked at.</div>`;
    return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${esc(proj.name)} — Cadora Forming Studio Report</title>
<style>
  body { font-family: system-ui, Segoe UI, Arial, sans-serif; color: #111; background: #fff; margin: 28px; line-height: 1.4; }
  h1 { margin: 0 0 4px; font-size: 20px; } .sub { color: #475569; font-size: 12px; margin-bottom: 14px; }
  .badge { display: inline-block; padding: 3px 8px; border-radius: 4px; font-size: 11px; font-weight: 700; border: 1px solid #cbd5e1; background: #f1f5f9; }
  table { width: 100%; border-collapse: collapse; margin: 14px 0; font-size: 12px; }
  th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; } th { background: #f1f5f9; }
  .note { background: #fffbeb; border: 1px solid #f59e0b; padding: 8px 10px; border-radius: 4px; font-size: 12px; margin: 12px 0; }
  footer { margin-top: 24px; border-top: 1px solid #cbd5e1; padding-top: 8px; font-size: 11px; color: #475569; }
</style></head><body>
  <h1>${esc(proj.name)}</h1>
  <div class="sub">Cadora Forming Studio · Material: <b>${esc(mat.name)}</b> · Billet: <b>Ø${proj.d0.toFixed(2)} × ${proj.l0.toFixed(2)} mm</b> (${sum.billet.massG.toFixed(1)} g) · Temp: ${proj.tempC}°C · Overall: <span class="badge">${esc(sum.overallStatus)}</span></div>
  <div class="note"><b>Disclaimer:</b> Tier 1 Analytical Estimate (Hollomon σ = K·εⁿ with the strain of all stages, die-face friction, volume constancy). Not full 3D nonlinear FEA. Verify critical tooling with physical trials or dedicated FEA before production.${matNote(proj.matKey) ? ` <b>Material:</b> ${esc(matNote(proj.matKey))}` : ''}</div>
  <table><thead><tr><th>#</th><th>Stage</th><th>Mode</th><th>Input</th><th>Output</th><th>Peak Load</th><th>Press Util</th><th>Energy</th><th>Total Strain</th><th>Flow Stress</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table>
  <h3>Engineering Checklist</h3><ul>${checks}</ul>${life}
  <p><b>Total Energy:</b> ${sum.totalEnergyKJ.toFixed(3)} kJ · <b>Upset Ratio (l₀/d₀):</b> ${sum.billet.upsetRatio.toFixed(2)} (${esc(sum.billet.bucklingStatus)}) · <b>Est. Material Cost:</b> $${sum.billet.matCost.toFixed(3)} / part</p>
  <footer>Copyright (C) 2026 Parandama, trading as Parandama Systems. Generated offline by Cadora Forming Studio.</footer>
</body></html>`;
  }

  /* ================= Color ramp for 2D axisymmetric heatmap ================= */
  function jetRGB(t) {
    const x = clamp(t, 0, 1);
    const r = Math.round(255 * clamp(1.5 - Math.abs(4 * x - 3), 0, 1));
    const g = Math.round(255 * clamp(1.5 - Math.abs(4 * x - 2), 0, 1));
    const b = Math.round(255 * clamp(1.5 - Math.abs(4 * x - 1), 0, 1));
    return `rgb(${r},${g},${b})`;
  }

  /* ================= Interactive 7-Page Modal UI ================= */
  const W = () => (typeof window !== 'undefined' ? window.WebCAD : null);
  const V = () => (typeof window !== 'undefined' ? window.View3D : null);

  let modal = null;
  let project = defaultProject('twoBlow');
  let activePage = 'start';
  let activeStageIdx = 0;
  let simFrac = 0.65;
  let simField = 'strain';
  let simPlaying = false;
  let simTimer = 0;
  let lastTick = 0;
  let feaTools = null;
  let feaBusy = false;
  let feaJobId = '';
  let feaLog = [];
  let feaSelfTest = null;
  let feaResult = null;
  let feaMeta = null; /* what the shown result was solved for */
  let feaModel = null;      // section and time steps of a 2D result (fea-view.js)
  let feaFrame = 0, feaTimer = 0;
  let feaCut = 0;           // share of the largest value below which nothing is coloured
  let feaView = null;       // from pixels to the part
  let feaPick = null;       // place whose values are shown
  let feaLine = [];         // the two ends of the path
  let feaTool = 'probe';
  let stroke3D = null;      // way of the punch in the 3D job, null: that of the stage
  let feaRemesh = true;     // 2D job: new grid when elements become skew
  let spring3D = false;     // 3D job: take the tools away at the end
  let advTab = 'free3d', advShape = 'conrod', advRes = null;
  let deck3D = '';          // the last solver file made from the solids
  let probe3D = null;       // takes the probe off the 3D view again
  let feaField = 'mises';
  let feaDensity = 'coarse';
  let feaScale = 1;
  let feaClipAxis = 'off';
  let feaClipFrac = 0.5;
  let showGrainFlow = true;
  let matGroupFilter = 'All';
  let matSearch = '';
  let matCurveMode = 'hollomon';
  let customMatPts = [];
  let ownOpen = false;
  const ownForm = { name: '', kind: 'Steel', from: 'certificate', rm: '', rp: '', ag: '', K: '', n: '', y: '', eng: true, pts: [], msg: '' };


  const PAGES = [
    { id: 'start',    label: '1. Start & Templates' },
    { id: 'billet',   label: '2. Billet & Material' },
    { id: 'mold',     label: '3. Dies, Punch & Mold' },
    { id: 'press',    label: '4. Press & Friction' },
    { id: 'view2d',   label: '5. 2D Forming View' },
    { id: 'view3d',   label: '6. 3D Preview & Simulation' },
    { id: 'report',   label: '7. Report & Export' },
  ];

  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') node.className = v;
      else if (k === 'html') node.innerHTML = v;
      else if (k === 'style') node.style.cssText = v;
      else if (k.startsWith('on') && typeof v === 'function') node[k] = v;
      else if (v !== false && v != null) node.setAttribute(k, v === true ? '' : v);
    }
    if (children != null) {
      for (const c of Array.isArray(children) ? children : [children]) {
        if (c == null) continue;
        node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
      }
    }
    return node;
  }

  /* text or Blob */
  function downloadFile(name, text, mime) {
    /* The desktop app saves through its own file window */
    if (typeof IO !== 'undefined' && IO.download) { IO.download(name, text, mime); return; }
    const blob = new Blob([text], { type: mime });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  function stopSim() {
    simPlaying = false;
    if (simTimer) { cancelAnimationFrame(simTimer); simTimer = 0; }
    const btn = modal && modal.querySelector('#fsPlay');
    if (btn) btn.textContent = '▶ Play';
  }

  function startSim() {
    if (simPlaying) return;
    simPlaying = true;
    lastTick = performance.now();
    const btn = modal && modal.querySelector('#fsPlay');
    if (btn) btn.textContent = '⏸ Pause';
    const step = (now) => {
      if (!simPlaying || !modal) return;
      const dt = Math.min(0.1, (now - lastTick) / 1000);
      lastTick = now;
      simFrac += dt * 0.45;
      if (simFrac > 1) simFrac = 0;
      const sl = modal.querySelector('#fsStroke');
      if (sl) sl.value = String(Math.round(simFrac * 100));
      draw2DView();
      simTimer = requestAnimationFrame(step);
    };
    simTimer = requestAnimationFrame(step);
  }

  function syncSolidsFrom3D() {
    const infos = (V() && typeof V().solidInfos === 'function') ? V().solidInfos() : [];
    const existing = new Map(project.tooling.map((t) => [String(t.id), t]));
    const next = [];
    for (let i = 0; i < infos.length; i++) {
      const s = infos[i];
      const prev = existing.get(String(s.id));
      const guess = prev ? prev.role : (i === 0 ? 'Upper Punch' : i === 1 ? 'Workpiece / Billet' : i === 2 ? 'Lower Die Insert' : i === 3 ? 'Shrink Ring' : 'Unassigned');
      next.push({ id: String(s.id), name: s.name || `Solid ${s.id}`, role: guess, zOffset: prev ? prev.zOffset : 0 });
    }
    project.tooling = next;
    if (W() && W().log) W().log(`Imported ${next.length} solid(s) from 3D viewport into Forming Studio.`);
    renderPage();
  }

  /* ---------------- Canvas Charts ---------------- */
  function drawHollomonChart(canvas, highlightMatKey) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, w, h);
    const pad = { l: 46, r: 16, t: 18, b: 28 };
    const pw = w - pad.l - pad.r, ph = h - pad.t - pad.b;
    const maxEps = 1.2, maxSig = 1500;
    ctx.strokeStyle = '#334155'; ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const y = pad.t + (ph * i) / 4;
      ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(pad.l + pw, y); ctx.stroke();
      ctx.fillStyle = '#94a3b8'; ctx.font = '10px system-ui';
      ctx.fillText(String(Math.round(maxSig * (1 - i / 4))), 6, y + 3);
    }
    for (let i = 0; i <= 4; i++) {
      const x = pad.l + (pw * i) / 4;
      ctx.beginPath(); ctx.moveTo(x, pad.t); ctx.lineTo(x, pad.t + ph); ctx.stroke();
      ctx.fillStyle = '#94a3b8'; ctx.fillText(((maxEps * i) / 4).toFixed(1), x - 8, h - 10);
    }
    ctx.fillStyle = '#cbd5e1'; ctx.font = '10px system-ui';
    ctx.fillText('True Strain (ε)', pad.l + pw / 2 - 32, h - 1);
    ctx.fillText('σ (MPa)', 4, 11);

    const grp = (MATERIALS[highlightMatKey] || MATERIALS.C1018).group;
    for (const k of matKeys().filter((q) => MATERIALS[q].group === grp).sort((x, y) => (x === highlightMatKey) - (y === highlightMatKey))) {
      const m = MATERIALS[k];
      const active = k === highlightMatKey;
      ctx.strokeStyle = m.color;
      ctx.lineWidth = active ? 2.6 : 1.1;
      ctx.globalAlpha = active ? 1 : 0.42;
      ctx.beginPath();
      for (let i = 0; i <= 40; i++) {
        const e = (maxEps * i) / 40;
        const s = flowStress(e, m, active ? project.tempC : 20);
        const x = pad.l + (e / maxEps) * pw;
        const y = pad.t + (1 - Math.min(1, s / maxSig)) * ph;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function drawVelocityChart(canvas, stage) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#0f172a'; ctx.fillRect(0, 0, w, h);
    const pad = { l: 44, r: 12, t: 18, b: 26 };
    const pw = w - pad.l - pad.r, ph = h - pad.t - pad.b;
    let vmax = 10;
    const pts = [];
    for (let d = 0; d <= 180; d += 3) {
      const v = stage.pressType === 'hydraulic'
        ? (d > 5 && d < 175 ? stage.strokeMm * stage.spm / 30 : 0)
        : Math.max(0, punchVelocity(d, stage.strokeMm, stage.spm));
      vmax = Math.max(vmax, v);
      pts.push([d, v]);
    }
    ctx.strokeStyle = '#334155'; ctx.lineWidth = 1;
    for (let i = 0; i <= 3; i++) {
      const y = pad.t + (ph * i) / 3;
      ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(pad.l + pw, y); ctx.stroke();
      ctx.fillStyle = '#94a3b8'; ctx.font = '10px system-ui';
      ctx.fillText(String(Math.round(vmax * (1 - i / 3))), 6, y + 3);
    }
    ctx.fillStyle = '#cbd5e1'; ctx.fillText('mm/s', 6, 11);
    ctx.fillText('Crank Angle (°)', pad.l + pw / 2 - 34, h - 6);
    ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 2.2;
    ctx.beginPath();
    pts.forEach(([d, v], idx) => {
      const x = pad.l + (d / 180) * pw;
      const y = pad.t + (1 - v / vmax) * ph;
      if (idx === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }

  function drawForceChart(canvas, stageSum, frac) {
    if (!canvas || !stageSum) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#0f172a'; ctx.fillRect(0, 0, w, h);
    const pad = { l: 46, r: 12, t: 18, b: 26 };
    const pw = w - pad.l - pad.r, ph = h - pad.t - pad.b;
    const maxF = Math.max(100, stageSum.peakForceKN * 1.15, stageSum.capacityKN * 0.5);
    const maxS = Math.max(1, stageSum.curve[stageSum.curve.length - 1].strokeMm);
    ctx.strokeStyle = '#334155'; ctx.lineWidth = 1;
    for (let i = 0; i <= 3; i++) {
      const y = pad.t + (ph * i) / 3;
      ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(pad.l + pw, y); ctx.stroke();
      ctx.fillStyle = '#94a3b8'; ctx.font = '10px system-ui';
      ctx.fillText(String(Math.round(maxF * (1 - i / 3))), 4, y + 3);
    }
    ctx.fillStyle = '#cbd5e1'; ctx.fillText('kN', 6, 11);
    ctx.fillText('Stroke (mm)', pad.l + pw / 2 - 26, h - 6);
    if (stageSum.capacityKN <= maxF) {
      const cy = pad.t + (1 - stageSum.capacityKN / maxF) * ph;
      ctx.setLineDash([4, 4]); ctx.strokeStyle = '#ef4444';
      ctx.beginPath(); ctx.moveTo(pad.l, cy); ctx.lineTo(pad.l + pw, cy); ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.strokeStyle = '#22c55e'; ctx.lineWidth = 2.2;
    ctx.beginPath();
    stageSum.curve.forEach((pt, idx) => {
      const x = pad.l + (pt.strokeMm / maxS) * pw;
      const y = pad.t + (1 - Math.min(1, pt.forceKN / maxF)) * ph;
      if (idx === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
    const cur = calcStep(stageSum.params, frac);
    const cx = pad.l + (cur.strokeMm / maxS) * pw;
    const cy = pad.t + (1 - Math.min(1, cur.forceKN / maxF)) * ph;
    ctx.fillStyle = '#facc15';
    ctx.beginPath(); ctx.arc(cx, cy, 4, 0, Math.PI * 2); ctx.fill();
  }

  /* Forward extrusion: billet in its container, the shank comes out of the die below */
  function drawExtrusion(ctx, w, h, cx, st, step) {
    const D = st.inD, d = st.outD, longest = st.inL + st.outH;
    const scale = Math.min((w - 150) / (D * 1.9), (h - 96) / longest);
    const throat = 50 + st.inL * scale;
    const R = D * 0.5 * scale, r = d * 0.5 * scale, wall = D * 0.35 * scale;
    const top = throat - step.headLen * scale, tip = throat + step.shankLen * scale;
    const block = (x, y, bw, bh, fill) => {
      ctx.fillStyle = fill; ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 1.2;
      ctx.fillRect(x, y, bw, bh); ctx.strokeRect(x, y, bw, bh);
    };
    const dieH = Math.min(22, Math.max(8, D * 0.3 * scale));
    for (const sgn of [-1, 1]) {
      block(sgn < 0 ? cx - R - wall : cx + R, throat - st.inL * scale, wall, st.inL * scale, '#475569');
      block(sgn < 0 ? cx - R - wall : cx + r, throat, R + wall - r, dieH, '#334155');
    }
    ctx.fillStyle = jetRGB(0.22); ctx.fillRect(cx - R, top, 2 * R, throat - top);
    ctx.fillStyle = jetRGB(0.75); ctx.fillRect(cx - r, throat, 2 * r, tip - throat);
    ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1.4;
    ctx.strokeRect(cx - R, top, 2 * R, throat - top);
    if (tip > throat) ctx.strokeRect(cx - r, throat, 2 * r, tip - throat);
    if (showGrainFlow) {
      ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 1;
      for (let i = -3; i <= 3; i++) {
        ctx.beginPath(); ctx.moveTo(cx + (R * i) / 3.5, top); ctx.lineTo(cx + (R * i) / 3.5, throat - Math.min(6, throat - top));
        if (tip > throat) { ctx.lineTo(cx + (r * i) / 3.5, throat); ctx.lineTo(cx + (r * i) / 3.5, tip); }
        ctx.stroke();
      }
    }
    block(cx - R, top - 26, 2 * R, 26, '#64748b');
  }

  function draw2DView() {
    if (!modal || activePage !== 'view2d') return;
    const cv = modal.querySelector('#fsCanvas2d');
    if (!cv) return;
    const sum = calcMultiStage(project);
    const st = sum.stages[clamp(activeStageIdx, 0, sum.stages.length - 1)];
    const step = calcStep(st.params, simFrac);
    const ctx = cv.getContext('2d');
    const w = cv.width, h = cv.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#18202c'; ctx.fillRect(0, 0, w, h);

    /* Subtle engineering grid */
    ctx.strokeStyle = 'rgba(148,163,184,0.12)'; ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 28) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let y = 0; y < h; y += 28) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }

    const cx = w * 0.5;
    const baseY = h - 56;
    const maxDim = Math.max(st.inL, st.outD, st.inD) * 1.45;
    const scale = Math.min((w - 110) / maxDim, (h - 135) / maxDim);

    const FP = (typeof window !== 'undefined' && window.FeaPhysics) || null;
    if (st.mode === 'extrude') drawExtrusion(ctx, w, h, cx, st, step);
    else {
    /* Lower Die block */
    const dieW = Math.max(st.outD, st.inD) * 1.45 * scale;
    ctx.fillStyle = '#475569'; ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 1.5;
    ctx.fillRect(cx - dieW * 0.5, baseY, dieW, 34);
    ctx.strokeRect(cx - dieW * 0.5, baseY, dieW, 34);

    /* Billet / deformed workpiece with jet heatmap */
    const halfR = (step.d * 0.5) * scale;
    const bh = Math.max(10, step.h * scale);
    const bulge = 0.14 * simFrac * (st.params.friction / 0.10);
    const topY = baseY - bh;

    const slices = 16;
    for (let i = 0; i < slices; i++) {
      const y0 = topY + (bh * i) / slices;
      const y1 = topY + (bh * (i + 1)) / slices;
      const vNorm = (i + 0.5) / slices;
      const shape = 1 + bulge * Math.sin(vNorm * Math.PI);
      const rSlice = halfR * shape;
      const fieldRatio = simField === 'strain'
        ? clamp(step.eps / Math.max(0.2, st.maxStrain * 1.1), 0, 1)
        : simField === 'stress'
          ? clamp(step.sig / Math.max(100, st.maxStressMPa * 1.1), 0, 1)      // one mean value of the formula: no colours inside the piece that nobody has calculated
          : clamp(simFrac, 0, 1);
      ctx.fillStyle = jetRGB(fieldRatio);
      ctx.fillRect(cx - rSlice, y0, rSlice * 2, y1 - y0 + 0.8);
    }

    /* Outline */
    ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(cx - halfR, topY);
    ctx.quadraticCurveTo(cx - halfR * (1 + bulge * 1.25), (topY + baseY) * 0.5, cx - halfR, baseY);
    ctx.lineTo(cx + halfR, baseY);
    ctx.quadraticCurveTo(cx + halfR * (1 + bulge * 1.25), (topY + baseY) * 0.5, cx + halfR, topY);
    ctx.closePath(); ctx.stroke();

    /* Optional forging grain-flow fiber lines */
    if (showGrainFlow && FP && typeof FP.traceFlowLines === 'function') {
      const flines = FP.traceFlowLines(st.inD, st.inL, st.params.reduction, simFrac, st.params.friction, 7, 14);
      ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 1.0;
      for (const pts of flines) {
        ctx.beginPath();
        pts.forEach((p, i) => {
          const px = cx + p.r * scale;
          const py = baseY - p.z * scale;
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        });
        ctx.stroke();
      }
    }

    /* White flow arrows */
    ctx.strokeStyle = 'rgba(255,255,255,0.82)'; ctx.lineWidth = 1.2;
    for (let row = 0.28; row <= 0.78; row += 0.25) {
      const ay = topY + bh * row;
      for (const sgn of [-1, 1]) {
        const ax0 = cx + sgn * halfR * 0.22;
        const ax1 = cx + sgn * halfR * 0.76;
        const dy = 3 * (row - 0.5);
        ctx.beginPath(); ctx.moveTo(ax0, ay); ctx.lineTo(ax1, ay + dy); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(ax1, ay + dy); ctx.lineTo(ax1 - sgn * 4, ay + dy - 3); ctx.moveTo(ax1, ay + dy); ctx.lineTo(ax1 - sgn * 4, ay + dy + 3); ctx.stroke();
      }
    }

    /* Upper Punch */
    const punchW = Math.max(halfR * 1.85, st.inD * scale * 1.2);
    ctx.fillStyle = '#64748b'; ctx.strokeStyle = '#cbd5e1';
    ctx.fillRect(cx - punchW * 0.5, topY - 34, punchW, 34);
    ctx.strokeRect(cx - punchW * 0.5, topY - 34, punchW, 34);
    }

    /* Centerline */
    ctx.setLineDash([7, 4, 2, 4]); ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 1.1;
    ctx.beginPath(); ctx.moveTo(cx, 12); ctx.lineTo(cx, h - 14); ctx.stroke();
    ctx.setLineDash([]);

    /* Heatmap legend bar */
    const lx = w - 28, ly = 24, lh = 130;
    for (let i = 0; i < lh; i++) {
      ctx.fillStyle = jetRGB(1 - i / lh);
      ctx.fillRect(lx, ly + i, 12, 1.5);
    }
    ctx.strokeStyle = '#cbd5e1'; ctx.strokeRect(lx, ly, 12, lh);
    ctx.fillStyle = '#e2e8f0'; ctx.font = '10px system-ui';
    ctx.fillText(simField === 'strain' ? 'ε max' : simField === 'stress' ? 'σ max' : 'Flow', lx - 14, ly - 6);
    ctx.fillText('0', lx - 10, ly + lh);
    ctx.fillText('Sketch. Colour: mean value of the stage by formula, not a calculation inside the piece', 10, h - 26);

    /* Stage label & metrics update */
    ctx.fillStyle = '#e2e8f0'; ctx.font = 'bold 11px system-ui';
    ctx.fillText(`Stage ${st.index}: ${st.name} (${Math.round(simFrac * 100)}%)`, 10, 18);
    ctx.fillStyle = '#94a3b8'; ctx.font = '10px system-ui';
    ctx.fillText(st.mode === 'extrude'
      ? `Ø${st.inD.toFixed(1)}×${step.headLen.toFixed(1)} + Ø${step.d.toFixed(1)}×${step.shankLen.toFixed(1)} mm`
      : `Ø${step.d.toFixed(1)} × ${step.h.toFixed(1)} mm`, 10, 32);
    ctx.fillStyle = '#fde68a';
    ctx.fillText('Illustration: colours, bulge and flow lines are not calculated', 10, h - 6);

    const setTxt = (sel, txt) => { const n = modal.querySelector(sel); if (n) n.textContent = txt; };
    setTxt('#fsMForce', `${step.forceKN.toFixed(1)} kN`);
    setTxt('#fsMStrain', step.totalEps.toFixed(3));
    setTxt('#fsMStress', `${step.sig.toFixed(0)} MPa`);
    setTxt('#fsMEnergy', `${step.workKJ.toFixed(3)} kJ`);
    setTxt('#fsPct', `${Math.round(simFrac * 100)}%`);
    if (FP) {
      const defl = FP.pressDeflection(step.forceKN, 1500);
      const fm = (typeof window !== 'undefined' && window.FeaMaterials) || null;
      const cCrit = fm && fm.get(project.matKey).Ccrit;
      const dmg = FP.cockcroftLatham([{ eps: 0, sigma1: 0, sigmaEq: 1 }, { eps: step.totalEps, sigma1: step.sig * 0.45, sigmaEq: Math.max(1, step.sig) }], cCrit || 0.72);
      setTxt('#fsExtraPhys', `Rough guide, assumed values (surface tension 45% of σ, frame 1500 kN/mm): damage ${cCrit ? `${(dmg.ratio * 100).toFixed(0)}%` : 'not known for this material'} · frame ${defl.toFixed(2)} mm`);
    }
    drawForceChart(modal.querySelector('#fsForceCv'), st, simFrac);
    drawHollomonChart(modal.querySelector('#fsFlowCv'), project.matKey);
  }

  /* ---------------- Page Renderers ---------------- */
  function pageStart() {
    const sum = calcMultiStage(project);
    const cards = Object.values(TEMPLATES).map((t) => el('div', {
      class: `fs-card${project.template === t.id ? ' on' : ''}`,
      onclick: () => { project = defaultProject(t.id); activeStageIdx = 0; activePage = 'billet'; renderPage(); },
    }, [
      el('div', { class: 'fs-card-t' }, t.title),
      el('div', { class: 'fs-card-d' }, t.desc),
      el('div', { class: 'fs-card-m' }, `Ø${t.d0}×${t.l0} mm · ${MATERIALS[t.matKey].name} · ${t.stages.length} stage(s)`),
    ]));
    return el('div', {}, [
      el('div', { class: 'fs-banner warn' }, 'Tier 1 Analytical Estimate — Fast cold-forming calculations (Hollomon + friction + volume constancy). Not full 3D nonlinear FEA.'),
      el('h3', { class: 'fs-h3' }, 'Choose a Cold-Forming Template'),
      el('div', { class: 'fs-grid2' }, cards),
      el('div', { class: 'fs-row', style: 'margin-top:14px;' }, [
        el('div', { class: 'fs-stat' }, `Active: ${project.name}`),
        el('div', { class: `fs-badge ${sum.overallStatus.toLowerCase()}` }, `Overall: ${sum.overallStatus}`),
        el('button', { class: 'fs-pri', onclick: () => { activePage = 'view2d'; renderPage(); } }, 'Open 2D Forming View →'),
      ]),
    ]);
  }

  /* A material of the user: from the certificate, a test curve, or K and n */
  function ownPanel() {
    const F = ownForm, set = (k) => ({ oninput: (e) => { F[k] = e.target.value; } }), box = (label, k, tip, w = 70) => el('label', { title: tip }, [`${label} `, el('input', { id: `fsOwn_${k}`, type: 'text', inputmode: 'decimal', value: F[k], style: `width:${w}px;`, ...set(k) })]);
    const msg = el('div', { id: 'fsOwnMsg', class: 'fs-muted', style: 'margin:4px 0;' }, F.msg), kind = F.kind, o = project.matKey === 'OWN' && MATERIALS.OWN;
    const E = () => Mats.get(Mats.KIND[F.kind] || 'C1018').E;
    const use = () => {
      const v = F.from === 'values' ? { K: F.K, n: F.n, how: 'values' } : F.from === 'curve' ? Mats.fitCurve(F.pts, { engineering: F.eng, E: E() }) : Mats.fromCertificate({ rm: F.rm, rp: F.rp, ag: F.ag, E: E() });
      if (v.error) { F.msg = v.error; msg.textContent = v.error; return; }
      const row = Mats.setOwn({ ...v, name: F.name, kind: F.kind, yieldMPa: (F.from === 'values' ? F.y : F.rp) || v.yieldMPa });
      if (!row) { F.msg = 'K must be between 20 and 6000 MPa and n between 0 and 0.9.'; msg.textContent = F.msg; if (project.matKey === 'OWN') project.matKey = 'C1018'; project.ownMat = null; return; }
      project.ownMat = Mats.ownDef(); project.matKey = 'OWN'; matGroupFilter = 'All'; matSearch = '';
      F.msg = `In use: K = ${row.K} MPa, n = ${row.n}; tensile strength of this curve ${(row.K * Math.pow(row.n / Math.E, row.n)).toFixed(0)} MPa.${v.how === 'curve' ? ` Fitted to ${v.points} points up to a strain of ${v.strainTo.toFixed(2)}, at most ${v.offPct.toFixed(1)} % off.${v.percent ? ' The strain was read as percent.' : ''}` : ''}`;
      renderPage();
    };
    const fields = F.from === 'values' ? [box('K (MPa)', 'K', 'Strength coefficient of σ = K·εⁿ'), box('n', 'n', 'Strain hardening exponent'), box('Yield Rp0.2 (MPa)', 'y', 'May stay empty: then the curve at 0.2 % strain')]
      : F.from === 'curve' ? [el('label', { title: 'Two columns: strain, stress in MPa' }, ['CSV ', el('input', { id: 'fsOwnCsv', type: 'file', accept: '.csv,.txt', style: 'width:150px;', onchange: (e) => { const f = e.target.files && e.target.files[0]; if (!f) return; const rd = new FileReader(); rd.onload = () => { F.pts = Mats.parseMaterialCSV(String(rd.result || '')); F.msg = `${F.pts.length} points read.`; msg.textContent = F.msg; }; rd.readAsText(f); } })]),
        el('label', { title: 'Tick it for a normal tensile test: force divided by the first cross-section. Leave it off for true stress over true strain.' }, [el('input', { id: 'fsOwnEng', type: 'checkbox', checked: F.eng, onchange: (e) => { F.eng = e.target.checked; } }), ' force / first area']), box('Yield Rp0.2 (MPa)', 'rp', 'May stay empty')]
        : [box('Tensile strength Rm (MPa)', 'rm', 'From the certificate'), box('Yield Rp0.2 (MPa)', 'rp', 'From the certificate'), box('Uniform elongation Ag (%)', 'ag', 'Elongation at the largest force, not the elongation after fracture (A). Without it stainless steel and brass come out too soft.')];
    return el('details', { id: 'fsOwn', class: 'fs-own', open: ownOpen || Boolean(o), ontoggle: (e) => { ownOpen = e.target.open; }, style: 'margin:6px 0;border:1px solid #cbd5e1;border-radius:6px;padding:4px 8px;' }, [
      el('summary', { style: 'cursor:pointer;font-weight:600;' }, 'Own material: from a certificate, a test curve, or K and n'),
      el('div', { class: 'fs-row', style: 'margin:6px 0;' }, [
        box('Name', 'name', 'For the list and the report', 130),
        el('label', { title: 'Gives stiffness, density and heat values' }, ['Kind ', el('select', { id: 'fsOwnKind', onchange: (e) => { F.kind = e.target.value; } }, Object.keys(Mats.KIND).map((k) => el('option', { value: k, selected: kind === k }, k)))]),
        el('label', {}, ['From ', el('select', { id: 'fsOwnFrom', onchange: (e) => { F.from = e.target.value; F.msg = ''; ownOpen = true; renderPage(); } }, [['certificate', 'certificate'], ['curve', 'test curve (CSV)'], ['values', 'K and n']].map(([v, t]) => el('option', { value: v, selected: F.from === v }, t)))]),
      ]),
      el('div', { class: 'fs-row', style: 'margin:6px 0;' }, [...fields, el('button', { id: 'fsOwnUse', class: 'fs-pri', onclick: use }, 'Use this material')]), msg,
    ]);
  }

  function pageBillet() {
    const FM = Mats;
    const FP = (typeof window !== 'undefined' && window.FeaPhysics) || null;
    const allKeys = matKeys();
    const groups = ['All', ...new Set(allKeys.map((k) => MATERIALS[k].group))];
    const b = calcBillet(project.d0, project.l0, project.matKey, project.heldMm);
    const tbody = el('tbody', {});
    /* only the rows change while typing, so the search box keeps the cursor */
    const fillRows = () => {
      const q = matSearch.trim().toLowerCase();
      tbody.innerHTML = '';
      for (const k of allKeys) {
        const m = MATERIALS[k];
        if ((matGroupFilter !== 'All' && m.group !== matGroupFilter) || (q && !`${k} ${m.name} ${m.group}`.toLowerCase().includes(q))) continue;
        tbody.appendChild(el('tr', {
          class: project.matKey === k ? 'on' : '',
          style: 'cursor:pointer;',
          onclick: () => { project.matKey = k; renderPage(); },
        }, [
          el('td', {}, [el('span', { class: 'fs-dot', style: `background:${m.color}` }), m.name]),
          el('td', {}, String(m.K)),
          el('td', {}, m.n.toFixed(2)),
          el('td', {}, String(m.density)),
          el('td', {}, `${m.yieldKnown ? '' : '~'}${m.yieldMPa}`),
          el('td', { title: k === 'OWN' ? Mats.ownNote() : m.published ? 'K and n agree with a published source' : 'Typical value, not confirmed by a published source' }, k === 'OWN' ? 'own' : m.published ? 'published' : 'not confirmed'),
        ]));
      }
    };
    fillRows();
    const drawMatChart = (cv) => {
      if (!cv) return;
      if (matCurveMode !== 'jc' || !FP || !FM) { drawHollomonChart(cv, project.matKey); return; }
      const ctx = cv.getContext('2d'), w = cv.width, h = cv.height;
      ctx.clearRect(0, 0, w, h); ctx.fillStyle = '#0f172a'; ctx.fillRect(0, 0, w, h);
      const pad = { l: 44, r: 14, t: 18, b: 26 }, pw = w - pad.l - pad.r, ph = h - pad.t - pad.b;
      const m = FM.get(project.matKey);
      if (!m.A) { ctx.fillStyle = '#e2e8f0'; ctx.font = '12px system-ui'; ctx.fillText('No Johnson–Cook values for this material', 24, h / 2); return; }
      const rates = [[1, '#38bdf8', '1/s'], [100, '#f97316', '100/s']];
      let maxS = 500;
      for (const [r] of rates) for (let i = 0; i <= 25; i++) maxS = Math.max(maxS, FP.jcFlowStress(m, (1.2 * i) / 25, r, project.tempC));
      maxS *= 1.1;
      ctx.strokeStyle = '#334155'; ctx.strokeRect(pad.l, pad.t, pw, ph);
      ctx.fillStyle = '#94a3b8'; ctx.font = '10px system-ui';
      ctx.fillText(Math.round(maxS) + ' MPa', 2, pad.t + 8);
      ctx.fillText('ε (0 → 1.2)', pad.l + pw / 2 - 24, h - 6);
      for (const [rate, col, lbl] of rates) {
        ctx.strokeStyle = col; ctx.lineWidth = 2.2; ctx.beginPath();
        for (let i = 0; i <= 30; i++) {
          const e = (1.2 * i) / 30;
          const s = FP.jcFlowStress(m, e, rate, project.tempC);
          const x = pad.l + (e / 1.2) * pw, y = pad.t + (1 - Math.min(1, s / maxS)) * ph;
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.fillStyle = col; ctx.fillText(lbl, pad.l + 6 + (rate === 100 ? 44 : 0), 12);
      }
      if (customMatPts.length >= 2) {
        ctx.fillStyle = '#facc15';
        for (const p of customMatPts) {
          ctx.beginPath();
          ctx.arc(pad.l + clamp(p.strain / 1.2, 0, 1) * pw, pad.t + (1 - clamp(p.stress / maxS, 0, 1)) * ph, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };
    const wrap = el('div', {}, [
      el('h3', { class: 'fs-h3' }, `Billet Geometry & Material Library (${MAT_KEYS.length} billet materials)`),
      el('div', { class: 'fs-row' }, [
        el('label', {}, ['Name ', el('input', { type: 'text', value: project.name, oninput: (e) => { project.name = e.target.value; } })]),
        el('label', {}, ['Ø d₀ (mm) ', el('input', { type: 'number', min: '0.5', step: '0.5', value: String(project.d0), onchange: (e) => { project.d0 = clamp(num(e.target.value, 10), 0.5, 500); renderPage(); } })]),
        el('label', {}, ['Length l₀ (mm) ', el('input', { type: 'number', min: '0.5', step: '1', value: String(project.l0), onchange: (e) => { project.l0 = clamp(num(e.target.value, 22), 0.5, 1500); project.heldMm = Math.min(project.heldMm, project.l0 * 0.95); renderPage(); } })]),
        el('label', { title: 'Shank that sits in the die and keeps its size' }, ['of it held in the die (mm) ', el('input', { id: 'fsHeld', type: 'number', min: '0', step: '1', value: String(project.heldMm), onchange: (e) => { project.heldMm = clamp(num(e.target.value, 0), 0, project.l0 * 0.95); renderPage(); } })]),
        el('label', {}, ['Temp (°C) ', el('input', { type: 'number', min: '-40', max: '1200', step: '10', value: String(project.tempC), onchange: (e) => { project.tempC = clamp(num(e.target.value, 20), -40, 1200); renderPage(); } })]),
      ]),
      el('div', { class: 'fs-muted', style: 'margin:4px 0;' }, 'Heading and upsetting press the whole length l₀ except the part held in the die. For a head on a shank enter the length of the shank there.'),
      el('div', { class: 'fs-metrics' }, [
        el('div', { class: 'fs-metric' }, [el('span', {}, 'Volume'), el('b', {}, `${b.volumeMm3.toFixed(0)} mm³`)]),
        el('div', { class: 'fs-metric' }, [el('span', {}, 'Mass'), el('b', {}, `${b.massG.toFixed(2)} g`)]),
        el('div', { class: 'fs-metric' }, [el('span', {}, 'Upset Ratio (free length/d₀)'), el('b', {}, `${b.upsetRatio.toFixed(2)}`)]),
        el('div', { class: 'fs-metric' }, [el('span', {}, 'Buckling Check'), el('b', { class: `fs-txt-${b.bucklingStatus === 'SAFE' ? 'pass' : b.bucklingStatus === 'TWO_BLOW' ? 'warn' : 'risk'}` }, `${b.bucklingStatus} (${b.recommendedBlows} blow${b.recommendedBlows > 1 ? 's' : ''})`)]),
      ]),
      matNote(project.matKey) ? el('div', { id: 'fsMatNote', class: 'fs-banner warn', style: 'margin:6px 0;padding:4px 8px;font-size:11px;' }, matNote(project.matKey)) : null,
      el('div', { class: 'fs-row', style: 'margin:6px 0;' }, [
        el('select', { onchange: (e) => { matGroupFilter = e.target.value; fillRows(); } }, groups.map((g) => el('option', { value: g, selected: matGroupFilter === g }, g))),
        el('input', { type: 'text', placeholder: 'Search alloy...', value: matSearch, style: 'width:150px;', oninput: (e) => { matSearch = e.target.value; fillRows(); } }),
        el('select', { onchange: (e) => { matCurveMode = e.target.value; drawMatChart(wrap.querySelector('#fsMatCv')); } }, [
          el('option', { value: 'hollomon', selected: matCurveMode === 'hollomon' }, 'Hollomon Curve'),
          el('option', { value: 'jc', selected: matCurveMode === 'jc' }, 'Johnson–Cook (reference only, not used for loads)'),
        ]),
        FP ? el('label', { style: 'cursor:pointer;', title: 'Shows your measured points (strain, stress) in the chart. The loads still use K and n of the table.' }, [
          'Compare with CSV ',
          el('input', { type: 'file', accept: '.csv,.txt', style: 'width:140px;', onchange: (e) => {
            const f = e.target.files && e.target.files[0];
            if (!f) return;
            const rd = new FileReader();
            rd.onload = () => { customMatPts = FM.parseMaterialCSV(String(rd.result || '')); matCurveMode = 'jc'; drawMatChart(wrap.querySelector('#fsMatCv')); };
            rd.readAsText(f);
          } }),
        ]) : null,
      ]),
      ownPanel(),
      el('div', { class: 'fs-split' }, [
        el('div', { style: 'overflow:auto;max-height:190px;' }, [
          el('table', { class: 'fs-tbl' }, [
            el('thead', {}, el('tr', {}, ['Material', 'K (MPa)', 'n', 'ρ', 'Yield', 'K, n'].map((h) => el('th', {}, h)))),
            tbody,
          ]),
        ]),
        el('div', {}, [
          el('div', { class: 'fs-lbl' }, matCurveMode === 'jc' ? 'Johnson–Cook Curves (T=' + project.tempC + '°C)' : 'Hollomon Flow Curves (σ = K·εⁿ)'),
          el('canvas', { id: 'fsMatCv', width: 290, height: 190, class: 'fs-cv' }),
        ]),
      ]),
    ]);
    setTimeout(() => drawMatChart(wrap.querySelector('#fsMatCv')), 0);
    return wrap;
  }

  function pageMold() {
    const mf = project.moldFit;
    const solidRows = project.tooling.length
      ? project.tooling.map((t, i) => el('tr', {}, [
        el('td', {}, t.name),
        el('td', {}, el('select', { onchange: (e) => { project.tooling[i].role = e.target.value; } },
          TOOLING_ROLES.map((r) => el('option', { value: r, selected: t.role === r }, r)))),
        el('td', {}, el('input', { type: 'number', step: '0.5', value: String(t.zOffset), style: 'width:68px;', onchange: (e) => { project.tooling[i].zOffset = clamp(num(e.target.value, 0), -1000, 1000); } })),
      ]))
      : [el('tr', {}, el('td', { colspan: 3, class: 'fs-muted' }, 'No solids imported yet. Click "Import 3D Solids" or generate tooling below.'))];

    const runCmd = (name) => {
      if (W() && typeof W().run === 'function') { W().run(name); W().log(`Launched ${name} to create tooling geometry.`); }
      else if (W() && W().log) W().log(`Run command ${name} from the command line to generate tooling.`);
    };

    const svgSchematic = `<svg viewBox="0 0 260 210" width="100%" height="190" style="background:#18202c;border-radius:4px;border:1px solid #334155;">
      <line x1="130" y1="8" x2="130" y2="202" stroke="#38bdf8" stroke-dasharray="6 3 2 3" stroke-width="1"/>
      <rect x="88" y="18" width="84" height="36" fill="#64748b" stroke="#cbd5e1"/>
      <text x="180" y="39" fill="#e2e8f0" font-size="10">Upper Punch</text>
      <rect x="44" y="102" width="172" height="72" fill="#334155" stroke="#94a3b8"/>
      <text x="12" y="140" fill="#cbd5e1" font-size="9">Shrink Ring</text>
      <rect x="74" y="102" width="112" height="72" fill="#475569" stroke="#cbd5e1"/>
      <text x="190" y="138" fill="#cbd5e1" font-size="9">Die Insert</text>
      <rect x="108" y="68" width="44" height="66" fill="#f59e0b" stroke="#fef08a"/>
      <text x="158" y="88" fill="#fef08a" font-size="9">Billet Ø${project.d0.toFixed(1)}</text>
      <rect x="118" y="134" width="24" height="58" fill="#94a3b8" stroke="#f8fafc"/>
      <text x="148" y="190" fill="#e2e8f0" font-size="9">Ejector Pin (+${mf.ejectorStrokeMm}mm)</text>
      <text x="10" y="18" fill="#93c5fd" font-size="9">Coaxial Z-Fit: clear ${mf.clearanceMm}mm · shrink ${mf.interferenceMm}mm</text>
    </svg>`;

    return el('div', {}, [
      el('h3', { class: 'fs-h3' }, 'Import Dies, Punches & Set to Mold'),
      el('div', { class: 'fs-row' }, [
        el('button', { class: 'fs-pri', onclick: syncSolidsFrom3D }, '↓ Import 3D Solids'),
        ...[['HEADDIE', 'Heading Die'], ['HEADPUNCH', 'Heading Punch'], ['EXTDIE', 'Extrusion Die'], ['KOPIN', 'Ejector Pin']].map(([c, lbl]) =>
          el('button', { onclick: () => runCmd(c) }, `+ ${lbl}`)),
      ]),
      el('div', { class: 'fs-split', style: 'margin-top:8px;' }, [
        el('div', { style: 'overflow:auto;max-height:200px;' }, [
          el('table', { class: 'fs-tbl' }, [
            el('thead', {}, el('tr', {}, ['3D Solid', 'Mold Role', 'Z Offset (mm)'].map((h) => el('th', {}, h)))),
            el('tbody', {}, solidRows),
          ]),
          el('div', { class: 'fs-grid2', style: 'margin-top:8px;' }, [
            el('label', {}, ['Shrink Interf., radial (mm) ', el('input', { type: 'number', step: '0.01', value: String(mf.interferenceMm), onchange: (e) => { mf.interferenceMm = clamp(num(e.target.value, 0.08), 0, 2); renderPage(); } })]),
            el('label', {}, ['Punch Clearance (mm) ', el('input', { type: 'number', step: '0.01', value: String(mf.clearanceMm), onchange: (e) => { mf.clearanceMm = clamp(num(e.target.value, 0.05), 0, 5); renderPage(); } })]),
            el('label', {}, ['Ejector Stroke (mm) ', el('input', { type: 'number', step: '1', value: String(mf.ejectorStrokeMm), onchange: (e) => { mf.ejectorStrokeMm = clamp(num(e.target.value, 14), 0, 300); renderPage(); } })]),
            el('label', {}, ['Cavity Depth (mm) ', el('input', { type: 'number', step: '1', value: String(mf.cavityDepthMm), onchange: (e) => { mf.cavityDepthMm = clamp(num(e.target.value, 18), 1, 500); renderPage(); } })]),
          ]),
          (() => {
            const FP = (typeof window !== 'undefined' && window.FeaPhysics) || null;
            if (!FP) return null;
            const ri = Math.max(1, project.d0 * 0.5);
            const sf = FP.lameShrinkFit({ rInner: ri, rInterface: ri * 2.4, rOuter: ri * 4.8, interferenceMm: mf.interferenceMm });
            return el('div', { class: `fs-banner ${sf.status.toLowerCase()}`, style: 'margin-top:8px;margin-bottom:0;' },
              `Lamé Shrink-Fit (WC-Co + H13): P=${sf.pContactMPa.toFixed(0)} MPa · Bore hoop=${sf.hoopInnerMPa.toFixed(0)} MPa · Ring=${sf.hoopRingMPa.toFixed(0)} MPa · SF=${sf.safetyRing.toFixed(2)} (${sf.status})`);
          })(),
        ]),
        el('div', { html: svgSchematic }),
      ]),
    ]);
  }

  function pagePress() {
    activeStageIdx = clamp(activeStageIdx, 0, project.stages.length - 1);
    const st = project.stages[activeStageIdx];
    const sum = calcMultiStage(project);
    const stSum = sum.stages[activeStageIdx];
    const tabs = project.stages.map((s, i) => el('button', {
      class: `fs-tab${i === activeStageIdx ? ' on' : ''}`,
      onclick: () => { activeStageIdx = i; renderPage(); },
    }, `Stage ${i + 1}`));
    if (project.stages.length < MAX_STAGES) tabs.push(el('button', {
      class: 'fs-tab',
      onclick: () => { project.stages.push(sanitizeStage({ name: `Stage ${project.stages.length + 1}`, mode: 'heading', reduction: 0.45 }, project.stages.length)); activeStageIdx = project.stages.length - 1; renderPage(); },
    }, '+ Add'));
    if (project.stages.length > 1) tabs.push(el('button', {
      class: 'fs-tab', style: 'color:#b91c1c;',
      onclick: () => { project.stages.splice(activeStageIdx, 1); activeStageIdx = 0; renderPage(); },
    }, 'Remove'));

    const wrap = el('div', {}, [
      el('h3', { class: 'fs-h3' }, 'Press, Friction & Stage Setup'),
      el('div', { class: 'fs-row' }, tabs),
      el('div', { class: 'fs-split', style: 'margin-top:8px;' }, [
        el('div', { class: 'fs-form' }, [
          el('label', {}, ['Stage Name', el('input', { type: 'text', value: st.name, oninput: (e) => { st.name = e.target.value; } })]),
          el('label', {}, ['Mode', el('select', { onchange: (e) => { st.mode = e.target.value; renderPage(); } }, ['upset', 'heading', 'extrude'].map((m) => el('option', { value: m, selected: st.mode === m }, m)))]),
          st.mode === 'extrude'
            ? el('label', {}, ['Exit Ø d₁ (mm)', el('input', { type: 'number', step: '0.5', value: String(st.dExit), onchange: (e) => { st.dExit = clamp(num(e.target.value, 10), 0.5, 500); renderPage(); } })])
            : el('label', {}, ['Height Reduction (%)', el('input', { type: 'number', min: '5', max: '85', step: '1', value: String(Math.round(st.reduction * 100)), onchange: (e) => { st.reduction = clamp(num(e.target.value, 45) / 100, 0.05, 0.85); renderPage(); } })]),
          st.mode === 'extrude'
            ? el('label', {}, ['Length pushed through (%)', el('input', { id: 'fsPush', type: 'number', min: '5', max: '100', step: '5', value: String(Math.round(st.pushFrac * 100)), onchange: (e) => { st.pushFrac = clamp(num(e.target.value, 50) / 100, 0.05, 1); renderPage(); } })])
            : null,
          st.mode === 'extrude'
            ? el('label', { title: 'Empty: a billet pressed in a container (textbook formula). 0: cold wire that stands free and touches only the cone. More: cold wire held in the die over this length.' }, ['Wire held in the die (mm)', el('input', { id: 'fsWire', type: 'number', min: '0', step: '1', placeholder: 'billet in a container', value: st.wire == null ? '' : String(+st.wire.toFixed(2)), onchange: (e) => { if (e.target.value === '') delete st.wire; else st.wire = clamp(num(e.target.value, 0), 0, 1500); renderPage(); } })])
            : null,
          activeStageIdx > 0
            ? el('label', {}, ['Annealed before this stage', el('input', { id: 'fsAnneal', type: 'checkbox', checked: st.anneal, onchange: (e) => { st.anneal = e.target.checked; renderPage(); } })])
            : null,
          el('label', {}, ['Friction μ', el('input', { type: 'number', min: '0', max: '0.5', step: '0.01', value: String(st.friction), onchange: (e) => { st.friction = clamp(num(e.target.value, 0.10), 0, 0.5); renderPage(); } })]),
          el('label', {}, ['Press Type', el('select', { onchange: (e) => { st.pressType = e.target.value; renderPage(); } }, ['mechanical', 'hydraulic'].map((m) => el('option', { value: m, selected: st.pressType === m }, m)))]),
          el('label', {}, ['Capacity (kN)', el('input', { type: 'number', min: '10', step: '50', value: String(st.capacityKN), onchange: (e) => { st.capacityKN = clamp(num(e.target.value, 1000), 10, 50000); renderPage(); } })]),
          el('label', {}, ['Stroke (mm)', el('input', { type: 'number', min: '5', step: '5', value: String(st.strokeMm), onchange: (e) => { st.strokeMm = clamp(num(e.target.value, 70), 5, 1000); renderPage(); } })]),
          el('label', {}, ['Speed (SPM)', el('input', { type: 'number', min: '1', step: '5', value: String(st.spm), onchange: (e) => { st.spm = clamp(num(e.target.value, 90), 1, 600); renderPage(); } })]),
        ]),
        el('div', {}, [
          el('div', { class: 'fs-lbl' }, 'Punch Velocity vs Crank Angle'),
          el('canvas', { id: 'fsVelCv', width: 290, height: 170, class: 'fs-cv' }),
          el('div', { class: `fs-banner ${stSum.status.toLowerCase()}`, style: 'margin-top:8px;' },
            `Peak ${stSum.peakForceKN.toFixed(1)} kN / ${stSum.capacityKN} kN (${stSum.utilPct.toFixed(1)}%) — ${stSum.status}: ${stSum.notes.join(' · ')}`),
          el('div', { class: 'fs-muted', style: 'margin-top:6px;' }, `${stSum.partIn} → ${stSum.partOut} mm`),
        ]),
      ]),
    ]);
    setTimeout(() => drawVelocityChart(wrap.querySelector('#fsVelCv'), st), 0);
    return wrap;
  }

  /* defects and tool life of one stage, as a list with badges */
  function checkList(st) {
    const FC = checksOf(); if (!FC) return null; const q = FC.all({ stages: [st] }, project)[0];
    return el('div', { class: 'fs-checklist' }, [
      ...q.checks.map((c) => el('div', { style: 'display:flex;gap:8px;align-items:baseline;margin:3px 0;font-size:11.5px;' }, [el('span', { class: `fs-badge ${c.status.toLowerCase()}`, style: 'flex:0 0 58px;box-sizing:border-box;text-align:center;' }, c.status), el('span', {}, [el('b', {}, `${c.title}: `), c.text])])),
      el('div', { class: 'fs-muted', style: 'margin-top:4px;' }, `${FC.DISCLAIMER} OPEN means: not looked at.`),
    ]);
  }

  function pageView2D() {
    const sum = calcMultiStage(project);
    const st = sum.stages[clamp(activeStageIdx, 0, sum.stages.length - 1)];
    const wrap = el('div', {}, [
      el('div', { class: 'fs-row', style: 'justify-content:space-between;' }, [
        el('div', { class: 'fs-row' }, [
          el('button', { id: 'fsPlay', class: 'fs-pri', onclick: () => (simPlaying ? stopSim() : startSim()) }, simPlaying ? '⏸ Pause' : '▶ Play'),
          el('button', { onclick: () => { stopSim(); simFrac = 0; const sl = modal.querySelector('#fsStroke'); if (sl) sl.value = '0'; draw2DView(); } }, 'Reset'),
          el('select', { onchange: (e) => { activeStageIdx = +e.target.value; renderPage(); } },
            project.stages.map((s, i) => el('option', { value: String(i), selected: i === activeStageIdx }, `Stage ${i + 1}: ${s.name}`))),
          el('select', { onchange: (e) => { simField = e.target.value; draw2DView(); } }, [
            el('option', { value: 'strain', selected: simField === 'strain' }, 'Effective Strain'),
            el('option', { value: 'stress', selected: simField === 'stress' }, 'Effective Stress'),
            el('option', { value: 'flow', selected: simField === 'flow' }, 'Material Flow'),
          ]),
          el('label', { style: 'display:flex;align-items:center;gap:3px;font-size:11px;' }, [
            el('input', { type: 'checkbox', checked: showGrainFlow, onchange: (e) => { showGrainFlow = e.target.checked; draw2DView(); } }),
            'Grain Flow',
          ]),
        ]),
        el('div', { class: `fs-badge ${st.status.toLowerCase()}` }, `${st.status} · ${st.utilPct.toFixed(0)}% press`),
      ]),
      el('div', { class: 'fs-row', style: 'margin:6px 0;' }, [
        el('span', { class: 'fs-lbl', style: 'margin:0;' }, 'Stroke'),
        el('input', { id: 'fsStroke', type: 'range', min: '0', max: '100', value: String(Math.round(simFrac * 100)), style: 'flex:1;', oninput: (e) => { stopSim(); simFrac = +e.target.value / 100; draw2DView(); } }),
        el('b', { id: 'fsPct', style: 'width:38px;text-align:right;' }, `${Math.round(simFrac * 100)}%`),
      ]),
      el('div', { id: 'fsExtraPhys', class: 'fs-banner', style: 'margin:0 0 6px;padding:4px 8px;font-size:11px;' }, '—'),
      el('div', { class: 'fs-split' }, [
        el('canvas', { id: 'fsCanvas2d', width: 390, height: 290, class: 'fs-cv' }),
        el('div', { style: 'display:flex;flex-direction:column;gap:8px;' }, [
          el('div', { class: 'fs-grid2' }, [
            el('div', { class: 'fs-metric' }, [el('span', {}, 'Force now'), el('b', { id: 'fsMForce' }, '—')]),
            el('div', { class: 'fs-metric' }, [el('span', {}, 'Total Strain ε'), el('b', { id: 'fsMStrain' }, '—')]),
            el('div', { class: 'fs-metric' }, [el('span', {}, 'Flow Stress σ'), el('b', { id: 'fsMStress' }, '—')]),
            el('div', { class: 'fs-metric' }, [el('span', {}, 'Work Energy'), el('b', { id: 'fsMEnergy' }, '—')]),
          ]),
          el('canvas', { id: 'fsForceCv', width: 250, height: 95, class: 'fs-cv' }),
          el('canvas', { id: 'fsFlowCv', width: 250, height: 95, class: 'fs-cv' }),
        ]),
      ]),
      el('div', { class: 'fs-lbl', style: 'margin-top:8px;' }, 'Defects & Tool Life'),
      el('div', { id: 'fsChecks2D' }, checkList(st)),
    ]);
    setTimeout(draw2DView, 0);
    return wrap;
  }

  /* The value of one node in the chosen field, its unit and the digits to show */
  const FEA_FIELDS = {
    mises: { unit: 'MPa', dig: 0, of: (n) => n.mises },
    peeq: { unit: 'PEEQ', dig: 2, of: (n) => n.peeq },
    disp: { unit: 'mm', dig: 2, of: (n) => Math.hypot(n.ux, n.uy, n.uz || 0) },
    safety: { unit: 'yield/σ', dig: 2, of: (n) => Math.min(5, yieldOf() / Math.max(1, n.mises)) },
    temp: { unit: '°C', dig: 0, of: (n) => feaMeta.tempC + window.FeaDeck.adiabaticRise(feaMeta.matKey, n.peeq, feaMeta.eps0) },
  };
  const yieldOf = () => (MATERIALS[(feaMeta && feaMeta.matKey) || project.matKey] || MATERIALS.C1018).yieldMPa;

  const feaOf = () => FEA_FIELDS[feaField === 'temp' && !feaMeta ? 'mises' : feaField];
  /* the colours mean the same in every time step */
  function feaRange() {
    const F = feaOf(), [, hi] = window.FeaView.range(feaModel, F.of);
    return { lo: feaField === 'temp' ? feaMeta.tempC : 0, hi: Math.max(hi, (feaField === 'temp' ? feaMeta.tempC : 0) + 1e-6) };
  }
  /* numbers that no metal has: the solver broke down */
  const broke = (r) => !(r.max_mises < 1e5 && r.max_disp < 1e4);
  function newResult(res, meta) {
    feaResult = res; feaMeta = { ...meta, when: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }; feaPick = null; feaLine = []; feaCut = 0; stopFea();
    feaModel = meta && meta.model ? meta.model : meta && meta.nBillet && window.FeaView ? window.FeaView[meta.solid ? 'solidModel' : 'model'](res, meta.nBillet) : null;
    if (feaModel && (!feaModel.tris.length || broke(res))) feaModel = null;
    feaFrame = feaModel ? feaModel.frames.length - 1 : 0;
  }

  function drawFeaCanvas(canvas) {
    if (!canvas || !feaModel || feaModel.solid) return;
    const FV = window.FeaView, ctx = canvas.getContext('2d', { willReadFrequently: true }), w = canvas.width, h = canvas.height, F = feaOf(), { lo, hi } = feaRange();
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#0f172a'; ctx.fillRect(0, 0, w, h);
    const box = { x: 16, y: 26, w: w - 116, h: h - 44 };
    feaView = FV.paint(ctx, feaModel, feaFrame, F.of, { lo, hi, flip: feaField === 'safety', cut: feaCut > 0 ? lo + feaCut * (hi - lo) : -Infinity, box });
    const B = FV.bounds(feaModel, [feaModel.frames[feaFrame]]);
    if (!(feaMeta.springback && feaModel.frames[feaFrame].time > 1)) {      // the dies
      ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 3;
      for (const [z, d] of [[B.minZ, 2], [B.maxZ, -2]]) { const y = feaView.toPixel(0, z)[1] + d; ctx.beginPath(); ctx.moveTo(box.x, y); ctx.lineTo(box.x + box.w, y); ctx.stroke(); }
    }
    const lx = w - 26, ly = 30, lh = h - 52;
    for (let i = 0; i < lh; i++) { const t = 1 - i / lh, c = FV.jet(feaField === 'safety' ? 1 - t : t); ctx.fillStyle = t < feaCut ? '#475569' : `rgb(${c.map(Math.round).join(',')})`; ctx.fillRect(lx, ly + i, 14, 1.5); }
    ctx.fillStyle = '#e2e8f0'; ctx.font = '17px system-ui'; ctx.textAlign = 'right'; ctx.fillText(F.unit, w - 8, 20);
    for (const q of [0, 0.5, 1]) ctx.fillText((lo + (hi - lo) * (1 - q)).toFixed(F.dig), lx - 5, ly + 6 + q * lh);
    ctx.textAlign = 'left'; const f = feaModel.frames[feaFrame];
    ctx.fillText(f.time > 1 ? 'dies taken away' : `stroke ${(f.time * (feaMeta.l0 - feaMeta.formedH)).toFixed(2)} mm (${(f.time * 100).toFixed(0)}%)`, 10, 20);
    const mark = (p, c) => { const [x, y] = feaView.toPixel(p[0], p[1]); ctx.strokeStyle = c; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.stroke(); return [x, y]; };
    if (feaPick) mark(feaPick, '#fff');
    const ends = feaLine.map((p) => mark(p, '#f0f')); if (ends.length === 2) { ctx.beginPath(); ctx.moveTo(...ends[0]); ctx.lineTo(...ends[1]); ctx.stroke(); }
  }
  /* what is known at the picked place, in words */
  function pickText() {
    if (!feaModel || feaModel.solid) return ''; if (!feaPick) return feaTool === 'path' ? 'Path: click the two ends of a line in the picture.' : 'Click in the picture for the values at that place.';
    const n = window.FeaView.sample(feaModel, feaFrame, feaPick[0], feaPick[1]); if (!n) return 'No metal at this place in this time step.';
    const T = feaMeta ? ` · ${FEA_FIELDS.temp.of(n).toFixed(0)} °C` : '';
    return `r ${n.r.toFixed(2)}, z ${n.z.toFixed(2)} mm · stress ${n.mises.toFixed(1)} MPa · plastic strain ${n.peeq.toFixed(3)} · moved ${FEA_FIELDS.disp.of(n).toFixed(3)} mm · yield/stress ${FEA_FIELDS.safety.of(n).toFixed(2)}${T}`;
  }
  /* the chosen value along the path */
  function drawPathChart(canvas) {
    if (!canvas || feaLine.length < 2) return;
    const ctx = canvas.getContext('2d'), w = canvas.width, h = canvas.height, F = feaOf(), P = window.FeaView.path(feaModel, feaFrame, feaLine[0], feaLine[1]), v = P.map((p) => (p.at ? F.of(p.at) : null)), ok = v.filter((x) => x != null);
    ctx.fillStyle = '#0f172a'; ctx.fillRect(0, 0, w, h); ctx.font = '10px system-ui'; ctx.fillStyle = '#94a3b8';
    if (!ok.length) { ctx.fillText('The line does not cross the part.', 12, h / 2); return; }
    const L = P[P.length - 1].s, top = Math.max(...ok) * 1.1 || 1, pad = { l: 42, r: 10, t: 20, b: 22 }, pw = w - pad.l - pad.r, ph = h - pad.t - pad.b;
    ctx.strokeStyle = '#334155'; ctx.strokeRect(pad.l, pad.t, pw, ph); ctx.fillText(top.toFixed(F.dig), 4, pad.t + 8); ctx.fillText('0', 28, pad.t + ph); ctx.fillText(`${F.unit} along the path, 0 to ${L.toFixed(2)} mm`, pad.l + 8, 13);
    ctx.strokeStyle = '#f0f'; ctx.lineWidth = 2; ctx.beginPath(); let on = false;
    P.forEach((p, i) => { if (v[i] == null) { on = false; return; } const x = pad.l + (p.s / L) * pw, y = pad.t + (1 - v[i] / top) * ph; if (on) ctx.lineTo(x, y); else ctx.moveTo(x, y); on = true; }); ctx.stroke();
  }
  /* picture, text and 3D view after a change */
  function showFrame() {
    const q = (x) => modal && modal.querySelector(x); if (!feaModel || !q('#fsFeaStep')) return;
    drawFeaCanvas(q('#fsFeaCv')); drawPathChart(q('#fsPathCv')); const f = feaModel.frames[feaFrame], near = (feaResult.forces || []).reduce((a, b) => (!a || Math.abs(b.time - f.time) < Math.abs(a.time - f.time) ? b : a), null);
    q('#fsFeaStep').value = String(feaFrame); q('#fsFeaStepTxt').textContent = `Step ${feaFrame + 1} of ${feaModel.frames.length}${near && f.time <= 1.0001 ? ` · ${near.force_kn.toFixed(1)} kN` : ''}`;
    q('#fsFeaPick').textContent = pickText(); if (V() && V().hasFeaMesh && V().hasFeaMesh()) applyFea3DOverlay();
  }
  function stopFea() { clearInterval(feaTimer); feaTimer = 0; }
  function playFea(done) {
    stopFea(); const n = feaModel.frames.length; feaFrame = 0; showFrame();
    feaTimer = setInterval(() => { if (!modal || !modal.querySelector('#fsFeaStep')) { stopFea(); return; } if (feaFrame >= n - 1) { stopFea(); if (done) done(); else renderPage(); return; } feaFrame++; showFrame(); }, Math.max(60, Math.min(250, 3000 / n)));
  }
  /* the time steps as a video of the picture */
  function saveFeaVideo() {
    const cv = modal.querySelector('#fsFeaCv'), type = typeof MediaRecorder === 'undefined' || !cv.captureStream ? '' : ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t));
    if (!type) { feaLog.push('This window cannot record video.'); renderPage(); return; }
    const rec = new MediaRecorder(cv.captureStream(30), { mimeType: type, videoBitsPerSecond: 4000000 }), parts = [];
    rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); }; rec.onstop = () => { downloadFile('cadora-forming.webm', new Blob(parts, { type: 'video/webm' }), 'video/webm'); renderPage(); };
    rec.start(); playFea(() => setTimeout(() => rec.stop(), 400));
  }

  function drawForceCompareChart(canvas, stageSum, feaForces) {
    if (!canvas || !stageSum) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#0f172a'; ctx.fillRect(0, 0, w, h);
    const pad = { l: 42, r: 10, t: 16, b: 22 };
    const pw = w - pad.l - pad.r, ph = h - pad.t - pad.b;
    const maxA = stageSum.curve.reduce((m, p) => Math.max(m, p.forceKN), 1);
    const maxF = (feaForces || []).reduce((m, p) => Math.max(m, p.force_kn || p.forceKN || 0), 0);
    const maxY = Math.max(10, maxA, maxF) * 1.15;
    ctx.strokeStyle = '#334155'; ctx.lineWidth = 1;
    ctx.strokeRect(pad.l, pad.t, pw, ph);
    ctx.fillStyle = '#94a3b8'; ctx.font = '9.5px system-ui';
    ctx.fillText(Math.round(maxY) + ' kN', 4, pad.t + 8);
    ctx.fillText('0', 24, pad.t + ph);
    ctx.fillText('Norm. Time (0 → 1)', pad.l + pw / 2 - 42, h - 5);
    /* Tier 1 Analytical (green) */
    ctx.strokeStyle = '#22c55e'; ctx.lineWidth = 2;
    ctx.beginPath();
    stageSum.curve.forEach((pt, i) => {
      const x = pad.l + pt.frac * pw;
      const y = pad.t + (1 - Math.min(1, pt.forceKN / maxY)) * ph;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
    /* Tier 2 CalculiX RF (orange) */
    if (feaForces && feaForces.length) {
      ctx.strokeStyle = '#f97316'; ctx.lineWidth = 2;
      ctx.beginPath();
      feaForces.forEach((pt, i) => {
        const t = clamp(Number(pt.time) || 0, 0, 1);
        const f = Number(pt.force_kn != null ? pt.force_kn : pt.forceKN) || 0;
        const x = pad.l + t * pw;
        const y = pad.t + (1 - Math.min(1, f / maxY)) * ph;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }
    ctx.fillStyle = '#22c55e'; ctx.fillText('— Tier 1 Analytical', pad.l + 4, 11);
    ctx.fillStyle = '#f97316'; ctx.fillText('— Tier 2 CalculiX RF', pad.l + 115, 11);
  }

  /* a 2D result is turned round its axis and shown with a quarter left open */
  function applyFea3DOverlay() {
    if (!feaResult || !V() || typeof V().setFeaMesh !== 'function') return false;
    const FV = window.FeaView, S = !feaModel ? feaResult.surface : feaModel.solid ? FV.solidSurface(feaModel, feaFrame) : FV.revolve(feaModel, feaFrame); if (!S) return false;
    const F = feaOf(), N = feaModel ? feaModel.frames[feaFrame].nodes : null;
    const values = N ? S.src.map((i) => F.of(N[i])) : S.mises.map((m, i) => F.of({ mises: m, peeq: S.peeq[i], ux: S.disp_mag[i], uy: 0, uz: 0 }));
    const { lo, hi } = feaModel ? feaRange() : { lo: 0, hi: values.reduce((a, b) => Math.max(a, b), 1e-6) };
    return V().setFeaMesh(S, { values, lo, hi, flip: feaField === 'safety', cut: feaCut > 0 ? lo + feaCut * (hi - lo) : -Infinity, deformScale: feaScale, yieldMPa: yieldOf(), clipAxis: feaClipAxis, clipFrac: feaClipFrac });
  }
  /* opens the 3D view when it is not open yet */
  async function showIn3D() {
    let ok = applyFea3DOverlay();
    if (!ok && V() && V().setView) { V().setView('SW Isometric'); for (let i = 0; i < 100 && !ok; i++) { await new Promise((r) => setTimeout(r, 100)); ok = applyFea3DOverlay(); } }
    if (ok) V().zoomFeaMesh(); feaLog.push(ok ? 'Shown in the 3D view. Move this window aside to see it.' : 'The 3D view could not be opened.'); renderPage();
  }
  /* a click on the part in the 3D view shows its values instead of picking an object */
  function toggleProbe3D() {
    if (probe3D) { probe3D(); probe3D = null; return; }
    const cv = document.getElementById('cv3d'), tip = el('div', { id: 'fsTip', style: 'position:fixed;display:none;z-index:60;background:#fff;color:#111;border:1px solid #334155;border-radius:4px;padding:6px 8px;font:12px/1.45 system-ui;pointer-events:none;white-space:pre;' });
    const down = (e) => {
      if (e.button !== 0) return; const h = V().probeFeaAt(e.clientX, e.clientY); tip.style.display = h ? 'block' : 'none'; if (!h) return;
      e.preventDefault(); e.stopPropagation();
      tip.textContent = [
        `Stress ${h.mises.toFixed(1)} MPa`,
        `Plastic strain ${h.peeq.toFixed(3)}`,
        h.temp != null ? `Temp ${h.temp.toFixed(1)} °C` : null,
        h.damage != null ? `Damage ${(h.damage * 100).toFixed(1)}%` : null,
        h.hv != null ? `Hardness ${Math.round(h.hv)} HV` : null,
        `Moved ${h.disp.toFixed(3)} mm`,
        `Yield / stress ${h.safety.toFixed(2)}`,
        `x ${h.point[0].toFixed(2)}  y ${h.point[1].toFixed(2)}  z ${h.point[2].toFixed(2)}`,
      ].filter(Boolean).join('\n');
      const b = tip.getBoundingClientRect(); tip.style.left = `${Math.min(e.clientX + 14, window.innerWidth - b.width - 6)}px`; tip.style.top = `${Math.min(e.clientY + 14, window.innerHeight - b.height - 6)}px`;
    };
    document.body.appendChild(tip); cv.addEventListener('pointerdown', down, true); probe3D = () => { cv.removeEventListener('pointerdown', down, true); tip.remove(); };
  }

  /* Programs from outside and their mesh are not offered in the app. The code stays for our own comparisons (see the tests), which set this before the page is opened. */
  const outside = () => typeof window !== 'undefined' && window.CadoraOutsideSolver === true;

  function pageView3D() {
    const D = (typeof window !== 'undefined' && window.WebCADDesktop) || null;
    const FD = (typeof window !== 'undefined' && window.FeaDeck) || (typeof FeaDeck !== 'undefined' ? FeaDeck : null);
    const hasBridge = Boolean(outside() && D && typeof D.feaDetect === 'function');
    const st = project.stages[clamp(activeStageIdx, 0, project.stages.length - 1)];
    const stageSum = calcMultiStage(project).stages[clamp(activeStageIdx, 0, project.stages.length - 1)];

    const launch = (cmd) => {
      if (typeof AssemblyAnim !== 'undefined' && AssemblyAnim.openPanel) {
        AssemblyAnim.openPanel({ explode: cmd === 'EXPLODEVIEW' });
        if (W() && W().log) W().log(`Opened ${cmd} for 3D motion & WebM video export.`);
      } else if (W() && W().run) W().run(cmd);
    };

    const refreshTools = async () => {
      if (!hasBridge) return;
      feaSelfTest = null; if (window.FeaSolve) window.FeaSolve.reset();
      try { feaTools = await D.feaDetect(); } catch (e) { feaLog.push(`Detect error: ${e}`); }
      renderPage();
    };
    const chooseTool = async (tool) => {
      if (!hasBridge) return;
      feaSelfTest = null; if (window.FeaSolve) window.FeaSolve.reset();
      try { feaTools = await D.feaChooseTool(tool); } catch (e) { feaLog.push(`Select error: ${e}`); }
      renderPage();
    };
    /* The stage as it really starts: size and strain that the earlier stages left */
    const sp = stageSum.params;
    const maxRed = FD ? FD.MAX_AXISYM_REDUCTION : 0.75;
    const apart = Boolean(feaMeta && feaMeta.formulaKN && feaMeta.reached > 0.999 && Math.abs(feaMeta.peak / feaMeta.formulaKN - 1) > 0.1);      // solver and formula do not agree
    const why2D = sp.mode === 'extrude' ? 'The 2D solver model is for heading and upsetting: it cannot extrude.'
      : sp.reduction > maxRed ? `The 2D solver model was checked up to ${Math.round(maxRed * 100)}% height reduction; this stage has ${Math.round(sp.reduction * 100)}%.` : '';
    const p2D = () => ({ d0: sp.d0, l0: sp.l0, eps0: sp.eps0, matKey: sp.matKey, tempC: sp.tempC, reduction: sp.reduction, friction: sp.friction, meshDensity: feaDensity });
    const deck2D = () => FD.buildAxisymDeck(p2D());
    const stageKey = checksOf().stageKey(sp);
    const meta2D = () => ({ key: stageKey, label: `Stage ${stageSum.index}`, formulaKN: stageSum.peakForceKN, matKey: sp.matKey, tempC: sp.tempC, eps0: sp.eps0, l0: sp.l0, formedH: sp.l0 * (1 - sp.reduction), nBillet: FD.axisymMesh({ d0: sp.d0, l0: sp.l0, meshDensity: feaDensity }).nodes.length });
    /* height on the axis of the part that is shown */
    const freeHeight = () => { const ax = feaResult.nodes.filter((n) => n.id <= feaMeta.nBillet && n.x < 1e-6).map((n) => n.y + n.uy); return Math.max(...ax) - Math.min(...ax); };
    const peakOf = (res) => (res.forces || []).reduce((m, p) => Math.max(m, p.force_kn || 0), 0);

    /* every job goes this way: another equation solver when CalculiX dies at the very beginning */
    const askCcx = (id, text, seconds) => (window.FeaSolve ? window.FeaSolve.ask((t, s) => D.feaRunCcx(id, t, s), text, seconds, (t) => { feaLog.push(t); renderPage(); }) : D.feaRunCcx(id, text, seconds));
    const runCcxDeck = async (inpText, label, meta) => {
      if (!hasBridge || feaBusy) return;
      feaBusy = true;
      feaJobId = `fea-${Date.now()}`;
      feaLog = [`Starting CalculiX (${label})...`];
      renderPage();
      try {
        let res, renewed = null; const ask = (text) => askCcx(feaJobId, text, 300);
        if (meta.remesh && feaRemesh && window.FeaRemesh) {
          const R = await window.FeaRemesh.run(meta.remesh, ask, (t) => { feaLog.push(t); renderPage(); }); res = R.plain || R.res;
          if (!R.plain) { renewed = R.log; meta = { ...meta, model: R.model }; }
          if (!R.plain) feaLog.push(`Mesh: ${R.log.remeshed} time${R.log.remeshed === 1 ? '' : 's'} new · smallest angle ${R.log.angle.toFixed(0)}° · longest to shortest side ${R.log.aspect.toFixed(1)}${R.log.good ? '' : `. Some elements are still too skew at the end: take the last part of the stroke with care.`}`);
        } else res = await ask(inpText);
        const peak = peakOf(res);
        const reached = (meta.springback ? res.last_time || 0 : (res.forces || []).reduce((m, p) => Math.max(m, p.time || 0), 0)) / (meta.springback ? 2 : 1);
        if (meta.selfTest) {
          /* second part, with friction: other equations, solved by another part of CalculiX */
          const right = Math.abs(peak / meta.formulaKN - 1) < 0.03 && reached > 0.999, rub = right ? await ask(FD.buildSelfTestDeck(true)) : null, rubKN = rub ? peakOf(rub) : 0, rubTo = rub ? (rub.forces || []).reduce((m, p) => Math.max(m, p.time || 0), 0) : 0, good = right && rubTo > 0.999 && Math.abs(rubKN / FD.SELF_TEST_FRICTION_KN - 1) < 0.03;
          const msg = good
            ? `Self-test PASSED: solver ${peak.toFixed(2)} kN, exact ${meta.formulaKN.toFixed(2)} kN. With friction ${rubKN.toFixed(2)} kN, expected ${FD.SELF_TEST_FRICTION_KN.toFixed(2)} kN.`
            : right ? `Self-test FAILED with friction: ${rubKN.toFixed(2)} kN instead of ${FD.SELF_TEST_FRICTION_KN.toFixed(2)} kN (reached ${(rubTo * 100).toFixed(0)}%). Without friction it is right. Do not use the results of this solver version.`
            : `Self-test FAILED: solver ${peak.toFixed(2)} kN, exact ${meta.formulaKN.toFixed(2)} kN (reached ${(reached * 100).toFixed(0)}%). Do not use the results of this solver version.`; if (rub) res = rub;
          feaSelfTest = { ok: good, text: msg };
          feaLog.push(msg);
          if (!good && res.log_tail) feaLog.push(...String(res.log_tail).split(/\r?\n/).filter((l) => l.trim()).slice(-6));
          return;
        }
        newResult(res, { ...meta, peak, reached, renewed: renewed ? renewed.remeshed : 0 });
        if (checksOf() && meta.remesh && feaModel) {
          const f = checksOf().summary({ params: { ...sp }, mesh: renewed ? renewed.mesh : FD.axisymMesh(meta.remesh), nodes: feaModel.frames[feaModel.frames.length - 1].nodes, peakKN: peak, reached, renewed: feaMeta.renewed, good: !renewed || renewed.good, density: meta.remesh.meshDensity });
          project.feaSummary = [...(project.feaSummary || []).filter((q) => q.key !== f.key), f].slice(-8);
        }
        if (reached < 0.999) {
          feaLog.push(`The solver stopped at ${(reached * 100).toFixed(0)}% of the stroke: the result is not the finished stage.`);
          if (res.log_tail) feaLog.push(...String(res.log_tail).split(/\r?\n/).filter((l) => l.trim()).slice(-6));
        }
        feaLog.push(`Solved in ${(res.elapsed_ms / 1000).toFixed(2)} s · ${res.nodes.length} nodes · Max von Mises ${res.max_mises.toFixed(1)} MPa · Max PEEQ ${res.max_peeq.toFixed(3)}`);
        if (W() && W().log) W().log(`CalculiX finished: max von Mises ${res.max_mises.toFixed(1)} MPa.`);
      } catch (e) {
        feaLog.push(`Error: ${e}`);
      } finally {
        feaBusy = false;
        feaJobId = '';
        renderPage();
      }
    };
    /* the solids of the drawing: which one is what comes from page 3 */
    const run3D = async () => {
      if (!hasBridge || feaBusy || !window.Fea3D) return;
      const F3 = window.Fea3D, ROLE = { 'Upper Punch': 'punch', 'Workpiece / Billet': 'billet', 'Lower Die Insert': 'die', 'Shrink Ring': 'die', 'Ejector Pin': 'die' };
      feaBusy = true; feaJobId = `fea3d-${Date.now()}`; const id = feaJobId; feaLog = []; const say = (t) => { feaLog.push(t); renderPage(); };
      try {
        const drawn = new Map(W().doc.entities.filter((e) => e.type === 'solid').map((e) => [String(e.id), e]));
        for (const [q, what] of [['billet', 'Workpiece / Billet'], ['punch', 'Upper Punch'], ['die', 'Lower Die Insert']]) if (!project.tooling.some((t) => ROLE[t.role] === q && drawn.has(String(t.id)))) throw new Error(`no solid has the role "${what}". Import the solids on page 3 and give every one its role`);
        if (!V() || !V().solidInfos) throw new Error('the 3D view is not available');
        const shown = () => new Set(V().solidInfos().map((q) => String(q.id))), ready = () => { const on = shown(); return project.tooling.every((t) => !ROLE[t.role] || !drawn.has(String(t.id)) || on.has(String(t.id))); };
        if (!ready() && V().setView) { V().setView('SW Isometric'); for (let i = 0; i < 100 && !ready(); i++) await new Promise((done) => setTimeout(done, 100)); }
        if (!ready()) throw new Error('a solid with a role is not shown in the 3D view: turn its layer on');
        const mm = Ent.mm(), infos = new Map(V().solidInfos().map((q) => [String(q.id), { ...q, center: q.center.map((v) => v * mm), size: q.size.map((v) => v * mm) }]));      // everything here is calculated in millimetres
        const solids = project.tooling.filter((t) => ROLE[t.role] && infos.has(String(t.id)) && drawn.has(String(t.id))).map((t) => ({ ...infos.get(String(t.id)), role: ROLE[t.role], name: t.name, ent: drawn.get(String(t.id)) }));
        const parts = Solid3D.inMM(solids.map((s) => s.ent)), K = window.Kernel, exact = K && K.ok() && parts.every((e) => K.hasBrep(e)) && K.attempt('STEP export', () => K.toSTEP(parts.map((e, i) => ({ shape: K.shapeOf(e), name: `Solid ${i + 1}` }))));
        const step = exact ? (typeof exact === 'string' ? exact : await new Blob([exact]).text()) : StepExport.toSTEP(parts, 'Cadora');
        say(`Meshing ${solids.length} solids with gmsh...`);
        const geo = F3.meshGeo(solids, feaDensity), mesh = F3.readMesh(...await D.feaMesh3D(id, step, [geo.billet, geo.tools])), plan = F3.plan(mesh, solids), stroke = stroke3D || sp.l0 * sp.reduction;
        if (stroke > 0.75 * plan.height) throw new Error(`a stroke of ${stroke.toFixed(1)} mm is too much for a workpiece of ${plan.height.toFixed(1)} mm`);
        const deck = F3.deck(mesh, plan, { matKey: sp.matKey, tempC: sp.tempC, eps0: sp.eps0, friction: sp.friction, strokeMm: stroke, springback: spring3D }); deck3D = deck.text;
        for (const [q, name] of [[plan.toPunch, 'punch'], [plan.toDie, 'die']]) if (Math.abs(q) > 0.005) feaLog.push(`The ${name} was ${q.toFixed(2)} mm away from the workpiece: moved until it touches.`);
        say(`Punch along ${'XYZ'[plan.axis]}, stroke ${stroke.toFixed(2)} mm, ${deck.eBillet} elements. CalculiX needs some minutes...`);
        const res = await askCcx(id, deck.text, 4 * 3600), peak = peakOf(res), reached = spring3D ? (res.last_time || 0) / 2 : (res.forces || []).reduce((m, p) => Math.max(m, p.time || 0), 0);
        newResult(res, { ...meta2D(), solid: true, springback: spring3D, label: '3D', formulaKN: null, l0: stroke, formedH: 0, nBillet: deck.nBillet, peak, reached });
        if (reached < 0.999) feaLog.push(`The solver stopped at ${(reached * 100).toFixed(0)}% of the stroke: the result is not the finished part.`);
        feaLog.push(`3D solved in ${(res.elapsed_ms / 1000).toFixed(0)} s · force on the punch ${peak.toFixed(1)} kN · Show in 3D to see it.`);
      } catch (e) { feaLog.push(`3D FEA: ${e && e.message ? e.message : e}`); } finally { feaBusy = false; feaJobId = ''; renderPage(); }
    };

    if (hasBridge && !feaTools) setTimeout(refreshTools, 0);

    const toolBadge = (t, name) => {
      const ok = t && t.found;
      return el('span', { class: `fs-badge ${ok ? 'pass' : 'warn'}` }, `${name}: ${ok ? (t.version || 'Found') : 'Not found'}`);
    };
    const broken = Boolean(feaResult && broke(feaResult));
    const urgentLog = Boolean(feaLog.length && (!feaResult || feaBusy || (feaMeta && feaMeta.reached < 0.999) || feaLog.some((l) => /Error|FAILED|stopped|cancelled/i.test(l))));
    const logBox = () => el('pre', { style: 'margin:8px 0 0;padding:6px;background:#0f172a;color:#e2e8f0;font:10.5px/1.35 monospace;border-radius:4px;max-height:110px;overflow:auto;' }, feaLog.slice(-12).join('\n'));

    const wrap = el('div', {}, [
      el('h3', { class: 'fs-h3' }, '3D Assembly Preview & Simulation'),
      el('div', { class: 'fs-card', style: 'margin-bottom:8px;cursor:default;' }, [
        el('div', { class: 'fs-card-t' }, 'Live 3D Motion & Exploded Tooling Video'),
        el('div', { class: 'fs-card-d' }, `Currently mapped ${project.tooling.length} solid(s). Launch ANIMATE / EXPLODEVIEW for exploded views and offline cadora-assembly.webm video export.`),
        el('div', { class: 'fs-row', style: 'margin-top:6px;' }, [
          el('button', { class: 'fs-pri', onclick: () => launch('ANIMATE') }, '▶ Open ANIMATE (WebM)'),
          el('button', { onclick: () => launch('EXPLODEVIEW') }, '⤢ EXPLODEVIEW'),
          el('button', { onclick: syncSolidsFrom3D }, '↻ Refresh 3D Solids'),
        ]),
      ]),
      !outside() ? el('div', { class: 'fs-card', style: 'margin-bottom:8px;cursor:default;' }, [
        el('div', { class: 'fs-card-t' }, 'Press a headed part by calculation'),
        el('div', { class: 'fs-card-d' }, 'Auto Stages presses every blow of a cold headed part with the solver of Cadora. Nothing else has to be installed.'),
        el('div', { class: 'fs-row', style: 'margin-top:6px;' }, [el('button', { id: 'fsToStages', class: 'fs-pri', onclick: () => { if (window.PartToForge) { closeModal(); window.PartToForge.openModal(); } } }, 'Open Auto Stages')]),
      ]) : null,
      !outside() ? (() => {
        const PTF = typeof window !== 'undefined' ? window.PartToForge : null;
        const FT = typeof window !== 'undefined' ? window.ForgeTools : null;
        const pack = PTF && PTF.getLastSim && PTF.getLastSim();
        if (!pack || !pack.sim || !FT || !FT.toView3DSurface) return null;
        const steps = FT.steps(pack.sim); if (!steps.length) return null;
        if (feaFrame >= steps.length) feaFrame = steps.length - 1;
        const pushOwn3D = () => {
          if (!V() || typeof V().setFeaMesh !== 'function') return false;
          const fld = ['temp', 'damage', 'hv', 'disp'].includes(feaField) ? feaField : 'strain';
          const S = FT.toView3DSurface(pack.sim, pack.job, { step: feaFrame, open: true, field: fld });
          if (!S) return false;
          const lo = fld === 'temp' ? Math.max(20, (pack.job.tempC || 20) - 20) : fld === 'hv' ? 80 : 0;
          const hi = fld === 'temp' ? Math.max(100, ...pack.sim.runs.map((r) => r.maxTempC || 100)) : fld === 'damage' ? 1.0 : fld === 'hv' ? 350 : 2.0;
          return V().setFeaMesh(S, { values: S.values, lo, hi, cut: feaCut > 0 ? lo + feaCut * (hi - lo) : -Infinity, deformScale: feaScale, yieldMPa: S.yieldMPa, clipAxis: feaClipAxis, clipFrac: feaClipFrac });
        };
        const cvPath = el('canvas', { id: 'fsOwnPathCv', width: 320, height: 120, class: 'fs-cv', style: 'margin-top:6px;' });
        const stepTxt = el('span', { class: 'fs-stat' }, `Step ${feaFrame + 1}/${steps.length} · ${steps[feaFrame].name}`);
        const paintOwnPath = () => {
          const body = steps[feaFrame].body, rMax = Math.max(5, ...body.planes[0].p.map((q) => q[0])), zMid = 0.5 * Math.max(4, ...body.planes[0].p.map((q) => q[1]));
          const P = FT.sectionPath(pack.sim, pack.job, feaFrame, [0, zMid], [rMax, zMid]);
          const fld = feaField === 'temp' ? 'temp' : feaField === 'damage' ? 'damage' : feaField === 'hv' ? 'hv' : 'peeq';
          const ctx = cvPath.getContext('2d'), w = cvPath.width, h = cvPath.height, vals = P.map((p) => (p.at ? p.at[fld] : null)), ok = vals.filter((x) => x != null);
          ctx.fillStyle = '#0f172a'; ctx.fillRect(0, 0, w, h); ctx.font = '10px system-ui'; ctx.fillStyle = '#94a3b8';
          if (!ok.length) { ctx.fillText('No data on radial path.', 10, h / 2); return; }
          const L = P[P.length - 1].s || 1, top = Math.max(...ok) * 1.1 || 1, pad = { l: 40, r: 8, t: 18, b: 18 }, pw = w - pad.l - pad.r, ph = h - pad.t - pad.b;
          ctx.strokeStyle = '#334155'; ctx.strokeRect(pad.l, pad.t, pw, ph); ctx.fillText(top.toFixed(2), 4, pad.t + 8); ctx.fillText(`${fld.toUpperCase()} radial path`, pad.l + 4, 12);
          ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 2; ctx.beginPath(); let on = false;
          P.forEach((p, i) => { if (vals[i] == null) { on = false; return; } const x = pad.l + (p.s / L) * pw, y = pad.t + (1 - vals[i] / top) * ph; if (on) ctx.lineTo(x, y); else ctx.moveTo(x, y); on = true; }); ctx.stroke();
        };
        setTimeout(paintOwnPath, 0);
        return el('div', { class: 'fs-card', style: 'margin-bottom:8px;cursor:default;' }, [
          el('div', { class: 'fs-card-t' }, `3D View & Post-Processing — ${pack.job.name || 'Headed Part'}`),
          el('div', { class: 'fs-row', style: 'margin-top:6px;flex-wrap:wrap;gap:6px;' }, [
            el('select', { onchange: (e) => { feaField = e.target.value; paintOwnPath(); if (V() && V().hasFeaMesh && V().hasFeaMesh()) pushOwn3D(); } }, [
              ['peeq', 'Plastic Strain (PEEQ)'], ['temp', 'Temperature °C'], ['damage', 'Ductile Damage'], ['hv', 'Hardness HV'], ['disp', 'Radial Spread'],
            ].map(([v, l]) => el('option', { value: v, selected: feaField === v }, l))),
            el('select', { onchange: (e) => { feaClipAxis = e.target.value; if (V() && V().hasFeaMesh && V().hasFeaMesh()) pushOwn3D(); } }, ['off', 'x', 'y', 'z'].map((ax) => el('option', { value: ax, selected: feaClipAxis === ax }, `Slice ${ax.toUpperCase()}`))),
            el('input', { type: 'range', min: '0', max: '100', value: String(Math.round(feaClipFrac * 100)), style: 'width:74px;', oninput: (e) => { feaClipFrac = +e.target.value / 100; if (V() && V().hasFeaMesh && V().hasFeaMesh()) pushOwn3D(); } }),
            el('label', {}, ['Hide below ', el('input', { type: 'range', min: '0', max: '95', value: String(Math.round(feaCut * 100)), style: 'width:74px;', oninput: (e) => { feaCut = +e.target.value / 100; if (V() && V().hasFeaMesh && V().hasFeaMesh()) pushOwn3D(); } })]),
            el('button', { class: 'fs-pri', onclick: async () => { let ok = pushOwn3D(); if (!ok && V() && V().setView) { V().setView('SW Isometric'); for (let i = 0; i < 40 && !ok; i++) { await new Promise((r) => setTimeout(r, 80)); ok = pushOwn3D(); } } if (ok && V().zoomFeaMesh) V().zoomFeaMesh(); } }, 'Show in 3D'),
            el('button', { class: probe3D ? 'fs-tab on' : '', onclick: () => { if (!V() || !V().hasFeaMesh || !V().hasFeaMesh()) pushOwn3D(); toggleProbe3D(); renderPage(); } }, 'Probe in 3D'),
            el('button', { onclick: () => { if (probe3D) toggleProbe3D(); if (V() && V().clearFeaMesh) V().clearFeaMesh(); renderPage(); } }, 'Clear 3D'),
          ]),
          el('div', { class: 'fs-row', style: 'margin-top:6px;' }, [
            el('label', {}, ['Time step ', el('input', { id: 'fsOwnStep', type: 'range', min: '0', max: String(steps.length - 1), value: String(feaFrame), style: 'width:150px;', oninput: (e) => { feaFrame = +e.target.value; stepTxt.textContent = `Step ${feaFrame + 1}/${steps.length} · ${steps[feaFrame].name}`; paintOwnPath(); if (V() && V().hasFeaMesh && V().hasFeaMesh()) pushOwn3D(); } })]),
            stepTxt,
          ]),
          cvPath,
        ]);
      })() : null,
      !outside() ? el('div', { class: 'fs-card', style: 'cursor:default;' }, [
        el('div', { class: 'fs-row' }, [el('label', {}, ['Stage ', el('select', { id: 'fsFeaStage', onchange: (e) => { activeStageIdx = +e.target.value; renderPage(); } },
          project.stages.map((q, i) => el('option', { value: String(i), selected: i === activeStageIdx }, `${i + 1}: ${q.name}`)))])]),
        el('div', { class: 'fs-lbl', style: 'margin-top:8px;' }, `Defects & Tool Life (Stage ${stageSum.index})`),
        checkList(stageSum),
      ]) : null,
      (() => {
        const F3D = typeof window !== 'undefined' ? window.Free3DSolver : null;
        const T3D = typeof window !== 'undefined' ? window.Tet3DSolver : null;
        const RS = typeof window !== 'undefined' ? window.RollingSolver : null;
        const MET = typeof window !== 'undefined' ? window.Metallurgy : null;
        const FSH = typeof window !== 'undefined' ? window.FractureShear : null;
        const CTF = typeof window !== 'undefined' ? window.CoupledToolFea : null;
        if (!F3D && !T3D && !RS && !MET && !FSH) return null;
        const runAdv = async () => {
          const spNow = stageSum.params;
          if (advTab === 'tet3d' && (T3D || (D && typeof D.formingSolveTet3D === 'function'))) {
            const solids = (V() && typeof V().solidInfos === 'function') ? V().solidInfos() : [];
            const findRole = (role) => {
              const tItem = project.tooling.find((q) => q.role === role);
              const s = tItem && solids.find((z) => z.id === tItem.id);
              return s && s.mesh && s.mesh.v && s.mesh.t ? s.mesh : null;
            };
            const wp = findRole('Workpiece / Billet'), up = findRole('Upper Punch'), lo = findRole('Lower Die Insert');
            const mRow = MATERIALS[spNow.matKey] || { K: 620, n: 0.25, E: 210000, nu: 0.3, Tm: 1500, Ccrit: 0.72, yieldMPa: 300 };
            let out = null;
            if (D && typeof D.formingSolveTet3D === 'function') {
              try {
                const nat = await D.formingSolveTet3D({
                  shape: advShape, lx_mm: spNow.d0 * 1.15, ly_mm: spNow.d0 * 0.78, lz_mm: spNow.l0,
                  reduction: spNow.reduction, friction: spNow.friction, k_mpa: mRow.K || 620, n_exp: mRow.n || 0.25,
                  e_mpa: mRow.E || 210000, nu: mRow.nu || 0.3, temp_c: spNow.tempC, tm_c: mRow.Tm || 1500, c_crit: mRow.Ccrit || 0.72,
                  workpiece_v: wp ? Array.from(wp.v) : null, workpiece_t: wp ? Array.from(wp.t) : null,
                  upper_die_v: up ? Array.from(up.v) : null, upper_die_t: up ? Array.from(up.t) : null,
                  lower_die_v: lo ? Array.from(lo.v) : null, lower_die_t: lo ? Array.from(lo.t) : null,
                });
                out = {
                  engine: `Native Rust (${nat.threads_used} threads)`,
                  shape: wp ? 'step_solid' : advShape,
                  tetCount: nat.tet_count, nodeCount: nat.node_count, totalSplits: nat.total_splits,
                  remeshEvents: nat.remesh_events, dieContacts: nat.die_contacts, peakForceKN: nat.peak_force_kn,
                  minTetQuality: nat.min_tet_quality, invertedTets: nat.inverted_tets, volumeErrPct: nat.volume_err_pct,
                  springback: {
                    maxSpringbackMm: nat.max_springback_mm, dzSpringbackMm: nat.dz_springback_mm,
                    residualMisesMaxMPa: nat.residual_mises_max_mpa,
                    residualMaxPrincipalMPa: nat.residual_max_principal_mpa,
                    residualMinCompMPa: nat.residual_min_comp_mpa,
                  },
                  surface: {
                    positions: nat.surface_positions, displacements: nat.surface_positions.map(() => 0),
                    mises: nat.surface_mises, peeq: nat.surface_peeq, temp: nat.surface_mises.map(() => spNow.tempC),
                    damage: nat.surface_peeq.map((p) => Math.min(1, p * 0.4)), hv: nat.surface_peeq.map(() => 180),
                    cracked: nat.surface_peeq.map(() => 0), disp_mag: nat.surface_disp_mag,
                    indices: nat.surface_indices, values: nat.surface_mises, yieldMPa: mRow.yieldMPa || 300,
                  },
                };
              } catch (e) { out = null; }
            }
            if (!out && T3D) {
              const rJs = T3D.forgeTet3D({
                shape: advShape, lx: spNow.d0 * 1.15, ly: spNow.d0 * 0.78, lz: spNow.l0,
                reduction: spNow.reduction, friction: spNow.friction, matKey: spNow.matKey, tempC: spNow.tempC,
                workpieceMesh: wp, upperDieMesh: up, lowerDieMesh: lo,
              });
              out = { ...rJs, engine: 'Cadora Tet3D Engine', surface: rJs.toView3DSurface('residual_mises') };
            }
            if (out) advRes = { tab: 'tet3d', out, surface: out.surface, lo: 0, hi: Math.max(200, out.springback.residualMisesMaxMPa) };
          } else if (advTab === 'free3d' && F3D) {
            const out = F3D.forge3D({ shape: advShape, lx: spNow.d0 * 1.15, ly: spNow.d0 * 0.78, lz: spNow.l0, reduction: spNow.reduction, friction: spNow.friction, matKey: spNow.matKey, tempC: spNow.tempC, cavityX: spNow.d0 * 1.45, cavityY: spNow.d0 * 1.1, flashGapMm: 0.8 });
            advRes = { tab: 'free3d', out, surface: out.toView3DSurface(out.frames.length - 1, 'peeq'), lo: 0, hi: 2.0 };
          } else if (advTab === 'rolling' && RS) {
            const thr = RS.simulateThreadRoll({ matKey: spNow.matKey, majorD: spNow.d0, pitch: 1.5, blankD: spNow.d0 - 0.6495 * 1.5, friction: spNow.friction, tempC: spNow.tempC });
            const ring = RS.simulateRingRoll({ matKey: spNow.matKey, od0: spNow.d0 * 4, id0: spNow.d0 * 2, h0: spNow.l0, od1: spNow.d0 * 6, tempC: Math.max(750, spNow.tempC) });
            const orb = RS.simulateRotary({ matKey: spNow.matKey, blankD: spNow.d0, flangeD: spNow.d0 * 1.9, h0: spNow.l0, tempC: spNow.tempC });
            advRes = { tab: 'rolling', thr, ring, orb };
          } else if (advTab === 'met' && MET) {
            const drx = MET.recrystallizeStep({ matKey: spNow.matKey, eps: Math.max(0.4, stageSum.maxStrain), edot: 12, tempC: spNow.tempC, dwellSec: 0.6 });
            const qch = MET.quenchTransform({ matKey: spNow.matKey, diamMm: spNow.d0, medium: 'oil' });
            const tbl = MET.buildFlowTable(spNow.matKey);
            const sigTbl = MET.evalFlowTable(tbl, Math.max(0.1, stageSum.maxStrain), 10, spNow.tempC);
            const stack = CTF ? CTF.solveCoupledStack({ pressKN: st.capacityKN, punchD: spNow.d0, rIn: spNow.d0 * 0.5, peakForceKN: stageSum.peakForceKN, borePressureMPa: stageSum.diePressureMPa, strokeMm: spNow.l0 * spNow.reduction }) : null;
            advRes = { tab: 'met', drx, qch, sigTbl, stack };
          } else if (advTab === 'shear' && FSH) {
            const cut = FSH.simulateCutoffShear({ matKey: spNow.matKey, wireD: spNow.d0, blankL: spNow.l0, clearancePct: 8, tempC: spNow.tempC });
            advRes = { tab: 'shear', cut };
          }
          renderPage();
        };
        const tabs = [['free3d', 'Free 3D Asymmetric'], ['tet3d', 'Tet 3D + Residual'], ['rolling', 'Thread / Ring / Orbital'], ['met', 'Metallurgy & Stack'], ['shear', 'Cutoff Shear']];
        return el('div', { class: 'fs-card', style: 'margin-top:8px;cursor:default;' }, [
          el('div', { class: 'fs-card-t' }, 'Estimates by formula & 3D Tet Springback (free 3D, tet3D residual, rolling, grain/quench, cutoff; not press-proven)'),
          el('div', { class: 'fs-row', style: 'margin-top:6px;flex-wrap:wrap;gap:6px;' }, [
            ...tabs.map(([k, lbl]) => el('button', { class: advTab === k ? 'fs-tab on' : '', onclick: () => { advTab = k; advRes = null; renderPage(); } }, lbl)),
            (advTab === 'free3d' || advTab === 'tet3d') ? el('select', { onchange: (e) => { advShape = e.target.value; } }, [['conrod', 'Conrod Preform'], ['bevel_gear', 'Bevel Gear Cavity'], ['l_bracket', 'L-Bracket'], ['cylinder', 'Cylinder']].map(([k, lbl]) => el('option', { value: k, selected: advShape === k }, lbl))) : null,
            el('button', { id: 'fsRunAdv', class: 'fs-pri', onclick: runAdv }, 'Run Preview'),
            advRes && advRes.surface ? el('button', { onclick: () => {
              if (V() && V().setFeaMesh) {
                V().setFeaMesh(advRes.surface, { values: advRes.surface.values, lo: advRes.lo || 0, hi: advRes.hi || 2.0, yieldMPa: advRes.surface.yieldMPa, clipAxis: feaClipAxis, clipFrac: feaClipFrac });
                if (V().zoomFeaMesh) V().zoomFeaMesh();
              }
            } }, 'Show 3D Field in 3D') : null,
          ]),
          advRes && advRes.tab === 'tet3d' ? el('div', { class: 'fs-card-d', style: 'margin-top:6px;' }, [
            el('div', {}, `${advRes.out.engine}: ${advRes.out.tetCount} tets (${advRes.out.totalSplits} adaptive splits, minQ ${advRes.out.minTetQuality}, inv ${advRes.out.invertedTets}) · BVH die contacts ${advRes.out.dieContacts} · peak ${advRes.out.peakForceKN} kN · vol err ${advRes.out.volumeErrPct}%`),
            el('div', {}, `Unloaded PCG Springback: max ${advRes.out.springback.maxSpringbackMm} mm (ΔZ ${advRes.out.springback.dzSpringbackMm} mm) · 6-Tensor Residual VM ${advRes.out.springback.residualMisesMaxMPa} MPa (MaxPrin +${advRes.out.springback.residualMaxPrincipalMPa} / MinComp ${advRes.out.springback.residualMinCompMPa} MPa)`),
          ]) : null,
          advRes && advRes.tab === 'free3d' ? el('div', { class: 'fs-card-d', style: 'margin-top:6px;' },
            `3D ${advRes.out.shape} (${advRes.out.elements} bricks, adaptive refines ${advRes.out.remeshed}): peak ${advRes.out.peakForceKN} kN · X×Y ${advRes.out.xSpanMm}×${advRes.out.ySpanMm} mm (asym ${advRes.out.asymmetryRatio}×) · flash ${(advRes.out.flashFraction * 100).toFixed(1)}% · vol drift ${advRes.out.volumeErrPct}% · cracked ${advRes.out.killedCount}`) : null,
          advRes && advRes.tab === 'rolling' ? el('div', { class: 'fs-card-d', style: 'margin-top:6px;' }, [
            el('div', {}, `Thread Roll (${advRes.thr.blankD} mm blank): ${advRes.thr.peakForceKN} kN · ${advRes.thr.peakTorqueNm} N·m · crest fill ${advRes.thr.crestFillPct}% · root residual ${advRes.thr.rootCompressiveResidualMPa} MPa (${advRes.thr.lapRisk})`),
            el('div', {}, `Ring Roll OD ${advRes.ring.od0}->${advRes.ring.od1} mm: radial ${advRes.ring.peakRadialKN} kN · axial ${advRes.ring.peakAxialKN} kN · wall red ${advRes.ring.wallReductionPct}% (${advRes.ring.fishTailStatus})`),
            el('div', {}, `Orbital Peen: ${advRes.orb.orbitalForceKN} kN vs closed ${advRes.orb.closedHeadingKN} kN (-${advRes.orb.forceReductionPct}% force)`),
          ]) : null,
          advRes && advRes.tab === 'met' ? el('div', { class: 'fs-card-d', style: 'margin-top:6px;' }, [
            el('div', {}, `Grain / DRX (${advRes.drx.regime}): Xtotal ${(advRes.drx.Xtotal * 100).toFixed(0)}% · grain ${advRes.drx.grainSizeUm} um (ASTM G ${advRes.drx.astmG}) · Tabular flow stress ${advRes.sigTbl} MPa`),
            el('div', {}, advRes.qch.hardened ? `Oil Quench: surface ${advRes.qch.surface.hrc} HRC / core ${advRes.qch.core.hrc} HRC · martensite ${(advRes.qch.surface.martensite * 100).toFixed(0)}% · warp ${advRes.qch.warpageMm} mm (${advRes.qch.crackRisk})` : advRes.qch.note),
            advRes.stack ? el('div', {}, `2-Way Tool Stack: coupled ${advRes.stack.coupledForceKN} kN · axial stretch ${advRes.stack.totalAxDeflectMm} mm · insert S-N ~${advRes.stack.cyclesInsert.toLocaleString('en-US')} cycles`) : null,
          ]) : null,
          advRes && advRes.tab === 'shear' ? el('div', { class: 'fs-card-d', style: 'margin-top:6px;' },
            `Moving-Knife Billet Cutoff (Ø${advRes.cut.wireD} mm): peak ${advRes.cut.peakShearKN} kN · rollover ${advRes.cut.rolloverMm} / burnish ${advRes.cut.burnishMm} / frac ${advRes.cut.fractureMm} / burr ${advRes.cut.burrMm} mm · squareness ${advRes.cut.squarenessDeg}° (${advRes.cut.status})`) : null,
        ]);
      })(),
      !outside() ? null : el('div', { class: 'fs-card', style: 'margin-bottom:8px;cursor:default;' }, [
        el('div', { class: 'fs-card-t' }, 'Tier 2 External FEA Setup (Gmsh + CalculiX ccx — User-Installed, Licence-Safe)'),
        el('div', { class: 'fs-card-d' }, hasBridge
          ? 'External CLI solvers run in isolated temp folders — zero GPL code bundled in Cadora. Install CalculiX (ccx) for 2D axisymmetric FEA and run the self-test once.'
          : 'Desktop Tauri bridge is unavailable in browser mode. Export ready-to-run CalculiX (.inp) and Gmsh (.geo) decks below.'),
        hasBridge ? el('div', { class: 'fs-row', style: 'margin-top:6px;' }, [
          toolBadge(feaTools && feaTools.ccx, 'CalculiX'),
          toolBadge(feaTools && feaTools.gmsh, 'Gmsh'),
          el('button', { onclick: () => chooseTool('ccx') }, 'Set ccx Path'),
          el('button', { onclick: () => chooseTool('gmsh') }, 'Set gmsh Path'),
          el('button', { onclick: refreshTools }, '↻ Re-detect'),
          el('button', { disabled: feaBusy || !(feaTools && feaTools.ready_axisym), onclick: () => FD && runCcxDeck(FD.buildSelfTestDeck(), 'Self-Test', { selfTest: true, formulaKN: FD.selfTestForceKN() }) }, 'Run Self-Test'),
        ]) : null,
        feaSelfTest ? el('div', { class: `fs-banner ${feaSelfTest.ok ? 'pass' : 'risk'}`, style: 'margin-top:6px;margin-bottom:0;' }, feaSelfTest.text) : null,
      ]),
      !outside() ? null : el('div', { class: 'fs-card', style: 'cursor:default;' }, [
        el('div', { class: 'fs-card-t' }, 'Solve Nonlinear FEA (2D Axisym CAX4 / Full 3D Gmsh+ccx) & Deck Export'),
        el('div', { class: 'fs-row', style: 'margin-top:6px;' }, [
          el('label', {}, ['Mesh ', el('select', { onchange: (e) => { feaDensity = e.target.value; } }, ['coarse', 'medium', 'fine'].map((d) => el('option', { value: d, selected: feaDensity === d }, d)))]),
          hasBridge ? el('label', { title: 'When the elements have become too skew, the formed part gets new ones and pressing goes on. Every new element keeps the strain of its place.' }, [el('input', { id: 'fsRemesh', type: 'checkbox', checked: feaRemesh, onchange: (e) => { feaRemesh = e.target.checked; } }), ' new mesh when needed (2D)']) : null,
          hasBridge ? el('button', {
            class: 'fs-pri',
            disabled: feaBusy || Boolean(why2D) || !(feaTools && feaTools.ready_axisym),
            onclick: () => FD && runCcxDeck(deck2D(), `Stage ${stageSum.index}`, { ...meta2D(), remesh: p2D() }),
          }, feaBusy ? 'Solving...' : `▶ Run 2D FEA (Stage ${stageSum.index})`) : null,
          hasBridge ? el('button', {
            disabled: feaBusy || Boolean(why2D) || !(feaTools && feaTools.ready_axisym),
            title: 'Forms the part, takes the dies away and shows the height and the stresses that are left',
            onclick: () => FD && runCcxDeck(FD.buildSpringbackDeck(p2D()), `Stage ${stageSum.index} + springback`, { ...meta2D(), springback: true }),
          }, '▶ Run Springback') : null,
          hasBridge ? el('button', {
disabled: feaBusy || !(feaTools && feaTools.ready_3d),
            title: 'Presses the solids of the drawing together: roles from page 3',
            onclick: run3D,
          }, '▶ Run 3D FEA (Gmsh+ccx)') : null,
          feaBusy && hasBridge ? el('button', { onclick: () => D.feaCancel(feaJobId) }, 'Cancel') : null,
          el('button', { disabled: Boolean(why2D), onclick: () => FD && downloadFile('cadora-axisym.inp', deck2D(), 'text/plain') }, 'Export 2D .inp'),
          deck3D ? el('button', { onclick: () => downloadFile('cadora-3d.inp', deck3D, 'text/plain') }, 'Export 3D .inp') : null,
          el('button', { onclick: () => { if (FD && FD.buildBenchmarkDeck) { const bm = FD.buildBenchmarkDeck('upset'); downloadFile('cadora-bench-upset.inp', bm.inp, 'text/plain'); } } }, 'Benchmark: Upset'),
          el('button', { onclick: () => { if (FD && FD.buildBenchmarkDeck) { const bm = FD.buildBenchmarkDeck('ring'); downloadFile('cadora-bench-ring.inp', bm.inp, 'text/plain'); } } }, 'Benchmark: Ring'),
          el('button', { onclick: () => { if (FD && FD.buildShrinkFitDeck) { downloadFile('cadora-bench-shrink.inp', FD.buildShrinkFitDeck({ rInner: Math.max(1, project.d0 * 0.5), rInterface: project.d0 * 1.2, rOuter: project.d0 * 2.4, interferenceMm: project.moldFit.interferenceMm }), 'text/plain'); } } }, 'Benchmark: Shrink'),
          el('button', { disabled: Boolean(why2D), onclick: () => FD && downloadFile('cadora-springback.inp', FD.buildSpringbackDeck(p2D()), 'text/plain') }, 'Export Springback .inp'),
        ]),
        el('div', { class: 'fs-row', style: 'margin-top:6px;' }, [
          el('label', {}, ['Stage ', el('select', { id: 'fsFeaStage', onchange: (e) => { activeStageIdx = +e.target.value; renderPage(); } },
            project.stages.map((q, i) => el('option', { value: String(i), selected: i === activeStageIdx }, `${i + 1}: ${q.name}`)))]),
          el('span', { class: 'fs-muted' }, `Starts as Ø${sp.d0.toFixed(1)}×${sp.l0.toFixed(1)} mm, earlier strain ${sp.eps0.toFixed(2)}. Flat rigid dies with friction μ ${sp.friction}.`),
        ]),
        why2D ? el('div', { class: 'fs-banner warn', style: 'margin-top:6px;' }, why2D) : null,
        hasBridge ? el('div', { class: 'fs-row', style: 'margin-top:6px;' }, [
          el('label', {}, ['3D stroke mm ', el('input', { id: 'fsStroke3D', type: 'number', step: '0.5', min: '0.1', value: (stroke3D || sp.l0 * sp.reduction).toFixed(2), style: 'width:74px;', onchange: (e) => { stroke3D = clamp(num(e.target.value, 0), 0, 500) || null; } })]),
          el('label', {}, [el('input', { type: 'checkbox', checked: spring3D, onchange: (e) => { spring3D = e.target.checked; } }), ' then springback (3D)']),
          el('span', { class: 'fs-muted' }, '3D: the solids of the drawing as they stand, with the roles from page 3. The tools are rigid; material, friction and earlier strain are those of the stage.'),
        ]) : null,
        feaResult && feaMeta ? el('div', { class: `fs-banner ${feaMeta.key !== stageKey || feaMeta.reached < 0.999 || apart || broken ? 'warn' : 'pass'}`, style: 'margin-top:6px;' },
          `${feaMeta.label}: solver ${feaMeta.peak.toFixed(1)} kN${feaMeta.formulaKN ? `, formula ${feaMeta.formulaKN.toFixed(1)} kN` : ' on the punch'}`
          + (apart ? ` · ${(Math.abs(feaMeta.peak / feaMeta.formulaKN - 1) * 100).toFixed(0)}% apart: plan with the higher load` : '')
          + (feaMeta.reached < 0.999 ? ` (STOPPED at ${(feaMeta.reached * 100).toFixed(0)}% of the stroke: no result of this stage, do not use the load)` : '')
          + (feaMeta.springback && !feaMeta.solid && !broken && feaMeta.reached > 0.999 ? ` · height in the dies ${feaMeta.formedH.toFixed(3)} mm, after springback ${freeHeight().toFixed(3)} mm (colours: what is left after unloading)` : '')
          + (feaMeta.key !== stageKey ? ' — solved before the stage was changed: run it again' : '')) : null,
        feaResult && feaMeta && feaMeta.when ? el('div', { class: 'fs-muted' }, `Result of the run at ${feaMeta.when}.`) : null,
        urgentLog ? logBox() : null,
        feaResult && broken ? el('div', { class: 'fs-muted', style: 'margin-top:8px;' }, 'The solver broke down: its last picture has no usable numbers and is not shown.') : feaResult ? el('div', { style: 'margin-top:8px;' }, [
          el('div', { class: 'fs-row', style: 'margin-bottom:6px;' }, [
            el('div', { class: 'fs-badge pass' }, `Max von Mises: ${feaResult.max_mises.toFixed(1)} MPa`),
            el('div', { class: 'fs-badge warn' }, `Max PEEQ: ${feaResult.max_peeq.toFixed(3)}`),
            el('div', { class: 'fs-badge' }, `Max Disp: ${feaResult.max_disp.toFixed(2)} mm`),
            el('select', { id: 'fsFeaField', onchange: (e) => { feaField = e.target.value; showFrame(); if (!feaModel) applyFea3DOverlay(); } }, [
              el('option', { value: 'mises', selected: feaField === 'mises' }, 'von Mises Stress'),
              el('option', { value: 'peeq', selected: feaField === 'peeq' }, 'Plastic Strain (PEEQ)'),
              el('option', { value: 'disp', selected: feaField === 'disp' }, 'Displacement'),
              el('option', { value: 'safety', selected: feaField === 'safety' }, 'Safety Factor'),
              feaMeta ? el('option', { value: 'temp', selected: feaField === 'temp' }, 'Temperature, no heat lost') : null,
            ]),
            el('select', { onchange: (e) => { feaScale = +e.target.value; applyFea3DOverlay(); } }, [0, 1, 2, 5].map((sc) => el('option', { value: String(sc), selected: feaScale === sc }, `Scale ${sc}×`))),
            el('select', { onchange: (e) => { feaClipAxis = e.target.value; applyFea3DOverlay(); } }, ['off', 'x', 'y', 'z'].map((ax) => el('option', { value: ax, selected: feaClipAxis === ax }, `Clip ${ax.toUpperCase()}`))),
            el('input', { type: 'range', min: '0', max: '100', value: String(Math.round(feaClipFrac * 100)), style: 'width:80px;', oninput: (e) => { feaClipFrac = +e.target.value / 100; applyFea3DOverlay(); } }),
            feaResult.surface ? el('button', { onclick: showIn3D }, 'Show in 3D') : null,
            feaResult.surface ? el('button', { class: probe3D ? 'fs-tab on' : '', onclick: () => { toggleProbe3D(); renderPage(); } }, 'Probe in 3D') : null,
            feaResult.surface ? el('button', { onclick: () => { if (probe3D) toggleProbe3D(); if (V() && V().clearFeaMesh) V().clearFeaMesh(); renderPage(); } }, 'Clear 3D') : null,
            feaResult.surface ? el('button', { onclick: () => { const FP = (typeof window !== 'undefined' && window.FeaPhysics) || null; if (FP) downloadFile('cadora-fea-deformed.stl', FP.buildSTLFromSurface(!feaModel ? feaResult.surface : feaModel.solid ? window.FeaView.solidSurface(feaModel, feaFrame) : window.FeaView.revolve(feaModel, feaFrame, 72, 2 * Math.PI), feaScale, 'cadora_fea_deformed'), 'model/stl'); } }, 'Export STL') : null,
            el('button', { title: 'The numbers of the solved stages, never the mesh', onclick: () => {
              if (W() && W().doc) {
                W().doc.formingProject = sanitizeProject(project);
                if (W().markDirty) W().markDirty();
                if (W().log) W().log('The study and the numbers of its solved stages are kept in the drawing.');
              }
            } }, 'Save Summary'),
          ]),
          el('div', { class: 'fs-split' }, [
            feaModel && !feaModel.solid ? el('canvas', { id: 'fsFeaCv', width: 720, height: 400, class: 'fs-cv', style: 'cursor:crosshair;', onclick: (e) => {
              const c = e.currentTarget, p = feaView.toPart((e.offsetX * c.width) / c.clientWidth, (e.offsetY * c.height) / c.clientHeight);
              if (feaTool === 'path') { feaLine = feaLine.length === 1 ? [feaLine[0], p] : [p]; if (feaLine.length === 2) { renderPage(); return; } } else feaPick = p;
              showFrame();
            } }) : el('div', { class: 'fs-muted' }, 'The 3D result is shown in the 3D view.'),
            el('div', {}, [
              el('canvas', { id: 'fsCmpCv', width: 290, height: 155, class: 'fs-cv' }),
              feaLine.length === 2 ? el('canvas', { id: 'fsPathCv', width: 290, height: 130, class: 'fs-cv', style: 'margin-top:6px;' }) : null,
            ]),
          ]),
          feaModel ? el('div', { class: 'fs-row', style: 'margin-top:6px;' }, [
            el('button', { id: 'fsFeaPlay', onclick: () => { if (feaTimer) { stopFea(); renderPage(); } else { playFea(); modal.querySelector('#fsFeaPlay').textContent = '⏸ Pause'; } } }, '▶ Play'),
            el('input', { id: 'fsFeaStep', type: 'range', min: '0', max: String(feaModel.frames.length - 1), value: String(feaFrame), style: 'width:130px;', oninput: (e) => { stopFea(); feaFrame = +e.target.value; showFrame(); } }),
            el('span', { id: 'fsFeaStepTxt', class: 'fs-stat' }, ''),
            feaModel.solid ? null : el('button', { onclick: saveFeaVideo }, 'Save Video'),
            feaModel.solid ? null : el('button', { class: `fs-tab${feaTool === 'probe' ? ' on' : ''}`, onclick: () => { feaTool = 'probe'; feaLine = []; renderPage(); } }, 'Values'),
            feaModel.solid ? null : el('button', { class: `fs-tab${feaTool === 'path' ? ' on' : ''}`, onclick: () => { feaTool = 'path'; feaPick = null; renderPage(); } }, 'Path'),
            el('label', {}, ['Hide below ', el('input', { id: 'fsFeaCut', type: 'range', min: '0', max: '95', value: String(Math.round(feaCut * 100)), style: 'width:90px;', oninput: (e) => { feaCut = +e.target.value / 100; showFrame(); } })]),
          ]) : null,
          feaModel ? el('div', { id: 'fsFeaPick', class: 'fs-stat', style: 'margin-top:4px;' }, '') : null,
        ]) : null,
        el('div', { class: 'fs-lbl', style: 'margin-top:8px;' }, `Defects & Tool Life (Stage ${stageSum.index})`),
        checkList(stageSum),
        feaLog.length && !urgentLog ? logBox() : null,
      ]),
    ]);
    if (feaResult) setTimeout(() => {
      showFrame();
      drawForceCompareChart(wrap.querySelector('#fsCmpCv'), stageSum, feaMeta && feaMeta.key === stageKey && !feaMeta.solid ? (feaResult.forces || []).filter((f) => f.time <= 1) : []);
    }, 0);
    return wrap;
  }

  function pageReport() {
    const sum = calcMultiStage(project);
    const strip = sum.stages.map((st) => el('div', { class: 'fs-stage-chip' }, [
      el('div', { class: 'fs-stage-hd' }, `Stage ${st.index}: ${st.status}`),
      el('div', { class: 'fs-stage-sub' }, `${st.partIn} → ${st.partOut} mm`),
      el('div', { class: 'fs-stage-sub' }, `${st.peakForceKN.toFixed(1)} kN · ${st.energyKJ.toFixed(2)} kJ`),
    ]));
    const rows = sum.stages.map((st) => el('tr', {}, [
      el('td', {}, String(st.index)),
      el('td', {}, st.name),
      el('td', {}, st.mode),
      el('td', {}, `${st.peakForceKN.toFixed(1)} kN`),
      el('td', {}, `${st.utilPct.toFixed(1)}%`),
      el('td', {}, `${st.energyKJ.toFixed(3)} kJ`),
      el('td', {}, st.maxStrain.toFixed(3)),
      el('td', {}, `${st.diePressureMPa.toFixed(0)} MPa`),
      el('td', {}, el('span', { class: `fs-badge ${st.status.toLowerCase()}` }, st.status)),
    ]));
    return el('div', {}, [
      el('h3', { class: 'fs-h3' }, 'Multi-Stage Engineering Report & Export'),
      el('div', { class: 'fs-row', style: 'flex-wrap:wrap;margin-bottom:8px;' }, strip),
      el('div', { style: 'overflow:auto;' }, el('table', { class: 'fs-tbl' }, [
        el('thead', {}, el('tr', {}, ['#', 'Stage', 'Mode', 'Peak Load', 'Util', 'Energy', 'Total Strain', 'Peak Die Press.', 'Status'].map((h) => el('th', {}, h)))),
        el('tbody', {}, rows),
      ])),
      matNote(project.matKey) ? el('div', { class: 'fs-banner warn' }, matNote(project.matKey)) : null,
      el('ul', { class: 'fs-checks' }, sum.stages.map((st) => el('li', {}, `Stage ${st.index} (${st.status}): ${st.notes.join(' · ')}`))),
      el('div', { class: 'fs-lbl', style: 'margin-top:8px;' }, 'Defects & Tool Life'),
      ...sum.stages.map((st) => el('details', { open: sum.stages.length === 1, style: 'margin:4px 0;' }, [
        el('summary', { style: 'cursor:pointer;font-size:12px;' }, [`Stage ${st.index}: ${st.name} `, el('span', { class: `fs-badge ${checksOf().worst(checksOf().all({ stages: [st] }, project)[0].checks).toLowerCase()}` }, checksOf().worst(checksOf().all({ stages: [st] }, project)[0].checks))]),
        checkList(st),
      ])),
      (() => {
        const sc = shopOf(); if (!sc) return null;
        const trials = project.shopTrials || [], st0 = sum.stages[sum.stages.length - 1] || {};
        const cal = sc.calibrate(trials, project.matKey);
        const inpLbl = el('input', { id: 'fsCalLabel', type: 'text', placeholder: 'Lot / Trial #', style: 'width:110px;' });
        const inpLoad = el('input', { id: 'fsCalLoad', type: 'number', step: '0.5', placeholder: 'Meas. kN', style: 'width:82px;' });
        const inpFlg = el('input', { id: 'fsCalFlange', type: 'number', step: '0.05', placeholder: 'Flange Ø mm', style: 'width:82px;' });
        const inpOut = el('select', { id: 'fsCalOut' }, sc.OUTCOMES.map((o) => el('option', { value: o }, o)));
        return el('div', { class: 'fs-card', style: 'margin-top:10px;cursor:default;' }, [
          el('div', { class: 'fs-card-t' }, `Shop Trial Calibration & Press Benchmarks (kFactor ${project.kFactor || 1.0}×)`),
          el('div', { class: 'fs-card-d' }, `${cal.summary} The predicted load is stored without kFactor, so later trials do not count it again.`),
          el('div', { class: 'fs-row', style: 'margin-top:6px;flex-wrap:wrap;gap:6px;' }, [
            inpLbl, inpLoad, inpFlg, inpOut,
            el('button', { class: 'fs-pri', onclick: () => {
              const t = sc.sanitizeTrial({
                label: inpLbl.value || `Trial ${trials.length + 1}`,
                partName: project.name, matKey: project.matKey, wireD: project.d0, blankL: project.l0,
                measuredLoadKN: num(inpLoad.value, 0), predictedLoadKN: +((st0.peakForceKN || 0) / (project.kFactor || 1)).toFixed(1),
                measuredFlangeD: num(inpFlg.value, 0), friction: st0.params ? st0.params.friction : 0.1,
                outcome: inpOut.value,
              });
              project.shopTrials = [...trials, t].slice(-40); renderPage();
            } }, 'Record Trial'),
            cal.count > 0 ? el('button', { onclick: () => { project.kFactor = cal.kFactor; renderPage(); } }, `Apply kFactor ${cal.kFactor}×`) : null,
            project.kFactor !== 1.0 ? el('button', { onclick: () => { project.kFactor = 1.0; renderPage(); } }, 'Reset 1.0×') : null,
            trials.length ? el('button', { onclick: () => downloadFile('cadora-shop-trials.csv', sc.toCSV(trials), 'text/csv;charset=utf-8') }, 'Trials CSV') : null,
          ]),
          trials.some((t) => String(t.label || '').startsWith('[Ref] ')) ? el('div', { class: 'fs-banner warn', style: 'margin-top:6px;margin-bottom:0;' },
            'The rows that begin with [Ref] hold typed numbers, neither measured nor calculated. Delete them before you use the factor.') : null,
          trials.length ? el('table', { class: 'fs-tbl', style: 'margin-top:8px;' }, [
            el('thead', {}, el('tr', {}, ['Trial', 'Meas. kN', 'Pred. kN', 'Delta', 'kFactor', 'μ rec', 'Outcome', 'Fit'].map((h) => el('th', {}, h)))),
            el('tbody', {}, trials.map((tr) => {
              const cmp = sc.compare(tr);
              return el('tr', {}, [
                el('td', {}, tr.label), el('td', {}, String(tr.measuredLoadKN)), el('td', {}, String(tr.predictedLoadKN)),
                el('td', {}, cmp.loadErrPct == null ? '—' : `${cmp.loadErrPct > 0 ? '+' : ''}${cmp.loadErrPct}%`),
                el('td', {}, `${cmp.kFactor}×`), el('td', {}, String(cmp.recommendedMu)),
                el('td', {}, tr.outcome), el('td', {}, el('span', { class: `fs-badge ${cmp.status.toLowerCase()}` }, cmp.tag)),
              ]);
            })),
          ]) : null,
        ]);
      })(),
      el('div', { class: 'fs-row', style: 'margin-top:10px;flex-wrap:wrap;' }, [
        el('button', { class: 'fs-pri', onclick: () => downloadFile('cadora-forming-report.csv', reportCSV(project, sum), 'text/csv;charset=utf-8') }, 'Export CSV'),
        el('button', { class: 'fs-pri', onclick: () => downloadFile('cadora-forming-report.html', reportHTML(project, sum), 'text/html;charset=utf-8') }, 'Export HTML Report'),
        el('button', { onclick: () => { const w = window.open('', '_blank'); if (w) { w.document.write(reportHTML(project, sum)); w.document.close(); w.print(); } } }, 'Print'),
        el('button', { onclick: () => {
          if (W() && W().doc) {
            W().doc.formingProject = sanitizeProject(project);
            if (W().markDirty) W().markDirty();
            if (W().log) W().log('Forming Studio project saved inside drawing.');
          }
        } }, 'Save to Drawing'),
      ]),
    ]);
  }

  let vpMode = 'auto', vpTurn = 0.62, vpTilt = 0.42, vpZoom = 1.0, vpMax = false;
  function effectiveVpMode() {
    if (vpMode !== 'auto') return vpMode;
    if (activePage === 'mold') return 'exploded';
    if (activePage === 'view2d' || activePage === 'report') return 'flow2d';
    return 'cutaway';
  }
  function drawIsoAssembly(ctx, w, h, sum, exploded) {
    ctx.fillStyle = '#0b1220'; ctx.fillRect(0, 0, w, h);
    const st = sum.stages[clamp(activeStageIdx, 0, sum.stages.length - 1)];
    const rSlug = Math.max(2, project.d0 / 2), hSlug = Math.max(6, st.inL || project.l0);
    const rIns = Math.max(rSlug + 3, rSlug * 1.6), rRing = Math.max(rIns + 4, rSlug * 2.5);
    const totH = hSlug * 2.3 + (exploded ? 26 : 6);
    const sc = Math.min((w - 110) / (2.5 * rRing), (h - 90) / (totH * Math.cos(vpTilt) + 2 * rRing * Math.abs(Math.sin(vpTilt)))) * vpZoom;
    const ca = Math.cos(vpTurn), sa = Math.sin(vpTurn), cb = Math.cos(vpTilt), sb = Math.sin(vpTilt);
    const P = (x, y, z) => {
      const u = x * ca - y * sa, v = x * sa + y * ca;
      return [w * 0.46 + u * sc, h * 0.56 - (z * cb - v * sb) * sc];
    };
    /* subtle isometric reference grid */
    ctx.strokeStyle = 'rgba(148,163,184,0.14)'; ctx.lineWidth = 1;
    const gLim = rRing * 1.6, gStep = gLim / 4, gZ = -hSlug * 0.72;
    for (let g = -4; g <= 4; g++) {
      ctx.beginPath(); ctx.moveTo(...P(-gLim, g * gStep, gZ)); ctx.lineTo(...P(gLim, g * gStep, gZ)); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(...P(g * gStep, -gLim, gZ)); ctx.lineTo(...P(g * gStep, gLim, gZ)); ctx.stroke();
    }
    const drawCylCut = (rIn, rOut, z0, z1, fillSide, fillCut, fillTop, stroke) => {
      const N = 30, th0 = 0.35 * Math.PI, th1 = 1.85 * Math.PI;
      const ringPts = (r, z) => Array.from({ length: N + 1 }, (_, i) => { const a = th0 + ((th1 - th0) * i) / N; return P(r * Math.cos(a), r * Math.sin(a), z); });
      const topOut = ringPts(rOut, z1), botOut = ringPts(rOut, z0), topIn = rIn > 0 ? ringPts(rIn, z1) : null, botIn = rIn > 0 ? ringPts(rIn, z0) : null;
      ctx.lineWidth = 1; ctx.strokeStyle = stroke;
      /* outer shell */
      ctx.fillStyle = fillSide; ctx.beginPath();
      topOut.forEach((pt, i) => (i ? ctx.lineTo(...pt) : ctx.moveTo(...pt)));
      for (let i = N; i >= 0; i--) ctx.lineTo(...botOut[i]);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      /* top annulus or cap */
      ctx.fillStyle = fillTop; ctx.beginPath();
      topOut.forEach((pt, i) => (i ? ctx.lineTo(...pt) : ctx.moveTo(...pt)));
      if (topIn) { for (let i = N; i >= 0; i--) ctx.lineTo(...topIn[i]); } else ctx.lineTo(...P(0, 0, z1));
      ctx.closePath(); ctx.fill(); ctx.stroke();
      /* two cutaway section planes */
      for (const a of [th0, th1]) {
        ctx.fillStyle = fillCut; ctx.beginPath();
        ctx.moveTo(...P(rIn * Math.cos(a), rIn * Math.sin(a), z0));
        ctx.lineTo(...P(rOut * Math.cos(a), rOut * Math.sin(a), z0));
        ctx.lineTo(...P(rOut * Math.cos(a), rOut * Math.sin(a), z1));
        ctx.lineTo(...P(rIn * Math.cos(a), rIn * Math.sin(a), z1));
        ctx.closePath(); ctx.fill(); ctx.stroke();
      }
      if (rIn > 0) {
        ctx.fillStyle = '#334155'; ctx.beginPath();
        topIn.forEach((pt, i) => (i ? ctx.lineTo(...pt) : ctx.moveTo(...pt)));
        for (let i = N; i >= 0; i--) ctx.lineTo(...botIn[i]);
        ctx.closePath(); ctx.fill();
      }
    };
    const gap = exploded ? hSlug * 0.65 : 0;
    /* coaxial centerline & alignment rings in exploded mode */
    if (exploded) {
      ctx.save(); ctx.setLineDash([4, 4]); ctx.strokeStyle = '#f472b6'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(...P(0, 0, -hSlug * 1.1)); ctx.lineTo(...P(0, 0, hSlug * 2.1)); ctx.stroke();
      ctx.restore();
      ctx.strokeStyle = '#34d399'; ctx.lineWidth = 1.5;
      for (const rz of [[rIns * 0.72, hSlug * 0.75], [rIns * 0.9, 0.25 * hSlug], [rSlug * 0.95, -hSlug * 0.1]]) {
        ctx.beginPath();
        for (let i = 0; i <= 32; i++) { const a = (i / 32) * Math.PI * 2; const pt = P(rz[0] * Math.cos(a), rz[0] * Math.sin(a), rz[1]); if (i) ctx.lineTo(...pt); else ctx.moveTo(...pt); }
        ctx.stroke();
      }
    }
    const zDie0 = -hSlug * 0.65, zDie1 = hSlug * 0.35;
    drawCylCut(rSlug * 0.9, rRing, zDie0, zDie1 * 0.85, '#334155', '#475569', '#64748b', '#94a3b8'); /* Shrink Ring */
    drawCylCut(rSlug * 0.98, rIns, zDie0 + 0.5, zDie1, '#2563eb', '#3b82f6', '#60a5fa', '#93c5fd'); /* Die Insert */
    drawCylCut(0, rSlug * 0.42, zDie0 - hSlug * 0.25 - gap * 0.4, zDie0 + hSlug * 0.32 - gap * 0.4, '#0891b2', '#06b6d4', '#22d3ee', '#a5f3fc'); /* Ejector */
    drawCylCut(0, rSlug, 0, hSlug * 0.85, '#ea580c', '#f97316', '#fb923c', '#fed7aa'); /* Workpiece Billet */
    drawCylCut(0, rIns * 0.78, hSlug * 0.88 + gap, hSlug * 1.48 + gap, '#64748b', '#94a3b8', '#cbd5e1', '#f1f5f9'); /* Upper Punch */
    /* callout labels (right side) */
    const callouts = [
      ['Upper Punch', P(rIns * 0.78, 0, hSlug * 1.22 + gap), '#e2e8f0'],
      [`Billet Slug (Ø${project.d0}×${hSlug.toFixed(1)})`, P(rSlug, 0, hSlug * 0.45), '#fdba74'],
      ['Lower Die Insert', P(rIns, 0, zDie1 * 0.65), '#93c5fd'],
      [`Shrink Ring (Δr ${project.moldFit.interferenceMm})`, P(rRing, 0, zDie0 * 0.3), '#cbd5e1'],
      ['Ejector Pin', P(rSlug * 0.4, 0, zDie0 - gap * 0.4), '#67e8f9'],
    ];
    ctx.font = '11px system-ui'; ctx.textAlign = 'left';
    callouts.forEach(([txt, pt], idx) => {
      const lx = w - 148, ly = 44 + idx * 42;
      ctx.strokeStyle = 'rgba(226,232,240,0.45)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(pt[0], pt[1]); ctx.lineTo(lx - 10, ly); ctx.lineTo(lx - 4, ly); ctx.stroke();
      ctx.fillStyle = callouts[idx][2]; ctx.beginPath(); ctx.arc(pt[0], pt[1], 2.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillText(txt, lx, ly + 4);
    });
    /* XYZ triad bottom-left */
    const o = P(-rRing * 1.15, -rRing * 0.85, zDie0), ox = P(-rRing * 1.15 + rSlug * 0.8, -rRing * 0.85, zDie0), oy = P(-rRing * 1.15, -rRing * 0.85 + rSlug * 0.8, zDie0), oz = P(-rRing * 1.15, -rRing * 0.85, zDie0 + rSlug * 0.8);
    [['X', ox, '#ef4444'], ['Y', oy, '#22c55e'], ['Z', oz, '#3b82f6']].forEach(([l, p, c]) => {
      ctx.strokeStyle = c; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(...o); ctx.lineTo(...p); ctx.stroke();
      ctx.fillStyle = c; ctx.fillText(l, p[0] + 3, p[1] + 3);
    });
    if (exploded) {
      ctx.fillStyle = 'rgba(15,23,42,0.86)'; ctx.strokeStyle = '#334155'; ctx.fillRect(w - 150, 8, 140, 22); ctx.strokeRect(w - 150, 8, 140, 22);
      ctx.fillStyle = '#34d399'; ctx.font = 'bold 10.5px system-ui'; ctx.fillText('Align Mode: Coaxial Z', w - 142, 23);
    }
  }
  function drawFlow2DStudio(ctx, w, h, sum) {
    ctx.fillStyle = '#0f172a'; ctx.fillRect(0, 0, w, h);
    /* Top stage strip */
    const stripH = 68, colW = w / Math.max(1, sum.stages.length);
    ctx.fillStyle = '#131c2e'; ctx.fillRect(0, 0, w, stripH);
    ctx.strokeStyle = '#334155'; ctx.beginPath(); ctx.moveTo(0, stripH); ctx.lineTo(w, stripH); ctx.stroke();
    sum.stages.forEach((st, idx) => {
      const cx = colW * (idx + 0.5), on = idx === activeStageIdx;
      ctx.fillStyle = on ? 'rgba(2,132,199,0.22)' : 'rgba(30,41,59,0.6)';
      ctx.strokeStyle = on ? '#38bdf8' : '#334155'; ctx.fillRect(colW * idx + 4, 4, colW - 8, stripH - 8); ctx.strokeRect(colW * idx + 4, 4, colW - 8, stripH - 8);
      const bw = clamp(st.outD * 0.9, 12, Math.min(48, colW - 22)), bh = clamp(st.outH * 0.75, 10, 32);
      ctx.fillStyle = '#60a5fa'; ctx.fillRect(cx - bw / 2, 12 + (34 - bh) / 2, bw, bh);
      ctx.fillStyle = '#e2e8f0'; ctx.font = 'bold 10px system-ui'; ctx.textAlign = 'center';
      ctx.fillText(`St.${st.index} ${st.peakForceKN.toFixed(0)} kN`, cx, stripH - 8);
    });
    ctx.textAlign = 'left';
    /* the real calculation when there is one, otherwise only the outline of the stage: no colours that nobody has calculated */
    const PTF = typeof window !== 'undefined' && window.PartToForge, FT = typeof window !== 'undefined' && window.ForgeTools, last = PTF && PTF.getLastSim && FT && PTF.getLastSim();
    ctx.font = '11px system-ui';
    if (last) {
      const cv = document.createElement('canvas'); cv.width = 900; cv.height = 420; let good = true; try { FT.paint(cv, last.sim, last.job, 'strain'); } catch (e) { good = false; }
      if (good) { const top = stripH + 24, k = Math.min((w - 16) / cv.width, (h - top - 8) / cv.height); ctx.drawImage(cv, (w - cv.width * k) / 2, top, cv.width * k, cv.height * k); ctx.fillStyle = '#e2e8f0'; ctx.fillText(`Calculated: ${last.res.part.name}, pressed in Auto Stages. The strip above is this project.`, 10, stripH + 16); return; }
    }
    const st = sum.stages[clamp(activeStageIdx, 0, sum.stages.length - 1)], r = Math.max(1, st.outD / 2), hp = Math.max(1, st.outH), sc = Math.min((w * 0.35) / r, (h - stripH - 90) / hp), cx = w / 2, y1 = h - 34, y0 = y1 - hp * sc;
    ctx.fillStyle = '#334155'; ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1.5; ctx.fillRect(cx - r * sc, y0, 2 * r * sc, hp * sc); ctx.strokeRect(cx - r * sc, y0, 2 * r * sc, hp * sc);
    ctx.save(); ctx.setLineDash([9, 4, 2, 4]); ctx.lineWidth = 1; ctx.strokeStyle = '#38bdf8'; ctx.beginPath(); ctx.moveTo(cx, y0 - 10); ctx.lineTo(cx, y1 + 10); ctx.stroke(); ctx.restore();
    ctx.fillStyle = '#e2e8f0'; ctx.fillText('Outline of the stage only. The flow of the metal has not been calculated yet:', 10, stripH + 16); ctx.fillText('open Auto Stages and choose Press the head.', 10, stripH + 31); ctx.fillText(`Ø${st.outD.toFixed(2)} × ${st.outH.toFixed(2)} mm`, 10, h - 10);
  }
  function drawStudioViewport(sum) {
    const vp = modal && modal.querySelector('#fsViewport'); if (!vp) return;
    const mode = effectiveVpMode(), st = sum.stages[clamp(activeStageIdx, 0, sum.stages.length - 1)];
    const btns = vp.querySelectorAll('.fs-vp-btn');
    btns.forEach((b) => b.classList.toggle('on', b.dataset.vp === mode));
    const cv = vp.querySelector('#fsStudioCv'); if (!cv) return;
    const r = cv.getBoundingClientRect(); if (r.width > 120 && r.height > 120) { cv.width = Math.round(r.width); cv.height = Math.round(r.height); }
    const ctx = cv.getContext('2d');
    if (mode === 'exploded') drawIsoAssembly(ctx, cv.width, cv.height, sum, true);
    else if (mode === 'flow2d') drawFlow2DStudio(ctx, cv.width, cv.height, sum);
    else if (mode === 'chart') { drawForceChart(cv, st, simFrac); }
    else drawIsoAssembly(ctx, cv.width, cv.height, sum, false);
    if (mode === 'exploded' || mode === 'cutaway') { ctx.fillStyle = '#cbd5e1'; ctx.font = '11px system-ui'; ctx.textAlign = 'left'; ctx.fillText('Sketch from the sizes of the stages, not calculated tools or metal flow', 10, cv.height - 8); }
    const kpis = vp.querySelectorAll('.fs-vp-kpi b');
    if (kpis.length >= 4) {
      kpis[0].textContent = `${st.peakForceKN.toFixed(1)} kN`;
      kpis[1].textContent = `${st.diePressureMPa.toFixed(0)} MPa`;
      kpis[2].textContent = `Ø${project.d0.toFixed(1)}×${project.l0.toFixed(1)}`;
      kpis[3].textContent = `${sum.billet.upsetRatio.toFixed(2)}`;
    }
  }

  function renderPage() {
    if (!modal) return;
    stopSim(); stopFea();
    const sum = calcMultiStage(project);
    const nav = modal.querySelector('#fsNav');
    nav.innerHTML = '';
    nav.appendChild(el('div', { class: 'fs-tree-hdr' }, [el('span', {}, 'Process Tree'), el('span', { class: 'fs-muted' }, project.matKey)]));
    for (const p of PAGES) {
      nav.appendChild(el('button', {
        class: `fs-nav-btn${activePage === p.id ? ' on' : ''}`,
        onclick: () => { activePage = p.id; renderPage(); },
      }, p.label));
    }
    nav.appendChild(el('div', { class: 'fs-tree-sub' }, [
      el('div', { class: 'fs-lbl', style: 'margin:2px 0;' }, 'Model & Stations'),
      el('div', { class: 'fs-tree-node', onclick: () => { activePage = 'billet'; renderPage(); } }, [el('span', {}, `Workpiece: ${project.matKey}`), el('span', { class: 'fs-muted' }, `Ø${project.d0}`)]),
      el('div', { class: 'fs-tree-node', onclick: () => { activePage = 'mold'; renderPage(); } }, [el('span', {}, 'Tooling / Mold'), el('span', { class: 'fs-muted' }, `${project.tooling.length} solid`)]),
      ...sum.stages.map((st, idx) => el('div', {
        class: `fs-tree-node${idx === activeStageIdx ? ' on' : ''}`,
        onclick: () => { activeStageIdx = idx; if (activePage !== 'press' && activePage !== 'view3d') activePage = 'press'; renderPage(); },
      }, [el('span', {}, `St.${st.index}: ${st.name}`), el('span', {}, `${st.peakForceKN.toFixed(0)}kN`)])),
    ]));
    const body = modal.querySelector('#fsMain');
    const keepScroll = body.dataset.page === activePage ? body.scrollTop : 0;
    body.dataset.page = activePage;
    body.innerHTML = '';
    const map = { start: pageStart, billet: pageBillet, mold: pageMold, press: pagePress, view2d: pageView2D, view3d: pageView3D, report: pageReport };
    body.appendChild((map[activePage] || pageStart)());
    body.scrollTop = keepScroll;
    setTimeout(() => drawStudioViewport(sum), 0);
  }

  function closeModal() {
    stopSim(); stopFea(); if (probe3D) toggleProbe3D(); if (V() && V().clearFeaMesh) V().clearFeaMesh();
    if (modal) { modal.remove(); modal = null; }
  }

  function makeDraggable(box, handle) {
    let sx = 0, sy = 0, sl = 0, st = 0, dragging = false;
    handle.onpointerdown = (e) => {
      if (e.target.tagName === 'BUTTON') return;
      dragging = true;
      const r = box.getBoundingClientRect();
      sx = e.clientX; sy = e.clientY; sl = r.left; st = r.top;
      box.style.transform = 'none';
      box.style.left = `${sl}px`; box.style.top = `${st}px`;
      handle.setPointerCapture(e.pointerId);
    };
    handle.onpointermove = (e) => {
      if (!dragging) return;
      box.style.left = `${Math.max(4, sl + e.clientX - sx)}px`;
      box.style.top = `${Math.max(4, st + e.clientY - sy)}px`;
    };
    handle.onpointerup = () => { dragging = false; };
  }

  function openModal(initialPage) {
    if (W() && W().doc && W().doc.formingProject) project = sanitizeProject(W().doc.formingProject);
    if (initialPage && PAGES.some((p) => p.id === initialPage)) activePage = initialPage;
    if (modal) { renderPage(); return; }
    const hd = el('div', { class: 'fs-hd' }, [
      el('span', {}, 'Cadora Forming Studio — Cold Forming Workbench'),
      el('div', { class: 'fs-hd-tools' }, [
        el('button', { onclick: () => { activePage = 'mold'; syncSolidsFrom3D(); } }, 'From HEADDIE / 3D'),
        el('button', { class: 'fs-pri', onclick: () => { if (window.PartToForge) { closeModal(); window.PartToForge.openModal(); } } }, 'Open Auto Stages'),
        el('button', { title: 'Maximize / Restore', onclick: () => { vpMax = !vpMax; modal.classList.toggle('fs-max', vpMax); setTimeout(() => drawStudioViewport(calcMultiStage(project)), 40); } }, '⤢'),
        el('button', { class: 'fs-win', title: 'Close', onclick: closeModal }, '×'),
      ]),
    ]);
    const studioCv = el('canvas', { id: 'fsStudioCv', class: 'fs-vp-cv', width: 520, height: 460, title: 'Drag to orbit 3D view, wheel to zoom' });
    let dragVp = false, lx = 0, ly = 0;
    studioCv.addEventListener('pointerdown', (e) => { dragVp = true; lx = e.clientX; ly = e.clientY; studioCv.setPointerCapture(e.pointerId); });
    studioCv.addEventListener('pointermove', (e) => { if (!dragVp) return; vpTurn += (e.clientX - lx) * 0.012; vpTilt = clamp(vpTilt + (e.clientY - ly) * 0.01, -0.3, 1.35); lx = e.clientX; ly = e.clientY; drawStudioViewport(calcMultiStage(project)); });
    studioCv.addEventListener('pointerup', () => { dragVp = false; });
    studioCv.addEventListener('wheel', (e) => { e.preventDefault(); vpZoom = clamp(vpZoom * (e.deltaY < 0 ? 1.12 : 1 / 1.12), 0.5, 3.0); drawStudioViewport(calcMultiStage(project)); }, { passive: false });
    const vpBtn = (id, label) => el('button', { class: 'fs-vp-btn', 'data-vp': id, onclick: () => { vpMode = id; drawStudioViewport(calcMultiStage(project)); } }, label);
    const vp = el('div', { id: 'fsViewport', class: 'fs-vp' }, [
      el('div', { class: 'fs-vp-bar' }, [
        el('div', { class: 'fs-row', style: 'gap:4px;' }, [vpBtn('cutaway', '3D Cutaway'), vpBtn('exploded', 'Exploded Mold'), vpBtn('flow2d', '2D Section'), vpBtn('chart', 'Force vs Stroke')]),
        el('button', { class: 'fs-vp-btn', onclick: () => { vpTurn = 0.62; vpTilt = 0.42; vpZoom = 1.0; vpMode = 'auto'; drawStudioViewport(calcMultiStage(project)); } }, 'Reset'),
      ]),
      studioCv,
      el('div', { class: 'fs-vp-foot' }, [
        el('div', { class: 'fs-vp-kpi' }, [el('span', {}, 'Peak Load'), el('b', {}, '—')]),
        el('div', { class: 'fs-vp-kpi' }, [el('span', {}, 'Die Press.'), el('b', {}, '—')]),
        el('div', { class: 'fs-vp-kpi' }, [el('span', {}, 'Blank'), el('b', {}, '—')]),
        el('div', { class: 'fs-vp-kpi' }, [el('span', {}, 'Upset Ratio'), el('b', {}, '—')]),
      ]),
    ]);
    modal = el('div', { id: 'formingModal', class: 'fs-modal' }, [
      hd,
      el('div', { class: 'fs-shell' }, [
        el('div', { id: 'fsNav', class: 'fs-nav' }),
        vp,
        el('div', { id: 'fsMain', class: 'fs-main' }),
      ]),
    ]);
    document.body.appendChild(modal);
    makeDraggable(modal, hd);
    renderPage();
  }

  /* ================= Command Registration ================= */
  function* FORMINGSTUDIO(api) {
    openModal('start');
    api.log('Cadora Forming Studio opened (Tier 1 analytical cold-forming engine).');
  }
  if (typeof Commands !== 'undefined') {
    Commands.defs.FORMINGSTUDIO = [FORMINGSTUDIO, 'Opens Cadora Forming Studio (billet sizing, material flow curves, tooling/mold assignment, 2D forming preview & reports)'];
    Object.assign(Commands.aliases, { FORMING: 'FORMINGSTUDIO', FORMCALC: 'FORMINGSTUDIO', SIMFORM: 'FORMINGSTUDIO' });
  }

  return {
    MATERIALS, TOOLING_ROLES, TEMPLATES, MAX_STAGES, matNote,
    defaultProject, sanitizeProject, calcBillet, calcStep, calcForceCurve, calcMultiStage, wirePressure,
    punchVelocity, reportCSV, reportHTML, openModal, closeModal,
  };
})();

if (typeof module !== 'undefined') module.exports = FormingStudio;
if (typeof window !== 'undefined') window.FormingStudio = FormingStudio;
