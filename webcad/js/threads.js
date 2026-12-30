// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* THREAD: screw threads by one command, in 2D and in 3D.
 *   - 3D: a click on a round rod or in a round hole of a solid cuts the real thread; on a flat face it makes a tapped hole or a stud,
 *     in free space a threaded rod;
 *   - 2D: a click on a circle draws the thread as it is seen from the end, a start and an end point draw it from the side,
 *     in the simplified way of technical drawings or with its teeth.
 * Sizes: metric (ISO 261), UNC / UNF (ASME B1.1), Whitworth BSW / BSF (BS 84). Profiles: 60 degrees after ISO 68-1 with the rounded
 * root of a screw, 55 degrees with rounded crests and roots. All sizes in millimetres. */
const ThreadStd = (() => {
  const IN = 25.4, list = (s) => s.trim().split(/\s+/), T = [];
  const add = (std, name, d, P, call) => T.push({ std, name, d, P, call: call || name });
  for (const q of list('1.6/.35 2/.4 2.5/.45 3/.5 3.5/.6 4/.7 5/.8 6/1 7/1 8/1.25 10/1.5 12/1.75 14/2 16/2 18/2.5 20/2.5 22/2.5 24/3 27/3 30/3.5 33/3.5 36/4 39/4 42/4.5 45/4.5 48/5 52/5 56/5.5 60/5.5 64/6')) { const [d, p] = q.split('/').map(Number); add('Metric', `M${d}`, d, p, `M${d}x${p}`); }
  for (const q of list('8/1 10/1.25 10/1 12/1.5 12/1.25 14/1.5 16/1.5 18/1.5 20/1.5 22/1.5 24/2 27/2 30/2 33/2 36/3 39/3 42/3 45/3 48/3 52/4 56/4 60/4 64/4')) { const [d, p] = q.split('/').map(Number); add('Metric fine', `M${d}x${p}`, d, p); }
  const inch = (s) => { const m = /^#(\d+)$/.exec(s); if (m) return 0.06 + 0.013 * +m[1]; return s.split(/[ _]/).reduce((a, q) => { const [n, k] = q.split('/').map(Number); return a + (k ? n / k : n); }, 0); };
  const rows = (std, s) => { for (const q of list(s)) { const [size, tpi] = q.split('-'), nm = size.replace('_', ' '); add(std, `${nm}-${tpi} ${std}`, inch(size) * IN, IN / tpi); } };
  rows('UNC', '#1-64 #2-56 #3-48 #4-40 #5-40 #6-32 #8-32 #10-24 #12-24 1/4-20 5/16-18 3/8-16 7/16-14 1/2-13 9/16-12 5/8-11 3/4-10 7/8-9 1-8 1_1/8-7 1_1/4-7 1_3/8-6 1_1/2-6 1_3/4-5 2-4.5 2_1/4-4.5 2_1/2-4 2_3/4-4 3-4');
  rows('UNF', '#0-80 #1-72 #2-64 #3-56 #4-48 #5-44 #6-40 #8-36 #10-32 #12-28 1/4-28 5/16-24 3/8-24 7/16-20 1/2-20 9/16-18 5/8-18 3/4-16 7/8-14 1-12 1_1/8-12 1_1/4-12 1_3/8-12 1_1/2-12');
  rows('BSW', '1/8-40 3/16-24 1/4-20 5/16-18 3/8-16 7/16-14 1/2-12 9/16-12 5/8-11 3/4-10 7/8-9 1-8 1_1/8-7 1_1/4-7 1_1/2-6 1_3/4-5 2-4.5 2_1/4-4 2_1/2-4 2_3/4-3.5 3-3.5');
  rows('BSF', '3/16-32 7/32-28 1/4-26 9/32-26 5/16-22 3/8-20 7/16-18 1/2-16 9/16-16 5/8-14 11/16-14 3/4-12 7/8-11 1-10 1_1/8-9 1_1/4-9 1_3/8-8 1_1/2-8 1_5/8-8 1_3/4-7 2-7');
  const STDS = ['Metric', 'Metric fine', 'UNC', 'UNF', 'BSW', 'BSF'], whit = (t) => /^BS/.test(t.std);
  /* "M10", "M20x1", "1/2-13 UNC", "1/2 BSW", "1 1/4-7", "#10-24" → { std, name, call, d, P } or null */
  function parse(s) {
    s = String(s || '').trim().toUpperCase().replace(/[×*]/g, 'X').replace(/["”″]/g, '').replace(/\s+/g, ' '); let m = /^M ?(\d*\.?\d+)(?: ?X ?(\d*\.?\d+))?$/.exec(s);
    if (m) { const d = +m[1], P = m[2] ? +m[2] : 0; if (m[2] && !P) return null; const t = T.find((q) => /^M/.test(q.std) && q.d === d && (P ? q.P === P : q.std === 'Metric')); return t || (P && P < d / 2 ? { std: 'Metric fine', name: `M${d}x${P}`, call: `M${d}x${P}`, d, P } : null); }
    m = /^(#\d+|(?:\d+[ -])?\d+\/\d+|\d*\.\d+|\d+)(?: ?- ?(\d*\.?\d+))?(?: ?(UNC|UNF|UN|BSW|BSF|WHITWORTH))?$/.exec(s); if (!m || (!m[2] && !m[3])) return null;
    const size = m[1].replace('-', ' '), d = inch(size) * IN, tpi = m[2] ? +m[2] : 0, std = m[3] === 'WHITWORTH' ? 'BSW' : m[3] || '';
    const t = T.find((q) => !/^M/.test(q.std) && Math.abs(q.d - d) < 1e-6 && (std && std !== 'UN' ? q.std === std : !whit(q)) && (!tpi || Math.abs(IN / q.P - tpi) < 1e-6)); if (t) return t;
    if (!tpi || !(IN / tpi < d / 2)) return null; const w = /^BS/.test(std), name = `${size}-${tpi} ${w ? std : 'UN'}`; return { std: w ? std : 'UNF', name, call: name, d, P: IN / tpi };
  }
  /* the diameters that follow from size and pitch: pitch, core of the screw, core of the nut, drill */
  function dims(t) {
    if (whit(t)) { const H = t.P / 2 / Math.tan(27.5 * Math.PI / 180), h = 2 * H / 3, c = t.d - 2 * h; return { d: t.d, P: t.P, d2: t.d - h, d3: c, D1: c, drill: t.d - t.P }; }
    const H = t.P * Math.sqrt(3) / 2; return { d: t.d, P: t.P, d2: t.d - 0.75 * H, d3: t.d - 17 / 12 * H, D1: t.d - 1.25 * H, drill: t.d - t.P };
  }
  /* the size that belongs to a rod or a hole of diameter D in a standard; hole: drawn with the core, the drill or the thread diameter */
  function nearest(std, D, hole) {
    let best = null, off = Infinity;
    for (const t of T) if (t.std === std) { const q = dims(t), e = hole ? Math.min(Math.abs(q.D1 - D), Math.abs(q.drill - D), Math.abs(q.d - D)) : Math.abs(t.d - D); if (e < off - 1e-9) { off = e; best = t; } }
    return best && off <= Math.max(0.06 * best.d, 0.1) ? best : null;
  }
  /* the outline of one pitch: strips from the crest on. top: radius to which the crest is cut off (a rod turned thinner, a hole drilled larger) */
  function strips(t, inside, top) {
    const B = ThreadBody, P = t.P, q = dims(t), out = []; let s = 0; const flat = (r1, r2, ds) => { out.push(B.flat(r1, s, r2, s + ds)); s += ds; };
    if (whit(t)) {
      const a = 27.5 * Math.PI / 180, H = P / 2 / Math.tan(a), rho = H / 6 / (1 / Math.sin(a) - 1), w = rho * Math.cos(a), k = rho * (1 - Math.sin(a)), ro = t.d / 2, ri = q.d3 / 2, A = Math.PI / 2 - a;
      const arc = (c, from, to) => { const e = s + w; out.push(B.round(c, e, rho, from, to)); s += 2 * w; };
      const cut = top != null && (inside ? top > ri + k : top < ro - k), lo = inside && cut ? top : ri + k, hi = !inside && cut ? top : ro - k, fl = (hi - lo) * Math.tan(a);
      if (!inside && cut) flat(hi, hi, P - 2 * w - 2 * fl); else arc(ro - rho, -A, A);
      flat(hi, lo, fl); if (inside && cut) flat(lo, lo, P - 2 * w - 2 * fl); else arc(ri + rho, Math.PI + A, Math.PI - A); flat(lo, hi, fl);
      return { strips: out, ro: Math.max(hi, cut && !inside ? hi : ro), ri: inside && cut ? lo : ri };
    }
    const T30 = Math.tan(Math.PI / 6);
    if (inside) { const ro = t.d / 2, ri = Math.max(q.D1 / 2, top || 0), fl = (ro - ri) * T30; flat(ro, ro, P / 8); flat(ro, ri, fl); flat(ri, ri, P * 7 / 8 - 2 * fl); flat(ri, ro, fl); return { strips: out, ro, ri }; }
    const H = P * Math.sqrt(3) / 2, rho = H / 6, ro = Math.min(t.d / 2, top || Infinity), ri = q.d3 / 2, lo = ri + rho / 2, w = rho * Math.sqrt(3) / 2, fl = (ro - lo) * T30;
    flat(ro, ro, P - 2 * w - 2 * fl); flat(ro, lo, fl); out.push(B.round(ri + rho, s + w, rho, Math.PI * 4 / 3, Math.PI * 2 / 3)); s += 2 * w; flat(lo, ro, fl);
    return { strips: out, ro, ri };
  }
  return { list: T, STDS, parse, dims, nearest, strips, whit };
})();

/* ---------------- the exact threaded body ----------------
 * No groove is swept and cut away: every flank, crest and root is written down as one exact screw surface for each turn, with
 * the edges the neighbours share, so the body is closed from the start. Local axis Z, from 0 to L. */
const ThreadBody = (() => {
  const TAU = 2 * Math.PI, MAX = Math.PI / 8, f9 = (x) => { const v = Math.round(x * 1e10) / 1e10; return Object.is(v, -0) ? '0' : String(v); };
  /* quintic pieces with continuous curvature, knots three times inside: from the value and two derivatives at every knot */
  function spline(ks, at) {
    const bez = ks.slice(1).map((b, i) => {
      const a = ks[i], h = b - a, [p, p1, p2] = at(a), [q, q1, q2] = at(b), n = p.map((_, k) => k), A = n.map((k) => p[k] + h * p1[k] / 5), B = n.map((k) => q[k] - h * q1[k] / 5);
      return [p, A, n.map((k) => 2 * A[k] - p[k] + h * h * p2[k] / 20), n.map((k) => 2 * B[k] - q[k] + h * h * q2[k] / 20), B, q];
    });
    const flat = [], n = ks.length - 1; ks.forEach((k, i) => { for (let j = 0; j < (i && i < n ? 3 : 6); j++) flat.push([k, i]); });
    const poles = []; for (let j = 0; j + 6 < flat.length; j++) {      // each pole: the piece in its middle, opened at the five knots
      let s = 0; for (let q = j; q < j + 6; q++) if (flat[q + 1][1] > flat[q][1]) { s = flat[q][1]; if (q >= j + 2) break; }
      let c = bez[s].map((v) => v.slice()); const a = ks[s], h = ks[s + 1] - a; for (let m = 1; m <= 5; m++) { const t = (flat[j + m][0] - a) / h; c = c.slice(1).map((v, i) => v.map((x, k) => c[i][k] * (1 - t) + x * t)); }
      poles.push(c[0]);
    }
    return { poles, knots: ks.map((k, i) => `${f9(k)} ${i && i < n ? 3 : 6}`).join(' '), nk: ks.length };
  }
  /* strips: the outline of one pitch along the axis, each { at(v) => [[r, s], [r', s'], [r'', s'']], turn: angle it covers }, v from 0 to 1, s rising by P in all.
     inside: the thread is cut in a hole, R0 is then the radius of the ring around it, otherwise that of the bore in the middle (0: none) */
  function brep({ strips, P, L, R0, left, inside }) {
    const M = strips.length, h = left ? -1 : 1, k = h * TAU / P;
    const turns = (l) => Math.max(1, Math.ceil(Math.abs(l) / P * TAU / MAX - 1e-9)), s0 = strips.map((st) => st.at(0)[0][1]), s1 = strips.map((st) => st.at(1)[0][1]), lo = Math.min(...s0, ...s1), hi = Math.max(...s0, ...s1);
    const parts = (st, fine = 1) => { const n = Math.max((st.n || 0) * fine, turns(st.ds)); return Array.from({ length: n + 1 }, (_, i) => i / n); };
    const helix = (a, b) => { const n = turns(b - a); return spline(Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n), (z) => { const c = Math.cos(k * z), s = Math.sin(k * z); return [[c, s, z], [-k * s, k * c, 1], [-k * k * c, -k * k * s, 0]]; }); };
    const W = []; for (let j = Math.ceil((P / 4 - lo) / P); j * P + hi < L - P / 4; j++) W.push(j * P);      // one face for every turn: the body goes to the screen quickly and is measured exactly
    const from = [-hi, ...W], to = [...W, L - lo];
    const A = strips.map((st) => (st.line ? { deg: 1, poles: [st.at(0)[0], st.at(1)[0]], knots: '0 2 1 2', nk: 2 } : { deg: 5, ...spline(parts(st), st.at) }));      // the outline: radius and place along the axis
    const V = strips.map((st) => spline(parts(st, 3), (v) => {      // the same at one height: turned by the angle that belongs to its place
      const [[r, s], [r1, s1], [r2, s2]] = st.at(v), a = -k * s, a1 = -k * s1, a2 = -k * s2, c = Math.cos(a), n = Math.sin(a);
      return [[r * c, r * n], [r1 * c - r * a1 * n, r1 * n + r * a1 * c], [(r2 - r * a1 * a1) * c - (2 * r1 * a1 + r * a2) * n, (r2 - r * a1 * a1) * n + (2 * r1 * a1 + r * a2) * c]];
    }));
    const tol = Math.max(...strips.map((st) => Math.max(st.at(0)[0][0], st.at(1)[0][0]))) * 2e-7 + 1e-7;
    const at0 = (z, v) => [f9(v[0] * Math.cos(k * z) - v[1] * Math.sin(k * z)), f9(v[0] * Math.sin(k * z) + v[1] * Math.cos(k * z)), f9(z)].join(' ');
    const c2 = [], c3 = [], sf = [], ts = [], put = (l, x) => l.push(x), line2 = (x, y, dx, dy) => put(c2, `1 ${f9(x)} ${f9(y)} ${dx} ${dy} `);
    const add = (s) => { ts.push(s); return ts.length - 1; }, ref = (i, o = '+') => ({ i, o }), kids = (l) => (n) => `${l.map((r) => `${r.o}${n - r.i} 0`).join(' ')} *`;
    const shape = (head, flags, l) => add({ head, flags, l });
    const vert = (xyz) => shape(`Ve\n${tol}\n${xyz}\n0 0\n`, '0101101', []);
    const patch = (a, u0, u1) => { const U = helix(u0, u1); return put(sf, `9 0 0 0 0 5 ${a.deg} ${U.poles.length} ${a.poles.length} ${U.nk} ${a.nk} ${U.poles.map((u) => a.poles.map(([r, s]) => `${f9(r * u[0])} ${f9(r * u[1])} ${f9(u[2] + s)}`).join(' ')).join('\n')}\n${U.knots}\n${a.knots}\n`); };
    const strS = A.map((a) => from.map((u, j) => patch(a, u, to[j]))), last = from.length - 1;      // by strip and turn
    const plane = (z) => put(sf, `1 0 0 ${f9(z)} 0 0 1 1 0 0 0 1 0 `), pl = [plane(0), plane(L)], cyl = R0 ? put(sf, `2 0 0 0 0 0 1 1 0 0 0 1 0 ${f9(R0)}`) : 0;
    const key = (z) => Math.round(z * 1e7), Z = strips.map((_, i) => [...new Map([0, L, ...W.map((w) => w + s0[i]), ...(i ? [] : W.map((w) => w + s0[0] + P))].map((z) => [key(z), z])).values()].sort((a, b) => a - b));
    const VT = strips.map((_, i) => new Map(Z[i].map((z) => [key(z), vert(at0(z, V[i].poles[0]))]))), vtx = (i, z) => VT[i].get(key(z)), up = (i) => (i + 1) % M;
    const edge = (lines, a, b) => shape(`Ed\n ${tol} 1 1 0\n${lines.join('\n')}\n0\n`, '0101000', [ref(a), ref(b, '-')]);
    const H = strips.map((st, i) => Z[i].slice(1).map((z1, n) => {      // the edges between two strips, by their height
      const z0 = Z[i][n], z = (z0 + z1) / 2, w = (i + M - 1) % M, r = st.at(0)[0][0], c0 = Math.cos(k * s0[i]), n0 = Math.sin(k * s0[i]), h1 = helix(z0, z1), turn = (x) => { let j = 0; while (j < last && x > to[j]) j++; return j; };
      const c = put(c3, `7 0 0  5 ${h1.poles.length} ${h1.nk}  ${h1.poles.map((u) => `${f9(r * (u[0] * c0 + u[1] * n0))} ${f9(r * (u[1] * c0 - u[0] * n0))} ${f9(u[2])}`).join(' ')}  ${h1.knots}`), rg = `${f9(z0)} ${f9(z1)}`;
      return { z, e: edge([`1  ${c} 0 ${rg}`, `2  ${line2(-s0[i], 0, 1, 0)} ${strS[i][turn(z - s0[i])]} 0 ${rg}`, `2  ${line2(-s1[w], 1, 1, 0)} ${strS[w][turn(z - s1[w])]} 0 ${rg}`], vtx(i, z0), vtx(i, z1)) };
    }));
    const X = strips.map((st, i) => W.map((w, j) => {      // the edges between two turns
      const c = Math.cos(k * w), n = Math.sin(k * w), a = A[i], cv = put(c3, `7 0 0  ${a.deg} ${a.poles.length} ${a.nk}  ${a.poles.map(([r, s]) => `${f9(r * c)} ${f9(r * n)} ${f9(w + s)}`).join(' ')}  ${a.knots}`), p = line2(w, 0, 0, 1);
      return edge([`1  ${cv} 0 0 1`, `2  ${p} ${strS[i][j]} 0 0 1`, `2  ${p} ${strS[i][j + 1]} 0 0 1`], vtx(i, w + s0[i]), vtx(up(i), w + s1[i]));
    }));
    const ends = [0, L].map((z, e) => strips.map((st, i) => {
      const xy = V[i].poles.map((v) => at0(z, v)), sp = `${xy.length} ${V[i].nk}`, c = put(c3, `7 0 0  5 ${sp}  ${xy.join(' ')}  ${V[i].knots}`), own = spline(parts(st, 3), (v) => { const [a, b, d] = st.at(v); return [[z - a[1], v], [-b[1], 1], [-d[1], 0]]; });
      const p = put(c2, `7 0 0  5 ${sp}  ${own.poles.map((q) => q.map(f9).join(' ')).join(' ')}  ${own.knots}`), q = put(c2, `7 0 0  5 ${sp}  ${xy.map((s) => s.split(' ').slice(0, 2).join(' ')).join(' ')}  ${V[i].knots}`), zz = e ? L : 0;
      return edge([`1  ${c} 0 0 1`, `2  ${p} ${strS[i][e ? last : 0]} 0 0 1`, `2  ${q} ${pl[e]} 0 0 1`], vtx(i, zz), vtx(up(i), zz));
    }));
    const wire = (l) => shape('Wi\n', '0101100', l), face = (s, l) => shape(`Fa\n0  1e-07 ${s} 0\n`, '0111000', l), F = [];
    strips.forEach((_, i) => from.forEach((u, j) => {
      const side = (q, s) => H[q].filter((x) => x.z > (j ? u + s : -1) && x.z < (j < last ? to[j] + s : L + 1)).map((x) => x.e);
      F.push(ref(face(strS[i][j], [ref(wire([...side(i, s0[i]).map((e) => ref(e)), ref(j < last ? X[i][j] : ends[1][i]), ...side(up(i), s1[i]).reverse().map((e) => ref(e, '-')), ref(j ? X[i][j - 1] : ends[0][i], '-')]))]), (h > 0) !== !!inside ? '+' : '-'));
    }));
    let circ = null; if (R0) {
      const v = [0, L].map((z) => vert(`${f9(R0)} 0 ${f9(z)}`)), full = TAU;
      circ = [0, L].map((z, e) => { const c = put(c3, `2 0 0 ${f9(z)} 0 0 1 1 0 0 0 1 0 ${f9(R0)}`), p = line2(0, z, 1, 0), q = put(c2, `2 0 0 1 0 0 1 ${f9(R0)}`); return edge([`1  ${c} 0 0 ${full}`, `2  ${p} ${cyl} 0 0 ${full}`, `2  ${q} ${pl[e]} 0 0 ${full}`], v[e], v[e]); });
      const c = put(c3, `1 ${f9(R0)} 0 0 0 0 1 `), a = put(c2, `1 ${TAU} 0 0 1 `), b = put(c2, '1 0 0 0 1 '), E = edge([`1  ${c} 0 0 ${f9(L)}`, `3  ${a} ${b}CN ${cyl} 0 0 ${f9(L)}`], v[0], v[1]);
      F.push(ref(face(cyl, [ref(wire([ref(circ[0]), ref(E), ref(circ[1], '-'), ref(E, '-')]))]), inside ? '+' : '-'));
    }
    [0, 1].forEach((e) => {
      const fwd = ends[e].map((x) => ref(x)), back = ends[e].map((x) => ref(x, '-')).reverse(), ccw = h > 0 ? back : fwd, cw = h > 0 ? fwd : back, ws = [wire(inside ? cw : ccw)]; if (R0) ws.push(wire([ref(circ[e], inside ? '+' : '-')]));
      F.push(ref(face(pl[e], (inside ? ws.reverse() : ws).map((w) => ref(w))), e ? '+' : '-'));
    });
    const sh = shape('Sh\n', '0101100', F); shape('So\n', '0100000', [ref(sh)]);
    const N = ts.length; return ['', 'CASCADE Topology V3, (c) Open Cascade', 'Locations 0', `Curve2ds ${c2.length}`, ...c2, `Curves ${c3.length}`, ...c3, 'Polygon3D 0', 'PolygonOnTriangulations 0', `Surfaces ${sf.length}`, ...sf, 'Triangulations 0', '', `TShapes ${N}`, ...ts.map((t) => `${t.head}\n${t.flags}\n${kids(t.l)(N)}`), '', '+1 0 '].join('\n');
  }
  const flat = (r1, s1, r2, s2) => ({ line: true, ds: s2 - s1, at: (v) => [[r1 + (r2 - r1) * v, s1 + (s2 - s1) * v], [r2 - r1, s2 - s1], [0, 0]] });
  const round = (cr, cs, r, a1, a2) => { const w = a2 - a1; return { n: Math.ceil(Math.abs(w) / (Math.PI / 6) - 1e-9), ds: r * (Math.sin(a2) - Math.sin(a1)), at: (v) => { const a = a1 + w * v, c = r * Math.cos(a), n = r * Math.sin(a); return [[cr + c, cs + n], [-n * w, c * w], [-c * w * w, -n * w * w]]; } }; };
  return { brep, flat, round };
})();


/* ---------------- threads on solids ---------------- */
const ThreadCut = (() => {
  const K = () => window.Kernel, R3 = () => Kernel.attempt('thread', (R) => R), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], sub = (a, b) => a.map((v, i) => v - b[i]), add = (a, b, k) => a.map((v, i) => v + b[i] * k);
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
  const off = (v, d) => { const t = dot(v, d); return Math.hypot(...v.map((x, i) => x - t * d[i])); };
  /* the round walls and cones on an axis, as heights along it */
  function onAxis(shape, axis) {
    const out = []; for (const f of K().faceInfo(shape)) {
      if ((f.kind !== 'round' && f.kind !== 'cone') || Math.hypot(...cross(f.d, axis.d)) > 1e-6 || off(sub(f.p, axis.p), axis.d) > 1e-5 || !f.pts.length) continue;
      const q = f.pts.map((p) => { const v = sub(p, axis.p); return { t: dot(v, axis.d), r: off(v, axis.d) }; }).sort((a, b) => a.t - b.t), a = q[0], b = q[q.length - 1]; out.push({ kind: f.kind, hole: f.hole, r: f.r, a, b });
    }
    return out;
  }
  /* the part of a rod or hole that holds the height t, with what comes at its two ends */
  function wallAt(shape, o) {
    const list = onAxis(shape, o.axis), size = Math.max(1e-6, o.r) * 1e-3 + 1e-6, walls = list.filter((f) => f.kind === 'round' && !!f.hole === !!o.inside).sort((a, b) => Math.abs(a.r - o.r) - Math.abs(b.r - o.r)); if (!walls.length) throw new Error('the round wall is no longer there');
    const r = walls[0].r, same = walls.filter((f) => Math.abs(f.r - r) < size), gap = (f) => Math.max(f.a.t - o.t, o.t - f.b.t, 0), w = same.sort((a, b) => gap(a) - gap(b))[0]; let lo = w.a.t, hi = w.b.t;
    for (let more = true; more;) { more = false; for (const f of same) if (f.a.t <= hi + size && f.b.t >= lo - size && (f.a.t < lo - 1e-9 || f.b.t > hi + 1e-9)) { lo = Math.min(lo, f.a.t); hi = Math.max(hi, f.b.t); more = true; } }
    const end = (t, s) => {
      const at = (rr) => { const u = unit(cross(o.axis.d, Math.abs(o.axis.d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), v = cross(o.axis.d, u); let n = 0; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + 0.13, p = add(add(add(o.axis.p, o.axis.d, t + s * o.P * 0.02), u, rr * Math.cos(a)), v, rr * Math.sin(a)); if (K().inside(shape, p)) n++; } return n > 4; };
      const c = list.find((f) => f.kind === 'cone' && [f.a, f.b].some((q) => Math.abs(q.t - t) < size && Math.abs(q.r - r) < size));
      if (c) { const [n, f] = Math.abs(c.a.t - t) < Math.abs(c.b.t - t) ? [c.a, c.b] : [c.b, c.a]; if ((f.t - t) * s > 1e-6 && (o.inside ? f.r > n.r : f.r < n.r)) return { ext: Math.abs(f.t - t), cone: { r1: n.r, r2: f.r }, open: true }; }
      return { ext: 0, cone: null, open: !at(o.inside ? r * 1.02 : r * 0.98) };
    };
    return { r, lo, hi, end };
  }
  /* the shape with a thread on one of its round walls.
     o: { t (size), left, inside, axis {p, d}, r, at (height of the click on the axis), L (0: the whole wall), chamfer }
     It is made in millimetres and brought to the unit of the drawing: the tolerances of the kernel are lengths, and a thread told in inches takes ten times as long */
  function apply(shape, o) {
    const k = Ent.mm(); if (k === 1) return made(shape, o); const S = (f) => [f, 0, 0, 0, 0, f, 0, 0, 0, 0, f, 0, 0, 0, 0, 1], v = (a) => a.map((q) => q * k), out = (q) => (q == null ? q : q / k);
    const x = made(K().placed(shape, S(k)), { ...o, t: { ...o.t, d: o.t.d * k, P: o.t.P * k }, axis: { p: v(o.axis.p), d: o.axis.d }, r: o.r * k, at: o.at * k, L: (o.L || 0) * k });
    return { ...x, shape: K().placed(x.shape, S(1 / k)), L: out(x.L), len: out(x.len), r: out(x.r), top: out(x.top), z: out(x.z), bore: out(x.bore), ...(x.p ? { p: x.p.map(out) } : {}), ...(x.m ? { m: x.m.map((q, i) => (i > 11 && i < 15 ? q / k : q)) } : {}) };
  }
  function made(shape, o) {
    const R = R3(), t = o.t, P = t.P, q = ThreadStd.dims(t), w = wallAt(shape, { axis: o.axis, r: o.r, inside: o.inside, t: o.at, P }), s = o.at - w.lo > w.hi - o.at ? 1 : -1;      // the end nearest to the click
    const near = w.end(s > 0 ? w.hi : w.lo, s), len = w.hi - w.lo, whole = !o.L || o.L >= len - 1e-6, far = whole ? w.end(s > 0 ? w.lo : w.hi, -s) : { ext: 0, cone: null, open: false };
    const depth = o.inside ? (t.d - q.D1) / 2 : (t.d - q.d3) / 2, top = o.inside ? (w.r > q.D1 / 2 + 1e-6 && w.r < q.D1 / 2 + 0.4 * depth ? w.r : undefined) : (w.r < t.d / 2 - 1e-6 && w.r > t.d / 2 - 0.3 * depth ? w.r : undefined);
    const L = (whole ? len : o.L) + near.ext + far.ext; if (L < P) throw new Error('the round part is shorter than one turn of the thread');
    if (L / P > 400) throw new Error(`that would be ${Math.round(L / P)} turns; give a shorter length`);
    const out = ThreadStd.strips(t, o.inside, top), Rc = o.inside ? t.d / 2 + 0.1 * P : q.d3 / 2 - 0.1 * P; if (Rc < 0.05 * t.d) throw new Error('the pitch is too coarse for this diameter');
    /* local axis: outwards, 0 at the inner end */
    const d = o.axis.d.map((v) => v * s), z0 = (s > 0 ? w.hi : -w.lo) + near.ext - L, u = unit(cross(Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], d)), v = cross(d, u), o3 = add(o.axis.p, d, z0), m = [...u, 0, ...v, 0, ...d, 0, ...o3, 1], put = (b) => K().placed(b, m);
    const solidAt = (rr) => { let n = 0; for (let i = 0; i < 8; i++) for (const z of [0.2, 0.5, 0.8]) { const a = i * Math.PI / 4 + 0.2, p = add(add(add(o3, d, L * z), u, rr * Math.cos(a)), v, rr * Math.sin(a)); if (K().inside(shape, p)) n++; } return n > 12; };
    if (o.inside && w.r > Rc) throw new Error(`the hole (Ø${Ent.fmt(2 * w.r)}) is larger than the thread ${t.call}`);
    if (!solidAt(o.inside ? Math.max(Rc, w.r) + 0.02 * P : Math.min(Rc, w.r) - 0.02 * P)) throw new Error(`the wall is too thin for the thread ${t.call}`);
    const cyl = (r, a, b) => R.makeCylinder(r, b - a, [0, 0, a], [0, 0, 1]), quick = { simplify: false }, vol = (s) => { try { return s ? R.measureVolume(s) : 0; } catch (e) { return 0; } }, minus = (a, b) => a.cut(b, quick), tube = (r1, r2, a, b) => minus(cyl(r2, a, b), cyl(r1, a, b));
    const zw = [far.ext, L - near.ext], hollow = !o.inside && vol(minus(put(cyl(Rc, ...zw)), shape)) > 1e-6 * vol(cyl(Rc, ...zw)), R0 = o.inside || hollow ? Rc : 0;      // a rod without a bore is replaced through and through
    /* chamfers: the one that is there, or 45 degrees to the core */
    const cutter = (e, z, k) => {      // k: outwards along the local axis
      if (!e.open || (!e.cone && !o.chamfer)) return null; const rB = o.inside ? 0.8 * Math.min(out.ri, w.r) : Math.max(w.r, t.d / 2) + P, c = e.cone, r2 = c ? c.r2 : o.inside ? t.d / 2 + 0.05 * P : Math.max(q.d3 / 2 - 0.1 * P, 0.1 * P), g = c ? Math.abs((c.r1 - c.r2) / e.ext) : 1;
      if (o.inside ? r2 <= rB : r2 >= rB) return null; const zB = z - k * Math.abs(rB - r2) / g, pts = [[r2, 0, z], [rB, 0, zB], [rB, 0, z]]; return put(R.revolution(R.makeFace(K().polyWire(pts)), [0, 0, 0], [0, 0, 1], 360));
    };
    if (o.plain) {      // for a drawing: the rod or the hole without teeth, with its chamfers
      let s1 = shape; if (!o.inside && w.r > t.d / 2 + 1e-7) s1 = minus(s1, put(tube(t.d / 2, w.r + P, far.cone ? far.ext : 0, near.cone ? L - near.ext : L))); if (o.inside && w.r < q.D1 / 2 - 1e-7) s1 = minus(s1, put(cyl(q.D1 / 2, ...zw)));
      for (const c of [cutter(near, L, 1), cutter(far, 0, -1)]) if (c) s1 = minus(s1, c); return { shape: s1, bore: Math.max(w.r, q.D1 / 2), p: o3, d, L };
    }
    const body = (trim) => { const x = trim && !o.inside ? ThreadStd.strips(t, false, Math.min(top || Infinity, t.d / 2 - 0.004 * P)) : out; return R.deserializeShape(ThreadBody.brep({ strips: x.strips, P, L, R0, left: o.left, inside: o.inside })); };
    /* the wall is taken away down to the core (a hole: out to beyond the thread) and the threaded piece put in its place */
    const rO = Math.max(w.r, t.d / 2), ring = o.inside ? cyl(R0, 0, L) : R0 ? tube(R0, rO, 0, L) : cyl(rO, 0, L), wall = o.inside ? tube(w.r, R0, ...zw) : tube(Rc, w.r, ...zw), here = put(wall);
    let gone = null; { const g = minus(here, shape); if (vol(g) > 1e-6 * vol(here)) gone = g; }      // slots and cross holes in the wall stay open
    let th = put(body(!!gone)); if (gone) th = minus(th, gone);
    let res = minus(shape, put(ring)); const left = vol(res), all = left + vol(th);
    if (left < 1e-9) res = th; else {
      const good = (s) => s && Math.abs(vol(s) - all) < 1e-5 * all + 1e-9 && K().isValid(s), rest = res; res = null;
      for (const how of [{ optimisation: 'commonFace', ...quick }, quick, {}]) { let s = null; try { s = rest.fuse(th, how); } catch (e) { s = null; } if (good(s)) { res = s; break; } }
      if (!res) throw new Error('the thread cannot be joined to this solid');
    }
    const cs = [cutter(near, L, 1), cutter(far, 0, -1)].filter(Boolean); if (cs.length) { const v = vol(res); const one = cs.length > 1 ? minus(res, K().compound(cs)) : null; res = one && vol(one) < v && K().isValid(one) ? one : cs.reduce((s, c) => minus(s, c), res); }
    if (o.inside) { const v = vol(res); let s = null; try { s = res.clone().simplify(); } catch (e) { s = null; } if (s && Math.abs(vol(s) - v) < 1e-6 * v && K().isValid(s)) res = s; }      // the flat ends become one face with what is around them
    if (K().isEmpty(res) || !K().isValid(res)) throw new Error('the shape would not be a valid solid');
    return { shape: res, L: L - near.ext - far.ext, len, r: w.r, top, turns: L / P, m, z: L };
  }
  /* the line of the thread, for the preview: points on a screw line */
  function line(o, w) {
    const P = o.t.P, L = Math.min(o.L || Infinity, w.hi - w.lo), s = o.at - w.lo > w.hi - o.at ? 1 : -1, a = s > 0 ? w.hi - L : w.lo, d = o.axis.d, u = unit(cross(Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], d)), v = cross(d, u), n = Math.min(4000, Math.ceil(L / P * 24)), h = (o.left ? -1 : 1) * 2 * Math.PI / P, r = o.t.d / 2;
    return Array.from({ length: n + 1 }, (_, i) => { const z = L * i / n; return add(add(add(o.axis.p, d, a + z), u, r * Math.cos(h * z)), v, r * Math.sin(h * z)); });
  }
  /* rebuilt from the feature history */
  const fromRecipe = (base, n) => apply(base, { ...n, L: n.full && n.full === n.L ? 0 : n.L }).shape;      // full: it covered the whole rod or hole
  return { apply, wallAt, line, fromRecipe };
})();

/* ---------------- threads in views of solids ----------------
 * A drawing shows a thread by thin lines, not by its teeth. The views of solids are therefore made from the solids as their history
 * knows them without teeth, and get the thin lines here. */
const ThreadView = (() => {
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); }, add = (a, b, k) => a.map((v, i) => v + b[i] * k), known = new WeakMap();
  const teeth = (shape) => { let n = 0; for (const f of shape.faces) if (f.geomType === 'BSPLINE_SURFACE' && ++n > 40) return true; return false; };
  function one(e) {
    if (!e || e.type !== 'solid' || !window.Features) return null; const key = `${e.featH}|${(e.m || []).join()}`, had = known.get(e); if (had && had.key === key) return had.out;
    let out = null; try { const x = Features.plain(e); if (x) out = { ent: { ...Kernel.toEnt(x.shape, e.kind || 'Solid'), ...Solid3D.keepProps(e), id: e.id }, threads: x.threads }; } catch (err) { out = null; } known.set(e, { key, out }); return out;
  }
  /* the solids as they are drawn, and their threads */
  function standIn(solids) { const threads = [], heavy = []; const list = solids.map((e, i) => { const x = one(e); if (x) { threads.push(...x.threads.map((t) => ({ ...t, body: i }))); return x.ent; } if (window.Kernel && Kernel.ok() && Kernel.hasBrep(e) && teeth(Kernel.shapeOf(e))) heavy.push(e); return e; }); return { solids: list, threads, heavy }; }
  const free = (shapes, p, d, far) => { for (let k = far * 1e-4, s = far * 0.01; k < far; k += s, s *= 1.25) { const q = add(p, d, k); if (shapes.some((x) => Kernel.inside(x, q))) return false; } return true; };
  /* the thin lines of threads in a view { d: towards the eye, x: to the right }, as objects in view coordinates */
  function lines(threads, shapes, v, hidden) {
    const see = { visible: [], hidden: [] }; if (!threads.length) return see; const dv = unit(v.d), x = unit(v.x), y = cross(dv, x), P2 = (q) => ({ x: dot(q, x), y: dot(q, y) }), lay = { layer: 'THREAD' }, api = window.WebCAD && WebCAD.api; if (api && !api.layerExists('THREAD')) api.allLayers().push({ ...WebCAD.newLayer('THREAD', 4), lt: 'CONTINUOUS', lw: 0.25 });
    let lo = [Infinity, Infinity, Infinity], hi = lo.map(() => -Infinity); for (const s of shapes) { const b = s.boundingBox.bounds; lo = lo.map((c, i) => Math.min(c, b[0][i])); hi = hi.map((c, i) => Math.max(c, b[1][i])); } const far = Math.hypot(...hi.map((c, i) => c - lo[i])) * 1.1;
    for (const w of threads) {
      const R = w.t.d / 2, core = w.inside ? w.bore : ThreadStd.dims(w.t).d3 / 2, thin = w.inside ? R : core, c = dot(w.d, dv), at = (z) => add(w.p, w.d, z);
      if (Math.abs(c) < 1e-6) {      // from the side
        const u = unit(cross(w.d, dv)), N = 10; for (const s of [1, -1]) { const ok = Array.from({ length: N }, (_, i) => free(shapes, add(add(at(w.L * (i + 0.5) / N), u, s * (w.inside ? 0.9 * core : core)), dv, w.inside ? 0 : Math.sqrt(R * R - core * core) + 1e-4 * R), dv, far)); for (let i = 0; i < N;) { let j = i; while (j < N && ok[j] === ok[i]) j++; const a = P2(add(at(w.L * i / N), u, s * thin)), b = P2(add(at(w.L * j / N), u, s * thin)); (ok[i] ? see.visible : see.hidden).push({ type: 'line', x1: a.x, y1: a.y, x2: b.x, y2: b.y, ...lay }); i = j; } }
      } else {
        const e1 = unit(Math.abs(c) > 1 - 1e-6 ? x : cross(w.d, dv)), e2 = cross(w.d, e1), rim = (z, r, a) => add(add(at(z), e1, r * Math.cos(a)), e2, r * Math.sin(a));
        if (Math.abs(c) > 1 - 1e-6) { const z = c > 0 ? w.L : 0; let n = 0; for (let i = 0; i < 8; i++) if (free(shapes, rim(z, w.inside ? 0.9 * core : core, i * Math.PI / 4 + 0.1), dv, far)) n++; if (n > 4) { const m = P2(w.p); see.visible.push({ type: 'arc', cx: m.x, cy: m.y, r: thin, a1: 0, a2: 1.5 * Math.PI, ...lay }); } continue; }
        const r = w.inside ? core : R, turns = Math.max(1, Math.floor(w.L / w.t.P)), k = Math.max(1, Math.ceil(turns / 24)), M = 24, out = (a) => dot(add(e1.map((q) => q * Math.cos(a)), e2, Math.sin(a)), dv) * (w.inside ? -1 : 1);      // slanting: a ring for each turn, where it is seen
        for (let i = 0, none = 0; i < turns && none < 2; i += k) {
          const z = c > 0 ? w.L - (i + 0.5) * w.t.P : (i + 0.5) * w.t.P, st = Array.from({ length: M / 3 }, (_, j) => { const a = (j + 0.5) * 6 * Math.PI / M; return out(a) > 0.02 && free(shapes, rim(z, r * (w.inside ? 0.999 : 1.001), a), dv, far); }), on = (j) => { const a = j * 2 * Math.PI / M; return out(a) > 0 && st[Math.floor(((j % M) + M) % M / 3)]; }; let run = [], any = false; const end = () => { if (run.length > 2) see.visible.push({ type: 'pline', closed: false, pts: run, ...lay }); run = []; };
          let s0 = 0; while (s0 < M && on(s0)) s0++; for (let j = s0; j <= s0 + M; j++) { if (on(j)) { run.push(P2(rim(z, r, j * 2 * Math.PI / M))); any = true; } else end(); } end(); none = any || !w.inside ? 0 : none + 1;
        }
      }
    }
    if (!hidden) see.hidden = []; return see;
  }
  return { standIn, lines, teeth };
})();

