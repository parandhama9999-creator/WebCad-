// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Symmetric sparse equations with a small block for every node: LDLt, fronts joined along a tree of cuts through the body (nested dissection).
 * The matrix may have positive and negative pivots as long as it is quasi-definite (movements positive, pressures negative): then every order works without
 * looking for pivots. Pure (webcad/tests/tet-press.test.js). */
'use strict';

const SparseLDL = (() => {
  /* N nodes, pairs of neighbours from els (lists of nodes), X: places (only for good cuts), d: unknowns per node */
  function plan(N, els, X, d) {
    const near = Array.from({ length: N }, () => new Set()); for (const e of els) for (const a of e) for (const b of e) if (a !== b) near[a].add(b);
    /* order: the body is halved at its longest side; the nodes of one half that touch the other come last */
    const groups = [], side = new Int8Array(N); (function halve(list) {
      if (list.length <= 28) { if (list.length) groups.push(list); return; } let ax = 0, wide = -1; for (let k = 0; k < 3; k++) { let lo = Infinity, hi = -Infinity; for (const a of list) { const x = X[3 * a + k]; if (x < lo) lo = x; if (x > hi) hi = x; } if (hi - lo > wide) { wide = hi - lo; ax = k; } }
      const s = list.slice().sort((a, b) => X[3 * a + ax] - X[3 * b + ax] || a - b), h = s.length >> 1; s.forEach((a, i) => { side[a] = i < h ? 1 : 2; }); const cutA = [], cutB = [], A = [], B = [];
      for (const a of s) { const o = side[a] === 1 ? 2 : 1; let t = false; for (const b of near[a]) if (side[b] === o) { t = true; break; } (side[a] === 1 ? (t ? cutA : A) : t ? cutB : B).push(a); }
      for (const a of s) side[a] = 0; const first = cutA.length <= cutB.length, cut = first ? cutA : cutB, P = first ? A : A.concat(cutA), Q = first ? B.concat(cutB) : B; if (!P.length || !Q.length) { groups.push(list); return; } halve(P); halve(Q); if (cut.length) groups.push(cut);
    })(Array.from({ length: N }, (_, i) => i));
    const rank = new Int32Array(N), of = new Int32Array(N); let r = 0; groups.forEach((g, i) => g.forEach((a) => { rank[a] = r++; of[a] = i; }));
    /* blocks (row, column) with rank[row] >= rank[column] */
    const start = new Int32Array(N + 1), rows = []; const at = new Map(); for (let a = 0; a < N; a++) { start[a] = rows.length; at.set(a * N + a, rows.length); rows.push(a); for (const b of near[a]) if (rank[b] > rank[a]) { at.set(b * N + a, rows.length); rows.push(b); } } start[N] = rows.length;
    const kids = groups.map(() => []), fronts = []; let most = 0, big = 0, flops = 0; const place = new Int32Array(N).fill(-1);
    groups.forEach((g, i) => {
      const last = rank[g[g.length - 1]], set = new Set(); for (const a of g) for (const b of near[a]) if (rank[b] > last) set.add(b); for (const c of kids[i]) for (const b of fronts[c].rest) if (rank[b] > last) set.add(b);
      const rest = [...set].sort((a, b) => rank[a] - rank[b]), all = g.concat(rest), m = d * all.length, p = d * g.length; all.forEach((a, k) => { place[a] = k; });
      const own = []; for (const a of g) for (let q = start[a]; q < start[a + 1]; q++) own.push(q, place[rows[q]], place[a]); const from = kids[i].map((c) => ({ c, to: Int32Array.from(fronts[c].rest, (b) => place[b]) }));
      fronts.push({ own: Int32Array.from(own), rest, all: Int32Array.from(all), m, p, from, L: new Float64Array(p * m) }); if (rest.length) kids[of[rest[0]]].push(i); most = Math.max(most, m); big += p * m; flops += p * m * m; for (const a of all) place[a] = -1;
    });
    return { N, d, rank, at, rows, start, fronts, val: new Float64Array(rows.length * d * d), size: big, flops, most, work: [] };
  }
  /* where the block (a, b) lies: number of the block, negative (-1 - number) when it is held as (b, a) */
  const block = (P, a, b) => (P.rank[a] >= P.rank[b] ? P.at.get(a * P.N + b) : -1 - P.at.get(b * P.N + a));

  /* dense front, lower half in rows: the first p unknowns are taken out, the rest is what stays for the parent. sg: sign of every pivot */
  function dense(A, m, p, sg, row) {
    const NB = 32; for (let k0 = 0; k0 < p; k0 += NB) {
      const k1 = Math.min(p, k0 + NB); for (let i = k0; i < m; i++) {
        const ri = i * m, e = Math.min(i, k1); for (let j = k0; j < e; j++) { const rj = j * m; let s = A[ri + j]; for (let k = k0; k < j; k++) s -= A[ri + k] * sg[k] * A[rj + k]; A[ri + j] = s * A[rj + j] * sg[j]; }
        if (i < k1) { let s = A[ri + i]; for (let k = k0; k < i; k++) s -= A[ri + k] * A[ri + k] * sg[k]; s *= sg[i]; if (!(s > 0)) return false; A[ri + i] = 1 / Math.sqrt(s); }
      }
      const w = k1 - k0; for (let i = k1; i < m; i++) {
        const ri = i * m; for (let k = 0; k < w; k++) row[k] = A[ri + k0 + k] * sg[k0 + k]; let j = k1; for (; j + 3 <= i; j += 4) {
          const a = j * m + k0, b = a + m, c = b + m, e = c + m; let s0 = 0, s1 = 0, s2 = 0, s3 = 0; for (let k = 0; k < w; k++) { const x = row[k]; s0 += x * A[a + k]; s1 += x * A[b + k]; s2 += x * A[c + k]; s3 += x * A[e + k]; } A[ri + j] -= s0; A[ri + j + 1] -= s1; A[ri + j + 2] -= s2; A[ri + j + 3] -= s3; }
        for (; j <= i; j++) { const a = j * m + k0; let s = 0; for (let k = 0; k < w; k++) s += row[k] * A[a + k]; A[ri + j] -= s; }
      }
    } return true;
  }
  /* the same loop as WebAssembly (webcad/wasm/src/front.c), several times quicker; without it everything still works */
  const CODE = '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';
  let fast; function start() { try { const raw = typeof atob === 'function' ? Uint8Array.from(atob(CODE), (c) => c.charCodeAt(0)) : Buffer.from(CODE, 'base64'), memory = new WebAssembly.Memory({ initial: 4 }), run = new WebAssembly.Instance(new WebAssembly.Module(raw), { env: { memory } }).exports.front; return { memory, run, base: 65536 }; } catch (e) { return null; } }
  function take(A, m, p, sg, row) {
    if (fast === undefined) fast = start(); if (!fast || m < 24) return dense(A, m, p, sg, row); const at = fast.base + 8 * (p + 66), need = at + 8 * m * m - fast.memory.buffer.byteLength; if (need > 0) try { fast.memory.grow(Math.ceil(need / 65536)); } catch (e) { return dense(A, m, p, sg, row); }
    const M = new Float64Array(fast.memory.buffer); M.set(sg, fast.base / 8); M.set(A, at / 8); const ok = fast.run(at, m, p, fast.base, fast.base + 8 * p); if (ok) A.set(M.subarray(at / 8, at / 8 + m * m)); return Boolean(ok);
  }
  /* sign: of the d unknowns of a node, 1 or -1 */
  function factor(P, sign) {
    const { d, fronts, val } = P, row = new Float64Array(32), left = [], dd = d * d; P.sign = sign;
    for (let i = 0; i < fronts.length; i++) {
      const f = fronts[i], { m, p, own } = f, A = new Float64Array(m * m); if (!f.sg) f.sg = Float64Array.from({ length: p }, (_, k) => sign[k % d]);
      for (let q = 0; q < own.length; q += 3) { const o = own[q] * dd, r = d * own[q + 1], c = d * own[q + 2]; for (let x = 0; x < d; x++) for (let y = 0; y < d; y++) if (r + x >= c + y) A[(r + x) * m + c + y] += val[o + d * x + y]; }
      for (const { c, to } of f.from) { const U = left[c], n = to.length, k = d * n; for (let a = 0; a < n; a++) for (let b = 0; b <= a; b++) { const ra = d * to[a], rb = d * to[b]; for (let x = 0; x < d; x++) { const s = (d * a + x) * k + d * b, t = (ra + x) * m + rb, e = a === b ? x + 1 : d; for (let y = 0; y < e; y++) A[t + y] += U[s + y]; } } left[c] = null; }
      if (!(P.plain ? dense : take)(A, m, p, f.sg, row)) return false; const L = f.L; for (let r = 0; r < m; r++) for (let c = 0, e = Math.min(p, r + 1); c < e; c++) L[r * p + c] = A[r * m + c];
      const k = m - p, U = new Float64Array(k * k); for (let r = 0; r < k; r++) for (let c = 0; c <= r; c++) U[r * k + c] = A[(r + p) * m + p + c]; left[i] = U;
    } return true;
  }
  function solve(P, b) {
    const { d, fronts } = P; for (const f of fronts) {
      const { m, p, L, all, sg } = f, x = f.x || (f.x = new Float64Array(m)); for (let a = 0; a < all.length; a++) for (let k = 0; k < d; k++) x[d * a + k] = d * a < p ? b[d * all[a] + k] : 0;
      for (let r = 0; r < p; r++) { let s = x[r]; for (let c = 0; c < r; c++) s -= L[r * p + c] * x[c]; x[r] = s * L[r * p + r]; } for (let r = p; r < m; r++) { let s = 0; for (let c = 0; c < p; c++) s += L[r * p + c] * x[c]; b[d * all[(r / d) | 0] + (r % d)] -= s; }
      for (let r = 0; r < p; r++) b[d * all[(r / d) | 0] + (r % d)] = x[r] * sg[r];
    }
    for (let i = fronts.length - 1; i >= 0; i--) {
      const { m, p, L, all, x } = fronts[i]; for (let r = 0; r < m; r++) x[r] = b[d * all[(r / d) | 0] + (r % d)]; for (let r = m - 1; r >= p; r--) { const q = x[r]; if (q) for (let c = 0; c < p; c++) x[c] -= L[r * p + c] * q; }
      for (let r = p - 1; r >= 0; r--) { const q = (x[r] *= L[r * p + r]); for (let c = 0; c < r; c++) x[c] -= L[r * p + c] * q; } for (let r = 0; r < p; r++) b[d * all[(r / d) | 0] + (r % d)] = x[r];
    } return b;
  }
  return { plan, block, factor, solve };
})();

if (typeof module !== 'undefined') module.exports = SparseLDL;
if (typeof window !== 'undefined') window.SparseLDL = SparseLDL;
if (typeof self !== 'undefined') self.SparseLDL = SparseLDL;
