'use strict';
/* WebCAD — Precise Text-to-Drawing pipeline tests (node, no browser needed). */
const assert = require('assert');
const S = require('../js/ai-schema.js');
const E = require('../js/ai-execute.js');
const V = require('../js/ai-verify.js');

global.recordChange = (fn) => fn();

function mockCad() {
  const calls = [];
  const cad = {
    layer: (n, c) => { calls.push(['layer', n, c]); return n; },
    line: () => 1, circle: (cx, cy, r) => { calls.push(['circle', cx, cy, r]); return 2; },
    arc: () => 3, rect: () => 4, pline: () => 5, text: () => 6, add: () => 7,
  };
  return { cad, calls };
}

/* validator rejects missing numbers */
{
  const v = S.validateSpec({ units: 'mm', layers: [], entities: [{ type: 'circle', layer: 'H', cx: 1, cy: 2 }], dimensions: [], expected: [] });
  assert.strictEqual(v.ok, false);
  assert.ok(v.errors.some((e) => e.includes('"r"')), 'missing numeric field "r" must be rejected');
}
/* validator rejects strings in numeric fields */
{
  const v = S.validateSpec({ units: 'mm', layers: [], entities: [{ type: 'circle', layer: 'H', cx: '1', cy: 2, r: 3 }], dimensions: [], expected: [] });
  assert.strictEqual(v.ok, false);
}

/* executor + verifier on a mocked cad API:
   200x120 plate with 4 x Ø12 holes at 15 mm from the corners
   -> exactly 4 circles at (15,15), (185,15), (185,105), (15,105), r = 6 */
const spec = {
  units: 'mm',
  layers: [{ name: 'OUTLINE', color: 7 }, { name: 'HOLES', color: 1 }],
  entities: [
    { type: 'rect', layer: 'OUTLINE', x: 0, y: 0, w: 200, h: 120 },
    { type: 'circle', layer: 'HOLES', cx: 15, cy: 15, r: 6 },
    { type: 'circle', layer: 'HOLES', cx: 185, cy: 15, r: 6 },
    { type: 'circle', layer: 'HOLES', cx: 185, cy: 105, r: 6 },
    { type: 'circle', layer: 'HOLES', cx: 15, cy: 105, r: 6 },
  ],
  dimensions: [{ type: 'linear', p1: [0, 0], p2: [200, 0], offset: -15 }],
  expected: [{ what: 'rect', w: 200, h: 120 }, { what: 'circle', count: 4, r: 6 }],
};

{
  const { cad } = mockCad();
  const ex = E.executeEntities(cad, spec.entities, spec.layers, spec.dimensions);
  const rect = ex.added.find((e) => e.type === 'rect');
  assert.deepStrictEqual({ x: rect.x, y: rect.y, w: rect.w, h: rect.h }, { x: 0, y: 0, w: 200, h: 120 });
  const circles = ex.added.filter((e) => e.type === 'circle');
  assert.strictEqual(circles.length, 4);
  assert.ok(circles.every((c) => Math.abs(c.r - 6) < 1e-9));
  const positions = circles.map((c) => [c.cx, c.cy]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  assert.deepStrictEqual(positions, [[15, 15], [15, 105], [185, 15], [185, 105]]);
  const ver = V.verifyDrawing(spec, ex.added);
  assert.strictEqual(ver.ok, true);
}

/* verifier must fail when the plate is not the expected size */
{
  const bad = V.verifyDrawing({ expected: [{ what: 'rect', w: 200, h: 120 }] }, [{ type: 'rect', layer: 'OUTLINE', x: 0, y: 0, w: 100, h: 50 }]);
  assert.strictEqual(bad.ok, false);
}

console.log('ALL AI PIPELINE TESTS PASS');
