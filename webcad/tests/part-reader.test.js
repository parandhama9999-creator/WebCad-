// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* A fastener read from its 3D solid: known parts are built, turned and moved, and their sizes must come back (js/part-reader.js).
 * Run with: node webcad/tests/part-reader.test.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'csg.js'), 'utf8') + '\n;globalThis.__csg = CSG3;', { filename: 'csg.js' });
const C = globalThis.__csg, R = require('../js/part-reader.js');
let bad = 0; const ok = (n, v, more = '') => { console.log(`${v ? 'PASS' : 'FAIL'} ${n}${v ? '' : `  ${more}`}`); if (!v) bad++; }, near = (n, a, b, tol) => ok(`${n}: ${b}`, Math.abs(a - b) <= tol, `read ${a}`);
const TAU = 2 * Math.PI, poly = (af, n, turn = 0) => Array.from({ length: n }, (_, i) => [af / 2 / Math.cos(Math.PI / n) * Math.cos((TAU * i) / n + turn), af / 2 / Math.cos(Math.PI / n) * Math.sin((TAU * i) / n + turn)]);
/* a turned body from its outline [r, z] going up; a polygon prism */
const lathe = (pts, seg = 96) => { const v = [], t = [], N = pts.length; for (const [r, z] of pts) for (let i = 0; i < seg; i++) v.push(r * Math.cos((TAU * i) / seg), r * Math.sin((TAU * i) / seg), z); const lo = v.length / 3; v.push(0, 0, pts[0][1], 0, 0, pts[N - 1][1]); for (let k = 0; k < N - 1; k++) for (let i = 0; i < seg; i++) { const j = (i + 1) % seg, a = k * seg + i, b = k * seg + j, c = a + seg, d = b + seg; t.push(a, b, d, a, d, c); } for (let i = 0; i < seg; i++) { const j = (i + 1) % seg; t.push(lo, j, i, lo + 1, (N - 1) * seg + i, (N - 1) * seg + j); } return { v, t }; };
const prism = (loop, z0, z1) => C.extrude(loop, z0, z1 - z0), join = (a, b) => C.boolean('union', a, b), less = (a, b) => C.boolean('subtract', a, b);
/* turned round x by a, round z by b, moved */
const put = (m, a, b, d) => { const v = []; for (let i = 0; i < m.v.length; i += 3) { const [x, y, z] = [m.v[i], m.v[i + 1], m.v[i + 2]], y1 = y * Math.cos(a) - z * Math.sin(a), z1 = y * Math.sin(a) + z * Math.cos(a); v.push(x * Math.cos(b) - y1 * Math.sin(b) + d[0], x * Math.sin(b) + y1 * Math.cos(b) + d[1], z1 + d[2]); } return { v, t: m.t }; };
module.exports = { C, lathe, prism, join, less, put, poly };
if (require.main !== module) return;

