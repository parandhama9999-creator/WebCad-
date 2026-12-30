// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* TRIM / EXTEND on many objects at once, like AutoCAD: press and drag on empty space draws a
   fence path and every object it crosses is trimmed where it crosses; click, move, click gives a
   crossing window; Fence and Crossing can also be typed. A live preview shows what will go.
   Run with: node webcad/tests/trim-fence.test.js */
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
const L = (id, x1, y1, x2, y2) => ({ id, type: 'line', layer: '0', x1, y1, x2, y2 });

function harness(init) {
  let nextId = 1000;
  const ents = init.map((e) => ({ ...e }));
  const api = {
    S: {}, logs: [], prompts: [], highlight: [], drag: null,
    visibleEntities: () => ents,
    get: (id) => { const e = ents.find((x) => x.id === id); return e ? JSON.parse(JSON.stringify(e)) : null; },
    editable: (id) => !(ents.find((x) => x.id === id) || {}).locked,
    pickAt: (p) => (ents.find((e) => Ent.hitDist(e, p) < 0.5) || {}).id || null,
    remove: (id) => { const i = ents.findIndex((e) => e.id === id); if (i >= 0) ents.splice(i, 1); },
    add: (e) => { const n = { ...e, id: nextId++ }; ents.push(n); return n; },
    replace: (id, e) => { const i = ents.findIndex((x) => x.id === id); ents[i] = { ...e, id }; },
    log(m) { this.logs.push(m); },
    dragFence() { return this.drag; },
  };
  return { api, ents };
}
function run(cmd, init, answers, beforeEach) {
  const h = harness(init);
  const gen = Commands.defs[cmd][0](h.api);
  let r = gen.next(), i = 0;
  while (!r.done && i < answers.length) {
    h.api.prompts.push(r.value.prompt);
    if (beforeEach) beforeEach(h, r.value);
    r = gen.next(answers[i++]);
  }
  if (!r.done) gen.return();
  return h;
}
const lines = (h) => h.ents.filter((e) => e.type === 'line');
const span = (e) => [Math.min(e.x1, e.x2), Math.max(e.x1, e.x2)];

// three rails crossing one post at x = 50
const RAILS = () => [L(1, 0, 0, 100, 0), L(2, 0, 10, 100, 10), L(3, 0, 20, 100, 20), L(9, 50, -10, 50, 30)];

/* 1. a dragged fence trims every rail it crosses, on its side of the post */
{
  const h = run('TRIM', RAILS(), [null, { fence: [P(80, -5), P(81, 12), P(80, 25)] }, null]);
  const rails = lines(h).filter((e) => e.y1 === e.y2);
  ok(rails.length === 3 && rails.every((e) => near(span(e)[0], 0) && near(span(e)[1], 50)), 'fence: all three rails trimmed back to the post');
  ok(h.api.logs.includes('3 segments trimmed.'), 'fence: reports how many were trimmed');
  ok(lines(h).some((e) => e.id === 9 && e.y1 === -10 && e.y2 === 30), 'fence: the post it did not cross is untouched');
}

/* 2. a fence crossing one object on both sides cuts both pieces, one after the other */
{
  const h = run('TRIM', [L(1, 0, 0, 100, 0), L(9, 50, -3, 50, 10)], [null, { fence: [P(20, 5), P(20, -5), P(80, -5), P(80, 5)] }, null]);
  ok(lines(h).length === 1 && lines(h)[0].id === 9, 'fence crossing twice: both halves go');
  ok(h.api.logs.includes('2 segments trimmed.'), 'fence crossing twice: counted twice');
}

/* 3. click, move, click: a crossing window trims the part inside it */
{
  const h = run('TRIM', RAILS(), [null, { rect: [P(75, -5), P(95, 25)] }, null]);
  const rails = lines(h).filter((e) => e.y1 === e.y2);
  ok(rails.length === 3 && rails.every((e) => near(span(e)[1], 50)), 'crossing window: the three rails trimmed back to the post');
}
{
  const h = run('TRIM', RAILS(), [null, { rect: [P(5, 15), P(25, 25)] }, null]);
  const r3 = lines(h).find((e) => e.y1 === 20), r1 = lines(h).find((e) => e.y1 === 0);
  ok(near(span(r3)[0], 50) && near(span(r3)[1], 100) && near(span(r1)[0], 0), 'crossing window: only the rail inside the window, on the window side');
}

/* 4. Fence and Crossing typed at the prompt */
{
  const h = run('TRIM', RAILS(), [null, K('Fence'), P(30, -5), P(30, 5), P(32, 25), null, null]);
  const rails = lines(h).filter((e) => e.y1 === e.y2);
  ok(rails.every((e) => near(span(e)[0], 50) && near(span(e)[1], 100)), 'typed Fence: rails trimmed on the left of the post');
  ok(h.api.prompts.includes('Specify first fence point') && h.api.prompts.some((p) => /next fence point or \[Undo\]/.test(p)), 'typed Fence: AutoCAD prompts');
}
{
  const h = run('TRIM', RAILS(), [null, K('Fence'), P(30, -5), P(30, 5), K('Undo'), P(30, 15), null, null]);
  const rails = lines(h).filter((e) => e.y1 === e.y2);
  ok(rails.filter((e) => near(span(e)[0], 50)).length === 2, 'typed Fence: Undo drops the last fence point');
}
{
  const h = run('TRIM', RAILS(), [null, K('Crossing'), P(60, -5), P(99, 15), null]);
  const rails = lines(h).filter((e) => e.y1 === e.y2);
  ok(rails.filter((e) => near(span(e)[1], 50)).length === 2 && lines(h).some((e) => e.y1 === 20 && near(span(e)[1], 100)), 'typed Crossing: the two rails inside trimmed');
  ok(h.api.prompts.includes('Specify first corner') && h.api.prompts.includes('Specify opposite corner'), 'typed Crossing: corner prompts');
}

