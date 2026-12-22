// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Tests for the commands added to close the gap-analysis gaps: SETVAR, VPCLIP, MESHSPLIT,
   3DWALK/3DFLY and SOLIDCHECK.
   Run with: node webcad/tests/gaps.test.js */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const jsDir = path.join(__dirname, '..', 'js');
const read = (rel) => fs.readFileSync(path.join(jsDir, rel), 'utf8');
const noop = () => {};
let checks = 0;
const ok = (name, cond) => { checks++; assert.ok(cond, name); };

/* ------------------------------ shared browser stubs ------------------------------ */
global.window = global;
global.document = { addEventListener: noop, removeEventListener: noop, getElementById: () => null, querySelector: () => null, createElement: () => ({ style: {}, getContext: () => new Proxy({}, { get: () => noop }) }) };
global.Commands = { defs: {}, aliases: {}, selectObjects: function* () {} };
global.WebCAD = { S: {}, doc: { entities: [], layers: [] }, refreshAll: noop, api: {} };
global.createLogger = () => noop;

vm.runInThisContext(read('geometry.js'), { filename: 'geometry.js' });
const G = global.G;

/* Drive a command generator: answers is a list of values returned by each yield. */
function drive(gen, answers) {
  let r = gen.next();
  let i = 0;
  while (!r.done) {
    const a = i < answers.length ? answers[i++] : undefined;
    r = gen.next(a);
  }
  return r.value;
}

/* ================================ SETVAR / system variables ================================ */
{
  global.WebCAD = {
    S: { ortho: false, textHeight: 2.5, osnap: true, osnapModes: { end: true } },
    doc: { currentLayer: '0' },
    api: { layerExists: () => true },
    fileName: 'Drawing1',
  };
  vm.runInThisContext(read('lisp.js'), { filename: 'lisp.js' });
  const Lisp = global.Lisp;
  ok('Lisp exports getvar/setvar/varNames', typeof Lisp.getvar === 'function' && typeof Lisp.setvar === 'function' && typeof Lisp.varNames === 'function');
  ok('varNames lists the system variables', Lisp.varNames().includes('TEXTSIZE') && Lisp.varNames().includes('CLAYER'));
  ok('getvar reads TEXTSIZE', Lisp.getvar('TEXTSIZE') === 2.5);
  Lisp.setvar('TEXTSIZE', 7);
  ok('setvar writes TEXTSIZE into the drawing settings', global.WebCAD.S.textHeight === 7 && Lisp.getvar('TEXTSIZE') === 7);
  Lisp.setvar('ORTHOMODE', 1);
  ok('setvar toggles ORTHOMODE', global.WebCAD.S.ortho === true);
  Lisp.setvar('USERFLAG', 42);
  ok('setvar stores an unknown variable by name', Lisp.getvar('USERFLAG') === 42 && Lisp.varNames().includes('USERFLAG'));
  ok('getvar returns null for an unknown name', Lisp.getvar('NOPE') === null);
}

/* ================================ MESHSPLIT ================================ */
{
  global.Commands = { defs: {}, aliases: {}, selectObjects: function* (api, prompt) { return yield { type: 'select', prompt }; } };
  global.Ent = { fmt: (n) => String(n), closedPolygon: () => false, hasPlane: () => false, planeNormal3: () => ({ x: 0, y: 0, z: 1 }), planeFrom3D: (wp, p) => p, planeTo3D: (wp, p) => p };
  vm.runInThisContext(read('cadora-plus4.js'), { filename: 'cadora-plus4.js' });
  ok('MESHSPLIT is registered', !!Commands.defs.MESHSPLIT);

  /* a cube mesh: 8 vertices, 6 quad faces */
  const cube = (s = 10) => ({
    v: [[0, 0, 0], [s, 0, 0], [s, s, 0], [0, s, 0], [0, 0, s], [s, 0, s], [s, s, s], [0, s, s]],
    f: [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]],
  });
  const runSplit = (answers) => {
    let nextId = 2;
    const doc = { entities: [{ id: 1, type: 'solid', kind: 'Mesh', isMesh: true, pmesh: cube(), layer: '0', color: 7 }] };
    const logs = [];
    const api = {
      S: {},
      get: (id) => doc.entities.find((e) => e.id === id),
      add: (e) => { const t = { ...e, id: nextId++ }; doc.entities.push(t); return t; },
      remove: (id) => { doc.entities = doc.entities.filter((e) => e.id !== id); },
      replace: (id, e) => { const i = doc.entities.findIndex((x) => x.id === id); if (i >= 0) doc.entities[i] = { ...e, id }; },
      log: (m) => logs.push(m),
      selection: () => [],
      setSelection: noop,
      allEntities: () => doc.entities,
      allLayers: () => [{ name: '0' }],
      markDirty: noop,
    };
    drive(Commands.defs.MESHSPLIT[0](api), answers);
    return { doc, logs };
  };

  const r1 = runSplit([[1], { option: 'XY' }, { x: 5, y: 5, z: 5 }]);
  const meshes = r1.doc.entities.filter((e) => e.isMesh);
  ok('MESHSPLIT removes the source and adds two mesh parts', meshes.length === 2 && !r1.doc.entities.some((e) => e.id === 1));
  ok('MESHSPLIT keeps the layer of the source', meshes.every((e) => e.layer === '0'));
  ok('MESHSPLIT halves have faces on both sides of the plane', meshes.every((m) => m.pmesh.f.length > 0));
  ok('MESHSPLIT reports the split', /split into 2 parts/.test(r1.logs.join(' ')));
  const allZ = meshes.flatMap((m) => m.pmesh.v.map((v) => v[2]));
  ok('MESHSPLIT parts stay on their side of the plane', Math.max(...allZ) <= 10 + 1e-9 && Math.min(...allZ) >= -1e-9);

  /* a plane that misses the mesh leaves it alone */
  const r2 = runSplit([[1], { option: 'XY' }, { x: 0, y: 0, z: 50 }]);
  ok('MESHSPLIT leaves a mesh whole when the plane misses it', r2.doc.entities.filter((e) => e.isMesh).length === 1 && /nothing split/.test(r2.logs.join(' ')));

  /* two-point plane: a vertical plane through the middle of the cube */
  global.View3D = undefined;
  const r3 = runSplit([[1], { option: '2Points' }, { x: 5, y: 0, z: 0 }, { x: 5, y: 10, z: 0 }]);
  ok('MESHSPLIT 2Points cuts the cube as well', r3.doc.entities.filter((e) => e.isMesh).length === 2);
  delete global.View3D;
}

