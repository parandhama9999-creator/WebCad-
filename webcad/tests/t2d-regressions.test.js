// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
/* Regression tests for the Text-to-Drawing fast path and DSL builder.
 * Every case below pins a verified parsing/geometry bug. Run with:
 *   node webcad/tests/t2d-regressions.test.js */
'use strict';

const assert = require('assert');
const path = require('path');
const D = require(path.join(__dirname, '..', 'js', 't2d-dsl.js'));
const L = require(path.join(__dirname, '..', 'js', 't2d-local.js'));

const approx = (a, b, tol = 0.01) => Math.abs(a - b) <= tol;
const circles = (r) => (r.spec.entities || []).filter((e) => e.type === 'circle');
const lines = (dsl) => dsl.split('\n').map((s) => s.trim()).filter(Boolean);

/* 2. slotPart: a semicircle bulge is 1; l <= w becomes a circle. */
{
  const r = D.build('P slot l=100 w=20 at=0,0 a=0');
  assert.ok(r.ok, r.errors && r.errors.join('; '));
  const e = r.spec.entities[0];
  assert.strictEqual(e.type, 'pline');
  assert.deepStrictEqual(e.bulges, [0, 1, 0, 1], 'semicircle bulge must be 1');

  const round = D.build('P slot l=20 w=20 at=0,0');
  assert.ok(round.ok, 'l == w must build');
  assert.strictEqual(round.spec.entities[0].type, 'circle', 'l == w becomes a circle');
  assert.ok(approx(round.spec.entities[0].r, 10), 'circle radius is w/2');
  assert.ok(approx(round.measure.bbox.w, 20) && approx(round.measure.bbox.h, 20));

  const bad = D.build('P slot l=10 w=20');
  assert.ok(!bad.ok && bad.errors.join('; ').includes('at least'), 'l < w is rejected');
}

/* 3. A bare number is a diameter for hole/bore and a radius for circle. */
{
  const hole = L.tryParse('hole 25');
  assert.ok(hole.ok, hole.reason);
  assert.ok(lines(hole.dsl).some((s) => s === 'P circle d=25'), 'hole bare number is a diameter');
  assert.ok(approx(circles(hole)[0].r, 12.5));

  const bore = L.tryParse('bore 25');
  assert.ok(bore.ok, bore.reason);
  assert.ok(lines(bore.dsl).some((s) => s === 'P circle d=25'), 'bore bare number is a diameter');

  const circle = L.tryParse('circle 25');
  assert.ok(circle.ok, circle.reason);
  assert.ok(lines(circle.dsl).some((s) => s === 'P circle r=25'), 'circle bare number is a radius');
  assert.ok(circle.spec.assumptions.some((s) => /bare number taken as radius/i.test(s)), 'radius assumption emitted');
  assert.ok(approx(circles(circle)[0].r, 25));
}

/* 4. Units: removing the unit word must keep the number; cm converts to mm. */
{
  const metres = L.tryParse('rect 2 m x 1 m');
  assert.ok(metres.ok, metres.reason);
  assert.strictEqual(metres.spec.units, 'm');
  assert.ok(approx(metres.measure.bbox.w, 2) && approx(metres.measure.bbox.h, 1), 'metres keep their numbers');

  const inches = L.tryParse('rect 8 in x 6 in');
  assert.ok(inches.ok, inches.reason);
  assert.strictEqual(inches.spec.units, 'in');
  assert.ok(approx(inches.measure.bbox.w, 8) && approx(inches.measure.bbox.h, 6), 'inches keep their numbers');

  const cm = L.tryParse('rect 200 cm x 100 cm');
  assert.ok(cm.ok, cm.reason);
  assert.strictEqual(cm.spec.units, 'mm');
  assert.ok(approx(cm.measure.bbox.w, 2000) && approx(cm.measure.bbox.h, 1000), 'cm values are multiplied by 10');
  assert.ok(cm.spec.assumptions.some((s) => /centimetres converted/i.test(s)), 'conversion is recorded as an assumption');
}