/* 5. the prompt offers the options and the drag */
{
  const h = run('TRIM', RAILS(), [null, null]);
  ok(/drag across objects or \[Fence\/Crossing\/eRase\/Undo\]/.test(h.api.prompts[1]), 'prompt: "Select object to trim or drag across objects or [Fence/Crossing/eRase/Undo]"');
}

/* 6. live preview while dragging: the pieces that will go are shown in red */
{
  let prev = null;
  run('TRIM', RAILS(), [null, null], (h, rq) => {
    if (rq.type !== 'entity') return;
    h.api.drag = { fence: [P(80, -5), P(80, 25)] };
    prev = h.api.preview(P(0, 0));
    h.api.drag = null;
  });
  ok(prev && prev.length === 3 && prev.every((p) => p._color === '#ff6b6b' && near(Math.min(p.x1, p.x2), 50) && near(Math.max(p.x1, p.x2), 100)), 'preview: the three pieces beyond the post');
}

/* 7. selected cutting edges, circles and arcs, polylines, locked objects */
{
  const h = run('TRIM', [L(1, 0, 0, 100, 0), L(2, 0, 10, 100, 10), L(8, 30, -10, 30, 20), L(9, 70, -10, 70, 20)], [[9], { fence: [P(85, -5), P(85, 15)] }, null]);
  ok(lines(h).filter((e) => e.y1 === e.y2).every((e) => near(span(e)[0], 0) && near(span(e)[1], 70)), 'selected edge: trimmed to the chosen edge, not the nearer one');
}
{
  const h = run('TRIM', [{ id: 1, type: 'circle', layer: '0', cx: 0, cy: 0, r: 10 }, L(9, -20, 0, 20, 0)], [null, { fence: [P(0, 5), P(0, 15)] }, null]);
  const a = h.ents.find((e) => e.type === 'arc');
  ok(a && near(a.r, 10) && near(G.arcSpan(a.a1, a.a2), Math.PI), 'circle: the upper half crossed by the fence goes, the lower arc stays');
}
{
  const box = { id: 1, type: 'pline', layer: '0', closed: true, pts: [P(0, 0), P(40, 0), P(40, 20), P(0, 20)] };
  const h = run('TRIM', [box, L(9, 20, -10, 20, 30)], [null, { fence: [P(30, -5), P(30, 25)] }, null]);
  /* the piece between two crossings goes as one, round its corners, and what stays is still a polyline */
  const left = h.ents.filter((e) => e.id !== 9);
  ok(left.length === 1 && left[0].type === 'pline' && !left[0].closed && JSON.stringify(left[0].pts.map((p) => [p.x, p.y])) === '[[20,20],[0,20],[0,0],[20,0]]', 'rectangle polyline: the right half goes round its corners, the left half stays one polyline');
}
{
  const init = RAILS(); init[1].locked = true;
  const h = run('TRIM', init, [null, { fence: [P(80, -5), P(80, 25)] }, null]);
  ok(lines(h).some((e) => e.id === 2 && e.x2 === 100) && h.api.logs.includes('2 segments trimmed.'), 'locked layer: skipped by the fence');
}
{
  const h = run('TRIM', RAILS(), [null, { fence: [P(200, 0), P(200, 10)] }, null]);
  ok(h.api.logs.includes('Nothing to trim there.') && lines(h).length === 4, 'fence over nothing: nothing changes');
}

/* 8. EXTEND takes a fence and a window too */
{
  const init = [L(1, 0, 0, 60, 0), L(2, 0, 10, 60, 10), L(3, 0, 20, 60, 20), L(9, 100, -10, 100, 30)];
  const h = run('EXTEND', init, [null, { fence: [P(55, -5), P(55, 25)] }, null]);
  ok(lines(h).filter((e) => e.id !== 9).every((e) => near(e.x2, 100)), 'EXTEND fence: all three lines reach the boundary');
  ok(h.api.logs.includes('3 objects extended.'), 'EXTEND fence: reports the count');
  const h2 = run('EXTEND', init, [null, { rect: [P(50, 5), P(58, 25)] }, null]);
  ok(lines(h2).filter((e) => near(e.x2, 100) && e.id !== 9).length === 2, 'EXTEND window: the two lines inside reach the boundary');
  const h3 = run('EXTEND', init, [null, K('Fence'), null, null]);
  ok(h3.api.prompts.length >= 3, 'EXTEND: a cancelled Fence goes back to the prompt');
}

console.log(`trim-fence: ${pass} checks passed`);
