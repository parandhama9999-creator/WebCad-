// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Pure unit tests for PartToForge optimizer (webcad/js/part-to-forge.js).
 * Run with: node webcad/tests/part-to-forge.test.js */
'use strict';

const assert = require('assert');
const path = require('path');
const PTF = require(path.join(__dirname, '..', 'js', 'part-to-forge.js'));

let passed = 0;
function ok(name, cond) { assert.ok(cond, name); passed++; }

/* 1. Default M12 flange bolt optimization */
const res = PTF.optimizeForging(PTF.DEFAULT_PART);
ok('optimizer returns a winner candidate', Boolean(res.best && res.candidates.length >= 2));
ok('winner score is <= all other candidates', res.candidates.every((c) => res.best.score <= c.score));
ok('blank volume matches gross volume', Math.abs(Math.PI * (res.best.dWire / 2) ** 2 * res.best.lBlank - res.volumes.vGross) < res.volumes.vGross * 0.02);
ok('stations include cutoff + heading', res.best.stations >= 2 && res.best.stages[0].kind === 'cutoff');
ok('shrink-fit tooling dimensions are valid', res.best.tooling.insertOD > res.best.tooling.insertID && res.best.tooling.ringOD > res.best.tooling.insertOD);
ok('M12 bolt finds feasible design under 1200 kN', res.feasibleCount >= 1 && res.best.violations.length === 0);

/* 2. A wire that is long against its diameter needs more than one blow; a thicker wire that is extruded may avoid it */
const longHead = PTF.optimizeForging({ name: 'Long Rivet', matKey: 'C1018', headD: 11, headH: 17, shankD: 6, shankL: 14, maxPressKN: 900 });
ok('high upset ratio chooses >= 2 heading blows', longHead.best.upsetRatio > 2.5 && longHead.best.headBlows >= 2 && longHead.best.stages.some((s) => s.kind === 'preform'));
const veryLong = PTF.optimizeForging({ name: 'Longer Rivet', matKey: 'C1018', headD: 12, headH: 20, shankD: 6, shankL: 12, maxPressKN: 900 });
ok('every wire over 2.5 diameters gets >= 2 heading blows', [...longHead.candidates, ...veryLong.candidates].every((c) => c.upsetRatio <= 2.5 || c.headBlows >= 2) && veryLong.candidates.some((c) => c.upsetRatio > 2.5));
ok('a head hardly wider than a thick wire: that wire is extruded instead', veryLong.best.violations.length === 0 && veryLong.best.upsetRatio < 2.5 && veryLong.best.extPasses >= 1, JSON.stringify([veryLong.best.dWire, veryLong.best.upsetRatio]));

/* 3. Under-sized press reports violation honestly (never fakes PASS) */
const tinyPress = PTF.optimizeForging({ name: 'Heavy Bolt', matKey: 'SS304', headD: 30, headH: 14, shankD: 18, shankL: 50, maxPressKN: 100 });
ok('under-sized press reports RISK and warning', tinyPress.best.status === 'RISK' && tinyPress.feasibleCount === 0 && tinyPress.warnings.length >= 1);

/* 4. Large extrusion reduction splits into 2 passes */
const heavyExt = PTF.optimizeForging({ name: 'Thin Pin', matKey: 'Al6061', headD: 20, headH: 5, shankD: 6, shankL: 40, maxPressKN: 1000 }, { wires: [16] });
ok('extrusion reduction > 65% splits into 2 passes', heavyExt.best.extPasses === 2 && heavyExt.best.totalExtRedPct > 80);

