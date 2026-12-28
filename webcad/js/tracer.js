// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* TRACEIMAGE: the lines of a scanned or photographed drawing become lines, arcs and circles.
 *
 *   ink()      how much ink there is at every point, whatever the paper, the light or the colour of the lines
 *   thin()     the ink thinned to paths one point wide
 *   refine()   the middle of the line at every point of a path, from the ink across it: finer than the points of the picture
 *   split()    a path cut into straight pieces and arcs, as few as the ink allows
 *   merge()    pieces of one line or one circle, cut apart where other lines cross, become one again
 *   dashes()   dashed lines and circles, with their linetype
 *   tidy()     level, upright and 45 degree lines exactly so, corners closed, equal circles equal, one centre for circles that share it
 *   compare()  what of the ink has no line, and which line has no ink
 *
 * Everything here is plain arithmetic on arrays and is tested without the app. A trace is never exact: what is doubtful is said and marked. */
'use strict';
if (typeof window === 'undefined' && typeof importScripts === 'function') importScripts('figures.js');
const Tracer = (() => {
  const F0 = typeof Figures !== 'undefined' ? Figures : typeof require === 'function' ? require('./figures.js') : null;
  const P = (x, y) => ({ x, y }), dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), TAU = 2 * Math.PI, turn = (w) => ((w % TAU) + TAU) % TAU;
  const median = (l) => { if (!l.length) return 0; const s = Array.from(l).sort((a, b) => a - b); return (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2; };

  /* ================= the ink ================= */
  /* pic: { w, h, data } with four bytes a point, or { w, h, gray }. Gives 0 (paper) to 1 (black line) for every point */
  function ink(pic) {
    const { w, h } = pic, n = w * h, v = new Uint8Array(n), hist = new Uint32Array(256);
    if (pic.gray) v.set(pic.gray); else for (let i = 0, j = 0; i < n; i++, j += 4) v[i] = (pic.data[j] * 77 + pic.data[j + 1] * 151 + pic.data[j + 2] * 28) >> 8;
    for (let i = 0; i < n; i += 7) hist[v[i]]++; let c = 0, mid = 0; while (mid < 255 && (c += hist[mid]) < n / 14) mid++;
    /* coloured lines count like black ones; light lines on a dark ground are turned round */
    const dark = mid < 110; if (pic.gray) { if (dark) for (let i = 0; i < n; i++) v[i] = 255 - v[i]; } else for (let i = 0, j = 0; i < n; i++, j += 4) v[i] = dark ? 255 - Math.max(pic.data[j], pic.data[j + 1], pic.data[j + 2]) : Math.min(pic.data[j], pic.data[j + 1], pic.data[j + 2]);
    /* the brightness of the paper, patch by patch */
    const bs = Math.max(12, Math.min(64, Math.round(Math.max(w, h) / 60))), bw = Math.ceil(w / bs), bh = Math.ceil(h / bs), B = new Float32Array(bw * bh), M = new Float32Array(bw * bh);
    for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) { const g = new Uint32Array(256); let m = 0; for (let y = by * bs; y < Math.min(h, (by + 1) * bs); y++) for (let x = bx * bs; x < Math.min(w, (bx + 1) * bs); x++) { g[v[y * w + x]]++; m++; } let q = 0, k = 255; while (k > 0 && (q += g[k]) < m * 0.25) k--; B[by * bw + bx] = k; }
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { let m = 0; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const X = x + i, Y = y + j; if (X >= 0 && Y >= 0 && X < bw && Y < bh) m = Math.max(m, B[Y * bw + X]); } M[y * bw + x] = m; }
    const paper = (x, y) => { const X = Math.max(0, Math.min(bw - 1.001, (x + 0.5) / bs - 0.5)), Y = Math.max(0, Math.min(bh - 1.001, (y + 0.5) / bs - 0.5)), i = Math.floor(X), j = Math.floor(Y), a = X - i, b = Y - j, i1 = Math.min(bw - 1, i + 1), j1 = Math.min(bh - 1, j + 1); return (M[j * bw + i] * (1 - a) + M[j * bw + i1] * a) * (1 - b) + (M[j1 * bw + i] * (1 - a) + M[j1 * bw + i1] * a) * b; };
    const out = new Float32Array(n), deep = new Uint32Array(256); for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { const p = paper(x, y), d = Math.max(0, p - v[i]) * 255 / Math.max(60, p); out[i] = d; deep[Math.min(255, Math.round(d))]++; }
    /* a full line is the depth that the darkest part of the lines reaches */
    let all = 0; for (let k = 40; k < 256; k++) all += deep[k]; let q = 0, full = 255; while (full > 60 && (q += deep[full]) < all * 0.12) full--;
    let s = 0, m = 0; for (let i = 0; i < n; i++) { const e = Math.min(1, out[i] / full); out[i] = e; if (e < 0.12 && e > 0) { s += e * e; m++; } }
    return { w, h, ink: out, noise: Math.sqrt(s / Math.max(1, m)) * Math.sqrt(m / n), dark };
  }
  /* the grain of a noisy picture is evened out before the lines are looked for; the middle of a line stays where it is */
  function calm(I, g) {
    if (!g) return I; const { w, h } = I, r = Math.ceil(2.6 * g), f = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * g * g))), s = f.reduce((a, b) => a + b); for (let i = 0; i < f.length; i++) f[i] /= s;
    const A = new Float32Array(w * h), out = new Float32Array(w * h), K = I.ink; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let e = 0; for (let k = -r; k <= r; k++) { const X = x + k; if (X >= 0 && X < w) e += K[y * w + X] * f[k + r]; } A[y * w + x] = e; }
    for (let y = 0; y < h; y++) for (let k = -r; k <= r; k++) { const Y = y + k; if (Y < 0 || Y >= h) continue; const c = f[k + r], a = y * w, b = Y * w; for (let x = 0; x < w; x++) out[a + x] += A[b + x] * c; } return { ...I, ink: out };
  }
  /* edge-aware unsharp mask: sharpens soft blurred lines without amplifying flat paper grain (values within cut are untouched) */
  function sharpen(I, r, amt, cut) {
    const B = calm(I, r), K = I.ink, out = new Float32Array(K.length);
    for (let i = 0; i < out.length; i++) { const d = K[i] - B.ink[i], v = Math.abs(d) > cut ? K[i] + amt * d : K[i]; out[i] = v < 0 ? 0 : v > 1 ? 1 : v; }
    return { ...I, ink: out };
  }
  /* what the bare paper shows: its usual value and how much that varies */
  function grain(I) {
    const { w, h, ink: K } = I, H = new Uint32Array(1000), at = (H, n, q) => { let c = 0, i = 0; while (i < 999 && (c += H[i]) < n * q) i++; return i / 1000; }; let n = 0; for (let i = 0; i < K.length; i += 3) { H[Math.min(999, Math.floor(K[i] * 1000))]++; n++; } const m = at(H, n, 0.45); let s = (at(H, n, 0.75) - m) / 0.8;
    /* where a drawing fills the sheet, the soft edges of its lines are more than a quarter of it: the empty places tell what is grain */
    if (s > 0.004) { const b = 24, l = []; for (let y = 0; y + b <= h; y += b) for (let x = 0; x + b <= w; x += b) { const G = new Uint32Array(1000); for (let j = y; j < y + b; j++) for (let i = x; i < x + b; i++) G[Math.min(999, Math.floor(K[j * w + i] * 1000))]++; l.push((at(G, b * b, 0.75) - at(G, b * b, 0.45)) / 0.8); } if (l.length > 9) { const e = l.sort((p, q) => p - q)[l.length >> 1]; if (e < 0.55 * s) s = e; } }
    return { m, s: Math.max(0.001, s) };
  }
  /* pale lines in a grainy picture: at every point the ink along the best of sixteen directions, so that the grain evens out along the line */
  function along(I, low, n = 4) {
    const { w, h, ink: K } = I, out = new Float32Array(w * h), D = Array.from({ length: 16 }, (_, k) => { const a = k * Math.PI / 16, l = new Set(); for (let t = -n; t <= n; t++) l.add(Math.round(t * Math.sin(a)) * w + Math.round(t * Math.cos(a))); return [...l]; });
    for (let y = n; y < h - n; y++) for (let x = n, i = y * w + n; x < w - n; x++, i++) { if (K[i] < low) continue; let b = 0; for (const d of D) { let e = 0; for (const o of d) e += K[i + o]; e /= d.length; if (e > b) b = e; } out[i] = 0.35 * K[i] + (1 - 0.35) * b; } return { ...I, ink: out };
  }
  /* the picture in finer points, smooth between the old ones */
  function finer(I, S) {
    if (S === 1) return I; const { w, h } = I, W = w * S, H = h * S, cub = (t) => { const a = Math.abs(t); return a < 1 ? 1.5 * a * a * a - 2.5 * a * a + 1 : a < 2 ? -0.5 * a * a * a + 2.5 * a * a - 4 * a + 2 : 0; };
    const F = Array.from({ length: S }, (_, k) => { const t = (k + 0.5) / S - 0.5; return { o: t < 0 ? -1 : 0, f: [-1, 0, 1, 2].map((j) => cub(t - (t < 0 ? -1 : 0) - j)) }; });
    const A = new Float32Array(W * h), out = new Float32Array(W * H), cl = (i, n) => (i < 0 ? 0 : i >= n ? n - 1 : i);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let k = 0; k < S; k++) { const { o, f } = F[k], r = y * w; A[y * W + x * S + k] = I.ink[r + cl(x + o - 1, w)] * f[0] + I.ink[r + cl(x + o, w)] * f[1] + I.ink[r + cl(x + o + 1, w)] * f[2] + I.ink[r + cl(x + o + 2, w)] * f[3]; }
    for (let y = 0; y < h; y++) for (let k = 0; k < S; k++) { const { o, f } = F[k], r = [cl(y + o - 1, h), cl(y + o, h), cl(y + o + 1, h), cl(y + o + 2, h)].map((q) => q * W), R = (y * S + k) * W; for (let x = 0; x < W; x++) { const e = A[r[0] + x] * f[0] + A[r[1] + x] * f[1] + A[r[2] + x] * f[2] + A[r[3] + x] * f[3]; out[R + x] = e < 0 ? 0 : e > 1 ? 1 : e; } }
    return { ...I, w: W, h: H, ink: out };
  }
  /* the points that belong to lines: at least half as dark as the darkest point close by, so that thin grey lines keep their width beside black ones */
  function black(I, R, least, sharp = false, valley = 2) {
    const { w, h, ink: K } = I, n = w * h, A = new Float32Array(n), B = new Float32Array(n), out = new Uint8Array(n);
    const slide = (src, dst, len, step, start) => { const q = new Int32Array(len); let a = 0, b = 0; for (let i = 0, j = 0; j < len; j++) { while (i < len && i <= j + R) { const e = src[start + i * step]; while (b > a && src[start + q[b - 1] * step] <= e) b--; q[b++] = i++; } while (q[a] < j - R) a++; dst[start + j * step] = src[start + q[a] * step]; } };
    for (let y = 0; y < h; y++) slide(K, A, w, 1, y * w); for (let x = 0; x < w; x++) slide(A, B, h, w, x);
    for (let y = 1; y < h - 1; y++) for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) if (K[i] > least && K[i] > 0.5 * B[i]) out[i] = 1;
    if (sharp) {
      /* a pale core inside a heavy line, where a grey line was drawn over it, is ink as well */
      for (const step of [1, w]) for (let i = R * w + R; i < n - R * w - R; i++) if (!out[i] && K[i] > 0.34 * B[i] && K[i] > least) { let a = 0, c = 0; for (let k = 1; k <= R; k++) { if (out[i - k * step] === 1) a = 1; if (out[i + k * step] === 1) c = 1; } if (a && c) out[i] = 2; }
    } else {
      /* two lines close together have run into each other: the paler ground between them parts them again */
      const m = Math.max(2, Math.round(valley)), hole = []; for (let i = m * w + m; i < n - m * w - m; i++) if (out[i] && K[i] < 0.75 * B[i]) for (const step of [1, w, w + 1, w - 1]) { const lim = K[i] / 0.8; let a = false, c = false; for (let k = 1; k <= m && !(a && c); k++) { if (K[i - k * step] > lim) a = true; if (K[i + k * step] > lim) c = true; } if (a && c) { hole.push(i); break; } } for (const i of hole) out[i] = 0;
    }
    for (let i = 0; i < n; i++) if (out[i]) out[i] = 1; for (let y = 0; y < h; y++) out[y * w] = out[y * w + w - 1] = 0; for (let x = 0; x < w; x++) out[x] = out[n - 1 - x] = 0; return out;        // the rim stays free: paths look at all their neighbours
  }
  /* a picture made by a program, not by a camera or a scanner: its lines end from one point to the next */
  function crisp(I) { const { w, h, ink: K } = I; let n = 0, m = 0; for (let y = 1; y < h - 1; y += 2) for (let x = 2, i = y * w + 2; x < w - 3; x++, i++) if (K[i] > 0.85 && K[i + 1] < 0.85) { n++; if (K[i + 2] < 0.04) m++; } return n > 20 && m > 0.75 * n; }
  /* the usual width of a line: the shorter of the runs across, for every point */
  function usual(b, w, h) {
    const H = new Uint16Array(b.length), hist = new Uint32Array(200);
    for (let y = 0; y < h; y++) for (let x = 0; x < w;) { if (!b[y * w + x]) { x++; continue; } let e = x; while (e < w && b[y * w + e]) e++; for (let k = x; k < e; k++) H[y * w + k] = Math.min(65535, e - x); x = e; }
    for (let x = 0; x < w; x++) for (let y = 0; y < h;) { if (!b[y * w + x]) { y++; continue; } let e = y; while (e < h && b[e * w + x]) e++; for (let k = y; k < e; k++) hist[Math.min(199, Math.min(e - y, H[k * w + x]))]++; y = e; }
    let all = 0; const f = Array.from(hist, (c, i) => (i ? c / i : 0)); for (const c of f) all += c; let q = 0; for (let i = 1; i < 200; i++) { if (q + f[i] >= all / 2) return i - 0.5 + (all / 2 - q) / f[i]; q += f[i]; } return 1;
  }

  /* ================= paths ================= */
  const AROUND = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];
  const rises = (c) => { let n = 0; for (let k = 0; k < 8; k++) if (!(c >> k & 1) && (c >> ((k + 1) % 8) & 1)) n++; return n; }, count = (c) => { let n = 0; for (; c; c &= c - 1) n++; return n; };
  /* which points may go in a round from one side and from the other: never the last ones of a line, also of one that slants */
  const OFF = [0, 1].map((half) => Uint8Array.from({ length: 256 }, (_, c) => {
    const b = (k) => c >> (k & 7) & 1, any = (k) => b(k) | b(k + 1); let one = 0, n1 = 0, n2 = 0; for (let k = 0; k < 8; k += 2) { if (!b(k) && (b(k + 1) | b(k + 2))) one++; n1 += any(k + 7); n2 += any(k); }
    const n = Math.min(n1, n2), side = half ? (b(0) | b(1) | !b(3)) & b(2) : (b(4) | b(5) | !b(7)) & b(6); return one === 1 && n > 1 && n < 4 && !side ? 1 : 0;
  }));
  /* a corner point that only fills a step of the path */
  const SPARE = Uint8Array.from({ length: 256 }, (_, c) => { for (const [i, j] of [[0, 2], [2, 4], [4, 6], [6, 0]]) if ((c >> i & 1) && (c >> j & 1)) { const o = (i + 5) % 8, a = (j + 2) % 8, b = (i + 6) % 8; if (!(c >> o & 1) && !(c >> a & 1) && !(c >> b & 1)) return 1; } return 0; });
  function thin(src, w, h) {
    const b = Uint8Array.from(src), D = AROUND.map(([x, y]) => y * w + x), code = (i) => { let c = 0; for (let k = 0; k < 8; k++) if (b[i + D[k]]) c |= 1 << k; return c; }; let list = []; for (let i = 0; i < b.length; i++) if (b[i]) list.push(i);
    for (let on = true; on;) { on = false; for (const half of [0, 1]) { const del = []; for (const i of list) if (b[i] && OFF[half][code(i)]) del.push(i); if (del.length) { on = true; for (const i of del) b[i] = 0; } } list = list.filter((i) => b[i]); }
    for (const i of list) if (SPARE[code(i)]) b[i] = 0; return { bits: b, list: list.filter((i) => b[i]), code };
  }
  /* the thinned ink as paths between ends and crossings */
  function paths(T, w) {
    const { bits, list, code } = T, kind = new Map(), D = AROUND.map(([x, y]) => y * w + x), node = new Map(), nodes = [], out = [], seen = new Set(), at = (i) => P(i % w, Math.floor(i / w));
    for (const i of list) { const c = code(i), r = rises(c); kind.set(i, r === 2 && count(c) < 4 ? 2 : r <= 1 ? (count(c) > 2 ? 2 : 1) : 3); }
    for (const i of list) if (kind.get(i) !== 2 && !node.has(i)) { const g = [i], id = nodes.length; node.set(i, id); if (kind.get(i) === 3) for (let k = 0; k < g.length; k++) for (const d of D) { const j = g[k] + d; if (bits[j] && kind.get(j) === 3 && !node.has(j)) { node.set(j, id); g.push(j); } } const q = g.map(at); nodes.push({ x: q.reduce((s, p) => s + p.x, 0) / q.length, y: q.reduce((s, p) => s + p.y, 0) / q.length, end: kind.get(i) === 1, own: g }); }
    const walk = (from, first, id) => { const run = [first]; seen.add(first); let prev = from, cur = first; for (;;) { let next = -1, stop = -1; for (const pass of [0, 1]) { for (let k = 0; k < 8 && next < 0 && stop < 0; k++) { if ((k % 2 === 0) !== (pass === 0)) continue; const j = cur + D[k]; if (!bits[j] || j === prev) continue; if (node.has(j)) { if (node.get(j) === id && run.length < 3 && Math.abs(j - prev) <= w + 1) continue; stop = node.get(j); } else if (!seen.has(j)) next = j; } } if (stop >= 0) return { run, to: stop }; if (next < 0) return { run, to: -1 }; seen.add(next); run.push(next); prev = cur; cur = next; } };
    nodes.forEach((n, id) => { for (const i of n.own) for (const d of D) { const j = i + d; if (bits[j] && !node.has(j) && !seen.has(j)) { const r = walk(i, j, id); out.push({ pts: r.run.map(at), a: id, b: r.to }); } } });
    /* two crossings that touch, and rings without any crossing */
    for (const i of list) if (!node.has(i) && !seen.has(i)) { let run = walk(-1, i, -1).run; const shut = (l) => { const p = at(l[0]), q = at(l[l.length - 1]); return l.length > 7 && Math.abs(p.x - q.x) < 2 && Math.abs(p.y - q.y) < 2; }; let ring = shut(run); if (!ring) { const d = D.map((k) => i + k).find((j) => bits[j] && !seen.has(j) && !node.has(j)); if (d !== undefined) { run = [...walk(i, d, -1).run.reverse(), ...run]; ring = shut(run); } } out.push({ pts: run.map(at), a: -1, b: -1, ring }); }
    return { nodes, paths: out };
  }
  const sample = (I, x, y) => { const { w, h, ink: K } = I; if (I.c !== undefined) { const X = x * I.c - y * I.s; y = x * I.s + y * I.c; x = X; } if (x < 0 || y < 0 || x > w - 1.001 || y > h - 1.001) return 0; const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, k = j * w + i; return (K[k] * (1 - a) + K[k + 1] * a) * (1 - b) + (K[k + w] * (1 - a) + K[k + w + 1] * a) * b; };
  /* the ink across a line at q, n being the direction across: the middle, the width and whether other ink runs into it */
  function across(I, q, n, W) {
    const f = (t) => sample(I, q.x + n.x * t, q.y + n.y * t), step = 0.5; let t0 = 0, top = f(0); for (let t = -W; t <= W; t += step) { const e = f(t); if (e > top + 1e-6) { top = e; t0 = t; } } if (top < 0.05) return null;
    const side = (d) => { let last = f(t0), low = last, at = t0; for (let t = t0 + d * step; Math.abs(t - t0) < 4 * W + 3; t += d * step) { const e = f(t); if (e < low) { low = e; at = t; } if (e < 0.08 * top || (low < 0.34 * top && e > low + 0.06 * top)) break; last = e; } return { at, low }; };
    const L = side(-1), R = side(1), base = Math.max(L.low, R.low); let s = 0, m = 0; for (let t = L.at; t <= R.at + 1e-9; t += step) { const e = Math.max(0, f(t) - base); s += e; m += e * t; } if (s <= 0) return null;
    return { t: m / s, width: s * step / Math.max(0.05, top - base), mass: s * step, top, clean: base < 0.4 * top };
  }
  function refine(I, path, W) {
    const raw = path.pts, n = raw.length, k = Math.max(3, Math.round(W)), ring = path.ring && n > 12, pick = (i) => (ring ? raw[((i % n) + n) % n] : raw[Math.max(0, Math.min(n - 1, i))]), out = [];
    for (let i = 0; i < n; i++) { const a = pick(i - k), b = pick(i + k), l = dist(a, b); if (l < 1) continue; const u = P((b.x - a.x) / l, (b.y - a.y) / l), nrm = P(-u.y, u.x), r = across(I, raw[i], nrm, W); if (r) out.push({ x: raw[i].x + nrm.x * r.t, y: raw[i].y + nrm.y * r.t, width: r.width, mass: r.mass, top: r.top, i, ok: r.clean && Math.abs(r.t) < W }); }
    const good = out.filter((q) => q.ok), mid = median((good.length > 3 ? good : out).map((q) => q.width)); for (const q of out) if (q.width > 1.45 * mid + 0.3 || q.width < 0.5 * mid) q.ok = false; return { pts: out, width: mid, top: median(out.map((q) => q.top)) };
  }

  /* ================= straight pieces and arcs ================= */
  function lineFit(p) {
    const n = p.length; let x = 0, y = 0; for (const q of p) { x += q.x; y += q.y; } x /= n; y /= n; let a = 0, b = 0, c = 0; for (const q of p) { const u = q.x - x, v = q.y - y; a += u * u; b += u * v; c += v * v; }
    const w = 0.5 * Math.atan2(2 * b, a - c), u = P(Math.cos(w), Math.sin(w)), e = Math.max(0, (a + c) / 2 - Math.hypot((a - c) / 2, b)); return { m: P(x, y), u, rms: Math.sqrt(e / n) };
  }
  function circleFit(p) {
    const n = p.length; let mx = 0, my = 0; for (const q of p) { mx += q.x; my += q.y; } mx /= n; my /= n; let xx = 0, xy = 0, yy = 0, xz = 0, yz = 0, zz = 0; for (const q of p) { const x = q.x - mx, y = q.y - my, z = x * x + y * y; xx += x * x; xy += x * y; yy += y * y; xz += x * z; yz += y * z; zz += z; }
    const D = xx * yy - xy * xy; if (D < 1e-9 * (xx + yy) * (xx + yy)) return null; let cx = (xz * yy - yz * xy) / D / 2, cy = (yz * xx - xz * xy) / D / 2, r = Math.sqrt(cx * cx + cy * cy + zz / n); cx += mx; cy += my;
    for (let it = 0; it < 8; it++) { let a = 0, b = 0, c = 0, d = 0, e = 0, g = 0, h = 0, m = 0; for (const q of p) { const L = Math.hypot(q.x - cx, q.y - cy) || 1e-9, u = (cx - q.x) / L, v = (cy - q.y) / L, w = r - L; a += u * u; b += u * v; c -= u; d += v * v; e -= v; g += u * w; h += v * w; m -= w; } const det = a * (d * n - e * e) - b * (b * n - e * c) + c * (b * e - d * c); if (Math.abs(det) < 1e-9 * n) break; const dx = (g * (d * n - e * e) - b * (h * n - e * m) + c * (h * e - d * m)) / det, dy = (a * (h * n - m * e) - g * (b * n - e * c) + c * (b * m - h * c)) / det, dr = (a * (d * m - e * h) - b * (b * m - h * c) + g * (b * e - d * c)) / det; if (!Number.isFinite(dx + dy + dr) || Math.hypot(dx, dy) > 2 * r) break; cx += dx; cy += dy; r += dr; if (Math.abs(dx) + Math.abs(dy) + Math.abs(dr) < 1e-5) break; }
    let s = 0; for (const q of p) s += (Math.hypot(q.x - cx, q.y - cy) - r) ** 2; return r > 0 && Number.isFinite(r) ? { c: P(cx, cy), r, rms: Math.sqrt(s / n) } : null;
  }
  const few = (p, n = 80) => (p.length <= n ? p : Array.from({ length: n }, (_, i) => p[Math.round(i * (p.length - 1) / (n - 1))]));
  /* running sums, so that the fit of any stretch of a path costs the same */
  function sums(p) {
    const n = p.length, m = p.reduce((s, q) => P(s.x + q.x / n, s.y + q.y / n), P(0, 0)), S = Array.from({ length: 9 }, () => new Float64Array(n + 1)); p.forEach((q, i) => { const x = q.x - m.x, y = q.y - m.y, z = x * x + y * y; [x, y, x * x, x * y, y * y, z, x * z, y * z, z * z].forEach((v, k) => { S[k][i + 1] = S[k][i] + v; }); });
    const part = (i, j) => { const N = j - i + 1, g = S.map((a) => a[j + 1] - a[i]), mx = g[0] / N, my = g[1] / N; return { N, g, mx, my, xx: g[2] - N * mx * mx, xy: g[3] - N * mx * my, yy: g[4] - N * my * my }; };
    return { line: (i, j) => { const { xx, xy, yy } = part(i, j); return Math.max(0, (xx + yy) / 2 - Math.hypot((xx - yy) / 2, xy)); },
      arc: (i, j) => { const { N, g, mx, my, xx, xy, yy } = part(i, j), mz = g[5] / N, xz = g[6] - N * mx * mz, yz = g[7] - N * my * mz, zz = g[8] - N * mz * mz, D = xx * yy - xy * xy; if (D < 1e-9) return null; const A = (xz * yy - yz * xy) / D, B = (yz * xx - xz * xy) / D, cx = A / 2, cy = B / 2, r2 = mz - A * mx - B * my + cx * cx + cy * cy; return r2 > 0 ? { e: Math.max(0, zz - A * xz - B * yz) / (4 * r2), r: Math.sqrt(r2) } : null; } };
  }
  /* o.sigma: how far the middle of a line strays from the true line, in points */
  function split(p, o) {
    const n = p.length; if (n < 2) return []; const F = sums(p), near = o.sigma * o.sigma * 5, COST = 14, cost = (i, j) => { const e = F.line(i, j) / near + COST; let k = 'line', c = e; if (j - i > 6) { const a = F.arc(i, j); if (a && a.r < o.most) { const f = a.e / near + COST * 1.5; if (f < c) { c = f; k = 'arc'; } } } return { c, k }; };
    const all = cost(0, n - 1); if (all.c < COST * 2) return [{ i: 0, j: n - 1, k: all.k }];
    const m = Math.max(2, Math.round(n / 320)), at = []; for (let i = 0; i < n - 1; i += m) at.push(i); at.push(n - 1); const best = [0], from = [0], what = ['']; for (let b = 1; b < at.length; b++) { let c = Infinity, w = 0, k = 'line'; for (let a = 0; a < b; a++) { if (best[a] >= c) continue; const q = cost(at[a], at[b]); if (best[a] + q.c < c) { c = best[a] + q.c; w = a; k = q.k; } } best[b] = c; from[b] = w; what[b] = k; }
    const out = []; for (let b = at.length - 1; b > 0; b = from[b]) out.unshift({ i: at[from[b]], j: at[b], k: what[b] }); return out;
  }
  /* a piece from the points of the line that it stands for */
  function piece(pts, o, k) {
    const p = few(pts, 120), L = lineFit(p); let C = k === 'line' ? null : circleFit(p); const chord = Math.max(...p.map((q) => (q.x - L.m.x) * L.u.x + (q.y - L.m.y) * L.u.y)) - Math.min(...p.map((q) => (q.x - L.m.x) * L.u.x + (q.y - L.m.y) * L.u.y));
    if (C && (C.r > o.most || (chord < C.r && chord * chord / (8 * C.r) < 1.2 * o.sigma) || (L.rms < o.sigma && L.rms < 1.6 * C.rms))) C = null; const W = median(pts.map((q) => q.width || 0)), top = median(pts.map((q) => q.top || 0)), mass = median(pts.map((q) => q.mass || 0));
    if (C) { const s = { k: 'arc', c: C.c, r: C.r, rms: C.rms, pts: p, width: W, mass, top }; span(s, pts); return s; }
    let a = Infinity, b = -Infinity; for (const q of pts) { const t = (q.x - L.m.x) * L.u.x + (q.y - L.m.y) * L.u.y; a = Math.min(a, t); b = Math.max(b, t); } return { k: 'line', a: P(L.m.x + L.u.x * a, L.m.y + L.u.y * a), b: P(L.m.x + L.u.x * b, L.m.y + L.u.y * b), rms: L.rms, pts: p, width: W, mass, top };
  }
  /* the part of the circle that the points cover: everything but the widest gap */
  function span(s, pts) {
    const w = pts.map((q) => turn(Math.atan2(q.y - s.c.y, q.x - s.c.x))).sort((a, b) => a - b); let gap = turn(w[0] - w[w.length - 1]) || TAU, i0 = 0; for (let i = 1; i < w.length; i++) if (w[i] - w[i - 1] > gap) { gap = w[i] - w[i - 1]; i0 = i; } s.w = w[i0]; s.sweep = TAU - gap; ends(s);
  }
  function ends(s) { s.a = P(s.c.x + s.r * Math.cos(s.w), s.c.y + s.r * Math.sin(s.w)); s.b = P(s.c.x + s.r * Math.cos(s.w + s.sweep), s.c.y + s.r * Math.sin(s.w + s.sweep)); }
  const long = (s) => (s.k === 'line' ? dist(s.a, s.b) : s.r * s.sweep), dir = (s) => { const l = dist(s.a, s.b) || 1; return P((s.b.x - s.a.x) / l, (s.b.y - s.a.y) / l); };
  /* how much of the way between two points of a line or circle has ink */
  function inked(I, at, n, W) { let c = 0; for (let i = 0; i < n; i++) { const { q, u } = at((i + 0.5) / n); let e = 0; for (const t of [0, -0.35 * W, 0.35 * W]) e = Math.max(e, sample(I, q.x - u.y * t, q.y + u.x * t)); if (e > 0.25) c++; } return n ? c / n : 1; }
  const onLine = (a, b) => { const l = dist(a, b) || 1, u = P((b.x - a.x) / l, (b.y - a.y) / l); return (t) => ({ q: P(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t), u }); }, onArc = (s, w, sweep) => (t) => { const v = w + sweep * t; return { q: P(s.c.x + s.r * Math.cos(v), s.c.y + s.r * Math.sin(v)), u: P(-Math.sin(v), Math.cos(v)) }; };

  function* merge(I, list, o) {
    const W = o.W; let on = true;
    for (let round = 0; on && round < 6; round++) {
      on = false; list = list.filter((s) => !s.gone).sort((a, b) => long(b) - long(a)); const L = list.filter((s) => s.k === 'line'), A = list.filter((s) => s.k === 'arc');
      for (const s of L) { if (s.gone) continue; let u = dir(s), n = P(-u.y, u.x), len = long(s);
        for (const t of L) { if (t === s || t.gone || s.gone) continue; const l2 = long(t); if (l2 > len) continue; if (l2 > 5 * W && (s.mass > o.heavy) !== (t.mass > o.heavy)) continue; const da = (t.a.x - s.a.x) * n.x + (t.a.y - s.a.y) * n.y, db = (t.b.x - s.a.x) * n.x + (t.b.y - s.a.y) * n.y; if (Math.abs(da + db) > 1.6 * W + 0.02 * len || Math.abs(da - db) > Math.max(1.2 * o.sigma, 0.08 * l2) + W * 0.3) continue;
          const ta = (t.a.x - s.a.x) * u.x + (t.a.y - s.a.y) * u.y, tb = (t.b.x - s.a.x) * u.x + (t.b.y - s.a.y) * u.y, lo = Math.min(ta, tb), hi = Math.max(ta, tb), gap = Math.max(lo - len, -hi, 0); if (gap > 60 * W) continue;
          if (Math.max(Math.abs(da), Math.abs(db)) > 0.8 * W + 0.01 * (gap + l2)) continue; if (gap > 0.6 * W && inked(I, lo > len ? onLine(s.b, ta < tb ? t.a : t.b) : onLine(s.a, ta < tb ? t.b : t.a), Math.ceil(gap / (0.5 * W)), W) < (gap > 12 * W ? 0.97 : 0.85)) continue;
          const wt = (q, m) => few(q.pts, Math.max(4, Math.round(m))), all = l2 < 3 * W && len > 6 * W ? s.pts : [...wt(s, 80 * len / (len + l2)), ...wt(t, 80 * l2 / (len + l2))], f = lineFit(all);
          if (f.rms > Math.max(1.5 * o.sigma, 1.4 * Math.max(s.rms, l2 > 4 * W ? t.rms : 0))) {
            /* a short piece that other ink has pushed aside, but that lies in the ink of the long one, makes it longer and leaves its place alone */
            if (l2 > 8 * W || len < 2 * l2 || Math.max(Math.abs(da), Math.abs(db)) > 0.6 * W) continue; if (lo < 0) s.a = P(s.a.x + u.x * lo, s.a.y + u.y * lo); if (hi > len) s.b = P(s.a.x + u.x * (hi - Math.min(0, lo)), s.a.y + u.y * (hi - Math.min(0, lo))); t.gone = true; on = true; u = dir(s); n = P(-u.y, u.x); len = long(s); continue;
          }
          const T = [s.a, s.b, t.a, t.b].map((q) => (q.x - f.m.x) * f.u.x + (q.y - f.m.y) * f.u.y), a = Math.min(...T), b = Math.max(...T); Object.assign(s, { a: P(f.m.x + f.u.x * a, f.m.y + f.u.y * a), b: P(f.m.x + f.u.x * b, f.m.y + f.u.y * b), rms: f.rms, pts: all, width: (s.width * len + t.width * l2) / (len + l2), mass: (s.mass * len + t.mass * l2) / (len + l2) }); t.gone = true; on = true; u = dir(s); n = P(-u.y, u.x); len = long(s); } } yield;
      for (const s of A) { if (s.gone) continue; for (const t of list) { if (t === s || t.gone || s.gone || (t.k === 'arc' && long(t) > long(s))) continue; const l2 = long(t), tol = 1.3 * o.sigma + 0.5 * W * Math.min(1, l2 / Math.max(1, long(s))); if (t.k === 'line' && l2 > 0.8 * s.r) continue; if (Math.abs(dist(t.a, s.c) - s.r) > 0.08 * s.r + W || Math.abs(dist(t.b, s.c) - s.r) > 0.08 * s.r + W) continue;
          const all = [...few(s.pts, Math.max(6, Math.round(90 * long(s) / (long(s) + l2)))), ...few(t.pts, Math.max(4, Math.round(90 * l2 / (long(s) + l2))))], f = circleFit(all); if (!f || f.r > o.most || f.rms > Math.max(1.5 * o.sigma, 1.4 * Math.max(s.rms, t.k === 'arc' ? t.rms : 0)) || t.pts.some((q) => Math.abs(dist(q, f.c) - f.r) > 2 * tol)) continue;
          /* the gap between them must have ink */
          const q = { k: 'arc', c: f.c, r: f.r }, wa = turn(Math.atan2(t.a.y - q.c.y, t.a.x - q.c.x)), wb = turn(Math.atan2(t.b.y - q.c.y, t.b.x - q.c.x)), T = t.k === 'arc' ? { w: t.w, sweep: t.sweep } : turn(wb - wa) < Math.PI ? { w: wa, sweep: turn(wb - wa) } : { w: wb, sweep: turn(wa - wb) }, g1 = turn(T.w - s.w) - s.sweep, g2 = turn(s.w - T.w) - T.sweep;
          const fits = (g, from) => g * q.r < 0.6 * W || (g * q.r < 80 * W && inked(I, onArc(q, from, g), Math.ceil(g * q.r / (0.5 * W)), W) > (g * q.r < 14 * W ? 0.8 : 0.96)), one = fits(g1, s.w + s.sweep), two = fits(g2, T.w + T.sweep); if (!one && !two) continue;
          let w, sweep; if (one && two && s.sweep + T.sweep + Math.max(0, g1) + Math.max(0, g2) > TAU - 1e-6) { w = s.w; sweep = TAU; } else if (one) { w = s.w; sweep = turn(T.w + T.sweep - s.w); if (sweep < s.sweep) sweep = s.sweep; } else { w = T.w; sweep = turn(s.w + s.sweep - T.w); if (sweep < s.sweep) sweep = s.sweep; }
          Object.assign(s, { c: f.c, r: f.r, rms: f.rms, pts: all, w, sweep, width: (s.width * long(s) + t.width * l2) / (long(s) + l2), mass: (s.mass * long(s) + t.mass * l2) / (long(s) + l2) }); ends(s); t.gone = true; on = true; } } yield;
      /* an arc that goes nearly all the way round and has ink on the rest is a circle */
      for (const s of A) if (!s.gone && s.sweep < TAU - 1e-6 && s.sweep > 2.6) { const g = TAU - s.sweep; if (g * s.r < 0.8 * W || inked(I, onArc(s, s.w + s.sweep, g), Math.ceil(g * s.r / (0.5 * W)), W) > 0.85) { s.sweep = TAU; ends(s); on = true; } }
    }
    return list.filter((s) => !s.gone);
  }

  /* ================= letters, arrows, filled areas ================= */
  /* connected ink, numbered, with the box of each */
  function blobs(b, w, h) {
    const id = new Int32Array(b.length), out = [null], st = []; for (let i = 0; i < b.length; i++) if (b[i] && !id[i]) { const k = out.length, o = { k, x1: w, y1: h, x2: 0, y2: 0, n: 0 }; id[i] = k; st.push(i); while (st.length) { const j = st.pop(), x = j % w, y = (j - x) / w; o.n++; if (x < o.x1) o.x1 = x; if (x > o.x2) o.x2 = x; if (y < o.y1) o.y1 = y; if (y > o.y2) o.y2 = y; for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) { const X = x + dx, Y = y + dy, q = Y * w + X; if (X >= 0 && Y >= 0 && X < w && Y < h && b[q] && !id[q]) { id[q] = k; st.push(q); } } } out.push(o); }
    return { id, list: out, w };
  }
  /* three times the distance to the nearest point where b is not v */
  function depth(b, w, h, v = 1) {
    const d = new Uint16Array(b.length), f = (i, j, c) => { if (d[j] + c < d[i]) d[i] = d[j] + c; }; for (let i = 0; i < b.length; i++) d[i] = (b[i] ? 1 : 0) === v ? 60000 : 0;
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) if (d[i]) { if (x) f(i, i - 1, 3); if (y) { f(i, i - w, 3); if (x) f(i, i - w - 1, 4); if (x < w - 1) f(i, i - w + 1, 4); } }
    for (let y = h - 1, i = b.length - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--, i--) if (d[i]) { if (x < w - 1) f(i, i + 1, 3); if (y < h - 1) { f(i, i + w, 3); if (x < w - 1) f(i, i + w + 1, 4); if (x) f(i, i + w - 1, 4); } } return d;
  }
  /* large filled areas are not lines: they are taken out and reported */
  function areas(b, d, w, h, W) {
    const lim = 3 * 3.5 * W, seed = new Uint8Array(b.length); let any = false; for (let i = 0; i < b.length; i++) if (d[i] > lim) { seed[i] = 1; any = true; } if (!any) return { list: [], mask: null };
    const e = depth(seed, w, h, 0), mask = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) if (b[i] && e[i] <= lim + 3 * S1(W)) { mask[i] = 1; b[i] = 0; } return { list: blobs(mask, w, h).list.slice(1), mask };
  }
  const S1 = (W) => Math.max(1.5, 0.5 * W);
  /* letters and numbers: small pieces of ink of like size beside each other */
  function letters(I, B, G, W) {
    const size = (o) => Math.max(o.x2 - o.x1, o.y2 - o.y1) + 1, gap = (p, q) => Math.hypot(Math.max(0, p.x1 - q.x2, q.x1 - p.x2), Math.max(0, p.y1 - q.y2, q.y1 - p.y2)), mid = (o) => P((o.x1 + o.x2) / 2, (o.y1 + o.y2) / 2), own = new Map();
    for (const p of G.paths) { const q = p.pts[p.pts.length >> 1], k = B.id[Math.round(q.y) * I.w + Math.round(q.x)]; if (!own.has(k)) own.set(k, []); own.get(k).push(p); }
    /* a hole with its centre lines or its thread around it is as small as a letter */
    const ringed = (o) => { const z = size(o), m = mid(o); for (let r = Math.max(2 * W, 0.16 * z); r <= 0.5 * z; r += Math.max(0.7, W / 5)) for (let i = -2; i < 3; i++) for (let j = -2; j < 3; j++) { let n = 0; for (let k = 0; k < 28 && n >= k - 2; k++) if (sample(I, m.x + i * W / 2 + r * Math.cos(k * TAU / 28), m.y + j * W / 2 + r * Math.sin(k * TAU / 28)) > 0.45) n++; if (n > 25) return true; } return false; };
    const small = B.list.filter((o) => o && size(o) <= 30 * W); for (const o of small) { const l = own.get(o.k) || [], z = size(o); o.stroke = l.length === 1 && !l[0].ring && lineFit(l[0].pts).rms < 0.45 * W || z < 2.2 * W; o.round = !o.stroke && z > 4.5 * W && ringed(o); }
    const seed = small.filter((o) => !o.stroke && !o.round && size(o) >= 2.2 * W), cell = 30 * W, grid = new Map(), key = (x, y) => Math.floor(x / cell) + ',' + Math.floor(y / cell); for (const o of small) { const m = mid(o), k = key(m.x, m.y); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(o); }
    const around = (o) => { const m = mid(o), out = []; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) out.push(...(grid.get(key(m.x + i * cell, m.y + j * cell)) || [])); return out.filter((q) => q !== o); };
    /* figures on both sides of a long line do not belong together */
    const few = new Set(small.map((o) => o.k)), parted = (p, q) => { const a = mid(p), b = mid(q), n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y)); for (let i = 1; i < n; i++) { const k = B.id[Math.round(a.y + (b.y - a.y) * i / n) * I.w + Math.round(a.x + (b.x - a.x) * i / n)]; if (k && !few.has(k)) return true; } return false; };
    const isSeed = new Set(seed), group = new Map(), find = (o) => { while (group.get(o) !== o) o = group.get(o); return o; }; for (const o of seed) group.set(o, o);
    for (const o of seed) for (const q of around(o)) if (isSeed.has(q)) { const a = size(o), b = size(q); if (Math.max(a, b) < 2.4 * Math.min(a, b) && gap(o, q) < 0.9 * Math.min(a, b) && !parted(o, q)) group.set(find(o), find(q)); }
    const sets = new Map(); for (const o of seed) { const r = find(o); if (!sets.has(r)) sets.set(r, []); sets.get(r).push(o); } const rows = [...sets.values()].filter((g) => g.length > 1), usualSize = median(rows.flat().map(size)), text = new Set(rows.flat());
    if (rows.flat().length > 5) for (const o of seed) if (!text.has(o) && size(o) > 0.6 * usualSize && size(o) < 1.5 * usualSize) { text.add(o); rows.push([o]); }
    /* full stops, dashes, ones and round letters that stand in the row */
    for (const g of rows) for (let k = 0; k < g.length; k++) for (const q of around(g[k])) { if (text.has(q)) continue; const z = median(g.map(size)); if (size(q) > 1.35 * z || gap(g[k], q) > 0.75 * z || parted(g[k], q)) continue; const c = g.map(mid), m = mid(q); let off = 0; if (c.length > 1) { const f = lineFit([...c]); off = Math.abs((m.x - f.m.x) * f.u.y - (m.y - f.m.y) * f.u.x); } if (off > (q.round ? 0.3 : 0.65) * z || (c.length < 2 && (q.round || q.stroke && size(q) > 0.8 * z))) continue; text.add(q); g.push(q); }
    return { rows: rows.map((g) => ({ x1: Math.min(...g.map((o) => o.x1)), y1: Math.min(...g.map((o) => o.y1)), x2: Math.max(...g.map((o) => o.x2)), y2: Math.max(...g.map((o) => o.y2)), size: median(g.map(size)), ids: g.map((o) => o.k) })), ids: new Set([...text].map((o) => o.k)) };
  }
  /* fewer points on a path of a letter */
  function simple(p, tol) { if (p.length < 3) return p; const keep = new Uint8Array(p.length), st = [[0, p.length - 1]]; keep[0] = keep[p.length - 1] = 1; while (st.length) { const [a, b] = st.pop(); let m = 0, k = -1; const l = dist(p[a], p[b]); for (let i = a + 1; i < b; i++) { const e = l < 1e-9 ? dist(p[i], p[a]) : Math.abs((p[b].x - p[a].x) * (p[i].y - p[a].y) - (p[b].y - p[a].y) * (p[i].x - p[a].x)) / l; if (e > m) { m = e; k = i; } } if (m > tol) { keep[k] = 1; st.push([a, k], [k, b]); } } return p.filter((_, i) => keep[i]); }
  /* arrow heads: along a line the ink grows evenly from nothing to a wide foot and stops there */
  function arrows(I, b, d, list, W) {
    const { w, h } = I, out = [], thick = (() => { /* by length: many short thick pieces, letters and heads among them, say nothing about the lines */ const l = list.map((s) => ({ w: s.width, l: Math.min(long(s), 60 * W) })).sort((x, y) => x.w - y.w); let t = 0.75 * l.reduce((e, q) => e + q.l, 0); for (const q of l) { t -= q.l; if (t <= 0) return q.w; } return W; })(), lim = 3 * 1.15 * Math.max(W, thick) / 2 + 1.5;
    const at = (q) => { const x = Math.round(q.x), y = Math.round(q.y); return x >= 0 && y >= 0 && x < w && y < h && b[y * w + x]; }, wide = (q, n, any) => { let a = 0, c = 0; if (!at(q)) return 0; while (a < 9 * W + 9 && at(P(q.x + n.x * (a + 0.5), q.y + n.y * (a + 0.5)))) a += 0.5; while (c < 9 * W + 9 && at(P(q.x - n.x * (c + 0.5), q.y - n.y * (c + 0.5)))) c += 0.5; return !any && Math.abs(a - c) > 0.35 * (a + c) + 2 ? -1 : a + c + 1; };
    for (const s of list) {
      /* a long line that is bent by less than its width was taken for a piece of a huge circle: it can have heads, too */
      if (s.k !== 'line' && !(s.sweep < 0.2 && s.r * s.sweep * s.sweep < 4 * W)) continue; const l = dist(s.a, s.b), u = s.k === 'line' ? dir(s) : P((s.b.x - s.a.x) / l, (s.b.y - s.a.y) / l), n = P(-u.y, u.x), M = Math.ceil(l); if (l < 5 * W) continue; const D = new Float32Array(M + 1); for (let i = 0; i <= M; i++) { const x = Math.round(s.a.x + u.x * i), y = Math.round(s.a.y + u.y * i); D[i] = x >= 0 && y >= 0 && x < w && y < h ? d[y * w + x] : 0; }
      for (let i = 0; i <= M; i++) if (D[i] > lim && D[i] >= (D[i - 1] || 0) && D[i] > (D[i + 1] || 0)) for (const g of [1, -1]) {
        /* g: the way to the tip */
        const p0 = P(s.a.x + u.x * i, s.a.y + u.y * i), f = (t, any) => wide(P(p0.x + u.x * g * t, p0.y + u.y * g * t), n, any), R = D[i] / 3; let foot = 0, wf = f(0); if (wf < 0) continue; for (let t = -1; t > -3 * R - 3; t--) { const e = f(t); if (e < 0.6 * wf) break; if (e > wf) wf = e; foot = t; } const tail = f(foot - 2.5 - 0.2 * R, true);
        /* a slender head, or one with a thick shaft, counts only where it is clearly wider than the lines */ const plump = wf > 2.2 * Math.max(W, thick); if (tail > (plump ? 0.6 : 0.55) * wf || tail < 0) continue; const T = [], V = []; for (let t = foot + Math.max(1, 0.12 * wf); t < foot + 7 * wf; t++) { const e = f(t); if (e < 0 || e > 1.15 * wf) break; if (e < 0.3 * wf || e < 1.25 * s.width) break; T.push(t); V.push(e); } if (T.length < 4 || T.length < 0.7 * wf) continue;
        const k = T.length, mt = T.reduce((x, y) => x + y) / k, mv = V.reduce((x, y) => x + y) / k; let a = 0, c = 0; T.forEach((t, j) => { a += (t - mt) * (V[j] - mv); c += (t - mt) ** 2; }); a /= c; if (a > (plump ? -0.12 : -0.14) || a < -1.3) continue; const err = Math.sqrt(T.reduce((q, t, j) => q + (V[j] - mv - a * (t - mt)) ** 2, 0) / k); if (err > 0.09 * wf + 0.6) continue; const tip = mt - mv / a, L = tip - foot; if (L < 1.1 * wf || L > (plump ? 7.5 : 6.5) * wf) continue;
        const Q = (t) => P(p0.x + u.x * g * t, p0.y + u.y * g * t); if (out.some((o) => dist(o.tip, Q(tip)) < wf)) continue; out.push({ tip: Q(tip), foot: Q(foot), u: P(u.x * g, u.y * g), l: L, wide: -a * L, line: s });
      }
    }
    return out;
  }
  /* beside sharp lines a stored photograph has a pale shadow of specks: far less ink than any line of the drawing, and short. They are wiped out */
  function midMass(list, W) { const l = list.map((s) => ({ m: s.mass, l: Math.min(long(s), 60 * W) })).sort((a, b) => a.m - b.m); let t = l.reduce((e, q) => e + q.l, 0) / 2; for (const q of l) { t -= q.l; if (t <= 0) return q.m; } return 0; }
  function ghosts(list, b0, B, owner, W) {
    const usual = midMass(list, W), pale = (s) => s.mass < 0.3 * usual && long(s) < 12 * W, id = (q) => { const x = Math.round(q.x), y = Math.round(q.y); return x >= 0 && y >= 0 && x < B.w && y * B.w + x < B.id.length ? B.id[y * B.w + x] : 0; }, gone = list.filter(pale); if (!gone.length) return list;
    const rest = list.filter((s) => !pale(s)), ids = new Set(gone.flatMap((s) => s.pts.map(id))); for (const s of rest) for (const q of s.pts) ids.delete(id(q)); for (const k of owner) ids.delete(k); ids.delete(0); if (ids.size) for (let i = 0; i < b0.length; i++) if (ids.has(B.id[i])) b0[i] = 0; return rest;
  }
  /* which lines are drawn heavy, if there are two kinds: by the ink across them, which blur does not change */
  function heavy(list, W) {
    /* short pale pieces are what is left of specks, not a second weight */
    const usual = midMass(list, W); list = list.filter((s) => s.mass > (long(s) > 12 * W ? 0.35 : 0.55) * usual);
    const cut = (l) => {
      if (l.length < 6) return null; const len = l.map((s) => Math.min(long(s), 60 * W)), all = len.reduce((a, b) => a + b, 0), v = l.map((s) => Math.log(s.mass)); let best = 0, at = -1, n = 0, m = 0, share = 0; const M = v.reduce((a, x, i) => a + x * len[i], 0);
      for (let i = 0; i < l.length - 1; i++) { n += len[i]; m += v[i] * len[i]; const e = n * (all - n) * (m / n - (M - m) / (all - n)) ** 2; if (e > best) { best = e; at = i; share = 1 - n / all; } } if (at < 0) return null; const lo = median(l.slice(0, at + 1).map((s) => s.mass)), hi = median(l.slice(at + 1).map((s) => s.mass)); return { at, share, ratio: hi / lo, mass: Math.sqrt(lo * hi) };
    };
    const l = list.filter((s) => long(s) > 5 * W).sort((a, b) => a.mass - b.mass), one = cut(l); if (!one) return Infinity;
    /* the frame of the sheet is often heavier than everything else: then the outlines are the heavier ones of the rest.
     * But hatching drawn a little finer than the dimension lines does not make outlines of those: the step above them is far larger */
    if (one.share < 0.3) { const two = cut(l.slice(0, one.at + 1)); if (two && two.ratio > 1.4 && one.ratio < 2 * two.ratio && two.share > 0.15 && two.share < 0.85) return two.mass; }
    return one.ratio > 1.5 ? one.mass : Infinity;
  }

  /* ================= dashed lines ================= */
  /* the ink ends here and nothing crosses it */
  function freeEnd(I, s, end, W) {
    const { q, u } = tip(s, end), f = (t, k) => sample(I, q.x + u.x * t - u.y * k, q.y + u.y * t + u.x * k); let t = -0.5 * W; while (t < 3 * W && f(t, 0) > 0.3) t += 0.5; if (t > 2.2 * W) return null;
    for (const k of [1.7 * W, -1.7 * W]) for (const e of [t - 0.3 * W, t - 0.9 * W, t + 0.3 * W]) if (f(e, k) > 0.35) return null; return { q: P(q.x + u.x * t, q.y + u.y * t), u, t };
  }
  /* an end with the direction in which the piece would go on */
  function tip(s, end) { if (s.k === 'line') { const u = dir(s); return end === 'b' ? { q: s.b, u } : { q: s.a, u: P(-u.x, -u.y) }; } const w = end === 'b' ? s.w + s.sweep : s.w, g = end === 'b' ? 1 : -1; return { q: P(s.c.x + s.r * Math.cos(w), s.c.y + s.r * Math.sin(w)), u: P(-Math.sin(w) * g, Math.cos(w) * g) }; }
  function dashes(I, list, o) {
    const { W } = o, most = 17 * W, E = []; for (const s of list) if (!(s.k === 'arc' && s.sweep > TAU - 1e-6)) for (const end of ['a', 'b']) { const f = freeEnd(I, s, end, W) || (s.mass < o.heavy && o.heavy < Infinity ? { ...tip(s, end), t: 0, stuck: true } : null); if (f) E.push({ s, end, ...f }); }
    const cell = most, grid = new Map(), K = (q, i = 0, j = 0) => (Math.floor(q.x / cell) + i) + ',' + (Math.floor(q.y / cell) + j); for (const e of E) { const k = K(e.q); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(e); }
    for (const e of E) { let best = null; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const f of grid.get(K(e.q, i, j)) || []) { if (f.s === e.s) continue; const v = P(f.q.x - e.q.x, f.q.y - e.q.y), l = Math.hypot(v.x, v.y); if (l > most || l < 0.5 * W) continue; const c1 = (v.x * e.u.x + v.y * e.u.y) / l, c2 = -(v.x * f.u.x + v.y * f.u.y) / l, side = Math.abs(v.x * e.u.y - v.y * e.u.x); if (c1 < 0.9 || c2 < 0.9 || (side > 1.2 * W && c1 < 0.96)) continue; if (s2(e.s.mass, f.s.mass) > 1.9) continue; if (e.stuck && f.stuck) continue; const cost = l * (1 + 6 * (2 - c1 - c2)) * (e.stuck || f.stuck ? 1.5 : 1); if (!best || cost < best.cost) best = { f, l, cost }; } e.next = best; }
    const used = new Set(), out = [], loose = [], mate = (e) => (e && e.next && e.next.f.next && e.next.f.next.f === e ? e.next.f : null), other = new Map(); for (const e of E) { const k = other.get(e.s) || {}; k[e.end] = e; other.set(e.s, k); } const over = (e) => other.get(e.s)[e.end === 'a' ? 'b' : 'a'];
    for (const e of E) if (!used.has(e.s) && mate(e) && !mate(over(e))) chain(e); for (const e of E) if (!used.has(e.s) && mate(e)) chain(e);        // from the ends of the chains; what is left are rings
    /* two dashes alone count when their gap is the one that the other dashed lines have */
    const g0 = median(out.map((s) => s.gap)), d0 = median(out.filter((s) => s.dash === 'hidden').map((s) => s.dashLen)); if (g0 && d0) for (const { l, g } of loose) if (l.every((s) => !s.gone && long(s) < 1.35 * d0) && s2(g, g0) < 1.35) { const f = whole(l); if (f) out.push({ ...make(l, f, [g], false), dash: 'hidden' }); }
    function chain(e0) {
      const run = [e0.s], gaps = [], seen = new Set(run); let e = e0, ring = false; for (;;) { const f = mate(e); if (!f) break; if (seen.has(f.s)) { ring = f.s === run[0]; break; } gaps.push(e.next.l); run.push(f.s); seen.add(f.s); e = over(f); }
      for (const s of run) used.add(s); if (run.length === 2) loose.push({ l: run, g: gaps[0] }); if (run.length < 3) return; let i = 0;
      while (i + 2 < run.length) { let j = i + 2, last = null; for (; j < run.length; j++) { const g = gaps.slice(i, j), lo = Math.min(...g), hi = Math.max(...g); if (hi > 1.9 * lo + 0.6 * W) break; const f = whole(run.slice(i, j + 1)); if (!f) break; last = { f, j }; } if (!last) { i++; continue; } out.push(make(run.slice(i, last.j + 1), last.f, gaps.slice(i, last.j), ring && i === 0 && last.j === run.length - 1)); i = last.j + 1; }
    }
    function whole(l) { const p = l.flatMap((s) => few(s.pts, Math.max(4, Math.min(24, Math.round(long(s) / W))))), L = lineFit(p); if (L.rms < 1.6 * o.sigma) return { k: 'line', ...L, p }; const C = circleFit(p); return C && C.rms < 1.6 * o.sigma && C.r > 3 * W && C.r < 60 * l.reduce((n, s) => n + long(s), 0) ? { k: 'arc', ...C, p } : null; }
    function make(l, f, gaps, ring) {
      const len = l.map(long), W1 = l.reduce((n, s, i) => n + s.width * len[i], 0) / len.reduce((a, b) => a + b), m1 = l.reduce((n, s, i) => n + s.mass * len[i], 0) / len.reduce((a, b) => a + b), inner = len.length > 3 ? len.slice(1, -1) : len, lo = Math.min(...inner), hi = Math.max(...inner), chainline = len.some((x, i) => i > 0 && i < len.length - 1 && x < 0.45 * Math.max(len[i - 1], len[i + 1])) && hi > 2.2 * lo, common = { rms: f.rms, pts: few(f.p, 120), width: W1, mass: m1, top: 1, dash: chainline ? 'center' : 'hidden', parts: l, gap: median(gaps), dashLen: median(chainline ? inner.filter((x) => x > (lo + hi) / 2) : inner) }; for (const s of l) s.gone = true;
      if (f.k === 'line') { const T = l.flatMap((s) => [s.a, s.b]).map((q) => (q.x - f.m.x) * f.u.x + (q.y - f.m.y) * f.u.y), a = Math.min(...T), b = Math.max(...T); return { k: 'line', a: P(f.m.x + f.u.x * a, f.m.y + f.u.y * a), b: P(f.m.x + f.u.x * b, f.m.y + f.u.y * b), ...common }; }
      const s = { k: 'arc', c: f.c, r: f.r, ...common }; if (ring) { s.w = 0; s.sweep = TAU; ends(s); return s; } const m = Math.atan2(l[l.length >> 1].pts[l[l.length >> 1].pts.length >> 1].y - f.c.y, l[l.length >> 1].pts[l[l.length >> 1].pts.length >> 1].x - f.c.x); span(s, l.flatMap((q) => q.pts)); if (TAU - s.sweep < 1.6 * common.gap / f.r) { s.w = 0; s.sweep = TAU; ends(s); } void m; return s;
    }
    return [...list.filter((s) => !s.gone), ...out];
  }
  const s2 = (a, b) => Math.max(a, b) / Math.max(1e-6, Math.min(a, b));

  /* ================= put in order ================= */
  const turned = (q, c, s) => P(q.x * c - q.y * s, q.x * s + q.y * c);
  /* how far the whole drawing lies askew: the turn that brings most of its lines level or upright. A sheet lies askew by a few degrees, never more than 12.
   * The hatching of a thick section can be longer than all its edges together: one direction further off does not count */
  function tilt(list) {
    const l = list.filter((s) => s.k === 'line' && !s.text).map((s) => ({ w: Math.atan2(s.b.y - s.a.y, s.b.x - s.a.x), n: long(s) })); const all = l.reduce((n, s) => n + s.n, 0); if (!all) return 0; const q = Math.PI / 2, H = new Float64Array(1801), at = (w) => ((w % q) + q) % q; for (const s of l) { const v = at(s.w + q / 4) * 180 / Math.PI; H[Math.round(v * 20)] += s.n; }
    let best = 0, k = 0, slant = 0; for (let i = 0; i <= 1800; i++) { let n = 0, m = 0; for (let j = -4; j < 5; j++) { const e = H[(i + j + 1800) % 1800]; n += e * (1 - Math.abs(j) / 6); m += e; } if (Math.abs(i - 450) > 240) slant = Math.max(slant, m); else if (n > best) { best = n; k = i; } } if (!best || best < 0.2 * (all - slant)) return 0; let mid = k / 20 * Math.PI / 180 - q / 4;
    for (let it = 0; it < 3; it++) { let n = 0, e = 0; for (const s of l) { const d = at(s.w - mid + q / 2) - q / 2; if (Math.abs(d) < 0.006) { const g = s.n * s.n; n += g; e += g * d; } } if (n) mid += e / n; } return Math.abs(mid) > 0.21 ? 0 : mid;
  }
  function turnAll(list, w) { const c = Math.cos(w), s = Math.sin(w), f = (q) => { const p = turned(q, c, s); return { ...q, x: p.x, y: p.y }; }; return list.map((p) => { const n = { ...p, a: f(p.a), b: f(p.b), pts: p.pts.map(f) }; if (p.k === 'arc') { n.c = f(p.c); n.w = p.w + w; } if (p.tip) { n.tip = f(p.tip); } return n; }); }
  const cross = (p, u, q, v) => { const d = u.x * v.y - u.y * v.x; if (Math.abs(d) < 1e-9) return null; const t = ((q.x - p.x) * v.y - (q.y - p.y) * v.x) / d; return P(p.x + u.x * t, p.y + u.y * t); };
  function levels(items, tol) { const l = items.sort((a, b) => a.v - b.v); let i = 0; while (i < l.length) { let j = i + 1, n = l[i].n, m = l[i].v * l[i].n; while (j < l.length && l[j].v - l[j - 1].v < tol && l[j].v - l[i].v < 1.7 * tol) { n += l[j].n; m += l[j].v * l[j].n; j++; } for (; i < j; i++) l[i].set(m / n); } }
  /* list in points of the (finer) picture; o.look(q) the ink at a point of the drawing as it now lies */
  function tidy(list, o) {
    const { W, sigma } = o, I = o.I; list = list.filter((s) => !s.gone); const L = list.filter((s) => s.k === 'line'), A = list.filter((s) => s.k === 'arc'), full = (s) => s.sweep > TAU - 1e-6;
    /* a line inside the ink of another one */
    for (const s of L) if (!s.gone) for (const t of L) { if (t === s || t.gone || s.gone || long(t) > long(s) || !!t.dash !== !!s.dash) continue; const u = dir(s), n = P(-u.y, u.x), l = long(s), e = [t.a, t.b].map((q) => ({ d: (q.x - s.a.x) * n.x + (q.y - s.a.y) * n.y, t: (q.x - s.a.x) * u.x + (q.y - s.a.y) * u.y })); if (e.every((q) => Math.abs(q.d) < 0.62 * Math.max(W, s.width) && q.t > -0.8 * W && q.t < l + 0.8 * W)) t.gone = true; }
    for (const s of A) if (!s.gone) for (const t of list) { if (t === s || t.gone || long(t) > long(s) || long(t) > 0.5 * long(s)) continue; if (t.pts.every((q) => Math.abs(dist(q, s.c) - s.r) < 0.6 * Math.max(W, s.width) && (full(s) || turn(Math.atan2(q.y - s.c.y, q.x - s.c.x) - s.w) < s.sweep))) t.gone = true; }
    for (const s of A) if (s.r < 1.3 * W && !(full(s) && list.every((t) => t === s || t.gone || t.pts.every((q) => dist(q, s.c) > s.r + 2 * W)))) s.gone = true;        // loops no wider than a line are flaws of the thinning
    let on = list.filter((s) => !s.gone);
    /* the angles that drawings use, where the ink allows them */
    for (const s of on) if (s.k === 'line') { const l = long(s), w = Math.atan2(s.b.y - s.a.y, s.b.x - s.a.x), give = Math.min(0.06, 2.2 * sigma / l), near = (step, g) => { const k = Math.round(w / step) * step; return Math.abs(w - k) < g ? k : null; }; let k = near(Math.PI / 2, Math.max(give, 0.004)); if (k === null) k = near(Math.PI / 4, Math.max(give, 0.003)); if (k === null) k = near(Math.PI / 12, Math.max(0.6 * give, 0.0015)); s.fixed = k !== null; if (k !== null) { const m = P((s.a.x + s.b.x) / 2, (s.a.y + s.b.y) / 2), c = Math.cos(k) * l / 2, e = Math.sin(k) * l / 2; s.a = P(m.x - c, m.y - e); s.b = P(m.x + c, m.y + e); const q = ((Math.round(k / (Math.PI / 12)) % 12) + 12) % 12; s.way = q === 0 ? 'h' : q === 6 ? 'v' : ''; if (s.way === 'h') s.a.y = s.b.y = m.y; if (s.way === 'v') s.a.x = s.b.x = m.x; } }
    /* one centre, one size */
    const F = on.filter((s) => s.k === 'arc'), big = F.filter((s) => s.sweep > 1.5).sort((a, b) => long(b) - long(a)); for (const s of big) if (!s.mate) { const g = big.filter((t) => !t.mate && dist(t.c, s.c) < 1.6 * sigma + (full(t) ? 0 : 0.03 * t.r)); let n = 0, x = 0, y = 0; for (const t of g) { const k = t.sweep * Math.sqrt(Math.min(t.r, 40 * W)) * (full(t) ? 3 : 1); n += k; x += k * t.c.x; y += k * t.c.y; } for (const t of g) { t.mate = s; t.c = P(x / n, y / n); } }
    const X = [], Y = []; for (const s of on) { if (s.way === 'v') X.push({ v: s.a.x, n: long(s), set: (v) => { s.a.x = s.b.x = v; } }); if (s.way === 'h') Y.push({ v: s.a.y, n: long(s), set: (v) => { s.a.y = s.b.y = v; } }); }
    for (const s of big) if (s.mate === s && s.sweep > 3) { const g = big.filter((t) => t.mate === s); X.push({ v: s.c.x, n: 2 * long(s), set: (v) => { for (const t of g) t.c = P(v, t.c.y); } }); Y.push({ v: s.c.y, n: 2 * long(s), set: (v) => { for (const t of g) t.c = P(t.c.x, v); } }); } levels(X, sigma); levels(Y, sigma);
    levels(F.filter(full).map((s) => ({ v: s.r, n: long(s), set: (v) => { s.r = v; } })), 0.7 * sigma); for (const s of F) ends(s);
    if (o.round) o.round(on, F);
    if (o.sizes) toNumbers(on, F, o);
    joints(on, o); for (const s of on) if (s.k === 'line' ? long(s) < 0.5 * W : s.r * s.sweep < 0.5 * W) s.gone = true; return on.filter((s) => !s.gone);
  }
  function joints(on, o) {
    const { W, sigma, I } = o, full = (s) => s.sweep > TAU - 1e-6, lines = on.filter((s) => s.k === 'line'), arcs = on.filter((s) => s.k === 'arc' && !full(s)), foot = (s, c) => { const u = dir(s), t = (c.x - s.a.x) * u.x + (c.y - s.a.y) * u.y; return P(s.a.x + u.x * t, s.a.y + u.y * t); };
    const cell = 12 * W, grid = new Map(), K = (q, i = 0, j = 0) => (Math.floor(q.x / cell) + i) + ',' + (Math.floor(q.y / cell) + j), put = (q, s) => { const k = K(q); if (!grid.has(k)) grid.set(k, new Set()); grid.get(k).add(s); }; for (const s of on) { const n = Math.max(1, Math.ceil(long(s) / (cell / 2))); for (let i = 0; i <= n; i++) put(s.k === 'line' ? P(s.a.x + (s.b.x - s.a.x) * i / n, s.a.y + (s.b.y - s.a.y) * i / n) : P(s.c.x + s.r * Math.cos(s.w + s.sweep * i / n), s.c.y + s.r * Math.sin(s.w + s.sweep * i / n)), s); }
    const near = (q) => { const out = new Set(); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const s of grid.get(K(q, i, j)) || []) out.add(s); return out; };
    /* arcs that run smoothly into lines: roundings */
    for (const s of arcs) { s.ta = {}; for (const e of ['a', 'b']) { const { q, u } = tip(s, e); let best = null; for (const t of near(q)) { if (t.k !== 'line' || t.dash) continue; const d = dir(t), f = foot(t, s.c), h = dist(f, s.c); if (Math.abs(u.x * d.y - u.y * d.x) > 0.36 || Math.abs(h - s.r) > 2 * sigma + 0.05 * s.r) continue; for (const g of ['a', 'b']) { const l = dist(t[g], f), other = g === 'a' ? t.b : t.a; if (l > 0.45 * s.r + 3 * W || dist(t[g], q) > 0.6 * s.r + 3 * W || dist(other, f) < l || (other.x - f.x) * u.x + (other.y - f.y) * u.y < 0) continue; const c = dist(t[g], q) + Math.abs(h - s.r); if (!best || c < best.c) best = { t, g, c }; } } if (best) s.ta[e] = best; } }
    const fit = (s) => { const { a, b } = s.ta; if (a && b && a.t !== b.t) { const A = a.t, B = b.t, u = dir(A), v = dir(B); if (Math.abs(u.x * v.y - u.y * v.x) > 0.1) { const X = cross(A.a, u, B.a, v), side = (t) => { const f = foot(t, s.c), l = dist(f, s.c) || 1; return P((s.c.x - f.x) / l, (s.c.y - f.y) / l); }, n = side(A), m = side(B), at = (r) => cross(P(A.a.x + n.x * r, A.a.y + n.y * r), u, P(B.a.x + m.x * r, B.a.y + m.y * r), v); return { X, at, cost: (r) => { const c = at(r); return s.pts.reduce((e, q) => e + (dist(q, c) - r) ** 2, 0); }, two: true }; } const f = foot(A, s.c), g = foot(B, s.c); if (dist(f, g) > s.r) return { at: () => P((f.x + g.x) / 2, (f.y + g.y) / 2), r: dist(f, g) / 2 }; } const one = a || b; if (one) { const f = foot(one.t, s.c), l = dist(f, s.c) || 1, n = P((s.c.x - f.x) / l, (s.c.y - f.y) / l); return { at: (r) => P(f.x + n.x * r, f.y + n.y * r) }; } return null; };
    const J = []; for (const s of arcs) { const f = fit(s); if (!f) continue; J.push({ s, f }); if (f.r) s.r = f.r; else if (f.two) { let lo = 0.6 * s.r, hi = 1.5 * s.r; for (let i = 0; i < 50; i++) { const p = lo + (hi - lo) * 0.382, q = lo + (hi - lo) * 0.618; if (f.cost(p) < f.cost(q)) hi = q; else lo = p; } s.r = (lo + hi) / 2; } }
    levels(J.filter(({ f }) => !f.r).map(({ s }) => ({ v: s.r, n: long(s), set: (v) => { s.r = v; } })), 0); { const l = J.filter(({ f }) => !f.r).sort((p, q) => p.s.r - q.s.r); let i = 0; while (i < l.length) { let j = i + 1; const give = (q) => Math.min(0.14 * q.s.r, 1.6 * sigma / Math.max(0.05, 1 - Math.cos(Math.min(Math.PI, q.s.sweep) / 2))); while (j < l.length && l[j].s.r - l[i].s.r < give(l[j])) j++; const n = l.slice(i, j), m = n.reduce((e, q) => e + long(q.s), 0), r = n.reduce((e, q) => e + long(q.s) * q.s.r, 0) / m; for (const q of n) q.s.r = r; i = j; } }
    if (o.radius) for (const { s, f } of J) if (!f.r) s.r = o.radius(s.r);
    for (const { s, f } of J) {
      /* the new arc must still be about the one that the ink shows */
      const c = f.at(s.r), w = {}, foots = {}; if (!c) continue; for (const e of ['a', 'b']) if (s.ta[e]) { const q = foot(s.ta[e].t, c); foots[e] = q; w[e] = Math.atan2(q.y - c.y, q.x - c.x); } const w0 = w.a !== undefined ? w.a : s.w, w1 = w.b !== undefined ? w.b : s.w + s.sweep, sweep = turn(w1 - w0); if (Math.abs(sweep - s.sweep) > 0.5 + 0.3 * s.sweep || dist(c, s.c) > 0.35 * s.r + 2 * W) continue;
      for (const e of ['a', 'b']) if (foots[e]) { const { t, g } = s.ta[e]; t[g] = P(foots[e].x, foots[e].y); (t.held = t.held || {})[g] = true; (s.held = s.held || {})[e] = true; } s.c = c; s.w = w0; s.sweep = sweep; ends(s);
    }
    /* the other ends: to the line or circle that the ink runs into, else to the end of the ink */
    const move = []; for (const s of on) { if (s.k === 'arc' && full(s)) continue; for (const e of ['a', 'b']) { if (s.held && s.held[e]) continue; const { q, u } = tip(s, e), open = s.arrow ? null : freeEnd(I, s, e, W); let best = null;
      for (const t of near(q)) { if (t === s) continue; const reach = 0.6 * (t.width + s.width) + 2 * sigma + 0.5 * W, hits = s.k === 'line' && t.k === 'line' ? [cross(s.a, dir(s), t.a, dir(t))] : s.k === 'line' ? lineCircle(q, u, t) : t.k === 'line' ? lineCircle(t.a, dir(t), s) : circles(s, t);
        for (const X of hits) { if (!X) continue; const v = P(X.x - q.x, X.y - q.y), along = v.x * u.x + v.y * u.y, l = Math.hypot(v.x, v.y); let sharp = 1; if (t.k === 'line') { const d = dir(t); sharp = Math.abs(u.x * d.y - u.y * d.x); } else { const l2 = dist(X, t.c) || 1; sharp = Math.abs((X.x - t.c.x) * u.x + (X.y - t.c.y) * u.y) / l2; } if (sharp < 0.09) continue; const R = reach / Math.max(0.35, sharp); if (l > R || along < -R) continue; if (open && -along > 0.5 * t.width + 0.5 * W) continue;        // it goes on beyond the crossing and ends there
          if (t.k === 'line') { const d = dir(t), m = (X.x - t.a.x) * d.x + (X.y - t.a.y) * d.y; if (m < -R || m > long(t) + R) continue; } else if (!full(t)) { const m = turn(Math.atan2(X.y - t.c.y, X.x - t.c.x) - t.w); if (m > t.sweep && (m - t.sweep) * t.r > R && (TAU - m) * t.r > R) continue; }
          if (along > 0.8 * W && inked(I, onLine(q, X), Math.ceil(l / (0.4 * W)), W) < 0.8) continue; const c = (sharp > 0.35 && along > 0 ? -along : l) + (t.dash ? W : 0) + (s.mass > o.heavy && !(t.mass > o.heavy) ? 2 * W : 0); if (!best || c < best.c) best = { X, c }; } }
      if (best) move.push({ s, e, X: best.X }); else if (open && open.t < 1.6 * W) move.push({ s, e, X: open.q }); } }
    for (const { s, e, X } of move) { if (s.k === 'line') { const o2 = e === 'a' ? s.b : s.a; if (dist(X, o2) < 0.4 * W) continue; const u = dir(s), t = (X.x - s.a.x) * u.x + (X.y - s.a.y) * u.y; s['n' + e] = P(s.a.x + u.x * t, s.a.y + u.y * t); } else { const w = Math.atan2(X.y - s.c.y, X.x - s.c.x); s['n' + e] = w; } }
    for (const s of on) { if (s.k === 'line') { if (s.na) s.a = s.na; if (s.nb) s.b = s.nb; } else if (!full(s) && (s.na !== undefined || s.nb !== undefined)) { const w1 = s.w + s.sweep, fix = (w, ref) => ref + (((w - ref + Math.PI) % TAU) + TAU) % TAU - Math.PI, a = s.na !== undefined ? fix(s.na, s.w) : s.w, b = s.nb !== undefined ? fix(s.nb, w1) : w1; if (b - a > 0.02) { s.w = a; s.sweep = Math.min(TAU, b - a); } ends(s); } delete s.na; delete s.nb; }
  }
  function lineCircle(p, u, k) { const t = (k.c.x - p.x) * u.x + (k.c.y - p.y) * u.y, h2 = (p.x + u.x * t - k.c.x) ** 2 + (p.y + u.y * t - k.c.y) ** 2, d = k.r * k.r - h2; if (d < 0) return []; const e = Math.sqrt(d); return [t - e, t + e].map((q) => P(p.x + u.x * q, p.y + u.y * q)); }
  function circles(s, t) { const d = dist(s.c, t.c); if (d < 1e-6 || d > s.r + t.r || d < Math.abs(s.r - t.r)) return []; const a = (d * d + s.r * s.r - t.r * t.r) / (2 * d), h = Math.sqrt(Math.max(0, s.r * s.r - a * a)), u = P((t.c.x - s.c.x) / d, (t.c.y - s.c.y) / d); return [1, -1].map((g) => P(s.c.x + u.x * a - u.y * h * g, s.c.y + u.y * a + u.x * h * g)); }

  /* ================= the check ================= */
  /* which ink has no line near it, and which part of which line has no ink */
  function compare(R, list) {
    const { I, W, b0, S } = R, { w, h } = I, m = new Uint8Array(w * h), c = Math.cos(R.tilt), si = Math.sin(R.tilt), px = (q) => turned(q, c, si), stamp = (q, r) => { const x1 = Math.max(0, Math.ceil(q.x - r)), x2 = Math.min(w - 1, Math.floor(q.x + r)), y1 = Math.max(0, Math.ceil(q.y - r)), y2 = Math.min(h - 1, Math.floor(q.y + r)); for (let y = y1; y <= y2; y++) for (let x = x1; x <= x2; x++) if ((x - q.x) ** 2 + (y - q.y) ** 2 <= r * r) m[y * w + x] = 1; }, empty = [];
    const walk = (s, f) => { const n = Math.max(1, Math.ceil(long(s) / (0.5 * W))); for (let i = 0; i <= n; i++) f(px(s.k === 'line' ? P(s.a.x + (s.b.x - s.a.x) * i / n, s.a.y + (s.b.y - s.a.y) * i / n) : P(s.c.x + s.r * Math.cos(s.w + s.sweep * i / n), s.c.y + s.r * Math.sin(s.w + s.sweep * i / n))), i / n); };
    for (const s of list) { let gone = 0, n = 0; walk(s, (q) => { stamp(q, 0.5 * Math.max(W, s.width) + 0.7 * S + 0.35 * W); n++; let e = 0; for (const [x, y] of [[0, 0], [0.4, 0], [-0.4, 0], [0, 0.4], [0, -0.4]]) e = Math.max(e, sample(I, q.x + x * W, q.y + y * W)); if (e < Math.min(0.2, 0.4 * (s.top || 1))) gone++; }); s.empty = gone / n; if (!s.dash && gone / n > 0.12) empty.push(s); }
    for (const a of R.arrows) { const n = Math.ceil(a.l / (0.4 * W)); for (let i = 0; i <= n; i++) { const t = i / n, r = a.wide * t / 2 + 0.8 * S + 0.3 * W; stamp(P(a.tip.x + (a.foot.x - a.tip.x) * t, a.tip.y + (a.foot.y - a.tip.y) * t), r); } }
    let all = 0, left = 0; const rest = new Uint8Array(w * h); for (let i = 0; i < b0.length; i++) if (b0[i] && !R.text.ids.has(R.B.id[i])) { all++; if (!m[i]) { left++; rest[i] = 1; } }
    const missed = blobs(rest, w, h).list.slice(1).filter((q) => q.n > 1.2 * W * W && Math.max(q.x2 - q.x1, q.y2 - q.y1) > 1.6 * W).map((q) => ({ ...q, a: P(q.x1, q.y1), b: P(q.x2, q.y2) })); return { covered: all ? 1 - left / all : 0, missed, empty };
  }

  /* a scanner that knows only black and white makes steps of every edge, and steps hide the slope of an arrow head: such edges are made soft again.
   * Where the edges have grey values nothing is changed */
  function soft(I) {
    const { w, h, ink: v } = I; let hard = 0, mid = 0; for (let y = 1; y < h - 1; y++) for (let i = y * w + 1, e = i + w - 2; i < e; i++) { const c = v[i]; if (c > 0.25 && c < 0.7) mid++; else if (c >= 0.7 && (v[i - 1] < 0.15 || v[i + 1] < 0.15 || v[i - w] < 0.15 || v[i + w] < 0.15)) hard++; }
    return hard < 200 || mid > 0.6 * hard ? I : Object.assign(calm(I, 0.95), { steps: true });
  }
  /* the whole way; yields now and then so that a window stays alive */
  function* trace(pic, opt = {}) {
    const raw = soft(ink(pic)), g0 = grain(raw); if (g0.m > 0.13) raw.ink.fill(0);        // nothing stands out from the grain: an empty sheet or no drawing at all
    const poor = opt.poor !== undefined ? opt.poor : g0.s > 0.03, I0 = calm(raw, poor ? 0.7 : g0.s > 0.02 ? 0.55 : 0), g = grain(I0); if (g.m > 0.004) for (let i = 0, k = 1 / (1 - g.m); i < I0.ink.length; i++) I0.ink[i] = Math.max(0, (I0.ink[i] - g.m) * k);
    /* only small pictures: it helps an A4 sheet with up to about 150 dpi, but with 200 dpi and more it bends clean lines and tears dashed ones */
    const sharp = crisp(I0), deblurred = poor && !sharp && g.s < 0.03 && Math.max(pic.w, pic.h) < 2000, U0 = deblurred ? sharpen(I0, 1.15, 0.5, Math.max(0.04, 4.0 * g.s)) : I0;
    const J0 = poor ? along(U0, 1.2 * g.s) : I0, gj = poor ? grain(J0) : g, least = Math.max(0.08, Math.min(0.32, poor ? gj.m + 5 * gj.s : 6 * g.s)); yield 'ink'; const w0 = usual(black(J0, 2, least, sharp, 2), pic.w, pic.h), S = opt.finer || (pic.w * pic.h * 9 < 4e7 && w0 < 2.4 ? 3 : pic.w * pic.h * 4 < 4e7 && w0 < 4.6 ? 2 : 1); const I = finer(U0, S); yield 'finer';
    const b0 = black(poor ? finer(J0, S) : I, Math.max(2, Math.round(w0 * S * 0.8)), least, sharp, 2 * S), W = Math.max(1.5, usual(b0, I.w, I.h)); yield 'black'; const o = { W, S, I, sigma: Math.max((raw.steps ? 0.45 : 0.22) * S, 0.06 * W), most: 6 * Math.max(I.w, I.h) };
    const D = depth(b0, I.w, I.h), Z = areas(b0, D, I.w, I.h, W); yield 'areas'; const T = thin(b0, I.w, I.h); yield 'thin'; const G = paths(T, I.w), B = blobs(b0, I.w, I.h); yield 'paths'; const text = letters(I, B, G, W); yield 'letters'; let list = [], n = 0; const glyphs = [], owner = [];
    for (const p of G.paths) { const m = p.pts[p.pts.length >> 1]; if (text.ids.has(B.id[Math.round(m.y) * I.w + Math.round(m.x)])) { const f = refine(I, p, W).pts, q = [p.a, p.b].map((i) => (i >= 0 ? P(G.nodes[i].x, G.nodes[i].y) : null)), l = p.ring ? [...f, f[0]].filter(Boolean) : [q[0] || p.pts[0], ...f, q[1] || p.pts[p.pts.length - 1]]; if (l.length > 1) { glyphs.push(simple(l.map((v) => P(v.x, v.y)), 0.22 * W)); owner.push(B.id[Math.round(m.y) * I.w + Math.round(m.x)]); } continue; }
      const free = [p.a, p.b].some((i) => i >= 0 && G.nodes[i].end); if (p.pts.length < (free ? 1.1 * W : 2)) continue; const f = refine(I, p, W), good = f.pts.filter((q) => q.ok), use = good.length > 3 ? good : f.pts; if (use.length < 2) continue; const whole = p.ring && use.length > 12 ? circleFit(few(use, 200)) : null;
      if (whole && whole.r > 1.5 * W && whole.rms < 1.6 * o.sigma + 0.003 * whole.r) { const s = { k: 'arc', c: whole.c, r: whole.r, rms: whole.rms, pts: few(use, 120), width: f.width, mass: median(use.map((q) => q.mass)), top: f.top, w: 0, sweep: TAU }; ends(s); list.push(s); } else for (const q of split(use, o)) list.push(piece(use.slice(q.i, q.j + 1), o, q.k)); if (++n % 60 === 0) yield 'pieces'; }
    list = ghosts(list, b0, B, owner, W); o.heavy = heavy(list, W); list = yield* merge(I, list, o); yield 'merge'; const A = arrows(I, b0, D, list, W); yield 'arrows'; list = inArrows(list, A, W); list = dashes(I, list, o); yield 'dashes';
    const R = { list, arrows: A, glyphs, owner, text, areas: Z.list, grain: g, rough: g0.m, least, sharp, poor, deblurred, W, S, I, o, b0, B, G, w: pic.w, h: pic.h, tilt: tilt(list) }; return R;
  }
  /* ================= photographs ================= */
  /* a sheet seen from the side: its level and upright lines run together. The view that sets them right again, or null when the sheet lies flat.
   * Points are counted from the middle of the picture, half its longer side being 1. */
  const seen = (H, x, y) => { const d = 1 + H.p * x + H.q * y; return P((x + H.a * y) / d, H.k * (H.b * x + y) / d); };
  function solve(A, b) { const n = b.length, M = A.map((r, i) => [...r, b[i]]); for (let i = 0; i < n; i++) { let m = i; for (let j = i + 1; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[m][i])) m = j; [M[i], M[m]] = [M[m], M[i]]; if (Math.abs(M[i][i]) < 1e-14) return null; for (let j = 0; j < n; j++) if (j !== i) { const f = M[j][i] / M[i][i]; for (let k = i; k <= n; k++) M[j][k] -= f * M[i][k]; } } return M.map((r, i) => r[n] / r[i]); }
  function sideways(R) {
    const { I, W } = R, s = Math.max(I.w, I.h) / 2, n = (q) => P((q.x - I.w / 2) / s, (q.y - I.h / 2) / s), l = R.list.filter((q) => q.k === 'line' && long(q) > 12 * W).map((q) => { const a = n(q.a), b = n(q.b), w = Math.atan2(b.y - a.y, b.x - a.x); return { a, b, m: Math.min(0.6, dist(a, b)), up: Math.abs(Math.sin(w)) > 0.7, off: Math.min(Math.abs(Math.sin(w)), Math.abs(Math.cos(w))) }; }).filter((q) => q.off < 0.34); if (l.filter((q) => q.up).length < 4 || l.filter((q) => !q.up).length < 4) return null;
    const H = { a: 0, b: 0, p: 0, q: 0, k: 1 }, err = (h, q) => { const a = seen(h, q.a.x, q.a.y), b = seen(h, q.b.x, q.b.y); return q.up ? (b.x - a.x) / Math.abs(b.y - a.y) : (b.y - a.y) / Math.abs(b.x - a.x); }, keys = ['a', 'b', 'p', 'q']; let last = 0;
    for (let it = 0; it < 40; it++) { const g = Math.max(0.003, 0.15 * 0.75 ** it), A = keys.map(() => keys.map(() => 0)), b = keys.map(() => 0); last = 0; let all = 0; for (const q of l) { const e = err(H, q), w = q.m * q.m / (1 + (e / g) ** 2), J = keys.map((k) => (err({ ...H, [k]: H[k] + 1e-5 }, q) - e) / 1e-5); keys.forEach((_, i) => { b[i] -= w * J[i] * e; keys.forEach((__, j) => { A[i][j] += w * J[i] * J[j]; }); }); if (Math.abs(e) < 0.006) last += q.m; all += q.m; } last /= all; keys.forEach((_, i) => { A[i][i] *= 1.0001; A[i][i] += 1e-9; }); const d = solve(A, b); if (!d) return null; keys.forEach((k, i) => { H[k] += Math.max(-0.1, Math.min(0.1, d[i])); }); }
    const bend = Math.max(Math.abs(H.p), Math.abs(H.q), Math.abs(H.a + H.b)); if (last < 0.6 || !(bend < 0.8) || Math.abs(H.a) > 0.35 || Math.abs(H.b) > 0.35) return null; const c = strokes(R).map((p) => oval(p.map((q) => { const m = n(q); return seen(H, m.x, m.y); }))).filter(Boolean);
    /* circles must come out round */
    if (c.length) { const m = median(c.flatMap((q) => Array(Math.max(1, Math.round(q.n / 40))).fill(q.k))), near = c.filter((q) => Math.abs(q.k / m - 1) < 0.015); H.k = near.reduce((e, q) => e + q.k * q.n, 0) / near.reduce((e, q) => e + q.n, 0); H.round = near.length; } H.bend = bend; return bend > 0.0025 || (H.round && Math.abs(H.k - 1) > 0.003) ? H : null;
  }
  /* closed lines, followed straight on over the crossings */
  function strokes(R) {
    const { G, W } = R, at = new Map(), out = [], used = new Set(), k = Math.max(4, Math.round(1.5 * W)), way = (p, end) => { const n = p.pts.length, a = end === 'a' ? p.pts[Math.min(n - 1, 1)] : p.pts[Math.max(0, n - 2)], b = end === 'a' ? p.pts[Math.min(n - 1, 1 + 2 * k)] : p.pts[Math.max(0, n - 2 - 2 * k)], l = dist(a, b) || 1; return P((a.x - b.x) / l, (a.y - b.y) / l); }; for (const p of G.paths) if (!p.ring) for (const e of ['a', 'b']) if (p[e] >= 0) { if (!at.has(p[e])) at.set(p[e], []); at.get(p[e]).push({ p, e, u: way(p, e) }); }
    const on = (p, e) => { let b = null, m = -0.88; const l = at.get(p[e]) || [], me = l.find((q) => q.p === p && q.e === e); if (me) for (const q of l) if (q !== me) { const c = q.u.x * me.u.x + q.u.y * me.u.y; if (c < m) { m = c; b = q; } } return b; };
    for (const p of G.paths) { if (p.ring) { out.push(p.pts); continue; } if (used.has(p) || p.pts.length < 6 * W) continue; const run = [...p.pts], own = [p]; let q = p, e = 'b'; for (let i = 0; i < 40; i++) { const t = on(q, e); if (!t) break; if (t.p === p) { if (t.e === 'a') { for (const s of own) used.add(s); out.push(run); } break; } if (own.includes(t.p)) break; own.push(t.p); run.push(...(t.e === 'a' ? t.p.pts : t.p.pts.slice().reverse())); q = t.p; e = t.e === 'a' ? 'b' : 'a'; } } return out.filter((p) => p.length > 14 * W);
  }
  /* an upright or lying oval through the points: how much taller it must become to be round */
  function oval(p) {
    p = few(p, 160); const A = [0, 1, 2, 3].map(() => [0, 0, 0, 0]), b = [0, 0, 0, 0]; let mx = 0, my = 0; for (const q of p) { mx += q.x / p.length; my += q.y / p.length; } const z = Math.max(...p.map((q) => Math.hypot(q.x - mx, q.y - my))), v = p.map((q) => { const x = (q.x - mx) / z, y = (q.y - my) / z; return [x * x, y * y, x, y]; }); for (const r of v) for (let i = 0; i < 4; i++) { b[i] += r[i]; for (let j = 0; j < 4; j++) A[i][j] += r[i] * r[j]; } const s = solve(A, b); if (!s || s[0] <= 0 || s[1] <= 0) return null;
    const off = Math.sqrt(v.reduce((e, r) => e + (r[0] * s[0] + r[1] * s[1] + r[2] * s[2] + r[3] * s[3] - 1) ** 2, 0) / v.length) / 2, k = Math.sqrt(s[1] / s[0]); return off < 0.012 && k > 0.6 && k < 1.6 ? { k, n: p.length * z } : null;
  }
  /* the picture as it would look from straight above */
  function flatten(pic, H) {
    const { w, h } = pic, s = Math.max(w, h) / 2, C = [[0, 0], [w, 0], [w, h], [0, h]].map(([x, y]) => seen(H, (x - w / 2) / s, (y - h / 2) / s)), x1 = Math.min(...C.map((q) => q.x)), x2 = Math.max(...C.map((q) => q.x)), y1 = Math.min(...C.map((q) => q.y)), y2 = Math.max(...C.map((q) => q.y)), area = Math.abs(C.reduce((e, q, i) => e + q.x * C[(i + 1) % 4].y - q.y * C[(i + 1) % 4].x, 0)) / 2, f = s * Math.sqrt(w * h / (s * s) / area), W = Math.min(2 * w, Math.ceil((x2 - x1) * f)), Hh = Math.min(2 * h, Math.ceil((y2 - y1) * f)), out = new Uint8Array(W * Hh), G = pic.gray || Uint8Array.from({ length: w * h }, (_, i) => Math.min(pic.data[4 * i], pic.data[4 * i + 1], pic.data[4 * i + 2])), D = 1 - H.a * H.b;
    for (let Y = 0, i = 0; Y < Hh; Y++) for (let X = 0; X < W; X++, i++) { const u = (X + 0.5) / f + x1, v = ((Y + 0.5) / f + y1) / H.k; /* u d = x + a y, v d = b x + y, d = 1 + p x + q y */ const mx = (u - H.a * v) / D, my = (v - H.b * u) / D, d = 1 / (1 - H.p * mx - H.q * my), x = Math.max(0, Math.min(w - 1.001, mx * d * s + w / 2 - 0.5)), y = Math.max(0, Math.min(h - 1.001, my * d * s + h / 2 - 0.5)), a = Math.floor(x), b = Math.floor(y), p = x - a, q = y - b, k = b * w + a; if (mx * d * s < -w / 2 || mx * d * s > w / 2 || my * d * s < -h / 2 || my * d * s > h / 2) { let e = 0, c = 0; for (let j = -6; j < 7; j += 3) for (let g = -6; g < 7; g += 3) { const A = a + g, B = b + j; if (A >= 0 && B >= 0 && A < w && B < h) { e += G[B * w + A]; c++; } } out[i] = e / c; continue; }      // beyond the picture: plain paper
      out[i] = Math.round((G[k] * (1 - p) + G[k + 1] * p) * (1 - q) + (G[k + w] * (1 - p) + G[k + w + 1] * p) * q); }
    return { w: W, h: Hh, gray: out };
  }

  /* the short branches that thinning leaves inside an arrow head; the line of the arrow ends at its tip */
  function inArrows(list, A, W) {
    for (const a of A) { const m = P((a.tip.x + a.foot.x) / 2, (a.tip.y + a.foot.y) / 2); for (const s of list) if (s !== a.line && !s.gone && long(s) < a.l + W && s.pts.every((q) => { const t = (q.x - a.tip.x) * -a.u.x + (q.y - a.tip.y) * -a.u.y, k = Math.abs((q.x - a.tip.x) * a.u.y - (q.y - a.tip.y) * a.u.x); return t > -W && t < a.l + W && k < a.wide / 2 + 0.6 * W; }) && !(dist(s.a, a.tip) < W && dist(s.b, a.tip) > 0.9 * a.l + W)) s.gone = true; void m;
      /* the head was traced as a short thick piece of its own: it belongs to the line that begins at its foot */
      if (long(a.line) < a.l + 1.5 * W) { let best = null; for (const e of list) { if (e === a.line || e.gone || e.k !== 'line' || long(e) < 2 * W) continue; const u = dir(e); if (Math.abs(u.x * a.u.x + u.y * a.u.y) < 0.985) continue; for (const q of [e.a, e.b]) { const t = (a.tip.x - q.x) * a.u.x + (a.tip.y - q.y) * a.u.y, h = Math.abs((a.tip.x - q.x) * a.u.y - (a.tip.y - q.y) * a.u.x), o = q === e.a ? e.b : e.a; if (h > W || t < 0.4 * a.l || t > a.l + 2.5 * W || (a.tip.x - o.x) * a.u.x + (a.tip.y - o.y) * a.u.y < t) continue; const d = Math.abs(t - a.l); if (!best || d < best.d) best = { e, d }; } } if (best) { a.line.gone = true; a.line = best.e; } }
      const s = a.line, near = dist(s.a, a.tip) < dist(s.b, a.tip) ? 'a' : 'b'; if (dist(s[near], a.tip) < a.l + 2.5 * W) s[near] = P(a.tip.x, a.tip.y); (s.arrow = s.arrow || []).push(a); }
    return list.filter((s) => !s.gone);
  }
  /* even sizes: every upright and level line and every centre an even distance from the middle (or the corner) of its view,
   * every diameter even; only where the picture is exact enough to say so. k: size of a point, step: in the same unit, or 'auto' */
  function rounding(k, step, o) {
    const steps = step === 'auto' ? [1, 0.5, 0.1] : [step], cell = 8 * o.W;
    /* the coarsest step that lies as near as the picture is exact: g points of doubt. A step finer than the doubt says nothing */
    const near = (v, g, part = 1) => { const give = Math.max(1e-9, g * o.sigma * k); for (const e of steps) { const s = e / part, q = Math.round(v / s) * s; if (s > 2.2 * give && Math.abs(q - v) <= give) return q; } return null; };
    return { round(on, F) {
      const up = new Map(), find = (c) => { while (up.get(c) !== c) c = up.get(c); return c; }, own = new Map(), key = (q) => Math.floor(q.x / cell) + ',' + Math.floor(q.y / cell); for (const s of on) { const n = Math.max(1, Math.ceil(long(s) / (0.5 * cell))); let first = null; for (let i = 0; i <= n; i++) { const q = s.k === 'line' ? P(s.a.x + (s.b.x - s.a.x) * i / n, s.a.y + (s.b.y - s.a.y) * i / n) : P(s.c.x + s.r * Math.cos(s.w + s.sweep * i / n), s.c.y + s.r * Math.sin(s.w + s.sweep * i / n)), c = key(q); if (!up.has(c)) up.set(c, c); if (first === null) first = c; else up.set(find(c), find(first)); } own.set(s, first); }
      for (const c of [...up.keys()]) { const [x, y] = c.split(',').map(Number); for (const d of [[1, 0], [0, 1], [1, 1], [1, -1]]) { const e = (x + d[0]) + ',' + (y + d[1]); if (up.has(e)) up.set(find(e), find(c)); } }
      const groups = new Map(); for (const s of on) { const g = find(own.get(s)); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(s); }
      for (const g of groups.values()) {
        const whole = g.filter((s) => s.k === 'arc' && s.sweep > TAU - 1e-6).sort((a, b) => b.r - a.r), c = whole.length && whole[0].r > 4 * o.W ? whole[0].c : null, V = g.filter((s) => s.way === 'v'), H = g.filter((s) => s.way === 'h'), solid = (l) => { const h = l.filter((s) => s.mass > o.heavy); return h.length ? h : l; };
        const mid = (l, ax) => { const m = l.filter((s) => s.dash === 'center').sort((a, b) => long(b) - long(a))[0]; return m ? m.a[ax] : null; }, x0 = c ? c.x : mid(V, 'x'), y0 = c ? c.y : mid(H, 'y'), X = x0 !== null ? x0 : V.length ? Math.min(...solid(V).map((s) => s.a.x)) : 0, Y = y0 !== null ? y0 : H.length ? Math.max(...solid(H).map((s) => s.a.y)) : 0;
        const to = (v, v0, half) => { const q = near((v - v0) * k, 2.2, half ? 2 : 1); return q === null ? v : v0 + q / k; }; for (const s of V) s.a.x = s.b.x = to(s.a.x, X, x0 !== null); for (const s of H) s.a.y = s.b.y = to(s.a.y, Y, y0 !== null); for (const s of g) if (s.k === 'arc' && s.sweep > 1.5) s.c = P(to(s.c.x, X, x0 !== null), to(s.c.y, Y, y0 !== null));
      }
      for (const s of F) { if (s.sweep > TAU - 1e-6) { const q = near(2 * s.r * k, 1.8); if (q) s.r = q / k / 2; } ends(s); }
    }, radius(r) { const q = near(r * k, 5); return q ? q / k : r; } };
  }
  /* an outline that goes on as a thin line (an extension line drawn from its corner) is two lines: cut where the weight changes */
  function byWeight(list, o, I, tipOf) { return o.heavy === Infinity ? list : inOne(weighed(list, o, I, tipOf), o); }
  /* heavy lines that go on in one another are one line */
  function inOne(list, o) {
    const { W } = o, H = list.filter((s) => s.k === 'line' && !s.dash && s.mass > o.heavy).sort((a, b) => long(b) - long(a));
    for (let on = true; on;) { on = false; for (const s of H) if (!s.gone) for (const t of H) { if (t === s || t.gone || long(t) > long(s) || (s.way || '') !== (t.way || '')) continue; const u = dir(s), l = long(s), e = [t.a, t.b].map((q) => ({ q, t: (q.x - s.a.x) * u.x + (q.y - s.a.y) * u.y, d: Math.abs((q.y - s.a.y) * u.x - (q.x - s.a.x) * u.y) })).sort((a, b) => a.t - b.t); if (Math.max(e[0].d, e[1].d) > (s.way ? 1.5 : 1) * o.sigma || e[0].t > l + W || e[1].t < -W) continue;
      const m = (s.mass * l + t.mass * long(t)) / (l + long(t)), put = (x) => P(s.a.x + u.x * x, s.a.y + u.y * x), a = Math.min(0, e[0].t), b = Math.max(l, e[1].t); Object.assign(s, { a: a < 0 ? put(a) : s.a, b: b > l ? put(b) : s.b, mass: m, pts: s.pts.concat(t.pts) }); if (t.arrow) s.arrow = (s.arrow || []).concat(t.arrow); t.gone = true; on = true; } }
    return list.filter((s) => !s.gone);
  }
  function weighed(list, o, I, tipOf) {
    const { W } = o, x2 = (p, q) => p.x * q.y - p.y * q.x, X = list.filter((s) => s.k === 'line' && !s.dash && s.mass > o.heavy && long(s) > 3 * W);
    return list.flatMap((s) => {
      const l = long(s); if (s.k !== 'line' || s.dash || l < 9 * W) return [s]; const u = dir(s), n = P(-u.y, u.x), step = 0.5 * W, N = Math.floor(l / step), v = []; for (let i = 0; i <= N; i++) { const r = across(I, P(s.a.x + u.x * i * step, s.a.y + u.y * i * step), n, W); v.push(r && r.clean && Math.abs(r.t) < W ? (r.mass > o.heavy ? 1 : -1) : 0); }
      if (s.arrow) for (const z of s.arrow) { const t = (tipOf(z).x - s.a.x) * u.x + (tipOf(z).y - s.a.y) * u.y; for (let i = 0; i <= N; i++) if (Math.abs(i * step - t) < z.l + 1.5 * W) v[i] = 0; }        // the ink of an arrow head says nothing about the line
      const runs = []; for (let i = 0; i <= N; i++) { let m = 0; for (let j = Math.max(0, i - 6); j <= Math.min(N, i + 6); j++) m += v[j]; const k = m > 0 ? 1 : m < 0 ? -1 : 0, e = runs[runs.length - 1]; if (e && (e.k === k || !k)) e.j = i; else if (k) runs.push({ k, i: e ? i : 0, j: i }); }
      for (;;) { const i = runs.findIndex((e) => (e.j - e.i + 1) * step < 5 * W); if (i < 0 || runs.length < 2) break; const [e] = runs.splice(i, 1), p = runs[i - 1], q = runs[i]; if (p) p.j = e.j; else q.i = e.i; if (p && q && p.k === q.k) { p.j = q.j; runs.splice(i, 1); } } if (runs.length < 2) return [s];
      const cuts = runs.slice(1).map((e) => { let t = (e.i - 0.5) * step, best = 3 * W; for (const x of X) { if (x === s) continue; const d = dir(x), c = x2(u, d); if (Math.abs(c) < 0.3) continue; const w = P(x.a.x - s.a.x, x.a.y - s.a.y), a = x2(w, d) / c, b = x2(w, u) / c; if (b < -1.5 * W || b > long(x) + 1.5 * W) continue; if (Math.abs(a - t) < best) { best = Math.abs(a - t); e.at = a; } } return e.at !== undefined ? e.at : t; }), at = (t) => P(s.a.x + u.x * t, s.a.y + u.y * t);
      return runs.map((e, i) => { const q = { ...s, a: i ? at(cuts[i - 1]) : s.a, b: i < runs.length - 1 ? at(cuts[i]) : s.b }; let m = 0, k = 0; for (let j = e.i; j <= e.j; j++) { const r = v[j] === e.k ? across(I, P(s.a.x + u.x * j * step, s.a.y + u.y * j * step), n, W) : null; if (r) { m += r.mass; k++; } } if (k) q.mass = m / k; if (s.arrow) { q.arrow = s.arrow.filter((z) => Math.min(dist(q.a, tipOf(z)), dist(q.b, tipOf(z))) < z.l); if (!q.arrow.length) delete q.arrow; } return q; });
    });
  }
  /* what each line is for: hatching, dimensions with their arrows, the rest by its weight */
  function sorted(list, R) {
    const { W, o } = R, two = o.heavy < Infinity, thin = (s) => !two || !(s.mass > o.heavy), L = list.filter((s) => s.k === 'line'); for (const s of list) s.role = s.dash || (two && thin(s) ? 'thin' : 'line');
    /* a long level or upright line is a frame or a table; a slanting one may be a stroke of hatching right across a thick part */
    const slant = (s) => { const u = dir(s); return Math.min(Math.abs(u.x), Math.abs(u.y)) > 0.08; }, l = L.filter((s) => !s.dash && !s.way && !s.arrow && thin(s) && (long(s) < 90 * W || slant(s))).map((s) => { const u = dir(s), w = turn(2 * Math.atan2(u.y, u.x)) / 2, n = P(-Math.sin(w), Math.cos(w)); return { s, w, d: s.a.x * n.x + s.a.y * n.y, t: [s.a, s.b].map((q) => q.x * Math.cos(w) + q.y * Math.sin(w)).sort((a, b) => a - b) }; });
    for (const p of l) { const near = l.filter((q) => q !== p && Math.abs(q.w - p.w) < 0.03 && Math.abs(q.d - p.d) < 25 * W && Math.min(p.t[1], q.t[1]) - Math.max(p.t[0], q.t[0]) > -4 * W).map((q) => Math.abs(q.d - p.d)).filter((d) => d > 1.5 * W).sort((a, b) => a - b); p.gap = near[0]; p.n = near.length; } for (const p of l) if (p.n >= 3 && l.some((q) => q !== p && q.n >= 3 && Math.abs(q.w - p.w) < 0.03 && Math.abs(q.gap - p.gap) < 0.25 * p.gap)) p.s.role = 'hatch';
    const arrow = L.filter((s) => s.arrow); for (const s of arrow) { s.role = 'dim'; const u = dir(s); for (const t of L) { if (t === s || t.dash || t.arrow || !thin(t) || t.role === 'hatch') continue; const v = dir(t), sq = Math.abs(u.x * v.x + u.y * v.y); for (const e of [s.a, s.b]) { const m = (e.x - t.a.x) * v.x + (e.y - t.a.y) * v.y, h = Math.abs((e.x - t.a.x) * v.y - (e.y - t.a.y) * v.x), tip = s.arrow.some((a) => dist(a.at || a.tip, e) < W); if (h < 1.2 * W && m > -W && m < long(t) + W && (tip ? sq < 0.05 : Math.min(m, long(t) - m) < W && sq < 0.98)) t.role = 'dim'; } } }
    return list;
  }
  /* Rows of cells round the text: the frame of a geometrical tolerance, the box of a datum letter, the box of an exact size. Their lines are no part
   * and no dimension, and the number of a tolerance is not the size of anything. L: straight lines, T: rows of letters, H: height of the figures */
  function frames(L, T, A, W, H, thin) {
    const e = 1.6 * W, taken = new Set(), held = new Set(), rows = new Set(), boxes = [], straight = L.filter((s) => !s.arrow && thin(s) && s.k === 'line'), up = straight.filter((s) => Math.abs(dir(s).x) < 0.05 && long(s) > 1.2 * H && long(s) < 7 * H).map((s) => ({ s, x: (s.a.x + s.b.x) / 2, y1: Math.min(s.a.y, s.b.y), y2: Math.max(s.a.y, s.b.y) })).sort((p, q) => p.x - q.x), flat = straight.filter((s) => Math.abs(dir(s).y) < 0.05).map((s) => ({ s, y: (s.a.y + s.b.y) / 2, x1: Math.min(s.a.x, s.b.x), x2: Math.max(s.a.x, s.b.x) })).sort((p, q) => p.x1 - q.x1);
    const covered = (y, a, b) => { let x = a; for (const f of flat) if (Math.abs(f.y - y) < e && f.x1 < x + 2 * e) x = Math.max(x, f.x2); return x > b - 2 * e; }, seen = new Set();
    for (const p of up) {
      if (seen.has(p) || p.y2 - p.y1 > 3.4 * H) continue; const row = [p], ends = (q) => Math.abs(q.y1 - p.y1) < e && Math.abs(q.y2 - p.y2) < e; for (const q of up) { const l = row[row.length - 1]; if (q.x < l.x + 0.7 * H || q.y1 > p.y1 + e || q.y2 < p.y2 - e) continue;      // the line between two cells can go on in the stem of a datum
        if (q.x - l.x > 9 * H || !covered(p.y1, l.x, q.x) || !covered(p.y2, l.x, q.x)) break; row.push(q); } while (row.length > 1 && !ends(row[row.length - 1])) row.pop(); if (row.length < 2) continue;
      const h = p.y2 - p.y1, x1 = p.x, x2 = row[row.length - 1].x, words = (a, b) => T.filter((t) => t.m.x > a && t.m.x < b && t.m.y > p.y1 && t.m.y < p.y2 && Math.min(t.h, t.w) < h), first = row[1].x - x1, one = words(x1, x2)[0];
      const control = row.length > 2 && row.length < 8 && first < 2.5 * h && words(row[1].x, row[2].x).length > 0, box = row.length === 2 && one && first < one.w + 2.4 * H; if (!control && !box) continue;
      for (const q of row) { seen.add(q); taken.add(q.s); } boxes.push({ x1, x2, y1: p.y1, y2: p.y2, control }); if (control) for (const t of words(x1, x2)) rows.add(t);
    }
    /* the lines of the boxes and what is drawn in the cell of the sign */
    const near = (b, q, m) => q.x > b.x1 - m && q.x < b.x2 + m && q.y > b.y1 - m && q.y < b.y2 + m, edge = (b, q) => near(b, q, e) && !near(b, q, -e); for (const b of boxes) for (const s of L) if (thin(s) && !s.arrow && near(b, s.a, e) && near(b, s.b, e)) taken.add(s);
    /* the pointer, straight from the frame or round one corner. It has one head only */
    const heads = (s) => A.filter((a) => a.at ? [s.a, s.b].some((q) => dist(q, a.at) < W) : [s.a, s.b].some((q) => dist(q, a.tip) < W));
    for (const b of boxes) if (b.control) { const next = []; for (const s of L) if (!taken.has(s) && thin(s)) for (const [p, q] of [[s.a, s.b], [s.b, s.a]]) if (!taken.has(s) && edge(b, p) && !near(b, q, e)) { const a = heads(s); if (a.length === 1 && dist(a[0].tip, q) < dist(a[0].tip, p)) { taken.add(s); held.add(a[0]); } else if (!a.length && long(s) < 1.5 * (b.y2 - b.y1)) next.push([s, q]); }
      for (const [stub, q] of next) for (const s of L) if (s !== stub && !taken.has(s) && thin(s) && Math.min(dist(s.a, q), dist(s.b, q)) < 2 * e) { const a = heads(s); if (a.length === 1 && dist(a[0].tip, q) > e) { taken.add(s); taken.add(stub); held.add(a[0]); } } }
    return { taken, held, rows, boxes, near };
  }
  /* ================= dimensions ================= */
  /* A dimension line is a thin line between two arrow heads that touch lines across it. What it measures is taken from those lines, not from the
   * figures: those are read later, for comparing. Small arrow heads in a coarse picture show only as more ink across the line; that counts as a sign, too */
  function dimensions(list, A, R, I, flat, back) {
    const { W, o, B, text } = R, two = o.heavy < Infinity, x2 = (p, q) => p.x * q.y - p.y * q.x, dot = (p, q) => p.x * q.x + p.y * q.y, /* a long line that the scanner bent a little was taken for a piece of a huge circle */ bent = (s) => two && s.k === 'arc' && !s.dash && s.sweep < 0.2 && s.r * s.sweep > 6 * W && s.r * s.sweep * s.sweep / 8 < 0.3 * W, L = list.filter((s) => (s.k === 'line' || bent(s)) && s.role !== 'hatch' && !s.doubtful), short = (s) => s.arrow && long(s) < 8 * Math.max(...s.arrow.map((a) => a.l)), thin = (s) => !two || !(s.mass > o.heavy) || short(s), C = list.filter((s) => s.k === 'arc' && !s.dash && s.r > 1.5 * W && !bent(s)), out = [], T = text.rows.map((t) => { const m = flat(P((t.x1 + t.x2) / 2, (t.y1 + t.y2) / 2)); return { t, m, w: t.x2 - t.x1, h: t.y2 - t.y1, size: t.size }; }), marked = L.filter((s) => s.arrow), near = T.filter((r) => marked.some((s) => { const u = dir(s), t = dot(P(r.m.x - s.a.x, r.m.y - s.a.y), u), h = Math.abs(u.x) > Math.abs(u.y) ? r.h : r.w; return t > 0 && t < long(s) && Math.abs(x2(P(r.m.x - s.a.x, r.m.y - s.a.y), u)) < 0.5 * h + r.size; })),
      /* how high the figures are: those beside the dimension lines tell, not the notes, which can be much smaller */
      usual = median((near.length > 2 ? near : T).map((t) => t.size)) || 10 * W;
    { const f = frames(L, T, A, W, usual, thin), keep = (l, no) => l.splice(0, l.length, ...l.filter((q) => !no(q))); for (const a of f.held) a.held = true; for (const s of f.taken) s.role = 'dim'; for (const s of list) if (!s.role || s.role !== 'dim') if (f.boxes.some((b) => b.control && [s.a, s.b, ...(s.k === 'arc' ? [P(s.c.x - s.r, s.c.y - s.r), P(s.c.x + s.r, s.c.y + s.r)] : [])].every((q) => f.near(b, q, W)))) { s.role = 'dim'; f.taken.add(s); } keep(L, (s) => f.taken.has(s)); keep(C, (s) => f.taken.has(s)); keep(T, (t) => f.rows.has(t)); }
    /* a head that was traced as a short thick piece of its own: as long as the other heads, one end on a line across it, a thin line going on behind the other */
    if (two && A.length > 2) { const l0 = median(A.map((a) => a.l)), w0 = median(A.map((a) => a.wide)); for (const s of L) { const l = long(s); if (s.arrow || s.dash || !(s.mass > o.heavy) || l < 0.45 * l0 || l > 1.4 * l0) continue; const v = dir(s); for (const [e, u] of [[s.a, P(-v.x, -v.y)], [s.b, v]]) {
      const to = L.find((t) => { if (t === s || t.dash === 'hidden') return false; const d = dir(t), m = (e.x - t.a.x) * d.x + (e.y - t.a.y) * d.y; return Math.abs(dot(d, u)) < 0.12 && m > -1.5 * W && m < long(t) + 1.5 * W && Math.abs(x2(P(e.x - t.a.x, e.y - t.a.y), d)) < 1.5 * W && long(t) > l0; }); if (!to) continue;
      const on = L.find((t) => { if (t === s || t.dash || t.mass > o.heavy || long(t) < l0 || Math.abs(dot(dir(t), u)) < 0.985) return false; const d = dir(t), b = [t.a, t.b].map((q) => -dot(P(q.x - e.x, q.y - e.y), u)); return [s.a, s.b].every((q) => Math.abs(x2(P(q.x - t.a.x, q.y - t.a.y), d)) < 1.5 * W) && Math.min(...b) > 0.3 * l && Math.min(...b) < 1.7 * l0; }); if (!on) continue;
      const w = dir(on), g = Math.sign(dot(w, u)), a = { tip: P(e.x, e.y), u: P(w.x * g, w.y * g), l: l0, wide: w0 }; s.arrow = [a]; s.role = 'dim'; A.push(a); break; } } }
    /* how much of a strip beside a line is ink: from t = a to b, j = c to d on the side e */
    const filled = (g, a, b, c, d, e) => { const { w, h } = I, b0 = R.b0; let n = 0, k = 0; for (let t = a; t <= b; t += 2) for (let j = c; j <= d; j += 2) { const z = back(P(g.q.x + g.u.x * t + g.n.x * j * e, g.q.y + g.u.y * t + g.n.y * j * e)), x = Math.round(z.x), y = Math.round(z.y); if (x < 0 || y < 0 || x >= w || y >= h) continue; n++; if (b0[y * w + x]) k++; } return n ? k / n : 0; };
    /* lines that go on in one another, also over a gap in which the figures stand */
    const used = new Set(), groups = []; for (const s of L.filter((q) => !q.dash && thin(q) && long(q) > 1.5 * W).sort((p, q) => long(q) - long(p))) {
      if (used.has(s)) continue; let u = dir(s); if (Math.abs(u.x) > 0.02 ? u.x < 0 : u.y < 0) u = P(-u.x, -u.y); const g = { u, n: P(-u.y, u.x), q: s.a, l: [s] }, t = (p) => dot(P(p.x - g.q.x, p.y - g.q.y), u), off = (p) => Math.abs(x2(P(p.x - g.q.x, p.y - g.q.y), u)); used.add(s); g.t = t; g.off = off; g.lo = Math.min(t(s.a), t(s.b)); g.hi = Math.max(t(s.a), t(s.b));
      for (let on = true, full = g.hi - g.lo; on;) { on = false;
        /* a long line that came in pieces: its direction from end to end, else the far pieces lie beside it */ if (two && g.hi - g.lo > 1.25 * full) { const pts = g.l.flatMap((e) => [e.a, e.b]).sort((p, q) => t(p) - t(q)), p = pts[0], q = pts[pts.length - 1], k = dist(p, q); u = P((q.x - p.x) / k, (q.y - p.y) / k); g.u = u; g.n = P(-u.y, u.x); g.q = p; g.lo = Math.min(...pts.map(t)); g.hi = Math.max(...pts.map(t)); full = g.hi - g.lo; }
        for (const e of L) { if (used.has(e) || e.dash || !thin(e) || off(e.a) > 0.9 * W || off(e.b) > 0.9 * W || Math.abs(dot(dir(e), u)) < 0.98) continue; const p = Math.min(t(e.a), t(e.b)), q = Math.max(t(e.a), t(e.b)), gap = Math.max(p - g.hi, g.lo - q); if (gap > 1.5 * W && !(two && gap < 8 * W && L.some((c) => { if (c === e || g.l.includes(c)) return false; const d = dir(c), z = x2(u, d); if (Math.abs(z) < 0.98) return false; const w = P(c.a.x - g.q.x, c.a.y - g.q.y), m = x2(w, d) / z, k = x2(w, u) / z; return m > (p > g.hi ? g.hi : q) - W && m < (p > g.hi ? p : g.lo) + W && k > -W && k < long(c) + W; })) && !(two && gap < 8 * W && [e, ...g.l].some((c) => c.arrow && long(c) < 3.2 * c.arrow[0].l && Math.min(...[t(c.a), t(c.b)].map((v) => Math.min(Math.abs(v - p), Math.abs(v - q), Math.abs(v - g.lo), Math.abs(v - g.hi)))) < W))) { const lo = p > g.hi ? g.hi : q, hi = p > g.hi ? p : g.lo; if (!T.some((r) => off(r.m) < 0.6 * r.size && t(r.m) > lo && t(r.m) < hi && hi - lo < Math.max(r.w, r.h) + 3 * r.size) && !(two && hi - lo < 2.5 * usual && filled(g, lo + W, hi - W, -0.7 * usual, 0.7 * usual, 1) > 0.12)) continue; } used.add(e); g.l.push(e); g.lo = Math.min(g.lo, p); g.hi = Math.max(g.hi, q); on = true; } }
      if (g.hi - g.lo > 4 * W) groups.push(g);
    }
    const at = (g, t) => P(g.q.x + g.u.x * t, g.q.y + g.u.y * t), free = new Set(A);
    for (const g of groups) {
      /* where other lines or circles cross it */
      const cuts = []; for (const e of L) { if (g.l.includes(e)) continue; const d = dir(e), c = x2(g.u, d); if (Math.abs(c) < 0.5) continue; const w = P(e.a.x - g.q.x, e.a.y - g.q.y), t = x2(w, d) / c, k = x2(w, g.u) / c, l = long(e); if (t < g.lo - 1.6 * W || t > g.hi + 1.6 * W || k < -1.6 * W || k > l + 1.6 * W) continue; cuts.push({ t, e, k, l, square: Math.abs(c) > 0.985 }); }
      for (const e of C) { const w = P(e.c.x - g.q.x, e.c.y - g.q.y), m = dot(w, g.u), h = x2(w, g.u); if (Math.abs(h) > Math.max(1.2 * W, 0.06 * e.r)) continue; for (const k of [-1, 1]) { const t = m + k * e.r; if (t < g.lo - 1.6 * W || t > g.hi + 1.6 * W || (e.sweep < TAU - 1e-6 && turn(Math.atan2(at(g, t).y - e.c.y, at(g, t).x - e.c.x) - e.w) > e.sweep + W / e.r)) continue; cuts.push({ t, c: e, k }); } }
      /* the arrow heads on it; g: +1 points along the line */
      const tips = []; for (const a of A) if (!a.held && g.off(a.tip) < W && Math.abs(dot(a.u, g.u)) > 0.985 && g.t(a.tip) > g.lo - a.l && g.t(a.tip) < g.hi + a.l) tips.push({ t: g.t(a.tip), g: Math.sign(dot(a.u, g.u)), sure: true, a });
      const N = Math.floor(g.hi - g.lo), V = []; for (let i = 0; i <= N; i++) { const r = across(I, back(at(g, g.lo + i)), back(g.n), W); V.push(r && Math.abs(r.t) < 0.8 * W ? r.mass : 0); } const base = median(V.filter((v) => v > 0)) || 1, reach = Math.round(Math.max(3 * W, 0.55 * usual));
      for (const c of cuts) for (const d of [1, -1]) { if (tips.some((q) => q.g === d && Math.abs(q.t - c.t) < 2 * W)) continue; const v = []; for (let j = Math.round(0.8 * W); j <= reach; j++) { const i = Math.round(c.t - g.lo) - d * j; if (i >= 0 && i <= N) v.push(V[i]); } if (v.length < 0.7 * (reach - 0.8 * W)) continue; const top = Math.max(...v), k = v.indexOf(top), far = v.slice(k).filter((q) => q > 0 && q < 1.3 * base).length, wide = v.filter((q) => q > 1.3 * base).length; if (top > 1.45 * base && top < 8 * base && far > 0 && wide >= 0.5 * W && wide < 0.8 * v.length) tips.push({ t: c.t, g: d, sure: false }); }
      /* heads that touch the same line stand at one place */
      const stops = []; for (const p of tips.sort((q, r) => q.t - r.t)) { const /* the tip of a slender head is worked out from its sides and can lie a little beyond the line it touches */ near = cuts.filter((c) => Math.abs(c.t - p.t) < 1.7 * W || (two && p.a && (p.t - c.t) * p.g > 0 && (p.t - c.t) * p.g < 0.3 * p.a.l)).sort((q, r) => Math.abs(q.t - p.t) - Math.abs(r.t - p.t)), line = near.find((c) => c.e && c.square) || null, ring = near.find((c) => c.c) || null, t = line ? line.t : p.t, last = stops[stops.length - 1]; if (last && Math.abs(last.t - t) < 1.2 * W) { last[p.g > 0 ? 'before' : 'after'] = p; if (!last.line) last.line = line; if (!last.ring) last.ring = ring; } else stops.push({ t, line, ring, before: p.g > 0 ? p : null, after: p.g < 0 ? p : null }); }
      /* a line that only crosses is no end: where the figures stand at the middle between two clear heads and none beside the shorter piece, the size goes from one head to the other */
      if (two) for (let i = 0; i < stops.length; i++) { const p = stops[i]; if (!p.after || !p.after.sure) continue; let j = i + 1; while (j < stops.length && !(stops[j].before && stops[j].before.sure) && !(stops[j].after && stops[j].after.sure)) j++; if (j === i + 1 || j >= stops.length || !(stops[j].before && stops[j].before.sure)) continue; const stands = (a, b) => T.some((r) => { const h = Math.abs(g.u.x) > Math.abs(g.u.y) ? r.h : r.w; return !r.dim && g.off(r.m) < 0.5 * h + 1.1 * r.size && Math.abs(g.t(r.m) - (a + b) / 2) < 0.4 * r.size; }); if (stands(p.t, stops[j].t) && !stands(p.t, stops[i + 1].t) && !stands(stops[j - 1].t, stops[j].t)) stops.splice(i + 1, j - i - 1); }
      const other = (r) => { const j = x2(g.u, P(r.m.x - g.q.x, r.m.y - g.q.y)), t = g.t(r.m), h = Math.abs(g.u.x) > Math.abs(g.u.y) ? r.h : r.w; return L.some((e) => { if (g.l.includes(e) || !thin(e) || e.dash || Math.abs(dot(dir(e), g.u)) < 0.985 || long(e) < r.size) return false; const p = Math.min(g.t(e.a), g.t(e.b)), q = Math.max(g.t(e.a), g.t(e.b)), i = x2(g.u, P(e.a.x - g.q.x, e.a.y - g.q.y)), away = Math.abs(j - i), up = Math.abs(g.u.x) > 0.3 ? i - j : j - i; return t > p - 0.5 * r.size && t < q + 0.5 * r.size && up > 0 && away < 0.5 * h + 0.9 * r.size && away < Math.abs(j) + 0.3 * r.size; }); };
      const row = (a, b, outside) => { const m = (a + b) / 2, z = Math.max(0, (b - a) / 2); let best = null; for (const r of T) { if (r.dim) continue; const along = Math.abs(g.t(r.m) - m), side = x2(g.u, P(r.m.x - g.q.x, r.m.y - g.q.y)), up = Math.abs(g.u.x) > 0.3 ? -side : side, h = Math.abs(g.u.x) > Math.abs(g.u.y) ? r.h : r.w; if (Math.abs(side) > 0.5 * h + 1.1 * r.size || along > z + (outside ? 4 * r.size : 0.5 * r.size) || other(r)) continue; const cost = along * 0.3 + Math.abs(side) + (up < -0.3 * r.size ? 1.5 * r.size : 0); if (!best || cost < best.cost) best = { r, cost }; } return best && best.r; };
      const add = (d, i, j) => { d.row = d.end ? null : row(d.t1, d.t2, d.outside); if (d.row) d.row.dim = d; for (const q of [i.before, i.after, j.before, j.after]) if (q && q.a) (d.heads = d.heads || []).push(q.a); d.g = g; out.push(d); g.hit = true; }; g.cuts = cuts; g.row = row;
      for (let i = 0; i + 1 < stops.length; i++) {
        const p = stops[i], q = stops[i + 1]; if (p.ring && q.ring && p.ring.c === q.ring.c && !(p.line && q.line)) continue; const both = p.after && q.before, out2 = !both && p.before && q.after && q.t - p.t < 14 * usual; if ((!both && !out2) || !p.line || !q.line) continue; if (!two && !((both ? [p.after, q.before] : [p.before, q.after]).every((e) => e.sure))) continue; if (q.t - p.t < 1.5 * W) continue;
        const h = both ? [p.after, q.before] : [p.before, q.after]; add({ k: 'line', t1: p.t, t2: q.t, e1: p.line, e2: q.line, outside: !both, sure: h.every((e) => e.sure) }, p, q);
      }
      /* two heads back to back run into each other and only one of them is seen: the next size of a chain */
      if (g.hit && two) for (let i = 0; i + 1 < stops.length; i++) { const p = stops[i], q = stops[i + 1]; if (!p.line || !q.line || q.t - p.t < 3 * W || out.some((d) => d.g === g && d.t1 < q.t - W && d.t2 > p.t + W)) continue; const m = p.after || q.before; if (m && m.sure && row(p.t, q.t, false)) add({ k: 'line', t1: p.t, t2: q.t, e1: p.line, e2: q.line, outside: false, sure: true }, p, q); }
      /* one head only is seen, the other end touches a line */
      if (!g.hit && two) for (const p of stops) { const d = p.after ? 1 : p.before ? -1 : 0, t = d > 0 ? g.hi : g.lo; if (!d || !p.line || (p.after && p.before)) continue; const c = cuts.filter((q) => q.e && q.square && Math.abs(q.t - t) < 1.7 * W)[0]; if (!c || Math.abs(c.t - p.t) < 3 * W || !(p.after || p.before).sure) continue; const [m, n] = d > 0 ? [p, { t: c.t, line: c }] : [{ t: c.t, line: c }, p]; add({ k: 'line', t1: m.t, t2: n.t, e1: m.line, e2: n.line, weak: true }, m, n); break; }
      /* a head on a circle, along its radius: the diameter, on an arc: the radius */
      if (!g.hit) { const on = stops.filter((q) => q.ring && !(q.line && !q.ring)); if (on.length) { const e = on[0].ring.c, l = on.filter((q) => q.ring.c === e), sure = l.some((q) => [q.before, q.after].some((h) => h && h.sure)), full = e.sweep > TAU - 1e-6; if (sure || (l.length > 1 && two)) { const m = dot(P(e.c.x - g.q.x, e.c.y - g.q.y), g.u), far = g.hi - m > m - g.lo ? g.hi : g.lo; add({ k: full ? 'dia' : 'rad', c: e, end: Math.abs(far - m) > e.r + 2 * W ? at(g, far) : null, t1: Math.min(g.lo, m - e.r), t2: Math.max(g.hi, m + e.r), sure, weak: false }, l[0], l[l.length - 1]); } } }
    }
    /* a small rounding that was traced as a few short lines: from the two edges that meet there */
    const corner = (a) => { const near = L.filter((s) => !thin(s) && !s.dash && long(s) > 8 * W && Math.min(dist(s.a, a.tip), dist(s.b, a.tip)) < 14 * W), v = near.filter((s) => Math.abs(dir(s).x) < 0.03), h = near.filter((s) => Math.abs(dir(s).y) < 0.03); let best = null; for (const p of v) for (const q of h) { const c = P((p.a.x + p.b.x) / 2, (q.a.y + q.b.y) / 2), z = dist(c, a.tip), sx = Math.sign((dist(p.a, c) < dist(p.b, c) ? p.b : p.a).y - c.y), sy = Math.sign((dist(q.a, c) < dist(q.b, c) ? q.b : q.a).x - c.x); if (z < 1.5 * W || z > 12 * W || !sx || !sy || (a.tip.x - c.x) * sy < -2 * W || (a.tip.y - c.y) * sx < -2 * W) continue; const r = Math.max(2 * W, z / (Math.SQRT2 - 1)); if (!best || z < best.z) { const m = P(c.x + sy * r, c.y + sx * r), e = P(c.x, m.y), f = P(m.x, c.y), w1 = Math.atan2(e.y - m.y, e.x - m.x), w2 = Math.atan2(f.y - m.y, f.x - m.x), up = turn(w2 - w1) < Math.PI; best = { z, k: 'arc', c: m, r, a: up ? e : f, b: up ? f : e, w: up ? w1 : w2, sweep: Math.PI / 2, made: true }; } } return best; };
    /* the level line at the end of a leader and the text over it */
    const shoulder = (g, far) => { const s = L.find((q) => !g.l.includes(q) && !q.dash && thin(q) && Math.abs(dir(q).y) < 0.06 && long(q) > 0.8 * usual && long(q) < 12 * usual && Math.min(dist(q.a, far), dist(q.b, far)) < 2.5 * W); if (!s) return null; const m = P((s.a.x + s.b.x) / 2, (s.a.y + s.b.y) / 2 - 0.9 * usual), /* specks beside the letters make a row look smaller than it is: its height tells, too */ tall = (r) => Math.max(r.size, Math.min(r.h, r.w)), mark = T.filter((r) => !r.dim && tall(r) > 0.5 * usual && tall(r) < 1.8 * usual && Math.abs(r.m.x - m.x) < 0.5 * long(s) + tall(r) && Math.abs(r.m.y - m.y) < 1.2 * usual).sort((p, q) => dist(p.m, m) - dist(q.m, m))[0]; if (!mark) return null; mark.dim = true; mark.tall = tall(mark); return { s, m, mark }; };
    if (two) for (const d of out) if (d.k !== 'line' && d.end) { const z = shoulder(d.g, d.end); if (z) { d.mark = z.mark; d.g.l.push(z.s); } }
    /* a leader: one head on a small arc, the other end goes on in a level shoulder with R and a number over it. It need not point at the centre */
    if (two) for (const g of groups) { if (g.hit) continue; const h = A.filter((a) => !a.held && g.off(a.tip) < W && Math.abs(dot(a.u, g.u)) > 0.985 && g.t(a.tip) > g.lo - a.l && g.t(a.tip) < g.hi + a.l); if (h.length !== 1) continue; const a = h[0], far = at(g, dot(a.u, g.u) > 0 ? g.lo : g.hi), e = C.filter((c) => c.sweep < TAU - 1e-6 && Math.abs(dist(a.tip, c.c) - c.r) < 3 * W && turn(Math.atan2(a.tip.y - c.c.y, a.tip.x - c.c.x) - c.w + 0.35) < c.sweep + 0.7).sort((p, q) => Math.abs(dist(a.tip, p.c) - p.r) - Math.abs(dist(a.tip, q.c) - q.r))[0] || corner(a); if (!e || dist(far, a.tip) < 2 * a.l) continue;
      const z = shoulder(g, far); if (!z) continue; const { s, m, mark } = z; g.l.push(s); out.push({ k: 'rad', c: e, end: m, t1: g.lo, t2: g.hi, sure: true, weak: false, leader: true, mark, heads: [a], g }); g.hit = true; }
    for (let i = out.length - 1; i >= 0; i--) if (!out[i].row && !out[i].sure) out.splice(i, 1);
    /* the heads are too small to be seen: a thin line from one extension line to the next with figures at its middle. This stays doubtful */
    if (two) {
      /* figures that run into each other or touch the line were not taken for letters: then the ink beside the middle of the line tells */
      const figures = (g, a, b) => { const m = (a + b) / 2, half = Math.min(1.2 * usual, 0.35 * (b - a)), all = [1, -1].map((e) => { const v = (p, q) => filled(g, p, q, W, 1.4 * usual, e), far = [[a + 2 * W, m - 3.2 * usual], [m + 3.2 * usual, b - 2 * W]].filter(([p, q]) => q - p > usual).map(([p, q]) => v(p, q)); return { e, mid: v(m - half, m + half), far: far.length ? Math.min(...far) : 0 }; }), o = all.sort((p, q) => q.mid - p.mid)[0]; return o.mid > 0.12 && o.mid > 1.8 * o.far ? { side: o.e } : null; };
      /* a cell of a table is closed by a thin line as long as this one */
      const cell = (g, c, d) => L.some((e) => { if (g.l.includes(e) || !thin(e) || Math.abs(dot(dir(e), g.u)) < 0.985) return false; const p = Math.min(g.t(e.a), g.t(e.b)), q = Math.max(g.t(e.a), g.t(e.b)); return p < c.t + 2 * W && q > d.t - 2 * W && g.off(e.a) > 2 * W && g.off(e.a) < 5 * usual && [c, d].every((z) => { const m = P(g.q.x + g.u.x * z.t, g.q.y + g.u.y * z.t), o = x2(P(e.a.x - m.x, e.a.y - m.y), g.u), x = P(m.x + g.u.y * o, m.y - g.u.x * o), v = dir(z.e), k = (x.x - z.e.a.x) * v.x + (x.y - z.e.a.y) * v.y; return k > -2 * W && k < z.l + 2 * W; }); });
      const found = []; for (const g of groups) {
        if (g.hit) continue; const c = g.cuts.filter((q) => q.e && q.square && thin(q.e) && q.l > 1.2 * usual && Math.min(q.k, q.l - q.k) < Math.max(8 * W, 0.9 * usual)).sort((p, q) => p.t - q.t);
        for (let i = 0; i + 1 < c.length; i++) { const p = c[i], q = c[i + 1], z = q.t - p.t; if (z < 2 * usual || cell(g, p, q)) continue; let r = g.row(p.t, q.t, false); if (r && Math.abs(g.t(r.m) - (p.t + q.t) / 2) > Math.max(0.2 * z, 0.5 * r.size)) r = null; const f = r ? null : figures(g, p.t, q.t); if (!r && (!f || z < 4 * usual)) continue; const d = { k: 'line', t1: p.t, t2: q.t, e1: p, e2: q, outside: false, sure: false, weak: true, row: r, side: f && f.side, g }; found.push(d); }
      }
      /* what is an extension line of one dimension is not the dimension line of another */
      const own = new Set(), ext = new Set(), note = (d) => { for (const e of d.g.l) own.add(e); for (const c of [d.e1, d.e2]) if (c && c.e) ext.add(c.e); }; for (const d of out) if (d.k === 'line') note(d);
      for (const d of found.sort((p, q) => (q.row ? 1 : 0) - (p.row ? 1 : 0) || (q.t2 - q.t1) - (p.t2 - p.t1))) { if (d.g.l.some((e) => ext.has(e)) || own.has(d.e1.e) || own.has(d.e2.e) || (d.row && d.row.dim)) continue; if (d.row) d.row.dim = d; note(d); out.push(d); }
    }
    /* the extension lines: thin, ending a little beyond their dimension line. Where the other end is, there the dimension begins */
    const onPart = (p) => L.some((e) => { if (thin(e)) return false; const u = dir(e), t = (p.x - e.a.x) * u.x + (p.y - e.a.y) * u.y; return t > -2 * W && t < long(e) + 2 * W && Math.abs((p.x - e.a.x) * u.y - (p.y - e.a.y) * u.x) < 2 * W; });
    const ends2 = new Map(); for (const d of out) if (d.k === 'line') for (const c of [d.e1, d.e2]) if (c && two && thin(c.e) && !c.e.dash) { const over = Math.min(c.k, c.l - c.k); if (over < Math.max(8 * W, 0.9 * usual) && !onPart(c.k < c.l - c.k ? c.e.a : c.e.b)) { const from = c.k < c.l - c.k ? 'b' : 'a', old = ends2.get(c.e); if (!old) ends2.set(c.e, from); else if (old !== from) ends2.set(c.e, 'both'); } }
    for (const d of out) { const g = d.g; g.from = Math.min(g.from === undefined ? Infinity : g.from, d.t1); g.to = Math.max(g.to === undefined ? -Infinity : g.to, d.t2); }
    for (const d of out) {
      const g = d.g; d.p = at(g, d.t1); d.q = at(g, d.t2); d.u = g.u; d.doubt = !!d.weak || (!d.row && !d.side && !d.sure) || (d.k === 'line' && !d.sure && (d.outside || d.t2 - d.t1 < 4 * usual)); d.lines = g.l.filter((e) => { const p = Math.min(g.t(e.a), g.t(e.b)), q = Math.max(g.t(e.a), g.t(e.b)); return p > g.from - 3 * usual && q < g.to + 3 * usual; });
      /* the place of its figures: what was traced there goes when the dimension takes its place */
      if (d.row || d.side) { const across = Math.abs(g.u.x) > 0.5, m = d.row ? g.t(d.row.m) : (d.t1 + d.t2) / 2, j = d.row ? x2(g.u, P(d.row.m.x - g.q.x, d.row.m.y - g.q.y)) : 0.8 * usual * d.side, a = d.row ? (across ? d.row.w : d.row.h) / 2 + 0.3 * usual : Math.min(2.2 * usual, 0.45 * (d.t2 - d.t1)), b = d.row ? (across ? d.row.h : d.row.w) / 2 + 0.3 * usual : 0.9 * usual; d.holds = (q) => Math.abs(g.t(q) - m) < a && Math.abs(x2(g.u, P(q.x - g.q.x, q.y - g.q.y)) - j) < b; }
     
      if (d.k === 'line') { const from = (c, p) => { const w = c && ends2.get(c.e); if (!w || w === 'both') return p; d.lines.push(c.e); return c.e[w]; }; d.a = from(d.e1, d.p); d.b = from(d.e2, d.q); } d.sign = d.k === 'line' && !!d.row && slashed(B, d.row.t, Math.abs(g.u.x) < 0.3);
    }
    if (F0) { const known = R.known || (R.known = new Map()); for (const d of out) { const m = d.end || (d.row ? d.row.m : at(d.g, (d.t1 + d.t2) / 2)), key = [d.k, m.x / (2 * W), m.y / (2 * W), d.k === 'line' ? (d.t2 - d.t1) / (3 * W) : d.c.r / W].map((v) => (typeof v === 'number' ? Math.round(v) : v)).join(); if (!known.has(key)) known.set(key, numbers(d, list, T, R, I, usual)); d.read = known.get(key); } }
    /* without a number behind an R the leader belongs to a note */
    for (let i = out.length - 1; i >= 0; i--) if (out[i].leader && !(out[i].read && out[i].read.sign === 'R')) out.splice(i, 1);
    return { list: out, size: usual };
  }
  /* the number that is written at a dimension: the letters are laid level, the lines beside them wiped out, then read */
  function numbers(d, list, T, R, I, usual) {
    const { W } = R, g = d.g, up = P(0, -1), ways = Math.abs(g.u.x) < 0.02 ? [up, P(1, 0)] : [g.u.x < 0 ? P(-g.u.x, -g.u.y) : g.u, ...(Math.abs(g.u.y) > 0.02 ? [P(1, 0)] : [])], spots = [];
    if (d.mark) spots.push({ m: d.mark.m, w: d.mark.w, h: d.mark.h, size: d.mark.tall, on: true });
    else if (d.end) { const l = T.filter((r) => !r.dim).map((r) => ({ r, e: Math.max(0, Math.abs(r.m.x - d.end.x) - r.w / 2) + Math.max(0, Math.abs(r.m.y - d.end.y) - r.h / 2) })).sort((p, q) => p.e - q.e)[0]; if (l && l.e < 2.5 * usual) spots.push({ m: l.r.m, w: l.r.w, h: l.r.h, size: l.r.size, on: true }); }
    else { if (d.row) spots.push({ m: d.row.m, w: d.row.w, h: d.row.h, size: Math.max(0.7 * usual, Math.min(1.5 * usual, d.row.size)), on: true }); if (d.k === 'line') spots.push({ m: at2(g, (d.t1 + d.t2) / 2), z: Math.min(9 * usual, Math.max(3 * usual, d.t2 - d.t1 - 2 * W)), size: usual }); }
    /* long lines and circles are no letters; what was traced across the figures themselves is none */
    const bars = list.filter((s) => (s.k === 'line' ? long(s) > 5 * usual || (long(s) > 1.8 * usual && (s.way === 'h' || s.way === 'v')) : s.r * s.sweep > 5 * usual && s.r > 1.5 * usual)); let best = null;
    for (const o of spots) { for (const u of d.end ? [P(1, 0)] : ways) {
      const tall = Math.abs(u.x) < 0.5, a = o.on ? (tall ? o.h : o.w) / 2 + 3 * o.size : o.z / 2, b = o.on ? (tall ? o.w : o.h) / 2 + 0.5 * o.size : 2.3 * o.size, step = o.size / 26, w = Math.min(1200, Math.ceil(2 * a / step)), h = Math.min(260, Math.ceil(2 * b / step)), n = P(-u.y, u.x), v = new Float32Array(w * h), reach = Math.hypot(a, b), by = bars.filter((s) => (s.k === 'line' ? away(s, o.m) : Math.abs(dist(o.m, s.c) - s.r)) < reach);
      /* a line that runs level or upright here has the same ink all along: just that is taken away, so that figures standing on it stay whole */
      const inside = (q) => { const X = q.x - o.m.x, Y = q.y - o.m.y; return P((X * u.x + Y * u.y) / step + w / 2, (X * n.x + Y * n.y) / step + h / 2); }, level = [], other = []; for (const s of by) { if (s.k !== 'line') { other.push(s); continue; } const p = inside(s.a), q = inside(s.b); if (Math.abs(p.y - q.y) < 0.02 * Math.abs(p.x - q.x)) level.push({ s, at: (p.y + q.y) / 2, from: Math.min(p.x, q.x), to: Math.max(p.x, q.x), flat: true }); else if (Math.abs(p.x - q.x) < 0.02 * Math.abs(p.y - q.y)) level.push({ s, at: (p.x + q.x) / 2, from: Math.min(p.y, q.y), to: Math.max(p.y, q.y) }); else other.push(s); }
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (x - w / 2) * step, j = (y - h / 2) * step, q = P(o.m.x + u.x * i + n.x * j, o.m.y + u.y * i + n.y * j); if (!other.some((s) => (s.k === 'line' ? away(s, q) : Math.abs(dist(q, s.c) - s.r)) < 0.5 * s.width + 0.4 * W)) v[y * w + x] = sample(I, q.x, q.y); }
      /* where figures touch the dimension line it was not traced, but it goes on under them: seen from its ink in the gap */
      { const l = level.filter((e) => g.l.includes(e.s)).sort((p, q) => p.from - q.from); for (let i = 0; i + 1 < l.length; i++) { const p = l[i], q = l[i + 1]; if (q.from <= p.to || p.flat !== q.flat) continue; const ink = (e1, e2) => { const t = []; for (let k = Math.max(0, Math.ceil(e1)); k < Math.min(p.flat ? w : h, e2); k++) { const y = Math.round((p.at + q.at) / 2); if (y >= 0 && y < (p.flat ? h : w)) t.push(v[p.flat ? y * w + k : k * w + y]); } return t.sort((e, f) => e - f); }, gap = ink(p.to, q.from), line = ink(p.from, p.to); if (!gap.length || (line.length && gap[Math.floor(0.12 * gap.length)] > 0.5 * line[line.length >> 1])) { q.from = p.from; q.at = (p.at + q.at) / 2; l[i] = null; level.splice(level.indexOf(p), 1); } } }
      for (const l of level) { const N = l.flat ? w : h, M = l.flat ? h : w, reach2 = (0.5 * l.s.width + 1.1 * W) / step, a1 = Math.max(0, Math.ceil(l.from)), a2 = Math.min(N - 1, Math.floor(l.to)); if (a2 - a1 < 8) continue; for (let k = Math.max(0, Math.floor(l.at - reach2)); k <= Math.min(M - 1, Math.ceil(l.at + reach2)); k++) { const t = []; for (let i = a1; i <= a2; i++) t.push(v[l.flat ? k * w + i : i * w + k]); t.sort((p, q) => p - q); const m = t[Math.floor(0.4 * t.length)] * 1.12 + 0.01, e1 = Math.max(0, Math.floor(l.from - 0.6 * W / step)), e2 = Math.min(N - 1, Math.ceil(l.to + 0.6 * W / step)); for (let i = e1; i <= e2; i++) { const c = l.flat ? k * w + i : i * w + k; v[c] = Math.max(0, v[c] - m); } } }
      const r = F0.read(v, w, h, 26, h / 2, !!o.on); if (r) r.good -= (u === ways[0] || d.end ? 0 : 0.35) + (r.read.length < 2 ? 0.15 : 0); if (r && (!best || r.good > best.good)) best = r; if (r && r.sure) break;
    } if (best && best.p > 0.5) break; }
    return best;
  }
  const at2 = (g, t) => P(g.q.x + g.u.x * t, g.q.y + g.u.y * t), away = (s, q) => { const dx = s.b.x - s.a.x, dy = s.b.y - s.a.y, t = Math.max(0, Math.min(1, ((q.x - s.a.x) * dx + (q.y - s.a.y) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(q.x - s.a.x - dx * t, q.y - s.a.y - dy * t); };
  /* does the row of figures begin with a crossed ring, the sign of a diameter? Its two openings lie to the left above and to the right below the bar */
  function slashed(B, row, upright) {
    const b = row.ids.map((k) => B.list[k]).filter((o) => o && Math.max(o.x2 - o.x1, o.y2 - o.y1) > 0.6 * row.size).sort((p, q) => (upright ? q.y1 - p.y1 : p.x1 - q.x1))[0]; if (!b) return false; const w = b.x2 - b.x1 + 3, h = b.y2 - b.y1 + 3, w0 = B.w, m = new Int32Array(w * h), on = (x, y) => x > 0 && y > 0 && x < w - 1 && y < h - 1 && B.id[(b.y1 + y - 1) * w0 + b.x1 + x - 1] === b.k, holes = [];
    for (let i = 0, k = 0; i < m.length; i++) { if (m[i] || on(i % w, Math.floor(i / w))) continue; const st = [i], o = { n: 0, x: 0, y: 0 }; m[i] = ++k; while (st.length) { const j = st.pop(), x = j % w, y = (j - x) / w; o.n++; o.x += x; o.y += y; for (const [X, Y] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) { const z = Y * w + X; if (X >= 0 && Y >= 0 && X < w && Y < h && !m[z] && !on(X, Y)) { m[z] = k; st.push(z); } } } if (k > 1 && o.n > 0.01 * w * h) holes.push({ n: o.n, x: o.x / o.n, y: o.y / o.n }); }
    if (holes.length !== 2) return false; const [p, q] = holes.map((e) => (upright ? { x: h - e.y, y: e.x } : e)).sort((e, f) => e.y - f.y), z = Math.max(w, h); return Math.min(holes[0].n, holes[1].n) > 0.35 * Math.max(holes[0].n, holes[1].n) && q.x - p.x > 0.08 * z && q.y - p.y > 0.03 * z;
  }
  /* length of a dimension in points; the size its number says, in the same sense (a radius for a radius) */
  const span2 = (d) => (d.k === 'line' ? dist(d.p, d.q) : (d.k === 'dia' ? 2 : 1) * (d.r !== undefined ? d.r : d.c.r)), told = (d) => { const r = d.read; if (!r || !(r.value > 0) || r.sign === 'M') return []; const f = d.k === 'dia' && r.sign === 'R' ? 2 : d.k === 'rad' && r.sign === 'Ø' ? 0.5 : 1; return [{ v: r.value * f, w: (r.sure ? 1 : 0.2 + 0.7 * r.p) * (r.dirty ? 0.4 : 1), first: true }, ...r.others.map((o) => ({ v: o.value * f, w: Math.min(0.5, o.p) * (0.2 + 0.7 * r.p) }))]; };
  /* how far a length in a picture can be from the size that is written there: the picture, and what the paper did */
  const give = (l, px) => (1.4 * px + 0.004 * l) / l;
  /* one point of the picture is k long: the k with which most numbers agree with their dimension lines. px: length of a point of the picture in D */
  function agree(D, px = 1) {
    const E = D.map((d) => ({ d, l: span2(d), say: told(d) })).filter((e) => e.say.length && e.l > 4 * px), all = E.reduce((n, e) => n + e.say[0].w, 0), tries = []; for (const e of E) for (const s of e.say) if (s.w > 0.12) tries.push({ k: s.v / e.l, g: give(e.l, px) });
    const vote = (k, g) => { const on = []; let w = 0; for (const e of E) { const s = e.say.find((q) => Math.abs(q.v / (e.l * k) - 1) < give(e.l, px) + 0.5 * g); if (s) { on.push({ e, s }); w += s.w; } } return { k, on, w }; }, L = tries.map((t) => vote(t.k, t.g)).sort((p, q) => q.w - p.w); if (!L.length) return null;
    let b = L[0]; const sizes = (v) => new Set(v.on.map((o) => o.s.v.toPrecision(4))).size, next = L.find((v) => Math.abs(v.k / b.k - 1) > 0.04); for (let i = 0; i < 3; i++) { let a = 0, c = 0; for (const { e, s } of b.on) { a += s.w * s.v * e.l; c += s.w * e.l * e.l; } const n = vote(a / c, 0); if (n.on.length < b.on.length) break; b = { ...n, k: a / c }; }
    const n = b.on.length, enough = (n > 2 && sizes(b) > 1) || (n === 2 && E.length === 2 && sizes(b) === 2 && b.on.every((o) => o.e.d.read.sure)); if (!enough || b.w < 0.5 * all || (next && next.w > 0.75 * b.w)) return null; return { k: b.k, n, of: E.length, share: b.w / all, good: b.w > 0.6 * all };
  }
  /* what a number says about the size k * length: the same (perhaps with a figure that was hard to read), another one, or nothing: what is far off
   * or stands between signs that are no figures was read wrongly */
  function says(d, k, px = 1) { const l = told(d), z = span2(d) * k; if (!l.length) return null; const s = l.find((q) => Math.abs(q.v / z - 1) < give(span2(d), px)); return s && (s.first || s.w > 0.08) ? { same: true, v: s.v, first: !!s.first } : (d.read.dirty && !(d.sign && !d.read.after)) || d.read.p < 0.6 || l[0].v > 2.5 * z || l[0].v < 0.4 * z ? null : { same: false, v: l[0].v, sure: d.read.sure }; }
  /* lines and circles moved to the numbers that agree with them: at most about a point, but then the sizes are those of the drawing */
  function toNumbers(on, F, o) {
    const tol = Math.max(1.6 * o.sigma, 0.35 * o.W); for (const ax of ['x', 'y']) {
      const V = on.filter((s) => s.way === (ax === 'x' ? 'v' : 'h')), C = F.filter((s) => s.sweep > 1.5), val = [...V.map((s) => s.a[ax]), ...C.map((s) => s.c[ax])].sort((p, q) => p - q), N = []; for (const v of val) { const l = N[N.length - 1]; if (l && v - l.hi < 0.5 * tol && v - l.lo < tol) { l.hi = v; l.l.push(v); } else N.push({ lo: v, hi: v, l: [v], e: [] }); } for (const n of N) n.v = median(n.l); const near = (v) => { let b = null; for (const n of N) if (Math.abs(n.v - v) < tol && (!b || Math.abs(n.v - v) < Math.abs(b.v - v))) b = n; return b; };
      const mids = V.filter((s) => s.dash === 'center').map((s) => s.a[ax]).concat(C.map((s) => s.c[ax])); for (const z of o.sizes) { if (z.ax !== ax) continue; const a = near(z.a), b = near(z.b); if (!a || !b || a === b) continue; const m = (a.v + b.v) / 2, c = mids.some((v) => Math.abs(v - m) < 0.6 * tol) ? near(m) : null, l = z.l * Math.sign(b.v - a.v); if (c && c !== a && c !== b) { a.e.push({ n: c, l: l / 2 }); c.e.push({ n: a, l: -l / 2 }, { n: b, l: l / 2 }); b.e.push({ n: c, l: -l / 2 }); } else { a.e.push({ n: b, l }); b.e.push({ n: a, l: -l }); } }
      for (const r of [...N].sort((p, q) => q.e.length - p.e.length)) { if (r.to !== undefined || !r.e.length) continue; const l = [r]; r.to = r.v; for (let i = 0; i < l.length; i++) for (const { n, l: z } of l[i].e) if (n.to === undefined && Math.abs(l[i].to + z - n.v) < 2.5 * tol) { n.to = l[i].to + z; l.push(n); } const d = median(l.map((n) => n.v - n.to)); for (const n of l) n.to += d; }
      const to = (v) => { const n = N.find((q) => v >= q.lo - 1e-9 && v <= q.hi + 1e-9); return n && n.to !== undefined ? n.to : v; }; for (const s of V) s.a[ax] = s.b[ax] = to(s.a[ax]); for (const s of C) s.c = ax === 'x' ? P(to(s.c.x), s.c.y) : P(s.c.x, to(s.c.y));
    }
    for (const z of o.sizes) if (z.r) for (const s of F) if (s.sweep > TAU - 1e-6 && Math.abs(s.r - z.r) < 0.35 * tol) s.r = z.l; for (const s of F) ends(s);
  }
  /* order, joints and the check. opt.scale: real size of a point of the picture, opt.step: round the sizes to it */
  function finish(R, opt = {}) {
    if (opt.numbers && opt.scale > 0) {
      /* first measured, then compared; what agrees is made exactly as written */
      const F = finish(R, { ...opt, numbers: false }), k = opt.scale / R.S, sizes = [], was = []; for (const d of F.dims) { const s = says(d, k, R.S); if (!s) continue; was.push({ d, s, z: span2(d) * k }); if (opt.numbers === 'compare' || !s.same || !s.first) continue; if (d.k === 'line') { const ax = Math.abs(d.u.x) > 0.9999 ? 'x' : Math.abs(d.u.y) > 0.9999 ? 'y' : ''; if (ax) sizes.push({ d, ax, a: d.p[ax], b: d.q[ax], l: s.v / k }); } else if (d.k === 'dia') sizes.push({ d, r: d.c.r, l: s.v / k / 2 }); }
      /* setting lines to their numbers must not lose a dimension: a size that does is left as it was traced */
      const mid = (d) => (d.k === 'line' ? P((d.p.x + d.q.x) / 2, (d.p.y + d.q.y) / 2) : d.c.c), lost = (g) => F.dims.filter((d) => d.read && !g.dims.some((e) => e.k === d.k && dist(mid(e), mid(d)) < 6 * R.W && Math.abs(span2(e) - span2(d)) < 12 * R.W)); let G = F, left = sizes;
      for (let i = 0; i < 3 && left.length; i++) { const g = finish(R, { ...opt, numbers: false, sizes: left }), out = lost(g); if (!out.length) { G = g; break; } const next = left.filter((e) => !out.includes(e.d)); if (next.length === left.length) break; left = next; }
      for (const d of G.dims) { const m = mid(d), w = was.find((e) => e.d.k === d.k && (e.d.read === d.read || (e.d.read && d.read && e.d.read.value === d.read.value)) && dist(mid(e.d), m) < 6 * R.W); if (w) { d.said = w.s; d.was = w.z; if (w.s.same) d.doubt = d.doubt && !w.s.first; else if (w.s.sure || (d.read.clean && d.read.p >= 0.75)) { d.off = !d.doubt; d.doubt = true; } } } return G;
    }
    const w = -R.tilt, c = Math.cos(w), sn = Math.sin(w), I = { ...R.I, c: Math.cos(R.tilt), s: Math.sin(R.tilt) }, o = { ...R.o, I, ...((opt.step > 0 || opt.step === 'auto') && opt.scale > 0 ? rounding(opt.scale / R.S, opt.step, R.side ? { ...R.o, sigma: 1.7 * R.o.sigma } : R.o) : {}), ...(opt.sizes ? { sizes: opt.sizes } : {}) }, list = byWeight(tidy(turnAll(R.list, w).map((s) => { for (const k of ['mate', 'held', 'ta', 'way', 'fixed', 'gone']) delete s[k]; return s; }), o), o, I, (a) => turned(a.tip, c, sn)), chk = compare(R, list), A = [];
    for (const s of list) if (s.arrow) for (const a of s.arrow) { const t = turned(a.tip, c, sn), e = dist(s.a, t) < dist(s.b, t) ? 'a' : 'b', u = dir(s), g = e === 'b' ? 1 : -1; if (dist(s[e], t) > a.l) { const m = (t.x - s.a.x) * u.x + (t.y - s.a.y) * u.y, h = Math.abs((t.x - s.a.x) * u.y - (t.y - s.a.y) * u.x), k = a.u.x * c - a.u.y * sn, j = a.u.x * sn + a.u.y * c, w2 = u.x * k + u.y * j; if (s.k === 'line' && h < R.W && m > 0 && m < long(s)) A.push({ tip: P(s.a.x + u.x * m, s.a.y + u.y * m), u: P(u.x * Math.sign(w2), u.y * Math.sign(w2)), l: a.l, wide: a.wide }); continue; } a.at = s[e]; A.push({ tip: s[e], u: P(u.x * g, u.y * g), l: a.l, wide: a.wide }); }
    sorted(list, R); for (const s of list) s.doubt = !s.dash && (s.empty > 0.12 || s.rms > 2.4 * R.o.sigma + (s.k === 'arc' ? 0.004 * s.r : 0)); const D = dimensions(list, A, R, I, (q) => turned(q, c, sn), (q) => turned(q, c, -sn)); return { list, arrows: A, dims: D.list, figure: D.size, says: agree(D.list, R.S), ...chk };
  }
  /* all of it in points of the picture, y upwards from its lower edge, straightened: ready to be drawn */
  function result(R, F) {
    const { S, h } = R, w = -R.tilt, c = Math.cos(w), sn = Math.sin(w), f = (q) => P((q.x + 0.5) / S, h - (q.y + 0.5) / S), g = (q) => f(turned(q, c, sn)), at = g(P(-0.5, h * S - 0.5)), px = 1 / S;
    return { w: R.w, h, size: 0.25, says: F.says ? { ...F.says, k: F.says.k * S } : null, two: R.o.heavy < Infinity, poor: R.poor, deblurred: !!R.deblurred, covered: F.covered, picture: { x: at.x, y: at.y, rot: R.tilt }, line: R.W * px, areas: R.areas.length, texts: R.text.rows.map((t) => { const q = [P(t.x1, t.y1), P(t.x2, t.y1), P(t.x2, t.y2), P(t.x1, t.y2)].map(g); return { x1: Math.min(...q.map((p) => p.x)), y1: Math.min(...q.map((p) => p.y)), x2: Math.max(...q.map((p) => p.x)), y2: Math.max(...q.map((p) => p.y)) }; }),
      pieces: F.list.map((s) => ({ k: s.k, a: f(s.a), b: f(s.b), ...(s.k === 'arc' ? { c: f(s.c), r: s.r * px, sweep: s.sweep > TAU - 1e-6 ? TAU : -s.sweep } : {}), role: s.role, doubt: s.doubt, dashLen: s.dash ? s.dashLen * px : 0, gap: s.dash ? s.gap * px : 0 })),
      arrows: F.arrows.map((a) => ({ tip: f(a.tip), u: P(a.u.x, -a.u.y), l: a.l * px, wide: a.wide * px })), glyphs: R.glyphs.map((l) => l.map(g)), figure: (F.figure || 0) * px,
      dims: F.dims.map((d) => { const inside = (l) => d.holds && l.every(d.holds), raw = (q) => turned(q, c, sn); return { k: d.k, ...(d.k === 'line' ? { a: f(d.a), b: f(d.b), p: f(d.p), q: f(d.q), sign: d.sign } : { c: f(d.c.c), r: d.c.r * px, a: f(d.c.a), b: f(d.c.b), end: d.end ? f(d.end) : null, u: P(d.u.x, -d.u.y) }), doubt: d.doubt, off: !!d.off, read: d.read || null, said: d.said || null, was: d.was || 0, outside: !!d.outside, text: d.row ? f(d.row.m) : null, pieces: [...(d.end ? [] : d.lines).map((e) => F.list.indexOf(e)), ...F.list.map((_, i) => i).filter((i) => { const e = F.list[i]; return !d.lines.includes(e) && (e.k === 'line' ? long(e) : e.r * e.sweep) < 1.6 * F.figure && inside([e.a, e.b]); })], arrows: (d.heads || []).map((e) => F.arrows.indexOf(e)), glyphs: R.glyphs.map((_, i) => i).filter((i) => (d.row && d.row.t.ids.includes(R.owner[i])) || inside(R.glyphs[i].map(raw))), missed: F.missed.map((_, i) => i).filter((i) => { const m = F.missed[i]; return inside([P(m.x1, m.y1), P(m.x2, m.y2)].map(raw)); }), h: d.row ? d.row.size * px : 0 }; }), missed: F.missed.map((m) => [P(m.x1, m.y1), P(m.x2, m.y1), P(m.x2, m.y2), P(m.x1, m.y2)].map(g)) };
  }
  /* picture in, drawing out. A photograph taken from the side is set straight first */
  function* run(pic, opt = {}) {
    let R = yield* trace(pic, opt), flat = null; if (opt.photo !== false) { const H = sideways(R); yield 'photo'; if (H) { const q = Object.assign(flatten(pic, H), { side: H.bend > 0.0025, squeezed: H.k }); yield 'photo'; const T = yield* trace(q, opt); R = T; R.side = q.side; flat = q; } } yield 'joints'; return { R, flat, out: result(R, finish(R, opt)) };
  }

  /* pieces in points of the picture, y upwards */
  function back(R, list) { const { S, h } = R, H = h, f = (q) => P((q.x + 0.5) / S, H - (q.y + 0.5) / S), more = (s) => ({ width: s.width / S, rms: s.rms / S, heavy: s.mass > R.o.heavy, dash: s.dash, role: s.role, gap: s.gap && s.gap / S, dashLen: s.dashLen && s.dashLen / S }); return list.map((s) => (s.k === 'line' ? { k: 'line', a: f(s.a), b: f(s.b), ...more(s) } : { k: 'arc', a: f(s.a), b: f(s.b), c: f(s.c), r: s.r / S, sweep: -s.sweep, ...more(s) })); }
  return { ink, calm, grain, finer, black, usual, thin, paths, across, refine, lineFit, circleFit, split, piece, merge, trace, sideways, flatten, strokes, dimensions, agree, says, finish, result, run, back, sample, tilt, turnAll };
})();
if (typeof window !== 'undefined') window.Tracer = Tracer;
if (typeof module !== 'undefined') module.exports = Tracer;
/* on its own thread, so that the window goes on working: { pic, opt } traces, { again: opt } orders the same trace anew for another scale */
if (typeof window === 'undefined' && typeof importScripts === 'function') { let last = null; self.onmessage = (ev) => { const m = ev.data; try { if (m.again) { self.postMessage({ out: Tracer.result(last, Tracer.finish(last, m.again)) }); return; } const g = Tracer.run(m.pic, m.opt); for (;;) { const q = g.next(); if (!q.done) { self.postMessage({ at: q.value }); continue; } last = q.value.R; self.postMessage({ out: q.value.out, flat: q.value.flat }); return; } } catch (e) { self.postMessage({ error: String((e && e.message) || e) }); } }; }
