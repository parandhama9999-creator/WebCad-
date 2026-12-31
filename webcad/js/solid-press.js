// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Any solid pressed between any two stiff tools, as a whole body (no symmetry needed), with Cadora's own element calculation.
 * Rigid-plastic flow as in flow-solver.js: the movements of a step make plastic work, volume penalty, contact penalty and friction together
 * smallest. Bricks with eight nodes and one mean volume change per brick, geometry in the middle of the step, Newton steps with line search.
 * Tools: closed triangle meshes (solids of the drawing) or flat plates; the upper one goes down along Z. Afterwards the tools are taken away:
 * an elastic calculation gives the spring back and the stress that stays in the part.
 * Not in it: a new mesh on the way (it stops and says so when the bricks are too skew), bending of the tools, heat flow into the tools.
 * Pure (webcad/tests/solid-press.test.js). Millimetres, newton, MPa. */
'use strict';

const SolidPress = (() => {
  const load = (g, f) => { if (typeof window !== 'undefined' && window[g]) return window[g]; try { if (typeof require !== 'undefined') return require(f); } catch (e) { /* not there */ } return null; };
  const Flow = () => load('FlowSolver', './flow-solver.js'), Mats = () => load('FeaMaterials', './fea-materials.js'), Elastic = () => load('ElasticSolver', './elastic-solver.js'), Tools = () => load('ToolStress', './tool-stress.js');
  const G = 1 / Math.sqrt(3), CORNER = [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]];
  const SHAPE = CORNER.map((g) => CORNER.map((c) => { const [x, y, z] = g.map((q) => q * G); return [((1 + c[0] * x) * (1 + c[1] * y) * (1 + c[2] * z)) / 8, (c[0] * (1 + c[1] * y) * (1 + c[2] * z)) / 8, (c[1] * (1 + c[0] * x) * (1 + c[2] * z)) / 8, (c[2] * (1 + c[0] * x) * (1 + c[1] * y)) / 8]; }));
  const FACE = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];      // corners of the six faces, seen from outside
  const MESH = { coarse: { core: 4, ring: 2, up: 8 }, medium: { core: 6, ring: 3, up: 11 } };

  /* ---------------- triangle solids ---------------- */
  /* boxes in boxes around the triangles, for the nearest point and for rays */
  function tree(mesh) {
    const { v, t } = mesh, n = Math.floor(t.length / 3); if (n < 4) throw new Error('a tool or workpiece is not a closed solid');
    let vol = 0; for (let i = 0; i < n; i++) { const [a, b, c] = [0, 1, 2].map((k) => 3 * t[3 * i + k]); vol += v[a] * (v[b + 1] * v[c + 2] - v[b + 2] * v[c + 1]) - v[a + 1] * (v[b] * v[c + 2] - v[b + 2] * v[c]) + v[a + 2] * (v[b] * v[c + 1] - v[b + 1] * v[c]); }
    const flip = vol < 0, T = []; for (let i = 0; i < n; i++) {
      const id = flip ? [0, 2, 1] : [0, 1, 2], [a, b, c] = id.map((k) => { const o = 3 * t[3 * i + k]; return [v[o], v[o + 1], v[o + 2]]; }), u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], m = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...m); if (l < 1e-12) continue;
      T.push({ i, id: id.map((k) => t[3 * i + k]), a, b, c, n: m.map((q) => q / l), lo: [0, 1, 2].map((d) => Math.min(a[d], b[d], c[d])), hi: [0, 1, 2].map((d) => Math.max(a[d], b[d], c[d])) });
    }
    /* round surfaces are given in flat pieces: at every corner the mean direction of the pieces that meet there almost flat */
    const meet = new Map(), key = (q) => q.map((x) => Math.round(x * 1e4)).join(); for (const q of T) for (const c of [q.a, q.b, q.c]) { const k = key(c); if (!meet.has(k)) meet.set(k, []); meet.get(k).push(q); }
    for (const q of T) { q.m = [q.a, q.b, q.c].map((c) => { const s = [0, 0, 0]; for (const o of meet.get(key(c))) if (o.n[0] * q.n[0] + o.n[1] * q.n[1] + o.n[2] * q.n[2] > 0.82) { const [x, y, z] = [o.a, o.b, o.c].sort((e, f) => (key(e) === key(c) ? -1 : key(f) === key(c) ? 1 : 0)), u = y.map((v, d) => v - x[d]), w = z.map((v, d) => v - x[d]), an = Math.acos(Math.max(-1, Math.min(1, (u[0] * w[0] + u[1] * w[1] + u[2] * w[2]) / (Math.hypot(...u) * Math.hypot(...w) || 1)))); for (let d = 0; d < 3; d++) s[d] += an * o.n[d]; } const l = Math.hypot(...s) || 1; return s.map((v) => v / l); }); }
    const make = (l) => { const lo = [0, 1, 2].map((d) => l.reduce((m, q) => Math.min(m, q.lo[d]), Infinity)), hi = [0, 1, 2].map((d) => l.reduce((m, q) => Math.max(m, q.hi[d]), -Infinity)); if (l.length <= 6) return { lo, hi, l }; const s = hi.map((x, d) => x - lo[d]), d = s.indexOf(Math.max(...s)), o = l.slice().sort((p, q) => p.lo[d] + p.hi[d] - q.lo[d] - q.hi[d]), h = o.length >> 1; return { lo, hi, p: make(o.slice(0, h)), q: make(o.slice(h)) }; };
    const root = make(T); return { root, lo: root.lo, hi: root.hi, volume: Math.abs(vol) / 6 };
  }
  /* nearest point in a triangle (after its corners, edges, inside); in: 1 when it lies inside */
  function onTri(x, y, z, { a, b, c }) {
    const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2], acx = c[0] - a[0], acy = c[1] - a[1], acz = c[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2], d1 = abx * px + aby * py + abz * pz, d2 = acx * px + acy * py + acz * pz; if (d1 <= 0 && d2 <= 0) return [...a, 0];
    const bx = x - b[0], by = y - b[1], bz = z - b[2], d3 = abx * bx + aby * by + abz * bz, d4 = acx * bx + acy * by + acz * bz; if (d3 >= 0 && d4 <= d3) return [...b, 0];
    const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) { const s = d1 / (d1 - d3); return [a[0] + s * abx, a[1] + s * aby, a[2] + s * abz, 0]; }
    const cx = x - c[0], cy = y - c[1], cz = z - c[2], d5 = abx * cx + aby * cy + abz * cz, d6 = acx * cx + acy * cy + acz * cz; if (d6 >= 0 && d5 <= d6) return [...c, 0];
    const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) { const s = d2 / (d2 - d6); return [a[0] + s * acx, a[1] + s * acy, a[2] + s * acz, 0]; }
    const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const s = (d4 - d3) / (d4 - d3 + d5 - d6); return [b[0] + s * (c[0] - b[0]), b[1] + s * (c[1] - b[1]), b[2] + s * (c[2] - b[2]), 0]; }
    const k = 1 / (va + vb + vc), s = vb * k, w = vc * k; return [a[0] + abx * s + acx * w, a[1] + aby * s + acy * w, a[2] + abz * s + acz * w, 1];
  }
  /* places where a ray meets the solid; the direction is skew on purpose so that it does not run along edges */
  function hits(tr, p, d) {
    const out = [], stack = [tr.root]; while (stack.length) {
      const q = stack.pop(); let t0 = 0, t1 = Infinity; for (let k = 0; k < 3; k++) { if (Math.abs(d[k]) < 1e-15) { if (p[k] < q.lo[k] || p[k] > q.hi[k]) t1 = -1; continue; } const a = (q.lo[k] - p[k]) / d[k], b = (q.hi[k] - p[k]) / d[k]; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b)); } if (t0 > t1 + 1e-9) continue;
      if (!q.l) { stack.push(q.p, q.q); continue; }
      for (const { a, b, c } of q.l) { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], h = [d[1] * w[2] - d[2] * w[1], d[2] * w[0] - d[0] * w[2], d[0] * w[1] - d[1] * w[0]], D = u[0] * h[0] + u[1] * h[1] + u[2] * h[2]; if (Math.abs(D) < 1e-14) continue; const s = [p[0] - a[0], p[1] - a[1], p[2] - a[2]], e = (s[0] * h[0] + s[1] * h[1] + s[2] * h[2]) / D; if (e < 0 || e > 1) continue; const g = [s[1] * u[2] - s[2] * u[1], s[2] * u[0] - s[0] * u[2], s[0] * u[1] - s[1] * u[0]], f = (d[0] * g[0] + d[1] * g[1] + d[2] * g[2]) / D; if (f < 0 || e + f > 1) continue; const t = (w[0] * g[0] + w[1] * g[1] + w[2] * g[2]) / D; if (t > 1e-9) out.push(t); }
    } return out.sort((a, b) => a - b).filter((t, i, l) => !i || t - l[i - 1] > 1e-7);
  }
  const inside = (tr, p) => [[0.8731, 0.3217, 0.3661], [-0.4127, 0.7713, 0.4843], [0.1931, -0.5347, -0.8227]].filter((d) => hits(tr, p, d).length % 2).length > 1;
  /* distance from the solid, below nothing inside it, and the direction out of it */
  function distance(tr, x, y, z) {
    let best = Infinity, at = null, tri = null; const far = (q) => { let s = 0; const p = [x, y, z]; for (let k = 0; k < 3; k++) { const e = p[k] < q.lo[k] ? q.lo[k] - p[k] : p[k] > q.hi[k] ? p[k] - q.hi[k] : 0; s += e * e; } return s; };
    const go = (q) => { if (far(q) >= best) return; if (q.l) { for (const t of q.l) { if (far(t) >= best) continue; const c = onTri(x, y, z, t), d = (c[0] - x) ** 2 + (c[1] - y) ** 2 + (c[2] - z) ** 2; if (d < best) { best = d; at = c; tri = t; } } return; } const [a, b] = far(q.p) < far(q.q) ? [q.p, q.q] : [q.q, q.p]; go(a); go(b); };
    go(tr.root); const d = Math.sqrt(best), n = tri.n, side = (x - at[0]) * n[0] + (y - at[1]) * n[1] + (z - at[2]) * n[2];
    if (d < 1e-7) return [0, n[0], n[1], n[2], tri, at]; const s = (at[3] ? side < 0 : inside(tr, [x, y, z])) ? -1 : 1; return [s * d, (s * (x - at[0])) / d, (s * (y - at[1])) / d, (s * (z - at[2])) / d, tri, at];
  }
  /* the faces of the solid that can hold a point back: the nearest place, and in an inner corner the other walls too. Answers [[distance, direction out]] */
  function walls(tr, x, y, z, band) {
    const near = distance(tr, x, y, z); if (near[0] > band) return []; const p = [x, y, z], list = [], stack = [tr.root], lim = Math.max(band, Math.abs(near[0]) + 1e-6);
    while (stack.length) { const q = stack.pop(); let far = 0; for (let k = 0; k < 3; k++) { const e = p[k] < q.lo[k] ? q.lo[k] - p[k] : p[k] > q.hi[k] ? p[k] - q.hi[k] : 0; far += e * e; } if (far > lim * lim) continue; if (!q.l) { stack.push(q.p, q.q); continue; } for (const t of q.l) { const c = onTri(x, y, z, t), side = (x - c[0]) * t.n[0] + (y - c[1]) * t.n[1] + (z - c[2]) * t.n[2], d = Math.hypot(x - c[0], y - c[1], z - c[2]); if (d > lim || side > band || side < -0.5 * band - Math.max(0, -near[0])) continue; list.push([side, t, c, d]); } }
    /* nearest first; a second wall counts only where the two faces look at each other (an inner corner), at an outer edge the nearest place alone counts */
    list.sort((a, b) => a[3] - b[3] - (a[2][3] - b[2][3]) * 1e-7); const out = [], ahead = (A, B) => { const [, t, c] = A, q = B[1]; return Math.max(...[q.a, q.b, q.c].map((v) => (v[0] - c[0]) * t.n[0] + (v[1] - c[1]) * t.n[1] + (v[2] - c[2]) * t.n[2])) > 1e-5; };
    for (const q of list) { if (out.some((o) => o[1].n[0] * q[1].n[0] + o[1].n[1] * q[1].n[1] + o[1].n[2] * q[1].n[2] > 0.82 || !ahead(o, q) || !ahead(q, o))) continue; out.push(q); if (out.length === 3) break; }
    return out.length === 1 && !out[0][2][3] && near[0] > 1e-4 && near[1] * out[0][1].n[0] + near[2] * out[0][1].n[1] + near[3] * out[0][1].n[2] < 0.98 ? [near.slice(0, 4)] : out.map(([side, t, c]) => [side, ...smooth(t, c)]);
  }
  function weights(t, c) { const u = [0, 1, 2].map((d) => t.b[d] - t.a[d]), w = [0, 1, 2].map((d) => t.c[d] - t.a[d]), q = [0, 1, 2].map((d) => c[d] - t.a[d]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], a = dot(u, u), b = dot(u, w), e = dot(w, w), f = dot(q, u), h = dot(q, w), D = a * e - b * b || 1, s = (e * f - b * h) / D, v = (a * h - b * f) / D; return [1 - s - v, s, v]; }
  function smooth(t, c) { const w = weights(t, c), n = [0, 1, 2].map((d) => w[0] * t.m[0][d] + w[1] * t.m[1][d] + w[2] * t.m[2][d]), l = Math.hypot(...n) || 1; return n.map((x) => x / l); }
  /* a tool: how far is a point from it. flat: a plate at the height z, metal above (die) or below (punch) */
  const plate = (z, up) => { const at = (x, y, h) => (up ? [h - z, 0, 0, 1] : [z - h, 0, 0, -1]); return { at, walls: (x, y, h) => [at(x, y, h)] }; };
  const solidTool = (mesh) => { const tr = tree(mesh); return { tr, at: (x, y, z) => distance(tr, x, y, z), walls: (x, y, z, b) => walls(tr, x, y, z, b) }; };

  /* ---------------- mesh of the workpiece ---------------- */
  /* a square of bricks in the middle, rings of bricks around it, in layers along Z. rim(dx, dy, z) → distance of the skin from the axis in that direction */
  function layered(size, corner, z0, z1, axis, rim) {
    const { core: c, ring: m, up } = size, E = 4 * c, id = (i, j) => i + j * (c + 1), P = (c + 1) ** 2 + E * m, edge = []; for (let i = 0; i < c; i++) edge.push([i, 0]); for (let j = 0; j < c; j++) edge.push([c, j]); for (let i = c; i > 0; i--) edge.push([i, c]); for (let j = c; j > 0; j--) edge.push([0, j]);
    const flat = []; for (let j = 0; j < c; j++) for (let i = 0; i < c; i++) flat.push([id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j + 1)]);
    const on = (e, r) => (r === 0 ? id(...edge[e % E]) : (c + 1) ** 2 + (r - 1) * E + (e % E)); for (let r = 0; r < m; r++) for (let e = 0; e < E; e++) flat.push([on(e, r), on(e, r + 1), on(e + 1, r + 1), on(e + 1, r)]);
    const X = new Float64Array(3 * P * (up + 1)), dirs = edge.map(([i, j]) => { const s = Math.floor(edge.findIndex((q) => q[0] === i && q[1] === j) / c), q = (edge.findIndex((k) => k[0] === i && k[1] === j) % c) / c, a = corner[s], b = corner[(s + 1) % 4]; return [a[0] + q * (b[0] - a[0]), a[1] + q * (b[1] - a[1])]; });
    for (let k = 0; k <= up; k++) {
      const z = z0 + ((z1 - z0) * k) / up, [cx, cy] = axis, skin = dirs.map(([x, y]) => { const l = Math.hypot(x, y), r = rim(x / l, y / l, z); return [(x / l) * r, (y / l) * r]; }), put = (q, x, y) => { const o = 3 * (k * P + q); X[o] = cx + x; X[o + 1] = cy + y; X[o + 2] = z; };
      /* the core: half as wide as the skin, its edges a little rounded like the skin */
      const half = 0.52, C = [0, c, 2 * c, 3 * c].map((e) => skin[e]), rnd = (e) => { const s = Math.floor(e / c) % 4, q = (e % c) / c, a = C[s], b = C[(s + 1) % 4], l = [a[0] + q * (b[0] - a[0]), a[1] + q * (b[1] - a[1])], w = skin[e % E]; return [half * (0.6 * l[0] + 0.4 * w[0]), half * (0.6 * l[1] + 0.4 * w[1])]; };
      const side = edge.map((_, e) => rnd(e)), get = (i, j) => side[edge.findIndex((q) => q[0] === i && q[1] === j)];
      for (let j = 0; j <= c; j++) for (let i = 0; i <= c; i++) { const u = i / c, v = j / c, [B, R, T, L] = [get(i, 0), get(c, j), get(i, c), get(0, j)], K = [get(0, 0), get(c, 0), get(c, c), get(0, c)], f = (d) => (1 - v) * B[d] + v * T[d] + (1 - u) * L[d] + u * R[d] - (1 - u) * (1 - v) * K[0][d] - u * (1 - v) * K[1][d] - u * v * K[2][d] - (1 - u) * v * K[3][d]; put(id(i, j), f(0), f(1)); }
      for (let r = 1; r <= m; r++) for (let e = 0; e < E; e++) { const q = r / m; put(on(e, r), side[e][0] + q * (skin[e][0] - side[e][0]), side[e][1] + q * (skin[e][1] - side[e][1])); }
    }
    const els = []; for (let k = 0; k < up; k++) for (const f of flat) els.push([...f.map((q) => q + k * P), ...f.map((q) => q + (k + 1) * P)]);
    return { X, els };
  }
  function volume(X, els) {
    let V = 0, low = Infinity; const at = new Float64Array(8); for (const e of els) { let lo = Infinity, hi = 0; for (let g = 0; g < 8; g++) { const J = jac(X, e, SHAPE[g]); V += J; lo = Math.min(lo, J); hi = Math.max(hi, J); } low = Math.min(low, lo / Math.max(1e-12, hi)); } return { V, low };
  }
  function jac(X, e, S) { let a = 0, b = 0, c = 0, d = 0, f = 0, h = 0, p = 0, q = 0, r = 0; for (let k = 0; k < 8; k++) { const s = S[k], o = 3 * e[k], x = X[o], y = X[o + 1], z = X[o + 2]; a += s[1] * x; b += s[1] * y; c += s[1] * z; d += s[2] * x; f += s[2] * y; h += s[2] * z; p += s[3] * x; q += s[3] * y; r += s[3] * z; } return a * (f * r - h * q) + b * (h * p - d * r) + c * (d * q - f * p); }

  /* the workpiece: { shape: 'cylinder' | 'ellipse' | 'block' | 'waist', lx, ly, lz } or a closed triangle solid. Answers { X, els, volume } */
  function billet(spec, size = 'coarse') {
    const g = MESH[size] || MESH.coarse; let want, body;
    if (spec.mesh) {
      const tr = tree(spec.mesh), [x0, y0, z0] = tr.lo, [x1, y1, z1] = tr.hi, H = z1 - z0, eps = 1e-4 * H, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, C = [[x0 - cx, y0 - cy], [x1 - cx, y0 - cy], [x1 - cx, y1 - cy], [x0 - cx, y1 - cy]]; want = tr.volume; let odd = 0;
      const rim = (dx, dy, z) => { const h = hits(tr, [cx, cy, Math.min(z1 - eps, Math.max(z0 + eps, z))], [dx, dy, 0]); if (h.length !== 1) { if (h.length === 2 && h[1] - h[0] < 1e-3) return h[0]; odd++; return h.length ? h[h.length - 1] : 0.01 * H; } return h[0]; };
      body = layered(g, C, z0, z1, [cx, cy], rim); if (odd > 0) throw new Error('this workpiece has a hole, a step inwards or a rounded end that the bricks cannot follow: it must be full, with flat ends, and every side seen from its middle axis (Z). Tet 3D can press it');
    } else {
      const sh = spec.shape || 'cylinder', a = spec.lx / 2, b = (sh === 'cylinder' ? spec.lx : spec.ly) / 2, C = [[-a, -b], [a, -b], [a, b], [-a, b]], box = (dx, dy, w) => Math.min(Math.abs(dx) > 1e-9 ? a / Math.abs(dx) : Infinity, Math.abs(dy) > 1e-9 ? w / Math.abs(dy) : Infinity);
      const waist = (dx, dy) => { let lo = 0, hi = 2 * (a + b); for (let i = 0; i < 60; i++) { const r = (lo + hi) / 2, x = dx * r, y = Math.abs(dy) * r; if (Math.abs(x) <= a && y <= b * (1 - 0.35 * Math.exp(-4.5 * (x / a) ** 2))) lo = r; else hi = r; } return lo; };
      const rim = sh === 'block' ? (x, y) => box(x, y, b) : sh === 'waist' ? waist : (x, y) => 1 / Math.hypot(x / a, y / b); body = layered(g, C, 0, spec.lz, [0, 0], rim); want = sh === 'block' ? spec.lx * spec.ly * spec.lz : sh === 'waist' ? null : Math.PI * a * b * spec.lz;
    }
    const q = volume(body.X, body.els); if (!(q.low > 0.02)) throw new Error('the workpiece cannot be divided into good bricks');
    const off = want ? q.V / want - 1 : 0; if (Math.abs(off) > 0.08) throw new Error(`the bricks hold ${(100 * off).toFixed(0)} % more or less metal than the workpiece: its shape is too fine for them. Tet 3D may do it`);
    if (want) { const k = Math.sqrt(want / q.V), m = [0, 1].map((d) => { let lo = Infinity, hi = -Infinity; for (let i = d; i < body.X.length; i += 3) { lo = Math.min(lo, body.X[i]); hi = Math.max(hi, body.X[i]); } return (lo + hi) / 2; }); for (let i = 0; i < body.X.length; i += 3) for (let d = 0; d < 2; d++) body.X[i + d] = m[d] + k * (body.X[i + d] - m[d]); }      // straight edges between the nodes cut off a little of a round body
    return { ...body, volume: want || q.V, off };
  }

  /* faces that belong to one brick only */
  function skinOf(els) { const m = new Map(); els.forEach((e) => FACE.forEach((f) => { const c = f.map((k) => e[k]), key = c.slice().sort((a, b) => a - b).join(); m.set(key, m.has(key) ? null : c); })); return [...m.values()].filter(Boolean); }

  /* what does not change while the body moves: equations, band, skin */
  function frame(els, N) {
    const n = 3 * N, first = new Int32Array(n); for (let i = 0; i < n; i++) first[i] = i; for (const e of els) { const lo = 3 * Math.min(...e); for (const a of e) for (let d = 0; d < 3; d++) first[3 * a + d] = Math.min(first[3 * a + d], lo); } let w = 0; for (let i = 0; i < n; i++) w = Math.max(w, i - first[i]);
    const skin = skinOf(els); return { tri: skin.flatMap((c) => [c[0], c[1], c[2], c[0], c[2], c[3]]), n, w, first, skin, nodes: [...new Set(skin.flat())].sort((a, b) => a - b), A: new Float64Array(n * (w + 1)) };
  }
  function areas(X, skin) { const m = new Map(); for (const c of skin) { const v = (a, b) => [0, 1, 2].map((d) => X[3 * c[b] + d] - X[3 * c[a] + d]), x = v(0, 2), y = v(1, 3), ar = Math.hypot(x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]) / 8; for (const a of c) m.set(a, (m.get(a) || 0) + ar); } return m; }

  /* slopes of the shape functions at the eight points of every brick, and their mean over the brick */
  function slopes(X, els, out) {
    const { all, mean, wt, vol } = out; for (let ei = 0; ei < els.length; ei++) {
      const e = els[ei]; let V = 0; mean.fill(0, 24 * ei, 24 * ei + 24);
      for (let g = 0; g < 8; g++) {
        let a = 0, b = 0, c = 0, d = 0, f = 0, h = 0, p = 0, q = 0, r = 0; for (let k = 0; k < 8; k++) { const s = SHAPE[g][k], o = 3 * e[k], x = X[o], y = X[o + 1], z = X[o + 2]; a += s[1] * x; b += s[1] * y; c += s[1] * z; d += s[2] * x; f += s[2] * y; h += s[2] * z; p += s[3] * x; q += s[3] * y; r += s[3] * z; }
        const A = f * r - h * q, B = h * p - d * r, C = d * q - f * p, J = a * A + b * B + c * C; if (!(J > 0)) return false; wt[8 * ei + g] = J; V += J;
        for (let k = 0; k < 8; k++) { const s = SHAPE[g][k], o = 192 * ei + 24 * g + 3 * k, x = (s[1] * A + s[2] * (c * q - b * r) + s[3] * (b * h - c * f)) / J, y = (s[1] * B + s[2] * (a * r - c * p) + s[3] * (c * d - a * h)) / J, z = (s[1] * C + s[2] * (b * p - a * q) + s[3] * (a * f - b * d)) / J, m = 24 * ei + 3 * k; all[o] = x; all[o + 1] = y; all[o + 2] = z; mean[m] += x * J; mean[m + 1] += y * J; mean[m + 2] += z * J; }
      } for (let k = 0; k < 24; k++) mean[24 * ei + k] /= V; vol[ei] = V;
    } return true;
  }
  const room = (E) => ({ all: new Float64Array(192 * E), mean: new Float64Array(24 * E), wt: new Float64Array(8 * E), vol: new Float64Array(E) });

  /* one step (vol0: metal of every brick at the start; what the penalty let slip in earlier steps is made good, so that it does not add up): the punch goes down by dz to the height `to` (how far it has come). st: { X, eps (8 per brick), T (per brick) } */
  function step(st, els, F, tools, to, dz, m, opt) {
    const { n, w, first, A } = F, X = st.X, E = els.length, BULK = 1e6, HARD = opt.hard || 2e5, tiny = 4e-4, u = new Float64Array(n), R = new Float64Array(n), tryU = new Float64Array(n), mid = new Float64Array(n), S = room(E), ar = areas(X, F.skin), W1 = w + 1;
    const top = opt.top0 - (to - dz), low = opt.low0, H = Math.max(1e-6, top - low); for (let a = 0; a < n; a += 3) { u[a + 2] = -dz * Math.min(1, Math.max(0, (X[a + 2] - low) / H)); u[a] = ((X[a] - opt.cx) * dz) / (2 * H); u[a + 1] = ((X[a + 1] - opt.cy) * dz) / (2 * H); } if (st.last && st.last.dz) for (let i = 0; i < n; i++) u[i] = (st.last.u[i] * dz) / st.last.dz;
    const sc = els.map((_, i) => (opt.hot ? Mats().rateTempFactor(m, opt.edot || 0, st.T[i]).factor : 1)), s0 = m.K * Math.pow(0.004, m.n), sig = (x) => (x > 0.004 ? m.K * Math.pow(x, m.n) : s0), rise = (x) => (x > 0.004 ? m.K * m.n * Math.pow(x, m.n - 1) : 0), I = (x) => (x > 0.004 ? (m.K * (Math.pow(x, m.n + 1) - Math.pow(0.004, m.n + 1))) / (m.n + 1) + 0.004 * s0 : x * s0);
    /* what a tool does to a node: planes that stand still while the balance is looked for, and are taken anew between the rounds. A node far away needs no new look until it has moved that far */
    const touch = F.nodes.map((a) => ({ a, ar: ar.get(a), seen: [null, null], pl: [[], []] })), band = 2.5 * dz, skinDeep = 0.02 * opt.brick; let extra = [];
    const look = (stay = false) => { let off = 0; for (const c of touch) for (let k = 0; k < 2; k++) { if (stay && c.pl[k].some((t) => t.p > 0)) continue; const o = 3 * c.a, x = X[o] + u[o], y = X[o + 1] + u[o + 1], z = X[o + 2] + u[o + 2], h = k ? z : z + to, q = c.seen[k]; if (q && Math.hypot(x - q[0], y - q[1], h - q[2]) < q[3] - band) continue;
      const old = c.pl[k], l = tools[k].walls(x, y, h, band); if (!l.length) { c.seen[k] = [x, y, h, tools[k].at(x, y, h)[0] - 1e-6]; } else c.seen[k] = null;
      c.pl[k] = l.map((r) => { const g0 = r[0] - (r[1] * x + r[2] * y + r[3] * z), was = old.find((t) => t.n[0] * r[1] + t.n[1] * r[2] + t.n[2] * r[3] > 0.8); if (was && was.p > 0) off = Math.max(off, Math.abs(was.g0 + was.n[0] * x + was.n[1] * y + was.n[2] * z - r[0])); else if (r[0] < -1e-9) off = Math.max(off, -r[0]); return { n: [r[1], r[2], r[3]], g0, p: was ? was.p : 0, ids: [c.a], w: [1], ar: c.ar, k }; }); }
      /* edges and corners of the tools between the nodes of the metal: they hold the face they stand in, through its three nodes */
      if (opt.marks) { const now = new Float64Array(n); for (let i = 0; i < n; i++) now[i] = X[i] + u[i]; const tr = tree({ v: now, t: F.tri }), old = extra; extra = []; opt.marks.forEach((l, k) => l.forEach((q, m) => { const p = [q[0], q[1], q[2] - (k ? 0 : to)]; if (p.some((x, d) => x < tr.lo[d] || x > tr.hi[d])) return; const was = old.find((t) => t.k === k && t.m === m); if (stay && was && was.p > 0) { extra.push(was); return; } const r = distance(tr, ...p); if (r[0] > (was && was.p > 0 ? 2 : -1) * skinDeep) return; if (!was || !(was.p > 0)) off = Math.max(off, -r[0]);
        const N = r[4].n.map((x) => -x); extra.push({ k, m, n: N, ids: r[4].id, w: weights(r[4], r[5]), g0: skinDeep / 2 - (N[0] * p[0] + N[1] * p[1] + N[2] * p[2]), p: was ? was.p : 0, ar: opt.brick ** 2 / 9 }); })); }
      return off; };
    const lost = els.map((e, i) => { let V = 0; for (let g = 0; g < 8; g++) V += jac(X, e, SHAPE[g]); return Math.log(st.vol0[i] / V); });
    mid.set(X); let kn = HARD / 25, freeze = false, exact = 0, force = [0, 0], side = [0, 0]; const ke = new Float64Array(576), re = new Float64Array(24), hv = new Float64Array(24), soft = 1e-7 * m.K * Math.cbrt(opt.V0);
    const place = (ease = 1) => { let d = 0; for (let i = 0; i < n; i++) { const x = X[i] + u[i] / 2 - mid[i]; d = Math.max(d, Math.abs(x)); mid[i] += ease * x; } return slopes(mid, els, S) ? d : -1; };
    function sum(v, build) {
      let W = 0; if (build) { A.fill(0); R.fill(0); } const { all, mean, wt, vol } = S;
      for (let ei = 0; ei < E; ei++) {
        const e = els[ei], me = 24 * ei, V = vol[ei], f = sc[ei]; let div = -lost[ei]; for (let k = 0; k < 8; k++) { const o = 3 * e[k], q = me + 3 * k; div += mean[q] * v[o] + mean[q + 1] * v[o + 1] + mean[q + 2] * v[o + 2]; } W += 0.5 * BULK * div * div * V;
        if (build) for (let a = 0; a < 24; a++) { re[a] = BULK * div * V * mean[me + a]; const x = BULK * V * mean[me + a]; for (let b = 0; b <= a; b++) ke[24 * a + b] = x * mean[me + b]; }
        for (let g = 0; g < 8; g++) {
          const G0 = 192 * ei + 24 * g, J = wt[8 * ei + g], e0 = st.eps[8 * ei + g]; let xx = 0, yy = 0, zz = 0, xy = 0, yz = 0, zx = 0; for (let k = 0; k < 8; k++) { const o = G0 + 3 * k, U = 3 * e[k], x = all[o], y = all[o + 1], z = all[o + 2], a = v[U], b = v[U + 1], c = v[U + 2]; xx += x * a; yy += y * b; zz += z * c; xy += (y * a + x * b) / 2; yz += (z * b + y * c) / 2; zx += (z * a + x * c) / 2; }
          const t = (xx + yy + zz) / 3; xx -= t; yy -= t; zz -= t; const d = Math.sqrt((2 / 3) * (xx * xx + yy * yy + zz * zz + 2 * (xy * xy + yz * yz + zx * zx)) + tiny * tiny); W += f * (I(e0 + d) - I(e0)) * J; if (!build) continue;
          const s = f * sig(e0 + d), a = ((2 / 3) * s * J) / d, b = ((4 / 9) * (f * rise(e0 + d) - (exact * s) / d) * J) / (d * d); for (let k = 0; k < 8; k++) { const o = 3 * k, x = all[G0 + o], y = all[G0 + o + 1], z = all[G0 + o + 2]; hv[o] = xx * x + xy * y + zx * z; hv[o + 1] = xy * x + yy * y + yz * z; hv[o + 2] = zx * x + yz * y + zz * z; re[o] += a * hv[o]; re[o + 1] += a * hv[o + 1]; re[o + 2] += a * hv[o + 2]; }
          for (let k = 0; k < 8; k++) for (let l = 0; l <= k; l++) { const o = 3 * k, q = 3 * l, h = 0.5 * a * (all[G0 + o] * all[G0 + q] + all[G0 + o + 1] * all[G0 + q + 1] + all[G0 + o + 2] * all[G0 + q + 2]); for (let i = 0; i < 3; i++) { const hi = b * hv[o + i], ni = (a / 3) * all[G0 + o + i], row = 24 * (o + i); for (let c = 0; c < 3; c++) ke[row + q + c] += (i === c ? h : 0) + 0.5 * a * all[G0 + o + c] * all[G0 + q + i] - ni * all[G0 + q + c] + hi * hv[q + c]; } }
        }
        if (build) for (let a = 0; a < 24; a++) { const Ia = 3 * e[(a / 3) | 0] + (a % 3); R[Ia] += re[a]; for (let b = 0; b <= a; b++) { const Ib = 3 * e[(b / 3) | 0] + (b % 3), hi = Math.max(Ia, Ib), lo = Math.min(Ia, Ib); A[hi * W1 + w - hi + lo] += ke[24 * a + b]; } }
      }
      force = [0, 0]; side = [0, 0]; for (let i = 0; i < n; i++) { W += 0.5 * soft * v[i] * v[i]; if (build) { R[i] += soft * v[i]; A[i * W1 + w] += soft; } }
      const one = (t) => {
        const N = t.n, k = t.k, ar = t.ar, L = t.ids.length; let g = t.g0, mx = 0, my = 0, mz = k ? 0 : dz; for (let a = 0; a < L; a++) { const o = 3 * t.ids[a], q = t.w[a]; mx += q * v[o]; my += q * v[o + 1]; mz += q * v[o + 2]; g += q * (N[0] * (X[o] + v[o]) + N[1] * (X[o + 1] + v[o + 1]) + N[2] * (X[o + 2] + v[o + 2])); }
        const on = g < 0, P = on ? -kn * g * ar : 0; if (!freeze) t.p = P; const P0 = t.p; if (on) W += 0.5 * kn * g * g * ar; if (!on && !P0) return;
        const dot = N[0] * mx + N[1] * my + N[2] * mz, s = [mx - dot * N[0], my - dot * N[1], mz - dot * N[2]], Q = Math.min(opt.friction * P0, 0.577 * m.K * ar), slip = Math.max(1e-5, Q / (6000 * ar)), l = Math.sqrt(s[0] * s[0] + s[1] * s[1] + s[2] * s[2] + slip * slip); W += Q * l; force[k] += P * N[2] - (Q * s[2]) / l; side[0] += P * N[0] - (Q * s[0]) / l; side[1] += P * N[1] - (Q * s[1]) / l; if (opt.keep && !build && !freeze) { t.rub = s.map((x) => (Q * x) / l); t.way = Math.hypot(s[0], s[1], s[2]); } if (!build) return;
        const q = on ? kn * ar : 0; for (let a = 0; a < L; a++) { const o = 3 * t.ids[a]; for (let i = 0; i < 3; i++) { R[o + i] += t.w[a] * (-P * N[i] + (Q * s[i]) / l); for (let e = 0; e < L; e++) { const h = 3 * t.ids[e], f = t.w[a] * t.w[e]; for (let j = 0; j < 3; j++) if (h + j <= o + i) A[(o + i) * W1 + w - o - i + h + j] += f * (q * N[i] * N[j] + (Q / l) * ((i === j ? 1 : 0) - N[i] * N[j] - (exact * s[i] * s[j]) / (l * l))); } } }
      };
      for (const c of touch) for (let k = 0; k < 2; k++) c.pl[k].forEach(one); extra.forEach(one);
      return W;
    }
    const chol = Flow().cholesky, back = Flow().solveBand, tol = Math.min(1e-3 * dz, (0.02 * m.K) / HARD); let why = '', rounds = 0, change = Infinity; if (place() < 0) return { why: 'a brick is turned over' }; look();
    /* contact first soft, then hard; the places of the bricks follow between the Newton steps */
    const solve = (want, most) => { let past = []; for (let q = 0; q < most; q++, rounds++) {
      freeze = false; const W0 = sum(u, true); for (let i = 0; i < n; i++) { A[i * W1 + w] *= 1 + 1e-10; R[i] = -R[i]; } if (!chol(A, n, w, first)) { if (exact) { exact = 0; continue; } why = 'the equations have no solution'; return; } back(A, n, w, first, R);
      freeze = true; let big = 0, m1 = 0; for (let i = 0; i < n; i++) { big = Math.max(big, Math.abs(R[i])); m1 = Math.max(m1, Math.abs(u[i])); } const far = Math.max(dz, 0.25 * m1); let s = Math.min(1, (0.7 * far) / big), W = Infinity, g = 0; for (; g < 10; g++) { for (let i = 0; i < n; i++) tryU[i] = u[i] + s * R[i]; W = sum(tryU, false); if (W <= W0 + 1e-10 * Math.abs(W0)) break; s *= 0.5; }
      const was = exact; if (g < 10) u.set(tryU); change = s * big; exact = exact ? (s > 0.4 && big < 0.05 * dz ? 1 : 0) : s === 1 && big < 0.02 * dz ? 1 : 0; past.push(W0); const k = past.length; if ((g === 10 && !was) || (s === 1 && change < want) || (k > 5 && past[k - 5] - W0 < 2e-6 * Math.abs(W0))) return; } };
    for (let level = st.last ? 1 : 0; level < 3 && !why; level++) { kn = [HARD / 25, HARD / 5, HARD][level]; solve(20 * tol, 12); if (!why && place() < 0) why = 'a brick is turned over'; look(); }
    for (let turn = 0; turn < 14 && !why; turn++) { exact = 0; solve(turn ? tol : 5 * tol, 25); if (why) break; const d = place(turn > 1 ? 0.5 : 1), off = look(turn > 1);      // half way when the places swing to and fro; an edge then stays on the face it has
      if (d < 0) { why = 'a brick is turned over'; break; } const fine = turn > 2 ? Math.max(0.01 * dz, 0.03 * opt.brick) : 0.01 * dz;      // beside a sharp edge the places never come quite to rest; the balance is always found in full in the places taken last
      if (d < fine && off < fine) { exact = 0; solve(0.1 * tol, 15); break; } if (turn === 13) why = 'no balance found'; }
    if (why) return { why, rounds }; freeze = false; sum(u, false); const load = Math.max(Math.abs(force[0]), Math.abs(force[1])); if (change > 30 * tol) return { why: 'no balance found', rounds }; if (Math.abs(force[0] + force[1]) > 0.03 * load) return { why: 'the forces on the two tools differ', rounds, force };
    /* strain and stress in the places the balance was found in */
    const eps = st.eps.slice(), T = st.T.slice(), cl = st.cl.slice(), sg = new Float64Array(48 * E), rc = (m.density || m.rho || 7.85) * 1e-3 * (m.cp || 480), top1 = Elastic(), { all, mean, wt, vol } = S;
    for (let ei = 0; ei < E; ei++) { const e = els[ei]; let div = -lost[ei], heat = 0; for (let k = 0; k < 8; k++) for (let d = 0; d < 3; d++) div += mean[24 * ei + 3 * k + d] * u[3 * e[k] + d]; const sm = BULK * div;
      for (let g = 0; g < 8; g++) { const G0 = 192 * ei + 24 * g, D = [0, 0, 0, 0, 0, 0]; for (let k = 0; k < 8; k++) { const o = G0 + 3 * k, U = 3 * e[k], x = all[o], y = all[o + 1], z = all[o + 2]; D[0] += x * u[U]; D[1] += y * u[U + 1]; D[2] += z * u[U + 2]; D[3] += (y * u[U] + x * u[U + 1]) / 2; D[4] += (z * u[U + 1] + y * u[U + 2]) / 2; D[5] += (z * u[U] + x * u[U + 2]) / 2; } const t = (D[0] + D[1] + D[2]) / 3; for (let d = 0; d < 3; d++) D[d] -= t; const q = Math.sqrt((2 / 3) * (D[0] ** 2 + D[1] ** 2 + D[2] ** 2 + 2 * (D[3] ** 2 + D[4] ** 2 + D[5] ** 2))), i = 8 * ei + g, dd = Math.sqrt(q * q + tiny * tiny), y = sc[ei] * sig(eps[i] + dd), f = ((2 / 3) * y) / dd; for (let d = 0; d < 6; d++) sg[6 * i + d] = f * D[d] + (d < 3 ? sm : 0); eps[i] += q; heat += (0.9 * y * q * wt[i]) / rc / vol[ei]; cl[i] += (Math.max(0, top1.main(sg, 6 * i).top) / Math.max(1, y)) * q; } T[ei] += heat; }
    const next = new Float64Array(n); for (let i = 0; i < n; i++) next[i] = X[i] + u[i]; const q = volume(next, els); if (!(q.low > 0.05)) return { why: 'the bricks have become too skew' };
    const held = (c, k) => c.pl[k].some((t) => t.p > 0); let deep = 0; for (const c of touch) for (let k = 0; k < 2; k++) if (held(c, k)) { const o = 3 * c.a; deep = Math.max(deep, -tools[k].at(next[o], next[o + 1], next[o + 2] + (k ? 0 : to))[0]); }
    return { contact: opt.keep ? [...touch.flatMap((c) => c.pl.flat()), ...extra].filter((t) => t.p > 0 && t.rub).map((t) => ({ k: t.k, ids: t.ids, w: t.w, n: t.n, p: t.p, rub: t.rub, way: t.way })) : null, X: next, vol0: st.vol0, eps, T, cl, s: sg, S, load, side: Math.hypot(...side), rounds, V: q.V, low: q.low, deep, touch: [0, 1].map((k) => touch.filter((c) => held(c, k)).length), last: { u, dz } };
  }

  /* the tools are taken away: the inner forces of the last step are set free and the part moves back elastically. Answers movement and the stress that stays */
  function release(r, els, F, m) {
    const { n, w, first } = F, A = new Float64Array(n * (w + 1)), W1 = w + 1, b = new Float64Array(n), Em = m.E || 210000, nu = m.nu || 0.3, mu = Em / (2 * (1 + nu)), la = (Em * nu) / ((1 + nu) * (1 - 2 * nu)), E = els.length, { all, mean, wt } = r.S;
    /* volume change as one mean per brick here too, so that the forces that are set free are the ones the pressing had in balance */
    const B = (ei, g, k) => { const o = 192 * ei + 24 * g + 3 * k, q = 24 * ei + 3 * k; return [all[o], all[o + 1], all[o + 2], mean[q], mean[q + 1], mean[q + 2]]; };
    for (let ei = 0; ei < E; ei++) { const e = els[ei]; for (let g = 0; g < 8; g++) { const i = 8 * ei + g, J = wt[i], s = r.s, o = 6 * i, p = (s[o] + s[o + 1] + s[o + 2]) / 3, L = Array.from({ length: 8 }, (_, k) => B(ei, g, k));
      for (let k = 0; k < 8; k++) { const [x, y, z, a, c, d] = L[k], K = 3 * e[k]; b[K] -= J * ((s[o] - p) * x + s[o + 3] * y + s[o + 5] * z + p * a); b[K + 1] -= J * (s[o + 3] * x + (s[o + 1] - p) * y + s[o + 4] * z + p * c); b[K + 2] -= J * (s[o + 5] * x + s[o + 4] * y + (s[o + 2] - p) * z + p * d);
        for (let l = 0; l < 8; l++) { const Lk = 3 * e[l]; if (Lk > K) continue; const v = L[k], q = L[l], dot = mu * (v[0] * q[0] + v[1] * q[1] + v[2] * q[2]); for (let h = 0; h < 3; h++) for (let j = 0; j < 3; j++) { const row = K + h, col = Lk + j; if (col > row) continue; A[row * W1 + w - row + col] += J * ((la + (2 / 3) * mu) * v[3 + h] * q[3 + j] + mu * v[j] * q[h] + (h === j ? dot : 0) - (2 / 3) * mu * v[h] * q[j]); } } } } }
    /* the middle node and two others hold the part in place; that takes no force, because the forces are in balance with each other */
    const X = r.X, at = (a) => [X[3 * a], X[3 * a + 1], X[3 * a + 2]], N = n / 3, c = [0, 1, 2].map((d) => { let s = 0; for (let a = 0; a < N; a++) s += X[3 * a + d]; return s / N; }), best = (f) => { let q = 0, v = -Infinity; for (let a = 0; a < N; a++) { const t = f(at(a)); if (t > v) { v = t; q = a; } } return q; };
    const p0 = best((p) => -Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2])), o0 = at(p0), p1 = best((p) => p[0] - o0[0] - Math.abs(p[1] - o0[1]) - Math.abs(p[2] - o0[2])), p2 = best((p) => p[1] - o0[1] - Math.abs(p[0] - o0[0]) - Math.abs(p[2] - o0[2])); let peak = 0; for (let i = 0; i < n; i++) peak = Math.max(peak, A[i * W1 + w]);
    for (const i of [3 * p0, 3 * p0 + 1, 3 * p0 + 2, 3 * p1 + 1, 3 * p1 + 2, 3 * p2 + 2]) { A[i * W1 + w] += 1e6 * peak; b[i] = 0; } if (!Flow().cholesky(A, n, w, first)) return null; Flow().solveBand(A, n, w, first, b);
    /* stiff movement taken out: mean shift and mean turn */
    const X0 = Array.from({ length: N }, (_, a) => at(a).map((x, d) => x - c[d])), mv = [0, 1, 2].map((d) => { let s = 0; for (let a = 0; a < N; a++) s += b[3 * a + d]; return s / N; }), M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], q = [0, 0, 0]; for (let a = 0; a < N; a++) { const [x, y, z] = X0[a], [ux, uy, uz] = [0, 1, 2].map((d) => b[3 * a + d] - mv[d]); q[0] += y * uz - z * uy; q[1] += z * ux - x * uz; q[2] += x * uy - y * ux; M[0][0] += y * y + z * z; M[1][1] += x * x + z * z; M[2][2] += x * x + y * y; M[0][1] -= x * y; M[0][2] -= x * z; M[1][2] -= y * z; } M[1][0] = M[0][1]; M[2][0] = M[0][2]; M[2][1] = M[1][2];
    const det = (a) => a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1]) - a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0]) + a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0]), D = det(M), turn = [0, 1, 2].map((k) => det(M.map((row, i) => row.map((x, j) => (j === k ? q[i] : x)))) / D);
    const u = new Float64Array(n); let far = 0; for (let a = 0; a < N; a++) { const [x, y, z] = X0[a], t = [turn[1] * z - turn[2] * y, turn[2] * x - turn[0] * z, turn[0] * y - turn[1] * x]; for (let d = 0; d < 3; d++) u[3 * a + d] = b[3 * a + d] - mv[d] - t[d]; far = Math.max(far, Math.hypot(u[3 * a], u[3 * a + 1], u[3 * a + 2])); }
    const s = new Float64Array(48 * E), left = new Float64Array(n); for (let ei = 0; ei < E; ei++) { const e = els[ei]; let div = 0; for (let k = 0; k < 8; k++) for (let d = 0; d < 3; d++) div += mean[24 * ei + 3 * k + d] * b[3 * e[k] + d]; for (let g = 0; g < 8; g++) { const D6 = [0, 0, 0, 0, 0, 0], L = Array.from({ length: 8 }, (_, k) => B(ei, g, k)); for (let k = 0; k < 8; k++) { const [x, y, z] = L[k], U = 3 * e[k]; D6[0] += x * b[U]; D6[1] += y * b[U + 1]; D6[2] += z * b[U + 2]; D6[3] += y * b[U] + x * b[U + 1]; D6[4] += z * b[U + 1] + y * b[U + 2]; D6[5] += z * b[U] + x * b[U + 2]; } const t = (D6[0] + D6[1] + D6[2]) / 3, o = 6 * (8 * ei + g), p = (la + (2 / 3) * mu) * div; for (let d = 0; d < 6; d++) s[o + d] = r.s[o + d] + (d < 3 ? 2 * mu * (D6[d] - t) + p : mu * D6[d]);
      const h = (s[o] + s[o + 1] + s[o + 2]) / 3, J = wt[8 * ei + g]; for (let k = 0; k < 8; k++) { const [x, y, z, a, cc, dd] = L[k], K = 3 * e[k]; left[K] += J * ((s[o] - h) * x + s[o + 3] * y + s[o + 5] * z + h * a); left[K + 1] += J * (s[o + 3] * x + (s[o + 1] - h) * y + s[o + 4] * z + h * cc); left[K + 2] += J * (s[o + 5] * x + s[o + 4] * y + (s[o + 2] - h) * z + h * dd); } } }
    return { u, s, far, up: (() => { let hi = -Infinity, lo = Infinity, h1 = -Infinity, l1 = Infinity; for (let a = 0; a < N; a++) { const z = X[3 * a + 2]; hi = Math.max(hi, z); lo = Math.min(lo, z); h1 = Math.max(h1, z + u[3 * a + 2]); l1 = Math.min(l1, z + u[3 * a + 2]); } return h1 - l1 - (hi - lo); })(), left: Math.max(...left.map(Math.abs)) };
  }

  /* contact is looked for at the nodes; a tool narrower than the bricks could slip in between them. How deep do corners and edges of the tool stand in the metal */
  function marks(mesh, lo, hi) { const { v, t } = mesh, out = [], seen = new Set(), add = (p) => { const k = p.map((x) => x.toFixed(4)).join(); if (!seen.has(k) && p[0] > lo[0] && p[0] < hi[0] && p[1] > lo[1] && p[1] < hi[1]) { seen.add(k); out.push(p); } }; for (let i = 0; i < t.length; i += 3) { const q = [0, 1, 2].map((k) => [v[3 * t[i + k]], v[3 * t[i + k] + 1], v[3 * t[i + k] + 2]]); q.forEach((a, k) => { const b = q[(k + 1) % 3], n = Math.min(12, Math.max(1, Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / ((hi[0] - lo[0]) / 24)))); for (let e = 0; e < n; e++) add(a.map((x, d) => x + ((b[d] - x) * e) / n)); }); } return out; }
  function overlap(X, t, pts, dz) { if (!pts.length) return 0; const tr = tree({ v: X, t }); let deep = 0; for (const p of pts) { const q = [p[0], p[1], p[2] + dz]; if (q.some((x, d) => x < tr.lo[d] || x > tr.hi[d])) continue; const g = distance(tr, ...q)[0]; if (g < -deep) deep = -g; } return deep; }

  /* values of the points of the bricks brought to the nodes (mean by volume) */
  function toNodes(N, els, wt, f) { const v = new Float64Array(N), c = new Float64Array(N); els.forEach((e, ei) => e.forEach((a, g) => { const i = 8 * ei + g, W = wt ? wt[i] : 1; v[a] += W * f(i, ei); c[a] += W; })); return v.map((x, a) => x / (c[a] || 1)); }

  /* spec: { matKey, tempC, friction, size, billet: { shape, lx, ly, lz } | { mesh }, punch: mesh | null (plate), die: mesh | null (plate), stroke, ramSpeed, coldHeat }
   * all meshes stand where they are drawn; punch and die are first moved along Z until they touch. Answers what was calculated, also when it stops early (reached, why) */
  async function press(spec, say = () => {}, stop = () => false) {
    const m = { ...Mats().flowRow(spec.matKey || 'C1018'), ...(spec.kFactor ? { K: Mats().flowRow(spec.matKey || 'C1018').K * spec.kFactor } : {}) }, tempC = Number.isFinite(spec.tempC) ? spec.tempC : 20, B = billet(spec.billet, spec.size), { els } = B, N = B.X.length / 3, F = frame(els, N), X = B.X; let top = -Infinity, low = Infinity; for (let i = 2; i < X.length; i += 3) { top = Math.max(top, X[i]); low = Math.min(low, X[i]); } const h0 = top - low, stroke = spec.stroke; if (!(stroke > 0)) throw new Error('no stroke is given'); if (stroke > 0.8 * h0) throw new Error(`a stroke of ${stroke.toFixed(1)} mm is too much for a workpiece of ${h0.toFixed(1)} mm`);
    const tools = [spec.punch ? solidTool(spec.punch) : plate(top, false), spec.die ? solidTool(spec.die) : plate(low, true)];
    if (spec.punch && spec.die && tools[0].tr.lo[2] + tools[0].tr.hi[2] < tools[1].tr.lo[2] + tools[1].tr.hi[2]) throw new Error('the punch must stand above the die (along Z)');
    /* bring a tool along Z until it touches. It starts from its own place when it is drawn clear of the metal (the metal may stand snugly in a bore), else from
     * beyond the metal. How far it can go: along Z from every node of the skin to the first face of the tool */
    const P0 = X, half = [0, 1].map((d) => { let lo = Infinity, hi = -Infinity; for (let i = d; i < X.length; i += 3) { lo = Math.min(lo, X[i]); hi = Math.max(hi, X[i]); } return (hi - lo) / 2; }), bring = (k) => {
      if (!tools[k].tr) return 0; const { tr: T, at: from } = tools[k], way = k ? -1 : 1, slack = 1e-3 * h0 + 0.03 * Math.min(...half), node = (a, s) => [P0[3 * a], P0[3 * a + 1], P0[3 * a + 2] - s], mid = [0, 1].map((d) => F.nodes.reduce((t, a) => t + P0[3 * a + d], 0) / F.nodes.length), ray = (x, y, z) => { const l = hits(T, [x, y, z - 1e-7 * way], [0, 0, way]); return l.length && l.length % 2 === 0 ? l[0] : Infinity; },
        /* a node that only just stands over the rim of a bore is let in: a little nearer to the middle the way is much longer */
        gap = (s) => { let d = Infinity; for (const a of F.nodes) { const [x, y, z] = node(a, s); let g = ray(x, y, z); if (g < d) { const u = mid[0] - x, v = mid[1] - y, l = Math.hypot(u, v); if (l > slack) { const n = ray(x + (u * slack) / l, y + (v * slack) / l, z); if (n < Infinity && n > g + 4 * slack) g = n; } } d = Math.min(d, g); } return Math.max(0, d); };
      const clear = F.nodes.every((a) => { const q = from(...node(a, 0)); return q[0] > (Math.abs(q[3]) < 0.3 ? -slack : -1e-3 * h0); }), beyond = k ? low - T.hi[2] - 1e-3 * h0 : top - T.lo[2] + 1e-3 * h0; let s = clear ? 0 : beyond, g = gap(s); if (g === Infinity && clear) { s = beyond; g = gap(s); } if (g === Infinity) throw new Error(`the ${k ? 'die' : 'punch'} does not stand ${k ? 'under' : 'over'} the workpiece: they would pass each other`); return s - way * g; };
    const shift = [bring(0), bring(1)], own = tools.map((t, k) => ({ at: (x, y, z) => t.at(x, y, z - shift[k]), walls: (x, y, z, b) => t.walls(x, y, z - shift[k], b) }));
    const hot = tempC > 40 || Boolean(spec.coldHeat), edot = (spec.ramSpeed || 100) / h0, opt = { friction: Number.isFinite(spec.friction) ? spec.friction : 0.1, hot, edot, top0: top, low0: low, V0: B.volume, cx: 0, cy: 0, keep: Boolean(spec.tools && (spec.punch || spec.die)) }, kept = []; for (let a = 0; a < N; a++) { opt.cx += X[3 * a] / N; opt.cy += X[3 * a + 1] / N; }
    const wide = [0, 1].map((d) => { let lo = Infinity, hi = -Infinity; for (let i = d; i < X.length; i += 3) { lo = Math.min(lo, X[i]); hi = Math.max(hi, X[i]); } return [lo - (hi - lo) / 2, hi + (hi - lo) / 2]; }), pts = [spec.punch, spec.die].map((q) => (q ? marks(q, wide.map((w) => w[0]), wide.map((w) => w[1])) : [])), brick = Math.cbrt(B.volume / els.length); let cutIn = 0; opt.brick = brick; if (pts[0].length + pts[1].length) opt.marks = pts.map((l, k) => l.map((p) => [p[0], p[1], p[2] + shift[k]]));
    let st = { X, vol0: els.map((e) => { let V = 0; for (let g = 0; g < 8; g++) V += jac(X, e, SHAPE[g]); return V; }), eps: new Float64Array(8 * els.length).fill(spec.eps0 || 0), T: new Float64Array(els.length).fill(tempC), cl: new Float64Array(8 * els.length) }, way = 0, why = '', last = null, cut = 1, rounds = 0; const curve = [], t0 = Date.now(), size0 = spec.fineSteps ? 0.0125 : 0.025;
    while (way < stroke * (1 - 1e-9)) {
      if (stop()) { why = 'stopped by you'; break; } const left = stroke - way; let dz = Math.min(left, size0 * (h0 - way) * cut); if (left - dz < 0.3 * dz) dz = left; const r = step(st, els, F, own, way + dz, dz, m, opt); rounds += r.rounds || 0;
      if (!r.why) { const o = Math.max(overlap(r.X, F.tri, pts[0], shift[0] - way - dz), overlap(r.X, F.tri, pts[1], shift[1])); if (o > 0.35 * brick) r.why = `a corner of the tool is finer than the bricks: it stands ${o.toFixed(2)} mm in the metal`; else cutIn = Math.max(cutIn, o); } if (r.why) { if (!/finer/.test(r.why) && cut > 0.13) { cut /= 2; st.last = null; continue; } why = r.why; break; } st = r; last = r; way += dz; cut = Math.min(1, cut * 1.5); curve.push([way, r.load / 1000]); if (opt.keep) kept.push({ way, kN: r.load / 1000, X: r.X, tri: F.tri, list: r.contact }); say(`${Math.round((100 * way) / stroke)} % · ${(r.load / 1000).toFixed(1)} kN`); await new Promise((ok) => setTimeout(ok, 0));
    }
    if (!last) throw new Error(`the calculation did not start: ${why}`); const back = release(last, els, F, m), e0 = Elastic(), P = last.X, wt = last.S.wt, peakAt = curve.reduce((a, q) => (q[1] > a[1] ? q : a)), box = [0, 1, 2].map((d) => { let lo = Infinity, hi = -Infinity; for (let i = d; i < P.length; i += 3) { lo = Math.min(lo, P[i]); hi = Math.max(hi, P[i]); } return hi - lo; }), nodal = (f) => toNodes(N, els, wt, f);
    const val = { peeq: nodal((i) => last.eps[i]), temp: nodal((i, ei) => last.T[ei]), damage: nodal((i) => last.cl[i] / (m.Ccrit || 0.7)), ...(back ? { stays: nodal((i) => e0.main(back.s, 6 * i).mises), tension: nodal((i) => e0.main(back.s, 6 * i).top), spring: Float64Array.from({ length: N }, (_, a) => Math.hypot(back.u[3 * a], back.u[3 * a + 1], back.u[3 * a + 2])) } : {}) }, max = (v) => v.reduce((a, b) => Math.max(a, b), -Infinity);
    const tools2 = kept.length ? Tools().all(spec, { kept, shift, size: brick }, say) : null, out = { reached: way / stroke, why, curve, peakKN: peakAt[1], endKN: curve[curve.length - 1][1], sideShare: last.side / last.load, volumeOff: last.V / B.volume - 1, meshOff: B.off, bricks: els.length, nodes: N, skew: last.low, deep: last.deep, overlap: cutIn, brick, size: box, height0: h0, shift, seconds: (Date.now() - t0) / 1000, rounds, steps: curve.length, touch: last.touch,
      max: Object.fromEntries(Object.entries(val).map(([k, v]) => [k, max(v)])), springback: back ? { far: back.far, height: back.up, left: back.left / last.load } : null, X: P, skin: F.skin, values: val, hot, matKey: spec.matKey || 'C1018', yieldMPa: m.yieldMPa || m.K * Math.pow(0.002, m.n) }; if (tools2) out.tools = tools2; return out;
  }
  /* the skin for the 3D view. unit: millimetres in one drawing unit */
  function surface(r, field = 'peeq', unit = 1) { const id = new Map(), positions = [], values = [], indices = [], v = r.values[field] || r.values.peeq, at = (a) => { if (!id.has(a)) { id.set(a, id.size); for (let d = 0; d < 3; d++) positions.push(r.X[3 * a + d] / unit); values.push(v[a]); } return id.get(a); }; for (const c of r.skin) { const q = c.map(at); indices.push(q[0], q[1], q[2]); if (q.length > 3) indices.push(q[0], q[2], q[3]); } return { positions, indices, values, displacements: [], mises: values, yieldMPa: r.yieldMPa }; }

  return { press, billet, surface, tree, distance, hits, inside, volume, MESH, kit: { plate, solidTool, marks, overlap, weights } };
})();

if (typeof module !== 'undefined') module.exports = SolidPress;
if (typeof window !== 'undefined') window.SolidPress = SolidPress;