/* 5. The shank as it was read from a solid: steps, the length of a thread, a groove that cannot be forged, a recess. No metal is lost, whatever the shank looks like */
{
  const cyl = (d, l) => (Math.PI * d * d * l) / 4, of = (g) => g.reduce((v, q) => v + cyl(q.d, q.l), 0), base = { matKey: 'C1018', headD: 18, headH: 7, maxPressKN: 2000 };
  const two = PTF.sanitizePart({ ...base, steps: [{ d: 11, l: 8 }, { d: 9, l: 20 }] }); ok('steps of the shank are kept', JSON.stringify(two.steps) === JSON.stringify([{ d: 11, l: 8 }, { d: 9, l: 20 }]) && two.shankD === 11);
  const plan = PTF.optimizeForging({ ...base, steps: [{ d: 11, l: 8 }, { d: 9, l: 20 }] }), end = plan.best.stages[plan.best.stages.length - 1].segs;
  ok('both steps come out of the last blow', end.length === 3 && Math.abs(end[1].d - 11) < 0.02 && Math.abs(end[2].d - 9) < 0.02 && Math.abs(end[2].l - 20) < 0.05);
  ok('every blow has the metal of the part, with 2 % more for the head', plan.candidates.every((c) => c.stages.every((q) => Math.abs(of(q.segs) - (1.02 * cyl(18, 7) + cyl(11, 8) + cyl(9, 20))) < 0.002 * plan.volumes.vGross)));
  const tb = PTF.threadBlank('M10'); ok('blank of a rolled thread lies between its core and its outside', tb.d === 10 && tb.blank > 8.6 && tb.blank < 9.3);
  const part = PTF.sanitizePart({ ...base, thread: 'M10', shankL: 40, threadL: 26 }); ok('a thread on a part of the length: the rest keeps the full diameter', part.steps.length === 2 && part.steps[0].d === 10 && Math.abs(part.steps[0].l - 14) < 1e-6 && Math.abs(part.steps[1].d - tb.blank) < 0.001 && Math.abs(part.steps[1].l - 26) < 1e-6 && part.steps[1].rolled === true);
  /* a thread drawn as a plain cylinder: on which piece of the shank it goes */
  for (const [what, steps, at, core] of [['grip and an end drawn at the core of the thread', [[10, 11.4], [8.4, 17.2]], 1, true], ['grip and an end drawn at the outside', [[12, 11], [10, 20]], 1, false], ['grip, relief, thread', [[10, 12], [8, 2.5], [10, 18]], 2, false], ['thread and a point', [[10, 25], [7, 5]], 0, false], ['grip and an end drawn as the tap drill', [[10, 15], [8.5, 20]], 1, true]]) {
    const q = PTF.sanitizePart({ ...base, thread: 'M10', steps: steps.map(([d, l]) => ({ d, l })) }), on = q.threadOn; ok(`thread: ${what}`, on.d === steps[at][0] && on.l === steps[at][1] && on.core === core && q.steps.some((g) => g.rolled && Math.abs(g.l - steps[at][1]) < 1e-6 && g.d === tb.blank), JSON.stringify([on, q.steps]));
  }
  const whole = PTF.sanitizePart({ ...base, thread: 'M10', shankL: 40 }); ok('a thread on all of it: one piece', whole.steps.length === 1 && Math.abs(whole.steps[0].d - tb.blank) < 0.001);
  const nick = PTF.sanitizePart({ ...base, steps: [{ d: 7, l: 2 }, { d: 9, l: 20 }] }); ok('an undercut is filled for the blow and named', nick.steps.length === 1 && nick.steps[0].d === 9 && Math.abs(nick.steps[0].l - 22) < 1e-6 && nick.undercut.length === 1 && /7/.test(nick.undercut[0]));
  const plain = PTF.optimizeForging({ ...base, headH: 10, shankD: 10, shankL: 30 }), hole = PTF.optimizeForging({ ...base, headH: 10, shankD: 10, shankL: 30, recess: { kind: 'hex', af: 8, depth: 5 }, recessVolMm3: (Math.sqrt(3) / 2) * 64 * 5 });
  ok('a recess is a blow of its own', hole.best.stages.some((q) => q.kind === 'recess') && !plain.best.stages.some((q) => q.kind === 'recess')); ok('and its metal is not in the wire', Math.abs(plain.volumes.vGross - hole.volumes.vGross - (Math.sqrt(3) / 2) * 64 * 5) < 0.02 * plain.volumes.vGross);
  ok('nothing guesses a part from the box of a solid any more', PTF.analyzeSolidInfo === undefined);
}

