// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* POLYGON like AutoCAD: Inscribed in circle (size across corners), Circumscribed about circle
   (size across flats), Edge; a typed radius keeps the bottom side flat, a click turns the polygon to it;
   "Size across flats/corners" takes the full size (e.g. 16 for an M10 hex nut).
   Run with: node webcad/tests/polygon-modes.test.js */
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
// a number typed at a point prompt arrives as a point marked .typed (direct distance entry)
const typed = (base, d, dir = P(1, 0)) => Object.defineProperty(P(base.x + dir.x * d, base.y + dir.y * d), 'typed', { value: true });

const api = { S: {}, preview: null, ents: [], logs: [], prompts: [], add(e) { this.ents.push(e); return e; }, log(s) { this.logs.push(s); } };
function run(preset, answers) {
  const gen = Commands.defs.POLYGON[0](api, preset);
  let r = gen.next(), i = 0;
  while (!r.done) {
    api.prompts.push(r.value.prompt);
    if (typeof api.preview === 'function') api.preview(P(3, 7)).forEach((e) => Ent.prims(e));
    assert.ok(i < answers.length, `POLYGON:${preset}: unexpected prompt "${r.value.prompt}"`);
    r = gen.next(answers[i++]);
  }
  assert.strictEqual(i, answers.length, `POLYGON:${preset}: ${answers.length - i} answers left over`);
  api.preview = null;
  return api.ents.filter((x) => x.type === 'pline').pop();
}
const C = P(100, 50);
// distance between opposite sides / corners of an even-sided polygon, measured on the result
const centreDist = (pts) => pts.map((p) => Math.hypot(p.x - C.x, p.y - C.y));
const sideMids = (pts) => pts.map((p, i) => { const q = pts[(i + 1) % pts.length]; return P((p.x + q.x) / 2, (p.y + q.y) / 2); });
const across = { corners: (pts) => 2 * Math.max(...centreDist(pts)), flats: (pts) => 2 * Math.min(...sideMids(pts).map((m) => Math.hypot(m.x - C.x, m.y - C.y))) };
const flatBottom = (pts) => { const ys = pts.map((p) => p.y), lo = Math.min(...ys); return pts.filter((p) => near(p.y, lo)).length === 2; };

/* ---- Circumscribed: an M10 hex nut, 16 across flats ---- */
let e = run(undefined, [6, C, K('Circumscribed (across flats)'), K('Size across flats'), typed(C, 16)]);
ok(e.type === 'pline' && e.closed && e.pts.length === 6, 'six-sided closed polyline');
ok(near(across.flats(e.pts), 16), 'Size across flats 16: exactly 16 between opposite sides');
ok(near(across.corners(e.pts), 16 / Math.cos(Math.PI / 6)), 'and 18.475 across corners');
ok(flatBottom(e.pts), 'a typed size keeps the bottom side flat');
ok(/across flats 16\.00, across corners 18\.48/.test(api.logs.pop()), 'the sizes are reported on the command line');
ok(api.prompts.includes('Enter an option [Inscribed (across corners)/Circumscribed (across flats)] <I>'), 'AutoCAD option prompt, Inscribed by default');

/* ---- the same nut by radius: typed 8 (circumscribed remembered) ---- */
e = run(undefined, [6, C, K('Circumscribed (across flats)'), typed(C, 8)]);
ok(near(across.flats(e.pts), 16) && flatBottom(e.pts), 'Circumscribed, radius 8 typed: 16 across flats, bottom side flat');
e = run(undefined, [6, C, null]);
ok(api.ents.filter((x) => x.type === 'pline').pop() === e, 'Esc at the option prompt cancels without a polygon');

/* ---- Inscribed: corners on the circle ---- */
e = run(undefined, [6, C, K('Inscribed (across corners)'), typed(C, 10)]);
ok(near(across.corners(e.pts), 20) && near(across.flats(e.pts), 20 * Math.cos(Math.PI / 6)), 'Inscribed, radius 10: 20 across corners, 17.32 across flats');
ok(flatBottom(e.pts), 'typed radius: bottom side flat');
e = run(undefined, [6, C, K('Inscribed (across corners)'), K('Size across corners'), typed(C, 20)]);
ok(near(across.corners(e.pts), 20), 'Size across corners 20');

