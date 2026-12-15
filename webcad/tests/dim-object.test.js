// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Dimension commands like AutoCAD. DIMLINEAR / DIMALIGNED: at "Specify first extension line origin or <select object>"
   Enter asks for the object to dimension; the dimension is horizontal or vertical following the
   mouse (above / below = horizontal, left / right = vertical). Horizontal / Vertical / Rotated / Text
   options. Run with: node webcad/tests/dim-object.test.js */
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
const ENTER = K('select');
const pick = (id, x, y) => ({ id, pt: P(x, y) });

function run(cmd, init, answers) {
  const ents = init.map((e) => ({ ...e })), logs = [], prompts = [];
  let prev = [];
  const api = {
    S: { dimStyle: 'Standard' }, preview: null, highlight: [],
    get: (id) => { const e = ents.find((x) => x.id === id); return e ? JSON.parse(JSON.stringify(e)) : null; },
    add: (e) => { const n = { ...e, id: 900 + ents.length }; ents.push(n); return n; },
    remove: (id) => { const i = ents.findIndex((x) => x.id === id); if (i >= 0) ents.splice(i, 1); },
    allEntities: () => ents,
    log: (m) => logs.push(m),
  };
  const gen = Commands.defs[cmd][0](api);
  let r = gen.next(), i = 0;
  while (!r.done) {
    prompts.push(r.value.prompt);
    assert.ok(i < answers.length, `${cmd}: unexpected prompt "${r.value.prompt}"`);
    const ans = answers[i];
    // the live preview follows the mouse: check it for the point being given
    if (typeof api.preview === 'function' && ans && typeof ans.x === 'number') prev = api.preview(ans);
    r = gen.next(ans); i++;
  }
  assert.strictEqual(i, answers.length, `${cmd}: ${answers.length - i} answers left over`);
  return { dims: ents.filter((e) => e.type === 'dim'), added: ents.filter((e) => e.id >= 900), logs, prompts, prev };
}
const L = (id, x1, y1, x2, y2) => ({ id, type: 'line', x1, y1, x2, y2 });

/* the prompt, and Enter asks for an object */
{
  const h = run('DIMLINEAR', [L(1, 0, 0, 40, 10)], [ENTER, pick(1, 20, 5), P(20, 25)]);
  ok(h.prompts[0] === 'Specify first extension line origin or <select object>', 'first prompt: "Specify first extension line origin or <select object>"');
  ok(h.prompts[1] === 'Select object to dimension', 'Enter: "Select object to dimension"');
  ok(/^Specify dimension line location or \[Text\/Horizontal\/Vertical\/Rotated\]$/.test(h.prompts[2]), 'then the dimension line location with the AutoCAD options');
  const d = h.dims[0];
  ok(d && near(d.x1, 0) && near(d.y1, 0) && near(d.x2, 40) && near(d.y2, 10), 'the line\'s end points become the extension line origins');
}

/* the direction of the mouse decides horizontal or vertical */
{
  const lines = [L(1, 0, 0, 40, 10)];
  const above = run('DIMLINEAR', lines, [ENTER, pick(1, 20, 5), P(20, 30)]).dims[0];
  const below = run('DIMLINEAR', lines, [ENTER, pick(1, 20, 5), P(20, -20)]).dims[0];
  const right = run('DIMLINEAR', lines, [ENTER, pick(1, 20, 5), P(70, 5)]).dims[0];
  const left = run('DIMLINEAR', lines, [ENTER, pick(1, 20, 5), P(-30, 5)]).dims[0];
  ok(above.rot === 0 && below.rot === 0, 'mouse above or below the object: horizontal dimension (40)');
  ok(near(right.rot, Math.PI / 2) && near(left.rot, Math.PI / 2), 'mouse to the right or left: vertical dimension (10)');
  ok(near(above.ox, 20) && near(above.oy, 30), 'the dimension line is placed at the mouse');
  const h = run('DIMLINEAR', lines, [ENTER, pick(1, 20, 5), P(20, 30)]);
  ok(h.prev.length === 1 && h.prev[0].type === 'dim' && h.prev[0].rot === 0, 'live preview follows the mouse');
}

/* arcs, circles, polylines */
{
  const arc = { id: 1, type: 'arc', cx: 0, cy: 0, r: 10, a1: 0, a2: Math.PI / 2 };
  const d = run('DIMLINEAR', [arc], [ENTER, pick(1, 7.07, 7.07), P(15, 15)]).dims[0];
  ok(near(d.x1, 10) && near(d.y1, 0) && near(d.x2, 0) && near(d.y2, 10), 'arc: its two end points');
  const circle = { id: 1, type: 'circle', cx: 5, cy: 5, r: 10 };
  const c = run('DIMLINEAR', [circle], [ENTER, pick(1, 15, 5), P(5, 30)]).dims[0];
  ok(near(c.x1, 15) && near(c.y1, 5) && near(c.x2, -5) && near(c.y2, 5) && c.rot === 0, 'circle: the diameter through the picked point, horizontal dimension 20');
  const c2 = run('DIMLINEAR', [circle], [ENTER, pick(1, 5, 15), P(40, 5)]).dims[0];
  ok(near(c2.x1, 5) && near(c2.y1, 15) && near(c2.x2, 5) && near(c2.y2, -5) && near(c2.rot, Math.PI / 2), 'circle picked at the top: vertical diameter');
  const pl = { id: 1, type: 'pline', closed: false, pts: [P(0, 0), P(30, 0), P(30, 20), P(0, 20)] };
  const p = run('DIMLINEAR', [pl], [ENTER, pick(1, 30, 12), P(50, 12)]).dims[0];
  ok(near(p.x1, 30) && near(p.y1, 0) && near(p.x2, 30) && near(p.y2, 20) && near(p.rot, Math.PI / 2), 'polyline: only the picked segment');
}