/* 5. A plate grid is only used when rows*cols is exactly the requested count. */
{
  const three = L.tryParse('rect 100x100 with 3 holes d10 10 mm from each edge');
  assert.ok(!three.ok, '3 holes must not silently become a 2x2 grid');
  assert.ok(/grid cannot hold exactly 3 holes/i.test(three.reason), three.reason);

  const four = L.tryParse('rect 100x100 with 4 holes d10 10 mm from each edge');
  assert.ok(four.ok, four.reason);
  assert.strictEqual(four.measure.holes.length, 4);
}

/* 6. Modifiers are scoped to the feature they follow. */
{
  const mixed = L.tryParse('rect 100x100 with a circle of radius 10 at 50,50');
  assert.ok(mixed.ok, mixed.reason);
  const rect = mixed.spec.features.find((f) => f.profile && f.profile.type === 'rect');
  const circ = mixed.spec.features.find((f) => f.profile && f.profile.type === 'circle');
  assert.ok(rect && circ);
  assert.strictEqual(rect.profile.r, 0, 'the rect must not inherit the circle radius');
  assert.deepStrictEqual([circ.profile.cx, circ.profile.cy], [50, 50], 'the circle keeps its own at');
  assert.ok(approx(circ.profile.r, 10));

  const two = L.tryParse('circle d10 at 0,0 and circle d20 at 50,50');
  assert.ok(two.ok, two.reason);
  const cs = circles(two).map((c) => [c.cx, c.cy, c.r * 2]).sort((a, b) => a[0] - b[0]);
  assert.deepStrictEqual(cs, [[0, 0, 10], [50, 50, 20]], 'each circle gets its own at=');
}

/* 7. Revolve finds the angle anywhere in the sentence. */
{
  const r = L.tryParse('rect 100x20 at 0,0 revolve the profile 90');
  assert.ok(r.ok, r.reason);
  assert.strictEqual(r.spec.solids.length, 1);
  assert.strictEqual(r.spec.solids[0].angle, 90, 'revolve angle after "the profile"');

  const y = L.tryParse('rect 100x20 at 0,0 revolve the profile 270 degrees about the y axis');
  assert.ok(y.ok, y.reason);
  assert.strictEqual(y.spec.solids[0].angle, 270);
  assert.strictEqual(y.spec.solids[0].axis, 'y');
}

/* 8. Fast-path counts are capped at 64. */
{
  for (const text of ['polygon 100 r50', '100-gon r50']) {
    const r = L.tryParse(text);
    assert.ok(!r.ok, `${text} must not use the fast path`);
    assert.ok(/exceeds 64/i.test(r.reason), r.reason);
  }
  const grid = L.tryParse('grid 9x9 d5 spacing 10');
  assert.ok(!grid.ok && /exceeds 64/i.test(grid.reason), '9x9 grid exceeds 64 holes');
  const plate = L.tryParse('rect 100x100 with 100 holes d5 10 mm from each edge');
  assert.ok(!plate.ok && /exceeds 64/i.test(plate.reason), '100 plate holes exceed 64');
}

/* 10. A/Q lines accept single quotes. */
{
  const r = D.build("A 'first assumption'\nQ 'how thick?'\nP rect w=10 h=10\nX");
  assert.ok(r.ok, r.errors && r.errors.join('; '));
  assert.deepStrictEqual(r.assumptions, ['first assumption']);
  assert.deepStrictEqual(r.questions, ['how thick?']);
}

/* 11. A rounded rect whose radius reaches half the smaller side has no duplicate vertices. */
{
  for (const [dsl, minPts] of [['P rect w=20 h=20 r=10', 4], ['P rect w=40 h=20 r=10', 6]]) {
    const r = D.build(dsl);
    assert.ok(r.ok, dsl + ': ' + (r.errors || []).join('; '));
    const e = r.spec.entities[0];
    assert.ok(e.pts.length >= minPts && e.pts.length < 8, `${dsl}: expected a compacted path, got ${e.pts.length} points`);
    for (let i = 0; i < e.pts.length; i++) {
      const a = e.pts[i], b = e.pts[(i + 1) % e.pts.length];
      assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 1e-9, `${dsl}: duplicate vertex ${i}`);
    }
    assert.ok(approx(r.measure.bbox.w, dsl.includes('w=40') ? 40 : 20), `${dsl}: bbox width`);
    assert.ok(approx(r.measure.bbox.h, 20), `${dsl}: bbox height`);
  }
}

console.log('t2d-regressions: all assertions passed');