/* ---- a click turns the polygon: a corner (inscribed) or the middle of a side (circumscribed) at the point ---- */
const click = P(C.x + 10 * Math.cos(0.3), C.y + 10 * Math.sin(0.3));
e = run('I', [6, C, click]);
ok(e.pts.some((p) => near(p.x, click.x) && near(p.y, click.y)), 'Inscribed, clicked: a corner is at the point');
e = run('C', [6, C, click]);
ok(sideMids(e.pts).some((m) => near(m.x, click.x) && near(m.y, click.y)) && near(across.flats(e.pts), 20), 'Circumscribed, clicked: the middle of a side is at the point (20 across flats)');

/* ---- presets from the ribbon skip the option prompt ---- */
const before = api.prompts.length;
run('C', [8, C, typed(C, 5)]);
ok(!api.prompts.slice(before).some((p) => /Enter an option/.test(p)), 'POLYGON:C asks no option');
ok(near(across.flats(api.ents.filter((x) => x.type === 'pline').pop().pts), 10), 'octagon, 10 across flats');

/* ---- Edge ---- */
e = run(undefined, [4, K('Edge'), P(0, 0), P(10, 0)]);
ok(e.pts.length === 4 && near(e.pts[2].x, 10) && near(e.pts[2].y, 10) && near(e.pts[3].x, 0) && near(e.pts[3].y, 10), 'Edge: a square built on the left of the edge');

/* ---- odd sides ---- */
e = run('C', [5, C, typed(C, 10)]);
ok(near(Math.min(...sideMids(e.pts).map((m) => Math.hypot(m.x - C.x, m.y - C.y))), 10) && flatBottom(e.pts), 'pentagon, circumscribed: every side touches the circle, bottom side flat');

/* ---- center mark at the centre of every polygon (on by default, Mark turns it off, remembered) ---- */
{
  const n0 = api.ents.length;
  const p = run('C', [6, C, typed(C, 8)]);
  const lines = api.ents.slice(n0).filter((x) => x.type === 'line');
  const hor = lines.filter((l) => near(l.y1, C.y) && near(l.y2, C.y)), ver = lines.filter((l) => near(l.x1, C.x) && near(l.x2, C.x));
  ok(lines.length === 6 && hor.length === 3 && ver.length === 3, 'center mark: a short cross and lines on both axes (6 lines)');
  const rv = Math.max(...centreDist(p.pts));
  ok(Math.max(...hor.map((l) => Math.max(l.x1, l.x2))) > C.x + rv && Math.min(...ver.map((l) => Math.min(l.y1, l.y2))) < C.y - rv, 'the mark runs past the corners');
  ok(hor.some((l) => l.x1 < C.x && l.x2 > C.x), 'with the cross at the centre');
  const n1 = api.ents.length;
  run('C', [6, K('Mark'), C, typed(C, 8)]);
  ok(api.ents.length - n1 === 1 && api.S.polyMark === false, 'Mark turns it off: only the polygon');
  const n2 = api.ents.length;
  run('C', [6, C, typed(C, 8)]);
  ok(api.ents.length - n2 === 1, 'off is remembered');
  run('C', [6, K('Mark'), C, typed(C, 8)]);
  ok(api.S.polyMark === true && api.prompts.includes('Specify center of polygon or [Edge/Mark] (center mark on)'), 'Mark turns it back on; the prompt says which');
}

/* ---- the typed mark never reaches the drawing ---- */
ok(!JSON.stringify(api.ents).includes('typed') && Object.keys(typed(C, 1)).join() === 'x,y', 'the typed mark is not enumerable: not saved, not copied');

console.log(`polygon-modes: ${pass} checks passed`);
