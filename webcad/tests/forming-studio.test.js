// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Pure unit tests for FormingStudio (webcad/js/forming-studio.js).
 * Run with: node webcad/tests/forming-studio.test.js */
'use strict';

const assert = require('assert');
const path = require('path');
const FS = require(path.join(__dirname, '..', 'js', 'forming-studio.js'));

let passed = 0;
function ok(name, cond) {
  assert.ok(cond, name);
  passed++;
}
function near(name, actual, expected, tol = 1e-3) {
  assert.ok(Math.abs(actual - expected) <= tol, `${name}: expected ${expected}, got ${actual}`);
  passed++;
}

/* 1. Materials & templates */
ok('has all 109 billet materials', Object.keys(FS.MATERIALS).length === 109);
ok('C1018 and SS304 present', Boolean(FS.MATERIALS.C1018 && FS.MATERIALS.SS304));
ok('has 4 templates', Object.keys(FS.TEMPLATES).length === 4);

/* 2. calcBillet & buckling checks */
const bSafe = FS.calcBillet(10, 20, 'C1018');
near('billet area0', bSafe.area0, Math.PI * 25, 1e-4);
near('billet volume', bSafe.volumeMm3, Math.PI * 25 * 20, 1e-3);
near('billet mass (g)', bSafe.massG, (Math.PI * 25 * 20 / 1000) * 7.87, 1e-3);
near('upset ratio', bSafe.upsetRatio, 2.0, 1e-6);
ok('ratio 2.0 is SAFE (1 blow)', bSafe.bucklingStatus === 'SAFE' && bSafe.recommendedBlows === 1);

const bTwo = FS.calcBillet(10, 35, 'C1018');
ok('ratio 3.5 is TWO_BLOW', bTwo.bucklingStatus === 'TWO_BLOW' && bTwo.recommendedBlows === 2);

const bMulti = FS.calcBillet(10, 50, 'C1018');
ok('ratio 5.0 is MULTI_BLOW', bMulti.bucklingStatus === 'MULTI_BLOW' && bMulti.recommendedBlows === 3);

/* 3. calcStep volume constancy, Hollomon & friction */
const pUpset = { matKey: 'C1018', d0: 10, l0: 20, mode: 'upset', reduction: 0.5, friction: 0.1, tempC: 20 };
const s0 = FS.calcStep(pUpset, 0);
const s1 = FS.calcStep(pUpset, 1);
near('start force is 0', s0.forceKN, 0, 1e-9);
near('volume constancy after 50% upset', (Math.PI * s1.d * s1.d * 0.25) * s1.h, Math.PI * 25 * 20, 1e-2);
near('true strain ln(2)', s1.eps, Math.log(2), 1e-5);
ok('stress > yield/2 and positive', s1.sig > 300);
ok('energy positive at full stroke', s1.workKJ > 0.05);

const sHighFric = FS.calcStep({ ...pUpset, friction: 0.30 }, 1);
ok('higher friction raises press force', sHighFric.forceKN > s1.forceKN);

const sHot = FS.calcStep({ ...pUpset, tempC: 900 }, 1);
ok('elevated temperature lowers flow stress', sHot.sig < s1.sig);

/* 4. Forward extrusion */
const pExt = { matKey: 'SS304', d0: 16, l0: 30, mode: 'extrude', dExit: 12, friction: 0.07, tempC: 20 };
const e1 = FS.calcStep(pExt, 1);
near('extrude exit diameter preserved', e1.d, 12, 1e-6);
ok('extrude force & die pressure positive', e1.forceKN > 50 && e1.diePressureMPa > e1.sig);

/* 5. Force curve */
const curve = FS.calcForceCurve(pUpset, 20);
ok('force curve has 21 samples', curve.length === 21);
ok('curve energy increases monotonically', curve[20].energyKJ > curve[10].energyKJ && curve[10].energyKJ > curve[0].energyKJ);

/* 6. Multi-stage evaluation */
const twoBlow = FS.defaultProject('twoBlow');
const sum = FS.calcMultiStage(twoBlow);
ok('twoBlow has 2 stages', sum.stages.length === 2);
ok('stage 2 input equals stage 1 output', Math.abs(sum.stages[1].inD - sum.stages[0].outD) < 1e-6);
ok('totalEnergyKJ equals sum of stages', Math.abs(sum.totalEnergyKJ - (sum.stages[0].energyKJ + sum.stages[1].energyKJ)) < 1e-6);

const overload = FS.sanitizeProject({
  d0: 25, l0: 40, matKey: 'SS304',
  stages: [{ mode: 'heading', reduction: 0.70, friction: 0.20, capacityKN: 100 }],
});
const sumRisk = FS.calcMultiStage(overload);
ok('under-sized press triggers RISK', sumRisk.overallStatus === 'RISK' && sumRisk.stages[0].utilPct > 100);

/* 7. Punch velocity kinematics */
near('velocity at TDC (0 deg) is 0', FS.punchVelocity(0, 80, 60), 0, 1e-6);
near('velocity at BDC (180 deg) is 0', FS.punchVelocity(180, 80, 60), 0, 1e-4);
ok('velocity near 90 deg is positive', FS.punchVelocity(90, 80, 60) > 100);

/* 8. sanitizeProject clamping & defaults */
const san = FS.sanitizeProject({ d0: -5, l0: 99999, matKey: 'UNKNOWN', tempC: 5000, stages: [] });
ok('invalid matKey defaults to C1018', san.matKey === 'C1018');
ok('d0 clamped >= 0.5', san.d0 === 0.5);
ok('l0 clamped <= 1500', san.l0 === 1500);
ok('tempC clamped <= 1200', san.tempC === 1200);
ok('empty stages gets 1 default stage', san.stages.length === 1);

/* 9. Report exporters & HTML escaping */
const evil = FS.sanitizeProject({ name: '<script>alert(1)</script> Bolt', d0: 10, l0: 22, matKey: 'C1018' });
const csv = FS.reportCSV(evil);
ok('CSV contains header and disclaimer', csv.includes('Tier 1 Analytical Estimate') && csv.includes('Peak Force (kN)'));
const html = FS.reportHTML(evil);
ok('HTML escapes script tag', !html.includes('<script>alert(1)</script>') && html.includes('&lt;script&gt;'));
ok('HTML includes Parandama Systems footer', html.includes('Parandama Systems'));
ok('HTML includes Tier 1 disclaimer', html.includes('Not full 3D nonlinear FEA'));

console.log(`forming-studio: ${passed} assertions passed`);
