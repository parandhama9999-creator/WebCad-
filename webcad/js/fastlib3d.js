/* Cadora — 3D solids for the Fastener & Tool library.
 * Each part is built in the same position as its 2D drawing: fasteners along the X axis (bearing face at x = 0,
 * head towards -X), tooling along the Y axis (base at y = 0). Insert from the library with "Insert as: 3D solid",
 * or from scripts: cad.part3d('hexBolt', { size: 'M12', L: 50 }, x, y). */
'use strict';

(() => {
  const FL = window.FastLib, C = CSG3;
  const TAU = 2 * Math.PI;
  const SEG = () => Math.max(24, Math.min(96, (window.WebCAD && WebCAD.S.facetres) || 48));
  const B = (op, a, b) => C.boolean(op, a, b);
  const U = (...ms) => ms.filter(Boolean).reduce((a, b) => (a ? B('union', a, b) : b), null);
  const S = (a, ...bs) => bs.filter(Boolean).reduce((m, b) => B('subtract', m, b), a);
  const X = (a, b) => B('intersect', a, b);
  /* revolve a closed (x = axial, y = radius >= 0) profile about the X axis */
  const revX = (prof, ang = TAU) => C.revolve(clean2(prof), [0, 0], [1, 0], ang, SEG());
  /* revolve a closed (x = radius >= 0, y = axial) profile about the Y axis */
  const revY = (prof, ang = TAU) => C.revolve(clean2(prof), [0, 0], [0, 1], ang, SEG());
  const clean2 = (p) => { const o = []; for (const q of p) if (!o.length || Math.hypot(q[0] - o[o.length - 1][0], q[1] - o[o.length - 1][1]) > 1e-9) o.push(q); if (o.length > 2 && Math.hypot(o[0][0] - o[o.length - 1][0], o[0][1] - o[o.length - 1][1]) < 1e-9) o.pop(); return o; };
  const MAPX = [0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 1];     // (a, b, c) -> (c, a, b): extrusion axis becomes X
  /* prism along X between x0 and x1 with cross-section loop in (y, z) */
  const prismX = (loop, x0, x1) => C.transform(C.extrude(loop, Math.min(x0, x1), Math.abs(x1 - x0)), MAPX);
  const cylX = (r, x0, x1) => revX([[x0, 0], [x1, 0], [x1, r], [x0, r]]);
  const cylZ = (cx, cy, r, z0, z1) => C.cylinder(cx, cy, Math.min(z0, z1), r, Math.abs(z1 - z0), SEG());
  const poly = (n, R, rot = 0) => Array.from({ length: n }, (_, i) => { const a = rot + i * TAU / n; return [R * Math.cos(a), R * Math.sin(a)]; });
  const star = (n, R, r, rot = 0) => Array.from({ length: 2 * n }, (_, i) => { const a = rot + i * Math.PI / n, rr = i % 2 ? r : R; return [rr * Math.cos(a), rr * Math.sin(a)]; });
  const lobes = (A, n = 6) => Array.from({ length: 72 }, (_, i) => { const a = i / 72 * TAU, rr = A / 2 * (0.78 + 0.22 * Math.cos(n * a)); return [rr * Math.cos(a), rr * Math.sin(a)]; });
  const rotX = (m, deg) => C.transform(m, Solid3D.rotateAxis([0, 0, 0], [1, 0, 0], deg * Math.PI / 180));
  const move = (m, x, y, z) => C.transform(m, Solid3D.translate(x, y, z));
  /* points on a dome arc from (x0, h) to (x0 - k, 0)  (k > 0: dome towards -X) */
  function domePts(x0, h, k, n = 12) {
    const kk = Math.abs(k), xc = (h * h - kk * kk) / (2 * kk), R = xc + kk, a0 = Math.atan2(h, -xc), sg = k > 0 ? 1 : -1;
    return Array.from({ length: n + 1 }, (_, i) => { const t = a0 + (Math.PI - a0) * i / n; return [x0 + sg * (xc + R * Math.cos(t)), R * Math.sin(t)]; });
  }
  /* hex prism along X with a 30° chamfer on the x0 end (corners up, like the side view) */
  function hexHead(x0, x1, s, both = false) {
    const e = s * 2 / Math.sqrt(3), R = e / 2 + 1e-3, rc = 0.95 * s / 2, c = (R - rc) * Math.tan(Math.PI / 6);
    const prism = prismX(poly(6, e / 2, 0), x0, x1);
    const lo = Math.min(x0, x1), hi = Math.max(x0, x1);
    const prof = both ? [[lo, 0], [lo, rc], [lo + c, R], [hi - c, R], [hi, rc], [hi, 0]] : (x0 < x1 ? [[lo, 0], [lo, rc], [lo + c, R], [hi, R], [hi, 0]] : [[lo, 0], [lo, R], [hi - c, R], [hi, rc], [hi, 0]]);
    return X(prism, revX(prof));
  }
  function squareHead(x0, x1, s) { const R = s / Math.SQRT2; return X(prismX(poly(4, R, Math.PI / 4), x0, x1), revX([[x0, 0], [x0, 0.95 * R], [x0 + (x1 - x0) * 0.15, R + 1e-3], [x1, R + 1e-3], [x1, 0]])); }
  const flange = (x0, x1, dc) => revX([[x0, 0], [x0, dc / 2 * 0.86], [x0 + (x1 - x0) * 0.6, dc / 2], [x1, dc / 2], [x1, 0]]);

  /* ---------------- screws & bolts ---------------- */
  function screw3D(part) {
    const sh = part.shape, p = sh, { D, k, d, csk, none, topX, hd, L } = sh;
    const xs = csk ? k : 0;
    let up = sh.up.slice();
    const shank = revX([[xs, 0], ...up, [up[up.length - 1][0], 0]]);
    let head = null;
    switch (p.head) {
      case 'Hex': head = hexHead(-k, 0, D); break;
      case 'Square': head = squareHead(-k, 0, D); break;
      case 'Hex flange': head = U(flange(-hd.c, 0, hd.dc), hexHead(-k, -hd.c + 1e-3, D)); break;
      case '12-point flange': head = U(flange(-hd.c, 0, hd.dc), prismX(star(12, D / 2 / Math.cos(Math.PI / 12), D / 2 * 0.9, Math.PI / 2), -k, -hd.c + 1e-3)); break;
      case 'External hexalobular flange (E-Torx)': head = U(flange(-hd.c, 0, hd.dc), prismX(lobes(D * 1.1), -k, -hd.c + 1e-3)); break;
      case 'Socket cap': case 'Low socket cap': case 'Cheese': { const c = Math.min(0.08 * D, 0.8); head = revX([[-k, 0], [-k, D / 2 - c], [-k + c, D / 2], [0, D / 2], [0, 0]]); break; }
      case 'Pan': head = revX([[-k, 0], [-k, D * 0.36], [-k * 0.55, D / 2], [0, D / 2], [0, 0]]); break;
      case 'Button': case 'Truss': case 'Round / dome': head = revX([[0, 0], [0, D / 2], ...domePts(0, D / 2, k).slice(1)]); break;
      case 'Countersunk 90°': case 'Countersunk 100° (aerospace)': head = revX([[0, 0], [0, D / 2], [k, d / 2], [k, 0]]); break;
      case 'Raised countersunk': head = U(revX([[0, 0], [0, D / 2], [k, d / 2], [k, 0]]), revX([[0, 0], ...domePts(0, D / 2, hd.f).reverse()])); break;
      case 'T-head': head = C.box(-k, -D / 2, -0.45 * d, 0, D / 2, 0.45 * d); break;
      default: head = null;
    }
    let m = head ? B('union', shank, head) : shank;
    // drive recess
    const drive = p.drive || 'None';
    const sd = +p.driveSize > 0 ? +p.driveSize : (/Socket cap/.test(p.head) ? 0.8 * d : 0.6 * d);
    const dep = Math.min(Math.max(k, d * 0.6) * (none ? 1 : 0.6), (L - xs) * 0.5) || d * 0.5;
    const x0 = topX - 0.01, x1 = topX + dep;
    const cuts = [];
    if (drive === 'Hex socket' || drive === 'Hex socket + slot') cuts.push(prismX(poly(6, sd / Math.sqrt(3), Math.PI / 6), x0, x1));
    if (drive === 'Hexalobular (Torx)') cuts.push(prismX(lobes(sd * 1.1), x0, x1));
    if (drive === 'Square (Robertson)') cuts.push(prismX(poly(4, sd * 0.75 / Math.SQRT2, Math.PI / 4), x0, x1));
    if (drive === 'Phillips' || drive === 'Pozidriv') { const l = Math.min(D * 0.62, 1.2 * d) / 2, w = Math.max(0.3, 0.14 * d) / 2, dp = Math.min(D * 0.28, d * 0.5); cuts.push(C.box(x0, -l, -w, topX + dp, l, w), C.box(x0, -w, -l, topX + dp, w, l)); }
    if (drive === 'Slotted' || drive === 'Hex socket + slot') { const n = Math.max(0.6, 0.25 * d), sdp = Math.max(0.4 * Math.abs(k || d), 0.3 * d), R = Math.max(D, d) / 2 + 1; cuts.push(C.box(x0, -n / 2, -R, topX + sdp, n / 2, R)); }
    if (p.cotter) { const dh = Math.max(1, 0.28 * d), xh = L - sh.P - 1.5 * dh; cuts.push(cylZ(xh, 0, dh / 2, -d, d)); }
    if (p.lockwire && !none) { const dw = Math.max(0.8, 0.15 * d); cuts.push(cylZ(-k / 2, 0, dw / 2, -D, D)); }
    for (const c of cuts) m = B('subtract', m, c);
    return m;
  }

  /* ---------------- nuts ---------------- */
  function nut3D(p, part) {
    const t = FL.thread(p.thread || 'M10'), d = t.d, d3 = d - 1.2269 * t.P, hx = FL.hexAF(t), type = p.type || 'Hex';
    const s = +p.s > 0 ? +p.s : type === 'Wheel nut, 60° cone' ? (d >= 14 ? 19 : 17) : type === 'All-metal prevailing torque (aircraft)' ? Math.round(hx.s * 0.9 * 2) / 2 : hx.s;
    const mDef = { 'Hex': 0.84 * d, 'Hex thin (jam)': 0.5 * d, 'Hex flange': d, 'Nylon-insert lock (ISO 10511 / DIN 985)': 1.2 * d, 'All-metal prevailing torque (aircraft)': 0.85 * d, 'Castle / slotted (DIN 935)': 1.2 * d,
      'Domed cap / acorn (DIN 1587)': 1.8 * d, 'Square': 0.8 * d, 'Weld nut (DIN 929)': 0.8 * d, 'Wheel nut, 60° cone': 1.6 * d, 'Anchor / plate nut (2-lug)': 1.3 * d, 'Blind rivet nut (rivnut)': 2 * d }[type];
    let m = +p.m > 0 ? +p.m : mDef;
    const tb = FL.tables.nut && Object.values(FL.tables.nut.rows).find((r) => Math.abs(+r[0] - d) < 1e-6);
    if (type === 'Hex' && !(+p.m > 0) && tb) m = +tb[3];
    const bore = (x0, x1) => cylX(d3 / 2, x0, x1);
    switch (type) {
      case 'Hex flange': { const c = 0.25 * d; return S(U(flange(0, c, 2.15 * d), hexHead(m, c - 1e-3, s)), bore(-1, m + 1)); }
      case 'Nylon-insert lock (ISO 10511 / DIN 985)': { const h1 = 0.75 * m; return S(U(hexHead(0, h1, s, true), revX([[h1 - 1e-3, 0], [h1 - 1e-3, s * 0.47], [m - 0.1 * d, s * 0.47], [m, s * 0.4], [m, 0]])), bore(-1, m + 1)); }
      case 'All-metal prevailing torque (aircraft)': return S(U(hexHead(0, m * 0.8, s, true), X(hexHead(m * 0.8 - 1e-3, m, s * 0.95), revX([[m * 0.8 - 1e-3, 0], [m * 0.8 - 1e-3, s * 0.6], [m, s * 0.48], [m, 0]]))), bore(-1, m + 1));
      case 'Castle / slotted (DIN 935)': {
        const h1 = 0.75 * m, n = Math.max(0.8, 0.25 * d) + 0.4;
        let body = U(hexHead(0, h1, s, true), cylX(s * 0.45, h1 - 1e-3, m));
        const slot = C.box(h1 + (m - h1) * 0.25, -s, -n / 2, m + 1, s, n / 2);
        for (const a of [0, 60, 120]) body = B('subtract', body, rotX(slot, a));
        return S(body, bore(-1, m + 1));
      }
      case 'Domed cap / acorn (DIN 1587)': { const h1 = 0.6 * m; return S(U(hexHead(0, h1, s, true), revX([[h1 - 1e-3, 0], [h1 - 1e-3, s * 0.48], ...domePts(h1 - 1e-3, s * 0.48, -(m - h1)).slice(1)])), bore(-1, h1 * 1.1)); }
      case 'Square': return S(squareHead(0, m, s), bore(-1, m + 1));
      case 'Weld nut (DIN 929)': {
        const e = s * 2 / Math.sqrt(3); let body = hexHead(0.1 * d + m * 0, m, s, true);
        for (let i = 0; i < 3; i++) { const a = Math.PI / 2 + i * TAU / 3; body = B('union', body, C.box(0, e * 0.36 * Math.cos(a) - 0.1 * d, e * 0.36 * Math.sin(a) - 0.1 * d, 0.1 * d + 1e-3, e * 0.36 * Math.cos(a) + 0.1 * d, e * 0.36 * Math.sin(a) + 0.1 * d)); }
        return S(body, bore(-1, m + 1));
      }
      case 'Wheel nut, 60° cone': { const e = s * 2 / Math.sqrt(3), Ds = Math.max(e * 0.95, 1.55 * d), hs = (Ds - d * 1.05) / 2 / Math.tan(Math.PI / 6); return S(U(revX([[0, 0], [0, d * 0.525], [hs, Ds / 2], [hs, 0]]), hexHead(m, hs - 1e-3, s)), bore(-1, m + 1)); }
      case 'Anchor / plate nut (2-lug)': {
        const tp = Math.max(0.8, 0.15 * d), Lp = 3.6 * d, wpl = 1.4 * d;
        const ob = []; for (let i = 0; i <= 12; i++) { const a = -Math.PI / 2 + Math.PI * i / 12; ob.push([Lp / 2 - wpl / 2 + wpl / 2 * Math.cos(a), wpl / 2 * Math.sin(a)]); } for (let i = 0; i <= 12; i++) { const a = Math.PI / 2 + Math.PI * i / 12; ob.push([-Lp / 2 + wpl / 2 + wpl / 2 * Math.cos(a), wpl / 2 * Math.sin(a)]); }
        let plate = prismX(ob, 0, tp);
        for (const y of [Lp * 0.36, -Lp * 0.36]) plate = B('subtract', plate, C.transform(cylX(0.18 * d, -1, tp + 1), Solid3D.translate(0, y, 0)));
        return S(U(plate, revX([[tp - 1e-3, 0], [tp - 1e-3, s * 0.5], [m - 0.2 * d, s * 0.5], [m, s * 0.42], [m, 0]])), bore(-1, m + 1));
      }
      case 'Blind rivet nut (rivnut)': { const od = d + 2.2 * Math.max(0.6, 0.18 * d), dk = 1.5 * od, k = 0.12 * od + 0.4; return revX([[-k, od / 2 * 0.7], [-k, dk / 2], [0, dk / 2], [0, od / 2], [m, od / 2], [m, d3 / 2], [m * 0.4, d3 / 2], [m * 0.4, od / 2 * 0.7]]); }
      default: return S(hexHead(0, m, s, true), bore(-1, m + 1));
    }
  }

  /* ---------------- washers ---------------- */
  function washer3D(p) {
    const t = FL.thread(p.thread || 'M10'), d = t.d, type = p.type || 'Plain';
    const d1 = +p.d1 > 0 ? +p.d1 : d + Math.max(0.2, 0.08 * d), d2 = +p.d2 > 0 ? +p.d2 : type.startsWith('Spring') ? 1.75 * d : type.startsWith('Disc') ? 2 * d : type.startsWith('Tooth') ? 1.8 * d : 2 * d;
    const h = +p.h > 0 ? +p.h : type.startsWith('Spring') ? 0.25 * d : type.startsWith('Disc') ? 0.06 * d2 : type.startsWith('Wave') ? 0.06 * d + 0.2 : type.startsWith('Tooth') ? 0.08 * d + 0.2 : 0.16 * d;
    const ring = (x0, x1, ri, ro) => revX([[x0, ri], [x1, ri], [x1, ro], [x0, ro]]);
    switch (type) {
      case 'Spring lock (split, DIN 127)': return S(ring(0, h, d1 / 2, d2 / 2), C.box(-1, d1 / 2 * 0.8, -0.3 * h, h + 1, d2, 0.3 * h));
      case 'Disc spring (Belleville, DIN 2093)': { const h0 = 0.035 * d2 + h; return revX([[0, d2 / 2], [h, d2 / 2], [h + h0, d1 / 2], [h0, d1 / 2]]); }
      case 'Countersunk / finishing': { const k = (d2 - d1) * 0.25; return revX([[0, d2 / 2], [h * 0.6, d2 / 2], [h * 0.6 + k, d1 / 2 * 1.1], [k, d1 / 2 * 1.1]]); }
      case 'Wedge-locking pair': return [ring(0, h, d1 / 2, d2 / 2), ring(h, 2 * h, d1 / 2, d2 / 2)];
      case 'Tab washer': return U(ring(0, h, d1 / 2, d2 / 2), C.box(0, -d2 / 2 - 0.8 * d, -0.4 * d, h, -d2 / 2 + 0.5, 0.4 * d));
      case 'Tooth lock, external (DIN 6798 A)': { const n = 10, ro = d2 / 2, rr = d1 / 2 + (d2 - d1) * 0.45; const pts = Array.from({ length: 4 * n }, (_, i) => { const a = i * Math.PI / 2 / n, r = (i % 4 === 1 || i % 4 === 2) ? ro : rr; return [r * Math.cos(a), r * Math.sin(a)]; }); return S(prismX(pts, 0, h), cylX(d1 / 2, -1, h + 1)); }
      case 'Tooth lock, internal (DIN 6798 J)': { const n = 8, ri = d1 / 2, rr = d1 / 2 + (d2 - d1) * 0.4; const pts = Array.from({ length: 4 * n }, (_, i) => { const a = i * Math.PI / 2 / n, r = (i % 4 === 1 || i % 4 === 2) ? ri : rr; return [r * Math.cos(a), r * Math.sin(a)]; }); return S(cylX(d2 / 2, 0, h), prismX(pts, -1, h + 1)); }
      default: return ring(0, h, d1 / 2, d2 / 2);
    }
  }

  /* ---------------- rivets & aerospace ---------------- */
  const plates3D = (x0, g, dh, w) => { const t1 = g / 2; return [[x0, x0 + t1], [x0 + t1, x0 + g]].map(([a, c]) => ({ mesh: S(C.box(a, -w, -w, c, w, w), cylX(dh / 2, a - 1, c + 1)), layer: 'PLATES', color: 8 })); };
  function solidRivet3D(p) {
    const d = +FL.tables.rivetDash.rows[p.dia][0], L = +p.len / 16 * 25.4, csk = /countersunk/.test(p.head);
    let head, k, D;
    if (csk) { D = 1.85 * d; k = (D - d) / 2 / Math.tan(50 * Math.PI / 180); head = [[0, 0], [0, D / 2], [k, d / 2]]; }
    else if (/Brazier/.test(p.head)) { D = 2.5 * d; k = 0.375 * d; const e = 0.1 * k; head = [[-k, 0], ...domePts(-e, D / 2, k - e).reverse().slice(1), [-e, D / 2], [0, D / 2], [0, d / 2]]; }
    else if (/Flat/.test(p.head)) { D = 2 * d; k = 0.25 * d; head = [[-k, 0], [-k, D / 2], [0, D / 2], [0, d / 2]]; }
    else if (/Round/.test(p.head)) { D = 1.75 * d; k = 0.75 * d; head = [[-k, 0], ...domePts(0, D / 2, k).reverse().slice(1), [0, d / 2]]; }
    else { D = 2 * d; k = 0.425 * d; const e = 0.25 * k; head = [[-k, 0], ...domePts(-e, D / 2, k - e).reverse().slice(1), [-e, D / 2], [0, D / 2], [0, d / 2]]; }
    const xs = csk ? k : 0;
    if (!p.installed) return revX([...head, [L, d / 2], [L, 0]]);
    const grip = Math.max(0.1, L - xs - 1.5 * d), xe = xs + grip, bt = 0.5 * d, bd = 1.5 * d;
    const rivet = revX([...head, [xe, d / 2], [xe, bd / 2], [xe + bt, bd / 2], [xe + bt, 0]]);
    return [rivet, ...plates3D(0, grip + xs, d * 1.02, Math.max(D, bd) * 1.6)];
  }
  function blindRivet3D(p) {
    const r = FL.row('rivet', p.size), d = r.d, dk = r.dk, k = r.k, dm = r.dm, L = +p.L, prot = +p.p, bore = dm + 0.1;
    const sleeve = S(revX([[-k, 0], ...domePts(0, dk / 2, k).reverse().slice(1), [0, d / 2], [L, d / 2], [L, 0]]), cylX(bore / 2, -k - 1, L + 1));
    const mh = Math.min(d * 0.92, dm * 1.6), mhl = Math.max(1, dm * 0.8);
    const mandrel = revX([[-k - prot, 0], [-k - prot, dm / 2], [L, dm / 2], [L, mh / 2], [L + mhl, mh / 2 * 0.8], [L + mhl, 0]]);
    return [sleeve, { mesh: mandrel, color: 8 }];
  }
  function pinCollar3D(p, kind) {
    const out = [];
    if (kind === 'hiLok') {
      const d = +FL.tables.pinDash.rows[p.dia][0], g = +p.grip, t = FL.nearestThread(d), csk = p.head === '100° flush';
      let D, k, head;
      if (csk) { D = 1.75 * d; k = (D - d) / 2 / Math.tan(50 * Math.PI / 180); head = [[0, 0], [0, D / 2], [k, d / 2]]; }
      else { D = 1.8 * d; k = 0.35 * d; head = [[-k, 0], [-k, D / 2 - 0.1 * d], [-k + 0.1 * d, D / 2], [0, D / 2], [0, d / 2]]; }
      const tl = 1.15 * d + 2, x2 = g + 0.1 * d, xe = x2 + tl, hx = 0.35 * d;
      let pin = revX([...head, [g, d / 2], [x2, t.d / 2], [xe - t.P, t.d / 2], [xe, t.d / 2 - t.P], [xe, 0]]);
      pin = B('subtract', pin, prismX(poly(6, hx * 2 / Math.sqrt(3), Math.PI / 6), xe - 0.6 * d, xe + 1));
      out.push(pin);
      const cD = 1.75 * t.d, cl = 0.9 * t.d + 1, fl = 2.1 * t.d, xc = g;
      let collar = revX([[xc, t.d / 2], [xc, fl / 2], [xc + 0.12 * t.d, fl / 2], [xc + 0.25 * t.d, cD / 2], [xc + cl, cD / 2], [xc + cl, t.d / 2]]);
      if (!p.installed) collar = B('union', collar, S(hexHead(xc + cl + 0.55 * t.d, xc + cl - 1e-3, 1.5 * t.d), cylX(t.d / 2, xc, xc + cl + t.d)));
      out.push({ mesh: collar, color: 4 });
      out.push(...plates3D(0, g, d, Math.max(D, fl) * 1.5));
    } else if (kind === 'lockBolt') {
      const d = +p.d, g = +p.grip, ng = Math.max(2, Math.round(+p.grooves)), pitch = 0.3 * d, csk = p.head === '100° flush', dr = 0.82 * d;
      let D, k, head;
      if (csk) { D = 1.75 * d; k = (D - d) / 2 / Math.tan(50 * Math.PI / 180); head = [[0, 0], [0, D / 2], [k, d / 2]]; }
      else { D = 2.1 * d; k = 0.4 * d; head = [[-k, 0], ...domePts(-0.1 * k, D / 2, 0.9 * k).reverse().slice(1), [-0.1 * k, D / 2], [0, D / 2], [0, d / 2]]; }
      const xl = g + 0.1 * d, xbn = xl + ng * pitch, up = [...head, [xl, d / 2]];
      for (let i = 0; i < ng; i++) { const x = xl + i * pitch; up.push([x + pitch * 0.25, dr / 2], [x + pitch * 0.6, dr / 2], [x + pitch * 0.85, d / 2], [x + pitch, d / 2]); }
      if (p.installed) up.push([xbn, d / 2], [xbn, 0]);
      else { const xend = xbn + 0.25 * d + 1.2 * d; up.push([xbn, d / 2], [xbn + 0.1 * d, 0.3 * d], [xbn + 0.25 * d, 0.3 * d], [xbn + 0.3 * d, 0.475 * d]); for (let x = xbn + 0.35 * d; x < xend - 0.2 * d; x += 0.25 * d) up.push([x, 0.475 * d], [x + 0.08 * d, 0.4 * d], [x + 0.16 * d, 0.475 * d]); up.push([xend, 0.475 * d], [xend, 0]); }
      out.push(revX(up));
      const cl = ng * pitch + 0.25 * d, cD = p.installed ? 1.45 * d : 1.7 * d;
      out.push({ mesh: revX(p.installed ? [[g, d / 2], [g, cD / 2], [g + cl, cD / 2], [g + cl, dr / 2 + 0.05], [g + 0.05, d / 2]] : [[g, d / 2 + 0.03 * d], [g, cD / 2 * 1.08], [g + cl * 0.15, cD / 2], [g + cl, cD / 2], [g + cl, d / 2 + 0.03 * d]]), color: 4 });
      out.push(...plates3D(0, g, d * 1.02, Math.max(D, cD) * 1.5));
    } else {
      const d = +FL.tables.rivetDash.rows[p.dia][0], g = +p.grip, csk = p.head === '100° flush', ds = 0.55 * d;
      let D, k, head;
      if (csk) { D = 1.85 * d; k = (D - d) / 2 / Math.tan(50 * Math.PI / 180); head = [[0, ds / 2 * 1.25], [0, D / 2], [k, d / 2]]; }
      else { D = 2 * d; k = 0.35 * d; head = [[-k, ds / 2 * 1.25], [-k, D / 2 * 0.8], [-k * 0.6, D / 2], [0, D / 2], [0, d / 2]]; }
      const bulbL = 0.75 * d, bulbD = 1.35 * d, xe = p.installed ? g : g + 1.4 * d;
      const sl = p.installed ? [...head, [g, d / 2], [g, bulbD / 2], [g + bulbL * 0.7, bulbD / 2 * 0.95], [g + bulbL, d / 2 * 0.95], [g + bulbL, ds / 2], [csk ? 0 : -k, ds / 2]] : [...head, [xe, d / 2], [xe, ds / 2], [csk ? 0 : -k, ds / 2]];
      out.push(revX(sl));
      const s0 = p.installed ? (csk ? 0 : -k) : -k - 2.2 * d, s1 = p.installed ? g + bulbL + 0.3 * d : xe + 0.35 * d;
      out.push({ mesh: p.installed ? cylX(ds / 2 - 0.01, s0, s1) : revX([[s0, 0], [s0, ds / 2 - 0.01], [s1, ds / 2 - 0.01], [s1, d * 0.48], [s1 + 0.3 * d, d * 0.48], [s1 + 0.3 * d, 0]]), color: 8 });
      out.push(...plates3D(0, g, d * 1.02, Math.max(D, bulbD) * 1.6));
    }
    return out;
  }

  /* ---------------- automotive, pins, inserts ---------------- */
  function wheelBolt3D(p) {
    const t = FL.thread(p.thread), d = t.d, L = +p.L, s = +p.s, k = +p.k, e = s * 2 / Math.sqrt(3), Ds = Math.max(e * 0.95, 1.55 * d), c = t.P;
    let seat, hs;
    if (p.seat === '60° cone') { hs = (Ds - d) / 2 / Math.tan(Math.PI / 6); seat = revX([[-hs, 0], [-hs, Ds / 2], [0, d / 2], [0, 0]]); }
    else if (/Spherical/.test(p.seat)) { const R = +p.seat.match(/\d+/)[0]; const pts = Array.from({ length: 9 }, (_, i) => { const y = Ds / 2 - (Ds - d) / 2 * i / 8; return [-(Math.sqrt(R * R - (d / 2) ** 2) - Math.sqrt(R * R - y * y)), y]; }); hs = -pts[0][0]; seat = revX([[-hs, 0], ...pts, [0, 0]]); }
    else { hs = 0.12 * d; seat = cylX(Ds / 2, -hs, 0); }
    return U(hexHead(-hs - k, -hs + 1e-3, s), seat, revX([[-1e-3, 0], [-1e-3, d / 2], [L - c, d / 2], [L, d / 2 - c], [L, 0]]));
  }
  function wheelStud3D(p) {
    const t = FL.thread(p.thread), d = t.d, L = +p.L, kd = +p.knurlD, kl = +p.knurlL, hd = +p.headD, hh = +p.headH, c = t.P;
    let knurl = cylX(kd / 2, -1e-3, kl);
    const n = Math.max(12, Math.round(kd * 2)), groove = C.box(-1, kd / 2 - 0.25, -0.12, kl + 1, kd / 2 + 1, 0.12);
    for (let i = 0; i < n; i += 1) knurl = B('subtract', knurl, rotX(groove, i * 360 / n));
    return U(cylX(hd / 2, -hh, 0), knurl, revX([[kl - 1e-3, 0], [kl - 1e-3, d / 2], [kl + L - c, d / 2], [kl + L, d / 2 - c], [kl + L, 0]]));
  }
  function banjo3D(p) {
    const t = FL.thread(p.thread), d = t.d, L = +p.L, pl = Math.min(+p.plain, L - 2 * t.P), bo = +p.bore, ch = +p.cross, s = +p.s, k = +p.k, d3 = d - 1.2269 * t.P, gd = d3 - 0.2, c = t.P;
    const shank = revX([[0, 0], [0, d / 2], [pl * 0.15, d / 2], [pl * 0.15, gd / 2], [pl * 0.85, gd / 2], [pl * 0.85, d / 2], [L - c, d / 2], [L, d / 2 - c], [L, 0]]);
    return S(U(hexHead(-k, 1e-3, s), shank), cylX(bo / 2, -k * 0.4, L + 1), cylZ(pl / 2, 0, ch / 2, -d, d));
  }
  function uBolt3D(p) {
    const t = FL.thread(p.thread), d = t.d, Wd = +p.W, H = +p.H, ri = Wd / 2, xc = ri + d / 2, path = [];
    const prof = Array.from({ length: 24 }, (_, i) => { const a = i / 24 * TAU; return [d / 2 * Math.cos(a), d / 2 * Math.sin(a)]; });
    if (p.shape === 'Round') {
      for (let i = 0; i <= 10; i++) path.push([-xc, -H + H * i / 10, 0]);
      for (let i = 1; i < 32; i++) { const a = Math.PI - Math.PI * i / 32; path.push([xc * Math.cos(a), xc * Math.sin(a), 0]); }
      for (let i = 0; i <= 10; i++) path.push([xc, -H * i / 10, 0]);
    } else {
      const r = Math.min(1.5 * d, Wd / 3) + d / 2;
      const cx = -xc + r, cy = -r + d / 2;
      for (let i = 0; i <= 10; i++) path.push([-xc, -H + (H + cy) * i / 10, 0]);
      for (let i = 1; i < 12; i++) { const a = Math.PI - Math.PI / 2 * i / 12; path.push([cx + r * Math.cos(a), cy + r * Math.sin(a), 0]); }
      for (let i = 0; i <= 8; i++) path.push([cx + (2 * xc - 2 * r) * i / 8, cy + r, 0]);
      for (let i = 1; i < 12; i++) { const a = Math.PI / 2 - Math.PI / 2 * i / 12; path.push([xc - r + r * Math.cos(a), cy + r * Math.sin(a), 0]); }
      for (let i = 0; i <= 10; i++) path.push([xc, cy - (H + cy) * i / 10, 0]);
    }
    return C.sweep(prof, path, false, [0, 0, 1]);
  }
  const stud3D = (part, p) => { const t = FL.thread(p.thread), d = t.d, L = +p.L, c = Math.min(t.P, d * 0.15), bm = p.type === 'Threaded rod' ? 0 : d * +p.type.match(/= ([\d.]+)/)[1]; return revX([[-bm, 0], [-bm, d / 2 - c], [-bm + c, d / 2], [L - c, d / 2], [L, d / 2 - c], [L, 0]]); };
  const dowel3D = (p) => { const d = +p.d, L = +p.L, c = Math.max(0.2, 0.12 * d); return revX([[0, 0], [0, d / 2 - c], [c, d / 2], [L - c, d / 2], [L, d / 2 - c], [L, 0]]); };
  const springPin3D = (p) => { const d = +p.d, L = +p.L, s = +p.s > 0 ? +p.s : 0.2 * d, c = 0.15 * d; return S(revX([[0, d / 2 - s], [0, d / 2 - c], [c, d / 2], [L - c, d / 2], [L, d / 2 - c], [L, d / 2 - s]]), C.box(-1, -0.09 * d, 0, L + 1, 0.09 * d, d)); };
  const clevis3D = (p) => { const d = +p.d, L = +p.L, dk = +p.dk > 0 ? +p.dk : 1.6 * d, k = +p.k > 0 ? +p.k : 0.3 * d + 0.5, dl = +p.dl > 0 ? +p.dl : Math.max(0.8, 0.3 * d), c = 0.1 * d, le = L - Math.max(1.2 * dl, 0.6 * d); return S(revX([[-k, 0], [-k, dk / 2], [0, dk / 2], [0, d / 2], [L - c, d / 2], [L, d / 2 - c], [L, 0]]), cylZ(le, 0, dl / 2, -d, d)); };
  function cotter3D(p) {
    const dn = +p.d, L = +p.L, w = 0.9 * dn, r = w / 4, eye = 2 * dn;
    const prof = Array.from({ length: 16 }, (_, i) => { const a = i / 16 * TAU; return [r * 1.9 * Math.cos(a), r * Math.sin(a)]; });
    const path = [];
    for (let i = 0; i <= 8; i++) path.push([L - (L) * i / 8, w / 4, 0]);
    const cx = -eye / 2 + 0.1 * dn, R = eye / 2;
    for (let i = 1; i < 24; i++) { const a = Math.PI / 2 + Math.PI * i / 24; path.push([cx + R * Math.cos(a), R * Math.sin(a) * 0.9 + 0, 0].map((v, k) => (k === 1 ? v : v))); }
    for (let i = 0; i <= 8; i++) path.push([L * 0.9 * i / 8, -w / 4, 0]);
    return C.sweep(prof, path, false, [0, 0, 1]);
  }
  function circlip3D(p, inner) {
    const d = +p.d, s = +p.s > 0 ? +p.s : 0.035 * d + 0.6, bw = +p.bw > 0 ? +p.bw : 0.09 * d + 1.2;
    const free = inner ? d * 1.06 : d * 0.93, rIn = inner ? free / 2 - bw : free / 2, rOut = inner ? free / 2 : free / 2 + bw;
    const gap = Math.max(0.12 * d, 2 * bw), a0 = Math.asin(Math.min(0.9, gap / 2 / rOut)) + 4 * Math.PI / 180, n = 64, pts = [];
    for (let i = 0; i <= n; i++) { const a = Math.PI / 2 + a0 + (TAU - 2 * a0) * i / n; pts.push([rOut * Math.cos(a), rOut * Math.sin(a)]); }
    for (let i = n; i >= 0; i--) { const a = Math.PI / 2 + a0 + (TAU - 2 * a0) * i / n; pts.push([rIn * Math.cos(a), rIn * Math.sin(a)]); }
    let ring = C.extrude(pts, 0, s);
    const lugR = 0.65 * bw + 0.6, hole = Math.max(0.8, 0.04 * d + 0.9);
    for (const sg of [1, -1]) {
      const ang = Math.PI / 2 + sg * (a0 + 12 * Math.PI / 180), rr = inner ? rIn - lugR * 0.4 : rOut + lugR * 0.4 - bw * 0.4;
      const cx = rr * Math.cos(ang), cy = rr * Math.sin(ang);
      ring = S(U(ring, C.cylinder(cx, cy, 0, lugR, s, 32)), C.cylinder(cx, cy, -1, hole / 2, s + 2, 24));
    }
    return ring;
  }
  function coil3D(p) {
    const t = FL.thread(p.thread), d = t.d, Pt = t.P, Ln = d * +p.len, Dsti = d + 1.3 * Pt, w = 0.65 * Pt, R = Dsti / 2 - w * 0.45;
    const turns = Ln / Pt, n = Math.ceil(turns * 36), path = [];
    for (let i = 0; i <= n; i++) { const a = i / n * turns * TAU; path.push([R * Math.cos(a), -Pt * 0.5 - (Ln - Pt) * i / n, R * Math.sin(a)]); }
    const prof = [[-w / 2, 0], [0, w / 2], [w / 2, 0], [0, -w / 2]];
    return C.sweep(prof, path, false, [0, 1, 0]);
  }
  function keyInsert3D(p) {
    const t = FL.thread(p.thread), d = t.d, L = +p.L, De = +p.ext > 0 ? +p.ext : d + 4 + 0.15 * d, d3 = d - 1.2269 * t.P, kw = Math.max(1, 0.1 * De), kl = 0.35 * L, n = +p.keys;
    let m = revY([[d3 / 2, 0], [d3 / 2, -L], [De / 2, -L], [De / 2, 0]]);
    for (let i = 0; i < n; i++) { const a = Math.PI / 4 + i * TAU / n; const key = C.box(De / 2 - 0.3, -kl, -kw / 2, De / 2 + 0.4, 0, kw / 2); m = B('union', m, C.transform(key, Solid3D.rotateAxis([0, 0, 0], [0, 1, 0], -a))); }
    return m;
  }

  /* ---------------- registry ---------------- */
  const BUILD = {
    screw: screw3D, setScrew: screw3D, buttonScrew: screw3D, panScrew: screw3D, tappingScrew: screw3D, flangeBolt: screw3D, nas12pt: screw3D, anBolt: screw3D,
    hexBolt: (part, p) => screw3D(FL.make('screw', { thread: matchThread(p.size), L: p.L, head: 'Hex', headD: FL.row('hexBolt', p.size).s, headH: FL.row('hexBolt', p.size).k, shank: p.full ? 'Fully threaded' : 'Partly threaded', views: 'Side only' })),
    shcs: (part, p) => { const r = FL.row('shcs', p.size); return screw3D(FL.make('screw', { thread: matchThread(p.size), L: p.L, head: 'Socket cap', headD: r.dk, headH: r.k, drive: 'Hex socket', driveSize: r.s, shank: 'Partly threaded', views: 'Side only' })); },
    csk: (part, p) => { const r = FL.row('csk', p.size); return screw3D(FL.make('screw', { thread: matchThread(p.size), L: p.L, head: 'Countersunk 90°', headD: r.dk, headH: r.k, drive: 'Hex socket', driveSize: r.s, shank: 'Partly threaded', views: 'Side only' })); },
    nut: (part, p) => nut3D({ thread: matchThread(p.size), type: 'Hex' }), nutx: (part, p) => nut3D(p),
    washer: (part, p) => { const r = FL.row('washer', p.size); return washer3D({ thread: matchThread(p.size), type: 'Plain', d1: r.d1, d2: r.d2, h: r.h }); }, washerx: (part, p) => washer3D(p),
    rivet: (part, p) => blindRivet3D(p), solidRivet: (part, p) => solidRivet3D(p),
    hiLok: (part, p) => pinCollar3D(p, 'hiLok'), lockBolt: (part, p) => pinCollar3D(p, 'lockBolt'), structBlind: (part, p) => pinCollar3D(p, 'structBlind'),
    wheelBolt: (part, p) => wheelBolt3D(p), wheelStud: (part, p) => wheelStud3D(p), banjoBolt: (part, p) => banjo3D(p), uBolt: (part, p) => uBolt3D(p), stud: stud3D,
    dowelPin: (part, p) => dowel3D(p), springPin: (part, p) => springPin3D(p), clevisPin: (part, p) => clevis3D(p), cotterPin: (part, p) => cotter3D(p),
    circlipExt: (part, p) => circlip3D(p, false), circlipInt: (part, p) => circlip3D(p, true), coilInsert: (part, p) => coil3D(p), keyInsert: (part, p) => keyInsert3D(p),
    headingDie: (part) => revY(part.shape.revY[0]), headingPunch: (part) => revY(part.shape.revY[0]), extrusionDie: (part) => revY(part.shape.revY[0]), ejectorPin: (part) => revY(part.shape.revY[0]),
    upsetStages: (part) => part.shape.stages.map((s) => move(U(revY([[0, 0], [s.d0 / 2, 0], [s.d0 / 2, s.Ls], [0, s.Ls]]), revY([[0, s.Ls - 1e-3], [s.dia / 2, s.Ls - 1e-3], [s.dia / 2, s.Ls + s.len], [0, s.Ls + s.len]])), s.cx, 0, 0)),
  };
  function matchThread(size) {
    const T = FL.tables.threads.rows;
    if (T[size]) return size;
    const r = FL.tables.hexBolt.rows[size] || FL.tables.shcs.rows[size] || FL.tables.csk.rows[size] || FL.tables.nut.rows[size];
    if (r) { const k = Object.keys(T).find((x) => Math.abs(+T[x][0] - +r[0]) < 1e-6 && Math.abs(+T[x][1] - +r[1]) < 1e-6) || Object.keys(T).find((x) => Math.abs(+T[x][0] - +r[0]) < 1e-6); if (k) return k; }
    const w = FL.tables.washer.rows[size]; if (w) { const k = 'M' + size.replace(/^M/, ''); if (T[k]) return k; }
    return 'M10';
  }
  /* make the 3D solids of a library part: returns [{ mesh, layer?, color? }] */
  function make3D(type, params = {}, opts = {}) {
    const fn = BUILD[type];
    if (!fn) throw new Error(`No 3D model for ${type} yet.`);
    const hasViews = FL.PARTS[type].params.some((q) => q.k === 'views');
    const part = FL.make(type, hasViews ? { ...params, views: 'Side only' } : params, { dims: false, centers: false });
    let r = fn(part, part.params);
    if (!Array.isArray(r)) r = [r];
    return { title: part.title, block: part.block, solids: r.map((x) => (x && x.v ? { mesh: x } : x)).filter((x) => x && x.mesh && x.mesh.t.length) };
  }
  function toEnts(made, at, rotDeg, layer) {
    const M = Solid3D.mmul(Solid3D.translate(at.x, at.y, at.z || 0), Solid3D.rotateAxis([0, 0, 0], [0, 0, 1], (rotDeg || 0) * Math.PI / 180));
    const K = Ent.sized([{ type: 'solid' }])[0].m;
    return made.solids.map((s) => ({ ...Solid3D.solidEnt(s.mesh, 'Library part'), m: K ? Solid3D.mmul(M, K) : M, layer: s.layer || layer || undefined, ...(s.color ? { color: s.color } : {}), name: made.title }));
  }
  function ensureLayer(api, name, color) { if (!api.allLayers().some((l) => l.name === name)) api.allLayers().push(WebCAD.newLayer(name, color)); }
  function place3D(type, params) {
    const made = make3D(type, params);
    const w = WebCAD;
    w.runGen('FASTLIB3D', (function* () {
      const api = w.api;
      let rot = 0;
      for (;;) {
        api.preview = (c) => toEnts(made, c, rot);
        const r = yield { type: 'point', prompt: `Insertion point for ${made.title} (3D)`, options: ['Rotate'] };
        if (r && r.option === 'Rotate') { const v = yield { type: 'angle', prompt: `Rotation angle <${rot}>`, default: rot }; if (typeof v === 'number') rot = v; continue; }
        if (!r || typeof r.x !== 'number') return;
        api.preview = null;
        ensureLayer(api, 'PARTS3D', 7); ensureLayer(api, 'PLATES', 8);
        for (const e of toEnts(made, r, rot, 'PARTS3D')) api.add(e);
        api.markDirty();
        api.log(`Placed 3D ${made.title} (${made.solids.length} solid${made.solids.length > 1 ? 's' : ''}). Use the orientation cube or an isometric view to see it in 3D.`);
        return;
      }
    })());
  }
  FL.make3D = make3D; FL.place3D = place3D; FL.has3D = (t) => !!BUILD[t];
  FL.script3D = (api, type, params, x = 0, y = 0, rot = 0) => { const made = make3D(type, params); ensureLayer(api, 'PARTS3D', 7); ensureLayer(api, 'PLATES', 8); return toEnts(made, { x, y, z: 0 }, rot, 'PARTS3D').map((e) => api.add(e).id); };
})();
