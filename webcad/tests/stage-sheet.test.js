// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* The drawings of a forging plan (js/stage-sheet.js): the sizes in them against the plan and against volumes worked out here, nothing outside its
 * frame, no text on another one. Run with: node webcad/tests/stage-sheet.test.js */
'use strict';
const path = require('path'), at = (f) => require(path.join(__dirname, '..', 'js', f)), PTF = at('part-to-forge.js'), SS = at('stage-sheet.js');
let bad = 0, n = 0; const ok = (name, v, more = '') => { n++; if (!v) { bad++; console.log(`FAIL ${name}  ${more}`); } }, near = (a, b, t) => Math.abs(a - b) <= t, sum = (l, f) => l.reduce((m, q) => m + f(q), 0);
const cyl = (g) => (Math.PI * g.d * g.d * g.l) / 4, PARTS = {
  'hex flange screw': { matKey: 'C1018', headShape: 'hex', headD: 17, headH: 8, flangeD: 24, flangeH: 2.2, flangeConeDeg: 18, thread: 'M10', shankL: 45, threadL: 30, maxPressKN: 2000 },
  'round pin with two steps': { matKey: 'C1010', headD: 19, headH: 6, steps: [{ d: 11, l: 12 }, { d: 9, l: 18 }], maxPressKN: 1500 },
  'long thin head': { matKey: 'C1018', headD: 12, headH: 20, shankD: 6, shankL: 14, maxPressKN: 900 },
  'cap screw with a recess': { matKey: 'SCM435', headD: 15, headH: 9, shankD: 9, shankL: 32, recess: { kind: 'hex', af: 7, depth: 4 }, recessVolMm3: (Math.sqrt(3) / 2) * 49 * 4, maxPressKN: 2000 },
  'small rivet': { matKey: 'Al1100', headD: 5, headH: 1.6, shankD: 2.6, shankL: 7, maxPressKN: 200 },
  'large bolt': { matKey: 'C1035', headShape: 'hex', headD: 41, headH: 17, shankD: 27, shankL: 120, maxPressKN: 9000 },
};
const box = (e) => (e.type === 'text' ? [e.x, e.y, e.x + 0.62 * e.h * e.text.replace(/%%[cd]/g, 'O').length, e.y + e.h] : null);
for (const [name, spec] of Object.entries(PARTS)) {
  const r = PTF.optimizeForging({ name, ...spec }), stages = r.best.stages, sheets = { sequence: SS.sequence(r, { date: '2026-01-31' }), layout: SS.layout(r), details: SS.details(r) };
  /* the metal: turned round, every outline has the volume of its station; the hexagon is shown across its corners */
  for (const s of stages) {
    const q = SS.shape(s, r.part), want = sum(s.segs, cyl); ok(`${name}, ${s.name}: starts and ends on the axis`, near(q.line[0][0], 0, 1e-9) && near(q.line.at(-1)[0], 0, 1e-9) && q.line.at(-1)[1] === 0);
    if (!q.hex && s.kind !== 'recess') ok(`${name}, ${s.name}: volume of the outline`, near(SS.turned(q.line), want, 0.022 * want + 0.02), `${SS.turned(q.line)} for ${want}`); if (q.hex) ok(`${name}, ${s.name}: across the corners`, near(Math.max(...q.head.slice(-3).map((p) => p[0])), r.part.headD / Math.sqrt(3), 1e-6));
    ok(`${name}, ${s.name}: every piece of the shank is there`, (s.segs.length < 2 || q.flat.length >= s.segs.length - 1) && q.flat.every((f) => f.top > f.low));
  }
  /* what is written is what is drawn: the sizes of the part stand in the last station, the wire in the first */
  const E = sheets.sequence.ents, dims = E.filter((e) => e.type === 'dim'), size = (e) => (e.rot ? Math.abs(e.y2 - e.y1) : Math.abs(e.x2 - e.x1)), has = (v) => dims.some((e) => near(size(e), v, 0.0051)); ok(`${name}: wire diameter and length are drawn`, has(r.best.dWire) && has(r.best.lBlank));
  for (const g of r.part.steps) ok(`${name}: shank Ø${g.d} is drawn`, has(g.d)); if (r.part.flangeD > r.part.headD) ok(`${name}: flange is drawn`, has(r.part.flangeD)); ok(`${name}: head is drawn`, has(r.part.headD)); if (r.part.recess) ok(`${name}: recess is drawn`, has(r.part.recess.af) && has(r.part.recess.depth));
  const texts = E.filter((e) => e.type === 'text').map((e) => e.text); ok(`${name}: every station has its name`, stages.every((s) => texts.some((t) => t.startsWith(`STATION ${s.station}: `)))); ok(`${name}: it is called a proposal`, /NOT PROVEN/.test(texts.join(' ')) && !/VERIFIED|OPTIMAL|GUARANTEED/i.test(texts.join(' ')));
  if (r.part.thread) ok(`${name}: thread rolling is a picture of its own`, texts.some((t) => /THREAD ROLLING/.test(t)) && dims.some((e) => /M10/.test(e.text)));
  for (const [sheet, S] of Object.entries(sheets)) {
    const T = JSON.stringify(S.ents); ok(`${name}, ${sheet}: only numbers`, !/null|NaN|undefined/.test(T), (T.match(/.{40}(null|NaN|undefined)/) || [''])[0]); ok(`${name}, ${sheet}: signs are written for the drawing`, !/[Ø°]/.test(T)); ok(`${name}, ${sheet}: known layers`, S.ents.every((e) => e.layer === '0' || SS.LAYERS[e.layer]), [...new Set(S.ents.map((e) => e.layer))].join());
    const [x1, y1, x2, y2] = S.box, all = S.ents.flatMap((e) => (e.type === 'text' ? [[box(e)[0], box(e)[1]], [box(e)[2], box(e)[3]]] : e.pts ? e.pts.map((p) => [p.x, p.y]) : e.type === 'circle' ? [[e.cx - e.r, e.cy - e.r], [e.cx + e.r, e.cy + e.r]] : e.type === 'dim' ? [[e.ox, e.oy], [e.x1, e.y1], [e.x2, e.y2]] : e.type === 'line' ? [[e.x1, e.y1], [e.x2, e.y2]] : e.type === 'table' ? [[e.x, e.y], [e.x + sum(e.cols, (v) => v), e.y - sum(e.rows, (v) => v)]] : [])), out = all.filter(([x, y]) => x < x1 - 1e-6 || x > x2 + 1e-6 || y < y1 - 1e-6 || y > y2 + 1e-6);
    ok(`${name}, ${sheet}: nothing outside its frame`, !out.length, JSON.stringify([S.box, out.slice(0, 3)])); const B = S.ents.map((e) => [e, box(e)]).filter((q) => q[1]), hit = []; for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) { const [a, b] = [B[i][1], B[j][1]], eps = 0.02 * S.k; if (a[0] < b[2] - eps && b[0] < a[2] - eps && a[1] < b[3] - eps && b[1] < a[3] - eps) hit.push([B[i][0].text, B[j][0].text]); } ok(`${name}, ${sheet}: no text on another one`, !hit.length, JSON.stringify(hit.slice(0, 3)));
  }
  const pressed = stages.filter((s) => s.kind !== 'cutoff'), names = sheets.layout.ents.filter((e) => e.type === 'text').map((e) => e.text).join('\n'); ok(`${name}: every pressed station has its tools`, pressed.every((s) => names.includes(`STATION ${s.station}`)), names.slice(0, 300)); ok(`${name}: tools are hatched`, sheets.layout.ents.filter((e) => e.type === 'hatch').length >= pressed.length);
}
/* letters follow the size of the part, lift moves every kind of object */
const k = (v) => SS.letters({ headD: v, flangeD: 0, shankD: v / 2 }); ok('letters of a normal, a small and a large part', k(14) === 1 && k(5) < 0.5 && k(41) > 2, [k(14), k(5), k(41)].join());
{ const r = PTF.optimizeForging(PARTS['hex flange screw']), a = SS.sequence(r).ents, b = SS.sequence(r).ents.map((e) => SS.lift(e, 10)), low = (l) => JSON.stringify(l.map((e) => [e.y, e.y1, e.y2, e.cy, e.oy, e.pts && e.pts.map((p) => p.y)].flat(2).filter((v) => typeof v === 'number'))); const A = JSON.parse(low(a)).flat(), B = JSON.parse(low(b)).flat(); ok('lift', A.length === B.length && A.every((v, i) => near(B[i] - v, 10, 1e-9))); }
/* what is said about the calculation */
{
  const line = (f, stroke = 10) => Array.from({ length: 101 }, (_, i) => [(stroke * i) / 100, f(i / 100)]), run = (kind, station, force, reached = 1) => ({ station, kind, reached, stroke: 10, force, peak: Math.max(...force.map((q) => q[1])) }), s = (kind) => ({ kind, station: 2 });
  ok('not calculated yet', /NOT YET/.test(SS.calcText(s('finish'), null))); ok('stopped early is no load', SS.calcText(s('finish'), { runs: [run('finish', 2, line((t) => 100 * t), 0.6)] }) === 'CALCULATION STOPPED AT 60 %'); ok('stopped near the end: the load at 95 % is known', SS.calcText(s('finish'), { runs: [run('finish', 2, line((t) => 100 * t), 0.98)] }).startsWith('CALCULATION STOPPED AT 98 %, 9') ); ok('extrusion: the load on the way and the highest', SS.calcText(s('extrude'), { runs: [run('extrude', 2, line((t) => (t < 0.2 ? 70 : 50)))] }) === 'CALCULATED ABOUT 50 kN, MOST 70');
  ok('finish blow: before the end and at the end', SS.calcText(s('finish'), { runs: [run('finish', 2, line((t) => 100 * t))] }) === 'CALCULATED 95 kN AT 95 %, END 100'); ok('recess and wire', /NOT CALCULATED/.test(SS.calcText(s('recess'), null)) && SS.calcText(s('cutoff'), null) === '');
}
console.log(bad ? `${bad} of ${n} FAILED` : `stage-sheet: ${n} checks passed`); process.exit(bad ? 1 : 0);