/* 5b. A long wire held in the extrusion die rubs on all of its length. The estimate against runs of the own solver (js/flow-solver.js, coarse and fine mesh), and a plan that keeps away from what breaks a punch */
{
  const m = (k) => PTF.optimizeForging({ matKey: k, headD: 15, headH: 6, shankD: 9, shankL: 30 }).material, steel = m('C1018'), alu = m('Al6061T6'), kN = (M, mu, from, to, long) => (PTF.heldPressure(M, mu, from, to, long) * Math.PI * from * from) / 4000;
  for (const [M, mu, from, to, long, low, high] of [[steel, 0.1, 8.5, 6, 47.6, 174, 206], [steel, 0.04, 8.5, 6, 47.6, 49, 49], [steel, 0.1, 10, 7, 35.6, 138, 138], [steel, 0.1, 11, 8.12, 28.4, 99, 99], [steel, 0.1, 10, 8, 41.6, 86, 91], [alu, 0.1, 8.5, 6, 48.2, 118, 118]]) { const v = kN(M, mu, from, to, long); ok(`held wire Ø${from} to Ø${to}, friction ${mu}: ${v.toFixed(0)} kN, highest load of the solver ${low} to ${high}`, v > 0.8 * low && v < 1.1 * high); }
  /* a free wire rubs in the cone and on the land only: runs of the solver 16 to 21 kN */
  { const M = m('10B21'), v = (PTF.heldPressure(M, 0.1, 10, 8.96, 25, 0, false) * Math.PI * 100) / 4000; ok(`free wire Ø10 to Ø8.96: ${v.toFixed(1)} kN, solver 16 to 21`, v > 0.8 * 16 && v < 1.1 * 21 && PTF.heldPressure(M, 0.1, 10, 8.96, 90, 0, false) === PTF.heldPressure(M, 0.1, 10, 8.96, 25, 0, false)); }
  ok('a wire hardened by the extrusion before needs more, by the ratio of the mean flow stress', (() => { const e = 2 * Math.log(8 / 6), up = (x) => x ** (1 + steel.n), r = PTF.heldPressure(steel, 0, 8, 6, 5, 0.6) / PTF.heldPressure(steel, 0, 8, 6, 5); return Math.abs(r / ((up(0.6 + e) - up(0.6)) / up(e)) - 1) < 0.01; })());
  ok('more friction and a longer wire need more', kN(steel, 0.12, 8.5, 6, 47) > kN(steel, 0.1, 8.5, 6, 47) && kN(steel, 0.1, 8.5, 6, 60) > kN(steel, 0.1, 8.5, 6, 47));
  const far = PTF.optimizeForging({ matKey: 'C1018', headD: 12, headH: 20, shankD: 6, shankL: 14, maxPressKN: 1500 }), hot = far.candidates.find((c) => c.dWire === 8.5); ok('the wire that would break the punch is named and not chosen', hot.status === 'RISK' && hot.violations.some((v) => /MPa on the punch.*2200/.test(v)) && far.best.dWire !== 8.5 && !far.best.violations.length);
}

/* 6. CSV & HTML reports */
const csv = PTF.reportCSV(res);
ok('CSV includes header and disclaimer', csv.includes('PARTTOFORGE') && csv.includes('Wire d (mm)'));
const html = PTF.reportHTML(PTF.optimizeForging({ ...PTF.DEFAULT_PART, name: '<script>x</script>' }));
ok('HTML escapes XSS and includes Parandama Systems', !html.includes('<script>x</script>') && html.includes('Parandama Systems'));

/* 7. The loads are those of the Forming Studio, and the project that is handed over makes the same part */
const FS = require(path.join(__dirname, '..', 'js', 'forming-studio.js')), near = (a, b, t = 0.01) => Math.abs(a - b) <= t * Math.abs(b), vol = (g) => g.reduce((v, q) => v + (Math.PI * q.d * q.d * q.l) / 4, 0);
for (const spec of [PTF.DEFAULT_PART, { headD: 16, headH: 6, shankD: 8, shankL: 24, matKey: 'SS304', maxPressKN: 2000 }, { headD: 12, headH: 20, shankD: 6, shankL: 12, maxPressKN: 900 }]) {
  const r = PTF.optimizeForging(spec), s = r.part;
  for (const c of r.candidates.filter((q) => !q.violations.length)) {
    const sum = FS.calcMultiStage(FS.sanitizeProject(c.project)), last = sum.stages[sum.stages.length - 1].segs, tip = last[last.length - 1];
    ok(`same loads in the studio, wire ${c.dWire}`, sum.stages.length === c.stages.length - 1 && sum.stages.every((q, i) => near(q.peakForceKN, c.stages[i + 1].forceKN, 0.002)));
    ok(`the shank gets its size, wire ${c.dWire}`, near(tip.d, s.shankD) && near(tip.l, s.shankL));
    ok(`the head gets its diameter, wire ${c.dWire}`, near(last[0].d, Math.max(s.headD, s.flangeD)));
    ok(`no metal is lost, wire ${c.dWire}`, c.stages.every((q) => near(vol(q.segs), r.volumes.vGross, 0.002)));
  }
}
ok('die steels are not a billet', PTF.sanitizePart({ matKey: 'H13' }).matKey === 'C1018');
ok('typical materials are told', PTF.optimizeForging({ ...PTF.DEFAULT_PART, matKey: 'SCM435' }).warnings.some((w) => /not confirmed/.test(w)) && !PTF.optimizeForging({ ...PTF.DEFAULT_PART, matKey: 'SS304' }).warnings.length);
ok('nothing is called verified', !/best verified|verified design|optimal/i.test(PTF.reportHTML(res) + PTF.reportCSV(res)) && /not verified/.test(res.disclaimer));

