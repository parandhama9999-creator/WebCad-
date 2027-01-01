// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* The picture of the pressed part (real-view.js): the rounded surface goes through the points of the calculation and shows no value that was not calculated.
 * Run with: node webcad/tests/real-view.test.js */
'use strict';
const RV = require('../js/real-view.js'), FT = require('../js/forge-tools.js'), PTF = require('../js/part-to-forge.js');
let fails = 0; const ok = (n, c, s = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${n}${c ? '' : `  ${s}`}`); if (!c) fails++; };
/* a body of our own: nr x nz pieces, 5 planes, a soft hexagon; the value is the height */
const nr = 4, nz = 3, planes = Array.from({ length: 5 }, (_, j) => { const R = 6 / Math.cos((j / 4) * (Math.PI / 6)) ** 0.8, p = [], e = []; for (let k = 0; k <= nz; k++) for (let i = 0; i <= nr; i++) { p.push([(R * i) / nr, (5 * k) / nz]); e.push(k / nz); } return { p, e }; }), body = { nr, nz, planes };
const vol = (parts) => { let v = 0; for (const p of parts) for (let i = 0; i < p.idx.length; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => p.pos.slice(3 * p.idx[i + k], 3 * p.idx[i + k] + 3)); v += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; } return v; };
const all = RV.shape(body, {}, { open: false }), cut = RV.shape(body, {}, { open: true }), flat = (p) => p.pos.every(Number.isFinite) && p.nor.every(Number.isFinite);
ok('closed and cut: every number is a number', flat(all.skin) && flat(cut.skin) && flat(cut.cut));
const R = [], H = []; for (let i = 0; i < all.skin.pos.length; i += 3) { R.push(Math.hypot(all.skin.pos[i], all.skin.pos[i + 1])); H.push(all.skin.pos[i + 2]); }
ok('not wider, not higher than calculated', Math.abs(Math.max(...R) - planes[4].p[nr][0]) < 1e-6 && Math.max(...H) === 5 && Math.min(...H) === 0, `${Math.max(...R)}`);
{ let s = 0, n = 4000; for (let i = 0; i < n; i++) { const t = ((i + 0.5) / n) * 4, j = Math.floor(t), r = planes[j].p[nr][0] * (j + 1 - t) + planes[j + 1].p[nr][0] * (t - j); s += (r * r) / 2 / n; } const want = s * 2 * Math.PI * 5, v = vol([all.skin]); ok('the surface is shut, points outwards, holds the metal', v > 0 && Math.abs(v / want - 1) < 0.01, `${v} ${want}`); }
ok('a quarter is away when it is cut', Math.abs(vol([cut.skin]) / vol([all.skin]) - 0.75) < 0.01);
{ const at = (i) => cut.skin.pos.slice(3 * i, 3 * i + 3); let n = 0; for (let i = 0; i < cut.skin.pos.length / 3; i++) { const [x, y] = at(i); if (x > 1e-6 && y > 1e-6) n++; } ok('nothing stands in the open quarter', n === 0, n); }
for (const [n, p] of [['skin', all.skin], ['cut', cut.cut]]) { const v = RV.values(body, p, 'e'); ok(`${n}: the value belongs to its place`, v.length === p.pos.length / 3 && v.every((x, i) => Math.abs(x - p.pos[3 * i + 2] / 5) < 1e-9)); }
ok('normals have the length one', (() => { for (let i = 0; i < all.skin.nor.length; i += 3) if (Math.abs(Math.hypot(...all.skin.nor.slice(i, i + 3)) - 1) > 1e-6) return false; return true; })());
/* an own part: flange screw, sizes of the shank as planned */
const res = PTF.optimizeForging({ matKey: '10B21', headShape: 'hex', headD: 13, headH: 7, flangeD: 18, flangeH: 1.3, flangeConeDeg: 20, thread: 'M8', shankL: 30, maxPressKN: 1000, friction: 0.08 }), job = FT.headJob(res);
ok('the whole shank stands under the head', !job.why && Math.abs(job.under.reduce((s, q) => s + q.l, 0) - 30) < 0.01 && Math.abs(job.under[0].d - res.part.shankD) < 0.01, JSON.stringify(job.why || job.under));
{ const low = Math.min(...RV.shape(body, job, { open: true, below: job.under }).stem.pos.filter((_, i) => i % 3 === 2)); ok('and is drawn in its length', Math.abs(low + 30) < 0.01, low); }
/* the tools as the calculation has them: at the end of the blow the punch stands its gap above the die */
{ const fin = job.blows.find((b) => b.kind === 'finish'), high = FT.outlines(fin).depth + fin.gap + 9, b0 = { ...body, planes: body.planes.map((q) => ({ ...q, p: q.p.map(([r, z]) => [r, (z / 5) * high]) })) }, sim = { runs: [{ station: fin.station, kind: 'finish', name: 'Finish blow', stroke: 9, reached: 1, frames: [{ body: b0, way: 0 }, { body: b0, way: 9 }] }] }, f = { blow: 0, kind: 'finish', way: 9, body: b0 }, T = RV.toolLines(sim, job, f), l = T.punch(0), face = Math.min(...l.map((q) => q[1]));
  ok('punch and die stand where they stood in the calculation', Math.abs(face - fin.gap) < 1e-6 && T.foot < -30 && T.die().some((q) => q[1] === 0), `${face} ${fin.gap} ${T.foot}`); const t = RV.toolShape(T.punch); ok('the tool is a shape with two cut faces', flat(t.skin) && t.cut.length === 2); }
/* a head wider than the pocket is touched at its side first: the place of the punch comes from the stroke, not from the top of the head */
ok('a wide head: the punch ends at its gap', (() => { const run = { gap: 0.6, stroke: 11, frames: [{ body: { planes: [{ p: [[0, 9], [14, 9]] }] } }] }; return Math.abs(FT.rimOf(run, { depth: 4 }, 11) - 0.6) < 1e-9 && Math.abs(FT.rimOf(run, { depth: 4 }, 0) - 11.6) < 1e-9 && FT.rimOf({ frames: run.frames }, { depth: 4 }, 2) === 3; })());
ok('without WebGL the caller is told so', RV.paint({}, {}, {}) === false);
console.log(fails ? `${fails} failed` : 'All passed'); process.exit(fails ? 1 : 0);