/* something that cannot be dimensioned asks again */
{
  const h = run('DIMLINEAR', [{ id: 5, type: 'text', x: 0, y: 0, h: 2, text: 'A' }, L(1, 0, 0, 10, 0)], [ENTER, pick(5, 0, 0), pick(1, 5, 0), P(5, 8)]);
  ok(h.logs.includes('Select a line, arc, circle or polyline.') && h.dims.length === 1, 'text is refused with a message and the object prompt comes back');
}

/* options */
{
  const lines = [L(1, 0, 0, 40, 10)];
  const hz = run('DIMLINEAR', lines, [ENTER, pick(1, 20, 5), K('Horizontal'), P(80, 5)]).dims[0];
  ok(hz.rot === 0, 'Horizontal forces a horizontal dimension even with the mouse beside');
  const vt = run('DIMLINEAR', lines, [ENTER, pick(1, 20, 5), K('Vertical'), P(20, 30)]).dims[0];
  ok(near(vt.rot, Math.PI / 2), 'Vertical forces a vertical dimension even with the mouse above');
  const ro = run('DIMLINEAR', lines, [ENTER, pick(1, 20, 5), K('Rotated'), 30, P(20, 30)]);
  ok(near(ro.dims[0].rot, 30 * Math.PI / 180) && ro.prompts.includes('Specify angle of dimension line <0>'), 'Rotated asks for an angle');
  const tx = run('DIMLINEAR', lines, [ENTER, pick(1, 20, 5), K('Text'), 'L=<>', P(20, 30)]);
  ok(tx.dims[0].text === 'L=<>', 'Text sets the text override (<> = the measured value)');
  const tn = run('DIMLINEAR', lines, [ENTER, pick(1, 20, 5), K('Text'), null, P(20, 30)]);
  ok(tn.dims[0].text === undefined, 'Text with Enter keeps the measured value');
}

/* the two-point way still works, and DIMALIGNED takes Enter too */
{
  const h = run('DIMLINEAR', [], [P(0, 0), P(40, 10), P(20, 25)]);
  ok(h.dims.length === 1 && near(h.dims[0].x2, 40) && h.dims[0].rot === 0 && h.prompts[1] === 'Specify second extension line origin', 'two clicks: unchanged');
  const al = run('DIMALIGNED', [L(1, 0, 0, 30, 40)], [ENTER, pick(1, 15, 20), P(40, 10)]);
  ok(al.dims[0].rot === null && near(al.dims[0].x2, 30) && /\[Text\]$/.test(al.prompts[2]), 'DIMALIGNED: Enter picks the object too; aligned with it (no Horizontal / Vertical)');
  const bad = run('DIMLINEAR', [], [P(0, 0), P(0, 0)]);
  ok(bad.dims.length === 0, 'identical points: nothing');
}

/* ---------------- DIMANGULAR: arc, circle, line or <specify vertex> ---------------- */
const VERTEX = K('vertex');
const kind = (h) => h.added.find((e) => e.type === 'dim');
{
  let h = run('DIMANGULAR', [], [VERTEX, P(0, 0), P(10, 0), P(0, 10), P(7, 7)]);
  let d = kind(h);
  ok(h.prompts[0] === 'Select arc, circle, line or <specify vertex>', 'DIMANGULAR: "Select arc, circle, line or <specify vertex>"');
  ok(d.kind === 'ang' && near(d.vx, 0) && near(d.x1, 10) && near(d.y2, 10) && h.prompts.slice(1, 4).join('|') === 'Specify angle vertex|Specify first angle endpoint|Specify second angle endpoint', 'Enter: vertex, first end point, second end point');
  h = run('DIMANGULAR', [{ id: 1, type: 'circle', cx: 0, cy: 0, r: 10 }], [pick(1, 10, 0), P(0, 25), P(8, 8)]);
  d = kind(h);
  ok(d.kind === 'ang' && near(d.x1, 10) && near(d.y1, 0) && near(d.x2, 0) && near(d.y2, 10) && h.prompts[1] === 'Specify second angle endpoint', 'circle: the pick is the first end point, the mouse gives the second (on the circle)');
  h = run('DIMANGULAR', [L(1, -20, 0, 20, 0), L(2, 0, -20, 0, 20)], [pick(1, 8, 0), pick(2, 0, 8), P(6, 6)]);
  d = kind(h);
  ok(near(d.vx, 0) && near(d.vy, 0) && near(d.x1, 8) && near(d.y2, 8), 'two lines: the angle between them at their crossing');
  h = run('DIMANGULAR', [{ id: 1, type: 'arc', cx: 0, cy: 0, r: 10, a1: 0, a2: Math.PI / 2 }], [pick(1, 7, 7), P(9, 9)]);
  d = kind(h);
  ok(near(d.x1, 10) && near(d.y2, 10), 'arc: its own angle');
  h = run('DIMANGULAR', [{ id: 1, type: 'text', x: 0, y: 0, h: 2, text: 'A' }], [pick(1, 0, 0)]);
  ok(h.logs.includes('Select an arc, a circle or a line.') && !kind(h), 'text is refused');
  h = run('DIMANGULAR', [{ id: 1, type: 'pline', closed: false, pts: [P(-20, 0), P(20, 0)] }, L(2, 0, -20, 0, 20)], [pick(1, 8, 0), pick(2, 0, 8), P(6, 6)]);
  ok(kind(h) && near(kind(h).x1, 8), 'a polyline segment counts as a line');
}

