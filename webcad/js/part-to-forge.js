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
  const getFA = () => { if (typeof window !== 'undefined' && window.ForgeAfter) return window.ForgeAfter; try { if (typeof require !== 'undefined') return require('./forge-after.js'); } catch (e) { /* ignore */ } return null; };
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

  /* the shank from the head to the tip: [{ d, l }]. A thread takes its place at the tip with the diameter to roll it from; what grows
   * thicker towards the tip cannot be pushed through a die, so it is planned in the larger size and cut afterwards (undercut) */
  function shankSteps(r, d, l, tb) {
    const read = Array.isArray(r.steps) ? r.steps.filter((q) => q && num(q.d, 0) > 0.5 && num(q.l, 0) > 0.05).slice(0, 8).map((q) => ({ d: clamp(num(q.d, 1), 1, 250), l: clamp(num(q.l, 1), 0.05, 800), ...(q.rolled ? { rolled: true } : {}) })) : [], given = read.length > 0;
    let s = given ? read : [{ d, l }], on = null; const total = s.reduce((m, q) => m + q.l, 0), want = clamp(num(r.threadL, 0), 0, total);
    if (tb) {
      if (want > 0 && want < total - 0.05) { let rest = want; const tip = []; while (rest > 1e-6) { const q = s[s.length - 1], n = Math.min(rest, q.l); rest -= n; q.l -= n; if (q.l < 1e-6) s.pop(); tip.unshift(n); } if (!given && s.length) s[0].d = num(r.shankD, 0) > tb.blank ? clamp(num(r.shankD, tb.d), 1, 250) : tb.d; for (const q of s) delete q.rolled; s.push({ d: tb.blank, l: tip.reduce((m, q) => m + q, 0), rolled: true }); }
      else if (want > 0 || !given) s = [{ d: tb.blank, l: total, rolled: true }];
      else {      // drawn as a plain cylinder a thread has its outside diameter, that of its blank, or that of its core; a bolt with a grip has it at the tip
        let i = s.findIndex((q) => q.rolled); const like = (q) => q.d < 1.04 * tb.d && q.d > tb.d - 1.3 * tb.P; if (i < 0) { i = s.map((q) => like(q) && q.l > 1.5 * tb.P).lastIndexOf(true); if (i < 0) i = s.map(like).lastIndexOf(true); if (i < 0) i = s.length - 1; }
        for (const q of s) delete q.rolled; if (s.length > 1) on = { d: +s[i].d.toFixed(2), l: +s[i].l.toFixed(1), core: s[i].d < tb.d - 0.9 * tb.P }; s[i].d = tb.blank; s[i].rolled = true;
      }
    }
    const under = []; for (let i = s.length - 2; i >= 0; i--) if (s[i].d < s[i + 1].d - 0.01) { under.push(`Ø${+s[i].d.toFixed(2)} × ${+s[i].l.toFixed(1)}`); s[i] = { ...s[i], d: s[i + 1].d }; }
    const steps = []; for (const q of s) { const m = steps[steps.length - 1]; if (m && Math.abs(m.d - q.d) < 0.03 && !m.rolled === !q.rolled) m.l += q.l; else steps.push({ ...q }); } return { steps: steps.map((q) => ({ d: +q.d.toFixed(3), l: +q.l.toFixed(3), ...(q.rolled ? { rolled: true } : {}) })), undercut: under.reverse(), threadOn: on };
  }
  /* outline of a round head from the reader: [[r, z]...] from the seat to the top */
  const headLine = (o) => (Array.isArray(o) && o.length > 1 && o.length < 400 && o.every((q) => Array.isArray(q) && q.length === 2 && q.every((x) => Number.isFinite(x) && x >= 0 && x < 500)) ? o.map((q) => q.slice()) : null);

  function sanitizePart(raw) {
    const r = raw || {};
    const processMode = ['closed', 'warm', 'open_flash'].includes(r.processMode) ? r.processMode : 'closed';
    const partKind = ['headed', 'nut', 'sleeve', 'washer', 'pin'].includes(r.partKind) ? r.partKind : 'headed';
    const headShape = ['hex', 'bihex', 'round'].includes(r.headShape) ? r.headShape : 'round';
    const thread = partKind === 'headed' ? String(r.thread || '').trim().slice(0, 24) : '', tb = threadBlank(thread);
    const defaultShankL = partKind === 'headed' ? 35 : 0;
    const body = partKind !== 'headed' && !(num(r.shankL, 0) > 0) && !(num(r.shankD, 0) > 0) ? num(r.headD, 12) : 12;      // without a shank the part itself says how thick the wire may be
    const { steps, undercut, threadOn } = shankSteps(r, clamp(tb ? tb.blank : num(r.shankD, body), 1, 250), clamp(num(r.shankL, defaultShankL), 0, 800), tb), shankD = steps[0].d;
    const headD = clamp(num(r.headD, Math.max(shankD * 1.4, 14)), shankD * 0.5, 400);
    const flangeD = clamp(num(r.flangeD, 0), 0, 500);
    const flangeH = flangeD > 0 ? clamp(num(r.flangeH, 0), 0, 120) : 0;
    const boreD = clamp(num(r.boreD, 0), 0, Math.max(headD, flangeD) * 0.85);
    return {
      name: String(r.name || 'Forged Part').slice(0, 72),
      matKey: getFM().billetKeys().includes(r.matKey) ? r.matKey : 'C1018',
      partKind,
      headShape,
      headD,
      headH: clamp(num(r.headH, 7.5), 0.5, 250),
      flangeD,
      flangeH,
      flangeConeDeg: flangeD > headD ? clamp(num(r.flangeConeDeg, 0), 0, 45) : 0,
      boreD,
      rIn: +(boreD / 2).toFixed(3),
      thread,
      shankD,
      shankL: +steps.reduce((m, q) => m + q.l, 0).toFixed(3),
      steps, undercut, threadOn, threadL: tb ? clamp(num(r.threadL, 0), 0, 800) : 0,
      headVolMm3: clamp(num(r.headVolMm3, 0), 0, 5e7),
      outline: headShape === 'round' ? headLine(r.outline) : null,
      recessVolMm3: clamp(num(r.recessVolMm3, 0), 0, 5e6),
      recess: r.recess && num(r.recessVolMm3, 0) > 0 ? { kind: ['hex', 'round', 'poly', 'wavy', 'bihex'].includes(r.recess.kind) ? r.recess.kind : 'other', n: clamp(Math.round(num(r.recess.n, 0)), 0, 60), af: clamp(num(r.recess.af, 0), 0, 250), d: clamp(num(r.recess.d, 1), 0.2, 250), depth: clamp(num(r.recess.depth, 1), 0.1, 400), ...(num(r.recess.draftDeg, 0) > 0 ? { draftDeg: clamp(num(r.recess.draftDeg, 1.5), 0.05, 10) } : {}) } : null,
      processMode,
      tempC: processMode === 'warm' ? clamp(num(r.tempC, 650), 250, 1150) : clamp(num(r.tempC, 20), -40, 1150),
      spm: clamp(num(r.spm, 90), 5, 400),
      dwellSec: clamp(num(r.dwellSec, 0.4), 0, 120),
      reheatC: clamp(num(r.reheatC, 0), 0, 1150),
      ...(r.slideCone ? { slideCone: true } : {}),
      /* the extrusion die: half angle of the cone, land, relief on each side, radius from the bore to the cone and from the cone to the land. Left out: Cadora chooses */
      ...Object.fromEntries([['wireD', 1, 400], ['dieAngle', 5, 45], ['dieLand', 0.1, 50], ['dieRelief', 0.02, 5], ['dieR', 0.1, 50], ['dieLandR', 0.1, 50]].filter(([k]) => num(r[k], 0) > 0).map(([k, lo, hi]) => [k, clamp(num(r[k], lo), lo, hi)])),
      /* what the search for a plan that holds may change (plan-search.js): round flat head in a pocket of the punch instead of under a flat face; hexagon insert split at the bottom of its cavity (a pin of its own closes it), outer diameter of the ring to that of the insert, metal over the net volume of the head in %,
       * a tighter or a looser fit of a kind of tool, radius of the edges in the hexagon */
      ...(r.headPocket ? { headPocket: true } : {}), ...(r.splitInsert ? { splitInsert: true } : {}), ...(num(r.ringRatio, 0) > 0 ? { ringRatio: clamp(num(r.ringRatio, 2), 1.6, 3.5) } : {}), ...(r.moreMetal != null && r.moreMetal !== '' && Number.isFinite(Number(r.moreMetal)) ? { moreMetal: clamp(Number(r.moreMetal), -12, 8) } : {}), ...(r.fitMore && typeof r.fitMore === 'object' ? { fitMore: Object.fromEntries(['extrude', 'cone', 'finish', 'heading'].filter((k) => num(r.fitMore[k], 0) > 0).map((k) => [k, clamp(num(r.fitMore[k], 1), 0.5, 1.6)])) } : {}), ...(num(r.edgeR, 0) > 0 ? { edgeR: clamp(num(r.edgeR, 0.3), 0.1, 10) } : {}),
      ...(['open', 'trap'].includes(r.extrudeHold) ? { extrudeHold: r.extrudeHold } : {}), ...([1, 2, 3].includes(+r.extrudeSteps) ? { extrudeSteps: +r.extrudeSteps } : {}),
      coupledDie: r.coupledDie !== false,
      elementKill: r.elementKill !== false,
      kFactor: clamp(num(r.kFactor, 1.0), 0.5, 2.0),
      maxPressKN: clamp(num(r.maxPressKN, 1200), 20, 50000),
      friction: clamp(num(r.friction, 0.10), 0.01, 0.45),
      symmetryScore: r.symmetryScore != null ? clamp(num(r.symmetryScore, 1), 0, 1) : 1,
      reviewNote: r.reviewNote ? String(r.reviewNote).slice(0, 260) : '',
    };
  }

  /* the cone on top of the flange, only what lies outside the head: for every height the circle less the hexagon or round head */
  function coneOutside(p) {
    const F = p.flangeD / 2, h = p.headD / 2, n = 200; if (!(p.flangeConeDeg > 0) || F <= h) return 0;
    const area = (q) => { if (q <= h) return 0; if (!['hex', 'bihex'].includes(p.headShape)) return Math.PI * (q * q - h * h); return q >= (2 * h) / Math.sqrt(3) ? Math.PI * q * q - 2 * Math.sqrt(3) * h * h : 6 * (q * q * Math.acos(h / q) - h * Math.sqrt(q * q - h * h)); };
    const t = Math.tan((p.flangeConeDeg * Math.PI) / 180), low = Math.max(h, F - p.headH / t); let v = 0; for (let i = 0; i < n; i++) v += area(low + ((F - low) * (i + 0.5)) / n); return (v * t * (F - low)) / n;
  }
  /* A cone that the finish punch can take: small end just over the wire, free length at most 1.75 diameters, wide end that still goes
   * into the head cavity. null when the wire is already too thick for it */
  function coneFor(part, dWire, lHead, vol) {
    const small = dWire * 1.03, limit = part.headD * 0.94, high = (D) => (12 * vol) / (Math.PI * (D * D + D * small + small * small)); if (limit <= small) return null;
    let D = small; while (D < limit && high(D) / ((D + small) / 2) > 1.75) D += 0.01; while (D < limit && high(D) > lHead * 0.92) D += 0.01;
    D = Math.min(D, limit); return high(D) < lHead * 0.98 ? { big: D, small, h: high(D) } : null;
  }

  /* heads with a recess, pressed in a die that holds them all round. A cylinder: its upper edge stays a little open, so it needs less metal than its sharp-edged form. A warm countersunk head:
   * what comes on top would stop the pin */
  const headOf = (p) => (p.recess && p.recessVolMm3 > 0 && getFT() && getFT().socketed ? getFT() : null), openTop = (p) => { const F = headOf(p); return Boolean(F && !['hex', 'bihex'].includes(p.headShape) && F.socketed(p) && !['pin', 'sleeve', 'washer'].includes(p.partKind)); }, sunkTop = (p) => { const F = headOf(p); return Boolean(F && p.processMode === 'warm' && F.sunkSocket(p)); };
  /* What the recess leaves of the head: the least metal between its lowest corner and the outside, in mm; below zero it breaks through. least: thinner than that is a risk, by rule of thumb.
   * null without a recess. The outside is the line from the shank over the underside of the head to its rim; above the rim the level way to the outside counts */
  function recessWall(p) {
    const q = p.recess; if (!q || !(q.depth > 0) || !(q.d > 0) || !(p.shankD > 0)) return null;
    const wide = p.flangeD > p.headD && p.flangeH > 0, head = p.outline && p.outline.length > 1 ? p.outline : [...(wide ? [[p.flangeD / 2, 0], [p.flangeD / 2, p.flangeH]] : []), [p.headD / 2, wide ? p.flangeH : 0], [p.headD / 2, (wide ? p.flangeH : 0) + p.headH]];
    const H = head[head.length - 1][1], W = Math.max(...head.map((a) => a[0])), R = p.shankD / 2, rc = Math.max(0.05, q.d / 2 - q.depth * Math.tan(((q.draftDeg || 0) * Math.PI) / 180)), z = H - q.depth, line = [[R, -Math.max(p.shankL || 0, 1)], [R, 0], ...head.slice(0, head.findIndex((a) => a[0] > W - 2e-3) + 1)];
    const out = (y) => { if (y < 0) return R; let r = 0; for (let i = 1; i < head.length; i++) { const [a, b] = [head[i - 1], head[i]]; if (y >= Math.min(a[1], b[1]) - 1e-9 && y <= Math.max(a[1], b[1]) + 1e-9) r = Math.max(r, b[1] === a[1] ? Math.max(a[0], b[0]) : a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1])); } return r || W; };
    const level = out(z) - rc; let wall = Infinity; for (let i = 1; i < line.length; i++) { const [a, b] = [line[i - 1], line[i]], dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy; if (l < 1e-12) continue; const t = Math.max(0, Math.min(1, ((rc - a[0]) * dx + (z - a[1]) * dy) / l)); wall = Math.min(wall, Math.hypot(rc - a[0] - t * dx, z - a[1] - t * dy)); }
    wall = level < 0 ? Math.max(level, -wall) : Math.min(level, wall); return { wall, least: 0.12 * p.shankD, floor: z, through: wall <= 0.03 * p.shankD };
  }
  function partVolumes(spec) {
    const p = sanitizePart(spec);
    const hexArea = (Math.sqrt(3) / 2) * p.headD * p.headD;
    const bihexArea = (4 * Math.sqrt(3) - 6) * p.headD * p.headD;
    const cylArea = Math.PI * (p.headD * 0.5) ** 2;
    const headSec = p.headShape === 'bihex' ? bihexArea : p.headShape === 'hex' ? hexArea : cylArea;
    const vFlange = (p.flangeD > 0 ? Math.PI * (p.flangeD * 0.5) ** 2 * p.flangeH : 0) + coneOutside(p);
    const vBore = p.boreD > 0 ? Math.PI * (p.boreD * 0.5) ** 2 * (p.headH + p.flangeH + p.shankL) : 0;
    const vHead = p.headVolMm3 > 0 ? Math.max(1, p.headVolMm3 + p.recessVolMm3 - vFlange) : headSec * p.headH;
    const vShank = p.steps.reduce((m, q) => m + Math.PI * (q.d / 2) ** 2 * q.l, 0);
    const vNet = Math.max(10, vHead + vFlange + vShank - p.recessVolMm3 - (p.headVolMm3 > 0 ? 0 : vBore));
    const flashPct = p.moreMetal != null && p.processMode !== 'open_flash' ? p.moreMetal / 100 : p.processMode === 'open_flash' ? 0.10 : openTop(p) ? -0.02 : sunkTop(p) ? 0 : p.processMode === 'warm' ? 0.04 : 0.02;
    const vHeadTotal = Math.max(1, vHead + vFlange - p.recessVolMm3 - (p.headVolMm3 > 0 ? 0 : vBore)), vGross = vNet + flashPct * (p.processMode === 'open_flash' ? vNet : vHeadTotal);      // in closed tools the shank has its size already: what is added there would all go into the head
    const acrossCorners = ['hex', 'bihex'].includes(p.headShape) ? +(p.headD * 2 / Math.sqrt(3)).toFixed(2) : p.headD;
    const equivHeadD = ['hex', 'bihex'].includes(p.headShape) ? +Math.sqrt((4 * headSec) / Math.PI).toFixed(2) : p.headD;
    return { vHead, vFlange, vShank, vBore, vNet, vHeadTotal, flashPct, vGross, acrossCorners, equivHeadD };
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
  function optimizeShrinkFit(boreR, borePressureMPa, leastR = 0, ringRatio = 2) {
    const fp = getFP(), rIn = Math.max(1, boreR), rInt = +Math.max(rIn * 2.4, leastR).toFixed(2), rOut = +(rInt * ringRatio).toFixed(2), a = rIn * rIn, c = rInt * rInt, o = rOut * rOut;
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

  /* HSS_MPA: what a punch of high speed steel usually bears. Above a reduction of FREE the wire must be held in the die, or it would thicken before it goes in */
  const HSS_MPA = 2200, FREE = 0.25;
  /* trapped: the whole wire stands in the die. Chosen by the reduction, or by the user */
  const trapped = (part, red) => (part.extrudeHold === 'trap' ? true : part.extrudeHold === 'open' ? false : red > FREE);
  const heldPressure = (mat, mu, from, to, long, eps0 = 0, held = true, die = {}) => getFS().wirePressure(mat, mu, from, to, held ? long : 0, eps0, die);
  /* One wire diameter: the studio project that makes the part, and what it needs */
  function evaluateCandidate(part, vols, mat, dWire) {
    const FS = getFS(), aWire = Math.PI * (dWire * 0.5) ** 2, lBlank = vols.vGross / aWire, massG = (vols.vGross / 1000) * mat.density;
    const lShank = vols.vShank / aWire, lHead = Math.max(0.5, lBlank - lShank), upsetRatio = lHead / dWire;
    /* the head as a disc of its largest diameter with the same volume: the punch presses on all of it */
    const effHeadD = ['hex', 'bihex'].includes(part.headShape) ? vols.equivHeadD : part.headD;
    const headMaxD = Math.max(effHeadD, part.flangeD || 0), dieHeadBoreD = Math.max(vols.acrossCorners || headMaxD, part.flangeD || 0);
    const hEnd = (vols.vGross - vols.vShank) / (Math.PI * (headMaxD / 2) ** 2), headH = part.headH + part.flangeH;
    /* every diameter of the shank that is thinner than the metal that arrives is pushed through a die, from the head end to the tip; more than 65 % in two dies */
    const tipD = part.steps[part.steps.length - 1].d, passes = [], share = (i) => part.steps.slice(i).reduce((m, q) => m + q.d * q.d * q.l, 0); if (part.shankL > 0.5) { let cur = dWire, held = 0; part.steps.forEach((q, i) => { if (!(cur > q.d + (q.rolled ? 0.015 : 0.05))) return; const all = 1 - (q.d / cur) ** 2, n = part.extrudeSteps || (part.extrudeHold === 'open' ? clamp(Math.ceil(Math.log(1 - all) / Math.log(1 - FREE) - 1e-6), 1, 3) : all <= 0.65 ? 1 : 2), from = cur; for (let k = 1; k <= n; k++) { passes.push({ to: from * Math.pow(q.d / from, k / n), red: 1 - Math.pow(q.d / from, 2 / n), push: share(i) / share(held) }); held = i; } cur = q.d; }); }
    const totalExtRed = passes.length ? 1 - (tipD / dWire) ** 2 : 0, extPasses = passes.length, recess = part.recess ? 1 : 0;
    const minBlowsForHex = (['hex', 'bihex'].includes(part.headShape) && (dieHeadBoreD / dWire > 1.38 || part.flangeD > 0)) ? 2 : 1;
    const guided = part.partKind !== 'headed' && !(part.shankL > 0.5) && !(part.flangeD > part.headD) && dWire >= 0.79 * part.headD;      // the die wall stands close round the whole wire: it cannot bend, one blow is enough
    const headBlows = guided ? 1 : Math.max(minBlowsForHex, upsetRatio <= 2.3 ? 1 : upsetRatio <= 4.5 ? 2 : 3), stations = 1 + extPasses + headBlows + recess, press = { friction: part.friction, pressType: 'mechanical', capacityKN: part.maxPressKN, strokeMm: 75, spm: part.spm || 95 };
    /* heights after every blow: the last preform is a cone that goes into the finish punch; without room for one the strain is shared evenly */
    const headVol = vols.vGross - vols.vShank, coneEnd = headBlows > 1 ? coneFor(part, dWire, lHead, headVol) : null, highs = [lHead];
    for (let k = 1; k < headBlows; k++) highs.push(coneEnd ? lHead * Math.pow(coneEnd.h / lHead, k / (headBlows - 1)) : lHead * Math.pow(Math.min(1, hEnd / lHead), k / headBlows)); highs.push(Math.min(hEnd, highs[highs.length - 1]));
    const reds = highs.slice(1).map((h, k) => 1 - h / highs[k]), red = Math.max(...reds), plan = [];
    const coneAt = (h) => { const small = dWire * 1.03, q = (12 * headVol) / (Math.PI * h) - small * small; return { big: +((-small + Math.sqrt(small * small + 4 * q)) / 2).toFixed(2), small: +small.toFixed(2), h: +h.toFixed(2) }; };
    /* length of the wire that rubs in the die: all of it at first, afterwards the piece that the die before has made */
    let tip = lShank, from = dWire; for (const [k, q] of passes.entries()) { q.from = from; q.long = k ? tip : lBlank; tip *= q.push * (from / q.to) ** 2; from = q.to; }
    passes.forEach((q, k) => plan.push({ ...press, name: `Forward Extrude ${k + 1}`, mode: 'extrude', kind: 'extrude', dExit: q.to, pushFrac: q.push, wire: trapped(part, q.red) ? q.long : 0, dieAngle: part.dieAngle, dieLand: part.dieLand }));      // the shank alone is pushed, the head end goes on filling the bore of a held wire
    for (let k = 1; k <= headBlows; k++) plan.push({ ...press, name: k === headBlows ? (part.headShape === 'bihex' ? 'Finish 12-Point Heading' : part.headShape === 'hex' ? 'Finish Hex Heading' : 'Finish Heading') : (['hex', 'bihex'].includes(part.headShape) && k === headBlows - 1 ? 'Button Preform (Hex)' : `Preform Cone ${k}`), mode: k === headBlows ? 'heading' : 'upset', kind: k === headBlows ? 'finish' : 'preform', reduction: reds[k - 1], cone: k < headBlows && coneEnd ? coneAt(highs[k]) : null });
    const project = { name: `${part.name} (proposal)`, template: headBlows >= 2 ? 'twoBlow' : 'heading', d0: dWire, l0: lBlank, heldMm: lShank, matKey: part.matKey, tempC: part.tempC, tooling: [], stages: plan.map(({ cone, ...q }) => q) };
    const sum = FS.calcMultiStage(project), stages = [{ station: 1, name: 'Cutoff Blank', kind: 'cutoff', d: +dWire.toFixed(2), h: +lBlank.toFixed(2), segs: [{ d: dWire, l: lBlank }], forceKN: 0, pressureMPa: 0 }];
    sum.stages.forEach((q, i) => stages.push({ station: i + 2, name: q.name, kind: plan[i].kind, cone: plan[i].cone || null, d: +q.outD.toFixed(2), h: +q.outH.toFixed(2), segs: q.segs, reductionPct: +q.areaRedPct.toFixed(1), forceKN: +q.peakForceKN.toFixed(1), pressureMPa: +q.diePressureMPa.toFixed(1), meanMPa: +(plan[i].kind === 'extrude' ? q.diePressureMPa : q.avgPressureMPa).toFixed(1) }));
    /* a recess gets a station of its own after the head: a pin goes in, the metal goes up round it */
    if (recess) { const q = part.recess, a = Math.max(0.05, part.recessVolMm3 / q.depth), pr = 3 * mat.K, solid = hEnd * Math.PI * (headMaxD / 2) ** 2, last = stages[stages.length - 1]; stages.push({ station: stages.length + 1, name: 'Form Recess', kind: 'recess', recess: { ...q, area: +a.toFixed(2) }, cone: null, d: last.d, h: +((solid + part.recessVolMm3) / (Math.PI * (headMaxD / 2) ** 2)).toFixed(2), segs: last.segs, reductionPct: 0, forceKN: +((a * pr) / 1000).toFixed(1), pressureMPa: +pr.toFixed(1), meanMPa: +pr.toFixed(1) }); }
    const hexFill = ['hex', 'bihex'].includes(part.headShape) ? analyzeHexFill(part, dWire, sum.stages[sum.stages.length - 1].diePressureMPa, headBlows, coneEnd ? coneEnd.big : 0) : null;
    const peakForceKN = Math.max(...stages.map((q) => q.forceKN)), peakPressureMPa = Math.max(...sum.stages.map((q) => q.diePressureMPa), hexFill ? hexFill.cornerFillPressureMPa : 0), strain = Math.max(...sum.stages.map((q) => q.maxStrain)), utilPct = (peakForceKN / part.maxPressKN) * 100;

    /* the die that is worked hardest: the container of the first extrusion, or the head cavity. The mean punch pressure is
     * taken as pressure on the wall, which is the upper limit */
    const dies = [[dieHeadBoreD / 2, sum.stages[sum.stages.length - 1].avgPressureMPa * (hexFill ? hexFill.cornerFactor : 1)], ...passes.map((q, i) => [sum.stages[i].inD / 2, sum.stages[i].diePressureMPa])].map(([q, pr]) => optimizeShrinkFit(q, pr, 0, part.ringRatio)), shrink = dies.reduce((m, q) => (q.safetyRing < m.safetyRing ? q : m));
    const punchClearanceMm = +clamp(dWire * 0.004, 0.02, 0.12).toFixed(3), ejectorPinD = +clamp(Math.min(tipD, dWire) * 0.55, 2, 40).toFixed(1), ejectorStrokeMm = +clamp(part.shankL * 0.85, 6, 150).toFixed(1);

    const violations = [];
    if (utilPct > 100) violations.push(`Press overload (${utilPct.toFixed(0)}%)`);
    if (totalExtRed > 0.85) violations.push(`Extrusion reduction ${(totalExtRed * 100).toFixed(0)}% > 85%`);
    if (part.tempC <= 100) passes.forEach((q, i) => { const pr = sum.stages[i].diePressureMPa, long = q.long; if (!trapped(part, q.red) && q.red > FREE + 1e-6) violations.push(`Extrusion ${i + 1}: open, but ${Math.round(100 * q.red)}% reduction. Above about ${100 * FREE}% a free wire thickens before it goes in: choose trap extrusion, or a thinner wire`); if (trapped(part, q.red) && pr > HSS_MPA) violations.push(`Extrusion ${i + 1}: about ${Math.round(pr / 50) * 50} MPa on the punch, because ${long.toFixed(0)} mm of wire rub in the die; ${HSS_MPA} MPa is usual at most. Less friction, a thinner wire or smaller steps help`); });
    if (upsetRatio > 6.5) violations.push(`Upset ratio ${upsetRatio.toFixed(2)} > 6.5`);
    if (red > 0.85) violations.push(`Height reduction ${(red * 100).toFixed(0)}% in one blow > 85%`);
    if (hEnd > lHead) violations.push('The wire is thicker than the head');
    if (hexFill ? hexFill.tooThick : headBlows > 1 && part.headD * 0.94 <= dWire) violations.push('The wire is too thick to go into the finish punch');
    if (shrink.status === 'RISK') violations.push(shrink.netBoreHoopMPa > 300 ? `Tension of ${shrink.netBoreHoopMPa.toFixed(0)} MPa in the carbide insert` : `Shrink ring: safety ${shrink.safetyRing} < 1.1`);
    const matCost = (massG / 1000) * (mat.costKg || 1.15), score = violations.length * 10000 + stations * 120 + (utilPct > 85 ? (utilPct - 85) * 25 + 119 : utilPct * 1.4) + peakPressureMPa * 0.08 + upsetRatio * 18 + (shrink.status === 'WARN' ? 120 : 0) + (passes.some((q) => q.red > 0.55) || (extPasses > part.steps.length) ? 150 : 0) + matCost * 20;      // two extrusions in a row: often annealed in between, so a second blow comes first
    if (recess && part.recess.depth > 2.5 * Math.sqrt((4 * part.recessVolMm3) / part.recess.depth / Math.PI)) violations.push('The recess is deeper than 2.5 times its width: the pin would bend or break');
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
    /* a part without a head goes into a die of its own size: the wire is a little thinner, and as thick as possible so that it does not bend */
    const loose = part.partKind !== 'headed' && !(part.shankL > 0.5) && !(part.flangeD > part.headD), minW = loose ? Math.max(1, part.headD * 0.8) : Math.max(2, part.shankD * 0.98);
    const maxW = loose ? part.headD * 0.985 : Math.max(minW + 2, Math.min(headMaxD * 0.92, part.shankD * 1.95));

    const wireSet = new Set();
    if (Array.isArray(opts.wires) && opts.wires.length) {
      for (const w of opts.wires) if (w >= 1) wireSet.add(+Number(w).toFixed(2));
    } else {
      if (!loose) wireSet.add(+part.shankD.toFixed(2));
      if (part.wireD) wireSet.add(+part.wireD.toFixed(2));
      for (const w of STD_WIRES) if (w >= minW && w <= maxW) wireSet.add(w);
      if (wireSet.size < 3) {
        if (loose) for (const k of [0.85, 0.9, 0.94, 0.97]) wireSet.add(+(part.headD * k).toFixed(2)); else for (let k = 0; k < 5; k++) wireSet.add(+(part.shankD + k * Math.max(1, part.shankD * 0.12)).toFixed(1));
      }
    }

    const candidates = [...wireSet].sort((a, b) => a - b).map((dw) => evaluateCandidate(part, vols, mat, dw));
    candidates.sort((a, b) => a.score - b.score);
    const own = part.wireD && !(Array.isArray(opts.wires) && opts.wires.length) ? candidates.find((q) => q.dWire === +part.wireD.toFixed(2)) : null; if (own) candidates.unshift(...candidates.splice(candidates.indexOf(own), 1));      // the wire the user wants comes first
    const best = candidates[0] || null;
    const feasibleCount = candidates.filter((c) => c.violations.length === 0).length;

    const warnings = [];
    if (part.symmetryScore < 0.75) warnings.push('Part appears non-axisymmetric — review by a die engineer required.');
    if (part.undercut.length) warnings.push(`The shank grows thicker again below ${part.undercut.join(' and ')}: this undercut is not in the blows, it has to be cut afterwards.`);
    if (part.boreD > 0) warnings.push('The bore is not in the blows: the calculation starts with a ring that has its bore already. How the bore is made (indenting and piercing, or tube) has to be planned separately.');
    if (part.recess) warnings.push('The recess is planned as a station of its own after the head. Its load in the plan is a rule of thumb.');
    const skin = recessWall(part); if (skin && skin.wall < skin.least) { const size = `${part.recess.kind === 'hex' ? `hexagon ${+part.recess.af.toFixed(2)}` : `Ø${+part.recess.d.toFixed(2)}`} × ${+part.recess.depth.toFixed(2)} deep`; warnings.unshift(skin.through ? `The recess does not fit into this head: with ${size} its corners break through the head${skin.floor < 0 ? ', it goes on into the shank' : ''}. Make it smaller or less deep. The blows are not calculated.` : `Thin head: with ${size} only ${skin.wall.toFixed(2)} mm of metal are left between the corners of the recess and the outside. Below ${skin.least.toFixed(2)} mm (0.12 of the shank, a rule of thumb) the head can crack or come off. Make the recess smaller or less deep.`); }
    if (feasibleCount === 0) warnings.push('No candidate met all constraints — increase press capacity or switch to warm forging.');
    if (part.reviewNote) warnings.push(part.reviewNote);
    const tb = threadBlank(part.thread); if (tb) warnings.push(`${tb.name}: ${part.threadOn ? `it goes on the piece Ø${part.threadOn.d} × ${part.threadOn.l}${part.threadOn.core ? ', which is drawn at its core' : ''} (with another length, write it under Thread L). This piece` : part.steps.length > 1 ? 'the threaded end' : 'the shank'} is taken as Ø${tb.blank}, the diameter to roll the thread from (pitch diameter ${tb.d2}, metric tolerance 6g, without plating).${part.steps.length > 1 ? '' : ' If a part of the shank has no thread, give the length of the thread.'}`); else if (part.thread) warnings.push(`The thread "${part.thread}" was not understood: write for example M8, M8x1 or 1/4-20 UNC.`);
    const note = getFS().matNote(part.matKey); if (note) warnings.push(note);

    return {
      part,
      volumes: vols,
      material: { key: mat.key, name: mat.name, K: mat.K, n: mat.n, rho: mat.density },
      best, ...(own ? { chosen: true } : {}),
      candidates: candidates.slice(0, 8),
      feasibleCount,
      warnings,
      disclaimer: 'A proposal by rules and formulas, not verified by a solver or a trial. Loads are for open flat dies: filling a closed cavity needs more. Radii, angles and gaps of the tools are usual start values. The ring of the die is taken with a yield strength of 1200 MPa. Press the blows by calculation and prove the tools with a trial.',
    };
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

  function reportHTML(res, sim, gate = null) {
    const FT = getFT(), toolRows = FT ? FT.tools(res).map((t) => `<li>${esc(FT.words(t))}</li>`).join('') : '';
    const simHtml = sim && FT && sim.key === FT.keyOf(res) ? `<h3>Head pressed step by step (calculated by ${esc(sim.solver)})</h3><ul>${FT.told(sim, FT.headJob(res)).map((q) => `<li>${esc(q)}</li>`).join('')}</ul>${sim.after && getTA() ? `<h3>Weak places, the first to fail on top, and what makes them last longer</h3><ul>${getTA().weak(sim.after, sim).map((q) => `<li>${q.state ? `<b>${q.state}</b> ` : ''}${esc(getTA().line(q))}</li>`).join('')}</ul><p>${esc(getTA().NOTE)}</p>` : ''}${sim.after && getFA() ? `<h3>Stress in the tools, spring back, folds</h3><ul>${getFA().told(sim.after, FT.headJob(res)).map(([s, t]) => `<li>${s ? `<b>${s}</b> ` : ''}${esc(t)}</li>`).join('')}</ul>` : ''}` : '';
    const rows = res.candidates.map((c, i) => `
      <tr${c === res.best ? ' style="background:#e0f2fe;font-weight:600;"' : ''}>
        <td>${i + 1}</td><td>Ø${c.dWire}</td><td>${c.lBlank} mm</td><td>${c.massG} g</td>
        <td>${c.stations}</td><td>${c.upsetRatio}</td><td>${c.peakForceKN} kN</td>
        <td>${c.utilPct}%</td><td>${c.tooling.safetyRing}</td><td>${esc(c.status)}</td><td>${c.score}</td>
      </tr>`).join('');
    const gateHtml = `<h3>Release for a trial</h3><p><b>${gate && gate.ready ? 'Ready for a trial by calculation. Not proven on the press.' : 'NOT RELEASED.'}</b></p><ul>${(gate ? [...gate.reasons, ...gate.notes.map((q) => `To watch: ${q}`)] : ['The limits were not checked.']).map((q) => `<li>${esc(q)}</li>`).join('')}</ul>`;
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
<h3>Stations</h3><ul>${stages}</ul><h3>Tools</h3><ul>${toolRows}</ul>${gateHtml}${simHtml}${hexHtml}
<h3>Ranked Candidates</h3><table><thead><tr><th>#</th><th>Wire</th><th>Blank l₀</th><th>Mass</th><th>Stations</th><th>Upset</th><th>Peak Load</th><th>Press %</th><th>Ring SF</th><th>Status</th><th>Score</th></tr></thead><tbody>${rows}</tbody></table>
<footer style="margin-top:20px;border-top:1px solid #cbd5e1;padding-top:8px;font-size:11px;color:#475569;">Copyright (C) 2026 Parandama, trading as Parandama Systems. Generated offline by Cadora.</footer></body></html>`;
  }

  /* ================= Interactive White/Black Modal UI ================= */
  const W = () => (typeof window !== 'undefined' ? window.WebCAD : null);
  const V = () => (typeof window !== 'undefined' ? window.View3D : null);
  let modal = null;
  let part = sanitizePart(DEFAULT_PART);
  let lastRes = null, chosen = 0, sim = null, simNote = '', simWith = 'own', run = null, look = {}, origin = null, made = null, auto = true, trouble = '';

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

  /* The drawings of the plan, below what the drawing holds already; one step for undo. which: sequence, layout, details. Made again they take the place of the old ones */
  const getSS = () => (typeof window !== 'undefined' ? window.StageSheet : null), today = () => { const d = new Date(), z = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`; };
  function drawSheets(which) {
    const w = W(), SS = getSS(); if (!w || !w.doc || !lastRes || !lastRes.best || !SS || typeof Ent === 'undefined') return null;
    const doc = w.doc, k = 1 / Ent.mm(), gone = new Set(made && made.doc === doc ? which.flatMap((n) => made.ids[n] || []) : []), old = doc.entities.filter((e) => gone.has(e.id)); let low = 0; for (const e of doc.entities) { if (gone.has(e.id)) continue; const b = Ent.bbox(e); if (b && Number.isFinite(b.y1)) low = Math.min(low, b.y1); }
    const notes = [...(k === 1 ? [] : ['DIMENSION LINES IN THE UNIT OF THIS DRAWING, TEXTS IN MILLIMETRES.']), ...lastRes.part.undercut.map((q) => `CUT AFTERWARDS: ${q}`), ...(origin ? origin.h.left.map((q) => `NOT IN THE PLAN: ${q.toUpperCase()}`) : [])], o = { sim: shownSim(), date: today(), notes, unit: k === 1 ? 'mm' : '', release: getRC() ? getRC().stamp(shownCheck(), today()) : '' }; let top = low / k - (doc.entities.length > old.length ? 40 : 0); const out = { doc, key: getFT().keyOf(lastRes), ids: { ...(made && made.doc === doc ? made.ids : {}) }, calc: null, box: { ...(made && made.doc === doc ? made.box : {}) } };
    w.recordChange(() => {
      if (gone.size) doc.entities = doc.entities.filter((e) => !gone.has(e.id)); for (const [n, [c, lt]] of Object.entries(SS.LAYERS)) if (!w.api.layerExists(n)) w.api.allLayers().push({ ...w.newLayer(n, c), ...(lt ? { lt } : {}) });
      for (const n of which) {
        const q = SS[n](lastRes, o), d = top - q.box[3]; if (!doc.dimStyles[q.style]) doc.dimStyles = { ...doc.dimStyles, [q.style]: { ...(doc.dimStyles['ISO-25'] || doc.dimStyles.Standard), txt: 2.5 * q.k * k, asz: 2.5 * q.k * k, exo: 0.8 * q.k * k, exe: 1.25 * q.k * k, dec: k === 1 ? 2 : 4, scale: 1, lfac: 1, zsup: 'trail', anno: false } };
        const ids = Ent.sized(q.ents.map((e) => ({ ...SS.lift(e, d), color: null, lt: null, lw: null, ltScale: null, anno: false }))).map((e) => w.api.add(e).id); out.ids[n] = ids; out.box[n] = { x1: q.box[0] * k, y1: (q.box[1] + d) * k, x2: q.box[2] * k, y2: (q.box[3] + d) * k }; if (q.calc) out.calc = new Map([...q.calc].map(([s, e]) => [s, ids[q.ents.indexOf(e)]])); top = q.box[1] + d - 12 * q.k;
      }
    });
    made = { ...out, calc: out.calc || (made && made.calc) }; const ids = which.flatMap((n) => out.ids[n]); w.api.zoom.along(() => { if (V() && V().active() && !V().split) w._int.setWorkspace('2d', true); w.api.zoom.objects(ids); });
    if (w.log) w.log(`Drew ${which.map((n) => ({ sequence: 'the forging sequence', layout: 'the tools in the press', details: 'every tool with its sizes' })[n]).join(', ')}. They are start values by rules and formulas: check them before making a tool.`); return ids;
  }
  const shownSim = () => (sim && lastRes && getFT() && sim.key === getFT().keyOf(lastRes) ? sim : null);
  /* ---------------- do the limits hold with another wire and other rubbing? (robust-check.js) ---------------- */
  const getRC = () => (typeof window !== 'undefined' ? window.RobustCheck : null); const getPS = () => (typeof window !== 'undefined' ? window.PlanSearch : null); let check = null, checking = null, checkNote = '', give = {}, found = null, before = null;
  const checkKey = () => JSON.stringify([getFT().keyOf(lastRes), give]), shownCheck = () => (check && lastRes && getFT() && check.key === checkKey() ? check.gate : null);
  function stopCheck() { const me = checking; if (!me) return; checking = null; me.stop = true; for (const end of me.ends) end(); }
  async function runCheck() {
    const RC = getRC(), FT = getFT(), res = lastRes, job = FT.headJob(res); if (checking || job.why || !RC) return; const me = checking = { stop: false, ends: new Set(), say: {}, done: 0 }, key = checkKey(), had = shownSim(); check = null; checkNote = '';
    const s = RC.spread(job, give); found = null; render(); const out = await pressCases(me, res, null, () => `${me.done} of 5 cases done. `, had);
    if (me.stop || checking !== me) return; checking = null; check = { key, list: out, spread: s, gate: gateOf(res, out, s) }; render(); writeLoads(); writeStamp();
  }
  const gateOf = (res, out, s) => { const undercut = res.part.undercut || [], slack = getFT().headJob(res).blows.filter((b) => b.slack).map((b) => `station ${b.station}: ${b.slack} mm of wire stand without a wall and may thicken; measure this first in the trial`); return getRC().gate(out, { cert: s.cert, left: origin ? origin.h.left : [], slack: [...slack, ...undercut.map((q) => `cut afterwards: ${q}`), ...(res.best.violations || []).map((q) => `rule: ${q}`)] }); };
  /* presses cases of a plan, three at a time. ids: which of them, null for all. had: a result of the plan itself that is there already */
  async function pressCases(me, res, ids, head, had = null) {
    const RC = getRC(), FT = getFT(), job = FT.headJob(res), s = RC.spread(job, give), list = RC.cases(job, s, { length: res.best.lBlank, d: res.best.dWire }).filter((c) => !ids || ids.includes(c.id)), want = { part: res.part, head: s.head }, out = [];
    const tell = () => { if (checking !== me) return; const n = modal && modal.querySelector('#ptfCheckRun'); if (n) n.textContent = `${head()}${Object.values(me.say).join(' · ')}`; };
    const one = async (c, i) => { let end = null; try { let r; if (c.id === 'plan' && had && had.solver === 'Cadora' && had.after) r = had; else { const a = FT.apart(c.job, 'coarse', (q) => { me.say[c.id] = `${c.name}: ${q.blow}${q.after ? '' : ` ${(100 * q.way).toFixed(0)}%`}`; tell(); }); end = a.stop; me.ends.add(end); r = await a.result; } out[i] = { id: c.id, name: c.name, rows: RC.judge(r, c.job, want) }; if (c.id === 'plan' && r !== had && !me.stop) { me.plan = r; if (lastRes && FT.keyOf(lastRes) === r.key) { sim = r; simNote = ''; } } } catch (e) { out[i] = { id: c.id, name: c.name, error: e && e.message ? e.message : String(e) }; } if (end) me.ends.delete(end); delete me.say[c.id]; me.done++; tell(); };
    let next = 0; const line = async () => { while (next < list.length && !me.stop) { const i = next++; await one(list[i], i); } }, many = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1)); tell(); await Promise.all(Array.from({ length: many }, line));
    return out;
  }
  /* looks for a plan that holds (plan-search.js). The plan on the screen stays until the user takes the one that was found */
  async function runFind() {
    const PS = getPS(), FT = getFT(), res = lastRes, job = FT.headJob(res); if (checking || job.why || !PS) return; const me = checking = { find: true, stop: false, ends: new Set(), say: {}, done: 0 }, s = getRC().spread(job, give); const start = chosen ? { ...res.part, wireD: res.best.dWire } : res.part; let round = 1; found = null; checkNote = ''; render();
    const key = checkKey(), press = async (p, ids) => { if (me.stop) throw new Error('cancelled'); me.done = 0; const l = await pressCases(me, optimizeForging(p), ids, () => `Plan ${round}: ${me.done} of ${ids.length} cases done. `); if (me.stop) throw new Error('cancelled'); return l; };
    let r; try { r = await PS.search(start, press, { mu: s.mu[1], ownWire: Boolean(part.wireD), say: (n, log) => { round = n; me.log = log.slice(); const ol = modal && modal.querySelector('#ptfFindLog'); if (ol) { ol.innerHTML = ''; for (const q of log) ol.appendChild(el('li', {}, q.said.join('; '))); } } }); } catch (e) { if (me.stop || checking !== me) return; checking = null; checkNote = `The search failed: ${e && e.message ? e.message : e}`; render(); return; }
    if (me.stop || checking !== me) return; checking = null; const plan = optimizeForging(r.part), spread = getRC().spread(FT.headJob(plan), give); found = { ...r, key, same: PS.keyOf(r.part) === PS.keyOf(start), sim: me.plan && me.plan.key === FT.keyOf(plan) ? me.plan : null, spread, gate: gateOf(plan, r.cases, spread), plan }; render();
  }
  function takeFound() { const f = found; if (!f || checking) return; before = { ...part }; part = { ...part }; for (const k of getPS().KEYS) { if (f.part[k] === undefined) delete part[k]; else part[k] = f.part[k]; } found = null; chosen = 0; lastRes = optimizeForging(part); check = { key: checkKey(), list: f.cases, spread: f.spread, gate: f.gate }; if (f.sim) { sim = f.sim; simNote = ''; } render(); }
  /* what the search changed and no field shows */
  const special = (p) => [p.headPocket && 'head in a pocket of the punch', p.splitInsert && 'hexagon insert split at the bottom', p.moreMetal !== undefined && `metal in the head ${p.moreMetal > 0 ? '+' : ''}${p.moreMetal} % over its net volume`, p.ringRatio && `outer diameter of the rings ${p.ringRatio} times the insert`, ...Object.entries(p.fitMore || {}).map(([k, v]) => `interference of the ${{ extrude: 'extrusion die', cone: 'cone punch', finish: 'finish punch', heading: 'heading die' }[k]} ${Math.round(100 * v)} % of the rule`)].filter(Boolean);
  function findPart() {
    const f = found && found.key === checkKey() ? found : null, l = special(part), log = checking && checking.find ? checking.log || [] : f ? f.log : [];
    return [
      l.length ? el('div', { id: 'ptfSpecial', class: 'fs-row', style: 'flex-wrap:wrap;margin:4px 0;' }, [el('span', {}, `Set by the search: ${l.join('; ')}.`), el('button', { id: 'ptfRules', disabled: Boolean(checking), onclick: () => { part = { ...part }; for (const k of ['headPocket', 'splitInsert', 'moreMetal', 'ringRatio', 'fitMore', 'edgeR']) delete part[k]; render(); writeStamp(); } }, 'Back to the rules')]) : null,
      before && !checking ? el('div', { class: 'fs-row' }, [el('button', { id: 'ptfBefore', onclick: () => { part = before; before = null; render(); writeStamp(); } }, 'Back to my plan before the search')]) : null,
      checking && checking.find ? el('div', { class: 'fs-card-d' }, 'Each plan is pressed, and what did not hold decides the next change. Changed so far:') : null,
      f ? el('div', { id: 'ptfFound', class: `fs-banner ${f.held ? 'pass' : 'risk'}`, style: 'padding:6px 8px;margin:6px 0;font-weight:600;' }, f.held ? (f.same ? 'This plan holds in all five cases. Nothing has to be changed.' : 'Found: a plan whose limits hold in all five cases, by calculation. Not proven on the press.') : f.same ? 'No change that Cadora knows makes this plan hold. It needs closer tolerances of wire and cut length, softer wire, another material, a wider tolerance or another shape of the part.' : 'No plan was found that holds in every case. This is the best of those that were pressed; what still stands against it is listed below.') : null,
      log.length || (checking && checking.find) ? el('ol', { id: 'ptfFindLog', class: 'fs-checks', style: 'margin:2px 0;' }, log.map((q) => el('li', {}, q.said.join('; ')))) : null,
      f && !f.held ? el('ul', { id: 'ptfFoundLeft', class: 'fs-checks', style: 'margin:2px 0;' }, f.gate.rows.filter((r) => r.state === 'RISK' || r.state === 'OPEN').map((r) => el('li', {}, `${r.at ? `Station ${r.at}, ` : ''}${r.what}: ${r.has}${r.of ? `, limit ${r.of}` : ''} (${r.from.toLowerCase()})`))) : null,
      f && !f.same ? el('div', { class: 'fs-row' }, [el('button', { id: 'ptfFindUse', class: 'fs-pri', onclick: takeFound }, 'Use this plan'), el('span', {}, `Wire Ø${f.plan.best.dWire} × ${f.plan.best.lBlank} mm, ${f.plan.best.stations} stations`)]) : null];
  }
  /* the answer into the sheets that are drawn already */
  function writeStamp() {
    const w = W(), RC = getRC(); if (w && w.busy) { setTimeout(writeStamp, 700); return; } if (!made || !w || w.doc !== made.doc || made.key !== getFT().keyOf(lastRes)) return; const ids = new Set(Object.values(made.ids).flat()), t = RC.stamp(shownCheck(), today()), old = w.doc.entities.filter((e) => ids.has(e.id) && e.type === 'text' && RC.isStamp(e.text) && e.text !== t);
    if (old.length) w.recordChange(() => { for (const e of old) w.doc.entities[w.doc.entities.indexOf(e)] = { ...e, text: t }; });
  }
  function checkCard() {
    const RC = getRC(), job = getFT().headJob(lastRes); if (!RC) return null; const card = (l) => el('div', { class: 'fs-card', id: 'ptfCheck', style: 'margin-bottom:8px;cursor:default;' }, [el('div', { class: 'fs-card-t' }, 'First time right: do the limits hold?'), ...l]); if (job.why) return card([el('div', { class: 'fs-banner risk', style: 'padding:4px 8px;' }, `NOT RELEASED. This plan cannot be calculated: ${job.why}.`)]);
    const s = RC.spread(job, give), g = shownCheck(), td = 'padding:4px 8px;border-bottom:1px solid #e2e8f0;vertical-align:top;font-size:11.5px;text-align:left;', put = (id, label, hint, usual) => el('label', { title: hint }, [label, el('input', { id, type: 'text', inputmode: 'decimal', disabled: Boolean(checking), value: give[id.slice(6)] || '', placeholder: usual, style: 'width:58px;', onchange: (e) => { give = { ...give, [id.slice(6)]: e.target.value.trim() }; render(); writeStamp(); } })]), n = (v) => String(+v.toFixed(3));
    const badge = (t) => el('span', { class: `fs-badge ${t.toLowerCase()}` }, t), list = (t, l) => (l.length ? [el('div', { class: 'fs-lbl', style: 'margin-top:6px;' }, t), el('ul', { class: 'fs-checks', style: 'margin:2px 0;' }, l.map((q) => el('li', {}, q)))] : []);
    return card([
      el('div', { class: 'fs-card-d' }, 'Presses the same tools five times: as planned, and with the hardest and the softest wire, the most and the least rubbing and metal. The worst of all counts.'),
      el('div', { class: 'fs-row', style: 'flex-wrap:wrap;margin:6px 0;' }, [put('ptfCk_rmFrom', 'Wire certificate, tensile from ', 'Lowest tensile strength in the certificates of your wire, MPa', n(Math.round(s.tensile[0]))), put('ptfCk_rmTo', 'to MPa ', 'Highest tensile strength in the certificates of your wire', n(Math.round(s.tensile[1]))), put('ptfCk_muFrom', 'Friction from ', 'Least rubbing that you expect', n(s.mu[0])), put('ptfCk_muTo', 'to ', 'Most rubbing that you expect: worn coating, little oil', n(s.mu[1])), put('ptfCk_dD', 'Wire Ø ± ', 'Tolerance of the wire, mm', n(s.dD)), put('ptfCk_dL', 'Cut length ± ', 'Tolerance of the cut piece, mm', n(s.dL)), put('ptfCk_head', 'Head Ø ± ', 'Tolerance from the drawing of the part, mm. Empty: general tolerance, middle class', n(s.head))]),
      s.odd ? el('div', { class: 'fs-banner risk', style: 'padding:4px 8px;' }, 'The tensile strength does not fit this material. Enter both values in MPa, the lower one first, or choose the right material.') : null,
      el('div', { class: 'fs-row' }, [checking ? el('button', { id: 'ptfCheckStop', onclick: () => { const q = checking && checking.find; stopCheck(); checkNote = q ? 'The search was cancelled.' : 'The check was cancelled.'; render(); } }, 'Cancel') : el('button', { id: 'ptfCheckGo', class: 'fs-pri', onclick: runCheck }, 'Check the limits'), !checking && getPS() ? el('button', { id: 'ptfFind', title: 'Changes wire, extrusion steps, metal, inserts and rings, presses every new plan and stops when all limits hold. The part itself is never changed. Takes several minutes', onclick: runFind }, 'Find a plan that holds') : null, el('span', { id: 'ptfCheckRun' }, checking ? 'Starting...' : check && !g ? 'Something was changed: check again.' : checkNote || (g ? '' : 'Takes some minutes. Until then the sheets say NOT RELEASED.'))]),
      ...findPart(),
      ...(g ? [el('div', { id: 'ptfCheckSays', class: `fs-banner ${g.ready ? 'pass' : 'risk'}`, style: 'padding:6px 8px;margin:6px 0;font-weight:600;' }, g.ready ? 'READY FOR A TRIAL by calculation: all limits hold in all five cases. Not proven on the press.' : `NOT RELEASED: ${g.reasons.length} point(s) open. Do not make these tools yet.`),
        ...list('What stands against it', g.reasons), ...list('To watch in the trial', g.notes), el('div', { class: 'fs-lbl', style: 'margin-top:6px;' }, 'The worst case of every limit'),
        el('div', { style: 'overflow-x:auto;' }, [el('table', { id: 'ptfCheckTable', style: 'border-collapse:collapse;width:100%;background:#fff;color:#111;' }, [el('tr', {}, ['', 'Station', 'What', 'Worst', 'Limit', 'In which case'].map((t) => el('th', { style: td }, t))), ...g.rows.map((r) => el('tr', {}, [el('td', { style: td }, [badge(r.state || 'PASS')]), ...[r.at, r.what, r.has, r.of, r.from].map((t) => el('td', { style: td }, String(t || '')))]))])])] : []),
      el('div', { class: 'fs-card-d', style: 'margin-top:6px;' }, RC.NOT)]);
  }
  /* the calculated loads into the sequence sheet that was drawn before */
  const objectOf = (id) => W().doc.entities.find((e) => e.id === id);
  function writeLoads() {
    const w = W(), s = shownSim(); if (w && w.busy) { setTimeout(writeLoads, 700); return; }      // a command that is running is not broken off for this
    if (made && s && made.key === s.key && w && w.doc === made.doc && made.ids.layout && !made.spring && s.runs.some((r) => r.sliding)) { drawSheets(['layout']); made.spring = true; }      // the spring of a sliding punch is known now
    if (!made || !made.calc || !s || made.key !== s.key || !w || w.doc !== made.doc) return; const jobs = lastRes.best.stages.map((q) => [made.calc.get(q.station), getSS().calcText(q, s)]).filter(([id, t]) => { const e = objectOf(id); return t && e && e.text !== t; });
    if (jobs.length) w.recordChange(() => { for (const [id, t] of jobs) { const e = objectOf(id); w.doc.entities[w.doc.entities.indexOf(e)] = { ...e, text: t }; } });
  }
  function savePDF() { if (!made || made.key !== getFT().keyOf(lastRes) || !made.ids.sequence || !made.ids.layout || !made.ids.details || made.doc !== W().doc) drawSheets(['sequence', 'layout', 'details']); const ids = new Set(Object.values(made.ids).flat()); W().areasPDF(['sequence', 'layout', 'details'].map((n) => made.box[n]), fileOf('forging'), ids); }
  const fileOf = (kind) => `${String(lastRes.part.name || 'part').replace(/[^\p{L}\p{N}._-]+/gu, '-').slice(0, 60)}-${kind}`;
  /* everything in one go: the drawings at once, then every blow; the loads are written into the drawing when they are there */
  async function makeAll() { drawSheets(['sequence', 'layout', 'details']); if (!run && !getFT().headJob(lastRes).why) await runHead(); }

  /* the head pressed with Cadora's own solver. Another one is not offered in the app: only our own comparisons (see the tests) set CadoraOutsideSolver */
  const bridge = () => { const D = typeof window !== 'undefined' && window.CadoraOutsideSolver === true ? window.WebCADDesktop : null; return D && D.feaRunCcx ? D : null; };
  async function runHead() {
    const D = bridge(), FT = getFT(), res = lastRes, job = FT.headJob(res), own = simWith !== 'ccx' || !D; if (run || job.why) return;
    const me = run = { id: `ptf-${Date.now()}`, text: 'Starting...', stop: false, end: null }; sim = null; render();
    const solve = async (text) => { if (me.stop) throw new Error('cancelled'); const ask = (t, s) => D.feaRunCcx(me.id, t, s); return FT.answer(await (window.FeaSolve ? window.FeaSolve.ask(ask, text, 600) : ask(text, 600))); };
    try {
      const say = (q) => { me.text = q.after ? `${q.blow}…` : `${q.blow}: ${(100 * q.way).toFixed(0)}% of the stroke${q.force ? `, ${q.force.toFixed(1)} kN` : ''}${q.failed ? ' (a step did not converge, trying a shorter one)' : ''}`; const n = modal && modal.querySelector('#ptfRun'); if (n) n.textContent = me.text; };
      if (own) { const a = FT.apart(job, 'coarse', say); me.end = a.stop; const s = await a.result; if (run !== me) return; sim = s; } else { const s = await FT.simulate(job, 'coarse', solve, say); if (run !== me) return; sim = s; }
      simNote = '';
    } catch (e) { if (run === me) simNote = me.stop ? 'The calculation was cancelled.' : `The calculation failed: ${e && e.message ? e.message : e}`; } finally { if (run === me) { run = null; render(); if (sim) writeLoads(); } }
  }
  /* 3D picture with all steps, WebGL View3D clip/isosurface/probe bridge, and interactive path plot */
  let probe3D = null, playTimer = 0;
  function stopPlay() { clearInterval(playTimer); playTimer = 0; }
  function stopProbe3D() { if (probe3D) { probe3D(); probe3D = null; } }
  function fieldValBounds(s, job, field) {
    if (field === 'temp') return { lo: Math.max(20, (job.tempC || 20) - 20), hi: Math.max(100, ...s.runs.map((r) => r.maxTempC || 100)) };
    if (field === 'damage') return { lo: 0, hi: 1.0 };
    if (field === 'hv') { let hi = 200; for (const r of s.runs) for (const f of r.frames) for (const pl of f.body.planes) if (pl.hv) for (const v of pl.hv) if (v > hi) hi = v; return { lo: 80, hi }; }
    return { lo: 0, hi: 2 };
  }
  function pushToView3D(FT, s, job) {
    if (!V() || typeof V().setFeaMesh !== 'function') return false;
    const f = look.field === 'fibers' ? 'strain' : (look.field || 'strain');
    const S = FT.toView3DSurface(s, job, { step: look.step, open: look.open !== false, field: f });
    if (!S) return false;
    const { lo, hi } = fieldValBounds(s, job, f), cutFrac = look.cutFrac || 0;
    return V().setFeaMesh(S, {
      values: S.values, lo, hi,
      cut: cutFrac > 0 ? lo + cutFrac * (hi - lo) : -Infinity,
      deformScale: 1, yieldMPa: S.yieldMPa,
      clipAxis: look.clipAxis || 'off', clipFrac: look.clipFrac == null ? 0.5 : look.clipFrac,
    });
  }
  function toggleProbe3D() {
    if (probe3D) { stopProbe3D(); return; }
    const cv = document.getElementById('cv3d'); if (!cv || !V() || typeof V().probeFeaAt !== 'function') return;
    const tip = el('div', { id: 'ptfTip', style: 'position:fixed;display:none;z-index:80;background:#fff;color:#111;border:1px solid #334155;border-radius:4px;padding:6px 8px;font:12px/1.45 system-ui;pointer-events:none;white-space:pre;box-shadow:0 4px 14px rgba(0,0,0,.18);' });
    const down = (e) => {
      if (e.button !== 0) return; const h = V().probeFeaAt(e.clientX, e.clientY); tip.style.display = h ? 'block' : 'none'; if (!h) return;
      e.preventDefault(); e.stopPropagation();
      const lines = [
        `Plastic strain (PEEQ): ${h.peeq.toFixed(3)}`,
        h.temp != null ? `Temperature: ${h.temp.toFixed(1)} °C` : null,
        h.damage != null ? `Damage (CL/Ccrit): ${(h.damage * 100).toFixed(1)}%` : null,
        h.hv != null ? `Hardness: ${Math.round(h.hv)} HV` : null,
        `Est. flow stress: ${h.mises.toFixed(1)} MPa`,
        `Moved: ${h.disp.toFixed(3)} mm`,
        h.cracked ? 'STATUS: FRACTURED (ELEMENT KILLED)' : null,
        `x ${h.point[0].toFixed(2)}  y ${h.point[1].toFixed(2)}  z ${h.point[2].toFixed(2)}`,
      ].filter(Boolean);
      tip.textContent = lines.join('\n');
      const b = tip.getBoundingClientRect(); tip.style.left = `${Math.min(e.clientX + 14, window.innerWidth - b.width - 6)}px`; tip.style.top = `${Math.min(e.clientY + 14, window.innerHeight - b.height - 6)}px`;
    };
    document.body.appendChild(tip); cv.addEventListener('pointerdown', down, true);
    probe3D = () => { cv.removeEventListener('pointerdown', down, true); tip.remove(); };
  }
  function drawPtfPath(cv, FT, s, job) {
    if (!cv || !look.pathPts || look.pathPts.length < 2) return;
    const ctx = cv.getContext('2d'), w = cv.width, h = cv.height, f = look.field === 'fibers' ? 'strain' : (look.field || 'strain');
    const P = FT.sectionPath(s, job, look.step, look.pathPts[0], look.pathPts[1]);
    const key = f === 'temp' ? 'temp' : f === 'damage' ? 'damage' : f === 'hv' ? 'hv' : 'peeq';
    const unit = f === 'temp' ? '°C' : f === 'damage' ? 'CL/Ccrit' : f === 'hv' ? 'HV' : 'PEEQ';
    const vals = P.map((p) => (p.at ? p.at[key] : null)), ok = vals.filter((x) => x != null);
    ctx.fillStyle = '#0f172a'; ctx.fillRect(0, 0, w, h); ctx.font = '10.5px system-ui'; ctx.fillStyle = '#94a3b8';
    if (!ok.length) { ctx.fillText('Path does not cross formed metal in this step.', 12, h / 2); return; }
    const L = P[P.length - 1].s || 1, top = Math.max(...ok) * 1.12 || 1, pad = { l: 44, r: 12, t: 22, b: 22 }, pw = w - pad.l - pad.r, ph = h - pad.t - pad.b;
    ctx.strokeStyle = '#334155'; ctx.strokeRect(pad.l, pad.t, pw, ph); ctx.fillText(top.toFixed(2), 4, pad.t + 8); ctx.fillText('0', 30, pad.t + ph); ctx.fillText(`${unit} along path (0 → ${L.toFixed(2)} mm)`, pad.l + 6, 14);
    ctx.strokeStyle = '#e879f9'; ctx.lineWidth = 2; ctx.beginPath(); let on = false;
    P.forEach((p, i) => { if (vals[i] == null) { on = false; return; } const x = pad.l + (p.s / L) * pw, y = pad.t + (1 - vals[i] / top) * ph; if (on) ctx.lineTo(x, y); else ctx.moveTo(x, y); on = true; }); ctx.stroke();
  }
  function pictures(FT, job) {
    const s = sim, count = FT.steps(s).length, big = Math.min(2, Math.max(1, (typeof window !== 'undefined' && window.devicePixelRatio) || 1)), W = Math.round(420 * big), H = Math.round(330 * big), css = 'width:420px;height:330px;max-width:100%;border:1px solid #cbd5e1;border-radius:4px;';
    if (look.of !== s) look = { of: s, step: count - 1, turn: 0.55, tilt: 0.45, open: true, zoom: 1, field: look.field || 'strain', clipAxis: 'off', clipFrac: 0.5, cutFrac: 0, pathPts: [], look: look.look || 'metal', tools: false };
    const solid = el('canvas', { id: 'ptfSolid', width: W, height: H, title: 'Drag to turn, wheel to zoom', style: `${css}cursor:grab;touch-action:none;` });
    const load = el('canvas', { id: 'ptfLoad', width: W, height: H, style: css });
    const slide = el('input', { id: 'ptfStep', type: 'range', min: 0, max: count - 1, value: look.step, style: 'width:190px;', 'aria-label': 'Step of the blows' });
    const stepLbl = el('span', { id: 'ptfStepTxt', class: 'fs-stat', style: 'min-width:74px;' }, `Step ${look.step + 1}/${count}`);
    const playBtn = el('button', { id: 'ptfPlay', onclick: () => {
      if (playTimer) { stopPlay(); playBtn.textContent = '▶ Play'; return; }
      if (look.step >= count - 1) look.step = 0;
      playBtn.textContent = '⏸ Pause';
      playTimer = setInterval(() => {
        if (!modal || !document.getElementById('ptfStep')) { stopPlay(); return; }
        look.step++;
        if (look.step >= count) { look.step = count - 1; stopPlay(); playBtn.textContent = '▶ Play'; return; }
        slide.value = String(look.step); show();
      }, Math.max(80, Math.min(240, 2600 / Math.max(1, count))));
    } }, '▶ Play');
    const pathCv = look.pathPts && look.pathPts.length === 2 ? el('canvas', { id: 'ptfPath', width: 800, height: 120, class: 'fs-cv', style: 'margin-top:6px;max-width:100%;' }) : null;
    const probeTxt = el('div', { id: 'ptfProbeTxt', class: 'fs-stat', style: 'margin-top:4px;' }, look.probeInfo || 'Tip: toggle Show in 3D + Probe in 3D to inspect exact values on the 3D solid, or define a section path below.');
    let mouse = null, due = 0;
    const show = () => {
      if (due) return;
      due = requestAnimationFrame(() => {
        due = 0;
        FT.paint3D(solid, s, job, look);
        FT.paintLoad(load, s, { step: look.step, mouse });
        stepLbl.textContent = `Step ${look.step + 1}/${count}`;
        if (pathCv) drawPtfPath(pathCv, FT, s, job);
        if (V() && V().hasFeaMesh && V().hasFeaMesh()) pushToView3D(FT, s, job);
      });
    };
    slide.addEventListener('input', () => { stopPlay(); playBtn.textContent = '▶ Play'; look.step = Number(slide.value); show(); });
    solid.addEventListener('pointerdown', (e) => { solid.setPointerCapture(e.pointerId); let x = e.clientX, y = e.clientY; const go = (m) => { look.turn += (m.clientX - x) * 0.01; look.tilt = Math.max(-1.4, Math.min(1.5, look.tilt + (m.clientY - y) * 0.01)); x = m.clientX; y = m.clientY; show(); }, off = () => { solid.removeEventListener('pointermove', go); }; solid.addEventListener('pointermove', go); solid.addEventListener('pointerup', off, { once: true }); solid.addEventListener('pointercancel', off, { once: true }); });
    solid.addEventListener('wheel', (e) => { e.preventDefault(); look.zoom = Math.max(0.5, Math.min(6, look.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15))); show(); }, { passive: false });
    load.addEventListener('pointermove', (e) => { const r = load.getBoundingClientRect(); mouse = ((e.clientX - r.left) * W) / r.width; show(); }); load.addEventListener('pointerleave', () => { mouse = null; show(); });
    const save = (cv, name) => cv.toBlob((b) => { if (b) downloadFile(name, b, 'image/png'); }); show();
    const fObj = FT.steps(s)[look.step], maxR = Math.max(5, ...fObj.body.planes[0].p.map((q) => q[0])), maxZ = Math.max(5, ...fObj.body.planes[0].p.map((q) => q[1]));
    return [
      el('div', { class: 'fs-row', style: 'align-items:flex-start;gap:10px;' }, [solid, load]),
      el('div', { class: 'fs-row', style: 'margin:4px 0;flex-wrap:wrap;gap:6px;' }, [
        playBtn,
        el('label', {}, ['Step ', slide]),
        stepLbl,
        el('label', {}, [el('input', { id: 'ptfOpen', type: 'checkbox', checked: look.open, onchange: (e) => { look.open = e.target.checked; show(); } }), ' cut open']),
        el('label', {}, ['Look ', el('select', { id: 'ptfLook', onchange: (e) => { look.look = e.target.value; show(); } }, [['metal', 'steel, result on the cut'], ['plain', 'steel only'], ['result', 'result all over'], ['simple', 'simple']].map(([v, t]) => el('option', { value: v, selected: (look.look || 'metal') === v }, t)))]),
        el('label', {}, [el('input', { id: 'ptfWithTools', type: 'checkbox', checked: Boolean(look.tools), onchange: (e) => { look.tools = e.target.checked; show(); } }), ' with punch and die']),
        el('label', {}, ['Cut ', el('input', { type: 'range', min: 0, max: 95, value: String(Math.round((look.cutFrac || 0) * 100)), style: 'width:76px;', title: 'Isosurface cutoff', oninput: (e) => { look.cutFrac = +e.target.value / 100; show(); } })]),
        el('label', {}, ['Slice ', el('select', { onchange: (e) => { look.clipAxis = e.target.value; show(); } }, ['off', 'x', 'y', 'z'].map((ax) => el('option', { value: ax, selected: (look.clipAxis || 'off') === ax }, ax.toUpperCase())))]),
        el('input', { type: 'range', min: 0, max: 100, value: String(Math.round((look.clipFrac == null ? 0.5 : look.clipFrac) * 100)), style: 'width:68px;', oninput: (e) => { look.clipFrac = +e.target.value / 100; show(); } }),
        el('button', { onclick: async () => {
          let ok = pushToView3D(FT, s, job);
          if (!ok && V() && V().setView) { V().setView('SW Isometric'); for (let i = 0; i < 40 && !ok; i++) { await new Promise((r) => setTimeout(r, 80)); ok = pushToView3D(FT, s, job); } }
          if (ok && V().zoomFeaMesh) V().zoomFeaMesh();
          look.probeInfo = ok ? 'Shown in WebGL 3D view. Drag model aside to inspect clip plane & colors.' : '3D WebGL view unavailable.'; render();
        } }, 'Show in 3D'),
        el('button', { class: probe3D ? 'fs-tab on' : '', onclick: () => { if (!V() || !V().hasFeaMesh || !V().hasFeaMesh()) pushToView3D(FT, s, job); toggleProbe3D(); render(); } }, 'Probe in 3D'),
        el('button', { onclick: () => { stopProbe3D(); if (V() && V().clearFeaMesh) V().clearFeaMesh(); render(); } }, 'Clear 3D'),
        el('button', { onclick: () => { look.pathPts = look.pathPts && look.pathPts.length === 2 ? [] : [[0, maxZ * 0.5], [maxR, maxZ * 0.5]]; render(); } }, look.pathPts && look.pathPts.length === 2 ? 'Hide Path Plot' : 'Path Plot (Radial)'),
        el('button', { onclick: () => { look.pathPts = [[maxR * 0.5, 0], [maxR * 0.5, maxZ]]; render(); } }, 'Path Plot (Axial)'),
        el('button', { onclick: () => save(solid, 'cadora-head-3d.png') }, 'Save 3D picture'),
        el('button', { onclick: () => { mouse = null; FT.paintLoad(load, s, {}); save(load, 'cadora-head-load.png'); show(); } }, 'Save load graph'),
        el('button', { onclick: () => downloadFile('cadora-head-load.csv', FT.loadCSV(s), 'text/csv;charset=utf-8') }, 'Load as CSV'),
      ]),
      probeTxt,
      pathCv,
    ];
  }
  const getTA = () => { if (typeof window !== 'undefined' && window.ToolAdvice) return window.ToolAdvice; try { if (typeof require !== 'undefined') return require('./tool-advice.js'); } catch (e) { /* ignore */ } return null; };
  /* where it gives up first and what makes it last longer (tool-advice.js) */
  function weakCard(a, weak) {
    const TA = getTA(); if (!TA || !weak.length) return []; const cv = a.tools.some((t) => t.grow) ? el('canvas', { id: 'ptfGrow', width: 800, height: 280, class: 'fs-cv', style: 'margin:6px 0;max-width:100%;' }) : null; if (cv) setTimeout(() => TA.paintGrowth(cv, a), 0); const td = 'padding:5px 8px;border-bottom:1px solid #e2e8f0;vertical-align:top;font-size:11.5px;', small = (t) => el('div', { style: 'color:#475569;' }, t);
    return [el('div', { class: 'fs-lbl', style: 'margin-top:8px;' }, 'Weak places, the first to fail on top, and what makes them last longer'), ...(cv ? [cv] : []), el('div', { style: 'overflow-x:auto;' }, [el('table', { id: 'ptfWeak', style: 'border-collapse:collapse;width:100%;background:#fff;color:#111;' }, [el('tr', {}, ['', 'Where', 'What happens', 'What helps'].map((t) => el('th', { style: `${td}text-align:left;` }, t))),
      ...weak.map((q) => el('tr', {}, [el('td', { style: `${td}white-space:nowrap;` }, [el('b', {}, `${q.no} `), q.state ? el('span', { class: `fs-badge ${q.state.toLowerCase()}` }, q.state) : '']), el('td', { style: td }, [el('b', {}, q.name), small(q.where)]), el('td', { style: td }, [q.what, ...(q.when ? [small(`grows from ${q.when}`)] : [])]), el('td', { style: td }, [...q.help.map((t) => el('div', {}, `• ${t}`)), ...q.not.map((t) => small(`no use: ${t}`)), ...(q.help.length || q.not.length ? [] : [q.state ? 'nothing needed' : '–'])])]))])]), el('div', { class: 'fs-card-d', style: 'margin:4px 0 8px;' }, TA.NOTE)];
  }
  /* stress in the tools, spring back and folds (forge-after.js) */
  function afterwards(job) {
    const FA = getFA(), a = sim && sim.after; if (!FA || !a) return []; const TA = getTA(), weak = TA ? TA.weak(a, sim) : [], out = [el('div', { class: 'fs-lbl', style: 'margin-top:8px;' }, 'Stress and life of the tools, spring back, folds')];
    if (a.tools.some((t) => t.view)) { const cv = el('canvas', { id: 'ptfTools', width: 800, height: 280, class: 'fs-cv', style: 'margin:6px 0;max-width:100%;' }); out.push(cv); setTimeout(() => FA.paint(cv, a, getFT().colour, weak), 0); }
    out.push(...weakCard(a, weak)); out.push(el('div', { id: 'ptfAfter', class: 'fs-checklist' }, FA.told(a, job).map(([s, t]) => el('div', { style: 'display:flex;gap:8px;align-items:baseline;margin:3px 0;font-size:11.5px;' }, [el('span', { class: s ? `fs-badge ${s.toLowerCase()}` : '', style: 'flex:0 0 58px;box-sizing:border-box;text-align:center;' }, s), el('span', {}, t)])))); out.push(...ownTools(a)); return out;
  }
  /* what a tool of the shop really lasted: it sets the calculated life (tool-life.js) */
  function ownTools(a) {
    const TL = window.ToolLife, list = a.tools.filter((t) => !t.why && t.cycle && t.kind !== 'heading'); if (!TL || !list.length) return []; const box = (id, w) => el('input', { id, type: 'text', inputmode: 'decimal', style: `width:${w}px;` }), kept = TL.records().length, say = el('span', { id: 'ptfLifeSay' }, kept ? `${kept} record(s) kept on this computer.` : '');
    const which = el('select', { id: 'ptfLifeTool' }, list.map((t, i) => el('option', { value: i }, t.name))), crack = box('ptfLifeCrack', 80), worn = box('ptfLifeWorn', 56), after = box('ptfLifeAfter', 80), val = (e) => Number(String(e.value).trim().replace(',', '.'));
    return [el('div', { class: 'fs-lbl', style: 'margin-top:8px;' }, 'Your own tool, made and used as calculated here'), el('div', { class: 'fs-row', style: 'flex-wrap:wrap;' }, [which, el('label', {}, ['cracked after ', crack, ' parts']), el('label', {}, ['or worn ', worn, ' mm']), el('label', {}, ['after ', after, ' parts']),
      el('button', { id: 'ptfLifeAdd', onclick: () => { const t = list[Number(which.value)] || list[0], no = TL.record(t, { crackedAfter: val(crack), worn: val(worn), after: val(after) }); if (!no) { render(); return; } say.textContent = no === 'odd' ? `Not kept: with ${Math.round(t.cycle.top / 10) * 10} MPa in every blow this does not fit the strength of carbide. Look for another cause (sharp edge, spark eroded surface, setting), or the tool was not as calculated here.` : no === 'full' ? 'Not kept: this browser stores nothing.' : 'Enter the parts until the crack, or the wear in mm and the parts made until then.'; } }, 'Keep'),
      kept ? el('button', { id: 'ptfLifeForget', onclick: () => { if (window.confirm('Delete all records of your tools on this computer?')) { TL.forget(); render(); } } }, 'Delete records') : '', say])];
  }
  function headCard(b) {
    const FT = getFT(), D = bridge(), job = FT.headJob(lastRes), shown = sim && sim.key === job.key, lines = [];
    if (job.why) lines.push(el('div', { class: 'fs-card-d' }, `Not possible for this plan: ${job.why}.`));
    else lines.push(el('div', { class: 'fs-row' }, [
      D ? el('label', {}, ['Solver ', el('select', { id: 'ptfWith', disabled: Boolean(run), onchange: (e) => { simWith = e.target.value; } }, [['own', 'Cadora (built in)'], ['ccx', 'CalculiX (to compare)']].map(([v, l]) => el('option', { value: v, selected: simWith === v }, l)))]) : '',
      run ? el('button', { onclick: () => { run.stop = true; if (run.end) { run.end(); return; } try { Promise.resolve(D.feaCancel(run.id)).catch(() => {}); } catch (e) { /* already over */ } } }, 'Cancel') : el('button', { class: 'fs-pri', onclick: runHead }, 'Press the head'), el('span', { id: 'ptfRun' }, run ? run.text : ''),
    ]));
    if (simNote && !run) lines.push(el('div', { class: 'fs-banner risk', style: 'padding:4px 8px;' }, simNote));
    if (shown) { const cv = el('canvas', { id: 'ptfSim', width: 800, height: 300, class: 'fs-cv', style: 'margin:6px 0;max-width:100%;' }); const modeSel = el('select', { style: 'margin-left:6px;', onchange: (e) => { look.field = e.target.value; FT.paint(cv, sim, job, look.field); const ps = document.getElementById('ptfSolid'); if (ps) FT.paint3D(ps, sim, job, look); const pp = document.getElementById('ptfPath'); if (pp) drawPtfPath(pp, FT, sim, job); if (V() && V().hasFeaMesh && V().hasFeaMesh()) pushToView3D(FT, sim, job); } }, [['strain', 'Strain + Fibers'], ['temp', 'Temperature °C'], ['damage', 'Ductile Damage'], ['hv', 'Hardness HV'], ['fibers', 'Grain Flow Emphasis']].map(([v, l]) => el('option', { value: v, selected: (look.field || 'strain') === v }, l))); lines.push(el('div', { class: 'fs-row', style: 'margin-top:4px;' }, [el('label', {}, ['Section Field ', modeSel])]), cv, ...pictures(FT, job), el('div', { class: `fs-banner ${sim.done ? 'warn' : 'risk'}`, style: 'padding:4px 8px;' }, sim.done ? 'Calculated, not proven by a trial.' : 'NOT COMPLETE: do not use this load.'), el('ul', { class: 'fs-checks', style: 'margin:4px 0 0;' }, FT.told(sim, job).map((q) => el('li', {}, q))), ...afterwards(job)); setTimeout(() => FT.paint(cv, sim, job, look.field || 'strain'), 0); }
    return el('div', { class: 'fs-card', style: 'margin-bottom:8px;cursor:default;' }, [el('div', { class: 'fs-card-t' }, `Pressed step by step: ${lastRes.part.partKind !== 'headed' ? lastRes.part.partKind : lastRes.part.headShape === 'bihex' ? '12-point head' : lastRes.part.headShape === 'hex' ? 'hexagon' : 'round head'}${lastRes.part.flangeD > lastRes.part.headD ? ' with flange' : ''} (${lastRes.part.tempC > 40 ? `${lastRes.part.tempC}°C` : 'cold'}, 3D)`), el('div', { class: 'fs-card-d' }, 'Includes coupled thermal/rate + die deflection, inter-station cooling, crack element kill, open flash, & buckling safety.'), ...lines]);
  }

  const getAS = () => (typeof window !== 'undefined' ? window.AutoStage : null);
  /* a size changed by hand: what was measured in the solid for that piece no longer holds */
  function setSize(key, v) {
    if (key === 'shankL' && Array.isArray(part.steps) && part.steps.length > 1) { const s = part.steps.map((q) => ({ ...q })), d = v - s.reduce((m, q) => m + q.l, 0), e = s[s.length - 1]; if (e.l + d > 0.05) { e.l += d; part.steps = s; } else part.steps = null; } else if (key === 'shankL' || key === 'shankD') part.steps = null;
    if (['headD', 'headH', 'headShape', 'flangeD', 'flangeH', 'flangeConeDeg'].includes(key)) { part.headVolMm3 = 0; part.outline = null; } part[key] = v; if (origin) origin.changed = true;
  }
  function takeSolid() {
    const w = W(), all = w ? w.doc.entities.filter((e) => e.type === 'solid' && e.mesh) : [], own = all.filter((e) => w.selection.has(e.id)), list = own.length ? own : all; if (!list.length) { refuse('There is no 3D solid in this drawing. Open a STEP file, or a PDF with the drawing of the part.'); return; } refuse(''); getAS().open({ solids: list });
  }
  /* why nothing came of it, in the window too */
  function refuse(why) { trouble = why; render(); }
  /* a part that was read (auto-stage.js) */
  function take(r) {
    stopCheck(); check = null; checkNote = ''; give = {}; found = null; before = null; if (run) stopRun(); part = { ...sanitizePart(DEFAULT_PART), recess: null, outline: null, ...r.h.part, name: r.name || 'Forged Part', thread: r.thread.name || '', threadL: 0, matKey: r.material || part.matKey, maxPressKN: part.maxPressKN, friction: part.friction, processMode: r.warm ? 'warm' : 'closed', tempC: r.warm || 20, reviewNote: '' };
    origin = r; made = null; chosen = r.catalog ? pressable(part) : 0; sim = null; simNote = trouble = ''; openModal(); if (auto) makeAll();
  }
  /* the best wire whose blows can also be calculated: 0 = the best score itself */
  function pressable(p) { const res = optimizeForging(p), why = (d) => getFT().headJob(withWire(res, d)).why; if (!why(0)) return 0; const c = res.candidates.find((q) => q.status !== 'RISK' && !why(q.dWire)); return c ? c.dWire : 0; }

  /* ---------------- a screw, bolt or rivet from the list (fastener-catalog.js) ---------------- */
  const getFC = () => (typeof window !== 'undefined' ? window.FastenerCatalog : null); let shelf = { open: false, field: 'auto', size: {}, L: {}, threadL: 0, drive: '', material: {}, kind: '' };
  const shelfKey = (f) => (f && f.rivet ? 'rivet' : shelf.field), shelfSize = (f) => { const l = getFC().sizes(f, shelf.field), v = shelf.size[shelfKey(f)]; return l.includes(v) ? v : f.rivet ? '5/32 in' : shelf.field === 'aero' ? '1/4-28 UNF' : 'M8'; };
  const shelfLen = (f) => shelf.L[shelfKey(f)] || (f.rivet ? 12 : 30), shelfMat = (f) => { const l = getFC().materials(f, shelf.field), v = shelf.material[shelfKey(f)]; return l.includes(v) ? v : l[0]; };
  function choose(f) {
    shelf.kind = f.id; const r = getFC().make({ kind: f.id, field: shelf.field, size: shelfSize(f), L: shelfLen(f), threadL: f.plain ? 0 : shelf.threadL, drive: shelf.drive, material: shelfMat(f) }); if (!r.ok) { refuse(r.why); return; } take(r);
  }
  function tile(f) {
    const cv = el('canvas', { width: 220, height: 176, style: 'width:110px;height:88px;display:block;margin:0 auto;' }), q = getFC().picture(f.id, f.drives.includes(shelf.drive) ? shelf.drive : ''), g = cv.getContext('2d'), k = 6.6, X = (r) => 110 + r * k, Y = (z) => 12 + (11.5 - z) * k; g.lineJoin = 'round';
    const line = (l, c, w, dash = []) => { g.strokeStyle = c; g.lineWidth = w; g.setLineDash(dash); g.beginPath(); l.forEach(([r, z], i) => (i ? g.lineTo(X(r), Y(z)) : g.moveTo(X(r), Y(z)))); g.stroke(); };
    g.beginPath(); [...q.o, ...q.o.slice().reverse().map(([r, z]) => [-r, z])].forEach(([r, z], i) => (i ? g.lineTo(X(r), Y(z)) : g.moveTo(X(r), Y(z)))); g.closePath(); g.fillStyle = '#dbe3ec'; g.fill(); g.setLineDash([]); g.strokeStyle = '#1e293b'; g.lineWidth = 3; g.stroke();
    for (const l of q.face) for (const m of [1, -1]) line(l.map(([r, z]) => [m * r, z]), '#1e293b', 2); if (q.thread) for (let z = -2; z > q.low; z -= 1.3) line([[-5, z], [5, z - 0.65]], '#64748b', 1.5); if (q.dr) line([[-q.dr.w, q.top], [-q.dr.w, q.dr.z], [q.dr.w, q.dr.z], [q.dr.w, q.top]], '#b91c1c', 2, [7, 5]);
    return el('button', { class: 'ptfKind', 'data-kind': f.id, title: `${f.label}: starts at once with the size and length above`, style: `width:136px;padding:4px;text-align:center;white-space:normal;line-height:1.25;background:#fff;color:#111;border:${shelf.kind === f.id ? '2px solid #2563eb' : '1px solid #cbd5e1'};border-radius:6px;cursor:pointer;`, onclick: () => choose(f) }, [cv, el('span', { style: 'font-size:11.5px;' }, f.label)]);
  }
  function shelfCard() {
    const C = getFC(), list = C.list(shelf.field), screws = list.filter((f) => !f.rivet), rivets = list.filter((f) => f.rivet), pick = (id, label, l, v, on, name = (x) => x) => el('label', {}, [label, el('select', { id, onchange: (e) => { on(e.target.value); render(); } }, l.map((x) => el('option', { value: x, selected: x === v }, name(x))))]), numb = (id, label, v, on, hint = '') => el('label', { title: hint }, [label, el('input', { id, type: 'number', min: 0, step: 1, value: String(v), style: 'width:70px;', onchange: (e) => { on(num(e.target.value, v)); render(); } })]);
    const group = (l, thread) => { const f = l[0]; if (!f) return []; const key = shelfKey(f), fm = getFM(), id = thread ? '' : 'R'; return [
      el('div', { class: 'fs-row', style: 'margin:6px 0 4px;' }, [el('b', {}, thread ? 'Screws and bolts' : 'Rivets'), pick(`ptfSize${id}`, 'Size ', C.sizes(f, shelf.field), shelfSize(f), (v) => { shelf.size[key] = v; }), numb(`ptfLen${id}`, 'Length mm ', shelfLen(f), (v) => { shelf.L[key] = v; }, 'Under the head; for countersunk heads over all'),
        ...(thread ? [numb('ptfThr', 'Thread length mm ', shelf.threadL, (v) => { shelf.threadL = v; }, '0: threaded up to the head'), pick('ptfDrive', 'Drive ', ['', 'hex', 'lobe', 'cross'], shelf.drive, (v) => { shelf.drive = v; }, (x) => (x ? C.DRIVES[x] : 'the usual one'))] : []), pick(`ptfMat${id}`, 'Wire ', C.materials(f, shelf.field), shelfMat(f), (v) => { shelf.material[key] = v; }, (x) => fm.DB[x].name)]),
      el('div', { style: 'display:flex;flex-wrap:wrap;gap:6px;' }, l.map(tile))]; };
    return el('div', { class: 'fs-card', id: 'ptfShelf', style: 'margin-bottom:8px;cursor:default;' }, [
      el('div', { class: 'fs-row' }, [el('div', { class: 'fs-card-t' }, 'Choose a head: the rest runs by itself'), ...[['auto', 'Automotive'], ['aero', 'Aerospace']].map(([v, l]) => el('button', { id: `ptfField-${v}`, class: `fs-tab${shelf.field === v ? ' on' : ''}`, onclick: () => { shelf.field = v; render(); } }, l))]),
      el('div', { class: 'fs-card-d' }, 'Set size, length and wire first, then click a picture. Wire, blows, drawings, tools and the pressing follow. Thread and key widths are the usual ones; the other sizes are start values by proportion, not those of a standard.'),
      ...group(screws, true), ...group(rivets, false), el('div', { class: 'fs-card-d', style: 'margin-top:6px;' }, C.NOT)]);
  }
  function openShelf() { shelf.open = true; openModal(); }
  /* what was read, what is not in the plan, what a solid cannot tell */
  function readCard() {
    const h = origin.h, ask = []; if (origin.catalog) ask.push('The wire is the one from the list: change it above if yours is another.'); else if (!origin.material) ask.push('The material is not in the file: choose it above. All loads follow from it.'); ask.push(`Press: ${lastRes.part.maxPressKN} kN is a start value, set the press that you have.`); if (origin.thread.odd) ask.push('Thread: the modelled one fits no standard size.'); const like = !part.thread && origin.thread.maybe;
    return el('div', { class: 'fs-card', id: 'ptfRead', style: 'margin-bottom:8px;cursor:default;' }, [
      el('div', { class: 'fs-card-t' }, `${origin.catalog ? 'Chosen' : 'Read from'}${origin.catalog ? ':' : ''} ${origin.name || 'the solid'}${origin.changed ? ' (some sizes were changed by hand since)' : ''}`),
      el('ul', { class: 'fs-checks', style: 'margin:4px 0;' }, [...getAS().words(h), ...h.note.map((q) => q[0].toUpperCase() + q.slice(1)), ...origin.notes].map((q) => el('li', {}, q))),
      h.left.length ? el('div', { class: 'fs-banner risk', style: 'padding:4px 8px;margin:4px 0;' }, `Not in the plan: ${h.left.join('; ')}.`) : null,
      el('div', { class: 'fs-card-d' }, `Please check: ${ask.join(' ')}`), like ? el('div', { class: 'fs-row', style: 'margin-top:4px;' }, [el('span', {}, `The shank Ø${+origin.thread.at.toFixed(2)} has the size of a thread ${like}. With a thread it is forged thinner and rolled afterwards.`), el('button', { id: 'ptfLike', onclick: () => { part.thread = like; if (auto) { render(); if (run) stopRun(); makeAll(); } else render(); } }, `Yes, thread ${like}`)]) : null,
    ]);
  }
  function stopRun() { const me = run; if (!me) return; me.stop = true; run = null; if (me.end) { me.end(); return; } const D = bridge(); if (D) Promise.resolve(D.feaCancel(me.id)).catch(() => {}); }

  function render() {
    if (!modal) return;
    const fm = getFM();
    const matKeys = fm.billetKeys();
    lastRes = withWire(optimizeForging(part), chosen); if (lastRes.best.dWire !== chosen) chosen = 0;
    const b = lastRes.best;
    const body = modal.querySelector('#ptfBody');
    body.innerHTML = '';

    const numIn = (label, key, step = '0.5') => el('label', {}, [
      label,
      el('input', {
        type: 'number', step, value: String(part[key]), style: 'width:76px;',
        onchange: (e) => { setSize(key, num(e.target.value, part[key])); render(); },
      }),
    ]);

    body.appendChild(el('div', { class: 'fs-banner warn' }, lastRes.disclaimer)); if (trouble) body.appendChild(el('div', { class: 'fs-banner risk', id: 'ptfWhy' }, trouble));
    body.appendChild(el('div', { class: 'fs-row', style: 'margin-bottom:6px;' }, [
      el('button', { id: 'ptfFile', class: 'fs-pri', title: 'The finished part as a STEP file, or its drawing as a PDF', onclick: () => getAS().open({ pick: true }) }, 'Open STEP or PDF…'),
      el('button', { id: 'ptfTake', title: 'Reads the solid that is selected in the drawing, or the only one there is', onclick: takeSolid }, 'Read 3D solid'),
      getFC() ? el('button', { id: 'ptfShelfOpen', class: 'fs-pri', title: 'Heads of screws, bolts and rivets for cars and aircraft: a click on one starts everything', onclick: () => { shelf.open = !shelf.open; render(); } }, shelf.open ? 'Close the list' : 'Choose screw or bolt…') : '',
      el('label', { title: 'As soon as a part was read or chosen: all sheets are drawn and every blow is calculated' }, [el('input', { id: 'ptfAuto', type: 'checkbox', checked: auto, onchange: (e) => { auto = e.target.checked; } }), ' draw and press by itself']),
      el('label', {}, ['Material ', el('select', { onchange: (e) => { part.matKey = e.target.value; if (origin) origin.material = part.matKey; render(); } },
        matKeys.map((k) => el('option', { value: k, selected: part.matKey === k }, fm.DB[k].name)))]),
      el('label', {}, ['Head ', el('select', { onchange: (e) => { setSize('headShape', e.target.value); render(); } },
        [['round', 'Round / Cylinder'], ['hex', 'Hexagon (AF)'], ['bihex', '12-Point (Bihex)']].map(([v, l]) => el('option', { value: v, selected: part.headShape === v }, l)))]),
      el('label', {}, ['Mode ', el('select', { onchange: (e) => { part.processMode = e.target.value; if (e.target.value === 'warm' && part.tempC < 250) part.tempC = 650; render(); } },
        [['closed', 'Closed-Die Cold'], ['warm', 'Warm / Hot Forging'], ['open_flash', 'Open Flash']].map(([v, l]) => el('option', { value: v, selected: part.processMode === v }, l)))]),
      el('label', {}, ['Part ', el('select', { onchange: (e) => { setSize('partKind', e.target.value); if (e.target.value !== 'headed') setSize('shankL', 0); render(); } },
        [['headed', 'Bolt / Screw'], ['nut', 'Nut (Hollow)'], ['sleeve', 'Sleeve / Bushing'], ['washer', 'Washer'], ['pin', 'Plain Pin']].map(([v, l]) => el('option', { value: v, selected: (part.partKind || 'headed') === v }, l)))]),
    ]));

    if (shelf.open && getFC()) body.appendChild(shelfCard());
    body.appendChild(el('div', { class: 'fs-row', style: 'margin-bottom:6px;' }, [
      numIn('Head Ø ', 'headD'), numIn('Head H ', 'headH'),
      numIn('Flange Ø ', 'flangeD'), numIn('Flange H ', 'flangeH'), numIn('Flange cone ° ', 'flangeConeDeg', '5'),
      numIn('Bore Ø ', 'boreD', '0.5'),
      el('label', { title: 'For example M8, M8x1 or 1/4-20 UNC. The shank then gets the diameter to roll the thread from.' }, ['Thread ', el('input', { id: 'ptfThread', type: 'text', value: part.thread || '', placeholder: 'none', style: 'width:84px;', onchange: (e) => { part.thread = e.target.value; render(); } })]),
      threadBlank(part.thread) ? el('span', {}, `Shank Ø ${lastRes.part.shankD} (from the thread)`) : numIn('Shank Ø ', 'shankD'), numIn('Shank L ', 'shankL'), threadBlank(part.thread) ? numIn('Thread L ', 'threadL') : '',
      numIn('Temp °C ', 'tempC', '10'), numIn('Dwell s ', 'dwellSec', '0.1'), numIn('Reheat °C ', 'reheatC', '25'), numIn('Press SPM ', 'spm', '5'),
      numIn('Press kN ', 'maxPressKN', '50'), numIn('Friction μ ', 'friction', '0.01'), numIn('Strength factor ', 'kFactor', '0.01'),
      el('label', { title: 'Open: the wire stands free above the die. Trap: the whole wire is held in the die. Automatic: trap above 25% reduction of area' }, ['Extrusion ', el('select', { id: 'ptfHold', onchange: (e) => { part.extrudeHold = e.target.value; render(); } }, [['', 'Automatic'], ['open', 'Open extrusion'], ['trap', 'Trap extrusion']].map(([v, l]) => el('option', { value: v, selected: (part.extrudeHold || '') === v }, l)))]),
      el('label', { title: 'How many dies make one thinner diameter. More steps: less pressure on the punch, one more station each' }, ['Steps ', el('select', { id: 'ptfSteps', onchange: (e) => { if (e.target.value) part.extrudeSteps = +e.target.value; else delete part.extrudeSteps; render(); } }, [['', 'Automatic'], ['1', '1'], ['2', '2'], ['3', '3']].map(([v, l]) => el('option', { value: v, selected: String(part.extrudeSteps || '') === v }, l)))]),
      ...[['wireD', 'Own wire Ø ', '0.1', 'The wire you have. Automatic: the best score of the usual sizes'], ['dieAngle', 'Die half angle ° ', '1', 'Slope of the cone in the extrusion die to the axis. Automatic: 15'], ['dieLand', 'Land ', '0.1', 'Length of the narrowest bore of the extrusion die. Automatic: 0.15 times its diameter'], ['dieRelief', 'Relief / side ', '0.05', 'How much wider the die is behind the land, on each side. Automatic: 0.1'], ['dieR', 'R bore to cone ', '0.1', 'Radius between the bore and the cone. Automatic: a tenth of the bore'], ['dieLandR', 'R cone to land ', '0.1', 'Radius between the cone and the land. Automatic: a tenth of the exit']].map(([k, label, step, title]) => el('label', { title }, [label, el('input', { id: `ptf_${k}`, type: 'number', min: '0', step, placeholder: 'auto', style: 'width:64px;', value: part[k] || '', onchange: (e) => { const v = parseFloat(e.target.value); if (v > 0) part[k] = v; else delete part[k]; render(); } })])),
      el('label', { title: 'The first cone preform is made with a spring-loaded sleeve that holds the wire on the die' }, [el('input', { id: 'ptfSlide', type: 'checkbox', checked: Boolean(part.slideCone), onchange: (e) => { part.slideCone = e.target.checked; render(); } }), ' sliding cone punch (spring)']),
      el('label', { title: 'Coupled elastic radial ring expansion during cavity filling' }, [el('input', { type: 'checkbox', checked: part.coupledDie !== false, onchange: (e) => { part.coupledDie = e.target.checked; render(); } }), ' coupled die']),
      el('label', { title: 'Elements whose damage passes the limit lose their strength, like cracked metal' }, [el('input', { type: 'checkbox', checked: part.elementKill !== false, onchange: (e) => { part.elementKill = e.target.checked; render(); } }), ' cracked elements give way']),
    ]));

    if (origin) body.appendChild(readCard());
    if (part.slideCone && !(lastRes.best && lastRes.best.stages.some((q) => q.cone))) body.appendChild(el('div', { id: 'ptfSlideNo', class: 'fs-banner', style: 'padding:4px 8px;' }, 'Sliding cone punch: this plan has no cone preform, so nothing slides. It comes with a longer head or a thinner wire.'));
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
      body.appendChild(headCard(b)); const ck = checkCard(); if (ck) body.appendChild(ck);
    }
    if (b.hexFill) {
      body.appendChild(el('div', { class: 'fs-card', style: 'margin-bottom:8px;cursor:default;' }, [
        el('div', { class: 'fs-card-t' }, `Hex Corner-Filling ${b.hexFill.tooThick ? 'not possible' : 'Solutions'} (AF ${b.hexFill.af} → AC Ø${b.hexFill.acrossCornersMm} mm · ${b.hexFill.cornerFillStatus.replace(/_/g, ' ')})`),
        b.hexFill.tooThick ? null : el('div', { class: 'fs-card-d' }, `${b.headBlows > 1 ? 'Preform' : 'Wire'} Ø${b.hexFill.recommendedPreformD} mm · Corner flow ${b.hexFill.radialTravelMm} mm · Est. corner pressure ${b.hexFill.cornerFillPressureMPa} MPa (${b.hexFill.cornerFactor}× flat) · Min fillet R${b.hexFill.cornerFilletMinMm} mm · Vent hole Ø${b.hexFill.ventHoleMm} mm`),
        el('ul', { class: 'fs-checks', style: 'margin:4px 0 0;' }, b.hexFill.solutions.map((txt) => el('li', {}, txt))),
      ]));
    }

    const FS = typeof window !== 'undefined' ? window.FractureShear : null;
    const RS = typeof window !== 'undefined' ? window.RollingSolver : null;
    const shearInfo = FS && FS.simulateCutoffShear ? FS.simulateCutoffShear({ wireD: b.dWire, blankL: b.lBlank, matKey: lastRes.part.matKey, tempC: lastRes.part.tempC }) : null;
    const tb = threadBlank(lastRes.part.thread);
    const rollInfo = tb && RS && RS.simulateThreadRoll ? RS.simulateThreadRoll({ matKey: lastRes.part.matKey, majorD: tb.d, pitch: tb.P, blankD: tb.blank, threadL: lastRes.part.threadL || Math.min(25, b.lBlank * 0.6), friction: lastRes.part.friction, tempC: lastRes.part.tempC }) : null;
    if (shearInfo || rollInfo) {
      body.appendChild(el('div', { class: 'fs-card', style: 'margin-bottom:8px;cursor:default;' }, [
        el('div', { class: 'fs-card-t' }, 'Wire cutting and thread rolling, estimated by formula'),
        shearInfo ? el('div', { class: 'fs-card-d' }, `Moving-Knife Cutoff (8% clr): peak ${shearInfo.peakShearKN} kN · rollover ${shearInfo.rolloverMm} / burnish ${shearInfo.burnishMm} / burr ${shearInfo.burrMm} mm · cut angle ${shearInfo.squarenessDeg}° (${shearInfo.status})`) : null,
        rollInfo ? el('div', { class: 'fs-card-d', style: 'margin-top:3px;' }, `Thread rolling (${tb.name}, pitch ${+tb.P.toFixed(3)} mm, blank Ø${rollInfo.blankD} mm, ${+rollInfo.threadL.toFixed(1)} mm long): about ${Math.round(rollInfo.peakForceKN)} kN on the dies, a rough guide only`) : null,
      ]));
    }

    const rows = lastRes.candidates.slice(0, 6).map((c, i) => el('tr', { class: c === b ? 'on' : '', title: 'Click to use this wire', style: 'cursor:pointer;', onclick: () => { chosen = c.dWire; delete part.wireD; render(); } }, [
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
      el('button', { id: 'ptfAll', class: 'fs-pri', disabled: Boolean(run), title: 'All three sheets, and then every blow calculated; the loads are written into the sheet', onclick: makeAll }, 'Draw all and press all'),
      el('button', { onclick: () => drawSheets(['sequence']) }, 'Draw Stages in 2D'),
      el('button', { onclick: () => drawSheets(['layout']) }, 'Draw Press Layout'),
      el('button', { onclick: () => drawSheets(['details']) }, 'Draw Tools in 2D'),
      el('button', { id: 'ptfPdf', title: 'The three sheets as one PDF', onclick: savePDF }, 'Save sheets as PDF'),
      el('button', { class: 'fs-pri', onclick: () => {
        if (typeof window !== 'undefined' && window.FormingStudio && window.FormingStudio.openModal && W() && W().doc) {
          W().doc.formingProject = window.FormingStudio.sanitizeProject(b.project);
          window.FormingStudio.openModal('view2d');
        }
      } }, 'Open in FORMINGSTUDIO'),
      el('button', { onclick: () => downloadFile('cadora-forge-opt.csv', reportCSV(lastRes), 'text/csv;charset=utf-8') }, 'Export CSV'),
      el('button', { onclick: () => downloadFile('cadora-forge-opt.html', reportHTML(lastRes, sim, shownCheck()), 'text/html;charset=utf-8') }, 'Export HTML'),
    ]));

    setTimeout(() => drawStageStrip(cv, lastRes), 0);
  }

  function closeModal() { stopCheck(); stopRun(); stopPlay(); stopProbe3D(); if (modal) { modal.remove(); modal = null; } }
  function openModal() {
    if (modal) { render(); return; }
    const hd = el('div', { class: 'fs-hd' }, [
      el('span', {}, 'Cadora PARTTOFORGE — Blank, Blows & Die Proposal'),
      el('button', { title: 'Close', onclick: closeModal }, '×'),
    ]);
    modal = el('div', { id: 'ptfModal', class: 'fs-modal', style: 'width:min(1080px,97vw);height:auto;max-height:92vh;' }, [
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

  function* FASTENERSTAGE(api) {
    openShelf(); api.log('FASTENERSTAGE: set size and length, then click a head. Wire, blows, drawings and the pressing follow by themselves.');
  }
  if (typeof Commands !== 'undefined') { Commands.defs.FASTENERSTAGE = [FASTENERSTAGE, 'Screws, bolts and rivets to choose from: a click on a head makes the forging sequence, the drawings and the calculation']; Object.assign(Commands.aliases, { BOLTSTAGE: 'FASTENERSTAGE', SCREWSTAGE: 'FASTENERSTAGE' }); }

  const getLastSim = () => (sim && lastRes && getFT() ? { sim, job: getFT().headJob(lastRes), res: lastRes } : null);
  return { DEFAULT_PART, STD_WIRES, HSS_MPA, heldPressure, shankSteps, threadBlank, coneFor, withWire, sanitizePart, partVolumes, recessWall, analyzeHexFill, optimizeShrinkFit, trapped, optimizeForging, reportCSV, reportHTML, openModal, closeModal, openShelf, take, refuse, getLastSim };
})();

if (typeof module !== 'undefined') module.exports = PartToForge;
if (typeof window !== 'undefined') window.PartToForge = PartToForge;