/* ================================ SOLIDCHECK ================================ */
{
  const solid = { id: 7, type: 'solid', kind: 'Box' };
  global.Kernel = { ok: () => true, load: () => Promise.resolve(), hasBrep: (e) => e === solid, shapeOf: () => ({}), check: () => true, toEnt: (s, k) => ({ type: 'solid', kind: k }) };
  let seen = 0;
  const api = {
    S: {}, get: (id) => (id === 7 ? solid : null), log: noop, selection: () => [], setSelection: noop,
    allEntities: () => [solid], allLayers: () => [{ name: '0' }], markDirty: noop,
  };
  const gen = Commands.defs.SOLIDCHECK[0](api);
  drive(gen, [[7]]);
  ok('SOLIDCHECK is registered and runs on a valid solid', !!Commands.defs.SOLIDCHECK);
  global.Kernel.check = () => { seen++; return false; };
  drive(Commands.defs.SOLIDCHECK[0](api), [[7]]);
  ok('SOLIDCHECK asks the kernel about the solid', seen === 1);
}

/* ================================ surfaces ================================ */
{
  const calls = [], logs = [];
  global.Kernel = {
    ok: () => true, load: () => Promise.resolve(), hasBrep: () => true, shapeOf: (e) => e,
    sweepSurface: () => { calls.push('sweep'); return { k: 'sweep' }; },
    filledSurface: (es) => { calls.push('fill:' + es.length); return { k: 'fill' }; },
    networkSurface: (es) => { calls.push('net:' + es.length); return { k: 'net' }; },
    sculptSurfaces: (ss) => { calls.push('sculpt:' + ss.length); return { k: 'solid' }; },
    toEnt: (s, kind, extra) => ({ type: 'solid', kind, ...(extra || {}) }),
  };
  let nextId = 100;
  const doc = { entities: [
    { id: 11, type: 'line', x1: 0, y1: 0, x2: 10, y2: 0, layer: '0' },
    { id: 12, type: 'line', x1: 10, y1: 0, x2: 10, y2: 10, layer: '0' },
    { id: 13, type: 'line', x1: 10, y1: 10, x2: 0, y2: 10, layer: '0' },
    { id: 14, type: 'arc', cx: 0, cy: 0, r: 10, a1: Math.PI / 2, a2: 0, layer: '0' },
    { id: 15, type: 'line', x1: 0, y1: 0, x2: 0, y2: 10, layer: '0' },
    { id: 16, type: 'line', x1: 5, y1: 0, x2: 5, y2: 10, layer: '0' },
    { id: 20, type: 'solid', surface: true, brep: 'x', layer: '0' },
    { id: 21, type: 'solid', surface: true, brep: 'y', layer: '0' },
  ] };
  const added = [];
  const api = {
    S: { delobj: 1 },
    get: (id) => doc.entities.find((e) => e.id === id),
    add: (e) => { const t = { ...e, id: nextId++ }; doc.entities.push(t); added.push(t); return t; },
    remove: (id) => { doc.entities = doc.entities.filter((e) => e.id !== id); },
    replace: noop, log: (m) => logs.push(m), selection: () => [], setSelection: noop,
    allEntities: () => doc.entities, allLayers: () => [{ name: '0' }], markDirty: noop,
  };
  const run = (name, answers) => { drive(Commands.defs[name][0](api), answers); return added[added.length - 1]; };

  const patch = run('SURFPATCH', [[11, 12, 13]]);
  ok('SURFPATCH is registered', !!Commands.defs.SURFPATCH);
  ok('SURFPATCH builds a patch from the boundary curves', calls.includes('fill:3') && patch && patch.surface === true && patch.kind === 'Patch surface');
  ok('SURFPATCH removes the boundary curves when DELOBJ is 1', !doc.entities.some((e) => e.id === 11));
  api.S.delobj = 0;

  const net = run('SURFNETWORK', [[14, 15, 16]]);
  ok('SURFNETWORK makes a network surface', calls.includes('net:3') && net && net.surface === true);

  const sweep = run('SURFSWEEP', [{ id: 15, pt: { x: 0, y: 0 } }, { id: 16, pt: { x: 0, y: 0 } }]);
  ok('SURFSWEEP sweeps a profile along a path', calls.includes('sweep') && sweep && sweep.kind === 'Swept surface');

  const sculpt = run('SURFSCULPT', [[20, 21]]);
  ok('SURFSCULPT turns closed surfaces into a solid', calls.includes('sculpt:2') && sculpt && sculpt.type === 'solid' && !sculpt.surface);

  /* analysis: a cube mesh (flat vertices) */
  const cubeMesh = () => {
    const p = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
    const q = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
    const v = [], t = [];
    for (const f of q) { for (const i of f) v.push(...p[i]); t.push(f[0], f[1], f[2], f[0], f[2], f[3]); }
    return { v, t };
  };
  global.Solid3D = { world: () => cubeMesh() };
  const solid = { id: 30, type: 'solid', kind: 'Cube', layer: '0' };
  doc.entities.push(solid);
  logs.length = 0;
  run('CURVATURE', [[30]]);
  ok('CURVATURE is registered and reports a positive curvature at the cube corners', !!Commands.defs.CURVATURE && /Gaussian curvature/.test(logs.join(' ')) && !/ 0 … 0 /.test(logs.join(' ')));
  logs.length = 0;
  run('DRAFTANALYSIS', [[30], { option: 'Z' }, 3]);
  const dl = logs.join(' ');
  ok('DRAFTANALYSIS reports undercuts and zero-draft side faces', /undercut/.test(dl) && /minimum draft/.test(dl));

  // surface trim/extend/untrim/fillet commands (stubbed kernel, no OCCT needed)
  calls.length = 0;
  const surf = (id) => ({ id, type: 'solid', surface: true, kind: 'Surface' });
  global.Kernel = {
    ok: () => true, load: () => Promise.resolve(), hasBrep: (e) => !!(e && e.surface),
    shapeOf: (e) => ({ id: e.id }),
    trimSurface: (shape, cutter, keep) => { calls.push(`trim:${shape.id}:${cutter.id}:${keep}`); return { s: 'trimmed' }; },
    untrimSurface: (shape) => { calls.push(`untrim:${shape.id}`); return { s: 'untrimmed' }; },
    extendSurface: (shape, d) => { calls.push(`extend:${shape.id}:${d}`); return { s: 'extended' }; },
    filletSurface: (shape, r) => { calls.push(`fillet:${r}`); return { s: 'filleted' }; },
    sewnShape: (shapes) => { calls.push(`sewn:${shapes.length}`); return { sewn: true }; },
    toEnt: () => ({ type: 'solid', surface: true, kind: 'Surface', mesh: { v: [0,0,0,1,0,0,0,1,0], t: [0,1,2] }, edges: [0,0,0,1,0,0] }),
  };
  global.Ent = { fmt: (n) => String(n), closedPolygon: () => false, hasPlane: () => false, planeNormal3: () => ({ x: 0, y: 0, z: 1 }) };
  const runSurf = (name, answers) => {
    const docS = { entities: [surf(40), surf(41)] };
    const apiS = { S: { delobj: 1 }, get: (id) => docS.entities.find((e) => e.id === id), add: (e) => { const t = { ...e, id: (docS.entities.reduce((m, x) => Math.max(m, x.id), 0) + 1) }; docS.entities.push(t); return t; }, remove: (id) => { docS.entities = docS.entities.filter((e) => e.id !== id); }, replace: () => {}, log: () => {}, selection: () => [], setSelection: noop, allEntities: () => docS.entities, allLayers: () => [{ name: '0' }], markDirty: noop };
    drive(Commands.defs[name][0](apiS), answers);
    return docS.entities;
  };
  runSurf('SURFTRIM', [{ id: 40 }, { id: 41 }, { option: 'Outside' }]);
  ok('SURFTRIM calls kernel.trimSurface with keep side', calls.includes('trim:40:41:outside'));
  calls.length = 0;
  runSurf('SURFUNTRIM', [{ id: 40 }]);
  ok('SURFUNTRIM calls kernel.untrimSurface', calls.includes('untrim:40'));
  calls.length = 0;
  runSurf('SURFEXTEND', [{ id: 40 }, 5]);
  ok('SURFEXTEND calls kernel.extendSurface', calls.includes('extend:40:5'));
  calls.length = 0;
  runSurf('SURFFILLET', [[40, 41], 2]);
  ok('SURFFILLET sews and fillets surfaces', calls.includes('sewn:2') && calls.includes('fillet:2'));
  delete global.Kernel;
  delete global.Ent;
}