/* 1. flange screw with a hexagon head, cone on the flange, two shank diameters and a point; standing, lying and askew */
{
  const body = lathe([[3.4, 0], [4.2, 0.8], [4.2, 18], [5, 18.6], [5, 30], [10.5, 30], [10.5, 31.6], [7.6, 32.4], [7.6, 32.5]]), screw = join(body, prism(poly(13, 6, 0.3), 32, 39));
  for (const [n, m] of [['standing', screw], ['lying', put(screw, Math.PI / 2, 0.4, [100, -40, 7])], ['askew', put(screw, 0.7, 1.1, [3, 900, 20])]]) {
    const q = R.headed(R.read(m)), p = q.part; ok(`${n}: read as a headed part`, q.ok, q.why); if (!q.ok) continue;
    ok(`${n}: hexagon head`, p.headShape === 'hex'); near(`${n}: across flats`, p.headD, 13, 0.01); near(`${n}: flange`, p.flangeD, 21, 0.02); near(`${n}: flange height`, p.flangeH, 1.6, 0.02); near(`${n}: head height above the flange`, p.headH, 7.4, 0.02); near(`${n}: cone on the flange`, p.flangeConeDeg, 15.4, 0.3);
    near(`${n}: length under the head`, p.shankL, 30, 0.02); ok(`${n}: both diameters of the shank`, JSON.stringify(q.steps.filter((s) => s.d).map((s) => [s.d, +s.l.toFixed(1)])) === '[[10,11.4],[8.4,17.2]]', JSON.stringify(q.steps)); ok(`${n}: nothing left over`, !q.left.length, q.left.join('; ')); near(`${n}: volume explained`, q.miss, 0, 0.003); near(`${n}: head and shank together`, p.headVolMm3 + p.shankVolMm3, C.volume(m), 0.5);
  }
}
/* 2. socket screw: the head points down in the file, a hexagon socket from the top, rounded corner under the head */
{
  const fillet = Array.from({ length: 9 }, (_, i) => { const a = (Math.PI / 2) * (i / 8); return [4 + 0.6 * (1 - Math.cos(a)), 25 - 0.6 + 0.6 * Math.sin(a)]; }), m = less(lathe([[4, 0], ...fillet, [7, 25], [7, 32.4], [6.4, 33]]), prism(poly(6, 6), 29, 40)), q = R.headed(R.read(put(m, Math.PI, 0, [0, 0, 0]))), p = q.part;
  ok('socket screw: read', q.ok, q.why); ok('round head', p.headShape === 'round'); near('head diameter', p.headD, 14, 0.02); near('head height', p.headH, 8, 0.02); near('shank', p.shankD, 8, 0.01); ok('hexagon socket', q.recess && q.recess.kind === 'polygon' && q.recess.n === 6, JSON.stringify(q.recess)); near('socket across flats', q.recess.af, 6, 0.01); near('socket depth', q.recess.depth, 4, 0.01); near('metal missing in the socket', p.recessVolMm3, (Math.sqrt(3) / 2) * 36 * 4, 0.5); ok('nothing left over', !q.left.length, q.left.join('; '));
}
/* 3. countersunk, pan and domed heads, hexagon with chamfered corners */
{
  let q = R.headed(R.read(lathe([[3, 0], [3, 20], [6, 23], [6, 23.4]]))); ok('countersunk head', q.ok && /countersunk head, 90°/.test(q.note.join()), JSON.stringify(q.note) + q.why); near('its diameter', q.part.headD, 12, 0.02); near('its length under the head', q.part.shankL, 20, 0.02);
  const dome = Array.from({ length: 13 }, (_, i) => { const a = (Math.PI / 2) * (i / 12); return [Math.max(0.05, 6 * Math.cos(a)), 15 + 4 * Math.sin(a)]; }); q = R.headed(R.read(lathe([[3.2, 0], [3.2, 15], ...dome]))); ok('domed head of a rivet', q.ok && /domed/.test(q.note.join()), JSON.stringify(q.note) + q.why); near('its diameter', q.part.headD, 12, 0.05); near('volume explained', q.miss, 0, 0.01);
  const cap = lathe([[9, 19.99], [9, 26.5], [6.6, 27.9]]), hex = join(lathe([[4.5, 0], [4.5, 20.5]]), C.boolean('intersect', prism(poly(15, 6), 20, 27.9), cap)); q = R.headed(R.read(hex)); ok('hexagon with chamfered corners', q.ok && q.part.headShape === 'hex', q.why); near('its width', q.part.headD, 15, 0.01); near('its height', q.part.headH, 7.9, 0.02); near('volume explained', q.miss, 0, 0.01);
}
/* 4. what cannot be planned is said */
{
  const twelve = join(lathe([[4, 0], [4, 20.5]]), join(prism(poly(12, 6), 20, 27), prism(poly(12, 6, Math.PI / 6), 20, 27))); let q = R.headed(R.read(twelve)); ok('twelve-point head is planned directly', q.ok && q.part.headShape === 'bihex' && Math.abs(q.part.headD - 12) < 0.1, JSON.stringify([q.part, q.left])); near('volume explained', q.miss, 0, 0.01);
  q = R.headed(R.read(less(lathe([[4, 0], [4, 20], [8, 20], [8, 26]]), C.cylinder ? put(lathe([[1.5, -20], [1.5, 20]], 32), Math.PI / 2, 0, [0, 0, 10]) : null))); ok('a cross hole is named', q.ok && /across/.test(q.left.join()), JSON.stringify(q.left) + q.why);
  q = R.headed(R.read(less(lathe([[4, 0], [4, 20], [8, 20], [8, 26]]), lathe([[2, -1], [2, 30]])))); ok('a hollow part is planned with boreD', q.ok && Math.abs(q.part.boreD - 4) < 0.05 && !q.left.some((l) => /not planned/.test(l)), JSON.stringify(q.part)); const plain = R.headed(R.read(lathe([[4, 0], [4, 30]]))); ok('a plain pin is planned as pin', plain.ok && plain.part.partKind === 'pin' && Math.abs(plain.part.headD - 8) < 0.05, JSON.stringify(plain.part)); const nut = R.headed(R.read(less(prism(poly(13, 6), 0, 6.5), lathe([[3.4, -1], [3.4, 8]])))); ok('a nut is planned with hex & bore', nut.ok && nut.part.partKind === 'nut' && nut.part.headShape === 'hex' && Math.abs(nut.part.boreD - 6.8) < 0.1, JSON.stringify(nut.part));
  const box = R.headed(R.read(prism([[0, 0], [60, 0], [60, 20], [0, 20]], 0, 8))); ok('a plate is refused', !box.ok);
}
/* 5. a modelled thread: its blank diameter comes from its metal */
{
  const P = 1.25, seg = 48, turns = 12, v = [], t = [], rows = turns * 16 + 1; for (let k = 0; k < rows; k++) for (let i = 0; i < seg; i++) { const z = (k / 16) * P, f = (((z / P - i / seg) % 1) + 1) % 1, r = 3.4 + 0.6 * Math.min(1, Math.max(0, 1.4 - 2.8 * Math.abs(f - 0.5) * 1.0)); v.push(r * Math.cos((TAU * i) / seg), r * Math.sin((TAU * i) / seg), z); }
  for (let k = 0; k < rows - 1; k++) for (let i = 0; i < seg; i++) { const j = (i + 1) % seg, a = k * seg + i, b = k * seg + j; t.push(a, b, b + seg, a, b + seg, a + seg); } const L = turns * P, base = v.length / 3; v.push(0, 0, 0); for (let i = 0; i < seg; i++) t.push(base, (i + 1) % seg, i);
  const ring = (r, z) => { const s = v.length / 3; for (let i = 0; i < seg; i++) v.push(r * Math.cos((TAU * i) / seg), r * Math.sin((TAU * i) / seg), z); return s; }, link = (a, b) => { for (let i = 0; i < seg; i++) { const j = (i + 1) % seg; t.push(a + i, a + j, b + j, a + i, b + j, b + i); } }; let s = (rows - 1) * seg; for (const [r, z] of [[4, L + 0.4], [4, L + 8], [8, L + 8], [8, L + 13]]) { const n = ring(r, z); link(s, n); s = n; } const c = v.length / 3; v.push(0, 0, L + 13); for (let i = 0; i < seg; i++) t.push(c, s + i, s + ((i + 1) % seg));
  const m = { v, t }, q = R.headed(R.read(m)); ok('modelled thread is seen', q.ok && !!q.thread, JSON.stringify(q.steps || q.why)); if (q.thread) { const f = (seg / TAU) * Math.sin(TAU / seg), real = Math.sqrt((C.volume(m) - f * Math.PI * (16 * 7.8 + 64 * 5)) / (Math.PI * (L + 0.2))) * 2; near('the rod to roll it from', q.thread.blank, +real.toFixed(3), 0.06); near('its outer diameter', q.thread.d, 8, 0.02); near('its pitch', q.thread.pitch, P, 0.02); ok('right-hand', q.thread.left === false); const down = R.headed(R.read(put(m, Math.PI, 0, [0, 0, 0]))); ok('right-hand with the head down, too', down.thread && down.thread.left === false && Math.abs(down.thread.pitch - P) < 0.02); }
}
{ const big = lathe([[5, 0], ...Array.from({ length: 200 }, (_, i) => [5 + 0.001 * (i % 2), 0.2 + i * 0.2]), [5, 41], [9, 41], [9, 48]], 192), t = Date.now(), q = R.headed(R.read(big)); ok(`${big.t.length / 3} triangles are read quickly`, q.ok && Date.now() - t < 6000, `${Date.now() - t} ms ${q.why}`); }
console.log(bad ? `${bad} FAILED` : 'All part reading checks passed.'); process.exit(bad ? 1 : 0);