/* ---------------- threads in the drawing ---------------- */
const ThreadDraw = (() => {
  const THIN = { layer: 'THREAD' }, line = (x1, y1, x2, y2, o) => ({ type: 'line', x1, y1, x2, y2, ...o }), pl = (pts, o) => ({ type: 'pline', closed: false, pts: pts.map(([x, y]) => ({ x, y })), ...o });
  /* the edge of the thread seen from the side: [x, r] from 0 to L, begun at phase; cut(x): the chamfer, the smaller (hole: the larger) radius counts */
  function edge(st, P, L, phase, cut, inside) {
    const one = []; for (const s of st) { const n = s.line ? 1 : 8; for (let i = 0; i < n; i++) { const [[r, x]] = s.at(i / n); one.push([x, r]); } }
    const all = []; for (let j = Math.floor((-phase - P) / P) - 1; j * P + phase < L + P; j++) for (const [x, r] of one) all.push([x + phase + j * P, r]);
    const at = (a, b, x) => a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0] || 1), out = [];
    for (let i = 0; i + 1 < all.length; i++) { const a = all[i], b = all[i + 1]; if (b[0] <= 0 || a[0] >= L) continue; const p = a[0] < 0 ? [0, at(a, b, 0)] : a, q = b[0] > L ? [L, at(a, b, L)] : b; if (!out.length) out.push(p); out.push(q); }
    if (!cut) return out;
    const less = (q) => (inside ? Math.max(q[1], cut(q[0])) : Math.min(q[1], cut(q[0]))), over = (q) => (inside ? cut(q[0]) - q[1] : q[1] - cut(q[0])), res = [];
    out.forEach((q, i) => { if (i) { const p = out[i - 1], a = over(p), b = over(q); if (a * b < 0) { const k = a / (a - b), x = p[0] + (q[0] - p[0]) * k; res.push([x, cut(x)]); } } res.push([q[0], less(q)]); });
    return res.filter((q, i) => !i || i === res.length - 1 || Math.abs((q[0] - res[i - 1][0]) * (res[i + 1][1] - q[1]) - (q[1] - res[i - 1][1]) * (res[i + 1][0] - q[0])) > 1e-9);
  }
  /* seen from the side; x along the axis from the free end, 0 to L. o: { t, L, inside, left, teeth, chamfer, note, bare: the outline is there already } */
  function side(o) {
    const { t, L, inside, left } = o, q = ThreadStd.dims(t), P = t.P, R = t.d / 2, core = (inside ? q.D1 : q.d3) / 2, c = o.chamfer && !o.bare ? Math.min(R - core, L / 3) : 0, out = [], both = (f) => { f(1); f(-1); };
    if (o.teeth) {
      const { strips: st } = ThreadStd.strips(t, inside), w0 = st[0].ds, cut = c ? (x) => (inside ? R - x : core + x) : null, ph = c + w0 / 2, top = edge(st, P, L, ph, cut, inside), low = edge(st, P, L, ph + P / 2, cut, inside).map(([x, r]) => [x, -r]);
      out.push(pl(top), pl(low), line(L, inside ? -R : top[top.length - 1][1], L, inside ? R : low[low.length - 1][1])); if (!inside) out.push(line(0, top[0][1], 0, low[0][1])); if (c) out.push(line(c, R, c, -R));
      const lean = (left ? -1 : 1) * (inside ? -1 : 1) * P / 2, turn = (x, r, l) => { if (Math.min(x, x + lean) > c + 1e-9 && Math.max(x, x + lean) < L - 1e-9) out.push(line(x, r, x + lean, -r, l)); }, rc = st[0].at(0.5)[0][0], root = st[2].at(0.5)[0];
      for (let x = ph - P; x < L + P; x += P) { if (st[0].line) { turn(x - w0 / 2, rc, THIN); turn(x + w0 / 2, rc, THIN); } else turn(x, rc, THIN); turn(x + root[1], root[0], THIN); }
    } else if (inside) {
      both((s) => { if (!o.bare) out.push(pl(c ? [[0, s * R], [c, s * core], [L, s * core]] : [[0, s * core], [L, s * core]])); out.push(line(0, s * R, L, s * R, THIN)); }); if (c) out.push(line(c, core, c, -core)); out.push(line(L, R, L, -R));
    } else {
      if (!o.bare) out.push(pl(c ? [[L, R], [c, R], [0, core], [0, -core], [c, -R], [L, -R]] : [[L, R], [0, R], [0, -R], [L, -R]])); if (c) out.push(line(c, R, c, -R)); out.push(line(L, R, L, -R)); both((s) => out.push(line(0, s * core, L, s * core, THIN)));
    }
    if (!o.bare) out.push(line(-0.15 * t.d - P, 0, L + 0.15 * t.d + P, 0, { layer: 'CENTER' }));
    return out;
  }
  const move = (e, a, dir) => { const c = Math.cos(dir), s = Math.sin(dir), f = (x, y) => ({ x: a.x + x * c - y * s, y: a.y + x * s + y * c }); if (e.type === 'line') { const p = f(e.x1, e.y1), q = f(e.x2, e.y2); return { ...e, x1: p.x, y1: p.y, x2: q.x, y2: q.y }; } return { ...e, pts: e.pts.map((p) => f(p.x, p.y)) }; };
  return { side, edge, move };
})();

