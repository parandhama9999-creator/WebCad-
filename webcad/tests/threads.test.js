// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Thread sizes, the shape of the thread and its views from the side. Run with: node webcad/tests/threads.test.js */
'use strict';
const { ThreadStd: S, ThreadDraw: D } = require('../js/threads.js'); let fails = 0; const ok = (n, c, x = '') => { if (!c) { fails++; console.log('FAIL', n, x); } }, near = (a, b, t = 1e-3) => Math.abs(a - b) <= t;
for (const [s, std, d, P] of [['M10', 'Metric', 10, 1.5], ['m8', 'Metric', 8, 1.25], ['M20x1', null, 20, 1], ['1/2-13 UNC', 'UNC', 12.7, 25.4 / 13], ['1/4 UNF', 'UNF', 6.35, 25.4 / 28], ['1/2 BSW', 'BSW', 12.7, 25.4 / 12], ['1 1/4-7', 'UNC', 31.75, 25.4 / 7], ['#10-24', 'UNC', 4.826, 25.4 / 24], ['.5-28', null, 12.7, 25.4 / 28]]) { const t = S.parse(s); ok('parse ' + s, t && near(t.d, d) && near(t.P, P) && (!std || t.std === std), JSON.stringify(t)); }
for (const s of ['', 'abc', 'M', 'M10x0', '1/0']) ok('no size: ' + s, !S.parse(s));
{ const q = S.dims(S.parse('M10')); ok('M10 pitch diameter', near(q.d2, 9.026)); ok('M10 core of the screw', near(q.d3, 8.16)); ok('M10 core of the nut', near(q.D1, 8.376)); ok('M10 drill', near(q.drill, 8.5, 0.05)); }
{ const q = S.dims(S.parse('1/2 BSW')); ok('Whitworth core', near(q.d3, 12.7 - 2 * 0.640327 * 25.4 / 12, 5e-3), q.d3); }
ok('size of a rod', S.nearest('Metric', 12, false).name === 'M12'); ok('size of a drilled hole', S.nearest('Metric', 8.5, true).name === 'M10'); ok('a hole as large as the thread', S.nearest('Metric', 10.4, true) !== null); ok('nothing near', !S.nearest('Metric', 700, false));
for (const t of S.list) for (const inside of [false, true]) {
  const { strips, ro, ri } = S.strips(t, inside), q = S.dims(t); let e = null, len = 0; for (const s of strips) { const a = s.at(0)[0], b = s.at(1)[0]; if (e) { ok(`${t.name} closed`, near(a[0], e[0], 1e-9)); } e = b; len += Math.abs(s.ds); }
  ok(`${t.name} one turn`, near(len, t.P, 1e-9), len); ok(`${t.name} size`, ro > ri && near(ro, t.d / 2, 0.02 * t.P + 1e-9) && near(ri, (inside ? q.D1 : q.d3) / 2, 0.02 * t.P), `${ro} ${ri}`);
}
for (const name of ['M10', '1/2 BSW']) for (const inside of [false, true]) for (const teeth of [false, true]) for (const chamfer of [false, true]) {
  const t = S.parse(name), l = D.side({ t, L: 25, inside, teeth, chamfer }), q = l.flatMap((e) => (e.type === 'line' ? [[e.x1, e.y1], [e.x2, e.y2]] : e.pts.map((p) => [p.x, p.y]))), body = l.filter((e) => e.layer !== 'CENTER').flatMap((e) => (e.type === 'line' ? [[e.x1, e.y1], [e.x2, e.y2]] : e.pts.map((p) => [p.x, p.y])));
  ok('numbers', q.every((p) => p.every(Number.isFinite))); ok(`${name} inside the length and diameter`, body.every(([x, y]) => x > -1e-6 && x < 25 + 1e-6 && Math.abs(y) < t.d / 2 + 0.02 * t.P), JSON.stringify([name, inside, teeth])); ok('centre line', l.some((e) => e.layer === 'CENTER')); ok('thin lines', l.some((e) => e.layer === 'THREAD'));
}
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