/* ---------------- DIMARC: arc or polyline arc segment ---------------- */
{
  const pl = { id: 1, type: 'pline', closed: false, pts: [P(30, 0), P(10, 0), P(0, 10)], bulges: [0, Math.tan(Math.PI / 8), 0] };
  let h = run('DIMARC', [pl], [pick(1, 7.07, 7.07), P(15, 15)]);
  ok(h.prompts[0] === 'Select arc or polyline arc segment' && kind(h) && kind(h).kind === 'arcl' && near(kind(h).r, 10) && near(kind(h).cx, 0), 'arc segment of a polyline is dimensioned');
  h = run('DIMARC', [pl], [pick(1, 20, 0)]);
  ok(h.logs.includes('Select an arc or an arc segment of a polyline.') && !kind(h), 'a straight segment is refused');
}

/* ---------------- DIMBASELINE / DIMCONTINUE: [Undo/Select] <Select> ---------------- */
{
  const D = (id, x1, x2, oy) => ({ id, type: 'dim', x1, y1: 0, x2, y2: 0, ox: (x1 + x2) / 2, oy, rot: 0 });
  const PR = 'Specify a second extension line origin or [Undo/Select] <Select>';
  let h = run('DIMBASELINE', [D(1, 0, 10, 10)], [P(20, 0), P(35, 0), null]);
  const [a, b] = h.added;
  ok(h.prompts[0] === PR && a && b && near(a.x1, 0) && near(a.x2, 20) && near(b.x1, 0) && near(b.x2, 35) && b.oy > a.oy && a.oy > 10, 'baseline: all from the first extension line, each one further out');
  h = run('DIMCONTINUE', [D(1, 0, 10, 10)], [P(20, 0), P(35, 0), null]);
  ok(near(h.added[0].x1, 10) && near(h.added[0].x2, 20) && near(h.added[1].x1, 20) && near(h.added[1].x2, 35) && near(h.added[1].oy, 10), 'continue: each starts where the last one ended, on the same line');
  // Enter (= Select) picks another base dimension; the extension line nearest the pick is the start
  h = run('DIMBASELINE', [D(1, 0, 10, 10), D(2, 0, 30, 20)], [K('Select'), pick(1, 9, 3), P(50, 0), K('Select'), null]);
  ok(h.prompts[1] === 'Select base dimension' && near(h.added[0].x1, 10) && near(h.added[0].x2, 50), 'Enter / Select: "Select base dimension"; the chain starts at the extension line nearest the pick');
  h = run('DIMCONTINUE', [D(1, 0, 10, 10), D(2, 0, 30, 20)], [K('Select'), pick(1, 1, 3), P(-5, 0), null]);
  ok(h.prompts[1] === 'Select continued dimension' && near(h.added[0].x1, 0) && near(h.added[0].x2, -5), 'continue: "Select continued dimension"; picking near the first end continues from there');
  // a dimension that is not linear is refused
  h = run('DIMBASELINE', [D(1, 0, 10, 10), { id: 3, type: 'dim', kind: 'rad', x1: 0, y1: 0, r: 5 }], [K('Select'), pick(3, 0, 0), pick(1, 9, 3), P(20, 0), null]);
  ok(h.logs.includes('Select a linear or aligned dimension.') && h.added.length === 1, 'a radius dimension is refused, then the prompt comes back');
  // Undo
  h = run('DIMBASELINE', [D(1, 0, 10, 10)], [P(20, 0), P(35, 0), K('Undo'), null]);
  ok(h.added.length === 1 && near(h.added[0].x2, 20), 'Undo takes the last dimension back');
  h = run('DIMBASELINE', [D(1, 0, 10, 10)], [K('Undo'), null]);
  ok(h.logs.includes('Nothing to undo.'), 'Undo with nothing done says so');
  h = run('DIMBASELINE', [], [null]);
  ok(h.prompts[0] === 'Select base dimension', 'no dimension in the drawing: asks for the base dimension');
}

console.log(`dim-object: ${pass} checks passed`);
