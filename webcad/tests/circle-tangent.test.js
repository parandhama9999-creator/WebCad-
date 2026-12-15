// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* CIRCLE, every AutoCAD way: Center-Radius, Center-Diameter, 2P, 3P, Tan-Tan-Radius and
   Tan-Tan-Tan (tangent to lines, circles, arcs and polyline segments; the solution nearest
   the picked points is drawn, as in AutoCAD).
   Run with: node webcad/tests/circle-tangent.test.js */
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
const pick = (id, x, y) => ({ id, pt: P(x, y) });

function run(preset, init, answers) {
  const ents = init.map((e) => ({ ...e })), logs = [], prompts = [];
  let previews = 0;
  const api = {
    S: {}, preview: null,
    visibleEntities: () => ents,
    get: (id) => { const e = ents.find((x) => x.id === id); return e ? JSON.parse(JSON.stringify(e)) : null; },
    pickAt: (p) => (ents.find((e) => Ent.hitDist(e, p) < 0.5) || {}).id,
    add: (e) => { ents.push({ ...e, id: 900 + ents.length }); return e; },
    log: (m) => logs.push(m),
  };
  const gen = Commands.defs.CIRCLE[0](api, preset);
  let r = gen.next(), i = 0;
  while (!r.done) {
    prompts.push(r.value.prompt);
    if (typeof api.preview === 'function') previews += api.preview(answers[i] && answers[i].pt ? answers[i].pt : P(0, 0)).length;
    assert.ok(i < answers.length, `CIRCLE:${preset}: unexpected prompt "${r.value.prompt}"`);
    r = gen.next(answers[i++]);
  }
  return { ents, logs, prompts, previews, made: ents.filter((e) => e.id >= 900), api };
}
const circ = (h) => h.made.find((e) => e.type === 'circle');
const L = (id, x1, y1, x2, y2) => ({ id, type: 'line', x1, y1, x2, y2 });
const C = (id, cx, cy, r) => ({ id, type: 'circle', cx, cy, r });
// the circle really touches the object
const touchesLine = (c, l) => { const a = P(l.x1, l.y1), b = P(l.x2, l.y2), L0 = G.dist(a, b); return near(Math.abs(((b.x - a.x) * (a.y - c.cy) - (a.x - c.cx) * (b.y - a.y)) / L0), c.r, 1e-6); };
const touchesCirc = (c, o) => { const d = Math.hypot(c.cx - o.cx, c.cy - o.cy); return near(d, c.r + o.r, 1e-6) || near(d, Math.abs(c.r - o.r), 1e-6); };

/* the existing ways still work */
{
  let h = run(undefined, [], [P(5, 5), 3]);
  ok(near(circ(h).r, 3) && /\[3P\/2P\/Ttr \(tan tan radius\)\/TTT \(tan tan tan\)\]/.test(h.prompts[0]), 'Center, Radius; prompt lists 3P/2P/Ttr/TTT like AutoCAD');
  h = run('D', [], [P(0, 0), 10]);
  ok(near(circ(h).r, 5), 'Center, Diameter');
  h = run('2P', [], [P(0, 0), P(10, 0)]);
  ok(near(circ(h).cx, 5) && near(circ(h).r, 5), '2-Point');
  h = run('3P', [], [P(-5, 0), P(5, 0), P(0, 5)]);
  ok(near(circ(h).cx, 0) && near(circ(h).cy, 0) && near(circ(h).r, 5), '3-Point');
}

/* Tan, Tan, Radius */
{
  // two perpendicular lines: the circle goes in the corner the picks point to
  const lines = [L(1, -50, 0, 50, 0), L(2, 0, -50, 0, 50)];
  let h = run('TTR', lines, [pick(1, 20, 0), pick(2, 0, 20), 5]);
  let c = circ(h);
  ok(near(c.cx, 5) && near(c.cy, 5) && near(c.r, 5), 'TTR two lines: corner circle (5,5) R5');
  h = run('TTR', lines, [pick(1, -20, 0), pick(2, 0, -20), 5]);
  c = circ(h);
  ok(near(c.cx, -5) && near(c.cy, -5), 'TTR two lines: the other corner from the other picks');
  ok(h.prompts.includes('Specify point on object for first tangent of circle') && h.prompts.includes('Specify point on object for second tangent of circle'), 'TTR: AutoCAD prompts');
  // typed option T at the first prompt
  h = run(undefined, lines, [K('Ttr (tan tan radius)'), pick(1, 20, 0), pick(2, 0, -20), 4]);
  c = circ(h);
  ok(near(c.cx, 4) && near(c.cy, -4) && near(c.r, 4), 'TTR from the option at the first prompt');
  // line and circle
  h = run('TTR', [L(1, -50, 0, 50, 0), C(2, 0, 20, 10)], [pick(1, 8, 0), pick(2, 7.07, 12.93), 6]);
  c = circ(h);
  ok(c && touchesLine(c, L(1, -50, 0, 50, 0)) && touchesCirc(c, C(2, 0, 20, 10)) && c.cx > 0 && near(c.cy, 6), 'TTR line + circle: touches both, on the picked side');
  // two circles, outside both
  h = run('TTR', [C(1, -10, 0, 5), C(2, 10, 0, 5)], [pick(1, -10, 5), pick(2, 10, 5), 10]);
  c = circ(h);
  ok(c && touchesCirc(c, C(1, -10, 0, 5)) && touchesCirc(c, C(2, 10, 0, 5)) && c.cy > 0 && near(c.cx, 0), 'TTR two circles: above, touching both');
  // too small: no circle
  h = run('TTR', [C(1, -50, 0, 5), C(2, 50, 0, 5)], [pick(1, -45, 0), pick(2, 45, 0), 2]);
  ok(!circ(h) && h.logs.includes('Circle does not exist.'), 'TTR impossible radius: "Circle does not exist."');
  // arc and polyline segment
  const arc = { id: 1, type: 'arc', cx: 0, cy: 0, r: 20, a1: 0, a2: Math.PI };
  const pl = { id: 2, type: 'pline', closed: false, pts: [P(-40, -5), P(40, -5)] };
  h = run('TTR', [arc, pl], [pick(1, 14.14, 14.14), pick(2, 15, -5), 3]);
  c = circ(h);
  ok(c && near(c.r, 3) && touchesCirc(c, C(0, 0, 0, 20)) && near(c.cy, -2), 'TTR arc + polyline segment');
}

