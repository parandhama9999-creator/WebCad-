// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Every way of drawing an arc (ARC command and its ribbon presets), driven through a stand-in
   command API: 3-point, Start-End-Point, Start-Center-End/Angle/Length, Start-End-Angle/
   Direction/Radius, Center-Start-End/Angle/Length and Continue.
   Run with: node webcad/tests/arc-types.test.js */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

global.window = global;
for (const rel of ['geometry.js', 'mtext.js', 'entities.js', 'commands.js']) {
  const full = path.join(__dirname, '..', 'js', rel);
  vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: full });
}
let pass = 0;
const ok = (c, m) => { assert.ok(c, m); pass++; console.log('ok -', m); };
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;
const P = (x, y) => ({ x, y });
const K = (o) => ({ option: o });
const TAU = Math.PI * 2;
const N = (a) => ((a % TAU) + TAU) % TAU;

function makeApi() {
  const doc = { entities: [], nextId: 1 };
  const prompts = [];
  return {
    S: {}, preview: null, doc, logs: [], prompts,
    add(e) { const t = { ...e, id: doc.nextId++ }; doc.entities.push(t); return t; },
    allEntities: () => doc.entities,
    log(s) { this.logs.push(s); },
  };
}
function run(api, preset, answers) {
  const before = api.doc.entities.length;
  const gen = Commands.defs.ARC[0](api, preset);
  let r = gen.next(), i = 0;
  while (!r.done) {
    api.prompts.push(r.value.prompt);
    if (typeof api.preview === 'function') api.preview(P(3, 7)).forEach((e) => Ent.prims(e));   // previews must draw
    assert.ok(i < answers.length, `ARC:${preset}: unexpected prompt "${r.value.prompt}"`);
    r = gen.next(answers[i++]);
  }
  assert.strictEqual(i, answers.length, `ARC:${preset}: ${answers.length - i} answers left over`);
  api.preview = null;
  return api.doc.entities.length > before ? api.doc.entities[api.doc.entities.length - 1] : null;
}
// arc end points in counter-clockwise order, and the middle of the arc
const ends = (a) => [P(a.cx + a.r * Math.cos(a.a1), a.cy + a.r * Math.sin(a.a1)), P(a.cx + a.r * Math.cos(a.a2), a.cy + a.r * Math.sin(a.a2))];
const mid = (a) => { const m = a.a1 + N(a.a2 - a.a1) / 2; return P(a.cx + a.r * Math.cos(m), a.cy + a.r * Math.sin(m)); };
const span = (a) => { const s = N(a.a2 - a.a1); return s < 1e-12 ? TAU : s; };
const same = (p, q, t = 1e-6) => near(p.x, q.x, t) && near(p.y, q.y, t);
const isArc = (a, cx, cy, r) => a && a.type === 'arc' && near(a.cx, cx) && near(a.cy, cy) && near(a.r, r);
// the arc's two ends are s and e (in either order)
const joins = (a, s, e) => { const [p, q] = ends(a); return (same(p, s) && same(q, e)) || (same(p, e) && same(q, s)); };

const api = makeApi();

// 3-point (unchanged behaviour): through (0,0), (10,10), (20,0)
let a = run(api, undefined, [P(0, 0), P(10, 10), P(20, 0)]);
ok(isArc(a, 10, 0, 10) && joins(a, P(0, 0), P(20, 0)) && same(mid(a), P(10, 10)), '3-point arc');

// Start, End, Point: the arc bends through the picked point, on either side
a = run(api, 'SE', [P(0, 0), P(20, 0), P(10, -10)]);
ok(isArc(a, 10, 0, 10) && same(mid(a), P(10, -10)), 'Start, End, Point: through a point below the chord');
a = run(api, 'SE', [P(0, 0), P(20, 0), P(10, 4)]);
ok(a && joins(a, P(0, 0), P(20, 0)) && near(a.r, 14.5) && same(mid(a), P(10, 4)), 'Start, End, Point: shallow arc above the chord (r = 14.5)');
// the same from the ARC prompt: start, E(nd), end, point
a = run(api, undefined, [P(0, 0), K('End'), P(20, 0), P(10, 10)]);
ok(isArc(a, 10, 0, 10) && same(mid(a), P(10, 10)), 'ARC → End → point on arc (typed option)');
ok(api.prompts.includes('Specify point on arc or [Angle/Direction/Radius/Center]'), 'prompt offers point on arc, Angle, Direction, Radius, Center');
const n0 = api.doc.entities.length;
run(api, 'SE', [P(0, 0), P(20, 0), P(5, 0)]);
ok(api.doc.entities.length === n0 && /line through the start and end/.test(api.logs.pop()), 'a point on the chord line is refused with a message');

// Start, Center, End / Angle / Length
a = run(api, 'SCE', [P(10, 0), P(0, 0), P(0, 10)]);
ok(isArc(a, 0, 0, 10) && near(a.a1, 0) && near(a.a2, Math.PI / 2), 'Start, Center, End: counter-clockwise from the start');
a = run(api, 'SCA', [P(10, 0), P(0, 0), 90]);
ok(isArc(a, 0, 0, 10) && near(a.a1, 0) && near(a.a2, Math.PI / 2), 'Start, Center, Angle 90');
a = run(api, 'SCA', [P(10, 0), P(0, 0), -90]);
ok(isArc(a, 0, 0, 10) && near(a.a1, 3 * Math.PI / 2) && near(N(a.a2), 0), 'Start, Center, Angle -90 is clockwise');
a = run(api, 'SCL', [P(10, 0), P(0, 0), 10 * Math.SQRT2]);
ok(isArc(a, 0, 0, 10) && near(span(a), Math.PI / 2), 'Start, Center, Length: chord 14.14 gives a 90° arc');
a = run(api, 'SCL', [P(10, 0), P(0, 0), -10 * Math.SQRT2]);
ok(isArc(a, 0, 0, 10) && near(span(a), 3 * Math.PI / 2), 'Start, Center, Length: negative chord gives the large arc');
const n1 = api.doc.entities.length;
run(api, 'SCL', [P(10, 0), P(0, 0), 25]);
ok(api.doc.entities.length === n1 && /longer than the diameter/.test(api.logs.pop()), 'a chord longer than the diameter is refused');
a = run(api, undefined, [P(10, 0), K('Center'), P(0, 0), K('Angle'), 180]);
ok(isArc(a, 0, 0, 10) && near(span(a), Math.PI), 'ARC → start → Center → Angle (typed options)');

