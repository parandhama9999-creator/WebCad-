/* Node tests for WebCAD AutoCAD 2027 features (Quick Measure rayHits & corner/radius detection). */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

for (const rel of ['geometry.js', 'mtext.js', 'entities.js', 'cadora-ux.js']) {
  const full = path.join(__dirname, '..', 'js', rel);
  vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: full });
}

// 1. Inside a 100x60 rectangle, rayHits from (30, 20) finds all 4 walls and 4 orthogonal corners
const rect = [
  { id: 1, type: 'line', x1: 0, y1: 0, x2: 100, y2: 0 },
  { id: 2, type: 'line', x1: 100, y1: 0, x2: 100, y2: 60 },
  { id: 3, type: 'line', x1: 100, y1: 60, x2: 0, y2: 60 },
  { id: 4, type: 'line', x1: 0, y1: 60, x2: 0, y2: 0 },
  { id: 5, type: 'circle', cx: 150, cy: 30, r: 12 },
];
const res = CadoraUX.rayHits({ x: 30, y: 20 }, rect, { x1: -10, y1: -10, x2: 200, y2: 100 });
assert.strictEqual(Math.round(res.left.t), 30);
assert.strictEqual(Math.round(res.right.t), 70);
assert.strictEqual(Math.round(res.down.t), 20);
assert.strictEqual(Math.round(res.up.t), 40);
assert.strictEqual(res.orthoCorners.length, 4, 'all 4 rectangular corners should trigger 90° ortho badges');

// 2. Near circle center/perimeter reports circle radius cleanly
const cRes = CadoraUX.rayHits({ x: 162.5, y: 30 }, rect, { x1: -10, y1: -10, x2: 200, y2: 100 });
assert.strictEqual(cRes.nearObj.kind, 'circle');
assert.strictEqual(cRes.nearObj.r, 12);

// 3. Hatches/text are ignored during boundary Quick Measure raycasts
const textOnly = [
  { id: 6, type: 'text', x: 50, y: 20, h: 5, text: 'TEST' },
  { id: 7, type: 'hatch', pattern: 'SOLID', loops: [[{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 40 }, { x: 0, y: 40 }]] },
];
const hRes = CadoraUX.rayHits({ x: 20, y: 20 }, textOnly, { x1: 0, y1: 0, x2: 100, y2: 100 });
assert.strictEqual(hRes.left, null);
assert.strictEqual(hRes.right, null);
assert.strictEqual(hRes.up, null);
assert.strictEqual(hRes.down, null);

console.log('cadora-ux: all assertions passed');