/* Tan, Tan, Tan */
{
  // triangle 3-4-5: incircle radius 1 at (1,1)
  const tri = [L(1, 0, 0, 4, 0), L(2, 0, 0, 0, 3), L(3, 4, 0, 0, 3)];
  const h = run('TTT', tri, [pick(1, 2, 0), pick(2, 0, 1.5), pick(3, 2, 1.5)]);
  const c = circ(h);
  ok(near(c.cx, 1) && near(c.cy, 1) && near(c.r, 1), 'TTT triangle: the inscribed circle (1,1) R1');
  ok(h.prompts.includes('Specify point on object for third tangent of circle') && h.previews > 0, 'TTT: third prompt with a live preview');
  // three circles (Apollonius): the circle outside all three
  const cs = [C(1, 0, 0, 2), C(2, 10, 0, 2), C(3, 5, 8, 2)];
  const h2 = run('TTT', cs, [pick(1, -2, 0), pick(2, 12, 0), pick(3, 5, 10)]);
  const c2 = circ(h2);
  ok(c2 && cs.every((o) => touchesCirc(c2, o)) && c2.r > 6, 'TTT three circles: the enclosing tangent circle from outside picks');
  const h3 = run('TTT', cs, [pick(1, 1.6, 1.2), pick(2, 8.4, 1.2), pick(3, 5, 6)]);
  const c3 = circ(h3);
  ok(c3 && cs.every((o) => touchesCirc(c3, o)) && near(c3.cx, 5) && near(c3.cy, 2.4375) && near(c3.r, 3.5625), 'TTT three circles: the small circle between them from inside picks');
  // two lines and a circle
  const h4 = run('TTT', [L(1, -50, 0, 50, 0), L(2, -50, 20, 50, 20), C(3, 0, 10, 5)], [pick(1, 12, 0), pick(2, 12, 20), pick(3, 5, 10)]);
  const c4 = circ(h4);
  ok(c4 && near(c4.r, 10) && near(c4.cy, 10) && near(c4.cx, 15), 'TTT two parallel lines and a circle: R10 beside the circle');
  // object that is not a line/circle/arc
  const h5 = run('TTT', [{ id: 1, type: 'text', x: 0, y: 0, h: 2, text: 'A' }, ...tri], [pick(1, 0, 0), pick(1, 2, 0), null]);
  ok(h5.logs.includes('Select a line, circle, arc or polyline.') && !circ(h5), 'TTT: text is refused');
}

/* an empty drawing: a clear message instead of a bare "No object found there." */
{
  const h = run('TTR', [], []);
  ok(h.logs.some((m) => /draw two of them first/.test(m)) && !circ(h) && h.prompts.length === 0, 'TTR on an empty drawing: says to draw lines, circles or arcs first, and ends');
  const h2 = run('TTT', [{ id: 1, type: 'text', x: 0, y: 0, h: 2, text: 'A' }], []);
  ok(h2.logs.some((m) => /draw three of them first/.test(m)), 'TTT with only text in the drawing: same message');
  const h3 = run('TTR', [L(1, 0, 0, 9, 0), L(2, 0, 0, 0, 9)], [pick(1, 5, 0), pick(2, 0, 5), 2]);
  ok(h3.logs.some((m) => /Click two lines, circles or arcs/.test(m)) && circ(h3), 'TTR with objects: a hint of what to click, then it works');
}

/* ribbon has all six */
{
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'ui.js'), 'utf8');
  ok(['CIRCLE\'', 'CIRCLE:D', 'CIRCLE:2P', 'CIRCLE:3P', 'CIRCLE:TTR', 'CIRCLE:TTT'].every((k) => src.includes(`X('${k.replace("'", '')}'`)), 'ribbon: all six circle types');
}

console.log(`circle-tangent: ${pass} checks passed`);
