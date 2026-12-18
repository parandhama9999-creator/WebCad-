// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Regression tests for 3D commands, solid mesh serialization, View3D input/zoom/pan/plane fixes,
 * SCALE3D, OBJOUT, SOLIDEDIT, PYRAMID, WEDGE, TORUS, VSCURRENT, ORBIT3D, and CAMERA. */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const jsDir = path.join(root, 'js');
const read = (rel) => fs.readFileSync(path.join(jsDir, rel), 'utf8');

const view3dSrc = read('view3d.js');
const solidsSrc = read('solids.js');
const updatesSrc = read('updates.js');
const appSrc = read('app.js');
const plus4Src = read('cadora-plus4.js');
const kernelSrc = read('kernel.js');
const renderSrc = read('render.js');
const featuresSrc = read('features.js');
const featMgrSrc = read('featuremgr.js');
const csgSrc = read('csg.js');
const dimFixSrc = read('3d-dimensions-fix.js');

let checks = 0;
function ok(msg, cond) { checks++; assert.ok(cond, msg); }

/* 1. Plain arrays in CSG3 / Solid3D (survive JSON.stringify clone & undo) */
{
  const G = require(path.join(jsDir, 'geometry.js'));
  const ctx = {
    window: {},
    document: { addEventListener: () => {} },
    G,
    Ent: { fmt: (n) => Number(n).toFixed(2) },
    Commands: { defs: {}, aliases: {}, selectObjects: function* () {} },
    WebCAD: { S: { facetres: 24 }, log: () => {} },
    Math, Number, Array, Float64Array, Float32Array, Uint32Array, Set, Map, WeakMap, Object, JSON, Promise,
  };
  ctx.window = ctx;
  const { CSG3, Solid3D } = vm.runInNewContext(csgSrc + '\n;' + solidsSrc + '\n;({ CSG3, Solid3D });', ctx);
  const boxMesh = CSG3.box(0, 0, 0, 10, 20, 30);
  const ent = Solid3D.solidEnt({ v: new Float32Array(boxMesh.v), t: new Uint32Array(boxMesh.t) }, 'Box');
  ok('solidEnt outputs plain JS Arrays for JSON safety', Array.isArray(ent.mesh.v) && Array.isArray(ent.mesh.t));
  const cloned = JSON.parse(JSON.stringify(ent));
  ok('cloned solid keeps array length', Array.isArray(cloned.mesh.v) && cloned.mesh.v.length === ent.mesh.v.length);
  const ch = CSG3.chamfer(boxMesh, [[0, 1]], 1, 1);
  ok('CSG3.chamfer returns plain JS Arrays', Array.isArray(ch.v) && Array.isArray(ch.t));
}

/* 2. View3D interaction, switching, zoom/pan, and preview contracts */
ok('View3D exports toggleCube, syncVisibility, clearTransient', /toggleCube,\s*syncVisibility,\s*clearTransient/.test(view3dSrc));
ok('View3D pointerdown handles active PAN command', /ev\.button === 0 && \(st\.orbit \|\| \(r && r\.type === 'pan'\)\)/.test(view3dSrc));
ok('View3D right-click opens context menu when idle', /I\(\)\.showContextMenu\(ev\.clientX,\s*ev\.clientY\)/.test(view3dSrc));
ok('View3D handles pointercancel and blur cleanup', /pointercancel/.test(view3dSrc) && /lostpointercapture/.test(view3dSrc) && /'blur'/.test(view3dSrc));
ok('View3D syncPreview respects explicit null plane on XY grips', /cobj && cobj\.plane !== undefined \? cobj\.plane : workingPlane\(\)/.test(view3dSrc));
ok('View3D syncPreview uses cursor3.z instead of dead cursor3.z0', !view3dSrc.includes('cursor3.z0'));
ok('View3D SOLID_CMDS includes booleans, 3DARRAY, SCALE3D, 3DPOLY, SHELL, IMPRINT, MESH, NURBS',
  /3DARRAY/.test(view3dSrc) && /SCALE3D/.test(view3dSrc) && /3DPOLY/.test(view3dSrc) && /UNION/.test(view3dSrc) && /IMPRINT/.test(view3dSrc) && /NURBSSURF/.test(view3dSrc));
ok('View3D wraps api.zoomWindow for 3D', /api\.zoomWindow = /.test(view3dSrc));
ok('app.js inLayout handles mspace as well as paper', /inLayout: \(\) => space\.mode !== 'model'/.test(appSrc));
ok('app.js setSpace syncs View3D visibility when entering layout', /View3D\.syncVisibility\(\)/.test(appSrc));
ok('app.js restore clears transient 3D drag/hover state', /View3D\.clearTransient\(\)/.test(appSrc));
ok('app.js syncs view3dQuality after scripts load', /View3D\.setQuality\(S\.view3dQuality === 'standard'/.test(appSrc));
ok('#dim3dOverlay sits under HUD and cmdBar (z-index 3)', /z-index:3;/.test(dimFixSrc));

/* 3. 3D commands & modeling fixes */
ok('SCALE3D ZOnly handles untransformed solids without s^2 double-scaling', /function scaleEntityZ[\s\S]*mmul\(mz/.test(updatesSrc) && !/t = Ent\.transform\(e, m2\);\s*t = scaleEntityZ\(t, s\);/.test(updatesSrc));
ok('OBJOUT exports Solid3D.world triangles and pmesh faces', /Solid3D\.world\(e\)/.test(updatesSrc) && /e\.pmesh\.f/.test(updatesSrc));
ok('3DPOLY and 3DMIRROR and IMPRINT are registered', /'3DPOLY':/.test(updatesSrc) && /'3DMIRROR': 'MIRROR3D'/.test(solidsSrc) && /IMPRINT:/.test(solidsSrc));
ok('PYRAMID inscribed uses r directly and circumscribed divides by cos(PI/sides)', /inscribed \? r : r \/ Math\.cos\(Math\.PI \/ sides\)/.test(solidsSrc));
ok('TORUS validates r < R', /if \(r >= R\)/.test(solidsSrc));
ok('VSCURRENT accepts multi-word styles cleanly', /'Shaded with edges'/.test(solidsSrc) && /'Shades of Gray'/.test(solidsSrc));
ok('3DORBIT restores orbit=false inside finally block', /try \{\s*yield req\([\s\S]*finally \{\s*View3D\.setOrbit\(false\)/.test(solidsSrc));
ok('SOLIDEDIT Shell defers via api.startCommand', /api\.startCommand\('SHELL'\)/.test(plus4Src));
ok('Kernel.halfSpaceCut uses distance to bounding box center', /b = shape\.boundingBox\.bounds/.test(kernelSrc) && /cx - p\[0\]/.test(kernelSrc));
ok('CAMERA restore applies target and halfH zoom', /W\(\)\.api\.zoomWindow/.test(renderSrc));
ok('Features enforces positive h on cylinder/cone/pyramid', /k === 'h' && op !== 'extrude'/.test(featuresSrc) && /k === 'h' && n\.op === 'extrude'/.test(featMgrSrc));

console.log(`3d-commands-fix: ${checks} assertions passed`);
