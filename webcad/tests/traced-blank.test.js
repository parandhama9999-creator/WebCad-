// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* A drawing that is not to scale, in technical lettering with an open 4: every number that is written at a dimension is read, with its tolerance, and none is made up.
 * The sheet is drawn here (fixtures/drawn-picture.js, blank). Run with: node webcad/tests/traced-blank.test.js */
'use strict';
const F = require('../js/figures.js'), T = require('../js/tracer.js'), D = require('./fixtures/drawn-picture.js');
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x && !ok ? '  ' + x : '')); if (!ok) fails++; }, J = JSON.stringify, run = (g) => { for (;;) { const q = g.next(); if (q.done) return q.value; } };
const L = D.blank(), span = (d) => (d.k === 'line' ? Math.hypot(d.p.x - d.q.x, d.p.y - d.q.y) : d.r), text = (d) => (d.read ? d.read.section || `${d.read.sign}${d.read.value}${d.read.tol > 0 ? '±' + d.read.tol : ''}` : '-'), said = [...L.said].sort().join(' ');
for (const [n, dpi, how] of [['300 dpi, clean', 300, null], ['300 dpi, askew, soft and grainy', 300, { turn: 0.4, blur: 0.9, grain: 6, light: 0.15 }], ['200 dpi, askew and grainy', 200, { turn: -0.5, blur: 0.6, grain: 4 }], ['150 dpi, askew and grainy', 150, { turn: 0.3, blur: 0.5, grain: 4 }]]) {
  const pic = D.draw(L, dpi), r = run(T.run(how ? D.spoil(pic, how) : pic)), l = r.out.dims, k = 25.4 / dpi;
  check(`${n}: all eight numbers, with Ø, R, ± and the section`, l.map(text).sort().join(' ') === said, J(l.map(text))); check(`${n}: all clearly read, none doubtful`, l.every((d) => d.read && d.read.clean && d.read.p > 0.75 && !d.doubt), J(l.map((d) => [text(d), d.read && d.read.p, d.doubt])));
  /* the length of the line that belongs to each: the numbers are at the right dimensions */
  const at = { 'Ø432±1': 90, 'Ø94±1': 20, 'Ø246±1': 50, '64±1': 24, '238±1': 70, '174±1': 46, '□18x12': 26, R7: 4 }, off = l.filter((d) => Math.abs(span(d) * k - at[text(d)]) > (text(d) === 'R7' ? (dpi < 200 ? 0.8 : 0.4) : 0.25)); check(`${n}: each at its own line`, !off.length, J(off.map((d) => [text(d), span(d) * k])));
  /* the size from the numbers would be nonsense here, and setting lines to them must not lose any dimension */
  const z = T.result(r.R, T.finish(r.R, { scale: k, step: 'auto', numbers: true })); check(`${n}: worked out again at a size, none is lost`, z.dims.map(text).sort().join(' ') === said, J(z.dims.map(text)));
}
/* a scanner that knows only black and white makes steps of every edge: most is read, and what is read clearly is right */
for (const [n, turn, least] of [['black and white, straight', 0, 8], ['black and white, askew', -0.2, 6], ['black and white, more askew', 0.8, 6]]) {
  const p = turn ? D.spoil(D.draw(L, 300), { turn, blur: 0.5, grain: 3 }) : D.draw(L, 300); p.gray = p.gray.map((g) => (g < 140 ? 20 : 240)); const l = run(T.run(p)).out.dims, good = l.filter((d) => L.said.includes(text(d))), lie = l.filter((d) => d.read && d.read.clean && d.read.p >= 0.85 && !L.said.includes(text(d)));
  check(`${n}: at least ${least} of 8 numbers`, new Set(good.map(text)).size >= least, J(l.map(text))); check(`${n}: no wrong number passes for a clear one`, !lie.length, J(lie.map((d) => [text(d), d.read.p])));
}
/* three weights of line: hatching a little finer than the dimension lines does not make outlines of those */
{ const r = run(T.run(D.spoil(D.draw(L, 300), { grain: 6 }))), big = r.out.dims.find((d) => Math.abs(span(d) * 25.4 / 300 - 90) < 0.3); check('hatching finer than the dimension lines: the long dimension lines stay thin', !!big && r.out.dims.length === 8, J(r.out.dims.map(text))); }
/* figures of a drawing board: two that touch, a speck beside a tolerance */
{ const word = (t, z, gap) => { const dpi = 300, all = L.word(t, z, gap); const w = Math.max(...all.flatMap((e) => [e.a.x, e.b.x])) + z, p = D.draw(all, dpi, w, 3 * z), v = Float32Array.from(p.gray, (g) => 1 - g / 255); return F.read(v, p.w, p.h, z * dpi / 25.4, p.h / 2, true); };
  for (const t of ['448', '38', '96', '754', '1044']) { const r = word(t, 3.6, 0.2); check(`technical lettering ${t}`, r && r.value === +t && r.sure, J(r)); } const s = word('Ø944±1', 3.6, 0.2); check('technical lettering: the bar of the open 4 is no decimal point', s && s.value === 944 && s.sign === 'Ø' && s.tol === 1, J(s)); const q = word('□18x18', 3.6, 0.2); check('technical lettering: a square section', q && q.section === '□18x18' && q.value === 18, J(q)); }
