// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Pure unit tests for FeaMaterials (webcad/js/fea-materials.js) and FeaPhysics (webcad/js/fea-physics.js).
 * Run with: node webcad/tests/fea-physics.test.js */
'use strict';

const assert = require('assert');
const path = require('path');
const FM = require(path.join(__dirname, '..', 'js', 'fea-materials.js'));
const FP = require(path.join(__dirname, '..', 'js', 'fea-physics.js'));
const FD = require(path.join(__dirname, '..', 'js', 'fea-deck.js'));

let passed = 0;
function ok(name, cond) { assert.ok(cond, name); passed++; }
function near(name, a, b, tol = 1e-3) { assert.ok(Math.abs(a - b) <= tol, `${name}: expected ${b}, got ${a}`); passed++; }

/* 1. FeaMaterials DB & CSV parser */
ok('has >= 24 alloys in DB', Object.keys(FM.DB).length >= 24);
ok('includes fastener & tool steels', Boolean(FM.DB['10B21'] && FM.DB.SCM435 && FM.DB.H13 && FM.DB.WCCo));
ok('listByGroup filters Stainless', FM.listByGroup('Stainless').length >= 3);
const csvPts = FM.parseMaterialCSV('# strain, stress\n0.05, 410\n0.0, 310\nbad,row\n0.20, 520');
ok('CSV parser filters bad rows and sorts', csvPts.length === 3 && csvPts[0].strain === 0 && csvPts[2].stress === 520);

/* 2. Johnson-Cook constitutive model */
const c1018 = FM.get('C1018');
const sCold = FP.jcFlowStress(c1018, 0.3, 1.0, 20);
const sFast = FP.jcFlowStress(c1018, 0.3, 100.0, 20);
const sHot = FP.jcFlowStress(c1018, 0.3, 1.0, 750);
ok('JC higher strain-rate increases stress', sFast > sCold);
ok('JC higher temp lowers stress', sHot < sCold);

/* 3. Cockcroft-Latham ductile damage */
const dmgSafe = FP.cockcroftLatham([{ eps: 0, sigma1: 50, sigmaEq: 400 }, { eps: 0.4, sigma1: 120, sigmaEq: 400 }], 0.72);
ok('low tensile stress yields SAFE damage', dmgSafe.status === 'SAFE' && dmgSafe.damage > 0);
const dmgRisk = FP.cockcroftLatham([{ eps: 0, sigma1: 400, sigmaEq: 400 }, { eps: 0.9, sigma1: 420, sigmaEq: 400 }], 0.72);
ok('high tensile strain triggers CRACK_RISK', dmgRisk.status === 'CRACK_RISK' && dmgRisk.ratio >= 1.0);

/* 4. Hybrid Coulomb + Shear friction */
const fLow = FP.frictionShear(200, 300, 0.10, 0.30);
const fHigh = FP.frictionShear(2000, 300, 0.15, 0.25);
ok('low pressure stays in coulomb regime', fLow.regime === 'coulomb');
ok('extreme pressure caps at shear regime', fHigh.regime === 'shear' && fHigh.tractionMPa < 2000 * 0.15);

/* 5. Archard wear & Basquin fatigue & press deflection */
const wear = FP.archardWear(1200, 8, 680, 1e-6);
ok('Archard wear positive and finite', wear.depthPerStrokeUm > 0 && wear.depthPer100kMm > 0);
const fatLow = FP.basquinCycles(400, 2400, -0.09);
const fatHigh = FP.basquinCycles(900, 2400, -0.09);
ok('higher stress amplitude gives shorter die fatigue life', fatHigh.cycles < fatLow.cycles);
near('press deflection 1500 kN / 1500 kN/mm = 1 mm', FP.pressDeflection(1500, 1500), 1.0, 1e-6);

/* 6. Exact Lamé shrink-fit prestress */
const sf = FP.lameShrinkFit({ rInner: 6, rInterface: 16, rOuter: 34, interferenceMm: 0.06, E1: 540000, nu1: 0.22, E2: 210000, nu2: 0.30 });
ok('shrink-fit contact pressure positive', sf.pContactMPa > 100);
ok('shrink-fit puts insert bore in compression (negative)', sf.hoopInnerMPa < -200);
ok('shrink-fit puts outer ring in tension (positive)', sf.hoopRingMPa > 100);

