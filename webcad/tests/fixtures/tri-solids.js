// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Closed triangle solids for the tests of the 3D pressing: turned bodies, prisms, turned and shifted copies. All sizes are invented. */
'use strict';
/* outline [r, z] from axis to axis, n flat pieces around */
function turned(outline, n = 32) {
  const v = [], t = [], rings = outline.map(([r, z]) => { const s = v.length / 3; if (r < 1e-9) { v.push(0, 0, z); return [s]; } for (let i = 0; i < n; i++) { const a = (2 * Math.PI * i) / n; v.push(r * Math.cos(a), r * Math.sin(a), z); } return Array.from({ length: n }, (_, i) => s + i); });
  for (let k = 1; k < rings.length; k++) { const a = rings[k - 1], b = rings[k]; for (let i = 0; i < n; i++) { const j = (i + 1) % n; if (a.length === 1) t.push(a[0], b[i], b[j]); else if (b.length === 1) t.push(a[i], b[0], a[j]); else t.push(a[i], b[i], b[j], a[i], b[j], a[j]); } } return { v, t };
}
function prism(pts, z0, z1) {
  const n = pts.length, v = [], t = []; for (const z of [z0, z1]) for (const p of pts) v.push(p[0], p[1], z); for (let i = 1; i < n - 1; i++) t.push(0, i + 1, i, n, n + i, n + i + 1); for (let i = 0; i < n; i++) { const j = (i + 1) % n; t.push(i, j, n + j, i, n + j, n + i); } return { v, t };
}
const box = (x0, y0, z0, x1, y1, z1) => prism([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], z0, z1);
/* turned by a (radians) about Z and shifted */
const moved = (m, dx, dy, dz, a = 0) => { const v = m.v.slice(); for (let i = 0; i < v.length; i += 3) { const [x, y] = [m.v[i], m.v[i + 1]]; v[i] = x * Math.cos(a) - y * Math.sin(a) + dx; v[i + 1] = x * Math.sin(a) + y * Math.cos(a) + dy; v[i + 2] = m.v[i + 2] + dz; } return { v, t: m.t }; };
module.exports = { turned, prism, box, moved };