/* ---------------- the command and its window ---------------- */
(() => {
  if (typeof window === 'undefined' || typeof Commands === 'undefined') return;
  const KEY = 'cadora-thread', T = { std: 'Metric', size: '', L: 0, left: false, kind: 'rod', teeth: false, chamfer: true, note: true }, S = ThreadStd, W = () => window.WebCAD, req = (type, prompt, o = {}) => ({ type, prompt, ...o }), isPt = (r) => r && typeof r.x === 'number', fmt = (v) => Ent.fmt(v);
  let first = true, L0 = 0; Object.defineProperty(T, 'L', { enumerable: true, get: () => L0 / Ent.mm(), set: (v) => { L0 = (+v || 0) * Ent.mm(); } });      // the length keeps its real size from one drawing to the next
  try { const o = JSON.parse(localStorage.getItem(KEY) || 'null'); if (o) { first = false; Object.assign(T, o); } } catch (e) { /* first use */ }
  if (!S.STDS.includes(T.std)) T.std = 'Metric';
  const keep = () => { first = false; try { localStorage.setItem(KEY, JSON.stringify({ ...T, L: L0 })); } catch (e) { /* private window */ } };
  const in3D = () => !!(window.View3D && View3D.active()), ready = () => !!(window.Kernel && Kernel.ok()), real = (t) => (t && Ent.mm() !== 1 ? { ...t, d: t.d / Ent.mm(), P: t.P / Ent.mm() } : t), chosen = () => (T.size ? real(S.parse(T.size)) : null), pt = (a) => ({ x: a[0], y: a[1], z: a[2] }), arr = (p) => [p.x, p.y, p.z || 0];
  const callOf = (t) => t.call + (T.left ? (S.whit(t) ? ' LH' : '-LH') : '');
  /* the size for a rod or hole of diameter D: the one chosen, or the nearest of the standard */
  const sizeFor = (D, hole) => chosen() || real(S.nearest(T.std, D * Ent.mm(), hole));      // the tables are in millimetres
  const none = (D, hole) => `No ${T.std} thread belongs to a ${hole ? 'hole' : 'diameter'} of ${fmt(D)}. Choose the size in the THREAD window.`;

  /* ---- window ---- */
  let box = null; const $ = (id) => box.querySelector(id);
  function build() {
    box = document.createElement('div'); box.id = 'palThread'; box.className = 'palette'; box.hidden = true;
    box.innerHTML = `<div class="pal-head"><span>THREAD</span><button class="pal-close" title="Close">×</button></div><div class="pal-body th">
      <label>Standard<select id="thStd">${S.STDS.map((s) => `<option>${s}</option>`).join('')}</select></label>
      <label>Size<select id="thSize"></select></label>
      <label>Other size<input id="thOwn" type="text" placeholder="M20x1, 1/2-28 …" autocomplete="off" spellcheck="false"></label>
      <label>Length<input id="thLen" type="text" placeholder="whole length" autocomplete="off" spellcheck="false"></label>
      <label>Thread on a<select id="thKind" title="For circles, lines and flat faces. A round face of a solid shows by itself whether it is a rod or a hole."><option value="rod">rod (outside)</option><option value="hole">hole (inside)</option></select></label>
      <label>Turns<select id="thHand"><option value="">right-hand</option><option value="1">left-hand</option></select></label>
      <label>In 2D<select id="thLook"><option value="">simplified lines</option><option value="1">with its teeth</option></select></label>
      <label class="chk"><input id="thCham" type="checkbox"> Chamfer at the free end</label><label class="chk"><input id="thNote" type="checkbox"> Write the size (2D)</label>
      <div id="thInfo" class="muted small"></div></div>`;
    document.querySelector('.palette').parentNode.append(box);
    $('.pal-close').onclick = () => toggle(false);
    box.addEventListener('keydown', (ev) => { ev.stopPropagation(); if (ev.key === 'Escape' || (ev.key === 'Enter' && ev.target.tagName === 'INPUT')) { ev.preventDefault(); ev.target.blur(); if (ev.key === 'Escape') toggle(false); else document.getElementById('cmd')?.focus({ preventScroll: true }); } });
    $('#thStd').onchange = (ev) => { T.std = ev.target.value; T.size = ''; done(); }; $('#thSize').onchange = (ev) => { T.size = ev.target.value; done(); };
    $('#thOwn').onchange = (ev) => { const v = ev.target.value.trim(); if (v && !setSize(v)) W().api.log(`"${v}" is not a thread size. Examples: M10, M20x1, 1/2-13 UNC, 1/2 BSW.`, 'err'); if (!v) T.size = ''; done(); };
    $('#thLen').onchange = (ev) => { const v = typeof Units !== 'undefined' ? Units.parse(ev.target.value) : parseFloat(ev.target.value); T.L = v > 0 ? v : 0; done(); };
    $('#thKind').onchange = (ev) => { T.kind = ev.target.value; done(); }; $('#thHand').onchange = (ev) => { T.left = !!ev.target.value; done(); }; $('#thLook').onchange = (ev) => { T.teeth = !!ev.target.value; done(); };
    $('#thCham').onchange = (ev) => { T.chamfer = ev.target.checked; done(); }; $('#thNote').onchange = (ev) => { T.note = ev.target.checked; done(); };
  }
  function setSize(s) { const t = S.parse(s); if (!t) return false; T.std = t.std; T.size = t.name; return true; }
  function done() { keep(); fill(); }
  function fill() {
    if (!box) return; $('#thStd').value = T.std; const l = S.list.filter((t) => t.std === T.std), t = chosen(), own = t && !l.some((q) => q.name === t.name);
    $('#thSize').innerHTML = `<option value="">from the diameter</option>${l.map((q) => `<option value="${q.name}">${q.name}</option>`).join('')}${own ? `<option value="${t.name}">${t.name}</option>` : ''}`; $('#thSize').value = T.size; $('#thOwn').value = own ? t.name : '';
    $('#thLen').value = T.L ? fmt(T.L) : ''; $('#thKind').value = T.kind; $('#thHand').value = T.left ? '1' : ''; $('#thLook').value = T.teeth ? '1' : ''; $('#thCham').checked = T.chamfer; $('#thNote').checked = T.note;
    if (!t) { $('#thInfo').textContent = 'The size follows from the rod, hole or circle that is clicked.'; return; }
    const q = S.dims(t); $('#thInfo').textContent = `${t.call}: diameter ${fmt(q.d)}, pitch ${fmt(q.P)}, pitch diameter ${fmt(q.d2)}, core of the screw ${fmt(q.d3)}, core of the nut ${fmt(q.D1)}, drill about ${fmt(q.drill)}`;
  }
  function toggle(on) {
    if (!box) build(); const show = on == null ? box.hidden : on; box.hidden = !show; if (!show) return; fill(); const p = box.parentNode.getBoundingClientRect();
    if (!box.dataset.placed) { box.dataset.placed = '1'; box.style.left = '12px'; box.style.top = '40px'; } if (box.offsetLeft > p.width - 60) box.style.left = Math.max(0, p.width - box.offsetWidth - 8) + 'px'; if (box.offsetTop > p.height - 60) box.style.top = '16px';
    let z = 30; for (const b of document.querySelectorAll('.palette')) if (b !== box) z = Math.max(z, parseInt(getComputedStyle(b).zIndex, 10) || 0); box.style.zIndex = z + 1;
  }

  /* ---- options on the command line ---- */
  const OPTS = ['Size', 'Length', 'Kind', 'Hand', 'Look'], now = () => `${T.size || `${T.std}, size from the diameter`}${T.left ? ', left-hand' : ''}${T.L ? `, length ${fmt(T.L)}` : ''}`;
  function* option(api, name) {
    if (name === 'Size') { const s = yield req('string', `Enter thread size (M10, M20x1, 1/2-13 UNC, 1/2 BSW …) or ${S.STDS.join(' / ')} <from the diameter>`, { default: '' }); const v = typeof s === 'string' ? s.trim() : ''; const std = S.STDS.find((q) => q.toUpperCase() === v.toUpperCase()); if (std) { T.std = std; T.size = ''; } else if (!v) T.size = ''; else if (!setSize(v)) api.log(`"${v}" is not a thread size.`, 'err'); }
    if (name === 'Length') { const v = yield req('distance', `Specify length of the thread, 0 for the whole length <${fmt(T.L)}>`, { default: T.L }); if (typeof v === 'number') T.L = Math.max(0, Math.abs(v)); }
    if (name === 'Kind') { T.kind = T.kind === 'rod' ? 'hole' : 'rod'; api.log(`Circles, lines and flat faces get the thread of a ${T.kind}.`); }
    if (name === 'Hand') { T.left = !T.left; api.log(`${T.left ? 'Left' : 'Right'}-hand thread.`); }
    if (name === 'Look') { T.teeth = !T.teeth; api.log(`In 2D the thread is drawn ${T.teeth ? 'with its teeth' : 'with simplified lines'}.`); }
    done();
  }

  /* ---- 3D ---- */
  const why = (e) => (e && typeof e.message === 'string' && e.message ? e.message : 'the shape would not be a valid solid');
  function* lengthOf(t, base, n) { if (T.L) return T.L; const d = 2 * t.d, v = yield req('distance', `Specify length of the thread <${fmt(d)}>`, { base, zDir: n, default: d }); return typeof v === 'number' && Math.abs(v) > 1e-9 ? Math.abs(v) : 0; }
  function replace(api, e, shape, recipe) {
    const ent = { ...Kernel.toEnt(shape, 'Solid'), ...(e ? Solid3D.keepProps(e) : {}) }, base = recipe && window.Features ? recipe.base || (e && Features.nodeOf(e)) : null; if (base) Features.stamp(ent, { op: 'thread', ...recipe, base });
    if (e) api.remove(e.id); return api.add(ent);
  }
  function cut(api, a, p) {      // a round face
    const e = api.get(a.host), w = a.wall, t = sizeFor(2 * w.r, w.hole); if (!t) { api.log(none(2 * w.r, w.hole), 'err'); return; }
    const at = [0, 1, 2].reduce((s, i) => s + (arr(p)[i] - w.axis.p[i]) * w.axis.d[i], 0), o = { t: { std: t.std, name: t.name, call: t.call, d: t.d, P: t.P }, left: T.left, inside: w.hole, axis: { p: w.axis.p.slice(), d: w.axis.d.slice() }, r: w.r, at, L: T.L, chamfer: T.chamfer };
    try {
      const x = ThreadCut.apply(Kernel.shapeOf(e), o), full = !T.L || T.L >= x.len - 1e-6; replace(api, e, x.shape, { ...o, L: x.L, full: full ? x.L : 0 }); const q = S.dims(t), was = 2 * w.r, core = w.hole ? q.D1 : q.d;
      api.log(`${callOf(t)} ${w.hole ? 'cut in the hole' : 'cut on the rod'}, ${fmt(x.L)} long.${w.hole ? (was > q.D1 + 0.4 * (t.d - q.D1) ? ` The hole of ${fmt(was)} was closed to the core of ${fmt(core)}.` : was < core - 1e-3 ? ` The hole of ${fmt(was)} was opened to ${fmt(core)}.` : '') : Math.abs(was - core) > 1e-3 && x.top == null ? ` The rod of ${fmt(was)} is now ${fmt(core)}.` : ''}`);
    } catch (err) { api.log(`Cannot cut ${callOf(t)} here: ${why(err)}.`, 'err'); }
  }
  function* onFlat(api, a) {      // a tapped hole or a stud on a flat face
    const t = chosen(); if (!t) { api.log('Choose the size of the thread first (option Size or the THREAD window), then click the flat face again.', 'err'); return; }
    const n = a.n, c0 = yield req('point', `Specify the centre of the ${T.kind} ${callOf(t)} <where you clicked>`, { default: a.base }); if (!isPt(c0)) return;
    const o = arr(a.base), c = arr(c0), h = [0, 1, 2].reduce((s, i) => s + (c[i] - o[i]) * n[i], 0), p = c.map((v, i) => v - h * n[i]), L = yield* lengthOf(t, pt(p), T.kind === 'rod' ? n : n.map((v) => -v)); if (!L) return;
    const e = api.get(a.host), q = S.dims(t), hole = T.kind === 'hole', r = (hole ? q.D1 : q.d) / 2, pad = 1e-3 * t.d, u = [...arr(a.pl0.x), 0, ...arr(a.pl0.y), 0, ...n, 0, ...p, 1], cyl = (z, h) => ({ op: 'cylinder', cx: 0, cy: 0, z, r, h, m: u });
    try {
      const s0 = Kernel.shapeOf(e), v0 = Kernel.massProps(s0).volume, deep = L + 2 * t.P, tip = r / Math.tan(59 * Math.PI / 180), parts = hole ? [cyl(-deep, deep + pad), { op: 'cone', cx: 0, cy: 0, z: -deep - tip, r1: 0, r2: r, h: tip, m: u }] : [cyl(0, L)];      // a drilled hole goes deeper than its thread and ends in a point
      const s = parts.reduce((o, c) => (hole ? Kernel.boolean('subtract', o, Features.build(c)) : Kernel.join(o, Features.build(c))), s0); if (Math.abs(Kernel.massProps(s).volume - v0) < 1e-9 * v0) throw new Error('there is no material');
      const o = { t: { std: t.std, name: t.name, call: t.call, d: t.d, P: t.P }, left: T.left, inside: hole, axis: { p, d: n }, r, at: hole ? 0 : L, L: hole ? L : 0, chamfer: T.chamfer }, x = ThreadCut.apply(s, o), old = Features.nodeOf(e);
      replace(api, e, x.shape, old ? { ...o, L: x.L, full: hole ? 0 : x.L, base: hole ? { op: 'subtract', a: [old], b: parts } : { op: 'union', a: [old, ...parts], b: [] } } : null); api.log(hole ? `Tapped hole ${callOf(t)}, thread ${fmt(x.L)} deep, core ${fmt(q.D1)}.` : `Stud ${callOf(t)}, ${fmt(x.L)} long.`);
    } catch (err) { api.log(`Cannot make ${callOf(t)} here: ${why(err)}.`, 'err'); }
  }
  function* rodAt(api, p, D) {      // a threaded rod in free space
    const t = D ? sizeFor(D, false) : chosen(); if (!t) { api.log(D ? none(D, false) : 'Click a rod or a hole of a solid. For a new threaded rod choose the size first (option Size or the THREAD window).', 'err'); return; }
    const L = yield* lengthOf(t, p, [0, 0, 1]); if (!L) return;
    try { const c = arr(p), s = Kernel.prim.cylinder(c[0], c[1], c[2], t.d / 2, L), o = { t: { std: t.std, name: t.name, call: t.call, d: t.d, P: t.P }, left: T.left, inside: false, axis: { p: c, d: [0, 0, 1] }, r: t.d / 2, at: L, L: 0, chamfer: T.chamfer }, x = ThreadCut.apply(s, o); replace(api, null, x.shape, { ...o, L: x.L, full: x.L, base: { op: 'cylinder', cx: c[0], cy: c[1], z: c[2], r: t.d / 2, h: L } }); api.log(`Threaded rod ${callOf(t)}, ${fmt(L)} long.`); } catch (err) { api.log(`Cannot make ${callOf(t)}: ${why(err)}.`, 'err'); }
  }
  function* THREAD3(api) {
    if (!ready()) { api.log('The 3D kernel is still loading; try again in a moment.', 'err'); return; }
    const find = PressPull.finder(api); let lastKey = '', shown = [];
    const hover = (c) => {
      if (!isPt(c)) return []; const key = `${c.x},${c.y},${c.z || 0},${T.std},${T.size},${T.L},${T.left}`; if (key === lastKey) return shown; lastKey = key; const a = find.hover(c); shown = []; if (!a || (a.kind !== 'round' && a.host == null)) return shown;
      shown = PressPull.show(a, PressPull.HOVER); if (a.kind !== 'round') return shown;
      const w = a.wall, t = sizeFor(2 * w.r, w.hole), at = [0, 1, 2].reduce((s, i) => s + (arr(c)[i] - w.axis.p[i]) * w.axis.d[i], 0); if (!t) return shown;
      try { const hs = w.faces.flatMap((f) => Kernel.edgeList(f).flatMap((x) => x.pts)).map((q) => [0, 1, 2].reduce((s, i) => s + (q[i] - w.axis.p[i]) * w.axis.d[i], 0)); shown = [...shown, { type: 'hl3d', polys: [ThreadCut.line({ t, axis: w.axis, left: T.left, at, L: T.L }, { lo: Math.min(...hs), hi: Math.max(...hs) })], color: PressPull.CHOSEN, wide: 2 }]; } catch (x) { /* only the face */ }
      return shown;
    };
    for (;;) {
      find.changed(); lastKey = ''; api.preview = hover; api.log(`Thread: ${now()}`, 'muted');
      const p = yield req('point', 'Click a round rod or hole of a solid, a flat face or a free place', { noSnap: true, options: OPTS }); api.preview = null;
      if (p && p.option) { yield* option(api, p.option); continue; } if (!isPt(p)) return;
      const a = find.at(p); if (a && a.error) { api.log(/all the way round/.test(a.error) ? 'This wall does not go all the way round.' : 'A thread needs a round rod or hole (a cylinder) or a flat face.', 'err'); continue; }
      if (a && a.kind === 'round') cut(api, a, p); else if (a && a.kind === 'face') { a.pl0 = (() => { const n = a.n, q = Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], x = CSG3.vec.norm(CSG3.vec.cross(q, n)); return { x: pt(x), y: pt(CSG3.vec.cross(n, x)) }; })(); yield* onFlat(api, a); }
      else { const c = a && a.kind === 'region' && a.parts.length === 1 && a.parts[0].ent && a.parts[0].ent.type === 'circle' ? a.parts[0].ent : null; yield* rodAt(api, c ? Ent.planeTo3D(a.pl, { x: c.cx, y: c.cy }) : p, c ? 2 * c.r : 0); }
    }
  }

  /* ---- 2D ---- */
  const LAYERS = { THREAD: [4, 'CONTINUOUS', 0.25], CENTER: [1, 'CENTER', 0.25] };
  const layers = (api) => { for (const [n, [c, lt, lw]] of Object.entries(LAYERS)) if (!api.allLayers().some((l) => l.name === n)) api.allLayers().push({ ...W().newLayer(n, c), lt, lw }); };
  function endView(api, e) {
    const hole = T.kind === 'hole', t = sizeFor(2 * e.r, hole); if (!t) { api.log(none(2 * e.r, hole), 'err'); return; } layers(api);
    const q = S.dims(t), want = (hole ? q.D1 : q.d) / 2, near = (r) => Math.abs(e.r - r) < 0.02 * r, r = near(want) || (hole && near(q.drill / 2)) ? e.r : want, thin = (hole ? q.d : q.d3) / 2;
    if (r !== e.r) { const o = { ...e, r }; delete o.id; delete o._dxfHandle; api.remove(e.id); api.add(o); }
    const pl = Ent.hasPlane(e) ? { plane: e.plane } : {}; api.add({ type: 'arc', cx: e.cx, cy: e.cy, r: thin, a1: 0, a2: 1.5 * Math.PI, layer: 'THREAD', ...pl });
    if (T.note) { const k = Math.max(r, thin) * 0.72 + api.S.textHeight * 0.4; api.add({ type: 'text', x: e.cx + k, y: e.cy + k, h: api.S.textHeight, rot: 0, text: callOf(t), align: 'left', style: api.S.textStyle, ...pl }); }
    api.log(`${callOf(t)} drawn from the end (${T.kind}).${r !== e.r ? ` The circle of ${fmt(2 * e.r)} is now ${fmt(2 * r)}, the ${hole ? 'core' : 'outside'} of the thread.` : ''}`);
  }
  /* a straight piece whose middle was clicked: the end of a rod or hole that is drawn already */
  function endLine(api, p) {
    const tol = 1e-4 * Math.max(1, Math.abs(p.x), Math.abs(p.y)); for (const e of api.visibleEntities()) { if ((e.type !== 'line' && e.type !== 'pline') || Ent.hasPlane(e)) continue; for (const s of Ent.geomPrims(e)) if (s.k === 'seg' && Math.hypot((s.a.x + s.b.x) / 2 - p.x, (s.a.y + s.b.y) / 2 - p.y) < tol && G.dist(s.a, s.b) > 1e-6) return { D: G.dist(s.a, s.b), a: Math.atan2(s.b.y - s.a.y, s.b.x - s.a.x) }; } return null;
  }
  function sideEnts(api, t, a, b, end) {
    const hole = T.kind === 'hole', q = S.dims(t); let dir = Math.atan2(b.y - a.y, b.x - a.x), L = T.L || G.dist(a, b), bare = false;
    if (end) { const n = end.a + Math.PI / 2, k = (b.x - a.x) * Math.cos(n) + (b.y - a.y) * Math.sin(n); dir = k < 0 ? n + Math.PI : n; if (!T.L) L = Math.abs(k); bare = [hole ? q.D1 : q.d, hole ? q.drill : q.d].some((v) => Math.abs(end.D - v) < 0.02 * v); }
    if (!(L > t.P / 2)) return [];
    const out = ThreadDraw.side({ t, L, inside: hole, left: T.left, teeth: T.teeth, chamfer: T.chamfer, bare }).map((e) => ThreadDraw.move(e, a, dir));
    if (T.note) { const h = api.S.textHeight, x = -Math.max(3 * h, 0.4 * t.d), c = Math.cos(dir), s = Math.sin(dir), f = (u, v) => ({ x: a.x + u * c - v * s, y: a.y + u * s + v * c }), p1 = f(0, -t.d / 2), p2 = f(0, t.d / 2), o = f(x, 0); out.push({ type: 'dim', x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, ox: o.x, oy: o.y, rot: dir + Math.PI / 2, dimstyle: api.S.dimStyle, text: callOf(t) }); }
    return out;
  }
  function* THREAD2(api) {
    for (;;) {
      api.log(`Thread: ${now()}, ${T.kind}`, 'muted'); const p = yield req('point', 'Click a circle, or specify the free end of the thread on its centre line', { options: OPTS });
      if (p && p.option) { yield* option(api, p.option); continue; } if (!isPt(p)) return;
      const hit = api.pickAt(p), e = hit && hit.id != null ? hit : hit != null ? api.get(hit) : null; if (e && e.type === 'circle' && Math.abs(G.dist(p, { x: e.cx, y: e.cy }) - e.r) < e.r * 0.5) { endView(api, e); continue; }
      const end = endLine(api, p), t = (end && sizeFor(end.D, T.kind === 'hole')) || chosen(); if (!t) { api.log(end ? none(end.D, T.kind === 'hole') : 'Choose the size of the thread first (option Size or the THREAD window), or click a circle.', 'err'); continue; }
      layers(api); api.preview = (c) => (isPt(c) ? sideEnts(api, t, p, c, end) : []); const b = yield req('point', T.L ? `Specify the direction of the thread ${callOf(t)} (length ${fmt(T.L)})` : `Specify where the thread ${callOf(t)} ends`, { base: p }); api.preview = null; if (!isPt(b)) return;
      const l = sideEnts(api, t, p, b, end); if (!l.length) { api.log('The thread is shorter than half a turn.', 'err'); continue; } for (const x of l) api.add(x); api.log(`${callOf(t)} drawn from the side (${T.kind}).`);
    }
  }
  function* THREAD(api) { if (first && Commands.inches()) T.std = 'UNC'; const was = box && !box.hidden; toggle(true); try { yield* (in3D() ? THREAD3 : THREAD2)(api); } finally { api.preview = null; if (!was) toggle(false); } }
  Commands.defs.THREAD = [THREAD, 'Screw threads after the standard (metric, UNC, UNF, BSW, BSF): real threads on rods and in holes of solids, tapped holes, studs and threaded rods in 3D, end and side views in 2D'];
  Object.assign(Commands.aliases, { THREADS: 'THREAD', TAPPEDHOLE: 'THREAD', TAPHOLE: 'THREAD' });
  window.ThreadTool = { state: T, toggle, setSize };
})();
if (typeof module !== 'undefined') { global.ThreadBody = ThreadBody; global.ThreadStd = ThreadStd; module.exports = { ThreadStd, ThreadBody, ThreadDraw }; }
if (typeof window !== 'undefined') Object.assign(window, { ThreadStd, ThreadBody, ThreadCut, ThreadView, ThreadDraw });
