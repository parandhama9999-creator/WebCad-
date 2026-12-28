// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* What the solver of Forming Studio gave back, made visible: the section of the part in any time step as an even colour picture, the exact
 * value under the pointer, values along a line, and the part turned round its axis for the 3D view. Every value is interpolated inside the
 * element it belongs to; nothing is shown outside the metal. No DOM but the canvas that is handed in (webcad/tests/fea-view.test.js). */
'use strict';

const FeaView = (() => {
  const PER = 5;      // numbers per node in a time step: ux, uy, uz, von Mises, plastic strain

  /* res: answer of the desktop app; nBillet: nodes behind it belong to the dies */
  function model(res, nBillet = Infinity) {
    const keep = [], at = new Map();
    res.nodes.forEach((n, i) => { if (n.id <= nBillet) { at.set(n.id, keep.length); keep.push(i); } });
    const S = res.surface || {}, ids = S.node_ids || [], tris = [];
    for (let i = 0; i + 2 < (S.indices || []).length; i += 3) { const t = [0, 1, 2].map((k) => at.get(ids[S.indices[i + k]])); if (!t.includes(undefined)) tris.push(t); }
    const last = { time: res.last_time, data: res.nodes.flatMap((n) => [n.ux, n.uy, n.uz, n.mises, n.peeq]) };
    const frames = (res.frames && res.frames.length ? res.frames : [last]).map((f) => ({ time: f.time, nodes: keep.map((i) => { const n = res.nodes[i], d = f.data, o = i * PER; return { id: n.id, x: n.x, y: n.y, z: n.z, ux: d[o], uy: d[o + 1], uz: d[o + 2], mises: d[o + 3], peeq: d[o + 4] }; }) }));
    return { tris, frames };
  }

  /* result of a 3D job: the skin of the workpiece in every time step */
  function solidModel(res, nBillet) {
    const m = model({ ...res, surface: null }, nBillet), at = new Map(m.frames[0].nodes.map((n, i) => [n.id, i])), S = res.surface || {}; m.solid = true;
    for (let i = 0; i + 2 < (S.indices || []).length; i += 3) { const t = [0, 1, 2].map((k) => at.get(S.node_ids[S.indices[i + k]])); if (!t.includes(undefined)) m.tris.push(t); }
    return m;
  }
  function solidSurface(m, f) {
    const N = m.frames[f].nodes, S = { positions: [], displacements: [], mises: [], peeq: [], disp_mag: [], indices: [], src: [] }, at = new Map();
    for (const t of m.tris) for (const i of t) { if (!at.has(i)) { const n = N[i]; at.set(i, at.size); S.src.push(i); S.positions.push(n.x, n.y, n.z); S.displacements.push(n.ux, n.uy, n.uz); S.mises.push(n.mises); S.peeq.push(n.peeq); S.disp_mag.push(Math.hypot(n.ux, n.uy, n.uz)); } S.indices.push(at.get(i)); }
    return S;
  }

  const inside = (a, b, c, x, y) => {
    const d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]); if (Math.abs(d) < 1e-14) return null;
    const u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / d, v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / d, e = -1e-9;
    return u >= e && v >= e && 1 - u - v >= e ? [u, v, 1 - u - v] : null;
  };
  const now = (n) => [n.x + n.ux, n.y + n.uy];

  /* everything known at a place of the formed section (radius, height); null outside the metal */
  function sample(m, f, r, z) {
    const N = m.frames[f].nodes, x = Math.abs(r);
    for (const [i, j, k] of m.frames[f].tris || m.tris) {
      const w = inside(now(N[i]), now(N[j]), now(N[k]), x, z); if (!w) continue;
      const mix = (q) => w[0] * N[i][q] + w[1] * N[j][q] + w[2] * N[k][q];
      return { r: x, z, x: mix('x'), y: mix('y'), ux: mix('ux'), uy: mix('uy'), uz: 0, mises: mix('mises'), peeq: mix('peeq') };
    }
    return null;
  }
  /* n + 1 places on the line from a to b; places outside the metal have no sample */
  function path(m, f, a, b, n = 60) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return Array.from({ length: n + 1 }, (_, i) => ({ s: (L * i) / n, at: sample(m, f, a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n) }));
  }
  /* smallest and largest value of a field in all time steps, so that the colours mean the same from the first to the last */
  function range(m, of) { let lo = Infinity, hi = -Infinity; for (const f of m.frames) for (const n of f.nodes) { const v = of(n); if (v < lo) lo = v; if (v > hi) hi = v; } return [lo, hi]; }
  const bounds = (m, frames = m.frames) => { const b = [Infinity, -Infinity, 0]; for (const f of frames) for (const n of f.nodes) { const [x, y] = now(n); b[0] = Math.min(b[0], y); b[1] = Math.max(b[1], y); b[2] = Math.max(b[2], x); } return { minZ: b[0], maxZ: b[1], maxR: b[2] }; };

  /* 0 .. 1 -> blue, green, yellow, red */
  const cl = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
  const jet = (t) => [255 * cl(1.5 - Math.abs(4 * t - 3)), 255 * cl(1.5 - Math.abs(4 * t - 2)), 255 * cl(1.5 - Math.abs(4 * t - 1))];

  /* paints the section and its mirror image; box = { x, y, w, h } of the canvas. Gives back how to get from a pixel to the part. */
  function paint(ctx, m, f, of, { lo, hi, flip = false, cut = -Infinity, box }) {
    const B = bounds(m), N = m.frames[f].nodes, k = Math.min(box.w / Math.max(1e-6, 2 * B.maxR), box.h / Math.max(1e-6, B.maxZ - B.minZ));
    const ox = box.x + box.w / 2, oy = box.y + box.h / 2 + ((B.minZ + B.maxZ) / 2) * k, img = ctx.getImageData(box.x, box.y, box.w, box.h), D = img.data, span = Math.max(1e-12, hi - lo);
    for (const t of m.frames[f].tris || m.tris) {
      const n = t.map((i) => N[i]), v = n.map(of), p = n.map((q) => { const c = now(q); return [ox + c[0] * k, oy - c[1] * k]; });
      const x0 = Math.max(box.x, Math.floor(Math.min(...p.map((q) => q[0])))), x1 = Math.min(box.x + box.w - 1, Math.ceil(Math.max(...p.map((q) => q[0])))), y0 = Math.max(box.y, Math.floor(Math.min(...p.map((q) => q[1])))), y1 = Math.min(box.y + box.h - 1, Math.ceil(Math.max(...p.map((q) => q[1]))));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const w = inside(p[0], p[1], p[2], x, y); if (!w) continue;
        const val = w[0] * v[0] + w[1] * v[1] + w[2] * v[2], c = val < cut ? [71, 85, 105] : jet(flip ? 1 - (val - lo) / span : (val - lo) / span);
        for (const px of [x, Math.round(2 * ox - x)]) { if (px < box.x || px >= box.x + box.w) continue; const o = ((y - box.y) * box.w + px - box.x) * 4; D[o] = c[0]; D[o + 1] = c[1]; D[o + 2] = c[2]; D[o + 3] = 255; }
      }
    }
    ctx.putImageData(img, box.x, box.y);
    return { k, toPart: (x, y) => [(x - ox) / k, (oy - y) / k], toPixel: (r, z) => [ox + r * k, oy - z * k] };
  }

  /* the section turned round its axis, a quarter left open so that the inside can be seen: a surface for the 3D view (axis = Z) */
  function revolve(m, f, steps = 36, turn = 1.5 * Math.PI) {
    const N = m.frames[f].nodes, S = { positions: [], displacements: [], mises: [], peeq: [], disp_mag: [], indices: [], src: [] };
    const put = (i, a) => { const n = N[i], c = Math.cos(a), s = Math.sin(a); S.positions.push(n.x * c, n.x * s, n.y); S.displacements.push(n.ux * c, n.ux * s, n.uy); S.mises.push(n.mises); S.peeq.push(n.peeq); S.disp_mag.push(Math.hypot(n.ux, n.uy)); S.src.push(i); return S.src.length - 1; };
    /* the outline: edges that belong to one triangle only */
    const T = m.frames[f].tris || m.tris, edges = new Map(); for (const t of T) for (let e = 0; e < 3; e++) { const a = t[e], b = t[(e + 1) % 3], key = a < b ? `${a},${b}` : `${b},${a}`; edges.set(key, edges.has(key) ? null : [a, b]); }
    const row = (i) => Array.from({ length: steps + 1 }, (_, q) => put(i, (turn * q) / steps));      // every edge has points of its own, so that corners stay sharp
    for (const e of edges.values()) { if (!e || (N[e[0]].x < 1e-9 && N[e[1]].x < 1e-9)) continue; const A = row(e[0]), B = row(e[1]); for (let q = 0; q < steps; q++) S.indices.push(A[q], B[q], B[q + 1], A[q], B[q + 1], A[q + 1]); }
    for (const a of [0, turn]) { const face = new Map(), id = (i) => { if (!face.has(i)) face.set(i, put(i, a)); return face.get(i); }; for (const t of T) S.indices.push(...t.map(id)); }
    return S;
  }

  return { model, solidModel, solidSurface, sample, path, range, bounds, paint, revolve, jet };
})();

if (typeof module !== 'undefined') module.exports = FeaView;
if (typeof window !== 'undefined') window.FeaView = FeaView;
