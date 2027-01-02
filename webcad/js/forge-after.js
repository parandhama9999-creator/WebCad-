// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* What follows from a blow that was pressed (forge-tools.js), with Cadora's own solvers only:
 *   - toolStress: the pressures on punch and extrusion die are put on an elastic insert in its ring (elastic-solver.js)
 *   - springBack: the forces of the tools are taken off the finished metal, which moves back elastically
 *   - folds: places where the free surface closes on itself on the way
 * One way only: the bent tool does not change the flow of the metal. Pure (webcad/tests/forge-after.test.js). Millimetres, newton, MPa. */
'use strict';

const ForgeAfter = (() => {
  const load = (g, f) => { if (typeof window !== 'undefined' && window[g]) return window[g]; try { if (typeof require !== 'undefined') return require(f); } catch (e) { /* not there */ } return null; };
  const Head = () => load('FeaHead', './fea-head.js'), Elastic = () => load('ElasticSolver', './elastic-solver.js'), Coupled = () => load('CoupledToolFea', './coupled-tool-fea.js'), Life = () => load('ToolLife', './tool-life.js'), Advice = () => load('ToolAdvice', './tool-advice.js');
  const CARBIDE = { E: 540000, nu: 0.22 }, STEEL = { E: 210000, nu: 0.3 }, SECTOR = Math.PI / 6, THIN = Math.PI / 90, lerp = (a, b, t) => a + (b - a) * t;

  /* ---------------- pressure of the metal on a tool ----------------
   * skin of the metal as quads with pressure and rubbing per area; side 0: punch, 1: die. Answers (x, y, z) → [pressure, rubbing x, y, z] of the nearest place, or null */
  function pressures(frame, side) {
    const b = frame.body, N = b.nr + 1, S = N * (b.nz + 1), P = b.planes.length, th = b.planes.map((_, j) => (SECTOR * j) / (P - 1)), at = (a) => { const j = Math.floor(a / S), [r, z] = b.planes[j].p[a % S]; return [r * Math.cos(th[j]), r * Math.sin(th[j]), z]; };
    const v = new Map(); for (const c of frame.touch) { const f = c.f[side] || [0, 0, 0], p = c.p[side] / c.area; v.set(c.a, { x: at(c.a), p, f: f.map((q) => q / c.area) }); }
    const quads = [], add = (l) => { const q = l.map((a) => v.get(a)); if (q.some((n) => n && n.p > 0)) { const x = q.map((n) => n.x), m = [0, 1, 2].map((d) => (x[0][d] + x[1][d] + x[2][d] + x[3][d]) / 4); quads.push({ q, m, R: Math.max(...x.map((n) => Math.hypot(n[0] - m[0], n[1] - m[1], n[2] - m[2]))) }); } };
    for (let j = 0; j + 1 < P; j++) { for (let i = 0; i < b.nr; i++) for (const k of [0, b.nz]) add([[j, i], [j, i + 1], [j + 1, i + 1], [j + 1, i]].map(([a, c]) => a * S + c + k * N)); for (let k = 0; k < b.nz; k++) add([[j, k], [j, k + 1], [j + 1, k + 1], [j + 1, k]].map(([a, c]) => a * S + b.nr + c * N)); }
    const near = (X, x, y, z, far) => {      // nearest point in two triangles of every quad
      let best = far * far, out = null; for (const { q, m, R } of quads) { const dm = Math.hypot(m[0] - x, m[1] - y, m[2] - z) - R; if (dm > 0 && dm * dm > best) continue; for (const t of [[0, 1, 2], [0, 2, 3]]) { const [A, B, C] = t.map((i) => q[i]), w = inTri([x, y, z], A.x, B.x, C.x), d = [0, 1, 2].reduce((s, i) => s + (w[0] * A.x[i] + w[1] * B.x[i] + w[2] * C.x[i] - X[i]) ** 2, 0); if (d < best) { best = d; out = [w[0] * A.p + w[1] * B.p + w[2] * C.p, ...[0, 1, 2].map((i) => w[0] * A.f[i] + w[1] * B.f[i] + w[2] * C.f[i])]; } } } return out;
    };
    return { near: (x, y, z, far) => near([x, y, z], x, y, z, far), total: [...v.values()].length ? frame.touch.reduce((s, c) => { const f = c.f[side] || [0, 0, 0]; return s + f[2]; }, 0) : 0 };
  }
  /* weights of the nearest point in a triangle */
  function inTri(p, a, b, c) {
    const s = (u, v) => [u[0] - v[0], u[1] - v[1], u[2] - v[2]], d = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2], ab = s(b, a), ac = s(c, a), ap = s(p, a), d1 = d(ab, ap), d2 = d(ac, ap); if (d1 <= 0 && d2 <= 0) return [1, 0, 0];
    const bp = s(p, b), d3 = d(ab, bp), d4 = d(ac, bp); if (d3 >= 0 && d4 <= d3) return [0, 1, 0]; const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3 || 1); return [1 - v, v, 0]; }
    const cp = s(p, c), d5 = d(ab, cp), d6 = d(ac, cp); if (d6 >= 0 && d5 <= d6) return [0, 0, 1]; const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6 || 1); return [1 - w, 0, w]; }
    const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + d5 - d6 || 1); return [0, 1 - w, w]; } const k = 1 / (va + vb + vc || 1); return [1 - (vb + vc) * k, vb * k, vc * k];
  }

  /* ---------------- meshes ---------------- */
  /* points along a line, close together at its corners; every corner of the line gets a point of its own. marks: corners (index) */
  function along(line, size, fine) {
    const out = [line[0]]; for (let i = 1; i < line.length; i++) { const a = line[i - 1], b = line[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 1e-9) continue; const ends = (i > 1 ? 1 : 0) + (i < line.length - 1 ? 1 : 0), s = [0]; let x = 0; while (x < l - 1e-9) { const near = Math.min(i > 1 ? x : Infinity, i < line.length - 1 ? l - x : Infinity); x += ends ? Math.min(size, Math.max(fine, 0.35 * near)) : size; s.push(Math.min(x, l)); } const k = l / x; for (let q = 1; q < s.length; q++) { const t = Math.min(1, (q === s.length - 1 ? l : s[q] * k) / l); out.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t)]); } } return out;
  }
  const steps = (n, first) => { let lo = 1, hi = 3; const sum = (q) => (Math.abs(q - 1) < 1e-9 ? n : (q ** n - 1) / (q - 1)); for (let i = 0; i < 60; i++) { const q = (lo + hi) / 2; if (first * sum(q) < 1) lo = q; else hi = q; } const q = first * n >= 1 ? 1 : lo, o = [0]; let s = 0; for (let i = 0; i < n; i++) { s += q ** i; o.push(s); } return o.map((v) => v / s); };

  /* inner corners of the cavity with a radius: in a sharp one the stress has no upper limit. The same number of points in every plane; like: the corners are chosen in the first plane */
  function rounded(o, R, like = o, n = 6) {
    const out = [o[0]]; for (let i = 1; i < o.length - 1; i++) {
      const U = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l, l]; }, u0 = U(like[i - 1], like[i]), v0 = U(like[i], like[i + 1]), turn = u0[0] * v0[1] - u0[1] * v0[0], u = U(o[i], o[i - 1]), v = U(o[i], o[i + 1]); if (!(turn < -0.2)) { out.push(o[i]); continue; }
      const half = Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1]))) / 2, t = Math.min(R / Math.tan(half), 0.45 * u[2], 0.45 * v[2]), rr = t * Math.tan(half), m = [u[0] + v[0], u[1] + v[1]], l = Math.hypot(...m) || 1, C = [o[i][0] + (m[0] / l) * (rr / Math.sin(half)), o[i][1] + (m[1] / l) * (rr / Math.sin(half))], a = Math.atan2(o[i][1] + u[1] * t - C[1], o[i][0] + u[0] * t - C[0]); let d = Math.atan2(o[i][1] + v[1] * t - C[1], o[i][0] + v[0] * t - C[0]) - a; d = ((((d + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI; for (let k = 0; k <= n; k++) out.push([C[0] + rr * Math.cos(a + (d * k) / n), C[1] + rr * Math.sin(a + (d * k) / n)]);
    } out.push(o.at(-1)); return out;
  }
  /* a punch with a cavity: lines(t) outline [r, z] from the outside to the axis, z upwards from its face. Rows go from the cavity to the back, columns from the axis to the outside of the ring */
  function punchMesh(lines, th, t, thick, detail, R0) {
    const I = t.insertOD / 2, R = t.ringOD / 2, raw = (a) => { const o = lines(a).slice(1).filter((q, i, l) => !i || Math.hypot(q[0] - l[i - 1][0], q[1] - l[i - 1][1]) > 1e-6); return [[I, 0], ...o].reverse(); }, face = (a) => rounded(raw(a), R0, raw(th[0])), deep = Math.max(...face(0).map((q) => q[1])), H = deep + thick, size = I / detail, base = face(th[0]);
    /* the same shares of every piece of the outline in every plane, so that the lines meet the corners everywhere */
    const mark = along(base, size, Math.min(size / 5, R0 / 3)), seg = []; { let s = 0; for (const p of mark) { while (s < base.length - 2) { const a = base[s], b = base[s + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (Math.hypot(p[0] - a[0], p[1] - a[1]) > l + 1e-7 || Math.hypot(p[0] - b[0], p[1] - b[1]) < 1e-7) s++; else break; } const a = base[s], b = base[s + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; seg.push([s, Math.min(1, Math.hypot(p[0] - a[0], p[1] - a[1]) / l)]); } }
    const ni = mark.length - 1, nk = Math.max(8, Math.round(H / size)), up = steps(nk, Math.min(0.2 / detail, (0.35 * R0) / H)), ring = Math.max(5, Math.round(detail / 2)), back = mark.map((_, i) => i / ni);
    const planes = th.map((a) => { const f = face(a), lo = seg.map(([s, q]) => [lerp(f[s][0], f[s + 1][0], q), lerp(f[s][1], f[s + 1][1], q)]), side = up.map((q) => [I, q * H]), top = back.map((q) => [q * I, H]), even = up.map((_, k) => [I, (k / nk) * H]), f0 = Head().fill(lo, even, top, ni, nk), o = [], p = [];
      /* smooth lines from the cavity to the back first, then the points on them close together at the cavity */
      for (let i = 0; i <= ni; i++) Head().evenly(Array.from({ length: nk + 1 }, (_, k) => f0[i + k * (ni + 1)]), nk, (x) => up[Math.round(x * nk)]).forEach((q, k) => { p[i + k * (ni + 1)] = q; }); for (let k = 0; k <= nk; k++) { for (let i = 0; i <= ni; i++) o.push(p[i + k * (ni + 1)]); for (let i = 1; i <= ring; i++) o.push([lerp(I, R, i / ring), side[k][1]]); } return o; });
    const nr = ni + ring; return { nr, nz: nk, th, planes, part: (i) => (i < ni ? 0 : 1), hold: (i, k) => k === nk, face: Array.from({ length: ni }, (_, i) => [i, i + 1]), first: (i) => i, joint: ni };
  }
  /* a die with a bore: line [r, z] from below upwards. Columns go from the bore to the outside of the ring */
  function dieMesh(line, th, t, detail) {
    const I = t.insertOD / 2, R = t.ringOD / 2, size = I / detail, b = along(line, size * 1.4, size / 6), nk = b.length - 1, ni = Math.round(detail * 0.9), out = steps(ni, 0.3 / detail), ring = Math.max(5, Math.round(detail / 2)), p = [];
    for (let k = 0; k <= nk; k++) { for (let i = 0; i <= ni; i++) p.push([lerp(b[k][0], I, out[i]), b[k][1]]); for (let i = 1; i <= ring; i++) p.push([lerp(I, R, i / ring), b[k][1]]); }
    return { nr: ni + ring, nz: nk, th, planes: th.map(() => p), part: (i) => (i < ni ? 0 : 1), hold: (i, k) => k === 0, bore: true, joint: ni };
  }

  /* heights at which the rows of a pocket with a bore behind it reach the ring: those of its floor fan out below it, so that no row crosses another */
  function fan(mark, H) {
    let w = 0; const in_ = mark.map((q, i) => { if (i) w += Math.max(0, mark[i - 1][0] - q[0]); return w; }), end = in_.findIndex((v) => v > w - 1e-6), z = mark[end][1];
    return mark.map((q, i) => (i <= end ? q[1] + in_[i] : z + w + ((q[1] - z) / (H - z)) * (H - z - w)));
  }
  /* A punch whose insert is split at the bottom of its cavity, a hexagon or a round pocket: the hole goes through the ring insert, a pin in it closes the cavity. Columns go from the cavity to the outside of
   * the ring, rows from the face to the back. Without the closed corner nothing pulls the insert apart there */
  function caseMesh(lines, th, t, thick, detail, R0, own) {
    const I = t.insertOD / 2, R = t.ringOD / 2, raw = (a) => { if (own) return own; const o = lines(a).slice(1).filter((q, i, l) => !i || Math.hypot(q[0] - l[i - 1][0], q[1] - l[i - 1][1]) > 1e-6), deep = Math.max(...o.map((q) => q[1])), wall = o.slice(0, -1); while (wall.length > 2 && wall[wall.length - 1][1] > deep - 1e-6 && wall[wall.length - 2][0] - wall[wall.length - 1][0] > 1e-3) wall.pop(); const w = wall[wall.length - 1]; return [...wall, [w[0], deep + thick]]; };
    const face = (a) => rounded(raw(a), R0, raw(th[0])), base = face(th[0]), H = base[base.length - 1][1], size = I / detail, mark = along(base, size * 1.2, Math.min(size / 5, R0 / 3)), seg = []; { let s = 0; for (const p of mark) { while (s < base.length - 2) { const a = base[s], b = base[s + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (Math.hypot(p[0] - a[0], p[1] - a[1]) > l + 1e-7 || Math.hypot(p[0] - b[0], p[1] - b[1]) < 1e-7) s++; else break; } const a = base[s], b = base[s + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; seg.push([s, Math.min(1, Math.hypot(p[0] - a[0], p[1] - a[1]) / l)]); } }
    let way = 0; const far = mark.map((q, i) => { if (i) way += Math.hypot(q[0] - mark[i - 1][0], q[1] - mark[i - 1][1]); return way; }), side = own ? fan(mark, H) : mark.map((q, k) => 0.5 * ((far[k] / way) * H + q[1])), nk = mark.length - 1, ni = Math.round(detail * 1.1), out = steps(ni, 0.25 / detail), ring = Math.max(5, Math.round(detail / 2));
    const planes = th.map((a) => { const f = face(a), p = []; seg.forEach(([s, q], k) => { const w = [lerp(f[s][0], f[s + 1][0], q), lerp(f[s][1], f[s + 1][1], q)]; for (let i = 0; i <= ni; i++) p.push([lerp(w[0], I, out[i]), lerp(w[1], side[k], out[i])]); for (let i = 1; i <= ring; i++) p.push([lerp(I, R, i / ring), side[k]]); }); return p; });
    return { nr: ni + ring, nz: nk, th, planes, part: (i) => (i < ni ? 0 : 1), hold: (i, k) => k === nk, bore: true, joint: ni };
  }

  /* forces on the nodes of the tool, from the pressure of the metal. The sum along the axis is set to the load of the blow */
  function put(model, frame, side, lift, want) {
    const { nr, nz, th, planes } = model, N = nr + 1, S = N * (nz + 1), P = pressures(frame, side), forces = new Map(), rows = model.bore ? Array.from({ length: nz }, (_, k) => [k * N, (k + 1) * N]) : model.face, full = Math.abs(th.at(-1) - SECTOR) < 1e-9, L = th.length - 1, sz = Math.max(...frame.body.planes[0].p.map((q) => q[0])), layers = frame.body.planes.length - 1; let sum = 0, top = 0, all = 0;
    const X = (j, q) => { const [r, z] = planes[j][q]; return [r * Math.cos(th[j]), r * Math.sin(th[j]), z]; }, gauss = [-1, 1].map((q) => q / Math.sqrt(3)), looks = full ? [null] : Array.from({ length: layers }, (_, j) => (SECTOR * (j + 0.5)) / layers);      // round: the mean all the way round
    for (let j = 0; j < L; j++) for (const [a, b] of rows) {
      const c = [[j, a], [j, b], [j + 1, b], [j + 1, a]], x = c.map(([p, q]) => X(p, q)), ids = c.map(([p, q]) => p * S + q);
      for (const u of gauss) for (const v of gauss) {
        const s = [(1 - u) * (1 - v), (1 + u) * (1 - v), (1 + u) * (1 + v), (1 - u) * (1 + v)].map((q) => q / 4), du = [-(1 - v), 1 - v, 1 + v, -(1 + v)].map((q) => q / 4), dv = [-(1 - u), -(1 + u), 1 + u, 1 - u].map((q) => q / 4), m = (w) => [0, 1, 2].map((d) => x.reduce((t, q, i) => t + w[i] * q[d], 0)), at = m(s), g = m(du), h = m(dv); let n = [g[1] * h[2] - g[2] * h[1], g[2] * h[0] - g[0] * h[2], g[0] * h[1] - g[1] * h[0]]; const ar = Math.hypot(...n); if (ar < 1e-14) continue; n = n.map((q) => q / ar);
        /* into the tool: a punch lies above its face, a die outside its bore */
        const r = Math.hypot(at[0], at[1]) || 1e-9, t = Math.atan2(at[1], at[0]), f = [0, 0, 0];
        for (const w of looks) {
          const y = w == null ? at : [r * Math.cos(w), r * Math.sin(w), at[2]], hit = P.near(y[0], y[1], y[2] + lift, 0.12 * sz); if (!hit || !(hit[0] > 0)) continue; const back = w == null ? 0 : t - w, q = [-hit[1], -hit[2], -hit[3]], F = [q[0] * Math.cos(back) - q[1] * Math.sin(back), q[0] * Math.sin(back) + q[1] * Math.cos(back), q[2]], out = Math.sign(F[0] * n[0] + F[1] * n[1] + F[2] * n[2]) || 1, press = F[0] * n[0] * out + F[1] * n[1] * out + F[2] * n[2] * out;
          /* pressure square to the face of the tool, rubbing along it */
          const p = hit[0]; top = Math.max(top, p); for (let d = 0; d < 3; d++) f[d] += (p * n[d] * out + (F[d] - press * n[d] * out)) / looks.length;
        }
        sum += f[2] * ar; all += Math.hypot(...f) * ar; ids.forEach((q, i) => { const o = forces.get(q) || [0, 0, 0]; for (let d = 0; d < 3; d++) o[d] += f[d] * ar * s[i]; forces.set(q, o); });
      }
    }
    const angle = th.at(-1) - th[0], goal = (want * angle) / (2 * Math.PI), k = Math.abs(sum) > 1e-9 ? goal / Math.abs(sum) : 0; return { forces, k, top, axial: sum / angle };
  }

  /* one tool: rest (fit only) and the loads. Answers the highest numbers and where they are */
  function numbers(model, answers) {
    const E = Elastic(), N = model.nr + 1, S = N * (model.nz + 1), P = model.th.length;
    return answers.map((r) => {
      const best = (m) => { const o = { tension: -Infinity, mises: 0, low: 0 }; for (let a = 0; a < P * S; a++) { if (!r.used[m][a]) continue; const v = E.main(r.s[m], 6 * a), [x, z] = model.planes[Math.floor(a / S)][a % S]; if (v.top > o.tension) { o.tension = v.top; o.at = [x, z, model.th[Math.floor(a / S)]]; } if (v.mises > o.mises) { o.mises = v.mises; o.atMises = [x, z]; } o.low = Math.min(o.low, v.low); } return o; };
      return { insert: best(0), ring: best(1) };
    });
  }
  /* the stress cycle that tires the insert most: at every place the highest tension under load, and what stands in the same direction with the fit only */
  function cycle(model, rest, full) {
    const E = Elastic(), L = Life(), S = (model.nr + 1) * (model.nz + 1), P = model.th.length, s = full.s[0], q = rest.s[0]; let best = null; if (!L) return null;
    for (let a = 0; a < P * S; a++) {
      if (!full.used[0][a]) continue; const o = 6 * a, top = E.main(s, o).top; if (!(top > 0) || (best && Math.sqrt(top * (top + 4000)) < best.eq)) continue;
      const n = direction(s, o, top), low = n[0] * n[0] * q[o] + n[1] * n[1] * q[o + 1] + n[2] * n[2] * q[o + 2] + 2 * (n[0] * n[1] * q[o + 3] + n[1] * n[2] * q[o + 4] + n[2] * n[0] * q[o + 5]), eq = L.equal(top, low);
      if (!best || eq > best.eq) { const [r, z] = model.planes[Math.floor(a / S)][a % S]; best = { top, low, eq, at: [r, z] }; }
    } return best;
  }
  /* direction of the highest tension t: the longest cross product of two rows of (stress - t) */
  function direction(s, o, t) {
    const A = [[s[o] - t, s[o + 3], s[o + 5]], [s[o + 3], s[o + 1] - t, s[o + 4]], [s[o + 5], s[o + 4], s[o + 2] - t]]; let b = [1, 0, 0], l = 0;
    for (const [i, k] of [[0, 1], [1, 2], [2, 0]]) { const u = A[i], v = A[k], c = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], m = Math.hypot(...c); if (m > l) { l = m; b = c; } }
    if (l > 1e-9 * t * t) return b.map((v) => v / l); const row = A.reduce((m, v) => (Math.hypot(...v) > Math.hypot(...m) ? v : m)), h = Math.abs(row[0]) < 0.6 * Math.hypot(...row) ? [1, 0, 0] : [0, 1, 0], c = [row[1] * h[2] - row[2] * h[1], row[2] * h[0] - row[0] * h[2], row[0] * h[1] - row[1] * h[0]], m = Math.hypot(...c); return m > 0 ? c.map((v) => v / m) : [1, 0, 0];      // the same tension in two directions: any of them
  }
  function toolStress(t, blow, T, run, opt = {}) {
    if (t.kind === 'heading') return t.seat ? pocketStress(t, run, opt) : headingDieStress(t, run, opt);
    if (t.kind === 'pin') return pinStress(t, run, opt);
    const R0 = opt.R0 || Math.max(0.3, 0.03 * (blow.size || 0)), punch = t.kind !== 'extrude' && !t.sliding, hex = punch && blow.hex, detail = opt.detail || (hex ? 11 : 20), edge = opt.layers || 9, th = hex ? Array.from({ length: edge + 1 }, (_, j) => SECTOR * (1 - (1 - j / edge) ** 1.8)) : [0, THIN], frames = run.frames.filter((f) => f.touch); if (!frames.length) return null;
    const kN = (f) => run.force.reduce((m, q) => (Math.abs(q[0] - f.way) < Math.abs(m[0] - f.way) ? q : m))[1], hard = frames.reduce((m, f) => (kN(f) > kN(m) ? f : m)), early = frames.filter((f) => f.way <= 0.955 * run.stroke).reduce((m, f) => (!m || kN(f) > kN(m) ? f : m), null) || hard;
    const thick = Math.max(6, t.insertOD * 0.3), split = Boolean(t.split && punch), free = t.sliding || split, mesh = split ? caseMesh((a) => T.punch(a), th, t, thick, detail, R0) : punch ? punchMesh((a) => { const l = T.punch(a); return l; }, th, t, thick, detail, R0) : dieMesh(t.sliding ? [...T.die.slice(1, 3), [t.small / 2, t.depth + t.guide]] : [...T.die.slice(0, -1)], th, t, detail), joint = t.insertOD / 2;
    if (t.sliding) mesh.hold = (i, k) => k === mesh.nz;
    const model = { ...mesh, mats: [CARBIDE, { ...STEEL, small: t.fitRadius / joint }] }, on = (x) => frames.reduce((m, f) => (Math.abs(f.way / run.stroke - x) < Math.abs(m.way / run.stroke - x) ? f : m)), way = opt.grow ? [0.3, 0.5, 0.7, 0.85].map(on).filter((f, i, l) => l.indexOf(f) === i && f !== hard && f !== early) : [], put2 = [hard, early].map((f) => { const q = put(mesh, f, punch ? 0 : 1, punch ? f.rim : 0, kN(f) * 1000); return { ...q, ...(free ? { k: 1 } : {}), kN: kN(f), way: f.way }; });      // the sleeve carries only a part of the load of the blow: its pressures are taken as they are
    const scaled = put2.map((q) => { const k = free ? 1 : q.k > 0.5 && q.k < 2 ? q.k : 0; return k ? [...q.forces].map(([a, f]) => [a, f.map((v) => v * k)]) : null; }); if (scaled.some((q) => !q)) return { why: 'the pressure on the tool and the load do not agree', share: put2.map((q) => q.k) };
    /* on the way: places where pressure and load do not agree yet are left out */
    const ups = way.map((f) => { const q = put(mesh, f, punch ? 0 : 1, punch ? f.rim : 0, kN(f) * 1000); const k = free ? 1 : q.k; return k > 0.5 && k < 2 ? { way: f.way, load: [...q.forces].map(([a, v]) => [a, v.map((x) => x * k)]) } : null; }).filter(Boolean);
    const ans = Elastic().solve(model, [[], ...scaled, ...ups.map((q) => q.load)]), [rest, full, soon, ...rise] = numbers(model, ans), high = (q) => Math.max(0, q.insert.tension);
    const grow = opt.grow ? [[0, high(rest)], ...ups.map((q, i) => [q.way / run.stroke, high(rise[i])]), ...(early === hard ? [] : [[early.way / run.stroke, high(soon)]]), [hard.way / run.stroke, high(full)]].sort((p, q) => p[0] - q[0]).filter((q, i, l) => !i || q[0] > l[i - 1][0]) : null;
    /* how far the cavity opens where the metal leaves it: movement outwards of the wall from rest to load */
    let open = 0; if (punch && !split) { const w = hex ? blow.size / 2 : null, z0 = blow.depth * 0.5; let near = Infinity; mesh.face.forEach(([i]) => { const [r, z] = mesh.planes[0][i]; if ((!w || Math.abs(r - w) < 0.02) && Math.abs(z - z0) < near && z > 0.02) { near = Math.abs(z - z0); open = ans[1].u[3 * i] - ans[0].u[3 * i]; } }); }
    return { station: t.station, kind: t.kind, ...(t.sliding ? { sliding: true } : {}), name: t.name, ...(split ? { split: true, padMPa: Math.max(0, (put2[0].kN * 1000 - 2 * Math.PI * Math.abs(put2[0].axial)) / ((hex ? Math.sqrt(3) / 2 : Math.PI / 4) * blow.size ** 2)) } : {}), kN: put2[0].kN, kNearly: put2[1].kN, share: put2.map((q) => q.k), pressure: put2[0].top * put2[0].k, rest, full, soon, cycle: cycle(model, ans[0], ans[1]), ...(grow ? { grow, cycleSoon: cycle(model, ans[0], ans[2]) } : {}), slide: Life() ? Life().slide(run, punch ? 0 : 1) : null, open, corner: punch ? R0 : 0, ...(opt.keep ? { model, ans } : {}) };
  }

  /* mean pressure of the metal on the flat floor of a pocket, MPa */
  function floorOf(f, r0, R) { const b = f.body, S = (b.nr + 1) * (b.nz + 1); let F = 0; for (const c of f.touch) { const q = c.f && c.f[1], at = b.planes[Math.floor(c.a / S)].p[c.a % S]; if (q && at[0] > r0 && at[1] < 0.05 * R) F += Math.abs(q[2]); } return (F * 2 * Math.PI) / SECTOR / (Math.PI * (R * R - r0 * r0)); }
  /* A die that holds the head in a pocket or on a cone, with the bore of the shank behind it: the calculated pressures of the metal on floor and wall. They are taken as they are, because the
   * shank and the pin behind it carry a part of the load. What the shank itself presses on its bore is not in it */
  function pocketStress(t, run, opt = {}) {
    const frames = run.frames.filter((f) => f.touch); if (!frames.length) return null;
    const kN = (f) => run.force.reduce((m, q) => (Math.abs(q[0] - f.way) < Math.abs(m[0] - f.way) ? q : m))[1], hard = frames.reduce((m, f) => (kN(f) > kN(m) ? f : m)), early = frames.filter((f) => f.way <= 0.955 * run.stroke).reduce((m, f) => (!m || kN(f) > kN(m) ? f : m), null) || hard;
    const r0 = t.bore / 2, top = t.seat.deep, L = Math.max(6, 1.5 * t.bore, t.seat.wide - t.bore), R0 = opt.R0 || t.seat.R || Math.max(0.3, 0.05 * t.seat.wide), wall = t.seat.line.filter((q, i) => i && !(q[1] < 1e-6 && Math.abs(q[0] - r0) < 0.05)), down = t.split ? [[t.seat.wide / 2, 0], [t.seat.wide / 2, top + L]] : rounded([[r0, top + L], [r0, top], ...wall.map(([r, z]) => [r, top - z])], R0).reverse();      // split: the pocket goes through its insert, its floor is the face of the insert with the bore below
    const th = [0, THIN], up = caseMesh(() => down, th, t, 0, opt.detail || 18, R0, down), N = up.nr + 1, nk = up.nz, mesh = { ...up, planes: up.planes.map((p) => Array.from({ length: p.length }, (_, a) => { const q = p[(nk - Math.floor(a / N)) * N + (a % N)]; return [q[0], top - q[1]]; })), hold: (i, k) => k === 0 };
    const model = { ...mesh, mats: [CARBIDE, { ...STEEL, small: t.fitRadius / (t.insertOD / 2) }] }, loads = [hard, early].map((f) => { const q = put(mesh, f, 1, 0, kN(f) * 1000); return { ...q, kN: kN(f) }; });
    if (!loads[0].forces.size) return { why: 'no pressure on the pocket' }; const ans = Elastic().solve(model, [[], ...loads.map((q) => [...q.forces])]), [rest, full, soon] = numbers(model, ans);
    return { station: t.station, kind: t.kind, pocket: true, ...(t.split ? { split: true, padMPa: floorOf(hard, r0, t.seat.wide / 2) } : {}), ...(t.socket ? { socket: true } : {}), name: t.name, kN: loads[0].kN, kNearly: loads[1].kN, share: [1, 1], pressure: loads[0].top, rest, full, soon, cycle: cycle(model, ans[0], ans[1]), slide: Life() ? Life().slide(run, 1) : null, open: 0, corner: R0, ...(opt.keep ? { model, ans } : {}) };
  }

  /* heading die bore + under-head clamping pressure via shrink-fit carbide + steel sleeve elastic model */
  function headingDieStress(t, run, opt = {}) {
    const frames = run.frames.filter((f) => f.touch); if (!frames.length) return null;
    const kN = (f) => run.force.reduce((m, q) => (Math.abs(q[0] - f.way) < Math.abs(m[0] - f.way) ? q : m))[1], hard = frames.reduce((m, f) => (kN(f) > kN(m) ? f : m));
    const early = frames.filter((f) => f.way <= 0.955 * run.stroke).reduce((m, f) => (!m || kN(f) > kN(m) ? f : m), null) || hard;
    const r0 = t.bore / 2, L = Math.max(8, Math.min(25, t.long || 15)), line = [[r0, -L], [r0, 0]], mesh = dieMesh(line, [0, THIN], t, opt.detail || 16), joint = t.insertOD / 2;
    const model = { ...mesh, mats: [CARBIDE, { ...STEEL, small: t.fitRadius / joint }] }, N = mesh.nr + 1, nk = mesh.nz, S = N * (nk + 1);
    const loadFor = (f) => {
      const seatArea = Math.max(1, Math.PI * (t.insertOD * t.insertOD * 0.25 - r0 * r0)), meanP = (kN(f) * 1000) / Math.max(1, Math.PI * r0 * r0 * 4), pRad = Math.min(2200, Math.max(meanP * 0.65, t.borePressureMPa || 600));
      const forces = new Map(), dr = (2 * THIN), ca = Math.cos(THIN / 2), sa = Math.sin(THIN / 2);
      for (let k = 0; k < nk; k++) {
        const zA = mesh.planes[0][k * N][1], zB = mesh.planes[0][(k + 1) * N][1], xm = (zA + zB) / 2, dec = Math.exp(-Math.abs(xm) / (2.5 * r0));
        const F = pRad * dec * r0 * THIN * (zB - zA);
        for (const row of [k, k + 1]) for (const j of [0, 1]) { const id = j * S + row * N, cur = forces.get(id) || [0, 0, 0]; cur[0] += 0.25 * F * ca; cur[1] += 0.25 * F * sa; cur[2] -= 0.08 * F; forces.set(id, cur); }
      }
      void seatArea; void dr;
      return { forces: [...forces], kN: kN(f), pRad };
    };
    const q1 = loadFor(hard), q2 = loadFor(early), ans = Elastic().solve(model, [[], q1.forces, q2.forces]), [rest, full, soon] = numbers(model, ans);
    return { station: t.station, kind: t.kind, name: t.name, kN: q1.kN, kNearly: q2.kN, share: [1, 1], pressure: q1.pRad, rest, full, soon, cycle: cycle(model, ans[0], ans[1]), slide: Life() ? Life().slide(run, 1) : null, open: 0, corner: 0, ...(opt.keep ? { model, ans } : {}) };
  }

  /* recess punch pin stress: axial compression + local bending/tip concentration + Euler/Johnson stability */
  function pinStress(t, run, opt = {}) {
    const frames = run.frames.filter((f) => f.touch); if (!frames.length) return null;
    const kN = (f) => run.force.reduce((m, q) => (Math.abs(q[0] - f.way) < Math.abs(m[0] - f.way) ? q : m))[1], hard = frames.reduce((m, f) => (kN(f) > kN(m) ? f : m));
    const early = frames.filter((f) => f.way <= 0.955 * run.stroke).reduce((m, f) => (!m || kN(f) > kN(m) ? f : m), null) || hard;
    const w = Math.max(0.5, t.wide || (t.shape && (t.shape.af || t.shape.d)) || 4), area = Math.PI * (w / 2) ** 2, L = Math.max(w, t.long || 6);
    /* the shoulder of the punch presses the top of the head flat at the end: only what stands on the pin itself loads the pin */
    const deep = (t.shape && t.shape.depth) || 0, onPin = (f) => { if (!(deep > 0) || !Number.isFinite(f.rim)) return 1; const b = f.body, S = (b.nr + 1) * (b.nz + 1); let pin = 0, whole = 0; for (const c of f.touch) { const q = c.f && c.f[0] ? Math.abs(c.f[0][2]) : 0, at = b.planes[Math.floor(c.a / S)].p[c.a % S]; whole += q; if (at[1] < f.rim + 0.6 * deep && at[0] < 0.52 * w) pin += q; } return whole > 0 ? pin / whole : 1; };
    const load = (f) => kN(f) * onPin(f), worst = frames.reduce((m, f) => (load(f) > load(m) ? f : m)), sigPeak = (load(worst) * 1000) / area, sigEarly = (load(early) * 1000) / area, kt = t.push ? 1 : 1.25;
    const rGyr = w / 4, sEuler = (Math.PI * Math.PI * 210000) / Math.pow((0.85 * L) / Math.max(0.2, rGyr), 2), sfBuckle = sEuler / Math.max(1, sigPeak);
    const fake = (s) => ({ insert: { tension: s * 0.18 * kt, mises: s * kt, low: -s * kt, at: [w / 2, L, 0] }, ring: { tension: 0, mises: 0, low: 0, at: [0, 0, 0] } });
    return { station: t.station, kind: t.kind, ...(t.push ? { push: true } : {}), limit: t.limit || ASSUMED.pinComp, name: t.name, kN: kN(hard), kNearly: kN(early), share: [1, 1], onPinKN: +load(worst).toFixed(2), pressure: sigPeak, rest: fake(0), full: fake(sigPeak), soon: fake(sigEarly), open: 0, corner: 0, stroke: run.stroke, grow: frames.map((f) => [f.way / run.stroke, (load(f) * 1000 * kt) / area]).filter((q, i, l) => !i || i === l.length - 1 || Math.floor(40 * q[0]) > Math.floor(40 * l[i - 1][0])).map((q) => [+q[0].toFixed(4), Math.round(q[1])]), sfBuckle: +sfBuckle.toFixed(2), compMPa: Math.round(sigPeak * kt) };
  }

  /* ---------------- spring back ---------------- */
  function springBack(run, mat) {
    const f = run.frames.filter((q) => q.touch).at(-1); if (!f) return null; const b = f.body, P = b.planes.length, N = b.nr + 1, S = N * (b.nz + 1), th = b.planes.map((_, j) => (SECTOR * j) / (P - 1)), model = { nr: b.nr, nz: b.nz, th, planes: b.planes.map((q) => q.p), part: () => 0, mats: [{ E: mat.E, nu: mat.nu }], hold: (i, k) => i === 0 && k === 0 };
    const off = new Map(); let sum = 0, both = 0; for (const c of f.touch) { const v = [0, 1, 2].map((d) => -((c.f[0] ? c.f[0][d] : 0) + (c.f[1] ? c.f[1][d] : 0))); off.set(c.a, v); sum += v[2]; both += Math.abs(v[2]); }
    /* the rest that the balance of the blow left over is spread over all forces, so that nothing pulls at the held point */
    for (const v of off.values()) v[2] -= (Math.abs(v[2]) * sum) / (both || 1);
    const [{ u }] = Elastic().solve(model, [off]), move = (j, q) => { const a = 3 * (j * S + q); return [u[a] * Math.cos(th[j]) + u[a + 1] * Math.sin(th[j]), u[a + 2]]; };
    const planes = b.planes.map((pl, j) => ({ e: pl.e, p: pl.p.map(([r, z], q) => { const m = move(j, q); return [Math.max(0, r + m[0]), z + m[1]]; }) })), wide = (pl) => Math.max(...pl.p.map((q) => q[0])), high = (l) => Math.max(...l.flatMap((q) => q.p.map((p) => p[1]))) - Math.min(...l.flatMap((q) => q.p.map((p) => p[1])));
    /* upper half of the head, on the outside: there the wrench goes */
    const upper = (n, o) => { const H = Math.max(...o.p.map((q) => q[1])), l = o.p.map((q, a) => [q[1], n.p[a][0] - q[0], a]).filter((q) => q[2] % N === b.nr && q[0] > 0.45 * H && q[0] < 0.8 * H); return l.length ? l.reduce((m, q) => m + q[1], 0) / l.length : 0; };
    return { body: { ...b, planes }, high: high(planes) - high(b.planes), wide: [2 * (wide(planes[0]) - wide(b.planes[0])), 2 * (wide(planes.at(-1)) - wide(b.planes.at(-1)))], left: Math.abs(sum) / (both || 1), flats: 2 * upper(planes[0], b.planes[0]) };
  }

  /* ---------------- folds ----------------
   * The free surface (no tool touches it) is followed in every plane of every step. A fold begins where it bends inwards to a sharp notch, or where two of its parts that look at each other close their gap */
  function folds(run) {
    let worst = null; const size = (o) => { let l = 0; for (let i = 1; i < o.length; i++) l += Math.hypot(o[i].r - o[i - 1].r, o[i].z - o[i - 1].z); return l / (o.length - 1); };
    for (const f of run.frames) {
      if (!f.touch) continue; const b = f.body, N = b.nr + 1, S = N * (b.nz + 1), held = new Set(f.touch.filter((c) => c.p[0] > 0 || c.p[1] > 0).map((c) => c.a));
      b.planes.forEach((pl, j) => {
        const q = []; for (let i = 0; i <= b.nr; i++) q.push(i); for (let k = 1; k <= b.nz; k++) q.push(b.nr + k * N); for (let i = b.nr - 1; i >= 0; i--) q.push(i + b.nz * N);
        const o = q.map((a) => ({ r: pl.p[a][0], z: pl.p[a][1], held: held.has(j * S + a) })), el = size(o);
        /* two parts have already gone through each other in this step */
        for (let i = 0; i + 1 < o.length; i++) for (let m = i + 2; m + 1 < o.length; m++) { const c = cross(o[i], o[i + 1], o[m], o[m + 1]); if (c && (!worst || !worst.gap || worst.gap.d > 0)) worst = { turn: 0, notch: null, ...worst, gap: { d: 0, way: f.way, r: c.r, z: c.z, plane: j } }; }
        for (let i = 2; i < o.length - 2; i++) {
          if (o[i].held) continue; const way = (d) => { let x = i, l = 0; while (x + d > 0 && x + d < o.length - 1 && l < 1.5 * el) { l += Math.hypot(o[x + d].r - o[x].r, o[x + d].z - o[x].z); x += d; } return o[x]; }, A = way(-1), B = way(1), u = [o[i].r - A.r, o[i].z - A.z], v = [B.r - o[i].r, B.z - o[i].z], turn = (Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]) * 180) / Math.PI;      // the outline runs counterclockwise: less than nothing is a notch
          if (!worst || turn < worst.turn) worst = { ...worst, turn, notch: { way: f.way, r: o[i].r, z: o[i].z, plane: j } };
          for (let m = i + 3; m < o.length - 1; m++) {
            if (o[m].held) continue; const d = Math.hypot(o[m].r - o[i].r, o[m].z - o[i].z); if (d > 0.6 * el) continue; let l = 0; for (let x = i; x < m; x++) l += Math.hypot(o[x + 1].r - o[x].r, o[x + 1].z - o[x].z); if (l < 3 * d + 2 * el) continue;
            const mid = { r: (o[i].r + o[m].r) / 2, z: (o[i].z + o[m].z) / 2 }; if (inside(o, mid)) continue;      // metal between them: a thin rim, not a gap
            if (!worst.gap || d < worst.gap.d) worst.gap = { d, way: f.way, r: mid.r, z: mid.z, plane: j };
          }
        }
      });
      worst = worst && { ...worst, size: Math.max(worst.size || 0, size(b.planes[0].p.filter((_, a) => a % N === b.nr).map((p) => ({ r: p[0], z: p[1] })))) };
    }
    if (!worst) return null; const deg = Math.max(0, -worst.turn); return { deg, notch: worst.notch, gap: worst.gap || null, size: worst.size, status: worst.gap || deg > 100 ? 'RISK' : deg > 60 ? 'WARN' : 'PASS', stroke: run.stroke };
  }
  const cross = (a, b, c, d) => { const u = [b.r - a.r, b.z - a.z], v = [d.r - c.r, d.z - c.z], k = u[0] * v[1] - u[1] * v[0]; if (Math.abs(k) < 1e-12) return null; const w = [c.r - a.r, c.z - a.z], s = (w[0] * v[1] - w[1] * v[0]) / k, t = (w[0] * u[1] - w[1] * u[0]) / k; return s > 1e-6 && s < 1 - 1e-6 && t > 1e-6 && t < 1 - 1e-6 ? { r: a.r + s * u[0], z: a.z + s * u[1] } : null; };
  const inside = (o, p) => { let c = false; for (let i = 0, k = o.length - 1; i < o.length; k = i++) if ((o[i].z > p.z) !== (o[k].z > p.z) && p.r < ((o[k].r - o[i].r) * (p.z - o[i].z)) / (o[k].z - o[i].z) + o[i].r) c = !c; return c; };

  /* ---------------- all of it for a finished calculation of forge-tools.js ---------------- */
  const ASSUMED = { tension: 1000, ringYield: 1200, pinComp: 2400 };
  function all(sim, job, outlines, mat, say = () => {}) {
    const tools = [], fold = [], last = sim.runs.at(-1), list = job.tools || [];
    const runFor = (t) => sim.runs.find((r) => r.station === t.station && r.kind === (t.push ? 'extrude' : t.kind === 'pin' || t.socket ? 'recess' : t.kind)) || (t.kind === 'heading' ? sim.runs.find((r) => r.kind === 'finish') || sim.runs.find((r) => r.kind === 'cone') : null);
    for (const run of sim.runs) {
      const f = folds(run); if (f) fold.push({ name: run.name, ...f });
    }
    for (const t of list) {
      const run = runFor(t); if (!run || !(run.reached > 0.999)) continue;
      const b = job.blows.find((q) => q.station === run.station) || job.head || {};
      say({ blow: `Stress in the tools, ${t.name.toLowerCase()}`, way: 1, after: true });
      try { const s = toolStress(t, b, outlines(b), run, { keep: true, grow: Boolean(Advice()) && !job.quick }); if (!s || s.why) { tools.push({ name: t.name, kind: t.kind, why: s ? s.why : 'no pressures' }); continue; } const { model, ans, ...rest } = s; if (Advice() && !job.quick) { rest.tries = Advice().study(t, b, outlines(b), run, rest); rest.wearStop = Advice().wearStop(run, ['extrude', 'heading'].includes(t.kind) || t.sliding ? 1 : 0); } tools.push({ ...rest, ...(model && ans ? { view: section(model, ans[1]) } : {}) }); } catch (e) { tools.push({ name: t.name, kind: t.kind, why: String((e && e.message) || e) }); }
    }
    let spring = null; if (last && last.reached > 0.999) try { const q = springBack(last, mat); if (q) spring = { high: q.high, wide: q.wide, flats: q.flats }; } catch (e) { spring = null; }
    const maxCL = Math.max(0, ...sim.runs.map((r) => (r.damage ? r.damage.cl : 0))), maxOy = Math.max(0, ...sim.runs.map((r) => (r.damage ? r.damage.oyane : 0)));
    const killedCount = sim.runs.reduce((s, r) => s + ((r.damage && r.damage.killedCount) || 0), 0), maxDieDeflectMm = Math.max(0, ...sim.runs.map((r) => r.maxDieDeflectMm || 0));
    const Ccrit = (mat && mat.Ccrit) || 0.65, damRatio = +(maxCL / Math.max(0.1, Ccrit)).toFixed(3);
    const maxTempC = Math.max(20, ...sim.runs.map((r) => r.maxTempC || 20)), startC = Number.isFinite(job.tempC) ? job.tempC : 20;
    const buck = sim.runs.map((r) => r.buckling).filter(Boolean).sort((a, b) => (b.ratio / b.limit - a.ratio / a.limit))[0] || null;
    const CT = Coupled();
    let stack = null;
    if (CT && typeof CT.solveCoupledStack === 'function') {
      const topTool = tools.filter((t) => !t.why && t.kind !== 'pin').sort((a, b) => (b.kN || 0) - (a.kN || 0))[0];
      const lastForce = last && last.force && last.force.length ? last.force[last.force.length - 1][1] : 120;
      const peakForceKN = Math.max(10, (topTool && topTool.kN) || lastForce || 120);
      const insTen = topTool && topTool.full && topTool.full.insert ? topTool.full.insert.tension : 450;
      const boreP = (topTool && topTool.pressure) || Math.max(200, insTen * 1.15);
      const meanHoop = topTool && topTool.rest && topTool.rest.insert ? -Math.abs(topTool.rest.insert.tension || 180) : -180;
      const punchD = Math.max(6, (job.head && Math.max(job.head.size || 0, job.head.flangeD || 0)) || job.d || 12);
      const strokeMm = Math.max(2, (last && last.stroke) || 10);
      stack = CT.solveCoupledStack({
        pressKN: Math.max(400, (job.press || 1000)),
        punchD,
        rIn: Math.max(2, punchD * 0.5),
        peakForceKN,
        borePressureMPa: boreP,
        insertTensionMPa: insTen,
        meanStressMPa: meanHoop,
        strokeMm,
      });
    }
    return { tools, folds: fold, spring, stack, damage: { cl: +maxCL.toFixed(3), oyane: +maxOy.toFixed(3), ccrit: Ccrit, ratio: damRatio, killedCount, status: killedCount > 0 || damRatio >= 1.0 ? 'RISK' : damRatio >= 0.72 ? 'WARN' : 'PASS' }, thermal: { startC, maxTempC: +maxTempC.toFixed(1), riseC: +(maxTempC - startC).toFixed(1) }, dieDeflectMm: +maxDieDeflectMm.toFixed(4), flashWidthMm: sim.flashWidthMm || 0, flashVolMm3: sim.flashVolMm3 || 0, buckling: buck };
  }
  /* the plane through the edge, for the picture: positions, highest tension, element columns of the insert */
  function section(model, r) {
    const N = model.nr + 1, S = N * (model.nz + 1), j = model.th.length - 1, E = Elastic(), v = (m) => Array.from({ length: S }, (_, q) => (r.used[m][j * S + q] ? +E.main(r.s[m], 6 * (j * S + q)).top.toFixed(1) : 0)); return { nr: model.nr, nz: model.nz, joint: model.joint, p: model.planes[j].map((q) => [+q[0].toFixed(4), +q[1].toFixed(4)]), insert: v(0), ring: v(1) };
  }
  const state = (t) => (t.why ? 'OPEN' : t.kind === 'heading' && !t.pocket ? (t.full.insert.tension > ASSUMED.tension || t.full.ring.mises > ASSUMED.ringYield ? 'WARN' : '') : t.kind === 'pin' ? (t.compMPa > (t.limit || ASSUMED.pinComp) || (t.sfBuckle && t.sfBuckle < 1.2) ? 'RISK' : t.compMPa > 1800 ? 'WARN' : 'PASS') : (t.full.insert.tension > ASSUMED.tension || t.full.ring.mises > ASSUMED.ringYield ? 'RISK' : t.full.insert.tension > 300 || t.full.ring.mises > ASSUMED.ringYield / 1.1 ? 'WARN' : 'PASS'));
  /* sentences for the page and the report: [status, text] */
  function told(a, job, own = Life() ? Life().mine() : null) {
    const out = [], R = (v) => (Math.round(v / 10) * 10).toFixed(0), near = (v) => (Math.abs(v) < 0.0005 ? '0.000' : v.toFixed(3));
    for (const t of a.tools) {
      if (t.why) { out.push(['OPEN', `${t.name}: stress not worked out (${t.why}).`]); continue; }
      const s = state(t), f = t.full.insert;
      if (t.kind === 'pin') { out.push([s, `${t.name}: compression about ${R(t.compMPa)} MPa of ${t.limit || ASSUMED.pinComp} taken as the limit, ${t.sfBuckle} times safe against bending; by formula from the calculated load, not from an element calculation.`]); continue; }
      const where = ['extrude', 'heading'].includes(t.kind) || t.sliding ? `at Ø${(2 * f.at[0]).toFixed(1)}` : `at Ø${(2 * f.at[0]).toFixed(1)}, ${Math.max(0, f.at[1]).toFixed(1)} deep`;
      out.push([s, `${t.name}: highest tension in the carbide ${R(f.tension)} MPa ${where}${t.kNearly < 0.97 * t.kN ? `, ${R(t.soon.insert.tension)} at 95% of the stroke` : ''}; ring ${R(t.full.ring.mises)} of ${ASSUMED.ringYield} MPa.${f.tension > ASSUMED.tension ? ` That is above the ${ASSUMED.tension} MPa taken as the limit: the insert is likely to crack early. Less load, a larger radius in the cavity or an insert split at that place helps.` : ''}${t.pocket ? ' The pressure of the shank on its bore is not in it.' : t.kind === 'heading' ? ' Rough: the pressure of the shank on the bore is assumed, not calculated.' : ''}`]);
    }
    if (a.tools.some((t) => t.corner)) out.push(['', `Inner corners of the cavities are taken with R${Math.max(...a.tools.map((t) => t.corner || 0)).toFixed(2)}: a sharper corner has more tension.`]);
    if (a.damage) { const d = a.damage; out.push([d.status, `Cracks (Cockcroft-Latham damage): ${d.cl} of ${d.ccrit}, a typical limit that your wire has to confirm (${Math.round(100 * d.ratio)}%), Oyane ${d.oyane}${d.killedCount > 0 ? ` · ${d.killedCount} elements past the limit, taken as cracked` : ''}${d.status === 'RISK' ? ' — a crack at the surface or in the middle is likely.' : d.status === 'WARN' ? ' — inspect outer rim / center axis.' : '.'}`]); }
    if (a.thermal && a.thermal.riseC > 1) out.push(['', `Peak temperature ${a.thermal.maxTempC} °C (adiabatic + friction rise +${a.thermal.riseC} °C from ${a.thermal.startC} °C).`]);
    if (a.dieDeflectMm > 0.0005) out.push(['', `Coupled elastic die expansion during flow: ${a.dieDeflectMm.toFixed(3)} mm radial deflection.`]);
    if (a.flashWidthMm > 0) out.push(['', `Open flash trim: ${a.flashWidthMm.toFixed(2)} mm wide (~${a.flashVolMm3.toFixed(1)} mm³).`]);
    if (a.buckling && a.buckling.ratio > 2.0) out.push([a.buckling.status, `Bending aside: ${a.buckling.ratio} diameters of the piece stand free; the usual limit is ${a.buckling.limit}${a.buckling.column ? ' for the wire that is pushed into an extrusion die (column formula)' : a.buckling.limit > 3 ? ' under a cone punch' : ' in one blow'}. ${a.buckling.column ? 'Worked out beside the calculation' : 'Rule of thumb'}, not part of the calculation, which keeps the piece straight.`]);
    if (a.stack) {
      const k = a.stack;
      out.push(['', `By formula with typical constants, not an element calculation and not checked against real tools: press frame, bolster and die together, load ${k.coupledForceKN} kN (axial stretch ${k.totalAxDeflectMm.toFixed(3)} mm, die bore +${k.dieBoreOpenMm.toFixed(3)} mm).`]);
    }
    if (Life()) { const l = a.tools.flatMap((t) => Life().told(t, own)); if (l.length) out.push(...l, ['', Life().note(own)]); }
    for (const f of a.folds) if (f.status !== 'PASS') out.push([f.status, f.gap ? `${f.name}: the surface closes on itself at Ø${(2 * f.gap.r).toFixed(1)}, ${f.gap.z.toFixed(1)} high, after ${((100 * f.gap.way) / f.stroke).toFixed(0)}% of the stroke: a fold.` : `${f.name}: a notch of ${f.deg.toFixed(0)}° forms in the free surface at Ø${(2 * f.notch.r).toFixed(1)}, ${f.notch.z.toFixed(1)} high, after ${((100 * f.notch.way) / f.stroke).toFixed(0)}% of the stroke: it can become a fold.`]);
    if (a.folds.length && a.folds.every((f) => f.status === 'PASS')) out.push(['PASS', `Folds: none seen. Folds smaller than an element (${Math.max(...a.folds.map((f) => f.size)).toFixed(1)} mm) are not seen.`]);
    const t = a.tools.find((q) => q.kind === 'finish' && !q.why); if (a.spring) { const h = job.head && job.head.hex, o = t ? 2 * t.open : 0; out.push(['', `Spring back of the head: ${near(a.spring.high)} mm higher${h ? `, ${near(a.spring.flats)} mm wider across the flats` : ''} than in the closed tools.${h && t ? ` The hexagon of the punch opens by ${near(o)} mm under the load. Together the part comes out about ${near(o + a.spring.flats)} mm larger across the flats than the cavity.` : ''}`]); }
    out.push(['', 'Stress, damage, spring back, folds and tool life follow from the calculated load.']); return out;
  }
  /* the tools cut through the edge of the hexagon, coloured by the highest tension */
  function paint(cv, a, colour, weak = []) {
    const l = a.tools.filter((t) => t.view), g = cv.getContext('2d'), w = cv.width, top = 20, foot = 26, col = w / Math.max(1, l.length), max = ASSUMED.tension, size = l.map(({ view: v }) => [Math.max(...v.p.map((q) => q[0])), Math.min(...v.p.map((q) => q[1])), Math.max(...v.p.map((q) => q[1]))]), k = Math.min(...size.map((s) => Math.min((col - 16) / (2 * s[0]), 240 / (s[2] - s[1])))), h = Math.round(Math.max(...size.map((s) => (s[2] - s[1]) * k)) + top + foot); if (cv.height !== h) cv.height = h; g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
    l.forEach((t, n) => {
      const v = t.view, N = v.nr + 1, cx = col * (n + 0.5), z1 = size[n][2], P = (q, s) => [cx + s * v.p[q][0] * k, top + (z1 - v.p[q][1]) * k];
      for (const s of [-1, 1]) { for (let j = 0; j < v.nz; j++) for (let i = 0; i < v.nr; i++) { const c = [i + j * N, i + 1 + j * N, i + 1 + (j + 1) * N, i + (j + 1) * N], val = i < v.joint ? v.insert : v.ring; g.fillStyle = g.strokeStyle = colour(Math.max(0, c.reduce((m, q) => m + val[q], 0) / 4) / max); g.lineWidth = 1; g.beginPath(); c.forEach((q, m) => (m ? g.lineTo(...P(q, s)) : g.moveTo(...P(q, s)))); g.closePath(); g.fill(); g.stroke(); }
        g.strokeStyle = '#111'; g.lineWidth = 1; g.beginPath(); for (let j = 0; j <= v.nz; j++) (j ? g.lineTo(...P(v.joint + j * N, s)) : g.moveTo(...P(v.joint + j * N, s))); g.stroke(); }
      /* the highest place is small: a mark and its value */
      { const [r, z] = t.full.insert.at, x = cx + r * k, y = top + (z1 - z) * k; g.strokeStyle = '#e11d48'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 6, 0, 2 * Math.PI); g.stroke(); const up = y > 48 ? 0 : 38; g.beginPath(); g.moveTo(x + 4, y + (up ? 4 : -4)); g.lineTo(x + 16, y + (up ? 16 : -16)); g.stroke(); const s = `${(Math.round(t.full.insert.tension / 10) * 10).toFixed(0)} MPa`; g.font = 'bold 11px system-ui'; g.textAlign = 'left'; const wd = g.measureText(s).width; g.fillStyle = '#fff'; g.fillRect(x + 14, y - 28 + up, wd + 8, 15); g.fillStyle = '#111'; g.fillText(s, x + 18, y - 17 + up); }
      /* numbers of the list of weak places */
      weak.filter((q) => q.tool === a.tools.indexOf(t) && q.at).forEach((q, m) => { const x = cx - q.at[0] * k, y = Math.max(top + 8, top + (z1 - q.at[1]) * k), side = m % 2 ? 1 : -1, bx = Math.max(10, x + side * 20), by = y + 14; g.strokeStyle = '#111'; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(bx, by); g.stroke(); g.fillStyle = '#111'; g.beginPath(); g.arc(x, y, 2.5, 0, 7); g.fill(); g.beginPath(); g.arc(bx, by, 8, 0, 7); g.fill(); g.fillStyle = '#fff'; g.font = 'bold 11px system-ui'; g.textAlign = 'center'; g.fillText(`${q.no}`, bx, by + 4); });
      g.fillStyle = '#111'; g.font = 'bold 12px system-ui'; g.textAlign = 'center'; g.fillText(t.name, cx, 14, col - 6);
    });
    for (let i = 0; i < 120; i++) { g.fillStyle = colour(i / 120); g.fillRect(12 + i, h - 15, 1.5, 8); } g.fillStyle = '#111'; g.font = '11px system-ui'; g.textAlign = 'left'; g.fillText(`tension 0 to ${max} MPa at the highest load · black line: joint of insert and ring · circle: highest tension${weak.length ? ' · numbers: list below' : ' in the insert'}`, 140, h - 7);
  }

  return { ASSUMED, all, state, told, paint, rounded, toolStress, springBack, folds, pressures, punchMesh, dieMesh, put, numbers, inTri, direction };
})();

if (typeof module !== 'undefined') module.exports = ForgeAfter;
if (typeof window !== 'undefined') window.ForgeAfter = ForgeAfter;
