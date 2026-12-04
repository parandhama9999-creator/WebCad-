'use strict';
/* WebCAD — Precise Text-to-Drawing pipeline tests (node, no browser needed). */
const assert = require('assert');
const S = require('../js/ai-schema.js');
const E = require('../js/ai-execute.js');
const V = require('../js/ai-verify.js');

function mockCad() {
  const ents = [];
  let nextId = 1;
  const mk = (e) => { e.id = 'e' + nextId++; ents.push(e); return e.id; };
  const cad = {
    layer: () => '0',
    line: (x1, y1, x2, y2) => mk({ type: 'line', layer: '0', x1, y1, x2, y2 }),
    circle: (cx, cy, r) => mk({ type: 'circle', layer: '0', cx, cy, r }),
    arc: (cx, cy, r, start, end) => mk({ type: 'arc', layer: '0', cx, cy, r, start, end }),
    rect: (x1, y1, x2, y2) => mk({ type: 'pline', layer: '0', closed: true, pts: [[x1, y1], [x2, y1], [x2, y2], [x1, y2]] }),
    pline: (pts, closed) => mk({ type: 'pline', layer: '0', closed, pts }),
    text: (x, y, h, s) => mk({ type: 'text', layer: '0', x, y, h, text: String(s) }),
    add: (e) => mk(Object.assign({ layer: '0' }, e)),
  };
  return { cad, ents };
}

global.recordChange = (fn) => fn();
const M = mockCad();
global.api = { allEntities: () => M.ents, S: { dimStyle: 'Standard' } };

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
   200x120 plate with 4 x Ø12 holes at 15 mm from the corners -> real geometry verified */
const plateSpec = {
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
  expected: [{ what: 'rect', w: 200, h: 120 }, { what: 'circle', count: 4, r: 6, centres: [[15, 15], [185, 15], [185, 105], [15, 105]] }],
};

{
  const M2 = mockCad();
  global.api = { allEntities: () => M2.ents, S: { dimStyle: 'Standard' } };
  const ex = E.executeEntities(M2.cad, plateSpec.entities, plateSpec.layers, plateSpec.dimensions);
  const created = ex.added;
  const rect = created.find((e) => e.type === 'pline' && e.closed);
  assert.ok(rect, 'real closed pline for the plate must exist');
  assert.ok(Math.abs(rect.pts[2][0] - 200) <= 1e-9, 'plate width 200');
  const circles = created.filter((e) => e.type === 'circle');
  assert.strictEqual(circles.length, 4);
  assert.ok(circles.every((c) => Math.abs(c.r - 6) <= 1e-9));
  const ver = V.verifyDrawing(plateSpec, created);
  assert.strictEqual(ver.ok, true);
}

/* array of 2x2 circles produces 4 real circles */
{
  const M3 = mockCad();
  global.api = { allEntities: () => M3.ents, S: { dimStyle: 'Standard' } };
  const arrSpec = {
    units: 'mm', layers: [{ name: 'H', color: 1 }],
    entities: [{ type: 'array', of: { type: 'circle', layer: 'H', cx: 5, cy: 5, r: 2 }, rows: 2, cols: 2, dx: 10, dy: 10 }],
    dimensions: [], expected: [{ what: 'circle', count: 4, r: 2, centres: [[5, 5], [15, 5], [5, 15], [15, 15]] }],
  };
  const ex = E.executeEntities(M3.cad, arrSpec.entities, arrSpec.layers, arrSpec.dimensions);
  const circles = ex.added.filter((e) => e.type === 'circle');
  assert.strictEqual(circles.length, 4);
  const positions = circles.map((c) => [c.cx, c.cy]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  assert.deepStrictEqual(positions, [[5, 5], [5, 15], [15, 5], [15, 15]]);
  const ver = V.verifyDrawing(arrSpec, ex.added);
  assert.strictEqual(ver.ok, true);
}

/* mock cad that draws a circle with the wrong radius must make the verifier FAIL */
{
  const M4 = mockCad();
  M4.cad.circle = (cx, cy, r) => M4.ents.push({ id: 'e' + (M4.ents.length + 1), type: 'circle', layer: '0', cx, cy, r: 99 }) && 'e' + (M4.ents.length);
  const badSpec = { units: 'mm', layers: [], entities: [{ type: 'circle', layer: 'H', cx: 5, cy: 5, r: 6 }], dimensions: [], expected: [{ what: 'circle', count: 1, r: 6, centres: [[5, 5]] }] };
  const ex = E.executeEntities(M4.cad, badSpec.entities, badSpec.layers, badSpec.dimensions);
  const ver = V.verifyDrawing(badSpec, ex.added);
  assert.strictEqual(ver.ok, false);
}

/* unsupported "what" must make the verifier FAIL */
{
  const ver = V.verifyDrawing({ expected: [{ what: 'blob', size: 10 }] }, []);
  assert.strictEqual(ver.ok, false);
  assert.deepStrictEqual(ver.results[0].measured, { unsupported: true });
}

/* verifier must fail when the plate is not the expected size */
{
  const bad = V.verifyDrawing({ expected: [{ what: 'rect', w: 200, h: 120 }] }, [{ type: 'pline', layer: 'OUTLINE', closed: true, pts: [[0, 0], [100, 0], [100, 50], [0, 50]] }]);
  assert.strictEqual(bad.ok, false);
}

console.log('ALL AI PIPELINE TESTS PASS');
