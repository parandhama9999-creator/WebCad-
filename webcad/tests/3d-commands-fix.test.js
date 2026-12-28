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
const geoSrc = read('geometry.js');
const dxf2000Src = read('dxf2000.js');
const plus5Src = read('cadora-plus5.js');
const plusSrc = read('cadora-plus.js');
const uxSrc = read('cadora-ux.js');
const ioSrc = read('io.js');
const commandsSrc = read('commands.js');

let checks = 0;
function ok(msg, cond) { checks++; assert.ok(cond, msg); }

/* 1. Plain arrays in CSG3 / Solid3D (survive JSON.stringify clone & undo) */
{
  const ctx = {
    window: {},
    document: { addEventListener: () => {} },
    Ent: { fmt: (n) => Number(n).toFixed(2) },
    Commands: { defs: {}, aliases: {}, selectObjects: function* () {} },
    WebCAD: { S: { facetres: 24 }, log: () => {} },
    Math, Number, Array, Float64Array, Float32Array, Uint32Array, Set, Map, WeakMap, Object, JSON, Promise,
  };
  ctx.window = ctx;
  const { CSG3, Solid3D } = vm.runInNewContext(geoSrc + '\n;' + csgSrc + '\n;' + solidsSrc + '\n;({ CSG3, Solid3D });', ctx);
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
ok('kernel validShape never calls an undefined isShape helper (fillet/chamfer would throw)',
  !/\bisShape\s*\(/.test(kernelSrc) && /out && out\.wrapped && out\.shapeType === 'solid'/.test(kernelSrc));
ok('Dynamic UCS follows the solid face plane under the cursor', /S\.dynamicUcs/.test(view3dSrc) && /planeFromNormal/.test(view3dSrc));
ok('app.js inLayout handles mspace as well as paper', /inLayout: \(\) => space\.mode !== 'model'/.test(appSrc));
ok('app.js setSpace syncs View3D visibility when entering layout', /View3D\.syncVisibility\(\)/.test(appSrc));
ok('app.js restore clears transient 3D drag/hover state', /View3D\.clearTransient\(\)/.test(appSrc));
ok('app.js syncs view3dQuality after scripts load', /View3D\.setQuality\(S\.view3dQuality === 'standard'/.test(appSrc));
ok('#dim3dOverlay sits between #cv3d (1) and #cv3dov (3) at z-index 2', /z-index:2;/.test(dimFixSrc));
ok('#dim3dOverlay renders table, gdtol, datum, attdef and insert level planes',
  /table/.test(dimFixSrc) && /gdtol/.test(dimFixSrc) && /arrLevelPlanes/.test(dimFixSrc));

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
ok('CAMERA restore calls View3D.setState and restores style/quality', /View3D\.setState\(/.test(renderSrc) && /View3D\.setStyle/.test(renderSrc));
ok('Features enforces positive h on cylinder/cone/pyramid', /k === 'h' && op !== 'extrude'/.test(featuresSrc) && /k === 'h' && \(?n\.op === 'extrude'/.test(featMgrSrc));

/* 4. Plane-aware entities, picking, linetype scale & Batch 2/3 runtime tests */
{
  const mtextSrc = read('mtext.js');
  const entSrc = read('entities.js');
  const blocks = {
    BG_HATCH: {
      base: { x: 0, y: 0 },
      ents: [
        { type: 'line', layer: '0', x1: 0, y1: 0, x2: 100, y2: 0 },
        { type: 'line', layer: '0', x1: 100, y1: 0, x2: 100, y2: 100 },
        { type: 'line', layer: '0', x1: 100, y1: 100, x2: 0, y2: 100 },
        { type: 'line', layer: '0', x1: 0, y1: 100, x2: 0, y2: 0 },
        { type: 'hatch', layer: '0', pattern: 'ANSI31', scale: 20, angle: 0, loops: [[{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }]] },
      ],
    },
    BG_SOLID: {
      base: { x: 0, y: 0 },
      ents: [
        { type: 'solid2d', layer: '0', pts: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }] },
      ],
    },
    SM_SYM: {
      base: { x: 0, y: 0 },
      ents: [
        { type: 'solid2d', layer: '0', pts: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 0, y: 4 }] },
      ],
    },
  };
  const ctx = {
    window: {},
    CanvasRenderingContext2D: undefined,
    document: { createElement: () => ({ getContext: () => null }) },
    WebCAD: { S: { ltScale: 1, attDisp: 'Normal' }, doc: { blocks, layers: [{ name: '0', color: 7 }] } },
    Math, Number, Array, Set, Map, WeakMap, Object, JSON,
  };
  ctx.window = ctx;
  const Ent = vm.runInNewContext(geoSrc + '\n;' + mtextSrc + '\n;' + entSrc + '\n;Ent;', ctx);
  Ent.setBlockSource(() => blocks);

  const bigPatIns = { id: 1, type: 'insert', name: 'BG_HATCH', layer: '0', x: 0, y: 0, sx: 1, sy: 1, rot: 0 };
  const bigSolidIns = { id: 2, type: 'insert', name: 'BG_SOLID', layer: '0', x: 0, y: 0, sx: 1, sy: 1, rot: 0 };
  const smallSymIns = { id: 3, type: 'insert', name: 'SM_SYM', layer: '0', x: 0, y: 0, sx: 1, sy: 1, rot: 0 };

  ok('Empty space inside large block patterned hatch does not hijack click', Ent.hitDistInfo(bigPatIns, { x: 50, y: 30 }, 1).d >= 1);
  ok('Actual stripe of block patterned hatch still hits normally', Ent.hitDistInfo(bigPatIns, { x: 50, y: 50 }, 1).d < 0.01);
  ok('Edge of block with hatch still hits normally (not fillOnly)', !Ent.hitDistInfo(bigPatIns, { x: 50, y: 0 }, 1).fillOnly && Ent.hitDistInfo(bigPatIns, { x: 50, y: 0 }, 1).d < 0.01);
  ok('Empty interior of huge solid2d inside block does not hijack click', Ent.hitDistInfo(bigSolidIns, { x: 50, y: 50 }, 1).d >= 1);
  ok('Small filled block symbol hits as fillOnly so overlying lines still win', (() => {
    const inf = Ent.hitDistInfo(smallSymIns, { x: 2, y: 2 }, 1);
    return inf.d < 1 && inf.fillOnly === true;
  })());
  ok('transformInPlane preserves identity plane and shifts Z cleanly', (() => {
    const front = { o: { x: 0, y: 0, z: 0 }, x: { x: 1, y: 0, z: 0 }, y: { x: 0, y: 0, z: 1 } };
    const ln = { type: 'line', x1: 0, y1: 0, x2: 10, y2: 0, plane: front };
    const moved = Ent.transformInPlane(ln, [1, 0, 0, 1, 5, 12], front);
    return moved.x1 === 5 && moved.y1 === 12 && moved.plane && moved.plane.y.z === 1;
  })());
  ok('Ent exports planeNormal3', typeof Ent.planeNormal3 === 'function' && Math.abs(Ent.planeNormal3({ o: { x: 0, y: 0, z: 0 }, x: { x: 1, y: 0, z: 0 }, y: { x: 0, y: 1, z: 0 } }).z - 1) < 1e-9);
}

ok('Properties panel exposes Linetype scale on selected objects and applies it to dashFor / DXF / plot',
  /data-gen-num="ltScale"/.test(appSrc)
  && /curLtScale/.test(appSrc)
  && /\(e\.ltScale > 0 \? e\.ltScale : 1\)/.test(appSrc)
  && /CELTSCALE/.test(plusSrc)
  && /w\(48,/.test(ioSrc)
  && /W\(48,/.test(dxf2000Src)
  && /'ltScale'/.test(commandsSrc));
ok('app.js sync3dCursor uses local.x / local.y instead of undefined local.u / local.v',
  /local\.x, y: local\.y/.test(appSrc) && !/local\.u/.test(appSrc));
ok('pickAt / pickAllAt prioritize wireframe geometry over fillOnly hits and Paper dblclick enters vport over background fills',
  /info\.fillOnly/.test(appSrc) && /!h\.fillOnly && h\.e\.type !== 'vport'/.test(appSrc));
ok('FeatureMgr includes DIM in face sketch DRAW set and ignores #vc3d in pickFace',
  /'DIM'/.test(featMgrSrc) && /ev\.target\.id === 'vc3d'/.test(featMgrSrc));
ok('SOLIDEDIT guards negative volume and SURFEXTRUDE uses array zDir and Ent.planeNormal3',
  /Math\.abs\(Kernel\.massProps\(shape\)\.volume\)/.test(plus4Src) && /zDir: \[pn0\.x, pn0\.y, pn0\.z\]/.test(plus4Src));
ok('cadora-plus5 deduplicates MESHEXTRUDE shared edges and filters stale MESHCOLLAPSE creases',
  /edgeCnt\.has\(dirEdge\(b, a\)\)/.test(plus5Src) && /w\.c = \(pm\.c \|\| \[\]\)\.filter/.test(plus5Src));
ok('cadora-ux DIM carries he.plane onto dimensions', /plane: Ent\.clone\(he\.plane\)/.test(uxSrc));

console.log(`3d-commands-fix: ${checks} assertions passed`);
