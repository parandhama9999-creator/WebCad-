/* Node tests for 3D dimension & annotation text overlay (3d-dimensions-fix.js). */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function makeNode(tag) {
  return {
    tagName: tag,
    id: '',
    style: { cssText: '' },
    attrs: {},
    children: [],
    textContent: '',
    setAttribute(k, v) { this.attrs[k] = String(v); },
    appendChild(c) { this.children.push(c); return c; },
    replaceChildren() { this.children.length = 0; },
  };
}

const viewport = makeNode('div');
viewport.id = 'viewport';
const nodes = { viewport };

global.window = global;
global.document = {
  getElementById: (id) => nodes[id] || null,
  createElementNS: (_ns, tag) => {
    const n = makeNode(tag);
    if (tag === 'svg') {
      const origSet = n.setAttribute;
      n.setAttribute = origSet;
    }
    return n;
  },
  createElement: () => ({ getContext: () => ({ font: '', measureText: (s) => ({ width: String(s).length * 60 }) }) }),
};

// Track svg element once appended
const origAppend = viewport.appendChild.bind(viewport);
viewport.appendChild = (c) => { if (c.id) nodes[c.id] = c; return origAppend(c); };

for (const rel of ['geometry.js', 'mtext.js', 'entities.js', '3d-dimensions-fix.js']) {
  const full = path.join(__dirname, '..', 'js', rel);
  vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: full });
}

const blocks = {
  '*D1': {
    base: { x: 0, y: 0 },
    ents: [{ type: 'mtext', x: 10, y: 10, h: 3, w: 0, rot: 0, text: '42.00', align: 'center', layer: '0' }],
  },
};
const ents = [
  { id: 1, type: 'dim', x1: 0, y1: 0, x2: 100, y2: 0, ox: 50, oy: 15, rot: 0, layer: '0' },
  { id: 2, type: 'insert', name: '*D1', x: 0, y: 0, sx: 1, sy: 1, rot: 0, layer: '0' },
  { id: 3, type: 'text', x: 5, y: 5, h: 3, rot: 0, text: 'NOTE', align: 'left', layer: '0' },
];
Ent.setBlockSource(() => blocks);
Ent.setStyleSource(() => ({ dimStyles: {}, textStyles: {} }));

let is3d = true;
global.View3D = {
  active: () => is3d,
  toScreen: ([x, y, z]) => [400 + x * 2, 300 - y * 2 + z, 0],
};
global.WebCAD = {
  colorOf: () => '#ffd34d',
  api: { visibleEntities: () => ents },
};

Dim3DOverlay.sync();
const svg = nodes.dim3dOverlay;
assert.ok(svg, '#dim3dOverlay SVG must be created');
assert.strictEqual(svg.children.length, 3, 'expected 3 projected text elements (dim, *D1, text)');
assert.strictEqual(svg.children[0].textContent, '100.00');
assert.strictEqual(svg.children[1].textContent, '42.00');
assert.strictEqual(svg.children[2].textContent, 'NOTE');

/* Planar entity (e.plane) projection & 3D snaps + Dim3DOverlay on Front/Right views */
const frontPlane = { o: { x: 0, y: 0, z: 0 }, x: { x: 1, y: 0, z: 0 }, y: { x: 0, y: 0, z: 1 } };
const rightPlane = { o: { x: 20, y: 0, z: 0 }, x: { x: 0, y: 1, z: 0 }, y: { x: 0, y: 0, z: 1 } };
const z50Plane = { o: { x: 0, y: 0, z: 50 }, x: { x: 1, y: 0, z: 0 }, y: { x: 0, y: 1, z: 0 } };

for (const [label, pl, pt] of [
  ['Front', frontPlane, { x: 35, y: 40 }],
  ['Right', rightPlane, { x: 12, y: 75 }],
  ['Z=50', z50Plane, { x: -10, y: 22 }],
]) {
  const w = Ent.planeTo3D(pl, pt);
  const back = Ent.planeFrom3D(pl, w);
  assert.ok(Math.hypot(back.x - pt.x, back.y - pt.y) < 1e-6, `${label} plane roundtrip failed`);
}

const frontLine = { id: 10, type: 'line', x1: 0, y1: 10, x2: 100, y2: 30, plane: frontPlane, layer: '0' };
const snaps = Ent.snaps(frontLine);
const midSnap = snaps.find((s) => s.k === 'mid');
assert.ok(midSnap && Math.abs(midSnap.x - 50) < 1e-6 && Math.abs(midSnap.y - 0) < 1e-6 && Math.abs(midSnap.z - 20) < 1e-6, '3D snap on Front plane must map local y -> world z');
const vp = Ent.viewPrims(frontLine);
assert.strictEqual(vp[0].k, 'seg');
assert.ok(Math.abs(vp[0].a.x - 0) < 1e-6 && Math.abs(vp[0].a.y - 0) < 1e-6 && Math.abs(vp[0].b.x - 100) < 1e-6);

/* Switching back to 3D with a Front-plane text entity projects via planeTo3D */
is3d = true;
const projected = [];
global.View3D.toScreen = ([x, y, z]) => { projected.push([x, y, z]); return [400 + x, 300 - y - z, 0]; };
ents.push({ id: 4, type: 'text', x: 50, y: 30, h: 4, rot: 0, text: 'FRONT_NOTE', align: 'left', plane: frontPlane, layer: '0' });
Dim3DOverlay.sync();
assert.strictEqual(svg.children.length, 4, 'expected 4 projected text elements including Front-plane text');
assert.strictEqual(svg.children[3].textContent, 'FRONT_NOTE');
assert.ok(projected.some(([x, y, z]) => Math.abs(x - 50) < 1e-6 && Math.abs(y) < 1e-6 && Math.abs(z - 30) < 1e-6), 'Front-plane text must project at (50, 0, 30)');

/* Verify Realistic studio environment, fills, 3D grips, and planar EXTRUDE hooks exist */
const view3dSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'view3d.js'), 'utf8');
for (const sym of ['buildStudioEnv', 'addFillMesh', 'addImageQuad', 'gripAt3D', 'workingPlane', 'planeForPoint']) {
  assert.ok(view3dSrc.includes(sym), `view3d.js missing ${sym}`);
}
const solidsSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'solids.js'), 'utf8');
assert.ok(solidsSrc.includes('meshOnPlane') && solidsSrc.includes('planeNormal3'), 'solids.js missing planar EXTRUDE support');

/* Switching back to 2D clears the 3D overlay */
is3d = false;
Dim3DOverlay.sync();
assert.strictEqual(svg.children.length, 0, '3D overlay must clear when View3D is inactive');

console.log('dim3d-overlay: all assertions passed');
