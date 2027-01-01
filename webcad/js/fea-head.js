// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* A screw head pressed in shaped tools, solved step by step with CalculiX: cone preform, then hexagon (or round head) with flange.
 *   - A hexagon repeats itself twelve times: only the 30 degrees from the middle of a flat to a corner are solved, forces count twelve
 *     times. The head alone is solved. It stands on a flat die; the shank below it is held and does not take part.
 *   - After every short step the head gets new, even elements. They lie in planes through the axis; the outline of each plane and the
 *     strain are taken over from the step before. The strain is given to the solver as a temperature that only sets the hardness.
 *   - Tools are stiff, the metal follows its flow curve, friction is Coulomb. Folds, bending to one side, heat, metal that flows into
 *     the bore of the die and springback are not seen.
 * Pure (webcad/tests/fea-head.test.js); solve(text) -> answer of the desktop app. All sizes in millimetres. */
'use strict';

const FeaHead = (() => {
  const load = (g, f) => { if (typeof window !== 'undefined' && window[g]) return window[g]; try { if (typeof require !== 'undefined') return require(f); } catch (e) { /* not there */ } return null; };
  const Mats = load('FeaMaterials', './fea-materials.js');
  const PACE = [[0.1, 0.1], [0.01, 0.05], [0.03, 0.2]];      // first and longest step of a job. Which pace gets through without repeated steps differs from job to job: so they take turns
  const STIFF = [60000, 60000, 100000, 150000, 40000, 30000];      // of the contact, MPa per mm. A much stiffer contact gave up to a third more load (docs/FEA-VALIDATION.md); one of them often gets through a step where another does not
  const SECTOR = Math.PI / 6, COPIES = 12, MESH = { coarse: { h: 0.075, layers: 5 }, medium: { h: 0.058, layers: 6 }, fine: { h: 0.045, layers: 8 } };

  /* ---------------- outlines of the punch: [r, z] from the outside to the axis, z from the face of the punch upwards ---------------- */
  const conePunch = (c) => () => [[c.outer, 0], ...arc([c.outer, 0], [c.big / 2, 0], [c.small / 2, c.depth], c.mouth), ...arc([c.big / 2, 0], [c.small / 2, c.depth], [0, c.depth], c.bottom), [0, c.depth]];
  function arc(a, b, c, r, n = 5) {
    if (!(r > 0)) return [b];
    const U = (p, q) => { const d = [q[0] - p[0], q[1] - p[1]], l = Math.hypot(...d); return [d[0] / l, d[1] / l]; }, u = U(b, a), v = U(b, c), th = Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1]))), t = r / Math.tan(th / 2);
    const m = U([0, 0], [u[0] + v[0], u[1] + v[1]]), C = [b[0] + (m[0] * r) / Math.sin(th / 2), b[1] + (m[1] * r) / Math.sin(th / 2)], p = [b[0] + u[0] * t, b[1] + u[1] * t], q = [b[0] + v[0] * t, b[1] + v[1] * t], a0 = Math.atan2(p[1] - C[1], p[0] - C[0]);
    let da = Math.atan2(q[1] - C[1], q[0] - C[0]) - a0; da = ((((da + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI; const out = []; for (let k = 0; k <= n; k++) out.push([C[0] + r * Math.cos(a0 + (da * k) / n), C[1] + r * Math.sin(a0 + (da * k) / n)]); return out;
  }
  /* half width of a hexagon with rounded edges at the angle t from the middle of a flat */
  function hexR(af, edgeR, t) {
    t = Math.abs(t); if (t > SECTOR) t = 2 * SECTOR - t;      // beyond the edge comes the next flat
    const c = (af / 2 - edgeR) / Math.cos(SECTOR), flat = af / 2 / Math.cos(t), s = c * Math.sin(SECTOR - t), k = edgeR * edgeR - s * s; if (k < 0 || (af / 2) * Math.tan(t) <= c * Math.sin(SECTOR)) return flat;
    const round = c * Math.cos(SECTOR - t) + Math.sqrt(k); return Math.min(flat, round);
  }
  /* half width of a 12-point (bihex) or 6-point hexagon with rounded edges at angle t from middle of a flat */
  function bihexR(af, edgeR, t) {
    return Math.max(hexR(af, edgeR, t), hexR(af, edgeR, SECTOR - (Math.abs(t) % SECTOR)));
  }
  /* head: { hex, bihex, size (across flats or diameter), edgeR, depth, chamfer (diameter of flat top, 30 degrees), flangeD, rim, cone (degrees), flashLand, flashGutter } */
  const headPunch = (q) => (t) => {
    const w = q.bihex ? bihexR(q.size, q.edgeR || 0, t) : q.hex ? hexR(q.size, q.edgeR || 0, t) : q.size / 2, top = Math.min(q.chamfer ? q.chamfer / 2 : w, w - 1e-3), drop = q.chamfer ? (w - top) * Math.tan(Math.PI / 6) : 0, wall = [w, q.depth - drop], end = q.chamfer ? [[top, q.depth]] : [], rR = q.rootR == null ? 0.3 : q.rootR;
    const F0 = q.flangeD > q.size ? q.flangeD / 2 : w;
    const flash = q.flashLand > 0 ? [[q.outer, q.flashGutter || 0.8], [F0 + q.flashLand + 0.6, q.flashGutter || 0.8], [F0 + q.flashLand, 0]] : [[q.outer, 0]];
    if (!(q.flangeD > q.size)) return [...flash, ...arc(q.flashLand > 0 ? [F0 + q.flashLand, 0] : [q.outer, 0], [w, 0], wall, rR), wall, ...end, [0, q.depth]];
    const F = q.flangeD / 2, foot = [w, q.rim + (F - w) * Math.tan(((q.cone || 0) * Math.PI) / 180)];
    return [...flash, [F, 0], [F, q.rim], ...arc([F, q.rim], foot, wall, rR), wall, ...end, [0, q.depth]];
  };
  /* recess punch: z = 0 is the pin tip, z = q.depth is the flat clamping guide face */
  const TIP = 0.25 * Math.SQRT2 + 0.01;      // longest chamfer at the tip of a recess pin (ch in recessPunch)
  const recessPunch = (q) => (t) => {
    const kind = q.recessKind || q.kind, round = kind === 'round', draft = Math.max(0, q.draftDeg || 1.5) * Math.PI / 180, w0 = round ? q.d / 2 : hexR(q.af || q.d, q.edgeR || 0.15, t);
    const wTip = Math.max(0.25, w0 - Math.tan(draft) * q.depth), ch = Math.min(0.25, 0.15 * wTip), shoulder = q.rootR == null ? 0.2 : q.rootR;
    return [[q.outer, q.depth], ...arc([q.outer, q.depth], [w0, q.depth], [wTip, ch], shoulder), [wTip, ch], [Math.max(0, wTip - ch), 0], [0, 0]];
  };

  /* ---------------- the head as planes through the axis ----------------
   * body: { nr, nz, planes: [ { p: [[r, z]…], e: [strain…] } … ] }, node (i, k) = i + k (nr + 1), i from the axis outwards, k upwards */
  const angles = (n) => Array.from({ length: n + 1 }, (_, j) => (SECTOR * j) / n);
  const lerp = (a, b, t) => a + (b - a) * t;
  function evenly(line, n, grade) {
    const s = [0]; for (let i = 1; i < line.length; i++) s.push(s[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
    const L = s[s.length - 1], out = []; let m = 0;
    for (let k = 0; k <= n; k++) { const g = grade ? grade(k / n) : k / n, x = L * g; while (m < s.length - 2 && s[m + 1] < x) m++; const t = s[m + 1] > s[m] ? Math.min(1, Math.max(0, (x - s[m]) / (s[m + 1] - s[m]))) : 0; out.push([lerp(line[m][0], line[m + 1][0], t), lerp(line[m][1], line[m + 1][1], t)]); } return out;
  }
  /* fill the area between axis (or inner bore wall) and outline: first from the four sides, then every node goes to the middle of its neighbours */
  function fill(bottom, side, top, nr, nz, inner = null) {
    const N = nr + 1, P = new Array(N * (nz + 1)), z0 = bottom[0][1], z1 = top[0][1], rFloor = inner ? 1e-4 : 0;
    for (let k = 0; k <= nz; k++) for (let i = 0; i <= nr; i++) {
      const x = i / nr, y = k / nz, B = bottom[i], T = top[i], S = side[k], A = inner ? inner[k] : [0, lerp(z0, z1, y)], c = [bottom[0], bottom[nr], top[0], top[nr]];
      P[i + k * N] = [0, 1].map((d) => (1 - y) * B[d] + y * T[d] + (1 - x) * A[d] + x * S[d] - ((1 - x) * (1 - y) * c[0][d] + x * (1 - y) * c[1][d] + (1 - x) * y * c[2][d] + x * y * c[3][d]));
    }
    /* elliptic: the lines keep apart at an inner corner too, where a plain mean of the neighbours folds the elements over */
    for (let round = 0; round < 200; round++) for (let k = 1; k < nz; k++) {
      P[k * N] = inner ? inner[k].slice() : [0, (P[(k - 1) * N][1] + P[(k + 1) * N][1] + P[1 + k * N][1]) / 3];
      for (let i = 1; i < nr; i++) {
        const q = i + k * N, a = P[q - 1], b = P[q + 1], c = P[q - N], d = P[q + N], xr = (b[0] - a[0]) / 2, xz = (b[1] - a[1]) / 2, yr = (d[0] - c[0]) / 2, yz = (d[1] - c[1]) / 2, A = yr * yr + yz * yz, B = xr * yr + xz * yz, C = xr * xr + xz * xz, w = 2 * (A + C) || 1;
        P[q] = [0, 1].map((m) => (A * (a[m] + b[m]) + C * (c[m] + d[m]) - (B / 2) * (P[q + N + 1][m] - P[q + N - 1][m] - P[q - N + 1][m] + P[q - N - 1][m])) / w);
      }
    }
    /* if elements are still sharp or turned over: all inner nodes together towards square elements. The cost of a corner is (u2 + v2) / area, with a soft
     * floor under the area, so that a turned over element is costly but finite and finds its way back */
    const quad = (i, k) => { const a = i + k * N; return [P[a], P[a + 1], P[a + 1 + N], P[a + N]]; };
    const corner = (c, q) => { const o = c[q], n = c[(q + 1) & 3], l = c[(q + 3) & 3], a = n[0] - o[0], b = n[1] - o[1], e = l[0] - o[0], g = l[1] - o[1]; return [a * a + b * b, e * e + g * g, a * g - b * e]; };
    const worst = () => { let m = 1; for (let k = 0; k < nz; k++) for (let i = 0; i < nr; i++) { const c = quad(i, k); for (let q = 0; q < 4; q++) { const [u, v, d] = corner(c, q); m = Math.min(m, d / (Math.sqrt(u * v) || 1e-30)); } } return m; };
    if (worst() < 0.35) {
      let mean = 0; for (let k = 0; k < nz; k++) for (let i = 0; i < nr; i++) mean += corner(quad(i, k), 0)[2] / (nr * nz); mean = Math.abs(mean) || 1e-6;
      let floor = 0.1 * mean, reach = 0.35 * Math.sqrt(mean);
      const cost = (i, k) => { let m = 0; for (let y = k - 1; y <= k; y++) for (let x = i - 1; x <= i; x++) { const c = quad(x, y); for (let q = 0; q < 4; q++) { const [u, v, d] = corner(c, q), t = (u + v) / (d + Math.sqrt(d * d + 4 * floor * floor)); m += t * t; } } return m; };
      for (let round = 0; round < 90; round++) {
        for (let k = 1; k < nz; k++) for (let i = 1; i < nr; i++) {
          const q = i + k * N; let at = P[q], best = cost(i, k);
          for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]]) { const to = [at[0] + reach * x, at[1] + reach * z]; if (to[0] <= (inner ? inner[k][0] + rFloor : 1e-6)) continue; P[q] = to; const c = cost(i, k); if (c < best) { best = c; at = to; } }
          P[q] = at;
        }
        if (round % 15 === 14) { reach *= 0.5; floor *= 0.35; }
      }
    }
    return P;
  }
  const sideOf = (b, pl) => ({ bottom: pl.p.slice(0, b.nr + 1), side: Array.from({ length: b.nz + 1 }, (_, k) => pl.p[b.nr + k * (b.nr + 1)]), top: pl.p.slice(b.nz * (b.nr + 1)), inner: Array.from({ length: b.nz + 1 }, (_, k) => pl.p[k * (b.nr + 1)]) });
  const outline = (b, pl) => { const s = sideOf(b, pl); return b.rIn > 0 ? [...s.bottom, ...s.side.slice(1), ...s.top.slice(0, -1).reverse(), ...s.inner.slice(0, -1).reverse()] : [...s.bottom, ...s.side.slice(1), ...s.top.slice(0, -1).reverse()]; };
  const ringVol = (p) => { let v = 0; for (let i = 1; i < p.length; i++) v += ((p[i][0] ** 2 + p[i][0] * p[i - 1][0] + p[i - 1][0] ** 2) * (p[i][1] - p[i - 1][1])) / 3; return Math.abs(v) * Math.PI; };
  const volume = (b) => { const v = b.planes.map((q) => ringVol(outline(b, q))), n = v.length - 1; return v.reduce((s, x, j) => s + (j && j < n ? x : x / 2), 0) / n; };

  /* interpolate any nodal field arrays across triangles of the old plane */
  function fieldAt(b, pl) {
    const N = b.nr + 1, tri = []; for (let k = 0; k < b.nz; k++) for (let i = 0; i < b.nr; i++) { const a = i + k * N; tri.push([a, a + 1, a + 1 + N], [a, a + 1 + N, a + N]); }
    const boxes = tri.map((t) => { const x = t.map((q) => pl.p[q][0]), y = t.map((q) => pl.p[q][1]); return [Math.min(...x), Math.max(...x), Math.min(...y), Math.max(...y)]; });
    return ([r, z]) => {
      let w0 = 1, w1 = 0, w2 = 0, t = null;
      for (let n = 0; n < tri.length; n++) { const bx = boxes[n]; if (r < bx[0] - 1e-9 || r > bx[1] + 1e-9 || z < bx[2] - 1e-9 || z > bx[3] + 1e-9) continue; const [A, B, C] = tri[n].map((q) => pl.p[q]), D = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]); if (Math.abs(D) < 1e-14) continue; const u = ((r - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (z - A[1])) / D, v = ((B[0] - A[0]) * (z - A[1]) - (r - A[0]) * (B[1] - A[1])) / D; if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) { t = tri[n]; w0 = 1 - u - v; w1 = u; w2 = v; break; } }
      if (!t) { let best = 0, d = Infinity; pl.p.forEach((q, i) => { const w = (q[0] - r) ** 2 + (q[1] - z) ** 2; if (w < d) { d = w; best = i; } }); return { e: pl.e[best], T: pl.T ? pl.T[best] : null, cl: pl.cl ? pl.cl[best] : 0, oy: pl.oy ? pl.oy[best] : 0, cr: pl.cracked ? pl.cracked[best] : 0 }; }
      const lerp3 = (arr, fb) => (arr ? arr[t[0]] * w0 + arr[t[1]] * w1 + arr[t[2]] * w2 : fb);
      return { e: lerp3(pl.e, 0), T: pl.T ? lerp3(pl.T, 20) : null, cl: lerp3(pl.cl, 0), oy: lerp3(pl.oy, 0), cr: pl.cracked ? (lerp3(pl.cracked, 0) > 0.5 ? 1 : 0) : 0 };
    };
  }
  const strainAt = (b, pl) => { const at = fieldAt(b, pl); return (p) => at(p).e; };
  /* back to the face of a tool for points that lie a little inside it; the metal lies to the left of the line */
  function outOf(p, line) {
    let d = Infinity, at = p, side = 0, v = null;      // v: the piece before; at a corner where the metal stands out both pieces count, at one where the tool stands out one is enough
    for (let i = 1; i < line.length; i++) { const a = line[i - 1], u = [line[i][0] - a[0], line[i][1] - a[1]], l = u[0] * u[0] + u[1] * u[1]; if (l < 1e-18) continue; const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1]) / l)), q = [a[0] + t * u[0], a[1] + t * u[1]], w = Math.hypot(p[0] - q[0], p[1] - q[1]), s = -u[1] * (p[0] - q[0]) + u[0] * (p[1] - q[1]); if (w < d - 1e-9) { d = w; at = q; side = s; } else if (w < d + 1e-9) side = v && v[0] * u[1] - v[1] * u[0] > 0 ? Math.min(side, s) : Math.max(side, s); v = u; }
    return side < 0 && d < 0.4 ? at : p;
  }

  /* a plain or hollow cylinder to start with, plus longitudinal fiber lines for true velocity-tracked grain flow */
  function initFibers(rIn, R, h, count = 5) {
    return Array.from({ length: count }, (_, fi) => {
      const f = (fi + 0.5) / count, r = rIn + (R - rIn) * f;
      return Array.from({ length: 17 }, (_, ki) => [r, (h * ki) / 16]);
    });
  }
  function blank(d, h, nr, nz, layers, eps = 0, opts = {}) {
    const R = d / 2, rIn = Math.max(0, Math.min(R * 0.9, opts.rIn || 0)), T0 = Number.isFinite(opts.tempC) ? opts.tempC : 20, n = (nr + 1) * (nz + 1);
    const inner = rIn > 0 ? evenly([[rIn, 0], [rIn, h]], nz) : null;
    const P = fill(evenly([[rIn, 0], [R, 0]], nr), evenly([[R, 0], [R, h]], nz), evenly([[rIn, h], [R, h]], nr), nr, nz, inner);
    return { nr, nz, ...(rIn > 0 ? { rIn } : {}), fibers: initFibers(rIn, R, h), planes: angles(layers).map(() => ({ p: P.map((q) => q.slice()), e: new Array(n).fill(eps), T: new Array(n).fill(T0), cl: new Array(n).fill(0), oy: new Array(n).fill(0), cracked: new Array(n).fill(0) })) };
  }
  /* new even elements in every plane. want: volume to keep; lines(t): faces of the tools at the angle t. tail: below this height an extruded shank hangs free */
  const apartFrom = (p, a, b) => { const u = [b[0] - a[0], b[1] - a[1]], l = u[0] * u[0] + u[1] * u[1], t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1]) / l)) : 0; return Math.hypot(p[0] - a[0] - t * u[0], p[1] - a[1] - t * u[1]); };
  const within = (o, p) => { let c = false; for (let i = 0, k = o.length - 1; i < o.length; k = i++) if ((o[i][1] > p[1]) !== (o[k][1] > p[1]) && p[0] < ((o[k][0] - o[i][0]) * (p[1] - o[i][1])) / (o[k][1] - o[i][1]) + o[i][0]) c = !c; return c; };
  /* corners of a punch that stand out into the metal; a small chamfer or radius counts as one corner, in its middle */
  function convex(l, size) {
    const out = []; let run = [], sum = 0; const end = () => { if (sum > 60) { const a = run[0], b = run[run.length - 1]; out.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]); } run = []; sum = 0; };
    for (let i = 1; i < l.length - 1; i++) { const u = [l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]], v = [l[i + 1][0] - l[i][0], l[i + 1][1] - l[i][1]], turn = (-Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]) * 180) / Math.PI; if (run.length && Math.hypot(l[i][0] - run[0][0], l[i][1] - run[0][1]) > size) end(); if (turn > 5) { run.push(l[i]); sum += turn; } else end(); } end(); return out;
  }
  const lengthTo = (l, hit) => { let s = 0; for (let i = 1; i < l.length; i++) { s += Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]); if (hit(l[i])) return s; } return s; };
  /* n even pieces of a line, but node k at the length s0 */
  const through = (l, n, k, s0) => { const L = lengthTo(l, () => false), f = s0 / L; return evenly(l, n, (x) => { const i = x * n; return i <= k ? (f * i) / k : f + ((1 - f) * (i - k)) / (n - k); }); };
  /* The mesh has flat pieces between its nodes, so its volume is not quite that of the outline it was laid on: the outline is made larger or smaller until the mesh holds the wanted metal */
  function renew(b, size, want, lines, steep = 1, tail, corners = false) {
    let best = lay(b, size, want, lines, steep, tail, corners); if (tail !== undefined) return best;
    let off = volume(best) / want - 1, aim = want; for (let n = 0; n < 3 && Math.abs(off) > 3e-4; n++) { aim = Math.max(0.98 * want, Math.min(1.02 * want, aim / (1 + off))); const q = lay(b, size, aim, lines, steep, tail, corners), o = volume(q) / want - 1; if (!(Math.abs(o) < Math.abs(off)) || skew(q) < Math.min(8, skew(best))) break; best = q; off = o; } return best;
  }
  function lay(b, size, want, lines, steep, tail, corners) {
    const layers = b.planes.length - 1, th = angles(layers), rIn = b.rIn || 0, own = b.planes.map((pl) => ringVol(outline(b, pl))), part = (l) => l.reduce((q, x, j) => q + (j && j < layers ? x : x / 2), 0) / layers, all = want / part(own);
    /* the corner of a pin may lie a little inside the metal in one plane and just on its surface in the next. Once the pin has gone in, both count: otherwise the planes are divided differently and elements turn over */
    const tipSize = corners === true ? Math.max(size, TIP) : size;      // with small elements the chamfer of the tip is longer than one of them and would no longer count as one corner
    const sunk = corners === true && b.planes.some((pl, j) => { const c = convex(lines(th[j])[0], tipSize).slice(-1)[0]; return c && c[1] < Math.max(...outline(b, pl).map((q) => q[1])) - 0.5 * size; });
    const shaped = b.planes.map((pl, j) => {
      const L = lines(th[j]);
      /* a ring: its bore stays on or outside the mandrel; what is too much or too little is given at the outside */
      const ends = rIn > 0 ? sideOf(b, pl) : null, inn = ends && ends.inner.map(([r, z]) => [Math.max(rIn, r), Math.max(0, z)]), low = rIn > 0 ? rIn : 0;
      let o = ends ? [...ends.bottom, ...ends.side.slice(1), ...ends.top.slice(0, -1).reverse()] : outline(b, pl), pins = null; const vol = (q) => (ends ? ringVol([...q, ...inn.slice(1, -1).reverse(), q[0]]) : ringVol(q));
      const fix = (q) => q.map((p, i) => { if (pins && pins.has(i)) return pins.get(i); let r = p; for (const l of L) r = outOf(r, l); if (!ends && (i === 0 || i === q.length - 1)) r = [0, r[1]]; return [Math.max(low, r[0]), Math.max(0, r[1])]; }); o = fix(o);
      /* sharp corners of a pin that stand in the metal become points of the outline, so that no element cuts them off */
      if (corners) { pins = new Map(); for (const c of convex(L[0], tipSize).slice(-1)) { const inside = within([...o, [0, 0]], c); if (!inside && !sunk) continue; let at = 1, d = Infinity; for (let i = 1; i < o.length; i++) { const w = apartFrom(c, o[i - 1], o[i]); if (w < d) { d = w; at = i; } } if (d > (inside ? 1.5 : 0.25) * size) continue; o = [...o.slice(0, at).filter((q, i) => !i || Math.hypot(q[0] - c[0], q[1] - c[1]) > 0.2 * size), c, ...o.slice(at).filter((q, i, l) => i === l.length - 1 || Math.hypot(q[0] - c[0], q[1] - c[1]) > 0.2 * size)]; pins.set(o.indexOf(c), c); } }
      const hang = tail === undefined ? 0 : (() => { const l = o.filter((q) => q[1] < tail), r = Math.max(0, ...l.map((q) => q[0])), deep = tail - Math.min(tail, ...l.map((q) => q[1])); return deep > 0.4 * r ? Math.PI * r * r * deep : 0; })();
      if (hang) { const longer = (goal) => { for (let n = 0; n < 12; n++) { const v = ringVol(o), l = o.filter((q) => q[1] < tail), now = Math.max(1e-9, ringVol([...o.filter((q) => q[1] < tail), [0, tail]])), k = 1 + (goal - v) / now; if (!l.length || Math.abs(goal / v - 1) < 1e-6) break; o = o.map(([r, z]) => [r, z < tail ? Math.max(0, tail - (tail - z) * Math.max(0.8, Math.min(1.25, k))) : z]); } return ringVol(o); }; return { grow: longer, line: () => o, v: longer(own[j] * all) }; }
      if (tail !== undefined) return { grow: () => ringVol(o), line: () => o, v: ringVol(o) };
      const grow = (goal) => { for (let n = 0; n < 40; n++) { const v = vol(o), k = goal / v; if (Math.abs(k - 1) < 2e-5) break; const q = fix(o.map(([r, z]) => [Math.sqrt(Math.max(0, low * low + (r * r - low * low) * k)), z])); if ((vol(q) - v) * (goal - v) <= 1e-6 * v * Math.abs(goal - v)) break; o = q; }
        /* round a pin in a head that the die already holds there is no room at the outside: the metal goes where no tool touches it, square to its surface */
        if (corners === true && !ends) for (let n = 0; n < 40; n++) {
          const v = vol(o), miss = goal - v; if (Math.abs(miss) < 2e-5 * goal) break; const unit = o.map((p, i) => { const a = o[Math.max(0, i - 1)], c = o[Math.min(o.length - 1, i + 1)], x = c[0] - a[0], y = c[1] - a[1], l = Math.hypot(x, y) || 1; return [y / l, -x / l]; });
          const move = (d) => fix(o.map((p, i) => [p[0] + d * unit[i][0], p[1] + d * unit[i][1]])), d0 = Math.sign(miss) * 1e-3 * size, gain = (vol(move(d0)) - v) / d0; if (!(gain > 1e-6)) break;
          const q = move(Math.max(-0.05 * size, Math.min(0.05 * size, miss / gain))); if (!((vol(q) - v) * miss > 0)) break; o = q;
        }
        return vol(o); };
      return { grow, line: () => o, inn, pins, v: grow(own[j] * all) };
    });
    for (let n = 0; n < 12; n++) { const k = want / part(shaped.map((q) => q.v)); if (Math.abs(k - 1) < 1e-5) break; for (const q of shaped) { const f = Math.max(0.98, Math.min(1.02, 1 + (k - 1) * 1.5)); q.v = q.grow(q.v * (Math.abs(k - 1) < 1e-3 ? k : f)); } }
    const parts = shaped.map((q) => {
      const o = q.line(), inn = q.inn ? [o[0], ...q.inn.slice(1, -1), o[o.length - 1]] : null;
      const turn = (i, d) => Math.abs(o[i + d][1] - o[i][1]) > steep * Math.abs(o[i + d][0] - o[i][0]) || (o[i + d][0] - o[i][0]) < 0; let a = 1, c = o.length - 2; while (a < c - 3 && !turn(a, 1)) a++; while (c > a + 3 && !turn(c, -1)) c--;
      if (q.pins && q.pins.size && corners !== 'side') { const R = Math.max(...o.map((p) => p[0])), Z = Math.max(...o.map((p) => p[1])), first = Math.min(...q.pins.keys()); c = a + 3; for (let i = c; i < first; i++) if (o[i][0] / R + o[i][1] / Z > o[c][0] / R + o[c][1] / Z) c = i; }      // round a pin the top goes down its side to its tip
      return [o.slice(0, a + 1), o.slice(a, c + 1), o.slice(c).reverse(), inn];
    });
    const long = (l) => l.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0), 0), most = (k) => Math.max(...parts.map((q) => long(q[k])));
    const nr = Math.max(6, Math.round(Math.max(most(0), most(2)) / size)), nz = Math.max(8, Math.round(most(1) / size));
    /* the tip of a pin: the same node in every plane stands on its corner, and one under it on the floor */
    const tips = shaped.map((q) => (q.pins && q.pins.size ? [...q.pins.values()][0] : null)), all0 = tips.every(Boolean) && corners !== 'side', s0 = corners === 'side' && tips.every((c, j) => c && parts[j][1].includes(c)), ks = s0 ? Math.max(2, Math.min(nz - 3, Math.round((nz * parts.reduce((s, q, j) => s + lengthTo(q[1], (p) => p === tips[j]) / long(q[1]), 0)) / parts.length))) : 0, k0 = all0 ? Math.max(2, Math.min(nr - 3, Math.round((nr * parts.reduce((s, q, j) => s + lengthTo(q[2], (p) => p === tips[j]) / long(q[2]), 0)) / parts.length))) : 0, pinAt = (j) => (all0 ? { c: tips[j], k: k0 } : null);
    /* clear: a piece of the outline between two points can cut off a corner of the tool, and a node on it would start inside the tool */
    return { nr, nz, ...(rIn > 0 ? { rIn } : {}), ...(b.fibers ? { fibers: b.fibers.map((f) => f.map((pt) => pt.slice())) } : {}), planes: parts.map(([lo, si, up, inn], j) => { const at0 = pinAt(j), L = lines(th[j]), low = rIn > 0 ? rIn : 0, clear = (l) => l.map((q) => { if (q === tips[j]) return q; let r = q; for (const t of L) r = outOf(r, t); return [!low && q[0] < 1e-9 ? 0 : Math.max(low, r[0]), Math.max(0, r[1])]; }), p = fill(clear(at0 ? through(lo, nr, at0.k, lengthTo(lo, (q) => q[0] >= at0.c[0])) : evenly(lo, nr)), clear(s0 ? through(si, nz, ks, lengthTo(si, (q) => q === tips[j])) : evenly(si, nz)), clear(at0 ? through(up, nr, at0.k, lengthTo(up, (q) => q === at0.c)) : evenly(up, nr)), nr, nz, inn ? evenly(inn, nz) : null), at = fieldAt(b, b.planes[j]), F = p.map(at); return { p, e: F.map((x) => Math.max(0, x.e)), T: F.some((x) => x.T != null) ? F.map((x) => x.T ?? 20) : undefined, cl: F.map((x) => Math.max(0, x.cl)), oy: F.map((x) => Math.max(0, x.oy)), cracked: F.map((x) => x.cr || 0) }; }) };
  }
  /* smallest corner angle of the elements in the planes, turned over ones count as 0 */
  function skew(b) {
    const N = b.nr + 1; let m = 180; for (const { p } of b.planes) for (let k = 0; k < b.nz; k++) for (let i = 0; i < b.nr; i++) { const c = [i + k * N, i + 1 + k * N, i + 1 + (k + 1) * N, i + (k + 1) * N].map((q) => p[q]); for (let s = 0; s < 4; s++) { const a = c[(s + 3) % 4], o = c[s], n = c[(s + 1) % 4], u = [n[0] - o[0], n[1] - o[1]], v = [a[0] - o[0], a[1] - o[1]], w = (Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]) * 180) / Math.PI; m = Math.min(m, w <= 0 ? 0 : w, 180 - w); } } return Math.max(0, m);
  }

  /* ---------------- text for the solver: one step, the punch goes down by dz ---------------- */
  const f = (x) => (Math.abs(x) < 1e-12 ? '0' : String(+x.toFixed(7)));
  const ids = (l) => { const o = []; for (let i = 0; i < l.length; i += 12) o.push(l.slice(i, i + 12).join(', ') + ','); return o; };
  function deck(b, punch, z0, dz, job) {
    const layers = b.planes.length - 1, th = angles(layers), N = b.nr + 1, M = b.nz + 1, L = ['*HEADING', 'Cadora: head in shaped tools, one twelfth', '*NODE, NSET=NALL'], id = new Array((layers + 1) * N * M); let n = 0; const temp = [], back = [];
    for (let j = 0; j <= layers; j++) b.planes[j].p.forEach(([r, z], q) => { const axis = q % N === 0; if (axis && j) { id[j * N * M + q] = id[q]; return; } id[j * N * M + q] = ++n; back.push([j, q]); L.push(`${n}, ${f(r * Math.cos(th[j]))}, ${f(r * Math.sin(th[j]))}, ${f(z)}`); temp.push(b.planes[j].e[q]); });
    const count = n, at = (j, i, k) => id[j * N * M + i + k * N], hex = [], wed = []; let e = 0; const faces = [], bottomF = [], sideF = [], topF = [];
    for (let j = 0; j < layers; j++) for (let k = 0; k < b.nz; k++) for (let i = 0; i < b.nr; i++) {
      e++;
      if (i === 0) wed.push(`${e}, ${[at(j, 0, k), at(j, 1, k), at(j + 1, 1, k), at(j, 0, k + 1), at(j, 1, k + 1), at(j + 1, 1, k + 1)].join(', ')}`);
      else hex.push(`${e}, ${[at(j, i, k), at(j, i + 1, k), at(j + 1, i + 1, k), at(j + 1, i, k), at(j, i, k + 1), at(j, i + 1, k + 1), at(j + 1, i + 1, k + 1), at(j + 1, i, k + 1)].join(', ')}`);
      if (k === 0) bottomF.push(`${e}, S1`); if (k === b.nz - 1) topF.push(`${e}, S2`); if (i === b.nr - 1) sideF.push(`${e}, S4`);
    }
    faces.push(...bottomF, ...sideF, ...topF);
    /* faces of the tools: one flat brick behind every piece of the outline, a little wider than the sector */
    const tool = (name, line) => {
      const wide = SECTOR / layers / 2, ang = [-wide, ...Array.from({ length: 2 * layers + 1 }, (_, j) => (SECTOR * j) / (2 * layers)), SECTOR + wide], rows = ang.map(line), nodes = [], els = [], put = (t, r, z) => { nodes.push(++n); L.push(`${n}, ${f(r * Math.cos(t))}, ${f(r * Math.sin(t))}, ${f(z)}`); return n; };
      const thick = 0.8, back2 = rows.map((q) => q.slice(1).map((p, i) => { const a = q[i], l = Math.hypot(p[0] - a[0], p[1] - a[1]) || 1; return [((p[1] - a[1]) / l) * thick, (-(p[0] - a[0]) / l) * thick]; }));
      for (let a = 0; a + 1 < ang.length; a++) for (let i = 0; i + 1 < rows[a].length; i++) {
        const c = [[a, i], [a + 1, i], [a + 1, i + 1], [a, i + 1]].map(([s, k]) => [ang[s], Math.max(rows[s][k][0], 0.02), rows[s][k][1], back2[s][i]]), P3 = (q, o) => { const r = Math.max(0.01, q[1] + (o ? q[3][0] : 0)); return [r * Math.cos(q[0]), r * Math.sin(q[0]), q[2] + (o ? q[3][1] : 0)]; };
        if (Math.hypot(c[0][1] - c[3][1], c[0][2] - c[3][2]) < 1e-5) continue;
        const A = P3(c[0]), B = P3(c[1]), D = P3(c[3]), E = P3(c[0], 1), s = (p, q) => p.map((x, m) => x - q[m]), u = s(B, A), v = s(D, A), w = s(E, A), det = u[0] * (v[1] * w[2] - v[2] * w[1]) - u[1] * (v[0] * w[2] - v[2] * w[0]) + u[2] * (v[0] * w[1] - v[1] * w[0]), o = det > 0 ? c : [c[0], c[3], c[2], c[1]];
        const face = o.map((q) => put(q[0], q[1], q[2])), rear = o.map((q) => put(q[0], Math.max(0.01, q[1] + q[3][0]), q[2] + q[3][1])); els.push([++e, [...face, ...rear]]);
      }
      return { name, nodes, els };
    };
    const tools = [tool('PUNCH', (t) => punch(t).map(([r, z]) => [r, z + z0])), tool('DIE', () => job.die || [[0, 0], [job.outer / 3, 0], [(job.outer * 2) / 3, 0], [job.outer, 0]])];
    L.push('*ELEMENT, TYPE=C3D8, ELSET=EB', ...hex, '*ELEMENT, TYPE=C3D6, ELSET=EB', ...wed); for (const t of tools) L.push(`*ELEMENT, TYPE=C3D8, ELSET=E${t.name}`, ...t.els.map(([k, q]) => `${k}, ${q.join(', ')}`));
    const every = Array.from({ length: count }, (_, i) => i + 1), axis = [], y0 = [], cut = []; back.forEach(([j, q], i) => { if (q % N === 0) axis.push(i + 1); else if (j === 0) y0.push(i + 1); else if (j === layers) cut.push(i + 1); });
    L.push('*NSET, NSET=NB', ...ids(every), '*NSET, NSET=NAX', ...ids(axis), '*NSET, NSET=NY', ...ids(y0)); for (const t of tools) L.push(`*NSET, NSET=N${t.name}`, ...ids(t.nodes));
    for (const i of cut) L.push('*EQUATION', '2', `${i}, 2, ${f(Math.cos(SECTOR))}, ${i}, 1, ${f(-Math.sin(SECTOR))}`);      // the second plane of symmetry
    L.push('*SURFACE, NAME=SB, TYPE=ELEMENT', ...faces); for (const t of tools) L.push(`*SURFACE, NAME=S${t.name}, TYPE=ELEMENT`, ...t.els.map(([k]) => `${k}, S1`));
    const m = job.mat, sig = (x) => Math.max(m.K * Math.pow(Math.max(x, 0.004), m.n), 1); L.push('*MATERIAL, NAME=B', '*ELASTIC', `${m.E}, ${m.nu}`, '*PLASTIC');
    for (const T of [0, 0.02, 0.05, 0.1, 0.2, 0.35, 0.5, 0.75, 1, 1.4, 1.9, 2.5, 3.5, 5]) for (const p of [0, 0.005, 0.01, 0.02, 0.04, 0.07, 0.11, 0.17, 0.25, 0.35, 0.5, 0.7, 1, 1.5, 2.5]) L.push(`${sig(T + p).toFixed(3)}, ${p}, ${T}`);
    L.push('*MATERIAL, NAME=T', '*ELASTIC', '210000, 0.3', '*SOLID SECTION, ELSET=EB, MATERIAL=B', '*SOLID SECTION, ELSET=EPUNCH, MATERIAL=T', '*SOLID SECTION, ELSET=EDIE, MATERIAL=T');
    L.push('*SURFACE INTERACTION, NAME=I', '*SURFACE BEHAVIOR, PRESSURE-OVERCLOSURE=LINEAR', String(job.stiff || STIFF[0]), '*FRICTION', `${job.friction}, ${job.stick || 6000}`); for (const t of tools) L.push('*CONTACT PAIR, INTERACTION=I, TYPE=SURFACE TO SURFACE', `SB, S${t.name}`);
    const heat = [...temp.map((x, i) => `${i + 1}, ${Math.min(5, x).toFixed(5)}`), 'NPUNCH, 0', 'NDIE, 0'];
    L.push('*INITIAL CONDITIONS, TYPE=TEMPERATURE', ...heat, '*STEP, NLGEOM, INC=200', '*CONTROLS, PARAMETERS=TIME INCREMENTATION', '11, 14, 9, 25, 14, 4, , 5', '0.4, 0.5, 0.75, 0.85, , , 1.5', '*CONTROLS, PARAMETERS=FIELD', '0.02, 0.05, , , 0.2', '*STATIC', `${(job.pace || PACE[0])[0]}, 1, 0.003, ${(job.pace || PACE[0])[1]}`, '*TEMPERATURE', ...heat);
    L.push('*BOUNDARY', 'NAX, 1, 2', 'NY, 2, 2', 'NDIE, 1, 3', 'NPUNCH, 1, 2', `NPUNCH, 3, 3, ${f(-dz)}`, '*NODE FILE, NSET=NB', 'U', '*EL FILE, NSET=NB', 'S, PEEQ', '*NODE PRINT, NSET=NPUNCH, TOTALS=ONLY', 'RF', '*END STEP');
    return { text: L.join('\n') + '\n', id, count, back };
  }

  /* number of every node as in the text: the axis belongs to the first plane only unless hollow */
  function numbers(b) { const N = b.nr + 1, S = N * (b.nz + 1), id = [], hollow = b.rIn > 0; let n = 0; for (let j = 0; j < b.planes.length; j++) for (let q = 0; q < S; q++) id.push(!hollow && q % N === 0 && j ? id[q] : ++n); return id; }

  /* advect material grain-flow fibers along plane 0 radial-axial displacement field */
  function advectFibers(fibers, oldPl, newPl, nr, nz) {
    if (!fibers || !fibers.length) return fibers;
    const N = nr + 1, tri = []; for (let k = 0; k < nz; k++) for (let i = 0; i < nr; i++) { const a = i + k * N; tri.push([a, a + 1, a + 1 + N], [a, a + 1 + N, a + N]); }
    return fibers.map((line) => line.map(([r, z]) => {
      for (const t of tri) {
        const [A, B, C] = t.map((q) => oldPl.p[q]), D = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]);
        if (Math.abs(D) < 1e-14) continue;
        const u = ((r - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (z - A[1])) / D, v = ((B[0] - A[0]) * (z - A[1]) - (r - A[0]) * (B[1] - A[1])) / D;
        if (u >= -0.05 && v >= -0.05 && u + v <= 1.05) {
          const w0 = 1 - u - v, n = t.map((q) => newPl.p[q]);
          return [Math.max(0, w0 * n[0][0] + u * n[1][0] + v * n[2][0]), Math.max(0, w0 * n[0][1] + u * n[1][1] + v * n[2][1])];
        }
      }
      let best = 0, d = Infinity; oldPl.p.forEach((q, i) => { const w = (q[0] - r) ** 2 + (q[1] - z) ** 2; if (w < d) { d = w; best = i; } });
      return [Math.max(0, r + (newPl.p[best][0] - oldPl.p[best][0])), Math.max(0, z + (newPl.p[best][1] - oldPl.p[best][1]))];
    }));
  }

  /* the formed head after a step: every node moved, then the planes are cut again at their own angles */
  const sane = (U, h) => { for (const u of U.values()) for (let k = 0; k < 4; k++) if (!Number.isFinite(u[k]) || (k < 3 ? Math.abs(u[k]) > 3 * h : u[k] < -0.01 || u[k] > 20)) return false; return true; };
  function moved(b, D, U, extra = null) {
    const layers = b.planes.length - 1, th = angles(layers), S = (b.nr + 1) * (b.nz + 1), P = [], hollow = b.rIn > 0;
    const tMap = extra && extra.temp, clMap = extra && extra.damageCL, oyMap = extra && extra.damageOy, hvMap = extra && extra.hv, crMap = extra && extra.cracked;
    for (let j = 0; j <= layers; j++) P.push(b.planes[j].p.map(([r, z], q) => {
      const id = D.id[j * S + q], u = U.get(id), x = r * Math.cos(th[j]) + u[0], y = r * Math.sin(th[j]) + u[1];
      return {
        t: Math.atan2(y, x), r: Math.hypot(x, y), z: z + u[2], e: b.planes[j].e[q] + u[3],
        T: tMap && tMap.has(id) ? tMap.get(id) : (b.planes[j].T ? b.planes[j].T[q] : null),
        cl: (b.planes[j].cl ? b.planes[j].cl[q] : 0) + (clMap && clMap.has(id) ? clMap.get(id) : 0),
        oy: (b.planes[j].oy ? b.planes[j].oy[q] : 0) + (oyMap && oyMap.has(id) ? oyMap.get(id) : 0),
        hv: hvMap && hvMap.has(id) ? hvMap.get(id) : (b.planes[j].hv ? b.planes[j].hv[q] : null),
        cr: (crMap && crMap.has(id) ? crMap.get(id) : 0) || (b.planes[j].cracked ? b.planes[j].cracked[q] : 0),
      };
    }));
    const planes = th.map((t, j) => {
      const p = [], e = [], T = [], cl = [], oy = [], hv = [], cracked = [];
      for (let q = 0; q < S; q++) {
        let o;
        if (!hollow && q % (b.nr + 1) === 0) o = { ...P[0][q], r: 0 };
        else if (j === 0 || j === layers) o = P[j][q];
        else { let a = 0; while (a < layers - 1 && P[a + 1][q].t < t) a++; const A = P[a][q], B = P[a + 1][q], w = Math.abs(B.t - A.t) > 1e-9 ? Math.max(0, Math.min(1, (t - A.t) / (B.t - A.t))) : 0; o = { r: lerp(A.r, B.r, w), z: lerp(A.z, B.z, w), e: lerp(A.e, B.e, w), T: A.T != null && B.T != null ? lerp(A.T, B.T, w) : null, cl: lerp(A.cl, B.cl, w), oy: lerp(A.oy, B.oy, w), hv: A.hv != null && B.hv != null ? lerp(A.hv, B.hv, w) : null, cr: (A.cr || B.cr) ? 1 : 0 }; }
        p.push([o.r, o.z]); e.push(o.e); if (o.T != null) T.push(o.T); cl.push(o.cl); oy.push(o.oy); if (o.hv != null) hv.push(o.hv); cracked.push(o.cr ? 1 : 0);
      }
      return { p, e, ...(T.length === S ? { T } : {}), cl, oy, ...(hv.length === S ? { hv } : {}), cracked };
    });
    const fibers = b.fibers ? advectFibers(b.fibers, b.planes[0], planes[0], b.nr, b.nz) : undefined;
    return { nr: b.nr, nz: b.nz, ...(hollow ? { rIn: b.rIn } : {}), ...(fibers ? { fibers } : {}), planes };
  }

  /* height of the punch's rim at its first touch, looked for over the whole head and not only at the axis */
  function firstTouch(body, punch) {
    const n = body.planes.length - 1, slack = 0.018 * Math.max(...body.planes.flatMap((pl) => pl.p.map((q) => q[0]))); let m = 0;
    body.planes.forEach((pl, j) => {
      const o = punch((SECTOR * j) / n);
      for (const [r0, h] of outline(body, pl)) {
        const r = Math.max(0, r0 - slack); let z = -Infinity;
        for (let i = 1; i < o.length; i++) { const [a, b] = [o[i - 1], o[i]], lo = Math.min(a[0], b[0]), hi = Math.max(a[0], b[0]); if (r < lo - 1e-9 || r > hi + 1e-9) continue; z = Math.max(z, hi - lo < 1e-6 ? Math.max(a[1], b[1]) : lerp(a[1], b[1], (r - a[0]) / (b[0] - a[0]))); }
        if (z > -Infinity) m = Math.max(m, h - z);
      }
    });
    return m;
  }

  /* Does the piece bend aside? The usual rule of cold heading: the length that no wall holds may be 2.3 diameters in one flat blow and 4.5 under a
   * cone punch. Held is what stands close to the wall of the die (one tenth of the diameter). sf: load at which a straight column bends (tangent
   * modulus) over the load at which it begins to flow; for information, the rule decides */
  /* In an open extrusion the wire is pushed, not upset: below its flow stress it bends aside like a column. push: the stress in it. The limit is the free length at which the
   * column formula (elastic modulus well below the flow stress, tangent modulus near it) leaves 1.5 times the load, 10 diameters at most */
  function bucklingCheck(body, job, push = 0) {
    const p0 = body.planes[0].p, N = body.nr + 1, side = Array.from({ length: body.nz + 1 }, (_, k) => p0[k * N + body.nr]), zs = p0.map((q) => q[1]), zMin = Math.min(...zs), all = Math.max(...zs) - zMin;
    const rOut = side.reduce((a, q) => a + q[0], 0) / side.length, rIn = body.rIn || 0, wall = (z) => { let r = Infinity; const l = job.die || []; for (let i = 1; i < l.length; i++) { const [a, b] = [l[i - 1], l[i]]; if (Math.abs(b[1] - a[1]) > 1e-6 && z >= Math.min(a[1], b[1]) && z <= Math.max(a[1], b[1])) r = Math.min(r, lerp(a[0], b[0], (z - a[1]) / (b[1] - a[1]))); } return r; };
    let free = 0; for (let i = 0; i < 60; i++) if (!(wall(zMin + (all * (i + 0.5)) / 60) - rOut < 0.2 * rOut)) free += all / 60;
    const L = Math.max(0, free - (job.held || 0)), ratio = L / (2 * rOut), limit = job.cone ? 4.5 : 2.3, m = job.mat || metal(job.matKey), eps = Math.max(0.01, body.planes[0].e.reduce((a, b) => a + b, 0) / body.planes[0].e.length);
    const Et = m.K * m.n * Math.pow(eps, m.n - 1), rGyr = Math.sqrt((rOut * rOut + rIn * rIn) / 4), sig = m.K * Math.pow(eps, m.n), sf = L > 0 ? Math.min(99, (Math.PI * Math.PI * Et) / Math.pow((0.85 * L) / rGyr, 2) / sig) : 99;
    if (job.column && push > 0) {
      const flow = m.K * Math.pow(Math.max(0.002, eps - 0.008), m.n), bend = (Math.PI * Math.PI * (push < 0.8 * flow ? m.E : Et)) / Math.pow((0.85 * Math.max(L, 1e-6)) / rGyr, 2), most = Math.min(10, ratio * Math.sqrt(bend / (1.5 * push)));
      return { status: ratio <= most ? 'PASS' : ratio <= 1.15 * most ? 'WARN' : 'RISK', ratio: +ratio.toFixed(2), limit: +most.toFixed(1), sf: +Math.min(99, bend / push).toFixed(2), column: true };
    }
    return { status: ratio <= limit ? 'PASS' : ratio <= 1.15 * limit ? 'WARN' : 'RISK', ratio: +ratio.toFixed(2), limit, sf: +sf.toFixed(2) };
  }

  /* One blow. body: what is pressed; punch(t): outline; height: how high the head is when the punch has arrived (cavity depth + gap).
   * job: { matKey, friction, mesh, outer, die: outline of the die [r, z] from the axis outwards when it is not flat, own: the step of flow-solver.js in place of CalculiX }. */
  const metal = (key) => { const row = Mats.get(key), base = Mats.flowRow(key); return { K: base.K, n: base.n, E: row.E, nu: row.nu, density: base.density, cp: base.cp, k: base.k, C: base.C, m: base.m, Tm: base.Tm, Ccrit: base.Ccrit, hv: base.hv }; };
  /* short steps in the last quarter of the way: the load rises steeply there, and long ones gave it up to a tenth too low */
  async function blow(body, punch, depth, gap, job, solve, say = () => {}) {
    const J = { ...job, mat: job.mat || metal(job.matKey) }, G = MESH[job.mesh] || MESH.coarse, want = volume(body), top = firstTouch(body, punch) + depth, stroke = top - depth - gap, size = job.size || G.h * Math.cbrt(want), force = [], frames = [{ way: 0, body }];
    const order = job.order || STIFF, used = []; let lead = 0, s = 0, b = body, step = job.own ? 0.03 : 0.05, fails = 0, n = 0, worst = 90, killedCount = 0, maxDeflectMm = 0; if (!(stroke > 0)) throw new Error('The punch does not touch the metal before it arrives.');
    const spd = Math.max(1, job.ramSpeed || 100);
    while (s < stroke - 1e-6 && n < 120 && fails < 6) {
      n++; const z0 = top - depth - s, lines = (t) => [punch(t).map(([r, z]) => [r, z + z0]), job.die || [[0, 0], [job.outer, 0]]];
      const now = renew(b, size * (fails % 2 ? 0.93 : 1), want, lines, job.die ? 1.75 : 1, job.tail, job.corners), high = Math.max(...now.planes[0].p.map((q) => q[1])), left = stroke - s, big = (job.own && left < 0.25 * stroke ? Math.min(step, 0.016) : step) * high, dz = left <= big * 1.3 ? left : left < 2 * big ? left / 2 : big;
      let D = null, res = null, done = 0, why = '';
      if (job.own) { const r = await job.own(now, punch, z0, dz, { ...J, dt: dz / spd }); if (r && r.time === 1 && r.nodes && sane(r.nodes, high)) { done = 1; res = r; D = { id: numbers(now) }; used.push(J.stiff || 0); if (r.summary) { killedCount = Math.max(killedCount, r.summary.killedCount || 0); maxDeflectMm = Math.max(maxDeflectMm, r.summary.maxDieDeflectMm || 0); } } else why = (r && r.why) || 'no result'; } else
      for (const [i, stiff] of order.entries()) {
        const pace = (lead + i) % PACE.length, T = deck(now, punch, z0, dz, { ...J, stiff, pace: PACE[pace] }); let r = null; try { r = await solve(T.text, T); } catch (e) { if (/cancel|abort/i.test(String(e && e.message))) throw e; r = { why: String((e && e.message) || e) }; }
        const part = r && r.time > 0.02 && r.nodes && r.nodes.size >= T.count && sane(r.nodes, high) ? Math.min(1, r.time) : 0; if (r && r.why) why = r.why; if (part > done) { done = part; res = r; D = T; } if (done > 0.999) { used.push(stiff); lead = pace; break; }
      }
      if (done < 0.3) done = 0;
      if (!done) { fails++; step *= 0.5; say({ way: s / stroke, failed: true, why }); continue; }
      if (done < 1 && left - done * dz < 0.35 * big && step > 0.008) { step *= 0.5; say({ way: s / stroke, again: true }); continue; }      // no tiny rest: its load would come out too low
      /* round a pin in a domed head one corner of the grid lies on the smooth surface and is flat from the start: shorter steps do not help it, only what gets worse counts */
      const next = moved(now, D, res.nodes, res); if (job.own && skew(next) < (job.corners === true ? Math.min(5, 0.7 * skew(now)) : 5) && dz > 0.0045 * high) { step = (0.5 * dz) / high; say({ way: s / stroke, again: true }); continue; }
      b = next; for (const [t, kN] of res.force) if (t <= done + 1e-6) force.push([s + t * dz, kN * COPIES]); s += done * dz; frames.push({ way: s, body: b, ...(res.contact ? { touch: res.contact, rim: top - depth - s } : {}) }); worst = skew(b); fails = 0; step = done > 0.999 ? Math.min(job.own ? 0.035 : 0.06, step * 1.25) : Math.max(0.008, step * 0.6);
      say({ way: s / stroke, force: force.length ? force[force.length - 1][1] : 0, elements: now.nr * now.nz * (now.planes.length - 1), skew: worst, steps: n });
    }
    const last = renew(b, size, want, (t) => [punch(t).map(([r, z]) => [r, z + top - depth - s]), job.die || [[0, 0], [job.outer, 0]]], job.die ? 1.75 : 1, job.tail, job.corners);
    const maxCL = Math.max(0, ...last.planes.flatMap((pl) => pl.cl || [0])), maxOy = Math.max(0, ...last.planes.flatMap((pl) => pl.oy || [0])), maxTemp = Math.max(20, ...last.planes.flatMap((pl) => pl.T || [job.tempC || 20]));
    const buckling = bucklingCheck(body, J, (1000 * force.reduce((m, q) => Math.max(m, q[1]), 0)) / (Math.PI * Math.max(...body.planes[0].p.map((q) => q[0])) ** 2));
    return { body: last, force, frames, reached: s / stroke, stroke, stiff: used, skew: worst, steps: n, volume: want, peak: force.reduce((m, q) => Math.max(m, q[1]), 0), damage: { cl: maxCL, oyane: maxOy, killedCount }, maxTempC: maxTemp, maxDieDeflectMm: +maxDeflectMm.toFixed(4), buckling };
  }

  /* room between the closed tools inside the radius R, in mm3 of the whole head */
  function room(punch, gap, R, die) {
    const high = (l, r, top) => { let y = null; for (let i = 1; i < l.length; i++) { const a = l[i - 1], b = l[i]; if (a[0] !== b[0] && (a[0] - r) * (b[0] - r) <= 0) { const z = lerp(a[1], b[1], (r - a[0]) / (b[0] - a[0])); y = y == null ? z : top ? Math.max(y, z) : Math.min(y, z); } } return y || 0; }, n = 24, m = 600; let v = 0;
    for (let j = 0; j < n; j++) { const o = punch(((j + 0.5) * SECTOR) / n); for (let i = 0; i < m; i++) { const r = ((i + 0.5) * R) / m; v += r * (gap + high(o, r, true) - (die ? high(die, r, false) : 0)); } } return (v * (R / m) * 2 * Math.PI) / n;
  }

  /* how well the tool is filled: largest distance from the metal to the wall of the hexagon at the edge, width over the edges, flange */
  function measure(res, q) {
    const last = res.body.planes, lay = last.length - 1, wide = (pl, lo, hi) => { let m = 0; const o = outline(res.body, pl); for (let i = 1; i < o.length; i++) for (let k = 0; k <= 8; k++) { const z = lerp(o[i - 1][1], o[i][1], k / 8); if (z >= lo && z <= hi) m = Math.max(m, lerp(o[i - 1][0], o[i][0], k / 8)); } return m; }, all = [0, Infinity];
    const foot = q.flangeD > q.size ? q.rim + ((q.flangeD - q.size) / 2) * Math.tan(((q.cone || 0) * Math.PI) / 180) : 0, lo = foot + 0.15 * (q.depth - foot), hi = foot + 0.75 * (q.depth - foot), gap = res.gap || 0;
    const hvMax = Mats && Mats.hardnessHV ? Mats.hardnessHV(metal(q.matKey || 'C1018'), Math.max(...last.flatMap((pl) => pl.e)), res.maxTempC || 20) : 180;
    return { corners: 2 * wide(last[lay], lo + gap, hi + gap), flats: 2 * wide(last[0], lo + gap, hi + gap), cavity: 2 * (q.bihex ? bihexR(q.size, q.edgeR || 0, 0) : q.hex ? hexR(q.size, q.edgeR || 0, SECTOR) : q.size / 2), flange: last.map((pl) => 2 * wide(pl, ...all)), strain: Math.max(...last.flatMap((pl) => pl.e)), hvMax };
  }

  return { SECTOR, COPIES, MESH, evenly, fill, conePunch, headPunch, recessPunch, hexR, bihexR, blank, renew, volume, outline, skew, deck, moved, firstTouch, numbers, metal, room, blow, measure, bucklingCheck };
})();

if (typeof module !== 'undefined') module.exports = FeaHead;
if (typeof window !== 'undefined') window.FeaHead = FeaHead;