/* a thick ring in section, hatched with long strokes: it gets its bore, in the size that is written, not in the length of the line */
{ const TP = require('../js/trace-part.js'), P3 = require('../js/pdf3d.js'), G = D.blank(true), want = '[[0,95],[110,95],[110,260],[40,260],[40,220],[0,220]]', set = (q) => J(q.map(J).sort()), shape = (m) => m && m.bodies.map((b) => b.map((l) => l.pts.map((p) => [+p.x.toFixed(1), +p.y.toFixed(1)])));
  for (const [n, how] of [['clean', null], ['askew, soft and grainy', { turn: 0.4, blur: 0.8, grain: 6, light: 0.15 }]]) {
    const r = run(T.run(how ? D.spoil(D.draw(G, 300), how) : D.draw(G, 300))), k = r.out.says && r.out.says.k, o = T.result(r.R, T.finish(r.R, { scale: k, step: 'auto', numbers: true })), m = P3.understand(TP.page(o, k)).model, b = shape(m);
    check(`a ring, ${n}: the size comes from the numbers`, k && Math.abs(k / (5 * 25.4 / 300) - 1) < 0.004, J(k)); check(`a ring, ${n}: long strokes right across it are hatching`, o.pieces.filter((s) => s.role === 'hatch').length > 55, o.pieces.filter((s) => s.role === 'hatch').length); check(`a ring, ${n}: outline with the step and the bore Ø190 as written`, b && b.length === 1 && b[0].length === 1 && set(b[0][0]) === set(JSON.parse(want)), J(b)); check(`a ring, ${n}: nothing of the drawing is missing in it`, m && !m.lost.length, J(m && m.lost));
    /* without its hatching it would become a disc: that is noticed, by the diameter, and by the lines of the bore alone */
    const blind = { ...o, pieces: o.pieces.map((s) => (s.role === 'hatch' ? { ...s, role: '' } : s)) }, m2 = P3.understand(TP.page(blind, k)).model; check(`a ring, ${n}: without hatching the missing bore is noticed`, m2 && m2.lost.some((d) => d.text === 'Ø190'), J(m2 && [shape(m2), m2.lost]));
    const mute = { ...blind, dims: blind.dims.filter((d) => !(d.said && d.said.v === 190)) }, m3 = P3.understand(TP.page(mute, k)).model; check(`a ring, ${n}: also where its size was not read`, m3 && m3.lost.some((d) => !d.text && Math.abs(d.v / 150 - 1) < 0.03), J(m3 && [shape(m3), m3.lost]));
  } }
console.log(fails ? `${fails} failed` : 'traced-blank: all passed'); process.exit(fails ? 1 : 0);