// Start, End, Angle / Direction / Radius
a = run(api, 'SEA', [P(0, 0), P(20, 0), 180]);
ok(isArc(a, 10, 0, 10) && same(mid(a), P(10, -10)), 'Start, End, Angle 180: half circle, counter-clockwise from the start');
a = run(api, 'SEA', [P(0, 0), P(20, 0), -180]);
ok(isArc(a, 10, 0, 10) && same(mid(a), P(10, 10)), 'Start, End, Angle -180: clockwise, the other side');
a = run(api, 'SEA', [P(0, 0), P(20, 0), 90]);
ok(a && joins(a, P(0, 0), P(20, 0)) && near(a.r, 10 * Math.SQRT2) && near(span(a), Math.PI / 2), 'Start, End, Angle 90: r = 14.14');
a = run(api, 'SED', [P(0, 0), P(20, 0), 90]);
ok(isArc(a, 10, 0, 10) && same(mid(a), P(10, 10)), 'Start, End, Direction 90° (straight up at the start)');
a = run(api, 'SED', [P(0, 0), P(10, 10), 0]);
ok(isArc(a, 0, 10, 10) && joins(a, P(0, 0), P(10, 10)) && near(span(a), Math.PI / 2), 'Start, End, Direction 0°: quarter arc leaving the start horizontally');
a = run(api, 'SER', [P(0, 0), P(20, 0), 10]);
ok(isArc(a, 10, 0, 10), 'Start, End, Radius = half the chord');
a = run(api, 'SER', [P(0, 0), P(20, 0), 20]);
ok(a && joins(a, P(0, 0), P(20, 0)) && near(a.r, 20) && span(a) < Math.PI, 'Start, End, Radius 20: the small arc');
a = run(api, 'SER', [P(0, 0), P(20, 0), -20]);
ok(a && joins(a, P(0, 0), P(20, 0)) && near(a.r, 20) && span(a) > Math.PI, 'Start, End, Radius -20: the large arc');
a = run(api, 'SE', [P(10, 0), P(0, 10), K('Center'), P(0, 0)]);
ok(isArc(a, 0, 0, 10) && near(a.a1, 0) && near(a.a2, Math.PI / 2), 'Start, End, Center');

// Center, Start, End / Angle / Length
a = run(api, 'CSE', [P(0, 0), P(10, 0), P(0, 10)]);
ok(isArc(a, 0, 0, 10) && near(a.a1, 0) && near(a.a2, Math.PI / 2), 'Center, Start, End (unchanged behaviour)');
a = run(api, 'CSA', [P(0, 0), P(10, 0), 270]);
ok(isArc(a, 0, 0, 10) && near(span(a), 3 * Math.PI / 2), 'Center, Start, Angle 270');
a = run(api, 'CSL', [P(0, 0), P(10, 0), 20]);
ok(isArc(a, 0, 0, 10) && near(span(a), Math.PI), 'Center, Start, Length = diameter gives a half circle');
a = run(api, undefined, [K('Center'), P(0, 0), P(10, 0), K('chord Length'), 10]);
ok(isArc(a, 0, 0, 10) && near(span(a), Math.PI / 3), 'ARC → Center → start → chord Length 10 gives 60°');

// Continue: tangent from the end of the last line or arc
api.add({ type: 'line', x1: -10, y1: 0, x2: 0, y2: 0 });
a = run(api, 'CONT', [P(10, 10)]);
ok(isArc(a, 0, 10, 10) && joins(a, P(0, 0), P(10, 10)), 'Continue from a line: tangent to it at its end');
const b = run(api, 'CONT', [P(20, 0)]);
// the first arc ends at (10,10) heading straight up; carrying on up and round to (20,0) is 270° clockwise about (20,10)
ok(isArc(b, 20, 10, 10) && joins(b, P(10, 10), P(20, 0)) && near(span(b), 3 * Math.PI / 2) && same(mid(b), P(20 + 10 * Math.SQRT1_2, 10 + 10 * Math.SQRT1_2)), 'Continue from the arc just drawn: tangent at its end (direction of travel kept)');
// Enter at the first prompt continues, as in AutoCAD
const gen = Commands.defs.ARC[0](api);
const first = gen.next().value;
ok(first.options.includes('Continue') && first.default && first.default.option === 'Continue', 'first prompt offers Continue, and Enter means Continue');
const none = makeApi();
const g2 = Commands.defs.ARC[0](none).next().value;
ok(!g2.options.includes('Continue'), 'without a line or arc there is nothing to continue');
run(none, 'CONT', []);
ok(/Draw a line or an arc first/.test(none.logs.pop()), 'ARC:CONT without a line or arc explains why');

console.log(`arc-types: ${pass} checks passed`);
