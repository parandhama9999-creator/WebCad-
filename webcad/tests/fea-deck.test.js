// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Pure unit tests for FeaDeck (webcad/js/fea-deck.js).
 * Run with: node webcad/tests/fea-deck.test.js */
'use strict';

const assert = require('assert');
const path = require('path');
const FD = require(path.join(__dirname, '..', 'js', 'fea-deck.js'));

let passed = 0;
function ok(name, cond) { assert.ok(cond, name); passed++; }
function near(name, a, b, tol = 1e-4) { assert.ok(Math.abs(a - b) <= tol, `${name}: expected ${b}, got ${a}`); passed++; }

/* 1. Elastic props & plastic table */
ok('every billet material has a solver card, die materials have none', Object.keys(FD.ELASTIC_PROPS).length === 22 && !FD.ELASTIC_PROPS.H13);
const ptab = FD.plasticTable('C1018', 20, 12);
ok('plastic table starts at zero plastic strain', ptab[0].pstrain === 0 && ptab.length === 12);
let mono = true;
for (let i = 1; i < ptab.length; i++) {
  if (!(ptab[i].stress > ptab[i - 1].stress && ptab[i].pstrain > ptab[i - 1].pstrain)) mono = false;
}
ok('plastic table is strictly monotonic', mono);

const pHot = FD.plasticTable('C1018', 850, 12);
ok('hot plastic table is softer than cold', pHot[0].stress < ptab[0].stress);

/* 2. Structured 2D axisymmetric mesh */
const mesh = FD.axisymMesh({ d0: 10, l0: 20, meshDensity: 'coarse' });
ok('coarse mesh node count matches (nr+1)*(nz+1)', mesh.nodes.length === (mesh.nr + 1) * (mesh.nz + 1));
ok('coarse mesh element count matches nr*nz', mesh.elements.length === mesh.nr * mesh.nz);
ok('axis nodes all at r=0', mesh.axisNodes.every((id) => mesh.nodes[id - 1].r === 0));
ok('top nodes all at z=20', mesh.topNodes.every((id) => Math.abs(mesh.nodes[id - 1].z - 20) < 1e-6));

/* 3. Axisymmetric CalculiX deck */
const inp = FD.buildAxisymDeck({ d0: 12, l0: 24, matKey: 'SS304', reduction: 0.35, friction: 0.12, meshDensity: 'medium' });
ok('inp contains CAX4 element card', inp.includes('*ELEMENT, TYPE=CAX4, ELSET=EBILLET'));
ok('inp contains NLGEOM step', inp.includes('*STEP, NLGEOM'));
ok('inp contains ELASTIC and PLASTIC', inp.includes('*ELASTIC') && inp.includes('*PLASTIC'));
ok('inp requests U, RF, S, PEEQ outputs', inp.includes('U, RF') && inp.includes('S, PEEQ, E'));
ok('inp requests TOTALS=ONLY RF print', inp.includes('*NODE PRINT, NSET=NTOP, TOTALS=ONLY'));

/* 4. Gmsh 3D geo & CalculiX 3D contact deck */
const geo = FD.buildGmshGeo({ stepFile: 'mold"test.step', outInp: 'm3.inp', d0: 10, meshDensity: 'fine', elementOrder: 2 });
ok('geo uses OpenCASCADE and sanitizes quotes', geo.includes('SetFactory("OpenCASCADE");') && !geo.includes('mold"test'));
ok('geo sets quadratic element order 2', geo.includes('Mesh.ElementOrder = 2;'));

const d3 = FD.build3DDeck({ matKey: 'Ti6Al4V', friction: 0.08, strokeMm: 14 });
ok('3D deck includes contact pair and friction', d3.includes('*CONTACT PAIR') && d3.includes('*FRICTION'));
ok('3D deck includes deformable tool steel H13', d3.includes('TOOL_STEEL_H13'));

/* 5. Self-test deck */
const st = FD.buildSelfTestDeck();
ok('self-test deck is compact CAX4 NLGEOM', st.includes('TYPE=CAX4') && st.includes('NLGEOM'));

/* 6. .dat reaction force parser */
const dat = `
 total force (fx,fy,fz) for set NTOP and time  0.5000000E+00
        0.000000E+00 -8.400000E+04  0.000000E+00
 total force (fx,fy,fz) for set NTOP and time  1.0000000E+00
        0.000000E+00 -1.620000E+05  0.000000E+00
`;
const forces = FD.parseDatForces(dat);
ok('parsed 2 force points from .dat', forces.length === 2);
near('first force point 84 kN', forces[0].forceKN, 84, 1e-3);
near('second force point 162 kN', forces[1].forceKN, 162, 1e-3);

/* 7. von Mises stress */
near('uniaxial von Mises equals sigma', FD.vonMises([400, 0, 0, 0, 0, 0]), 400, 1e-6);
near('hydrostatic von Mises is zero', FD.vonMises([100, 100, 100, 0, 0, 0]), 0, 1e-6);

console.log(`fea-deck: ${passed} assertions passed`);
