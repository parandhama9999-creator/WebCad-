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

console.log(`part-to-forge: ${passed} assertions passed`);
