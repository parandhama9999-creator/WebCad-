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

/* Switching back to 2D clears the 3D overlay */
is3d = false;
Dim3DOverlay.sync();
assert.strictEqual(svg.children.length, 0, '3D overlay must clear when View3D is inactive');

console.log('dim3d-overlay: all assertions passed');
