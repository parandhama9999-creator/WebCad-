// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* A tool on a spring in Tet 3D (tet-press.js): a sliding cone punch whose sleeve stays shut or opens, and a floating die that comes down until forces balance.
 * Run with: node webcad/tests/tet-slide.test.js */
'use strict';
const path = require('path'), T = require(path.join(__dirname, '..', 'js', 'tet-press.js'));
let fails = 0; const ok = (n, c, d = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${n}${d ? `  (${d})` : ''}`); if (!c) fails++; };
/* solid of revolution from its outline [r, z], counter-clockwise in the plane r, z */
function rot(line, n = 48) {
  const v = [], id = line.map(([r, z]) => { if (r < 1e-9) { v.push(0, 0, z); return [v.length / 3 - 1]; } const s = v.length / 3; for (let j = 0; j < n; j++) v.push(r * Math.cos((2 * Math.PI * j) / n), r * Math.sin((2 * Math.PI * j) / n), z); return Array.from({ length: n }, (_, j) => s + j); }), at = (k, j) => id[k][id[k].length === 1 ? 0 : j % n], t = [];
  for (let k = 0; k < line.length; k++) { const q = (k + 1) % line.length; for (let j = 0; j < n; j++) { const a = at(k, j), b = at(k, j + 1), c = at(q, j + 1), d = at(q, j); for (const q3 of [[a, b, c], [a, c, d]]) if (new Set(q3).size === 3) t.push(...q3); } } return { v, t };
}
const base = { matKey: 'C1018', friction: 0.08, tools: null, nodes: 450 }, kN = (x) => `${x.toFixed(2)} kN`;
const pin = rot([[0, 16.01], [2.26, 16.01], [2.26, 40], [0, 40]]), die = rot([[0, -8], [13, -8], [13, 0], [0, 0]]), sleeve = (z) => rot([[3.8, z], [10, z], [10, z + 26], [2.28, z + 26], [2.28, z + 9]]), fixed = rot([[0, -8], [13, -8], [13, 0], [10, 0], [10, 26], [2.28, 26], [2.28, 9], [3.8, 0], [0, 0]]), wire = { shape: 'cylinder', lx: 4.5, lz: 16 };
const cone = (preloadN, rateNmm) => T.press({ ...base, billet: wire, punch: pin, die, stroke: 5, slide: { mesh: sleeve(2), push: 'down', preloadN, rateNmm } }), says = async (spec) => { try { await T.press({ ...base, ...spec }); return ''; } catch (e) { return e.message; } };
(async () => {
  ok('no preload: asked for', /preload in N/.test(await says({ billet: wire, punch: pin, die, stroke: 5, slide: { mesh: sleeve(2), push: 'down' } })));
  ok('a sleeve without the punch inside: asked for', /needs the solid of the punch/.test(await says({ billet: wire, die, stroke: 5, slide: { mesh: sleeve(2), push: 'down', preloadN: 900 } })));
  const held = await T.press({ ...base, billet: wire, punch: pin, die: fixed, stroke: 5 }), strong = await cone(2500, 80), weak = await cone(150, 8), s = strong.slide, w = weak.slide, end = s.curve[s.curve.length - 1], low = w.curve[w.curve.length - 1];
  ok('all three go to the end', [held, strong, weak].every((r) => r.reached > 0.9999), [held, strong, weak].map((r) => r.why).join('|'));
  ok('a strong spring keeps the sleeve on the die', s.closed && s.opened < 0.005, `${s.opened} mm`);
  ok('its force is preload + rate x travel', Math.abs(end[2] * 1000 - (2500 + 80 * (5 - end[1]))) < 5, kN(end[2]));
  ok('the press gives the load of the closed tool plus the spring', Math.abs(strong.endKN - end[2] - held.endKN) < 0.08 * held.endKN, `${kN(strong.endKN)} = ${kN(held.endKN)} + ${kN(end[2])}`);
  ok('a weak spring lets it open', w.opened > 0.05, `${w.opened.toFixed(2)} mm`);
  ok('and then the metal pushes as hard as the spring', Math.abs(low[2] - low[3]) < 0.02, `${kN(low[2])}, ${kN(low[3])}`);
  ok('no metal lost', [held, strong, weak].every((r) => Math.abs(r.volumeOff) < 0.005));
  const ring = rot([[5.52, 4], [14, 4], [14, 21], [6.5, 21]]), up = await T.press({ ...base, nodes: 350, matKey: 'Al6061', billet: { shape: 'cylinder', lx: 11, lz: 25 }, stroke: 3, slide: { mesh: ring, push: 'up', preloadN: 800, rateNmm: 150, travel: 3.5 } }).catch((e) => ({ err: e.message })), u = up.slide, q = u && u.curve[u.curve.length - 1];
  ok('a floating die comes down with the metal', u && !u.down && q[1] > 0.05 && q[1] < 3.51, up.err || `${q[1].toFixed(2)} mm`);
  ok('until spring and metal are in balance', u && (u.block || Math.abs(q[2] - q[3]) < 0.03), u ? `${kN(q[2])}, ${kN(q[3])} ${u.block}` : '');
  console.log(fails ? `${fails} FAILED` : 'tet-slide: all passed'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