/* 7. Grain-flow line tracker & quad quality */
const lines = FP.traceFlowLines(10, 20, 0.5, 1.0, 0.10, 5, 10);
ok('traceFlowLines returns 5 fiber lines of 11 points', lines.length === 5 && lines[0].length === 11);
const mesh = FD.axisymMesh({ d0: 10, l0: 20, meshDensity: 'coarse' });
const qual = FP.checkQuadQuality(mesh.nodes, mesh.elements);
ok('fresh structured mesh needs no remesh', qual.inverted === 0 && !qual.needsRemesh);

/* 8. ASCII STL exporter */
const stl = FP.buildSTLFromSurface({
  positions: [0, 0, 0, 1, 0, 0, 0, 1, 0],
  displacements: [0, 0, 0, 0, 0, 0, 0, 0, 0.5],
  indices: [0, 1, 2],
}, 1, 'part_test');
ok('ASCII STL includes facet and ends cleanly', stl.includes('solid part_test') && stl.includes('facet normal') && stl.includes('endsolid part_test'));

/* 9. New FeaDeck helpers (tagged geo, shrink-fit deck, benchmarks) */
const tgeo = FD.buildGmshTaggedGeo({ d0: 10, l0: 20 });
ok('tagged geo adds Physical Surface and BoundingBox', tgeo.includes('Surface In BoundingBox') && tgeo.includes('Physical Surface("SBILLET_TOP")'));
const sfd = FD.buildShrinkFitDeck({ rInner: 6, rInterface: 16, rOuter: 34, interferenceMm: 0.06 });
ok('shrink-fit deck contains EINSERT, ERING, CONTACT PAIR', sfd.includes('ELSET=EINSERT') && sfd.includes('ELSET=ERING') && sfd.includes('*CONTACT PAIR'));
const bm = FD.buildBenchmarkDeck('ring');
ok('ring benchmark deck is valid CAX4', bm.inp.includes('TYPE=CAX4') && /Ring Compression/i.test(bm.name));

/* 10. Remesh state transfer, underfill, folding, thermo, springback, multi-body geo */
const mapped = FP.mapAxisymState(
  [{ x: 0, y: 0, ux: 0, uy: 0, mises: 200, peeq: 0.2 }, { x: 10, y: 0, ux: 0, uy: 0, mises: 400, peeq: 0.6 }],
  [{ x: 5, y: 0 }],
  2
);
near('IDW midpoint stress is 300 MPa', mapped[0].mises, 300, 1e-3);
near('IDW midpoint peeq is 0.4', mapped[0].peeq, 0.4, 1e-4);

const ufOk = FP.detectUnderfill([{ r: 0, z: 0 }, { r: 5, z: 0 }], [{ r: 0.1, z: 0 }], 0.25);
ok('small gap reports FILLED', ufOk.status === 'FILLED');
const ufBad = FP.detectUnderfill([{ r: 0, z: 0 }], [{ r: 3, z: 0 }], 0.25);
ok('large gap reports SEVERE_UNDERFILL', ufBad.status === 'SEVERE_UNDERFILL');

const fldSafe = FP.detectFolding([{ r: 0, z: 0 }, { r: 0, z: 5 }, { r: 0, z: 10 }]);
ok('straight contour is SAFE from folding', fldSafe.status === 'SAFE');
const fldBad = FP.detectFolding([{ r: 0, z: 0 }, { r: 0, z: 5 }, { r: 0.2, z: 0.1 }]);
ok('hairpin fold triggers FOLD_RISK', fldBad.status === 'FOLD_RISK');

const dT = FP.coupledHeatRise(500, 0.5, 7.87, 486, 0.9);
ok('adiabatic heat rise > 50 C for 500 MPa x 0.5 strain', dT > 50 && dT < 80);

near('formula rise of the solver field agrees with work / heat capacity', FD.adiabaticRise('C1018', 0.5), 0.9 * (620 / 1.25) * 0.5 ** 1.25 / (7.87e-3 * 486), 1e-6);
ok('metal that was formed before is harder and gets warmer', FD.adiabaticRise('C1018', 0.5, 0.5) > FD.adiabaticRise('C1018', 0.5));

const sb = FD.buildSpringbackDeck({ d0: 10, l0: 20, matKey: 'C1018' });
ok('springback deck: a second step without the dies', (sb.match(/\*STEP/g) || []).length === 2 && (sb.split('*END STEP')[1].match(/TYPE=CONTACT PAIR, REMOVE/g) || []).length === 2);

const mb = FD.buildMultiBodyGeo([{ role: 'Upper Punch' }, { role: 'Workpiece / Billet' }], { d0: 10, l0: 20 });
ok('multi-body geo creates role-named physical volumes', mb.includes('UPPER_PUNCH_1') && mb.includes('WORKPIECE_BILLET_2'));

console.log(`fea-physics: ${passed} assertions passed`);
