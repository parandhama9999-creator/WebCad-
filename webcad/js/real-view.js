// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* The pressed part as it looks in the hand: steel with light, shadow and round edges, the shank in its real length, the result on the cut, the tools round it.
 *   shape(body, job, { open, below }) -> parts { pos, nor, idx, at }: the surface of one step. Between the planes of the calculation it is rounded (only for
 *     the eye: the points of the calculation stay where they are), the normals are smooth except over real edges. No THREE needed, also for tests.
 *   paint(cv, sim, job, view) draws it into a 2D canvas with one WebGL renderer for all pictures; false when the computer has no WebGL: the caller then
 *     draws the plain picture of forge-tools.js. */
'use strict';
const RealView = (() => {
  const SECTOR = Math.PI / 6, EDGE = Math.cos((38 * Math.PI) / 180), FINE = 12;      // a sharp edge from 38° on; 12 pieces per twelfth
  const load = (name, file) => { if (typeof window !== 'undefined' && window[name]) return window[name]; if (typeof self !== 'undefined' && self[name]) return self[name]; try { if (typeof require !== 'undefined') return require(file); } catch (e) { /* ignore */ } return null; };
  const unit = (v) => { const l = Math.hypot(v[0], v[1], v[2]); return l > 1e-12 ? [v[0] / l, v[1] / l, v[2] / l] : null; };

  /* A skin swept round the axis. rows[k][i] = [x, y, z], k round the axis, i along the outline. Every stretch of the outline gets its own two columns of
   * points, so that an edge stays an edge; where the turn is small the two normals become one. */
  function skin(rows, tags, out = true, shut = false) {
    const K = rows.length, N = rows[0].length, pos = [], nor = [], idx = [], at = [], n = [];
    for (let i = 0; i + 1 < N; i++) {      // normals of the faces, then of the rings
      const f = []; for (let k = 0; k + 1 < K; k++) { const a = rows[k][i], b = rows[k][i + 1], c = rows[k + 1][i + 1], d = rows[k + 1][i], u = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], v = [d[0] - b[0], d[1] - b[1], d[2] - b[2]]; f.push([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]].map((x) => (out ? -x : x))); }
      const none = [0, 0, 0]; n.push(rows.map((_, k) => { const a = f[k - 1] || (shut ? f[K - 2] : none), b = f[k] || (shut ? f[0] : none); return unit([a[0] + b[0], a[1] + b[1], a[2] + b[2]]); }));
    }
    const near = (i, j, k) => { const a = n[i] && n[i][k], b = n[j] && n[j][k]; return a && b && a[0] * b[0] + a[1] * b[1] + a[2] * b[2] > EDGE ? unit([a[0] + b[0], a[1] + b[1], a[2] + b[2]]) : a || b || [0, 0, 1]; };
    for (let i = 0; i + 1 < N; i++) {
      const base = pos.length / 3; for (let k = 0; k < K; k++) for (const e of [0, 1]) { pos.push(...rows[k][i + e]); nor.push(...near(i, e ? i + 1 : i - 1, k)); at.push(tags ? tags(k, i + e) : null); }
      for (let k = 0; k + 1 < K; k++) { const a = base + 2 * k; if (out) idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); else idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    return { pos, nor, idx, at };
  }
  /* where an angle lies between the planes: the twelfth is mirrored again and again */
  const fold = (a, n) => { const w = a / SECTOR, k = Math.floor(w + 1e-9), f = Math.max(0, w - k), t = (k % 2 ? 1 - f : f) * n, j = Math.min(n - 1, Math.floor(t + 1e-9)); return [j, Math.max(0, t - j)]; };
  const angles = (open) => { const from = open ? 3 : 0, m = (12 - from) * FINE; return Array.from({ length: m + 1 }, (_, k) => from * SECTOR + (k * SECTOR) / FINE); };
  /* the point q at an angle: a smooth curve through the planes, mirrored at both ends of the twelfth */
  function between(planes, q, j, f) {
    const n = planes.length - 1, P = (k) => planes[k < 0 ? -k : k > n ? 2 * n - k : k].p[q]; if (f < 1e-9) return P(j); if (f > 1 - 1e-9) return P(j + 1); const a = n > 1 ? P(j - 1) : P(j + 1), b = P(j), c = P(j + 1), d = n > 1 ? P(j + 2) : P(j), g = (x) => { const lo = Math.min(b[x], c[x]), hi = Math.max(b[x], c[x]), v = b[x] + 0.5 * f * (c[x] - a[x] + f * (2 * a[x] - 5 * b[x] + 4 * c[x] - d[x] + f * (3 * (b[x] - c[x]) + d[x] - a[x]))), room = 0.15 * (hi - lo) + 1e-9; return Math.max(lo - room, Math.min(hi + room, v)); };
    return [Math.max(0, g(0)), g(1)];
  }
  const round = (r, z, a) => [r * Math.cos(a), r * Math.sin(a), z];
  /* below the head: pieces { d, l } from the head down, the last one with a small chamfer */
  function stem(below) { const l = []; let z = 0; below.forEach((q, i) => { const r = q.d / 2, c = i === below.length - 1 ? Math.min(0.08 * q.d, q.l / 3) : 0; l.push([r, z], [r, z - q.l + c]); z -= q.l; if (c) l.push([r - c, z], [0, z]); }); return l; }
  /* the two cut faces of something swept: a flat area with its outline [[r, z]...] */
  const slab = (lines) => lines.map(([line, a, side]) => ({ line, a, side }));
  function shape(body, job, opts = {}) {
    const open = opts.open !== false, N = body.nr + 1, n = body.planes.length - 1, A = angles(open), line = Array.from({ length: N }, (_, i) => i).concat(Array.from({ length: body.nz }, (_, k) => body.nr + (k + 1) * N), Array.from({ length: body.nr }, (_, i) => body.nz * N + body.nr - 1 - i));
    const J = A.map((a) => fold(a, n)), parts = { skin: skin(A.map((a, k) => line.map((q) => round(...between(body.planes, q, ...J[k]), a))), (k, i) => [J[k][0], J[k][1], line[i]], true, !open), cut: null, stem: null, stemCut: [] };
    if (open) {
      const c = { pos: [], nor: [], idx: [], at: [] };
      for (const [j, a, s] of [[n, 3 * SECTOR, 1], [0, 0, -1]]) { const base = c.pos.length / 3; body.planes[j].p.forEach(([r, z], q) => { c.pos.push(...round(r, z, a)); c.nor.push(...(s > 0 ? [1, 0, 0] : [0, 1, 0])); c.at.push([Math.min(j, n - 1), j === n ? 1 : 0, q]); }); for (let k = 0; k < body.nz; k++) for (let i = 0; i < body.nr; i++) { const q = base + i + k * N; c.idx.push(q, q + 1, q + 1 + N, q, q + 1 + N, q + N); } }
      parts.cut = c;
    }
    const low = (opts.below || []).filter((q) => q.d > 0 && q.l > 0); if (low.length) { const l = stem(low); parts.stem = skin(A.map((a) => l.map(([r, z]) => round(r, z, a))), null, false, !open); if (open) parts.stemCut = slab([[[[0, 0], ...l], 3 * SECTOR, 1], [[[0, 0], ...l], 0, -1]]); parts.low = l; }
    return parts;
  }
  /* a value of the calculation at the points of a part; straight between the planes, never more than was calculated */
  const values = (body, part, key, none = 0) => part.at.map(([j, f, q]) => { const a = body.planes[j][key], b = body.planes[Math.min(j + 1, body.planes.length - 1)][key]; return a ? a[q] * (1 - f) + (b ? b[q] : a[q]) * f : none; });
  /* what stands under the head in this blow */
  const under = (job, f) => (f.kind === 'extrude' ? [] : job.under && job.under.length ? job.under : job.head && job.head.pot ? [] : [{ d: job.shank || job.d, l: job.d }]);

  /* ---------------- the tools of a blow, as the calculation has them ---------------- */
  function toolLines(sim, job, f) {
    const FT = load('ForgeTools', './forge-tools.js'), run = sim.runs[f.blow], q = job.blows.find((x) => x.station === run.station), T = FT.outlines(q), rim = FT.rimOf(run, T, f.way), ex = f.kind === 'extrude', wide = ex ? T.outer : job.outer, low = under(job, f), hole = low.length ? low[0].d / 2 : 0, deep = low.reduce((s, p) => s + p.l, 0);
    const top = rim + Math.max(...T.punch(0).map((p) => p[1]), 0) + (ex ? 1.2 * wide : 0.55 * wide), punch = (t) => { const l = T.punch(t).map(([r, z]) => [r, z + rim]); return [[l[0][0], top], ...l, ...(l[l.length - 1][0] > 1e-6 ? [[0, l[l.length - 1][1]]] : []), [0, top]]; };
    let d = T.die || [[0, 0], [wide, 0]]; const foot = ex ? 0 : -Math.max(0.5 * wide, deep + 2); if (!ex) { const i = d.findIndex((p) => p[0] >= hole - 1e-6); d = [[hole, 0], ...d.slice(Math.max(0, i)).filter((p) => p[0] > hole + 1e-3 || p[1] > 1e-6)]; } const end = d[d.length - 1], die = [[d[0][0], foot], ...d, ...(ex ? [] : []), [end[0], foot]];
    return { punch, die: () => die, top, foot, wide: Math.max(wide, end[0]) };
  }
  function toolShape(line) {
    const A = angles(true), t = (a) => { const [j, f] = fold(a, 1); return (j + f) * SECTOR; }, L = A.map((a) => line(t(a))), closed = L.map((l) => [...l, l[0]]);
    return { skin: skin(A.map((a, k) => closed[k].map(([r, z]) => round(r, z, a))), null, false), cut: slab([[L[0], 3 * SECTOR, 1], [L[L.length - 1], 0, -1]]) };
  }

  /* ---------------- the picture ---------------- */
  let gl = null, dead = false, keep = null;
  const lin = (c) => new THREE.Color(c).convertSRGBToLinear();
  function studio(r) {      // bright panels round the part: what a polished face mirrors
    const s = new THREE.Scene(); s.background = lin(0xa3aab2); const put = (x, y, z, w, h, d, v) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(v, v, v) })); m.position.set(x, y, z); s.add(m); };
    put(0, 0, 9, 8, 8, 0.2, 3.2); put(-9, 3, 2, 0.2, 7, 6, 2.2); put(9, 4, 1, 0.2, 4, 7, 1.5); put(2, 10, 3, 6, 0.2, 4, 1.7); put(0, 0, -8, 20, 20, 0.2, 0.22); put(-4, 9, -1, 1.5, 0.2, 8, 0.04); put(6, 7, 0, 1.5, 0.2, 8, 0.05); put(0, -9, 1, 4, 0.2, 9, 0.9);
    const g = new THREE.PMREMGenerator(r), t = g.fromScene(s, 0.035).texture; g.dispose(); return t;
  }
  function start() {
    if (gl || dead) return gl; if (typeof THREE === 'undefined' || typeof document === 'undefined') { dead = true; return null; }
    try {
      const r = new THREE.WebGLRenderer({ antialias: true, alpha: true }); r.outputEncoding = THREE.sRGBEncoding; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.setPixelRatio(1); r.setClearColor(0xffffff, 0);
      const scene = new THREE.Scene(); scene.environment = studio(r); const key = new THREE.DirectionalLight(0xffffff, 0.8); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.radius = 9; scene.add(key, key.target);
      r.domElement.addEventListener('webglcontextlost', () => { gl = null; keep = null; }); gl = { r, scene, key, cam: new THREE.PerspectiveCamera(24, 1, 0.1, 1000), box: null };
    } catch (e) { dead = true; gl = null; } return gl;
  }
  const geo = (p, vals) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(p.nor, 3)); if (vals) g.setAttribute('uv', new THREE.Float32BufferAttribute(vals.flatMap((v) => [Math.max(0.002, Math.min(0.998, v)), 0.5]), 2)); g.setIndex(p.idx); return g; };
  function flat({ line, a }) { const g = new THREE.ShapeGeometry(new THREE.Shape(line.map(([r, z]) => new THREE.Vector2(r, z)))), p = g.attributes.position, m = g.attributes.normal, s = a > 0.1; for (let i = 0; i < p.count; i++) { const [x, y, z] = round(p.getX(i), p.getY(i), a); p.setXYZ(i, x, y, z); m.setXYZ(i, s ? 1 : 0, s ? 0 : 1, 0); } return g; }
  const edge = ({ line, a }, shut = true) => new THREE.BufferGeometry().setFromPoints([...line, ...(shut ? [line[0]] : [])].map(([r, z]) => new THREE.Vector3(...round(r, z, a))));
  let bar = null; const ramp = () => { if (bar) return bar; const c = document.createElement('canvas'), FT = load('ForgeTools', './forge-tools.js'); c.width = 512; c.height = 1; const g = c.getContext('2d'); for (let i = 0; i < 512; i++) { g.fillStyle = FT.colour(i / 511); g.fillRect(i, 0, 1, 1); } bar = new THREE.CanvasTexture(c); bar.encoding = THREE.sRGBEncoding; bar.minFilter = THREE.LinearFilter; bar.generateMipmaps = false; return bar; };
  const wipe = (o) => o && o.traverse((m) => { if (m.geometry) m.geometry.dispose(); if (m.material) m.material.dispose(); });
  /* look: 'metal' steel, the result on the cut (default) | 'plain' steel everywhere | 'result' the result everywhere */
  function build(sim, job, f, view, scaleOf) {
    const box = new THREE.Group(), open = view.open !== false, look = view.look || 'metal', s = shape(f.body, job, { open, below: under(job, f) }), two = { side: THREE.DoubleSide };
    const steel = () => new THREE.MeshStandardMaterial({ color: lin(0xdde1e6), metalness: 1, roughness: 0.3, ...two }), sawn = () => new THREE.MeshStandardMaterial({ color: lin(0xb9c0c8), metalness: 0.25, roughness: 0.75, envMapIntensity: 0.55, ...two }), add = (g, m, sh = true) => { const o = new THREE.Mesh(g, m); o.castShadow = sh; o.receiveShadow = sh; box.add(o); return o; }, wire = (g, c = 0x1f2937, o = 0.75) => box.add(new THREE.Line(g, new THREE.LineBasicMaterial({ color: c, transparent: o < 1, opacity: o })));
    const shown = (p, mats) => {      // three groups: as calculated, torn, below the limit that was set
      const v = values(f.body, p, scaleOf.key, scaleOf.none).map(scaleOf.norm), cr = values(f.body, p, 'cracked'), part = [[], [], []]; for (let i = 0; i < p.idx.length; i += 3) { const t = [p.idx[i], p.idx[i + 1], p.idx[i + 2]], k = t.some((q) => cr[q] > 0.5) ? 1 : scaleOf.cut > 0 && (v[t[0]] + v[t[1]] + v[t[2]]) / 3 < scaleOf.cut ? 2 : 0; part[k].push(...t); }
      part.forEach((idx, k) => { if (idx.length) add(geo({ ...p, idx }, v), mats[k](), mats.shadow !== false); });
    };
    const dark = () => new THREE.MeshStandardMaterial({ color: lin(0x1f2937), roughness: 0.9, ...two }), dim = () => new THREE.MeshStandardMaterial({ color: lin(0x475569), roughness: 0.8, ...two });
    if (look === 'result') shown(s.skin, [() => new THREE.MeshStandardMaterial({ map: ramp(), roughness: 0.6, metalness: 0, envMapIntensity: 0.38, ...two }), dark, dim]); else shown({ ...s.skin }, [steel, dark, steel]);
    if (s.cut) { if (look === 'plain') add(geo(s.cut), sawn()); else shown(s.cut, Object.assign([() => new THREE.MeshBasicMaterial({ map: ramp(), toneMapped: false, ...two }), dark, dim], { shadow: false })); }
    if (s.stem) add(geo(s.stem), steel()); for (const c of s.stemCut) { add(flat(c), sawn()); wire(edge(c, false)); }
    if (open) { const N = f.body.nr + 1, ring = Array.from({ length: f.body.nz }, (_, k) => f.body.nr + (k + 1) * N), l = Array.from({ length: N }, (_, i) => i).concat(ring, Array.from({ length: f.body.nr }, (_, i) => f.body.nz * N + f.body.nr - 1 - i)); for (const [j, a] of [[f.body.planes.length - 1, 3 * SECTOR], [0, 0]]) wire(edge({ line: l.map((q) => f.body.planes[j].p[q]), a })); if (view.field === 'fibers') for (const fib of f.body.fibers || []) for (const a of [0, 3 * SECTOR]) wire(edge({ line: fib.map(([r, z]) => [r, z]), a: a || 0 }, false), 0xffffff, 1); }
    if (view.tools) { const T = toolLines(sim, job, f); for (const [line, c, cut] of [[T.punch, 0x8d959e, 0x9db7cf], [T.die, 0x7c848d, 0xcdb89a]]) { const t = toolShape(line); add(geo(t.skin), new THREE.MeshStandardMaterial({ color: lin(c), metalness: 1, roughness: 0.28, ...two })); for (const q of t.cut) { add(flat(q), new THREE.MeshStandardMaterial({ color: lin(cut), metalness: 0, roughness: 0.85, envMapIntensity: 0.7, ...two })); wire(edge(q)); } } }
    return box;
  }
  /* the room the step takes: it changes evenly while a blow is played */
  function room(sim, job, f, tools) {
    const R = [], lo = [], hi = []; for (const pl of f.body.planes) for (const [r, z] of pl.p) { R.push(r); lo.push(z); hi.push(z); } const low = under(job, f).reduce((s, q) => s + q.l, 0), q = { r: Math.max(...R), lo: Math.min(...lo) - low, hi: Math.max(...hi) };
    if (tools) { const T = toolLines(sim, job, f); q.r = Math.max(q.r, T.wide); q.lo = Math.min(q.lo, T.foot); q.hi = Math.max(q.hi, T.top); } return q;
  }
  function paint(cv, sim, job, view = {}) {
    const G = start(); if (!G) return false; const FT = load('ForgeTools', './forge-tools.js'), all = FT.steps(sim), i = Math.max(0, Math.min(all.length - 1, view.step == null ? all.length - 1 : view.step)), f = all[i], S = FT.scaleOf(sim, job, view), w = cv.width, h = cv.height;
    try {
      const open = view.open !== false, key = [i, open, S.key, view.field, S.cut, view.look || 'metal', !!view.tools].join('|'); if (!keep || keep.sim !== sim || keep.key !== key) { if (G.box) { G.scene.remove(G.box); wipe(G.box); } G.box = build(sim, job, f, view, S); G.scene.add(G.box); const q = room(sim, job, f, view.tools); const floor = new THREE.Mesh(new THREE.PlaneGeometry(40 * q.r, 40 * q.r), new THREE.ShadowMaterial({ opacity: 0.13 })); floor.position.z = q.lo - 0.02 * q.r; floor.receiveShadow = true; G.box.add(floor); keep = { sim, key, q, floor }; }
      const q = keep.q, a = view.turn == null ? 0.55 : view.turn, b = view.tilt == null ? 0.45 : view.tilt, mid = new THREE.Vector3(0, 0, (q.lo + q.hi) / 2), eye = new THREE.Vector3(Math.sin(a) * Math.cos(b), Math.cos(a) * Math.cos(b), Math.sin(b)), side = new THREE.Vector3(-Math.cos(a), Math.sin(a), 0), up = new THREE.Vector3().crossVectors(eye, side), c = G.cam; c.aspect = w / h; c.fov = 24;
      const ty = Math.tan((c.fov * Math.PI) / 360) * 0.84, tx = Math.tan((c.fov * Math.PI) / 360) * c.aspect * 0.92; let D = 0; for (let k = 0; k < 48; k++) { const t = (k * Math.PI) / 12, p = new THREE.Vector3(q.r * Math.cos(t), q.r * Math.sin(t), k < 24 ? q.lo : q.hi).sub(mid), z = p.dot(eye); D = Math.max(D, z + Math.abs(p.dot(side)) / tx, z + Math.abs(p.dot(up)) / ty); } const big = Math.hypot(q.r, (q.hi - q.lo) / 2);
      c.zoom = view.zoom || 1; c.near = Math.max(0.05 * big, D - 2.5 * big); c.far = D + 30 * big; c.position.copy(mid).addScaledVector(eye, D); c.up.copy(up); c.lookAt(mid); c.updateProjectionMatrix();
      keep.floor.visible = b > 0.06; const L = G.key, d = new THREE.Vector3().addScaledVector(eye, 0.5).addScaledVector(side, -0.55).add(new THREE.Vector3(0, 0, 1.35)).normalize(); L.position.copy(mid).addScaledVector(d, 5 * big); L.target.position.copy(mid); L.target.updateMatrixWorld(); Object.assign(L.shadow.camera, { left: -1.5 * big, right: 1.5 * big, top: 1.5 * big, bottom: -1.5 * big, near: big, far: 12 * big }); L.shadow.camera.updateProjectionMatrix(); L.shadow.normalBias = 0.012 * big; L.shadow.bias = -0.0008;
      const size = G.r.getSize(new THREE.Vector2()); if (size.x !== w || size.y !== h) G.r.setSize(w, h, false); G.r.render(G.scene, c); if (G.r.getContext().isContextLost()) { gl = null; keep = null; return false; }
      const g = cv.getContext('2d'), sky = g.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, '#ffffff'); sky.addColorStop(1, '#e9edf1'); g.fillStyle = sky; g.fillRect(0, 0, w, h); g.drawImage(G.r.domElement, 0, 0, w, h); return { step: i, count: all.length, faces: keep.sim ? G.r.info.render.triangles : 0, real: true };
    } catch (e) { dead = true; if (typeof console !== 'undefined') console.warn('Picture without light and shadow:', e.message); return false; }
  }
  return { shape, values, under, toolLines, toolShape, paint, ready: () => Boolean(start()) };
})();
if (typeof window !== 'undefined') window.RealView = RealView;
if (typeof self !== 'undefined') self.RealView = RealView;
if (typeof module !== 'undefined') module.exports = RealView;
