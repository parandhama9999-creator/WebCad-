// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Reads a fastener from its 3D solid: axis, outline, hexagon, flange, cone, recess, bore, shank with its steps, points.
 *   - the closed triangle mesh of the solid is cut across its axis, just above and just below every level where something begins or ends
 *   - every cut is named: round, polygon with its width across flats, twelve-point, wavy (serrations, lobes, a modelled thread) or other
 *   - the named cuts are added up again; how much of the real volume and of the cuts they explain is told, nothing is guessed in silence
 * Pure, millimetres (webcad/tests/part-reader.test.js). */
'use strict';

const PartReader = (() => {
  const TAU = 2 * Math.PI, r3 = (v) => +v.toFixed(3), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };

  /* corners at the same place become one; triangles without area go */
  function weld(mesh) {
    const v = mesh.v, n = v.length / 3; let big = 0; for (let i = 0; i < v.length; i++) big = Math.max(big, Math.abs(v[i])); const q = 1 / Math.max(1e-9, big * 2e-7), at = new Map(), to = new Int32Array(n), P = [];
    for (let i = 0; i < n; i++) { const p = [v[3 * i], v[3 * i + 1], v[3 * i + 2]], k = p.map((x) => Math.round(x * q)).join(); let j = at.get(k); if (j === undefined) { j = P.length; at.set(k, j); P.push(p); } to[i] = j; }
    const T = []; for (let i = 0; i < mesh.t.length; i += 3) { const a = to[mesh.t[i]], b = to[mesh.t[i + 1]], c = to[mesh.t[i + 2]]; if (a !== b && b !== c && a !== c) T.push([a, b, c]); } return { P, T };
  }
  function mass({ P, T }) {      // volume, centre, second moments
    let V = 0; const c = [0, 0, 0], M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; for (const [i, j, k] of T) { const a = P[i], b = P[j], d = P[k], v = dot(a, cross(b, d)) / 6; V += v; for (let x = 0; x < 3; x++) { c[x] += (v * (a[x] + b[x] + d[x])) / 4; for (let y = 0; y < 3; y++) M[x][y] += (v * ((a[x] + b[x] + d[x]) * (a[y] + b[y] + d[y]) + a[x] * a[y] + b[x] * b[y] + d[x] * d[y])) / 20; } }
    const o = c.map((x) => x / V); return { V, o, M: M.map((r, x) => r.map((q, y) => q / V - o[x] * o[y])) };
  }
  function mainAxes(M) {      // Jacobi
    const A = M.map((r) => r.slice()), E = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]; for (let n = 0; n < 60; n++) { let p = 0, q = 1; for (const [a, b] of [[0, 2], [1, 2]]) if (Math.abs(A[a][b]) > Math.abs(A[p][q])) { p = a; q = b; } if (Math.abs(A[p][q]) < 1e-14 * (Math.abs(A[0][0]) + Math.abs(A[1][1]) + Math.abs(A[2][2]))) break;
      const f = 0.5 * Math.atan2(2 * A[p][q], A[q][q] - A[p][p]), c = Math.cos(f), s = Math.sin(f); for (let k = 0; k < 3; k++) { const x = A[k][p], y = A[k][q]; A[k][p] = c * x - s * y; A[k][q] = s * x + c * y; } for (let k = 0; k < 3; k++) { const x = A[p][k], y = A[q][k]; A[p][k] = c * x - s * y; A[q][k] = s * x + c * y; } for (let k = 0; k < 3; k++) { const x = E[k][p], y = E[k][q]; E[k][p] = c * x - s * y; E[k][q] = s * x + c * y; } }
    return [0, 1, 2].map((k) => unit([E[0][k], E[1][k], E[2][k]]));
  }

  /* the solid seen along an axis; cut(h) gives the closed outlines at the height h */
  function along({ P, T }, w) {
    const u = unit(cross(Math.abs(w[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0], w)), v = cross(w, u), Q = P.map((p) => [dot(p, u), dot(p, v), dot(p, w)]), lo = T.map((t) => Math.min(Q[t[0]][2], Q[t[1]][2], Q[t[2]][2])), hi = T.map((t) => Math.max(Q[t[0]][2], Q[t[1]][2], Q[t[2]][2]));
    let z0 = Infinity, z1 = -Infinity; for (const q of Q) { z0 = Math.min(z0, q[2]); z1 = Math.max(z1, q[2]); }
    /* triangles by height, so that a cut only looks at those near it */
    const N = 256, box = Array.from({ length: N }, () => []), at = (z) => Math.max(0, Math.min(N - 1, Math.floor(((z - z0) / (z1 - z0 || 1)) * N))); T.forEach((t, i) => { for (let k = at(lo[i]), e = at(hi[i]); k <= e; k++) box[k].push(i); });
    const cut = (h) => {
      const next = new Map(), pt = new Map(), key = (a, b) => (a < b ? a * 1e7 + b : b * 1e7 + a), on = (a, b) => { const k = key(a, b); if (!pt.has(k)) { const p = Q[a], q = Q[b], t = (h - p[2]) / (q[2] - p[2]); pt.set(k, [p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]); } return k; };
      for (const i of box[at(h)]) { if (!(lo[i] < h && hi[i] > h)) continue; const t = T[i]; let from = -1, to = -1; for (let e = 0; e < 3; e++) { const a = t[e], b = t[(e + 1) % 3], up = Q[a][2] < h, dn = Q[b][2] < h; if (up && !dn) from = on(a, b); else if (!up && dn) to = on(a, b); } if (from >= 0 && to >= 0) next.set(to, from); }
      const loops = []; while (next.size) { const [s] = next.keys(), l = []; let k = s; while (next.has(k)) { l.push(pt.get(k)); const n = next.get(k); next.delete(k); k = n; } if (k === s && l.length > 2) loops.push(l); else loops.broken = true; } return loops;
    };
    return { Q, z0, z1, cut, u, v, w };
  }
  const area = (l) => { let s = 0; for (let i = 0; i < l.length; i++) { const a = l[i], b = l[(i + 1) % l.length]; s += a[0] * b[1] - a[1] * b[0]; } return s / 2; };
  const middle = (l) => { let s = 0, x = 0, y = 0; for (let i = 0; i < l.length; i++) { const a = l[i], b = l[(i + 1) % l.length], c = a[0] * b[1] - a[1] * b[0]; s += c; x += (a[0] + b[0]) * c; y += (a[1] + b[1]) * c; } return [x / (3 * s), y / (3 * s)]; };

  /* how far from round and from one straight axis the outlines are: 0 for a turned part, about 0.05 for a hexagon */
  function roundness(S) {
    let W = 0, bad = 0; const c = []; for (let i = 0; i < 11; i++) { const L = S.cut(S.z0 + ((S.z1 - S.z0) * (i + 0.5137)) / 11); if (!L.length) { bad += 1; W += 1; continue; } const l = L.reduce((m, q) => (Math.abs(area(q)) > Math.abs(area(m)) ? q : m)), a = Math.abs(area(l)), m = middle(l), R = Math.sqrt(a / Math.PI); let s = 0, len = 0; for (let k = 0; k < l.length; k++) { const p = l[k], q = l[(k + 1) % l.length], d = Math.hypot(q[0] - p[0], q[1] - p[1]), r = Math.hypot((p[0] + q[0]) / 2 - m[0], (p[1] + q[1]) / 2 - m[1]); s += d * (r / R - 1) ** 2; len += d; } W += a; bad += a * Math.sqrt(s / len); c.push([m, a, a / (s / len + 1e-6)]); }
    if (!c.length) return Infinity; const A = c.reduce((s, q) => s + q[2], 0), mx = c.reduce((s, q) => s + q[0][0] * q[2], 0) / A, my = c.reduce((s, q) => s + q[0][1] * q[2], 0) / A;      // the round cuts say where the axis is, a thread swings round it
    bad += c.reduce((s, [m, a]) => s + a * Math.hypot(m[0] - mx, m[1] - my) / Math.sqrt(a / Math.PI), 0); S.mid = [mx, my]; return bad / W;
  }
  function findAxis(B) {
    const m = mass(B), tried = [[0, 0, 1], [1, 0, 0], [0, 1, 0]].map((w) => { const S = along(B, w); return { S, off: roundness(S) }; }); let best = tried.reduce((a, b) => (b.off < a.off - 1e-6 ? b : a));
    if (best.off > 0.02) for (const w of mainAxes(m.M)) { const S = along(B, w), off = roundness(S); if (off < best.off * 0.9) best = { S, off }; }
    return { ...best, volume: Math.abs(m.V) };
  }

  /* what an outline is, seen from the axis */
  function shape(loop, mid) {
    const p = loop.map((q) => [q[0] - mid[0], q[1] - mid[1]]), a = Math.abs(area(p)), c = middle(p), n = p.length, R = Math.sqrt(a / Math.PI); let rMax = 0, h = Infinity, len = 0; const side = [];
    for (let i = 0; i < n; i++) { const s = p[i], e = p[(i + 1) % n], dx = e[0] - s[0], dy = e[1] - s[1], l = Math.hypot(dx, dy); rMax = Math.max(rMax, Math.hypot(...s)); if (l < 1e-9) continue; const t = Math.max(0, Math.min(1, -(s[0] * dx + s[1] * dy) / (l * l))); h = Math.min(h, Math.hypot(s[0] + t * dx, s[1] + t * dy)); len += l; const d = Math.abs(s[0] * dy - s[1] * dx) / l; side.push({ l, d, ang: Math.atan2((s[0] * dy - s[1] * dx) < 0 ? dx : -dx, (s[0] * dy - s[1] * dx) < 0 ? -dy : dy) }); }
    const out = { area: a, d: 2 * rMax, off: Math.hypot(...c), at: Math.atan2(c[1], c[0]), turned: area(p) < 0 }, around = Math.abs(h) < Infinity && inside(p); out.around = around; if (!around) return { ...out, kind: 'off' };
    if (h / rMax > 0.972) return { ...out, kind: 'round', d: 2 * rMax };
    /* flats: straight pieces at the same distance from the axis, evenly turned */
    const flats = []; for (const s of side) { if (s.l < 0.01 * len / 12) continue; const f = flats.find((q) => Math.abs(q.d - s.d) < 0.004 * R && Math.abs(turn(q.ang - s.ang)) < 0.02); if (f) f.l += s.l; else flats.push({ ...s }); }
    const longest = flats.reduce((m, f) => Math.max(m, f.l), 0), same = flats.filter((f) => f.l > 0.5 * longest && f.l > 0.012 * len), k = same.length, D = same.reduce((s, f) => s + f.d * f.l, 0) / (same.reduce((s, f) => s + f.l, 0) || 1), even = k > 2 && k < 25 && same.every((f) => Math.abs(f.d - D) < 0.006 * R) && (() => { const g = same.map((f) => f.ang).sort((x, y) => x - y); return g.every((x, i) => Math.abs(turn(g[(i + 1) % k] - x - TAU / k)) < 0.03); })();
    if (even) { const corner = (2 * D) / Math.cos(Math.PI / (k === 12 && rMax > 1.08 * D ? 6 : k)); return { ...out, kind: k === 12 && rMax > 1.08 * D ? 'bihex' : 'polygon', n: k === 12 && rMax > 1.08 * D ? 6 : k, af: 2 * D, corner, d: 2 * rMax, ang: same[0].ang, sharp: 2 * rMax > 0.985 * corner }; }
    /* waves: the same outline comes back n times on the way round */
    const ray = Array.from({ length: 720 }, (_, i) => hit(p, (i * TAU) / 720)), avg = ray.reduce((s, x) => s + x, 0) / 720; let best = null; for (let m = 2; m <= 120; m++) { let c1 = 0, s1 = 0; for (let i = 0; i < 720; i++) { c1 += (ray[i] - avg) * Math.cos((m * i * TAU) / 720); s1 += (ray[i] - avg) * Math.sin((m * i * TAU) / 720); } const g = Math.hypot(c1, s1) / 360; if (!best || g > best.g * 1.02) best = { m, g }; }
    const step = TAU / best.m, back = ray.reduce((m, x, i) => Math.max(m, Math.abs(hit(p, (i * TAU) / 720 + step) - x)), 0); return { ...out, kind: back < 0.03 * R && best.m > 2 ? 'wavy' : 'other', n: best.m, inner: 2 * h, d: 2 * rMax };
  }
  const turn = (a) => { let x = a % TAU; if (x > Math.PI) x -= TAU; if (x < -Math.PI) x += TAU; return x; };
  const inside = (p) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > 0) !== (p[j][1] > 0) && 0 < ((p[j][0] - p[i][0]) * -p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; };
  function hit(p, a) { const c = Math.cos(a), s = Math.sin(a); let m = 0; for (let i = 0; i < p.length; i++) { const A = p[i], B = p[(i + 1) % p.length], y0 = -s * A[0] + c * A[1], y1 = -s * B[0] + c * B[1]; if ((y0 > 0) === (y1 > 0)) continue; const x = c * A[0] + s * A[1] + ((c * (B[0] - A[0]) + s * (B[1] - A[1])) * y0) / (y0 - y1); m = Math.max(m, x); } return m; }

  /* the whole solid: a list of zones from one end to the other */
  function read(mesh) {
    const B = weld(mesh); if (B.T.length < 4) throw new Error('This solid has no surface that can be read.'); const { S, off, volume } = findAxis(B), L = S.z1 - S.z0, tiny = Math.max(1e-4, L * 2e-5);
    const lv = [...new Set(S.Q.map((q) => Math.round(q[2] / tiny)))].sort((a, b) => a - b).map((k) => k * tiny); let levels = lv.filter((z, i) => !i || z - lv[i - 1] > tiny * 1.5); if (levels.length > 700) levels = Array.from({ length: 501 }, (_, i) => S.z0 + (L * i) / 500); levels[0] = S.z0; levels[levels.length - 1] = S.z1;
    /* where the axis is: the middle of the round cuts counts, not that of a cross hole */
    const zones = [], named = (h) => { const l = S.cut(h), g = l.map((q) => shape(q, S.mid)).sort((a, b) => b.area - a.area); return { real: Math.abs(l.reduce((s, q) => s + area(q), 0)), out: g[0], in: g.slice(1).filter((q) => q.around), off: g.slice(1).filter((q) => !q.around), broken: !!l.broken }; };
    for (let i = 1; i < levels.length; i++) { const a = levels[i - 1], b = levels[i], e = (b - a) * 0.02, lo = named(a + e), hi = named(b - e); if (!lo.out || !hi.out) continue; zones.push({ z0: a - S.z0, z1: b - S.z0, lo, hi }); }
    let v = 0; for (const z of zones) v += ((z.lo.real + z.hi.real + Math.sqrt(z.lo.real * z.hi.real)) / 3) * (z.z1 - z.z0);
    return { axis: S.w, across: S.u, mid: S.mid, z0: S.z0, length: L, volume, summed: v, round: off, zones };
  }

  /* the outline of the round and flat parts as steps [z0, z1, d0, d1], joined where the line goes on straight. which: 'out' or 'in' */
  const eq = (g) => 2 * Math.sqrt(g.area / Math.PI);
  function steps(zones, pick) {
    const out = []; for (const z of zones) { const a = pick(z.lo), b = pick(z.hi); if (!a || !b) { out.push(null); continue; } const kind = a.kind === b.kind ? a.kind : a.kind === 'round' ? b.kind : a.kind, k = 1 / 0.96, d = (g, m, t) => g + (m - g) * t, D = (f) => [d(f(b), f(a), 1 + (k - 1) / 2), d(f(a), f(b), 1 + (k - 1) / 2)], [d0, d1] = D((g) => g.d), c = { kind, z0: z.z0, z1: z.z1, d0, d1 }; if (kind === 'polygon' || kind === 'bihex') { const q = a.af ? a : b; Object.assign(c, { n: q.n, af: q.af, corner: q.corner, sharp: q.sharp }); } if (kind === 'wavy' || kind === 'other') { Object.assign(c, { d0: a.d, d1: b.d, n: a.n || b.n, inner: a.inner || b.inner, eq: eq(a.area ? a : b) }); }
      const l = out[out.length - 1], sl = (q) => (q.d1 - q.d0) / (q.z1 - q.z0); if (l && l.kind === kind && Math.abs(l.d1 - d0) < 2e-3 * d0 + 1e-3 && Math.abs((kind === 'polygon' ? l.af - c.af : 0)) < 0.01 && Math.abs(sl(l) - sl(c)) < 0.02) { l.z1 = c.z1; l.d1 = c.d1; l.sharp = l.sharp || c.sharp; } else out.push(c); }
    return out;
  }
  const volumeOf = (q) => { if (!q) return 0; const h = q.z1 - q.z0; if (q.kind === 'round') return (Math.PI * h * (q.d0 * q.d0 + q.d0 * q.d1 + q.d1 * q.d1)) / 12; if (q.kind === 'polygon') return h * capped(q, (q.d0 + q.d1) / 2); if (q.kind === 'bihex') return h * bihex(q.af); return h * Math.PI * (q.eq / 2) ** 2; };
  const bihex = (af) => { const h = af / 2, a = Math.PI / 12, r = h / Math.cos(a), R = h / Math.cos(Math.PI / 6); return 12 * r * R * Math.sin(a); };      // twelve points: outer corners R, inner corners r, 15° between them
  function capped(q, d) { const h = q.af / 2, R = d / 2, k = q.n, a = Math.PI / k; if (R >= h / Math.cos(a) - 1e-9) return k * h * h * Math.tan(a); const b = Math.acos(Math.min(1, h / R)); return k * (h * h * Math.tan(b) + R * R * (a - b)); }      // a polygon whose corners are cut by a circle

  /* ---------------- the solid as a headed part ---------------- */
  /* Answers { ok, part: sizes for the plan, outline: steps head up, recess, bore, steps of the shank, left: what the plan does not hold } */
  function headed(form) {
    const top = form.zones.reduce((m, z) => { const g = Math.max(eq(z.lo.out), eq(z.hi.out)); return g > m.g * 1.001 ? { g, z } : m; }, { g: 0, z: null }), flip = top.z && (top.z.z0 + top.z.z1) / 2 < form.length / 2, L = form.length;
    const zones = !flip ? form.zones : form.zones.slice().reverse().map((z) => ({ z0: L - z.z1, z1: L - z.z0, lo: z.hi, hi: z.lo })), outer = steps(zones, (g) => g.out).filter(Boolean), widest = Math.max(...outer.map((q) => Math.max(q.d0, q.d1))), left = [], note = [];
    /* the head begins where the section grows most in one go, upwards; blends and cones that lead to it belong to it */
    const ends = (q) => (q.kind === 'round' ? [q.d0, q.d1] : [q.eq || 2 * Math.sqrt((q.kind === 'bihex' ? bihex(q.af) : capped(q, (q.d0 + q.d1) / 2)) / Math.PI)].flatMap((d) => [d, d])), level = (q) => q.kind !== 'round' || Math.abs(q.d1 - q.d0) < 0.1 * (q.z1 - q.z0) || (q.z1 - q.z0 < 1e-3 * L && Math.abs(q.d1 - q.d0) < 0.01 * q.d0);
    const F = []; for (const q of outer) { const [a, b] = ends(q), l = F[F.length - 1]; if (l && a > l.d * 1.001) F.push({ z: q.z0, from: l.d, d: a, up: true, step: true }); else if (l && a < l.d * 0.999) F.push({ z: q.z0, from: l.d, d: a }); if (!l || !level(q) || Math.abs(F[F.length - 1].d - a) > 1e-9) F.push({ z: q.z0, d: a, flat: true }); if (b > a && !level(q)) F.push({ z: q.z0, from: a, d: b, up: true }); else F.push({ z: q.z0, d: b, flat: level(q), from: a }); }
    let under = 0, gain = 0, run = null; for (const f of F) { if (f.up) { if (!run) run = { z: f.z, from: f.from, best: 0 }; const j = f.step ? f.d * f.d - f.from * f.from : 0; if (j > run.best) { run.best = j; run.seat = f.z; } const g = f.d * f.d - run.from * run.from; if (g > gain * 1.02) { gain = g; under = run.best > 0.4 * g ? run.seat : run.z; } }      // the seat, when there is one; a corner radius before it belongs to the shank
       else if (!(f.flat && f.from === undefined)) run = null; }
    const under0 = outer.filter((q) => q.z1 <= under + 1e-6), shank = under0.length && gain > 0.15 * widest * widest && under > 0.03 * L ? under0[0] : null;
    if (form.round > 0.25) return { ok: false, why: 'This solid is not round/symmetric about one forging axis (plate or bracket).', outer, left, flip };
    /* inner holes checked early so nuts/sleeves/washers (through-bore) and plain pins/slugs (no shank) are recognized */
    const inner = steps(zones, (g) => (g.in.length ? g.in[0] : null)), runs = []; for (const q of inner) { if (!q) { runs.push(null); continue; } const l = runs[runs.length - 1]; if (l) l.push(q); else runs.push([q]); } const holes = runs.filter(Boolean).map((r) => ({ z0: r[0].z0, z1: r[r.length - 1].z1, steps: r, volume: r.reduce((s, q) => s + volumeOf(q), 0) })), out = { recess: null, bore: null };
    if (!shank || under > L - 1e-6) {
      const thru = holes.find((h) => h.z0 < 1e-6 && h.z1 > L - 1e-6), topPoly = outer.find((q) => q.kind === 'polygon' || q.kind === 'bihex');
      const dMax = topPoly ? topPoly.af : widest, isNut = Boolean(thru && topPoly), isWasher = Boolean(thru && !topPoly && L <= 0.45 * widest), kind = isNut ? 'nut' : isWasher ? 'washer' : thru ? 'sleeve' : 'pin';
      const boreD = thru ? r3(Math.max(...thru.steps.map((s) => Math.max(s.d0, s.d1)))) : 0;
      const headShape = topPoly ? (topPoly.kind === 'bihex' ? 'bihex' : topPoly.n === 6 ? 'hex' : 'round') : 'round';
      const part0 = { partKind: kind, headShape, headD: r3(dMax), headH: r3(L), flangeD: 0, flangeH: 0, flangeConeDeg: 0, boreD, steps: [], shankD: r3(dMax), shankL: 0, headVolMm3: r3(form.volume), shankVolMm3: 0, recessVolMm3: 0 };
      const upRec = !thru && holes.find((h) => h.z1 > L - 1e-6);
      if (upRec) { const k = upRec.steps[0]; part0.recess = { kind: k.kind === 'polygon' && k.n === 6 ? 'hex' : k.kind, n: k.n || 0, af: r3(k.af || 0), d: r3(k.d), depth: r3(L - upRec.z0) }; part0.recessVolMm3 = r3(upRec.volume); out.recess = upRec; }
      if (thru) out.through = thru;
      note.push(`recognized as ${kind}${boreD ? ` with Ø${boreD} bore` : ''}`);
      return { ok: true, flip, part: part0, head: outer, body: [], steps: [], ...out, thread: null, note, left, miss: 0, length: r3(L), volume: r3(form.volume) };
    }
    /* a round blend or a cone under the head belongs to the head */
    const head = outer.filter((q) => q.z0 >= under - 1e-6), body = outer.filter((q) => q.z1 <= under + 1e-6), H = L - under, vHead = zones.filter((z) => z.z0 >= under - 1e-6).reduce((s, z) => s + ((z.lo.real + z.hi.real + Math.sqrt(z.lo.real * z.hi.real)) / 3) * (z.z1 - z.z0), 0), vShank = Math.max(0, form.volume - vHead);
    const flats = head.filter((q) => q.kind === 'polygon' || q.kind === 'bihex'), tall = flats.reduce((s, q) => s + q.z1 - q.z0, 0), poly = tall > 0.15 * H ? flats.reduce((m, q) => (q.z1 - q.z0 > m.z1 - m.z0 ? q : m)) : null, part = { partKind: 'headed', headShape: 'round', headD: 0, headH: 0, flangeD: 0, flangeH: 0, flangeConeDeg: 0, boreD: 0 };
    const rounds = head.filter((q) => q.kind === 'round');
    if (poly) {
      if (poly.kind === 'polygon' && poly.n !== 6) left.push(`the head with ${poly.n} sides, ${r3(poly.af)} across flats: it is planned as a round head of the same section`);
      const first = flats[0].z0, foot = rounds.filter((q) => q.z1 <= first + 1e-6), rim = foot.length ? Math.max(...foot.map((q) => Math.max(q.d0, q.d1))) : 0, hex = poly.kind === 'polygon' && poly.n === 6, bh = poly.kind === 'bihex';
      part.headShape = bh ? 'bihex' : hex ? 'hex' : 'round'; part.headD = (hex || bh) ? poly.af : 2 * Math.sqrt(capped(poly, 1e9) / Math.PI);
      if (bh) note.push(`12-point head ${r3(poly.af)} across flats`);
      if (rim > poly.corner * 1.005 || (rim && foot.some((q) => q.d0 > poly.af * 1.02 && q.z1 - q.z0 > 0.05 * H))) { const cyl = foot.filter((q) => level(q) && q.d0 > 0.97 * rim), cone = foot.filter((q) => q.d0 > q.d1 && !level(q) && q.z0 >= (cyl.length ? cyl[0].z0 : 0)), fh = cyl.length ? cyl[cyl.length - 1].z1 - under : 0; part.flangeD = rim; part.flangeH = Math.max(0.05 * H, fh || (first - under) / 2); if (cone.length) { const c = cone.reduce((m, q) => (q.d0 - q.d1 > m.d0 - m.d1 ? q : m)); part.flangeConeDeg = (Math.atan2(c.z1 - c.z0, (c.d0 - c.d1) / 2) * 180) / Math.PI; } part.headH = H - part.flangeH; }
      else part.headH = H;
    } else {
      const cyl = rounds.filter(level); part.headD = widest; const cone = rounds.length && rounds[0].d1 > rounds[0].d0 * 1.15 && rounds[0].z1 - rounds[0].z0 > 0.4 * H; part.headH = H; if (cone) note.push(`countersunk head, ${Math.round((2 * Math.atan2((rounds[0].d1 - rounds[0].d0) / 2, rounds[0].z1 - rounds[0].z0) * 180) / Math.PI)}°`); else if (!cyl.length) note.push('domed head');
      const wide = cyl.reduce((m, q) => (!m || q.d0 > m.d0 ? q : m), null), thin = wide && cyl.filter((q) => q.z0 >= wide.z1 - 1e-6 && q.d0 < 0.92 * wide.d0 && q.z1 - q.z0 > 0.25 * H).pop(); if (thin) { part.flangeD = wide.d0; part.flangeH = wide.z1 - under; part.headD = thin.d0; part.headH = H - part.flangeH; }
    }
    /* inside: a recess from the top, a bore from below or right through */
    for (const h of holes) { const up = h.z1 > L - 1e-6, dn = h.z0 < 1e-6; if (up && dn) { out.through = h; part.boreD = r3(Math.max(...h.steps.map((s) => Math.max(s.d0, s.d1)))); note.push(`hollow bore Ø${part.boreD} through`); } else if (up) { const k = h.steps.reduce((m, q) => (q.z1 - q.z0 > m.z1 - m.z0 ? q : m)); out.recess = { ...h, depth: L - h.z0, kind: k.kind, n: k.n, af: k.af, d: Math.max(k.d0, k.d1) }; } else if (dn) { out.bore = { ...h, depth: h.z1, d: Math.max(...h.steps.map((q) => Math.max(q.d0, q.d1))) }; left.push(`the bore from below, Ø${r3(out.bore.d)} × ${r3(h.z1)}: it is not in the blows, drill or extrude it afterwards`); } else left.push('a hollow inside the part'); }
    if (zones.some((z) => z.lo.off.length || z.hi.off.length)) left.push('holes beside the axis or across it: they are not in the blows');
    const waves = (l, w) => { for (const q of l.filter((x) => x.kind === 'wavy' && x.z1 - x.z0 > 0.02 * L)) left.push(`${q.n} waves round the ${w} (serrations, lobes or knurls), Ø${r3(Math.max(q.d0, q.d1))}: taken as round with the same section`); for (const q of l.filter((x) => x.kind === 'other' && x.z1 - x.z0 > 0.02 * L)) left.push(`an outline of the ${w} that is neither round nor a polygon, from ${r3(q.z0)} to ${r3(q.z1)} mm`); };
    /* a modelled thread: the middle of the cuts goes round the axis, once in every pitch */
    const odd = body.filter((q) => q.kind !== 'round'), swing = zones.filter((z) => z.z0 < under - 1e-6 && z.lo.out.kind !== 'round' && z.lo.out.off > 0.002 * z.lo.out.d); let thread = null, turned = 0; for (let i = 1; i < swing.length; i++) turned += turn(swing[i].lo.out.at - swing[i - 1].lo.out.at);
    if (odd.length && Math.abs(turned) > 1.5 * TAU) { const z0 = swing[0].z0, z1 = swing[swing.length - 1].z1, P = ((swing[swing.length - 1].z0 - z0) * TAU) / Math.abs(turned), v = zones.filter((z) => z.z0 >= z0 - 1e-6 && z.z1 <= z1 + 1e-6).reduce((s, z) => s + ((z.lo.real + z.hi.real) / 2) * (z.z1 - z.z0), 0); thread = { z0, z1, pitch: r3(P), left: (turned < 0) !== flip, d: Math.max(...odd.map((q) => Math.max(q.d0, q.d1))), blank: 2 * Math.sqrt(v / (z1 - z0) / Math.PI) }; note.push(`a modelled thread Ø${r3(thread.d)}, pitch ${thread.pitch}${thread.left ? ', left-hand' : ''}: its metal fills Ø${r3(thread.blank)}`); } else waves(body, 'shank'); waves(head, 'head');
    /* steps of the shank from the head down; points and blends as they are */
    const list = []; for (const q of (thread ? [...body.filter((x) => x.kind === 'round' && (x.z1 <= thread.z0 + 1e-6 || x.z0 >= thread.z1 - 1e-6)), { kind: 'round', z0: thread.z0, z1: thread.z1, d0: thread.blank, d1: thread.blank, thread: true }] : body).slice().sort((a, b) => b.z0 - a.z0)) { const h = q.z1 - q.z0, d = q.kind === 'round' ? (level(q) ? (q.d0 + q.d1) / 2 : 0) : q.eq || q.af; if (!d) { list.push({ from: r3(q.d1), to: r3(q.d0), l: r3(h) }); continue; } const l = list[list.length - 1]; if (l && l.d && Math.abs(l.d - d) < 0.01) l.l = r3(l.l + h); else list.push({ d: r3(d), l: r3(h), ...(q.thread ? { thread: true } : {}) }); }
    /* for the plan: cylinders only; the metal of blends and points is counted with the piece before them */
    const plan = []; let rest = 0; for (const q of list) { const v = q.d ? (Math.PI * q.d * q.d * q.l) / 4 : (Math.PI * q.l * (q.from * q.from + q.from * q.to + q.to * q.to)) / 12, l = plan[plan.length - 1]; if (q.d) { plan.push({ d: q.d, l: q.l + (4 * rest) / (Math.PI * q.d * q.d), ...(q.thread ? { rolled: true } : {}) }); rest = 0; } else if (l) l.l += (4 * v) / (Math.PI * l.d * l.d); else rest += v; } for (const q of plan) q.l = r3(q.l);
    if (!plan.length) return { ok: false, why: 'No straight piece was found under the head.', outer, left, flip };
    /* the round head as a line [r, z] from its seat to its top */
    if (!poly && !out.through) { const o = []; for (const q of head) { const e = [q.d0 / 2, q.d1 / 2]; if (q.kind !== 'round') { e[0] = e[1] = q.eq / 2; } if (!o.length || Math.abs(o[o.length - 1][0] - e[0]) > 1e-3) o.push([r3(e[0]), r3(q.z0 - under)]); o.push([r3(e[1]), r3(q.z1 - under)]); } part.outline = o.filter((q, i) => !i || Math.abs(q[0] - o[i - 1][0]) + Math.abs(q[1] - o[i - 1][1]) > 2e-3); }
    if (out.recess) { const k = out.recess; part.recess = { kind: k.kind === 'polygon' && k.n === 6 ? 'hex' : k.kind === 'polygon' ? 'poly' : k.kind === 'round' ? 'round' : k.kind, n: k.n || 0, af: r3(k.af || 0), d: r3(k.d), depth: r3(k.depth) }; }
    Object.assign(part, { steps: plan, shankD: plan[0].d, shankL: under, headVolMm3: vHead, shankVolMm3: vShank, recessVolMm3: out.recess ? out.recess.volume : 0 }); for (const k of Object.keys(part)) if (typeof part[k] === 'number') part[k] = r3(part[k]);
    /* the check: the named shapes put together again, against the real volume */
    const again = outer.reduce((s, q) => s + volumeOf(q), 0) - holes.reduce((s, h) => s + h.volume, 0), miss = (again - form.volume) / form.volume; if (Math.abs(miss) > 0.02) left.push(`${(100 * Math.abs(miss)).toFixed(1)} % of the volume is not explained by the shapes that were read`); if (form.round > 0.15) left.push('the part is not round about one axis');
    return { ok: true, flip, part, head, body, steps: list, ...out, thread, note, left, miss: +miss.toFixed(4), length: r3(L), volume: r3(form.volume) };
  }
  return { read, headed, shape, weld, mass, volumeOf, along, capped, bihex };
})();

if (typeof module !== 'undefined') module.exports = PartReader;
if (typeof window !== 'undefined') window.PartReader = PartReader;