/* ================================ VPCLIP ================================ */
{
  global.Ent = { fmt: (n) => String(n), closedPolygon: () => false };
  vm.runInThisContext(read('commands.js') + '\n;globalThis.__C = Commands;', { filename: 'commands.js' });
  const C = global.__C;
  ok('VPCLIP is registered', !!C.defs.VPCLIP);
  let vp = { id: 3, type: 'vport', x1: 0, y1: 0, x2: 100, y2: 50, layer: '0' };
  const L = { ents: [vp] };
  const logs = [];
  const api = {
    S: {},
    inLayout: () => true,
    currentLayout: () => L,
    get: () => null,
    replace: (id, e) => { vp = e; L.ents = L.ents.map((q) => (q.id === id ? e : q)); },
    log: (m) => logs.push(m),
    selection: () => [], setSelection: noop, allEntities: () => L.ents, allLayers: () => [{ name: '0' }],
  };
  drive(C.defs.VPCLIP[0](api), [{ x: 50, y: 25 }, { option: 'Rectangular' }, { x: 10, y: 5 }, { x: 60, y: 45 }]);
  ok('VPCLIP stores a normalized rectangle', Array.isArray(vp.clipN) && vp.clipN.length === 4);
  ok('VPCLIP rectangle maps to 0.1..0.6 x 0.1..0.9', Math.abs(vp.clipN[0][0] - 0.1) < 1e-9 && Math.abs(vp.clipN[2][0] - 0.6) < 1e-9 && Math.abs(vp.clipN[2][1] - 0.9) < 1e-9);
  drive(C.defs.VPCLIP[0](api), [{ x: 50, y: 25 }, { option: 'Delete' }]);
  ok('VPCLIP Delete removes the clip', vp.clipN === undefined);
  drive(C.defs.VPCLIP[0](api), [{ x: 50, y: 25 }, { option: 'Polygonal' }, { x: 5, y: 5 }, { x: 80, y: 5 }, { x: 40, y: 40 }, null]);
  ok('VPCLIP Polygonal stores every point', vp.clipN.length === 3);
  drive(C.defs.VPCLIP[0](api), [{ x: 500, y: 500 }, { option: 'Rectangular' }]);
  ok('VPCLIP asks for a viewport when the point misses', /not inside a viewport/.test(logs.join(' ')));
}

