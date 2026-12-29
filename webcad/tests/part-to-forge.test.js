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

/* 2. High upset ratio forces multi-blow preform */
const longHead = PTF.optimizeForging({ name: 'Long Rivet', matKey: 'C1018', headD: 12, headH: 20, shankD: 6, shankL: 12, maxPressKN: 900 });
ok('high upset ratio chooses >= 2 heading blows', longHead.best.headBlows >= 2 && longHead.best.stages.some((s) => s.kind === 'preform'));

/* 3. Under-sized press reports violation honestly (never fakes PASS) */
const tinyPress = PTF.optimizeForging({ name: 'Heavy Bolt', matKey: 'SS304', headD: 30, headH: 14, shankD: 18, shankL: 50, maxPressKN: 100 });
ok('under-sized press reports RISK and warning', tinyPress.best.status === 'RISK' && tinyPress.feasibleCount === 0 && tinyPress.warnings.length >= 1);

/* 4. Large extrusion reduction splits into 2 passes */
const heavyExt = PTF.optimizeForging({ name: 'Thin Pin', matKey: 'Al6061', headD: 20, headH: 5, shankD: 6, shankL: 40, maxPressKN: 1000 }, { wires: [16] });
ok('extrusion reduction > 65% splits into 2 passes', heavyExt.best.extPasses === 2 && heavyExt.best.totalExtRedPct > 80);

/* 5. analyzeSolidInfo symmetry warning */
const round = PTF.analyzeSolidInfo({ name: 'Bolt', size: [18, 18, 42] });
ok('round solid has symmetryScore = 1', round.symmetryScore === 1 && !round.reviewNote);
const bracket = PTF.analyzeSolidInfo({ name: 'Bracket', size: [20, 60, 100] });
ok('non-symmetric bracket flags low symmetry warning', bracket.symmetryScore < 0.5 && bracket.reviewNote.length > 0);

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