/* 8. Die in two parts: against Lame's formula written the other way round (displacements of both parts at the fit) */
{
  const a = 6, p = 900, d = PTF.optimizeShrinkFit(a, p), c = d.insertOD / 2, o = d.ringOD / 2, B = p + (d.netBoreHoopMPa - p) , E1 = 540000, E2 = 210000;
  const pf = ((p + B) / 1 - (2 * p * c * c) / (c * c - a * a)) * -1 * ((c * c - a * a) / (2 * c * c)) ;      // pressure at the fit that gives this hoop stress in the bore
  const hoop1 = (2 * p * a * a - pf * (c * c + a * a)) / (c * c - a * a), u1 = (c / E1) * (hoop1 + 0.22 * pf), u2 = (c / E2) * pf * ((o * o + c * c) / (o * o - c * c) + 0.30);
  ok('insert and ring meet: difference of their ways is the interference', near(u2 - u1, d.interferenceMm, 0.02));
}

/* 9. Hex corner-filling solutions: exact hex volume (+10.3%), AC bore, button preform, corner pressure */
{
  const roundM10 = PTF.partVolumes({ headShape: 'round', headD: 16, headH: 6.4, shankD: 10, shankL: 30 });
  const hexM10 = PTF.partVolumes({ headShape: 'hex', headD: 16, headH: 6.4, shankD: 10, shankL: 30 });
  ok('hex head volume is ~10.3% larger than round AF cylinder', near(hexM10.vHead / roundM10.vHead, (Math.sqrt(3) / 2) / (Math.PI / 4), 0.002));
  ok('acrossCorners equals AF / cos(30 deg)', near(hexM10.acrossCorners, 16 * 2 / Math.sqrt(3), 0.01));
  const hexOpt = PTF.optimizeForging({ name: '5/16-18 UNC Hex Flange SS304', matKey: 'SS304', headShape: 'hex', headD: 12.7, headH: 5.6, flangeD: 17.0, flangeH: 2.0, shankD: 7.02, shankL: 50.8, maxPressKN: 1000 });
  ok('hex candidate enforces >= 2 blows with button preform', hexOpt.best.headBlows >= 2 && hexOpt.best.stages.some((s) => /Button Preform|Preform/i.test(s.name)));
  ok('hexFill computes AC bore, corner pressure > flat pressure, fillet and vent', Boolean(hexOpt.best.hexFill && hexOpt.best.hexFill.acrossCornersMm > 14.5 && hexOpt.best.hexFill.cornerFillPressureMPa > hexOpt.best.stages[hexOpt.best.stages.length - 1].pressureMPa && hexOpt.best.hexFill.ventHoleMm >= 0.8 && hexOpt.best.hexFill.solutions.length >= 4));
  const hexHtml = PTF.reportHTML(hexOpt);
  ok('hex HTML report includes AC corner notes without forbidden claim words', hexHtml.includes('Hex Corner-Filling Notes') && !/best verified|verified design|optimal/i.test(hexHtml));
}

/* 10. A wire that does not go into the hexagon is called so in the hexagon notes as well, and no preform is wider than the hexagon */
{
  const thick = PTF.optimizeForging({ matKey: 'C1018', headShape: 'hex', headD: 16, headH: 8, flangeD: 22, flangeH: 2, shankD: 15.5, shankL: 30 }), q = thick.best;
  ok('thick shank: RISK and no GOOD beside it', q.status === 'RISK' && q.hexFill.cornerFillStatus === 'WIRE_TOO_THICK' && thick.candidates.every((c) => c.hexFill.cornerFillStatus === 'WIRE_TOO_THICK'));
  ok('it says what to change', /thinner than Ø14\.60/.test(q.hexFill.solutions[0]) && /check the shank diameter/.test(q.hexFill.solutions[1]) && /WIRE TOO THICK/.test(PTF.reportHTML(thick)) && !/GOOD/.test(PTF.reportHTML(thick)));
  for (const s of [{ headD: 16, headH: 8, flangeD: 22, flangeH: 2, shankD: 9 }, { headD: 24, headH: 12, flangeD: 0, shankD: 14 }]) for (const c of PTF.optimizeForging({ matKey: 'C1018', headShape: 'hex', shankL: 30, ...s }).candidates) {
    const cone = c.stages.filter((x) => x.cone).pop(); ok(`preform of the notes goes into the hexagon, wire ${c.dWire}`, c.hexFill.recommendedPreformD <= s.headD * (c.headBlows > 1 ? 0.94 : 0.99) + 0.006 && c.hexFill.radialTravelMm > 0);
    if (cone) ok(`notes and station say the same preform, wire ${c.dWire}`, near(cone.cone.big, c.hexFill.recommendedPreformD, 0.002));
    ok(`thick wire: notes and violations agree, wire ${c.dWire}`, c.hexFill.tooThick === c.violations.some((v) => /too thick/.test(v)));
  }
}

console.log(`part-to-forge: ${passed} assertions passed`);