/* ================================ 3DWALK / 3DFLY ================================ */
{
  const moves = [];
  global.View3D = {
    active: () => true,
    setDir: noop, setPersp: noop, setState: (st) => { moves.push(st.target); global.View3D.state.target = [st.target.x, st.target.y, st.target.z]; },
    state: { dir: [0, 0, -1], up: [0, 1, 0], target: [0, 0, 0], halfH: 10 },
  };
  vm.runInThisContext(read('cadora-3d2.js'), { filename: 'cadora-3d2.js' });
  ok('3DWALK and 3DFLY are registered', !!Commands.defs['3DWALK'] && !!Commands.defs['3DFLY']);
  const api = { S: {}, log: noop };
  drive(Commands.defs['3DWALK'][0](api), [{ option: 'Forward' }, 5, { option: 'Up' }, 2, { option: 'eXit' }]);
  ok('3DWALK moves forward on the ground plane', Math.abs(moves[0].z) < 1e-12 && Math.abs(Math.hypot(moves[0].x, moves[0].y) - 5) < 1e-9);
  ok('3DWALK Up changes only the eye height', moves[1].z === moves[0].z + 2 && moves[1].x === moves[0].x && moves[1].y === moves[0].y);
  moves.length = 0;
  global.View3D.state.target = [0, 0, 0];
  drive(Commands.defs['3DFLY'][0](api), [{ option: 'Forward' }, 5, { option: 'eXit' }]);
  ok('3DFLY moves along the view direction (z changes when looking down)', Math.abs(moves[0].z) === 5);
}
