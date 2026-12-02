/* WebCAD — Fastener library, part 2: general screw / nut / washer builders and automotive & aerospace fasteners.
 * Registers its parts into FastLib (fastlib.js). Sizes in mm; inch parts are converted (1" = 25.4 mm).
 * Proportions marked "auto" follow common practice for each type; enter your standard's values to override them.
 * Thread table values are exact by definition (metric pitch, inch TPI). */
'use strict';

(() => {
  const FL = window.FastLib;
  const { builder, minor, th, f, mirrorX, P } = FL.helpers;
  const IN = 25.4;
  const sq3 = Math.sqrt(3);

  /* ---------------- thread table (metric coarse + fine, UNC/UNF) ---------------- */
  const T = {};
  for (const [d, p] of [[1.6, 0.35], [2, 0.4], [2.5, 0.45], [3, 0.5], [4, 0.7], [5, 0.8], [6, 1], [8, 1.25], [10, 1.5], [12, 1.75], [14, 2], [16, 2], [18, 2.5], [20, 2.5], [22, 2.5], [24, 3], [27, 3], [30, 3.5], [36, 4]]) T['M' + d] = [d, p];
  for (const [d, p] of [[8, 1], [10, 1.25], [10, 1], [12, 1.5], [12, 1.25], [14, 1.5], [16, 1.5], [18, 1.5], [20, 1.5], [22, 1.5], [24, 2]]) T[`M${d}x${p}`] = [d, p];
  const inch = [['#4-40', 0.112, 40], ['#6-32', 0.138, 32], ['#8-32', 0.164, 32], ['#8-36', 0.164, 36], ['#10-24', 0.19, 24], ['#10-32', 0.19, 32],
    ['1/4-20 UNC', 0.25, 20], ['1/4-28 UNF', 0.25, 28], ['5/16-18 UNC', 0.3125, 18], ['5/16-24 UNF', 0.3125, 24], ['3/8-16 UNC', 0.375, 16], ['3/8-24 UNF', 0.375, 24],
    ['7/16-14 UNC', 0.4375, 14], ['7/16-20 UNF', 0.4375, 20], ['1/2-13 UNC', 0.5, 13], ['1/2-20 UNF', 0.5, 20], ['9/16-18 UNF', 0.5625, 18], ['5/8-11 UNC', 0.625, 11],
    ['5/8-18 UNF', 0.625, 18], ['3/4-10 UNC', 0.75, 10], ['3/4-16 UNF', 0.75, 16], ['7/8-14 UNF', 0.875, 14], ['1-12 UNF', 1, 12]];
  for (const [k, d, tpi] of inch) T[k] = [r3(d * IN), r3(IN / tpi)];
  function r3(v) { return Math.round(v * 1000) / 1000; }
  FL.register(null, null, ['threads', { std: 'ISO 261 metric, ASME B1.1 UNC/UNF', cols: ['d', 'P'], rows: T }]);
  const thr = (key) => { const r = FL.tables.threads.rows[key]; if (!r) throw new Error(`Thread ${key} is not in the threads table (Edit tables).`); return { d: +r[0], P: +r[1], name: key, inch: !/^M/.test(key) }; };
  const THREAD = (def = 'M10', label = 'Thread') => ({ k: 'thread', label, type: 'size', table: 'threads', def });
  /* across-flats from the ISO hex table when the size is there, otherwise ≈ 1.5 d (inch: rounded to 1/16") */
  function hexAF(t) {
    const hb = FL.tables.hexBolt && FL.tables.hexBolt.rows;
    if (hb) for (const r of Object.values(hb)) if (Math.abs(+r[0] - t.d) < 1e-6) return { s: +r[2], k: +r[3] };
    const s = t.inch ? Math.round(1.5 * t.d / IN * 16) / 16 * IN : Math.round(1.5 * t.d);
    return { s, k: r3(t.inch ? Math.round(0.65 * t.d / IN * 64) / 64 * IN : 0.65 * t.d) };
  }
  const auto = (v, a) => (+v > 0 ? +v : a);
  const dash16 = (n) => +n / 16 * IN;                  // length in 1/16"
  const dash32 = (n) => +n / 32 * IN;                  // diameter in 1/32"
  const anLen = (n) => { n = Math.round(+n); return (n < 10 ? n / 8 : Math.floor(n / 10) + (n % 10) / 8) * IN; };   // AN bolt length dash: 12 = 1 2/8"

  /* ---------------- drawing helpers ---------------- */
  /* arc through (x0, ±h) and (x0 - k, 0) (a dome on the left of x0; k < 0 puts it on the right) */
  function dome(b, x0, h, k) {
    if (Math.abs(k) < 1e-9) { b.line(x0, h, x0, -h); return; }
    const kk = Math.abs(k), xc = (h * h - kk * kk) / (2 * kk), R = xc + kk;
    const a = Math.atan2(h, -xc) * 180 / Math.PI;
    if (k > 0) b.arc(x0 + xc, 0, R, a, 360 - a); else b.arc(x0 - xc, 0, R, -(180 - a), 180 - a);
  }
  const domePts = (x0, h, k, n = 10) => {        // upper half points from (x0, h) to (x0-k, 0)
    const kk = Math.abs(k), xc = (h * h - kk * kk) / (2 * kk), R = xc + kk, a0 = Math.atan2(h, -xc), sgn = k > 0 ? 1 : -1;
    return Array.from({ length: n + 1 }, (_, i) => { const t = a0 + (Math.PI - a0) * i / n; return [x0 + sgn * (xc + R * Math.cos(t)), R * Math.sin(t)]; });
  };
  const star = (b, cx, cy, n, R, r, rot = 90) => b.pl(Array.from({ length: 2 * n }, (_, i) => { const a = G.rad(rot + i * 180 / n), rr = i % 2 ? r : R; return [cx + rr * Math.cos(a), cy + rr * Math.sin(a)]; }), true);
  const lobes = (b, cx, cy, A, n = 6) => b.pl(Array.from({ length: 72 }, (_, i) => { const a = i / 72 * G.TAU, rr = A / 2 * (0.78 + 0.22 * Math.cos(n * a)); return [cx + rr * Math.cos(a), cy + rr * Math.sin(a)]; }), true);
  function cross(b, cx, cy, len, w, pozi) {
    const l = len / 2, h = w / 2;
    b.pl([[l, h], [h, h], [h, l], [-h, l], [-h, h], [-l, h], [-l, -h], [-h, -h], [-h, -l], [h, -l], [h, -h], [l, -h]].map(([x, y]) => [cx + x, cy + y]), true);
    if (pozi) for (const s of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) b.line(cx + s[0] * h * 1.2, cy + s[1] * h * 1.2, cx + s[0] * l * 0.45, cy + s[1] * l * 0.45);
  }
  /* sheets for installed views: two plates of thickness g/2 between x0 and x0+g, hole Ø dh, width w */
  function plates(b, x0, g, dh, w) {
    const t1 = g / 2;
    for (const [a, c] of [[x0, x0 + t1], [x0 + t1, x0 + g]]) for (const sgn of [1, -1]) {
      const pts = [[a, sgn * dh / 2], [c, sgn * dh / 2], [c, sgn * w], [a, sgn * w]];
      b.L('THIN').pl(pts, true); b.hatch(pts, 'ANSI31', Math.max(0.5, g / 12));
    }
  }

  /* ---------------- general screw / bolt builder ---------------- */
  const HEADS = ['Hex', 'Hex flange', '12-point flange', 'External hexalobular flange (E-Torx)', 'Socket cap', 'Low socket cap', 'Button', 'Pan', 'Cheese',
    'Countersunk 90°', 'Countersunk 100° (aerospace)', 'Raised countersunk', 'Truss', 'Round / dome', 'Square', 'T-head', 'None (set screw / stud)'];
  const DRIVES = ['None', 'Hex socket', 'Hexalobular (Torx)', 'Phillips', 'Pozidriv', 'Slotted', 'Square (Robertson)', 'Hex socket + slot'];
  const SHANKS = ['Fully threaded', 'Partly threaded', 'Reduced shank', 'Plain (pin)'];
  const POINTS = ['Chamfered', 'Flat', 'Dog point', 'Cone point', 'Rounded', 'Tapping (gimlet)', 'Pilot point'];
  function headDims(head, d, t) {
    const hx = hexAF(t);
    switch (head) {
      case 'Hex': return { D: hx.s, k: hx.k };
      case 'Hex flange': return { D: Math.round(hx.s * 0.94 * 2) / 2, k: 0.95 * d, dc: 2.15 * d, c: 0.22 * d };
      case '12-point flange': return { D: 1.25 * d, k: 0.9 * d, dc: 1.9 * d, c: 0.18 * d };
      case 'External hexalobular flange (E-Torx)': return { D: 1.35 * d, k: 0.9 * d, dc: 2 * d, c: 0.2 * d };
      case 'Socket cap': return { D: 1.5 * d, k: d };
      case 'Low socket cap': return { D: 1.5 * d, k: 0.6 * d };
      case 'Button': return { D: 1.75 * d, k: 0.55 * d };
      case 'Pan': return { D: 2 * d, k: 0.7 * d };
      case 'Cheese': return { D: 1.6 * d, k: 0.65 * d };
      case 'Countersunk 90°': return { D: 2 * d, k: (2 * d - d) / 2 };
      case 'Countersunk 100° (aerospace)': return { D: 1.9 * d, k: (0.9 * d) / 2 / Math.tan(G.rad(50)) };
      case 'Raised countersunk': return { D: 2 * d, k: d / 2, f: 0.25 * d };
      case 'Truss': return { D: 2.3 * d, k: 0.45 * d };
      case 'Round / dome': return { D: 1.9 * d, k: 0.6 * d };
      case 'Square': return { D: 1.5 * d, k: 0.65 * d };
      case 'T-head': return { D: 2 * d, k: 0.6 * d };
      default: return { D: d, k: 0 };
    }
  }
  const isCsk = (h) => /Countersunk|Raised/.test(h);
  function makeScrew(p, o) {
    const t = thr(p.thread), d = t.d, Pt = t.P, L = +p.L;
    const hd = headDims(p.head, d, t);
    const D = auto(p.headD, hd.D), k = p.head.startsWith('None') ? 0 : auto(p.headH, hd.k);
    const csk = isCsk(p.head), none = p.head.startsWith('None');
    const xs = csk ? k : 0;                         // where the shank starts
    if (L <= xs + 0.5) throw new Error('Length is too short for this head.');
    const b = builder(o), side = p.views !== 'End only', end = p.views !== 'Side only', T2 = th(o, d);
    const d3 = minor(d, Pt);
    const e = D * 2 / sq3;                          // across corners for hex heads
    let topX = -k, faceR = D / 2;                   // drive face (x) and its half-height
    const drive = p.drive || 'None';
    let shankUp = null;
    /* ---- head, side view ---- */
    if (side) {
      b.L('OUTLINE');
      switch (p.head) {
        case 'Hex': b.rect(-k, -e / 2, 0, e / 2); b.line(-k, -e / 4, 0, -e / 4); b.line(-k, e / 4, 0, e / 4); faceR = e / 2; break;
        case 'Square': b.rect(-k, -D / 2, 0, D / 2); break;
        case 'Hex flange': case '12-point flange': case 'External hexalobular flange (E-Torx)': {
          const dc = hd.dc, c = hd.c, top = p.head === 'Hex flange' ? e : D * 1.04;
          b.pl([[0, dc / 2], [-c * 0.6, dc / 2], [-c, top / 2 + (dc - top) * 0.15], [-c, -top / 2 - (dc - top) * 0.15], [-c * 0.6, -dc / 2], [0, -dc / 2]], true);
          b.rect(-k, -top / 2, -c, top / 2);
          if (p.head === 'Hex flange') { b.line(-k, -top / 4, -c, -top / 4); b.line(-k, top / 4, -c, top / 4); } else { for (const y of [0.26, 0.71]) { b.line(-k, y * top / 2, -c, y * top / 2); b.line(-k, -y * top / 2, -c, -y * top / 2); } }
          faceR = top / 2; break;
        }
        case 'Socket cap': case 'Low socket cap': case 'Cheese': { const c = Math.min(0.08 * D, 0.8); b.pl([[0, D / 2], [-k + c, D / 2], [-k, D / 2 - c], [-k, -D / 2 + c], [-k + c, -D / 2], [0, -D / 2]], true); break; }
        case 'Pan': b.pl([[0, D / 2], [-k * 0.55, D / 2], [-k, D * 0.36], [-k, -D * 0.36], [-k * 0.55, -D / 2], [0, -D / 2]], true); faceR = D * 0.36; break;
        case 'Button': case 'Truss': case 'Round / dome': dome(b, 0, D / 2, k); b.line(0, D / 2, 0, -D / 2); faceR = D * 0.3; break;
        case 'T-head': b.rect(-k, -D / 2, 0, D / 2); break;
        case 'Countersunk 90°': case 'Countersunk 100° (aerospace)': case 'Raised countersunk':
          b.pl([[k, d / 2], [0, D / 2], [0, -D / 2], [k, -d / 2]]);
          if (p.head === 'Raised countersunk') { dome(b, 0, D / 2, hd.f); topX = -hd.f; }
          else topX = 0;
          break;
        default: topX = 0; faceR = d / 2;
      }
      /* ---- drive, side view (hidden) ---- */
      const dep = Math.min(Math.max(k, d * 0.6) * (none ? 1 : 0.6), (L - xs) * 0.5) || d * 0.5;
      const sd = auto(p.driveSize, /Socket cap/.test(p.head) ? 0.8 * d : 0.6 * d);
      if (drive === 'Hex socket' || drive === 'Hex socket + slot' || drive === 'Square (Robertson)' || drive === 'Hexalobular (Torx)') {
        const w = drive === 'Square (Robertson)' ? sd * 0.75 : drive === 'Hexalobular (Torx)' ? sd * 1.05 : sd * 2 / sq3;
        b.L('HIDDEN').pl([[topX, w / 2], [topX + dep, w / 2], [topX + dep + w / 2 * 0.577, 0], [topX + dep, -w / 2], [topX, -w / 2]]);
      }
      if (drive === 'Phillips' || drive === 'Pozidriv') { const w = Math.min(faceR, D * 0.28); b.L('HIDDEN').pl([[topX, w], [topX + w * 1.1, 0], [topX, -w]]); }
      if (drive === 'Slotted' || drive === 'Hex socket + slot') { const n = Math.max(0.6, 0.25 * d), sdp = Math.max(0.4 * Math.abs(k || d), 0.3 * d); b.L('OUTLINE').pl([[topX, n / 2], [topX + sdp, n / 2], [topX + sdp, -n / 2], [topX, -n / 2]]); }
      /* ---- shank + thread + point ---- */
      const shankT = p.shank;
      const bl = shankT === 'Plain (pin)' ? 0 : shankT === 'Fully threaded' ? L - xs - 2 * Pt : Math.min(L - xs, auto(p.b, L <= 125 ? 2 * d + 6 : L <= 200 ? 2 * d + 12 : 2 * d + 25));
      const xt = L - bl;                          // thread start
      const ds = shankT === 'Reduced shank' ? d - 0.65 * Pt : d;
      const c = shankT === 'Plain (pin)' ? Math.max(0.2, 0.1 * d) : Math.min(Pt, d * 0.15);
      let pt; const up = [];
      switch (p.point) {
        case 'Flat': pt = [[L, d / 2]]; break;
        case 'Dog point': { const dp = 0.6 * d, z = 0.4 * d; pt = [[L - z - c, d / 2], [L - z, d / 2 - c], [L - z, dp / 2], [L, dp / 2 * 0.9]]; break; }
        case 'Cone point': pt = [[L - d / 2, d / 2], [L, 0.05 * d]]; break;
        case 'Rounded': { const r = 0.4 * d; pt = Array.from({ length: 7 }, (_, i) => { const a = i / 6 * Math.PI / 2; return [L - r + r * Math.sin(a), d / 2 - r + r * Math.cos(a)]; }); break; }
        case 'Tapping (gimlet)': pt = [[L - 1.5 * d, d / 2], [L, 0.08 * d]]; break;
        case 'Pilot point': { const pd = d3 * 0.95, pl = 0.8 * d; pt = [[L - pl - c, d / 2], [L - pl, pd / 2], [L - c * 0.5, pd / 2], [L, pd / 2 - c * 0.5]]; break; }
        default: pt = [[L - c, d / 2], [L, d / 2 - c]];
      }
      up.push([xs, ds / 2]);
      if (ds !== d) { up.push([xt - (d - ds), ds / 2], [xt, d / 2]); }
      up.push(...pt);
      shankUp = up.slice();
      const prof = [...up, ...up.slice().reverse().map(([x, y]) => [x, -y])];
      b.L('OUTLINE').pl(prof, false);
      if (!csk && !none) { /* shank meets head face */ }
      if (none) b.line(0, d / 2, 0, -d / 2);
      if (bl > 0) {
        const xEnd = p.point === 'Dog point' ? L - 0.4 * d - c : p.point === 'Flat' ? L : p.point === 'Pilot point' ? L - 0.8 * d - c * 0.4 : ['Cone point', 'Tapping (gimlet)', 'Rounded'].includes(p.point) ? pt[0][0] + (pt[1] ? (d - d3) / 2 / Math.max(1e-6, (pt[0][1] - pt[pt.length - 1][1])) * (pt[pt.length - 1][0] - pt[0][0]) : 0) : L - c + (d - d3) / 2;
        b.L('THREAD'); b.line(Math.max(xt, xs), d3 / 2, Math.min(L, xEnd), d3 / 2); b.line(Math.max(xt, xs), -d3 / 2, Math.min(L, xEnd), -d3 / 2);
        if (xt > xs + 1e-6) b.L('OUTLINE').line(xt, d / 2, xt, -d / 2);
        if (xt > xs + 1e-6) b.dimH(xt, L, d / 2, Math.max(faceR, d / 2) + 2 * T2);
      }
      if (p.cotter) { const dh = Math.max(1, 0.28 * d), xh = L - Pt - 1.5 * dh; b.L('OUTLINE').circle(xh, 0, dh / 2); b.cross(xh, 0, dh); }
      if (p.lockwire && !none) { const dw = Math.max(0.8, 0.15 * d); b.L('OUTLINE').circle(-k / 2, 0, dw / 2); }
      b.cl(Math.min(-k, topX) - 3, 0, L + 3, 0);
      b.dimH(csk ? 0 : 0, L, -d / 2, -Math.max(faceR, D / 2) - 3 * T2, null, csk ? -D / 2 : -d / 2);
      if (!none && !csk) b.dimH(-k, 0, faceR, faceR + 2 * T2);
      b.dimV(L, -d / 2, d / 2, L + 3 * T2, t.name);
    }
    /* ---- end view ---- */
    if (end) {
      const R = Math.max(D, hd.dc || 0, e) / 2;
      const ex = side ? Math.min(-k, topX) - R - Math.max(8, R) : 0;
      b.L('OUTLINE');
      switch (p.head) {
        case 'Hex': b.poly(ex, 0, e / 2, 6, 90); b.L('THIN').circle(ex, 0, D / 2 * 0.95); b.dimH(ex - D / 2, ex + D / 2, 0, -e / 2 - 3 * T2); break;
        case 'Square': b.poly(ex, 0, D / sq3 * sq3 / Math.SQRT2, 4, 45); break;
        case 'Hex flange': b.circle(ex, 0, hd.dc / 2); b.poly(ex, 0, e / 2, 6, 90); b.dimH(ex - D / 2, ex + D / 2, 0, -hd.dc / 2 - 3 * T2); break;
        case '12-point flange': b.circle(ex, 0, hd.dc / 2); star(b, ex, 0, 12, D / 2 / Math.cos(G.rad(15)), D / 2 * 0.9, 90); break;
        case 'External hexalobular flange (E-Torx)': b.circle(ex, 0, hd.dc / 2); lobes(b, ex, 0, D * 1.1); break;
        case 'T-head': b.rect(ex - D / 2, -0.45 * d, ex + D / 2, 0.45 * d); break;
        case 'None (set screw / stud)': b.circle(ex, 0, d / 2); b.L('THREAD').arc(ex, 0, d3 / 2, 0, 270); break;
        default: b.circle(ex, 0, D / 2); if (/Pan/.test(p.head)) b.L('THIN').circle(ex, 0, D * 0.36);
      }
      const sd = auto(p.driveSize, /Socket cap/.test(p.head) ? 0.8 * d : 0.6 * d), fr = /Hex|12|E-Torx|Square|T-head/.test(p.head) ? 0 : D / 2;
      b.L('OUTLINE');
      if (drive === 'Hex socket' || drive === 'Hex socket + slot') b.poly(ex, 0, sd / sq3, 6, 0);
      if (drive === 'Hexalobular (Torx)') lobes(b, ex, 0, sd * 1.1);
      if (drive === 'Square (Robertson)') b.poly(ex, 0, sd * 0.75 / Math.SQRT2, 4, 45);
      if (drive === 'Phillips' || drive === 'Pozidriv') cross(b, ex, 0, Math.min(D * 0.62, 1.2 * d), Math.max(0.3, 0.14 * d), drive === 'Pozidriv');
      if (drive === 'Slotted' || drive === 'Hex socket + slot') { const n = Math.max(0.6, 0.25 * d), w = (fr || D / 2); b.line(ex - w, n / 2, ex + w, n / 2); b.line(ex - w, -n / 2, ex + w, -n / 2); }
      if (p.lockwire && !none) { b.L('HIDDEN'); const r = Math.max(D, e) / 2, a = G.rad(30); for (const s of [1, -1]) b.line(ex - r * Math.cos(a), s * 0.08 * d, ex + r * Math.cos(a), s * 0.08 * d); }
      b.cross(ex, 0, R + 2);
      if (!/Hex$|Hex flange/.test(p.head)) b.dimH(ex - D / 2, ex + D / 2, 0, R + 3 * T2, /12|E-Torx/.test(p.head) ? null : 'Ø<>');
    }
    const label = `${p.head.replace(/ \(.*\)/, '')} ${none ? 'set screw' : 'screw'} ${t.name}×${f(L)}${drive !== 'None' ? ', ' + drive.toLowerCase() : ''}`;
    return { title: p.title || label, block: (p.block || `SCREW-${p.head.slice(0, 6)}-${t.name}x${f(L)}`).replace(/[^\w.\-x]/g, '_'), ents: b.ents, shape: { up: shankUp, D, k, d, P: Pt, d3, csk, none, topX, hd, e, faceR, L, t, head: p.head, drive, driveSize: p.driveSize, cotter: !!p.cotter, lockwire: !!p.lockwire } };
  }
  const SCREW_PARAMS = [THREAD('M10'), { k: 'L', label: 'Length L (overall for countersunk)', def: 40, batch: true },
    { k: 'head', label: 'Head', type: 'select', options: HEADS, def: 'Hex' }, { k: 'drive', label: 'Drive', type: 'select', options: DRIVES, def: 'None' },
    { k: 'shank', label: 'Shank', type: 'select', options: SHANKS, def: 'Partly threaded' }, { k: 'b', label: 'Thread length b (0 = auto)', def: 0, when: { shank: ['Partly threaded', 'Reduced shank'] } },
    { k: 'point', label: 'Point', type: 'select', options: POINTS, def: 'Chamfered' },
    { k: 'headD', label: 'Head Ø / AF (0 = auto)', def: 0 }, { k: 'headH', label: 'Head height (0 = auto)', def: 0 }, { k: 'driveSize', label: 'Drive size (0 = auto)', def: 0 },
    { k: 'cotter', label: 'Cotter-pin hole in shank', type: 'bool', def: false }, { k: 'lockwire', label: 'Lock-wire hole in head', type: 'bool', def: false },
    { k: 'views', label: 'Views', type: 'select', options: ['Side + end', 'Side only', 'End only'], def: 'Side + end' }];
  FL.register('screw', { cat: 'Bolts & screws', label: 'Screw / bolt builder (any head, drive, shank, point)', tags: 'bolt screw custom torx phillips pozidriv slotted button pan cheese truss set screw grub dog point tapping self-tapping flange 12-point countersunk ISO 7380 ISO 7045 ISO 1207 ISO 4026 ISO 4027 ISO 4028 ISO 4029 ISO 14579 ISO 14583 DIN 7500 metric UNC UNF',
    note: 'Choose any head, drive, shank and point. Auto sizes follow common proportions; enter your standard\'s head sizes to override.', params: SCREW_PARAMS, make: makeScrew });
  const preset = (fixed, extra = {}) => (p, o) => makeScrew({ ...FL.defaults('screw'), ...fixed, ...p, ...(extra.fn ? extra.fn(p) : {}) }, o);
  const pick = (...keys) => SCREW_PARAMS.filter((q) => keys.includes(q.k));
  FL.register('setScrew', { cat: 'Bolts & screws', label: 'Set screw / grub screw (ISO 4026–4029)', tags: 'grub set screw hex socket dog cone flat point ISO 4026 ISO 4027 ISO 4028 ISO 4029 DIN 913 914 915 916',
    params: [THREAD('M8'), { k: 'L', label: 'Length', def: 12, batch: true }, { ...pick('point')[0], def: 'Flat' }, { k: 'drive', label: 'Drive', type: 'select', options: ['Hex socket', 'Hexalobular (Torx)', 'Slotted'], def: 'Hex socket' }, pick('views')[0]],
    make: preset({ head: 'None (set screw / stud)', shank: 'Fully threaded' }) });
  FL.register('buttonScrew', { cat: 'Bolts & screws', label: 'Button head socket screw (ISO 7380)', tags: 'button ISO 7380 hex socket torx',
    params: [THREAD('M6'), { k: 'L', label: 'Length', def: 16, batch: true }, { k: 'drive', label: 'Drive', type: 'select', options: ['Hex socket', 'Hexalobular (Torx)'], def: 'Hex socket' }, pick('views')[0]],
    make: preset({ head: 'Button', shank: 'Fully threaded' }) });
  FL.register('panScrew', { cat: 'Bolts & screws', label: 'Pan / cheese / countersunk machine screw (ISO 7045, 1207, 7046)', tags: 'machine screw pan phillips pozidriv slotted cheese countersunk raised ISO 7045 ISO 1207 ISO 7046 ISO 7047 ISO 14583',
    params: [THREAD('M5'), { k: 'L', label: 'Length', def: 16, batch: true }, { k: 'head', label: 'Head', type: 'select', options: ['Pan', 'Cheese', 'Countersunk 90°', 'Raised countersunk', 'Truss'], def: 'Pan' },
      { k: 'drive', label: 'Drive', type: 'select', options: ['Phillips', 'Pozidriv', 'Slotted', 'Hexalobular (Torx)'], def: 'Phillips' }, pick('views')[0]],
    make: preset({ shank: 'Fully threaded' }) });
  FL.register('tappingScrew', { cat: 'Bolts & screws', label: 'Self-tapping / thread-forming screw', tags: 'tapping self-tapping sheet metal thread forming ISO 7049 ISO 1481 DIN 7500 plastic',
    params: [THREAD('M4', 'Size (thread Ø)'), { k: 'L', label: 'Length', def: 13, batch: true }, { k: 'head', label: 'Head', type: 'select', options: ['Pan', 'Countersunk 90°', 'Hex flange', 'Truss'], def: 'Pan' },
      { k: 'drive', label: 'Drive', type: 'select', options: ['Phillips', 'Pozidriv', 'Hexalobular (Torx)', 'None'], def: 'Phillips' }, pick('views')[0]],
    make: preset({ shank: 'Fully threaded', point: 'Tapping (gimlet)' }) });

  /* ---------------- automotive ---------------- */
  FL.register('flangeBolt', { cat: 'Automotive', label: 'Hex flange bolt (ISO 4162 / ISO 15071)', tags: 'automotive flange bolt hex flange torx e-torx 12-point ISO 4162 ISO 15071 EN 1665 serrated',
    params: [THREAD('M8'), { k: 'L', label: 'Length', def: 30, batch: true }, { k: 'head', label: 'Head', type: 'select', options: ['Hex flange', '12-point flange', 'External hexalobular flange (E-Torx)'], def: 'Hex flange' },
      { k: 'shank', label: 'Shank', type: 'select', options: SHANKS.slice(0, 3), def: 'Partly threaded' }, { k: 'point', label: 'Point', type: 'select', options: ['Chamfered', 'Pilot point', 'Dog point'], def: 'Chamfered' }, pick('views')[0]],
    make: preset({ drive: 'None' }) });
  FL.register('wheelBolt', { cat: 'Automotive', label: 'Wheel bolt (60° cone or spherical seat)', tags: 'automotive wheel bolt lug bolt cone seat spherical seat M12x1.5 M14x1.5',
    params: [THREAD('M14x1.5'), { k: 'L', label: 'Thread length under seat', def: 28, batch: true }, { k: 'seat', label: 'Seat', type: 'select', options: ['60° cone', 'Spherical R13', 'Spherical R14', 'Flat'], def: '60° cone' },
      { k: 's', label: 'Across flats', def: 17 }, { k: 'k', label: 'Head height', def: 11 }, pick('views')[0]],
    make(p, o) {
      const t = thr(p.thread), d = t.d, L = +p.L, s = +p.s, k = +p.k, e = s * 2 / sq3, Ds = Math.max(e * 0.95, 1.55 * d), T2 = th(o, d);
      const b = builder(o), side = p.views !== 'End only', end = p.views !== 'Side only';
      let hs = 0;
      if (side) {
        if (p.seat === '60° cone') { hs = (Ds - d) / 2 / Math.tan(G.rad(30)); b.L('OUTLINE').pl([[-hs, Ds / 2], [0, d / 2], [0, -d / 2], [-hs, -Ds / 2]]); b.text(-hs, Ds / 2 + T2 * 0.6, T2, '60°'); }
        else if (/Spherical/.test(p.seat)) { const R = +p.seat.match(/\d+/)[0]; hs = R - Math.sqrt(Math.max(0, R * R - (Ds / 2) ** 2)) - (R - Math.sqrt(Math.max(0, R * R - (d / 2) ** 2))); const pts = Array.from({ length: 9 }, (_, i) => { const y = Ds / 2 - (Ds - d) / 2 * i / 8; return [-(Math.sqrt(R * R - (d / 2) ** 2) - Math.sqrt(R * R - y * y)), y]; }); b.L('OUTLINE').pl(pts); b.pl(pts.map(([x, y]) => [x, -y])); hs = -pts[0][0]; b.text(-hs, Ds / 2 + T2 * 0.6, T2, `SR${R}`); }
        else { hs = 0.12 * d; b.L('OUTLINE').rect(-hs, -Ds / 2, 0, Ds / 2); }
        b.rect(-hs - k, -e / 2, -hs, e / 2); b.line(-hs - k, -e / 4, -hs, -e / 4); b.line(-hs - k, e / 4, -hs, e / 4);
        const d3 = minor(d, t.P), c = t.P;
        b.pl([[0, d / 2], [L - c, d / 2], [L, d / 2 - c], [L, -d / 2 + c], [L - c, -d / 2], [0, -d / 2]]);
        b.L('THREAD').line(t.P * 2, d3 / 2, L - c + (d - d3) / 2, d3 / 2); b.line(t.P * 2, -d3 / 2, L - c + (d - d3) / 2, -d3 / 2);
        b.cl(-hs - k - 3, 0, L + 3, 0);
        b.dimH(0, L, -d / 2, -e / 2 - 3 * T2);
        b.dimH(-hs - k, -hs, e / 2, e / 2 + 2 * T2);
        b.dimV(L, -d / 2, d / 2, L + 3 * T2, t.name);
      }
      if (end) { const ex = side ? -hs - k - e / 2 - Math.max(8, e * 0.6) : 0; b.L('OUTLINE').poly(ex, 0, e / 2, 6, 90); b.L('THIN').circle(ex, 0, s / 2 * 0.95); b.cross(ex, 0, e / 2 + 2); b.dimH(ex - s / 2, ex + s / 2, 0, -e / 2 - 3 * T2); }
      return { title: `Wheel bolt ${t.name}×${f(L)}, ${p.seat} seat, AF ${f(s)}`, block: `WHEELBOLT-${t.name}x${f(L)}`, ents: b.ents };
    } });
  FL.register('wheelStud', { cat: 'Automotive', label: 'Wheel stud (knurled press-in)', tags: 'automotive wheel stud knurl serrated press fit hub',
    params: [THREAD('M12x1.5'), { k: 'L', label: 'Thread length', def: 40, batch: true }, { k: 'knurlD', label: 'Knurl Ø', def: 13.2 }, { k: 'knurlL', label: 'Knurl length', def: 9 },
      { k: 'headD', label: 'Head Ø', def: 20 }, { k: 'headH', label: 'Head height', def: 4 }],
    make(p, o) {
      const t = thr(p.thread), d = t.d, L = +p.L, kd = +p.knurlD, kl = +p.knurlL, hd = +p.headD, hh = +p.headH, T2 = th(o, d), d3 = minor(d, t.P), c = t.P;
      const b = builder(o);
      b.L('OUTLINE').rect(-hh, -hd / 2, 0, hd / 2);
      b.rect(0, -kd / 2, kl, kd / 2);
      for (let x = 0.6; x < kl - 0.3; x += 0.9) b.L('THIN').line(x, kd / 2, x + 0.9, -kd / 2);
      b.L('OUTLINE').pl([[kl, d / 2], [kl + L - c, d / 2], [kl + L, d / 2 - c], [kl + L, -d / 2 + c], [kl + L - c, -d / 2], [kl, -d / 2]]);
      b.L('THREAD').line(kl + 2 * t.P, d3 / 2, kl + L - c + (d - d3) / 2, d3 / 2); b.line(kl + 2 * t.P, -d3 / 2, kl + L - c + (d - d3) / 2, -d3 / 2);
      b.cl(-hh - 3, 0, kl + L + 3, 0);
      b.dimV(-hh, -hd / 2, hd / 2, -hh - 3 * T2, 'Ø<>'); b.dimH(-hh, 0, hd / 2, hd / 2 + 2 * T2); b.dimH(0, kl, kd / 2, hd / 2 + 2 * T2);
      b.dimV(kl, -kd / 2, kd / 2, kl + 0.5 * L, 'Ø<> KNURL', kl); b.dimH(kl, kl + L, -d / 2, -hd / 2 - 3 * T2); b.dimV(kl + L, -d / 2, d / 2, kl + L + 3 * T2, t.name);
      return { title: `Wheel stud ${t.name}×${f(L)}, knurl Ø${f(kd)}`, block: `WHEELSTUD-${t.name}x${f(L)}`, ents: b.ents };
    } });
  FL.register('banjoBolt', { cat: 'Automotive', label: 'Banjo bolt (hollow, cross-drilled)', tags: 'automotive banjo bolt hydraulic brake fuel hollow',
    params: [THREAD('M10x1'), { k: 'L', label: 'Length under head', def: 22 }, { k: 'plain', label: 'Plain length (banjo)', def: 12 }, { k: 'bore', label: 'Bore Ø', def: 4 }, { k: 'cross', label: 'Cross hole Ø', def: 3 },
      { k: 's', label: 'Across flats', def: 14 }, { k: 'k', label: 'Head height', def: 8 }],
    make(p, o) {
      const t = thr(p.thread), d = t.d, L = +p.L, pl = Math.min(+p.plain, L - 2 * t.P), bo = +p.bore, ch = +p.cross, s = +p.s, k = +p.k, e = s * 2 / sq3, T2 = th(o, d), d3 = minor(d, t.P), c = t.P;
      const b = builder(o), gd = d3 - 0.2;
      b.L('OUTLINE').rect(-k, -e / 2, 0, e / 2); b.line(-k, -e / 4, 0, -e / 4); b.line(-k, e / 4, 0, e / 4);
      b.pl([[0, d / 2], [pl * 0.15, d / 2], [pl * 0.15, gd / 2], [pl * 0.85, gd / 2], [pl * 0.85, d / 2], [L - c, d / 2], [L, d / 2 - c], [L, -d / 2 + c], [L - c, -d / 2], [pl * 0.85, -d / 2], [pl * 0.85, -gd / 2], [pl * 0.15, -gd / 2], [pl * 0.15, -d / 2], [0, -d / 2]]);
      b.L('HIDDEN').line(-k * 0.4, bo / 2, L, bo / 2); b.line(-k * 0.4, -bo / 2, L, -bo / 2);
      b.L('OUTLINE').circle(pl / 2, 0, ch / 2); b.cross(pl / 2, 0, ch);
      b.L('THREAD').line(pl + t.P, d3 / 2, L - c + (d - d3) / 2, d3 / 2); b.line(pl + t.P, -d3 / 2, L - c + (d - d3) / 2, -d3 / 2);
      b.cl(-k - 3, 0, L + 3, 0);
      b.dimH(0, L, -d / 2, -e / 2 - 3 * T2); b.dimH(0, pl, d / 2, e / 2 + 2 * T2); b.dimH(-k, 0, e / 2, e / 2 + 2 * T2, null); b.dimV(L, -d / 2, d / 2, L + 3 * T2, t.name);
      b.text(-k, -e / 2 - 6 * T2, T2, `BORE Ø${f(bo)}  CROSS HOLE Ø${f(ch)}  AF ${f(s)}`);
      return { title: `Banjo bolt ${t.name}×${f(L)}`, block: `BANJO-${t.name}x${f(L)}`, ents: b.ents };
    } });
  FL.register('uBolt', { cat: 'Automotive', label: 'U-bolt (leaf spring / pipe)', tags: 'automotive u-bolt leaf spring axle pipe clamp',
    params: [THREAD('M12x1.5'), { k: 'W', label: 'Inside width', def: 70 }, { k: 'H', label: 'Inside height (leg length)', def: 150 }, { k: 'b', label: 'Thread length', def: 60 }, { k: 'shape', label: 'Bend', type: 'select', options: ['Round', 'Square (radiused corners)'], def: 'Round' }],
    make(p, o) {
      const t = thr(p.thread), d = t.d, W = +p.W, H = +p.H, bl = Math.min(+p.b, H), T2 = th(o, d), d3 = minor(d, t.P);
      const b = builder(o), ri = W / 2, ro = W / 2 + d;
      // axis: bend centre at (0, 0), legs going down to y = -H
      b.L('OUTLINE');
      if (p.shape === 'Round') { b.arc(0, 0, ri, 0, 180); b.arc(0, 0, ro, 0, 180); b.line(-ro, 0, -ro, -H); b.line(-ri, 0, -ri, -H); b.line(ri, 0, ri, -H); b.line(ro, 0, ro, -H); }
      else { const r = Math.min(1.5 * d, W / 3), ro2 = r + d; b.line(-ri + r, ri * 0.0 + r * 0, ri - r, 0); b.line(-ri + r, d + 0, ri - r, d); b.arc(ri - r, -r, r, 0, 90); b.arc(ri - r, -r, ro2, 0, 90); b.arc(-ri + r, -r, r, 90, 180); b.arc(-ri + r, -r, ro2, 90, 180);
        for (const x of [-ro, -ri, ri, ro]) b.line(x, -r, x, -H); }
      for (const xc of [-(ri + d / 2), ri + d / 2]) { b.line(xc - d / 2, -H, xc + d / 2, -H); b.L('THREAD').line(xc - d3 / 2, -H + bl, xc - d3 / 2, -H); b.line(xc + d3 / 2, -H + bl, xc + d3 / 2, -H); b.L('OUTLINE'); b.cl(xc, -H - 3, xc, p.shape === 'Round' ? 0 : -1.5 * d); }
      if (p.shape === 'Round') b.cl(0, 0, 0, ro + 3);
      b.dimH(-ri, ri, -H * 0.3, -H * 0.3, null);
      b.dimV(ro, -H, p.shape === 'Round' ? 0 : -Math.min(1.5 * d, W / 3), ro + 3 * T2);
      b.dimV(-ro, -H, -H + bl, -ro - 3 * T2, t.name + ' <>');
      return { title: `U-bolt ${t.name}, ${f(W)} × ${f(H)}`, block: `UBOLT-${t.name}-${f(W)}x${f(H)}`, ents: b.ents };
    } });
  FL.register('stud', { cat: 'Inserts & studs', label: 'Double-end stud / threaded rod (DIN 938–940, 976)', tags: 'stud double end threaded rod studbolt DIN 938 DIN 939 DIN 940 DIN 976 automotive exhaust',
    params: [THREAD('M10'), { k: 'L', label: 'Length (nut end)', def: 50, batch: true }, { k: 'type', label: 'Type', type: 'select', options: ['Stud bm = 1 d', 'Stud bm = 1.25 d', 'Stud bm = 2 d', 'Threaded rod'], def: 'Stud bm = 1.25 d' }],
    make(p, o) {
      const t = thr(p.thread), d = t.d, L = +p.L, T2 = th(o, d), d3 = minor(d, t.P), c = Math.min(t.P, d * 0.15);
      const b = builder(o), rod = p.type === 'Threaded rod';
      const bm = rod ? 0 : d * +p.type.match(/= ([\d.]+)/)[1];
      const x0 = -bm, x1 = L, bN = rod ? L : Math.min(L, 2 * d + 6);
      b.L('OUTLINE').pl([[x0 + c, d / 2], [x1 - c, d / 2], [x1, d / 2 - c], [x1, -d / 2 + c], [x1 - c, -d / 2], [x0 + c, -d / 2], [x0, -d / 2 + c], [x0, d / 2 - c]], true);
      b.L('THREAD');
      if (rod) { b.line(x0 + c - (d - d3) / 2, d3 / 2, x1 - c + (d - d3) / 2, d3 / 2); b.line(x0 + c - (d - d3) / 2, -d3 / 2, x1 - c + (d - d3) / 2, -d3 / 2); }
      else {
        b.line(x0 + c - (d - d3) / 2, d3 / 2, 0, d3 / 2); b.line(x0 + c - (d - d3) / 2, -d3 / 2, 0, -d3 / 2);
        b.line(L - bN, d3 / 2, x1 - c + (d - d3) / 2, d3 / 2); b.line(L - bN, -d3 / 2, x1 - c + (d - d3) / 2, -d3 / 2);
        b.L('OUTLINE').line(0, d / 2, 0, -d / 2); if (L - bN > 1e-6) b.line(L - bN, d / 2, L - bN, -d / 2);
        b.dimH(x0, 0, d / 2, d / 2 + 2 * T2); b.dimH(L - bN, L, d / 2, d / 2 + 2 * T2);
      }
      b.cl(x0 - 3, 0, x1 + 3, 0);
      b.dimH(rod ? x0 : 0, L, -d / 2, -d / 2 - 3 * T2); b.dimV(L, -d / 2, d / 2, L + 3 * T2, t.name);
      return { title: rod ? `Threaded rod ${t.name}×${f(L)}` : `Stud ${t.name}×${f(L)}, bm ${f(bm)}`, block: `STUD-${t.name}x${f(L)}`, ents: b.ents };
    } });

  /* ---------------- nut builder ---------------- */
  const NUTS = ['Hex', 'Hex thin (jam)', 'Hex flange', 'Nylon-insert lock (ISO 10511 / DIN 985)', 'All-metal prevailing torque (aircraft)', 'Castle / slotted (DIN 935)',
    'Domed cap / acorn (DIN 1587)', 'Square', 'Weld nut (DIN 929)', 'Wheel nut, 60° cone', 'Anchor / plate nut (2-lug)', 'Blind rivet nut (rivnut)'];
  function makeNut(p, o) {
    const t = thr(p.thread), d = t.d, hx = hexAF(t), type = p.type;
    const s = auto(p.s, type === 'Wheel nut, 60° cone' ? (d >= 14 ? 19 : 17) : type === 'All-metal prevailing torque (aircraft)' ? Math.round(hx.s * 0.9 * 2) / 2 : hx.s);
    const mDef = { 'Hex': 0.84 * d, 'Hex thin (jam)': 0.5 * d, 'Hex flange': d, 'Nylon-insert lock (ISO 10511 / DIN 985)': 1.2 * d, 'All-metal prevailing torque (aircraft)': 0.85 * d,
      'Castle / slotted (DIN 935)': 1.2 * d, 'Domed cap / acorn (DIN 1587)': 1.8 * d, 'Square': 0.8 * d, 'Weld nut (DIN 929)': 0.8 * d, 'Wheel nut, 60° cone': 1.6 * d,
      'Anchor / plate nut (2-lug)': 1.3 * d, 'Blind rivet nut (rivnut)': 2 * d }[type];
    const m = auto(p.m, mDef);
    const fromTable = FL.tables.nut && Object.values(FL.tables.nut.rows).find((r) => Math.abs(+r[0] - d) < 1e-6);
    const mm = type === 'Hex' && !(+p.m > 0) && fromTable ? +fromTable[3] : m;
    const e = s * 2 / sq3, d3 = minor(d, t.P), T2 = th(o, d);
    const b = builder(o), side = p.views !== 'End only', end = p.views !== 'Side only';
    let ex = 0, endR = e / 2;
    const hexSide = (x0, x1, top = e) => { b.L('OUTLINE').rect(x0, -top / 2, x1, top / 2); b.line(x0, -top / 4, x1, -top / 4); b.line(x0, top / 4, x1, top / 4); };
    const thrHidden = (x0, x1) => { b.L('HIDDEN').line(x0, d3 / 2, x1, d3 / 2); b.line(x0, -d3 / 2, x1, -d3 / 2); };
    if (side) {
      switch (type) {
        case 'Hex': case 'Hex thin (jam)': hexSide(0, mm); thrHidden(0, mm); break;
        case 'Hex flange': { const dc = 2.15 * d, c = 0.25 * d; b.L('OUTLINE').pl([[0, dc / 2], [c * 0.6, dc / 2], [c, e / 2 + (dc - e) * 0.15], [c, -e / 2 - (dc - e) * 0.15], [c * 0.6, -dc / 2], [0, -dc / 2]], true); hexSide(c, m); thrHidden(0, m); endR = dc / 2; break; }
        case 'Nylon-insert lock (ISO 10511 / DIN 985)': { const h1 = 0.75 * m; hexSide(0, h1); b.L('OUTLINE').pl([[h1, s * 0.47], [m - 0.1 * d, s * 0.47], [m, s * 0.4], [m, -s * 0.4], [m - 0.1 * d, -s * 0.47], [h1, -s * 0.47]]); thrHidden(0, h1); b.L('HIDDEN').rect(h1 + 0.03 * d, -d / 2 * 1.05, m - 0.08 * d, d / 2 * 1.05); b.text(m + T2 * 0.5, s / 2, T2 * 0.8, 'NYLON INSERT'); break; }
        case 'All-metal prevailing torque (aircraft)': { hexSide(0, m * 0.8); b.L('OUTLINE').pl([[m * 0.8, e * 0.45], [m, e * 0.38], [m, -e * 0.38], [m * 0.8, -e * 0.45]]); thrHidden(0, m); b.text(m + T2 * 0.5, e / 2, T2 * 0.8, 'ELLIPTICAL LOCKING TOP'); break; }
        case 'Castle / slotted (DIN 935)': { const h1 = 0.75 * m, n = Math.max(0.8, 0.25 * d) + 0.4; hexSide(0, h1); b.L('OUTLINE').rect(h1, -s * 0.45, m, s * 0.45); b.rect(h1 + (m - h1) * 0.25, -n / 2, m, n / 2); for (const y of [s * 0.32, -s * 0.32]) b.line(h1 + (m - h1) * 0.25, y - n / 2 * Math.sign(y) * 0, m, y); thrHidden(0, m); break; }
        case 'Domed cap / acorn (DIN 1587)': { const h1 = 0.6 * m; hexSide(0, h1); dome(b, h1, s * 0.48, -(m - h1)); b.L('HIDDEN').line(0, d3 / 2, h1 * 1.1, d3 / 2); b.line(0, -d3 / 2, h1 * 1.1, -d3 / 2); break; }
        case 'Square': b.L('OUTLINE').rect(0, -s / 2, m, s / 2); thrHidden(0, m); endR = s / Math.SQRT2; break;
        case 'Weld nut (DIN 929)': { hexSide(0.1 * d, m); thrHidden(0.1 * d, m); b.L('OUTLINE').rect(0, e * 0.3, 0.1 * d, e * 0.4); b.rect(0, -e * 0.4, 0.1 * d, -e * 0.3); b.text(-T2 * 6, e / 2 + T2, T2 * 0.8, 'WELD PROJECTIONS'); break; }
        case 'Wheel nut, 60° cone': { const Ds = Math.max(e * 0.95, 1.55 * d), hs = (Ds - d * 1.05) / 2 / Math.tan(G.rad(30)); b.L('OUTLINE').pl([[0, d * 0.525], [hs, Ds / 2], [hs, -Ds / 2], [0, -d * 0.525]], true); hexSide(hs, m); thrHidden(0, m); b.text(0, Ds / 2 + T2, T2 * 0.8, '60°'); break; }
        case 'Anchor / plate nut (2-lug)': { const tp = Math.max(0.8, 0.15 * d), Lp = 3.6 * d; b.L('OUTLINE').rect(0, -Lp / 2, tp, Lp / 2); b.pl([[tp, s * 0.5], [m - 0.2 * d, s * 0.5], [m, s * 0.42], [m, -s * 0.42], [m - 0.2 * d, -s * 0.5], [tp, -s * 0.5]]); thrHidden(0, m); for (const y of [Lp * 0.36, -Lp * 0.36]) { b.L('HIDDEN').line(0, y - 0.18 * d, tp, y - 0.18 * d); b.line(0, y + 0.18 * d, tp, y + 0.18 * d); b.cl(-2, y, tp + 2, y); } endR = Lp / 2; break; }
        case 'Blind rivet nut (rivnut)': { const od = d + 2.2 * Math.max(0.6, 0.18 * d), dk = 1.5 * od, k = 0.12 * od + 0.4; const sec = [[-k, od / 2 * 0.7], [-k, dk / 2], [0, dk / 2], [0, od / 2], [m, od / 2], [m, d3 / 2], [m * 0.4, d3 / 2], [m * 0.4, od / 2 * 0.7]]; b.L('OUTLINE').pl(sec, true); b.pl(sec.map(([x, y]) => [x, -y]), true); b.hatch(sec); b.hatch(sec.map(([x, y]) => [x, -y])); b.L('THREAD').line(m * 0.4, d / 2, m, d / 2); b.line(m * 0.4, -d / 2, m, -d / 2); endR = dk / 2; b.dimV(-k, -dk / 2, dk / 2, -k - 3 * T2, 'Ø<>'); b.dimV(m, -od / 2, od / 2, m + 3 * T2, 'Ø<>'); break; }
        default: hexSide(0, m);
      }
      b.cl(-3, 0, m + 3, 0);
      b.dimH(0, type === 'Hex' ? mm : m, -endR, -endR - 3 * T2);
      ex = m + endR + Math.max(8, endR);
    }
    if (end) {
      const cx = side ? ex : 0;
      b.L('OUTLINE');
      if (type === 'Square') b.poly(cx, 0, s / Math.SQRT2, 4, 45);
      else if (type === 'Anchor / plate nut (2-lug)') { const Lp = 3.6 * d, wpl = 1.4 * d; b.pl([[cx - wpl / 2, -Lp / 2 + wpl / 2], [cx - wpl / 2, Lp / 2 - wpl / 2]]); b.arc(cx, Lp / 2 - wpl / 2, wpl / 2, 0, 180); b.line(cx + wpl / 2, Lp / 2 - wpl / 2, cx + wpl / 2, -Lp / 2 + wpl / 2); b.arc(cx, -Lp / 2 + wpl / 2, wpl / 2, 180, 360); for (const y of [Lp * 0.36, -Lp * 0.36]) { b.circle(cx, y, 0.18 * d); b.cross(cx, y, 0.4 * d); } b.circle(cx, 0, s / 2); }
      else if (type === 'Blind rivet nut (rivnut)') { const od = d + 2.2 * Math.max(0.6, 0.18 * d); b.circle(cx, 0, 0.75 * od); }
      else { b.poly(cx, 0, e / 2, 6, 90); b.L('THIN').circle(cx, 0, s / 2 * 0.95); if (type === 'Hex flange') b.L('OUTLINE').circle(cx, 0, 2.15 * d / 2); }
      if (type === 'Castle / slotted (DIN 935)') { const n = Math.max(0.8, 0.25 * d) + 0.4; b.L('OUTLINE'); for (let i = 0; i < 3; i++) { const a = G.rad(i * 60), ca = Math.cos(a), sa = Math.sin(a); for (const off of [n / 2, -n / 2]) b.line(cx - s * 0.45 * ca - off * sa, -s * 0.45 * sa + off * ca, cx + s * 0.45 * ca - off * sa, s * 0.45 * sa + off * ca); } }
      if (type === 'Weld nut (DIN 929)') for (let i = 0; i < 3; i++) { const a = G.rad(90 + i * 120); b.L('HIDDEN').circle(cx + e * 0.36 * Math.cos(a), e * 0.36 * Math.sin(a), 0.08 * d + 0.3); }
      b.L('OUTLINE').circle(cx, 0, d3 / 2); b.L('THREAD').arc(cx, 0, d / 2, 0, 270);
      b.cross(cx, 0, endR + 2);
      if (type !== 'Blind rivet nut (rivnut)' && type !== 'Square') b.dimH(cx - s / 2, cx + s / 2, 0, -endR - 3 * T2);
    }
    const name = type.replace(/ \(.*\)/, '');
    return { title: `${name} nut ${t.name}`, block: `NUT-${name.slice(0, 12)}-${t.name}`.replace(/[^\w.\-x]/g, '_'), ents: b.ents };
  }
  FL.register('nutx', { cat: 'Nuts', label: 'Nut builder (lock, flange, castle, cap, weld, wheel, anchor, rivnut…)', tags: 'nut nyloc nylock lock nut prevailing torque flange castle slotted acorn cap square weld wheel lug anchor plate nut rivnut blind rivet nut jam thin ISO 4035 ISO 4161 ISO 10511 DIN 985 DIN 935 DIN 1587 DIN 557 DIN 929 MS21042 NAS1291 MS21047 NAS1068 automotive aerospace',
    params: [THREAD('M10'), { k: 'type', label: 'Type', type: 'select', options: NUTS, def: 'Nylon-insert lock (ISO 10511 / DIN 985)' }, { k: 's', label: 'Across flats (0 = auto)', def: 0 }, { k: 'm', label: 'Height / length (0 = auto)', def: 0 },
      { k: 'views', label: 'Views', type: 'select', options: ['Side + end', 'Side only', 'End only'], def: 'Side + end' }], make: makeNut });

  /* ---------------- washer builder ---------------- */
  const WASHERS = ['Plain', 'Spring lock (split, DIN 127)', 'Wave spring', 'Tooth lock, external (DIN 6798 A)', 'Tooth lock, internal (DIN 6798 J)', 'Countersunk / finishing', 'Disc spring (Belleville, DIN 2093)', 'Wedge-locking pair', 'Tab washer'];
  function makeWasher(p, o) {
    const t = thr(p.thread), d = t.d, type = p.type;
    const d1 = auto(p.d1, d + Math.max(0.2, 0.08 * d)), d2 = auto(p.d2, type.startsWith('Spring') ? 1.75 * d : type.startsWith('Disc') ? 2 * d : type.startsWith('Tooth') ? 1.8 * d : 2 * d);
    const h = auto(p.h, type.startsWith('Spring') ? 0.25 * d : type.startsWith('Disc') ? 0.06 * d2 : type.startsWith('Wave') ? 0.06 * d + 0.2 : type.startsWith('Tooth') ? 0.08 * d + 0.2 : 0.16 * d);
    const T2 = th(o, d2), b = builder(o), side = p.views !== 'End only', end = p.views !== 'Side only';
    let ex = 0;
    if (side) {
      b.L('OUTLINE');
      const ring = (x0, x1, ri, ro, hatch = true) => { for (const s of [1, -1]) { const pts = [[x0, s * ri], [x1, s * ri], [x1, s * ro], [x0, s * ro]]; b.L('OUTLINE').pl(pts, true); if (hatch) b.hatch(pts); } };
      switch (type) {
        case 'Spring lock (split, DIN 127)': ring(0, h, d1 / 2, d2 / 2); b.L('THIN').line(-0.3 * h, d2 / 2 + 0.2 * h, 1.3 * h, d2 / 2 - (d2 - d1) * 0.6); break;
        case 'Wave spring': { const n = 18, amp = h * 1.6; for (const s of [1, -1]) b.pl(Array.from({ length: n + 1 }, (_, i) => [amp / 2 + amp / 2 * Math.sin(i / n * 3 * G.TAU), s * (d1 / 2 + (d2 - d1) / 2 * i / n)])); b.text(amp * 2, d2 / 2, T2 * 0.8, 'WAVE'); ex = amp; break; }
        case 'Disc spring (Belleville, DIN 2093)': { const h0 = 0.035 * d2 + h; for (const s of [1, -1]) { const pts = [[0, s * d2 / 2], [h, s * d2 / 2], [h + h0, s * d1 / 2], [h0, s * d1 / 2]]; b.pl(pts, true); b.hatch(pts); } ex = h + h0; break; }
        case 'Countersunk / finishing': { const k = (d2 - d1) * 0.25; for (const s of [1, -1]) { const pts = [[0, s * d2 / 2], [h * 0.6, s * d2 / 2], [h * 0.6 + k, s * d1 / 2 * 1.1], [k, s * d1 / 2 * 1.1]]; b.pl(pts, true); b.hatch(pts); } ex = k + h; break; }
        case 'Wedge-locking pair': ring(0, h, d1 / 2, d2 / 2); ring(h, 2 * h, d1 / 2, d2 / 2); b.L('THIN').line(h, d2 / 2, h, -d2 / 2); b.text(2.4 * h, d2 / 2, T2 * 0.8, 'CAM FACES'); ex = 2 * h; break;
        case 'Tab washer': ring(0, h, d1 / 2, d2 / 2); b.L('OUTLINE').rect(0, -d2 / 2 - 0.8 * d, h, -d2 / 2); break;
        default: ring(0, h, d1 / 2, d2 / 2);
      }
      ex = Math.max(ex, h);
      b.cl(-3, 0, ex + 3, 0);
      b.dimV(ex, -d2 / 2, d2 / 2, ex + 3 * T2, 'Ø<>');
      b.dimH(0, h, d2 / 2, d2 / 2 + 2 * T2);
      ex = ex + d2 / 2 + Math.max(8, d2 * 0.5);
    }
    if (end) {
      const cx = side ? ex : 0;
      b.L('OUTLINE');
      if (type.startsWith('Tooth lock, external')) { const n = 10, ro = d2 / 2, rr = d1 / 2 + (d2 - d1) * 0.45; b.pl(Array.from({ length: 4 * n }, (_, i) => { const a = G.rad(i * 90 / n), r = (i % 4 === 1 || i % 4 === 2) ? ro : rr; return [cx + r * Math.cos(a), r * Math.sin(a)]; }), true); b.circle(cx, 0, d1 / 2); }
      else if (type.startsWith('Tooth lock, internal')) { const n = 8, ri = d1 / 2, rr = d1 / 2 + (d2 - d1) * 0.4; b.pl(Array.from({ length: 4 * n }, (_, i) => { const a = G.rad(i * 90 / n), r = (i % 4 === 1 || i % 4 === 2) ? ri : rr; return [cx + r * Math.cos(a), r * Math.sin(a)]; }), true); b.circle(cx, 0, d2 / 2); }
      else if (type.startsWith('Tab')) { b.circle(cx, 0, d2 / 2); b.circle(cx, 0, d1 / 2); b.rect(cx - 0.4 * d, -d2 / 2 - 0.8 * d, cx + 0.4 * d, -d2 / 2 * 0.98); }
      else { b.circle(cx, 0, d2 / 2); b.circle(cx, 0, d1 / 2); }
      if (type.startsWith('Spring')) { const g = 0.6 * h; b.L('OUTLINE').line(cx - g / 2, d1 / 2, cx - g / 2 + 0.2 * h, d2 / 2); b.line(cx + g / 2, d1 / 2, cx + g / 2 + 0.2 * h, d2 / 2); }
      b.cross(cx, 0, d2 / 2 + 2);
      b.dimH(cx - d1 / 2, cx + d1 / 2, 0, -d2 / 2 - 3 * T2, 'Ø<>');
    }
    const name = type.replace(/ \(.*\)/, '');
    return { title: `${name} washer for ${t.name} (Ø${f(d1)} × Ø${f(d2)} × ${f(h)})`, block: `WASHER-${name.slice(0, 10)}-${t.name}`.replace(/[^\w.\-x]/g, '_'), ents: b.ents };
  }
  FL.register('washerx', { cat: 'Washers', label: 'Washer builder (spring, wave, tooth, disc spring, wedge-lock, tab…)', tags: 'washer spring lock split wave tooth serrated belleville disc spring wedge lock tab countersunk finishing DIN 127 DIN 6798 DIN 2093 NAS1149 AN960 MS15795 aerospace',
    params: [THREAD('M10', 'For thread'), { k: 'type', label: 'Type', type: 'select', options: WASHERS, def: 'Spring lock (split, DIN 127)' }, { k: 'd1', label: 'Inside Ø (0 = auto)', def: 0 }, { k: 'd2', label: 'Outside Ø (0 = auto)', def: 0 }, { k: 'h', label: 'Thickness (0 = auto)', def: 0 },
      { k: 'views', label: 'Views', type: 'select', options: ['Side + end', 'Side only', 'End only'], def: 'Side + end' }], make: makeWasher });

  /* ---------------- pins & retaining rings ---------------- */
  FL.register('dowelPin', { cat: 'Pins & rings', label: 'Dowel / parallel pin (ISO 8734, ISO 2338)', tags: 'dowel parallel pin ISO 8734 ISO 2338 DIN 6325 DIN 7',
    params: [{ k: 'd', label: 'Ø', def: 8 }, { k: 'L', label: 'Length', def: 30, batch: true }, { k: 'ends', label: 'Ends', type: 'select', options: ['Chamfer + radius (hardened)', 'Chamfer both ends'], def: 'Chamfer + radius (hardened)' }],
    make(p, o) {
      const d = +p.d, L = +p.L, c = Math.max(0.2, 0.12 * d), T2 = th(o, d), b = builder(o);
      const right = p.ends.startsWith('Chamfer +') ? Array.from({ length: 6 }, (_, i) => { const a = i / 5 * Math.PI / 2; return [L - c + c * Math.sin(a), d / 2 - c + c * Math.cos(a)]; }) : [[L - c, d / 2], [L, d / 2 - c]];
      const up = [[c, d / 2], ...right.map((q) => q)];
      b.L('OUTLINE').pl([[0, d / 2 - c], ...up, ...up.slice().reverse().map(([x, y]) => [x, -y]), [0, -d / 2 + c]], true);
      b.cl(-3, 0, L + 3, 0); b.dimH(0, L, -d / 2, -d / 2 - 3 * T2); b.dimV(L, -d / 2, d / 2, L + 3 * T2, 'Ø<> m6');
      return { title: `Dowel pin Ø${f(d)}×${f(L)}`, block: `DOWEL-${f(d)}x${f(L)}`, ents: b.ents };
    } });
  FL.register('springPin', { cat: 'Pins & rings', label: 'Spring pin, slotted (ISO 8752)', tags: 'spring pin roll pin slotted tension pin ISO 8752 DIN 1481 coiled ISO 8750',
    params: [{ k: 'd', label: 'Nominal Ø', def: 6 }, { k: 'L', label: 'Length', def: 30, batch: true }, { k: 's', label: 'Wall thickness (0 = auto)', def: 0 }],
    make(p, o) {
      const d = +p.d, L = +p.L, s = auto(p.s, 0.2 * d), c = 0.15 * d, T2 = th(o, d), b = builder(o);
      b.L('OUTLINE').pl([[0, d / 2 - c], [c, d / 2], [L - c, d / 2], [L, d / 2 - c], [L, -d / 2 + c], [L - c, -d / 2], [c, -d / 2], [0, -d / 2 + c]], true);
      b.L('HIDDEN').line(0, d / 2 - s, L, d / 2 - s); b.line(0, -d / 2 + s, L, -d / 2 + s);
      b.L('OUTLINE').line(c, 0.08 * d, L - c, 0.08 * d); b.line(c, -0.08 * d, L - c, -0.08 * d);
      const ex = -d / 2 - Math.max(8, d), g = 0.18 * d, a = Math.asin(g / d) * 180 / Math.PI, ai = Math.asin(g / (d - 2 * s)) * 180 / Math.PI;
      b.arc(ex, 0, d / 2, a, 360 - a); b.arc(ex, 0, d / 2 - s, ai, 360 - ai);
      b.line(ex + Math.sqrt((d / 2) ** 2 - (g / 2) ** 2), g / 2, ex + Math.sqrt((d / 2 - s) ** 2 - (g / 2) ** 2), g / 2); b.line(ex + Math.sqrt((d / 2) ** 2 - (g / 2) ** 2), -g / 2, ex + Math.sqrt((d / 2 - s) ** 2 - (g / 2) ** 2), -g / 2);
      b.cross(ex, 0, d / 2 + 2); b.cl(-3, 0, L + 3, 0);
      b.dimH(0, L, -d / 2, -d / 2 - 3 * T2); b.dimV(L, -d / 2, d / 2, L + 3 * T2, 'Ø<>');
      return { title: `Spring pin Ø${f(d)}×${f(L)}`, block: `SPRINGPIN-${f(d)}x${f(L)}`, ents: b.ents };
    } });
  FL.register('clevisPin', { cat: 'Pins & rings', label: 'Clevis pin with head (ISO 2341 B)', tags: 'clevis pin ISO 2341 DIN 1444 headed pin cotter hole MS20392 NAS1610 aerospace',
    params: [{ k: 'd', label: 'Ø', def: 10 }, { k: 'L', label: 'Length under head', def: 40, batch: true }, { k: 'dk', label: 'Head Ø (0 = auto)', def: 0 }, { k: 'k', label: 'Head height (0 = auto)', def: 0 }, { k: 'dl', label: 'Cotter hole Ø (0 = auto)', def: 0 }],
    make(p, o) {
      const d = +p.d, L = +p.L, dk = auto(p.dk, 1.6 * d), k = auto(p.k, 0.3 * d + 0.5), dl = auto(p.dl, Math.max(0.8, 0.3 * d)), c = 0.1 * d, T2 = th(o, d), b = builder(o);
      b.L('OUTLINE').rect(-k, -dk / 2, 0, dk / 2);
      b.pl([[0, d / 2], [L - c, d / 2], [L, d / 2 - c], [L, -d / 2 + c], [L - c, -d / 2], [0, -d / 2]]);
      const le = L - Math.max(1.2 * dl, 0.6 * d); b.circle(le, 0, dl / 2); b.cross(le, 0, dl);
      b.cl(-k - 3, 0, L + 3, 0);
      b.dimH(0, L, -d / 2, -dk / 2 - 3 * T2); b.dimH(0, le, d / 2, dk / 2 + 2 * T2); b.dimV(-k, -dk / 2, dk / 2, -k - 3 * T2, 'Ø<>'); b.dimV(L, -d / 2, d / 2, L + 3 * T2, 'Ø<>');
      return { title: `Clevis pin Ø${f(d)}×${f(L)}`, block: `CLEVIS-${f(d)}x${f(L)}`, ents: b.ents };
    } });
  FL.register('cotterPin', { cat: 'Pins & rings', label: 'Split / cotter pin (ISO 1234)', tags: 'cotter pin split pin ISO 1234 DIN 94 MS24665 aerospace',
    params: [{ k: 'd', label: 'Nominal size (hole Ø)', def: 3.2 }, { k: 'L', label: 'Length', def: 25, batch: true }],
    make(p, o) {
      const dn = +p.d, L = +p.L, w = 0.9 * dn, t = w / 2, eye = 2 * dn, T2 = th(o, dn), b = builder(o);
      // two half-round legs side by side (one longer), eye loop at x < 0
      b.L('OUTLINE');
      b.line(0, w / 2, L - 0.6 * dn, w / 2); b.line(0, 0, L, 0); b.line(0, -w / 2, L, -w / 2);
      b.line(L - 0.6 * dn, w / 2, L, 0.05 * w); b.line(L, 0, L, -w / 2);
      b.arc(-eye / 2 + 0.1 * dn, 0, eye / 2 + w / 2 - 0.05, 90, 270); b.arc(-eye / 2 + 0.1 * dn, 0, eye / 2 - w / 2 + 0.05, 90, 270);
      b.line(-eye / 2 + 0.1 * dn, eye / 2 + w / 2 - 0.05, 0, w / 2); b.line(-eye / 2 + 0.1 * dn, -eye / 2 - w / 2 + 0.05, 0, -w / 2);
      b.dimH(0, L, -w / 2, -eye / 2 - w - 3 * T2); b.text(-eye, eye / 2 + w + T2, T2, `COTTER PIN ${f(dn)} × ${f(L)}`);
      return { title: `Cotter pin ${f(dn)}×${f(L)}`, block: `COTTER-${f(dn)}x${f(L)}`, ents: b.ents };
    } });
  function circlip(p, o, inner) {
    const d = +p.d, s = auto(p.s, 0.035 * d + 0.6), bw = auto(p.bw, 0.09 * d + 1.2), T2 = th(o, d), b = builder(o);
    const free = inner ? d * 1.06 : d * 0.93;              // free (uninstalled) diameter of the ring's working edge
    const ri = inner ? free / 2 : free / 2, ro = inner ? free / 2 : free / 2 + bw;
    const rIn = inner ? free / 2 - bw : free / 2, rOut = inner ? free / 2 : free / 2 + bw;
    const gap = Math.max(0.12 * d, 2 * bw), a0 = G.deg(Math.asin(Math.min(0.9, gap / 2 / rOut))) + 4;
    // ring body (open at the top) with two lugs with holes
    b.L('OUTLINE').arc(0, 0, rOut, 90 + a0, 90 - a0 + 360); b.arc(0, 0, rIn, 90 + a0 + 6, 90 - a0 + 354);
    const lugR = 0.65 * bw + 0.6, hole = Math.max(0.8, 0.04 * d + 0.9);
    for (const sg of [1, -1]) {
      const ang = G.rad(90 + sg * (a0 + 12)), cx = (inner ? rIn - lugR * 0.4 : rOut + lugR * 0.4 - bw * 0.4) * Math.cos(ang), cy = (inner ? rIn - lugR * 0.4 : rOut + lugR * 0.4 - bw * 0.4) * Math.sin(ang);
      b.circle(cx, cy, lugR); b.circle(cx, cy, hole / 2);
    }
    b.cross(0, 0, rOut + 2);
    // side view: ring thickness s
    const sx = rOut + Math.max(10, bw * 4);
    for (const sg of [1, -1]) { const pts = [[sx, sg * rIn], [sx + s, sg * rIn], [sx + s, sg * rOut], [sx, sg * rOut]]; b.pl(pts, true); b.hatch(pts); }
    b.cl(sx - 3, 0, sx + s + 3, 0);
    b.dimH(sx, sx + s, rOut, rOut + 2 * T2);
    b.text(-rOut, -rOut - 3 * T2, T2, `${inner ? 'INTERNAL (bore)' : 'EXTERNAL (shaft)'} RETAINING RING for Ø${f(d)}  s=${f(s)}`);
    return { title: `Retaining ring ${inner ? 'DIN 472, bore' : 'DIN 471, shaft'} Ø${f(d)}`, block: `CIRCLIP-${inner ? 'I' : 'E'}${f(d)}`, ents: b.ents };
  }
  const CLIP = [{ k: 'd', label: 'Shaft / bore Ø', def: 20, batch: true }, { k: 's', label: 'Thickness (0 = auto)', def: 0 }, { k: 'bw', label: 'Radial width (0 = auto)', def: 0 }];
  FL.register('circlipExt', { cat: 'Pins & rings', label: 'Retaining ring, external / shaft (DIN 471)', tags: 'circlip retaining ring snap ring external shaft DIN 471 ISO 464 seeger',
    note: 'Auto ring sizes are approximate proportions; enter thickness and width from your ring standard.', params: CLIP, make: (p, o) => circlip(p, o, false) });
  FL.register('circlipInt', { cat: 'Pins & rings', label: 'Retaining ring, internal / bore (DIN 472)', tags: 'circlip retaining ring snap ring internal bore DIN 472 seeger',
    note: 'Auto ring sizes are approximate proportions; enter thickness and width from your ring standard.', params: CLIP, make: (p, o) => circlip(p, o, true) });

  /* ---------------- inserts ---------------- */
  FL.register('coilInsert', { cat: 'Inserts & studs', label: 'Helical coil thread insert (installed, section)', tags: 'helicoil helical coil wire thread insert NAS1130 MS21209 repair aerospace',
    params: [THREAD('M8'), { k: 'len', label: 'Length (× d)', type: 'select', options: ['1', '1.5', '2', '2.5', '3'], def: '1.5' }, { k: 'tang', label: 'Tang', type: 'select', options: ['Tanged', 'Tangless'], def: 'Tanged' }],
    make(p, o) {
      const t = thr(p.thread), d = t.d, Pt = t.P, Ln = d * +p.len, T2 = th(o, d);
      const Dsti = d + 1.3 * Pt, w = 0.65 * Pt;                     // STI tap major Ø (approx) and coil wire size
      const b = builder(o), W = Dsti * 1.8;
      // parent material (section) with the STI tapped hole, axis vertical, top face at y = 0
      for (const sg of [1, -1]) { const pts = [[sg * Dsti / 2, 0], [sg * W, 0], [sg * W, -Ln - 2 * d], [sg * Dsti / 2 * 0.0, -Ln - 2 * d], [sg * 0, -Ln - 1.2 * d], [sg * Dsti / 2 * 0.92, -Ln - 0.6 * d], [sg * Dsti / 2, -Ln - 0.3 * d]]; b.L('OUTLINE').pl(pts, true); b.hatch(pts, 'ANSI31', Math.max(0.6, d / 10)); }
      // coil sections (diamonds) on both sides, each turn half a pitch apart on the opposite side
      const n = Math.floor(Ln / Pt);
      for (let i = 0; i < n; i++) for (const sg of [1, -1]) {
        const y = -Pt * 0.5 - i * Pt - (sg < 0 ? Pt / 2 : 0), x = sg * (Dsti / 2 - w * 0.45);
        b.L('OUTLINE').pl([[x - w / 2, y], [x, y + w / 2], [x + w / 2, y], [x, y - w / 2]], true);
      }
      if (p.tang === 'Tanged') { b.L('OUTLINE').pl([[-Dsti / 2 + w, -Ln], [Dsti / 4, -Ln - 0.4 * Pt], [Dsti / 4, -Ln - 0.4 * Pt - w]]); }
      b.cl(0, 3, 0, -Ln - 2 * d - 3);
      b.dimV(W, 0, -Ln, W + 3 * T2, null, Dsti / 2);
      b.dimH(-Dsti / 2, Dsti / 2, 0, 3 * T2, `STI ${t.name}`);
      b.text(-W, -Ln - 2 * d - 3 * T2, T2, `HELICAL COIL INSERT ${t.name} × ${p.len}d (${f(Ln)} mm)  ·  STI tap Ø≈${f(Dsti)}`);
      return { title: `Helical coil insert ${t.name}×${p.len}d`, block: `COILINS-${t.name}-${p.len}d`, ents: b.ents };
    } });
  FL.register('keyInsert', { cat: 'Inserts & studs', label: 'Key-locking thread insert (section)', tags: 'key locking insert keensert solid insert aerospace MS51830 NAS1394',
    params: [THREAD('M8', 'Internal thread'), { k: 'ext', label: 'External thread Ø (0 = auto)', def: 0 }, { k: 'L', label: 'Length', def: 12 }, { k: 'keys', label: 'Keys', type: 'select', options: ['2', '4'], def: '4' }],
    make(p, o) {
      const t = thr(p.thread), d = t.d, L = +p.L, De = auto(p.ext, d + 4 + 0.15 * d), T2 = th(o, d), d3 = minor(d, t.P), b = builder(o);
      for (const sg of [1, -1]) { const pts = [[sg * d3 / 2, 0], [sg * De / 2, 0], [sg * De / 2, -L], [sg * d3 / 2, -L]]; b.L('OUTLINE').pl(pts, true); b.hatch(pts, 'ANSI31', 0.6); b.L('THREAD').line(sg * d / 2, 0, sg * d / 2, -L); b.line(sg * (De / 2 - 0.6 * t.P), -0.15 * L, sg * (De / 2 - 0.6 * t.P), -L); }
      const kw = Math.max(1, 0.1 * De), kl = 0.35 * L;
      b.L('OUTLINE').rect(-kw / 2, 0, kw / 2, -kl);
      b.cl(0, 3, 0, -L - 3);
      b.dimV(De / 2, 0, -L, De / 2 + 3 * T2); b.dimH(-De / 2, De / 2, -L, -L - 3 * T2, 'Ø<>'); b.dimH(-d / 2, d / 2, 0, 3 * T2, t.name);
      // top view: insert with keys
      const cx = De * 1.5 + 10, n = +p.keys;
      b.circle(cx, -L / 2, De / 2); b.circle(cx, -L / 2, d3 / 2); b.L('THREAD').arc(cx, -L / 2, d / 2, 0, 270); b.L('OUTLINE');
      for (let i = 0; i < n; i++) { const a = G.rad(45 + i * 360 / n), c = Math.cos(a), s2 = Math.sin(a), r1 = De / 2 - 0.3, r2 = De / 2 + 0.4; b.pl([[cx + r1 * c - kw / 2 * s2, -L / 2 + r1 * s2 + kw / 2 * c], [cx + r2 * c - kw / 2 * s2, -L / 2 + r2 * s2 + kw / 2 * c], [cx + r2 * c + kw / 2 * s2, -L / 2 + r2 * s2 - kw / 2 * c], [cx + r1 * c + kw / 2 * s2, -L / 2 + r1 * s2 - kw / 2 * c]], true); }
      b.cross(cx, -L / 2, De / 2 + 2);
      return { title: `Key-locking insert ${t.name}, ext Ø${f(De)} × ${f(L)}`, block: `KEYINS-${t.name}x${f(L)}`, ents: b.ents };
    } });

  /* ---------------- aerospace ---------------- */
  const DASH = {}; for (const n of [2, 3, 4, 5, 6, 8, 10, 12]) DASH['-' + n + ` (${n}/32")`] = [r3(dash32(n))];
  FL.register(null, null, ['rivetDash', { std: 'Rivet diameter dash numbers (1/32")', cols: ['d'], rows: DASH }]);
  const RHEADS = { 'Universal (MS20470)': 'MS20470', '100° countersunk (MS20426)': 'MS20426', 'Brazier (MS20455)': 'MS20455', 'Flat (MS20442)': 'MS20442', 'Round (MS20435)': 'MS20435', 'Universal (NAS1198)': 'NAS1198' };
  function rivetHead(b, type, d, csk) {
    // returns {k, D} and draws the manufactured head left of x=0 (csk: inside 0..k)
    if (/countersunk/.test(type)) { const D = 1.85 * d, k = (D - d) / 2 / Math.tan(G.rad(50)); b.L('OUTLINE').pl([[k, d / 2], [0, D / 2], [0, -D / 2], [k, -d / 2]]); return { k, D, csk: true }; }
    if (/Brazier/.test(type)) { const D = 2.5 * d, k = 0.375 * d, e = 0.1 * k; b.L('OUTLINE').line(0, D / 2, -e, D / 2); b.line(0, -D / 2, -e, -D / 2); dome(b, -e, D / 2, k - e); b.line(0, D / 2, 0, -D / 2); return { k, D }; }
    if (/Flat/.test(type)) { const D = 2 * d, k = 0.25 * d; b.L('OUTLINE').rect(-k, -D / 2, 0, D / 2); return { k, D }; }
    if (/Round/.test(type)) { const D = 1.75 * d, k = 0.75 * d; dome(b, 0, D / 2, k); b.line(0, D / 2, 0, -D / 2); return { k, D }; }
    const D = 2 * d, k = 0.425 * d, e = 0.25 * k;          // universal
    b.L('OUTLINE').line(0, D / 2, -e, D / 2); b.line(0, -D / 2, -e, -D / 2); dome(b, -e, D / 2, k - e); b.line(0, D / 2, 0, -D / 2);
    return { k, D };
  }
  FL.register('solidRivet', { cat: 'Aerospace', label: 'Solid rivet (MS20470, MS20426, MS20455, MS20442…)', tags: 'aerospace solid rivet MS20470 MS20426 MS20455 MS20442 MS20435 NAS1198 AN470 AN426 universal countersunk brazier flat round bucked shop head aircraft',
    note: 'Head proportions from the MS rivet head formulas (universal D = 2d, H = 0.425d; 100° countersunk D ≈ 1.85d…). Length dash in 1/16".',
    params: [{ k: 'dia', label: 'Diameter', type: 'size', table: 'rivetDash', def: '-4 (4/32")' }, { k: 'len', label: 'Length dash (1/16")', def: 6, batch: true }, { k: 'head', label: 'Head', type: 'select', options: Object.keys(RHEADS), def: 'Universal (MS20470)' },
      { k: 'mat', label: 'Material code', type: 'select', options: ['AD (2117-T4)', 'DD (2024-T4, icebox)', 'D (2017-T4)', 'B (5056)', 'E (7050)', 'M (Monel)', 'C (corrosion resistant)'], def: 'AD (2117-T4)' },
      { k: 'installed', label: 'Show installed (bucked) in a joint', type: 'bool', def: false }],
    make(p, o) {
      const d = +FL.tables.rivetDash.rows[p.dia][0], n32 = +p.dia.match(/-(\d+)/)[1], L = dash16(p.len), std = RHEADS[p.head], mc = p.mat.split(' ')[0];
      const b = builder(o), T2 = th(o, d * 2), csk = /countersunk/.test(p.head);
      const hd = rivetHead(b, p.head, d, csk);
      const xs = csk ? hd.k : 0;
      if (L <= xs) throw new Error('Rivet length is shorter than the head.');
      if (p.installed) {
        const grip = Math.max(0.1, L - xs - 1.5 * d);
        const bt = 0.5 * d, bd = 1.5 * d, xe = xs + grip;
        b.L('OUTLINE').line(xs, d / 2, xe, d / 2); b.line(xs, -d / 2, xe, -d / 2);
        b.rect(xe, -bd / 2, xe + bt, bd / 2);
        plates(b, csk ? 0 : 0, grip + xs, d * 1.02, Math.max(hd.D, bd) * 1.6);
        b.cl(-hd.k - 2, 0, xe + bt + 2, 0);
        b.dimH(0, xs + grip, -Math.max(hd.D, bd) * 1.6, -Math.max(hd.D, bd) * 1.6 - 3 * T2);
        b.dimV(xe + bt, -bd / 2, bd / 2, xe + bt + 3 * T2, 'Ø<> (1.5d)'); b.dimH(xe, xe + bt, bd / 2, bd / 2 + 2 * T2);
        b.text(-hd.k, Math.max(hd.D, bd) * 1.6 + 2 * T2, T2, `${std}${mc}${n32}-${p.len}  GRIP ≈ ${f(grip)}`);
      } else {
        b.L('OUTLINE').pl([[xs, d / 2], [L, d / 2], [L, -d / 2], [xs, -d / 2]]);
        b.cl(-hd.k - 2, 0, L + 2, 0);
        b.dimH(0, L, -d / 2, -hd.D / 2 - 3 * T2, null, csk ? -hd.D / 2 : -d / 2);
        b.dimV(L, -d / 2, d / 2, L + 3 * T2, 'Ø<>');
        b.dimV(csk ? 0 : -hd.k, -hd.D / 2, hd.D / 2, (csk ? 0 : -hd.k) - 3 * T2, 'Ø<>');
        if (!csk) b.dimH(-hd.k, 0, hd.D / 2, hd.D / 2 + 2 * T2); else b.text(hd.k + T2 * 0.3, hd.D / 2, T2 * 0.8, '100°');
        b.text(-hd.k, -hd.D / 2 - 6 * T2, T2, `${std}${mc}${n32}-${p.len}  (Ø${f(n32)}/32" × ${f(p.len)}/16")`);
      }
      return { title: `Solid rivet ${std}${mc}${n32}-${p.len}`, block: `${std}${mc}${n32}-${p.len}${p.installed ? '-INST' : ''}`, ents: b.ents };
    } });

  const PINDASH = {}; for (const n of [5, 6, 8, 10, 12]) PINDASH['-' + n + ` (${n}/32")`] = [r3(dash32(n))];
  FL.register(null, null, ['pinDash', { std: 'Pin diameter dash numbers (1/32")', cols: ['d'], rows: PINDASH }]);
  const nearestThread = (d) => { let best = null; for (const [k, r] of Object.entries(FL.tables.threads.rows)) if (!/^M/.test(k) && /UNF|-32|-36/.test(k) && +r[0] <= d * 1.02 && (!best || +r[0] > +FL.tables.threads.rows[best][0])) best = k; return best ? thr(best) : { d: d, P: IN / 28, name: 'UNJF' }; };
  FL.register('hiLok', { cat: 'Aerospace', label: 'Threaded pin + frangible collar (Hi-Lok type)', tags: 'aerospace hi-lok hilok pin collar frangible shear interference fit HL aircraft',
    note: 'Generic threaded pin and frangible collar. Proportions are representative; use the manufacturer\'s data for production drawings.',
    params: [{ k: 'dia', label: 'Pin Ø', type: 'size', table: 'pinDash', def: '-6 (6/32")' }, { k: 'grip', label: 'Grip (mm)', def: 6, batch: true }, { k: 'head', label: 'Head', type: 'select', options: ['100° flush', 'Protruding'], def: '100° flush' },
      { k: 'installed', label: 'Show installed (collar hex sheared off)', type: 'bool', def: true }],
    make(p, o) {
      const d = +FL.tables.pinDash.rows[p.dia][0], n32 = +p.dia.match(/-(\d+)/)[1], g = +p.grip, t = nearestThread(d), d3 = minor(t.d, t.P), T2 = th(o, d * 1.6);
      const b = builder(o), csk = p.head === '100° flush';
      let k, D;
      if (csk) { D = 1.75 * d; k = (D - d) / 2 / Math.tan(G.rad(50)); b.L('OUTLINE').pl([[k, d / 2], [0, D / 2], [0, -D / 2], [k, -d / 2]]); }
      else { D = 1.8 * d; k = 0.35 * d; b.L('OUTLINE').pl([[0, D / 2], [-k + 0.1 * d, D / 2], [-k, D / 2 - 0.1 * d], [-k, -D / 2 + 0.1 * d], [-k + 0.1 * d, -D / 2], [0, -D / 2]], true); }
      const tl = 1.15 * d + 2, x1 = g, x2 = g + 0.1 * d, xe = x2 + tl, hx = 0.35 * d * 2 / sq3;
      b.pl([[csk ? k : 0, d / 2], [x1, d / 2], [x2, t.d / 2], [xe - t.P, t.d / 2], [xe, t.d / 2 - t.P], [xe, -t.d / 2 + t.P], [xe - t.P, -t.d / 2], [x2, -t.d / 2], [x1, -d / 2], [csk ? k : 0, -d / 2]]);
      b.L('THREAD').line(x2 + t.P, d3 / 2, xe, d3 / 2); b.line(x2 + t.P, -d3 / 2, xe, -d3 / 2);
      b.L('HIDDEN').pl([[xe, hx], [xe - 0.6 * d, hx], [xe - 0.6 * d - hx * 0.577, 0], [xe - 0.6 * d, -hx], [xe, -hx]]);
      // collar
      const cD = 1.75 * t.d, cl = 0.9 * t.d + 1, fl = 2.1 * t.d, hexL = 0.55 * t.d, xc = g;
      b.L('OUTLINE').pl([[xc, fl / 2], [xc + 0.12 * t.d, fl / 2], [xc + 0.25 * t.d, cD / 2], [xc + cl, cD / 2], [xc + cl, -cD / 2], [xc + 0.25 * t.d, -cD / 2], [xc + 0.12 * t.d, -fl / 2], [xc, -fl / 2]], true);
      if (!p.installed) { const s = 1.5 * t.d, e = s * 2 / sq3; b.rect(xc + cl, -e / 2, xc + cl + hexL, e / 2); b.line(xc + cl, e / 4, xc + cl + hexL, e / 4); b.line(xc + cl, -e / 4, xc + cl + hexL, -e / 4); b.L('THIN').rect(xc + cl - 0.15 * t.d, -cD / 2 * 0.85, xc + cl + 0.02, cD / 2 * 0.85); }
      plates(b, 0, g, d, Math.max(D, fl) * 1.5);
      b.cl(-k - 2, 0, xe + 3, 0);
      b.dimH(0, g, -Math.max(D, fl) * 1.5, -Math.max(D, fl) * 1.5 - 3 * T2);
      b.dimV(csk ? 0 : -k, -D / 2, D / 2, (csk ? 0 : -k) - 3 * T2, 'Ø<>');
      b.dimV(xe, -t.d / 2, t.d / 2, xe + 3 * T2, t.name);
      b.text(-k, Math.max(D, fl) * 1.5 + 2 * T2, T2, `PIN -${n32} GRIP ${f(g)} ${csk ? 'FLUSH' : 'PROT.'} + COLLAR`);
      return { title: `Hi-Lok type pin -${n32}, grip ${f(g)}, ${p.head}`, block: `HLPIN-${n32}-${f(g)}${csk ? 'F' : 'P'}`, ents: b.ents };
    } });
  FL.register('lockBolt', { cat: 'Aerospace', label: 'Lockbolt (pin + swaged collar)', tags: 'aerospace automotive lockbolt lock bolt swage collar huck pull type pintail rail truck chassis aircraft',
    note: 'Generic pull-type lockbolt. Proportions are representative; use the manufacturer\'s data for production drawings.',
    params: [{ k: 'd', label: 'Pin Ø (mm)', def: 4.8 }, { k: 'grip', label: 'Grip', def: 8, batch: true }, { k: 'head', label: 'Head', type: 'select', options: ['Protruding (brazier)', '100° flush'], def: 'Protruding (brazier)' },
      { k: 'grooves', label: 'Locking grooves', def: 5 }, { k: 'installed', label: 'Show installed (collar swaged, pintail off)', type: 'bool', def: false }],
    make(p, o) {
      const d = +p.d, g = +p.grip, ng = Math.max(2, Math.round(+p.grooves)), pitch = 0.3 * d, T2 = th(o, d * 1.6), b = builder(o), csk = p.head === '100° flush';
      let k, D;
      if (csk) { D = 1.75 * d; k = (D - d) / 2 / Math.tan(G.rad(50)); b.L('OUTLINE').pl([[k, d / 2], [0, D / 2], [0, -D / 2], [k, -d / 2]]); }
      else { D = 2.1 * d; k = 0.4 * d; dome(b, -0.1 * k, D / 2, 0.9 * k); b.L('OUTLINE').line(0, D / 2, -0.1 * k, D / 2); b.line(0, -D / 2, -0.1 * k, -D / 2); b.line(0, D / 2, 0, -D / 2); }
      const xl = g + 0.1 * d, xbn = xl + ng * pitch, xend = p.installed ? xbn : xbn + 0.25 * d + 1.2 * d, dr = 0.82 * d;
      const up = [[csk ? k : 0, d / 2], [xl, d / 2]];
      for (let i = 0; i < ng; i++) { const x = xl + i * pitch; up.push([x + pitch * 0.25, dr / 2], [x + pitch * 0.6, dr / 2], [x + pitch * 0.85, d / 2], [x + pitch, d / 2]); }
      if (p.installed) up.push([xbn, d / 2], [xbn, 0]);
      else { up.push([xbn, d / 2], [xbn + 0.1 * d, 0.6 * d / 2], [xbn + 0.25 * d, 0.6 * d / 2], [xbn + 0.3 * d, 0.95 * d / 2]); for (let x = xbn + 0.35 * d; x < xend - 0.2 * d; x += 0.25 * d) up.push([x, 0.95 * d / 2], [x + 0.08 * d, 0.8 * d / 2], [x + 0.16 * d, 0.95 * d / 2]); up.push([xend, 0.95 * d / 2], [xend, 0]); }
      b.L('OUTLINE').pl([...up, ...up.slice().reverse().map(([x, y]) => [x, -y])], false);
      // collar
      const cl = ng * pitch + 0.25 * d, cD = p.installed ? 1.45 * d : 1.7 * d, xc = g;
      const csec = [[xc, d / 2 + (p.installed ? 0 : 0.03 * d)], [xc, cD / 2 * (p.installed ? 1 : 1.08)], [xc + cl * (p.installed ? 1 : 0.15), cD / 2], [xc + cl, cD / 2], [xc + cl, p.installed ? dr / 2 + 0.05 : d / 2 + 0.03 * d], [xc + (p.installed ? 0 : 0), d / 2 + (p.installed ? 0 : 0.03 * d)]];
      for (const sg of [1, -1]) { const pts = csec.map(([x, y]) => [x, sg * y]); b.L('OUTLINE').pl(pts, true); b.hatch(pts, 'ANSI31', Math.max(0.4, d / 12)); }
      plates(b, 0, g, d * 1.02, Math.max(D, cD) * 1.5);
      b.cl(-k - 2, 0, xend + 3, 0);
      b.dimH(0, g, -Math.max(D, cD) * 1.5, -Math.max(D, cD) * 1.5 - 3 * T2);
      b.dimV(csk ? 0 : -k, -D / 2, D / 2, (csk ? 0 : -k) - 3 * T2, 'Ø<>');
      b.dimV(xc + cl, -cD / 2, cD / 2, xc + cl + 3 * T2 + (p.installed ? 0 : 1.6 * d), 'Ø<>', xc + cl);
      b.text(-k, Math.max(D, cD) * 1.5 + 2 * T2, T2, `LOCKBOLT Ø${f(d)} GRIP ${f(g)}${p.installed ? ' INSTALLED' : ''}`);
      return { title: `Lockbolt Ø${f(d)}, grip ${f(g)}${p.installed ? ' (installed)' : ''}`, block: `LOCKBOLT-${f(d)}-${f(g)}${p.installed ? '-I' : ''}`, ents: b.ents };
    } });
  FL.register('structBlind', { cat: 'Aerospace', label: 'Structural blind rivet (locked spindle)', tags: 'aerospace structural blind rivet locked stem spindle bulbed sleeve stem lock ring collar NAS1398 NAS1399 MS21140 CR3213 aircraft',
    note: 'Generic locked-spindle structural blind rivet (sleeve, stem, locking collar). Representative proportions; use the manufacturer\'s data for production drawings.',
    params: [{ k: 'dia', label: 'Diameter', type: 'size', table: 'rivetDash', def: '-5 (5/32")' }, { k: 'grip', label: 'Grip (mm)', def: 5, batch: true }, { k: 'head', label: 'Head', type: 'select', options: ['Protruding', '100° flush'], def: 'Protruding' },
      { k: 'installed', label: 'Show installed (bulbed, stem broken)', type: 'bool', def: true }],
    make(p, o) {
      const d = +FL.tables.rivetDash.rows[p.dia][0], n32 = +p.dia.match(/-(\d+)/)[1], g = +p.grip, T2 = th(o, d * 1.6), b = builder(o), csk = p.head === '100° flush';
      const ds = 0.55 * d;                                // stem
      let k, D;
      const sleeveHead = [];
      if (csk) { D = 1.85 * d; k = (D - d) / 2 / Math.tan(G.rad(50)); sleeveHead.push([k, d / 2], [0, D / 2], [0, ds / 2 * 1.25]); }
      else { D = 2 * d; k = 0.35 * d; sleeveHead.push([0, d / 2], [0, D / 2], [-k * 0.6, D / 2], [-k, D / 2 * 0.8], [-k, ds / 2 * 1.25]); }
      const xe = p.installed ? g : g + 1.4 * d;          // end of sleeve (before forming)
      const bulbL = 0.75 * d, bulbD = 1.35 * d;
      let sl;
      if (p.installed) sl = [...sleeveHead.slice().reverse(), [csk ? k : 0, d / 2], [g, d / 2], [g, bulbD / 2], [g + bulbL * 0.7, bulbD / 2 * 0.95], [g + bulbL, d / 2 * 0.95], [g + bulbL, ds / 2], [csk ? 0 : -k, ds / 2]];
      else sl = [...sleeveHead.slice().reverse(), [csk ? k : 0, d / 2], [xe, d / 2], [xe, ds / 2], [csk ? 0 : -k, ds / 2]];
      for (const sg of [1, -1]) { const pts = sl.map(([x, y]) => [x, sg * y]); b.L('OUTLINE').pl(pts, true); b.hatch(pts, 'ANSI31', Math.max(0.3, d / 14)); }
      // stem + locking collar
      const stemStart = p.installed ? (csk ? 0 : -k) : -k - 2.2 * d, stemEnd = p.installed ? g + bulbL + 0.3 * d : xe + 0.35 * d;
      b.L('OUTLINE').rect(stemStart, -ds / 2, stemEnd, ds / 2);
      if (!p.installed) { b.rect(stemEnd, -d * 0.48, stemEnd + 0.3 * d, d * 0.48); b.L('THIN').line(-k * 0.3, ds / 2, -k * 0.3 + 0.2 * d, ds / 2 * 0.6); for (let x = -k - 2 * d; x < -k - 0.4 * d; x += 0.25 * d) b.line(x, ds / 2, x + 0.12 * d, -ds / 2); }
      const lc = [[csk ? 0.05 * k : -k * 0.95, ds / 2], [csk ? 0.05 * k + 0.25 * d : -k * 0.95 + 0.25 * d, ds / 2], [csk ? 0.05 * k + 0.25 * d : -k * 0.95 + 0.25 * d, ds / 2 * 1.25], [csk ? 0.05 * k : -k * 0.95, ds / 2 * 1.45]];
      b.L('OUTLINE').pl(lc, true); b.pl(lc.map(([x, y]) => [x, -y]), true);
      plates(b, 0, g, d * 1.02, Math.max(D, bulbD) * 1.6);
      b.cl(stemStart - 2, 0, stemEnd + 0.5 * d, 0);
      b.dimH(0, g, -Math.max(D, bulbD) * 1.6, -Math.max(D, bulbD) * 1.6 - 3 * T2);
      b.dimV(csk ? 0 : -k, -D / 2, D / 2, (csk ? 0 : -k) - (p.installed ? 3 * T2 : 2.6 * d), 'Ø<>');
      b.text(-k, Math.max(D, bulbD) * 1.6 + 2 * T2, T2, `BLIND RIVET -${n32} GRIP ${f(g)}${p.installed ? ' INSTALLED' : ''}`);
      return { title: `Structural blind rivet -${n32}, grip ${f(g)}${p.installed ? ' (installed)' : ''}`, block: `SBR-${n32}-${f(g)}${csk ? 'F' : 'P'}${p.installed ? 'I' : ''}`, ents: b.ents };
    } });
  const AN = { AN3: ['#10-32', 3 / 8, 0.141], AN4: ['1/4-28 UNF', 7 / 16, 0.172], AN5: ['5/16-24 UNF', 1 / 2, 0.203], AN6: ['3/8-24 UNF', 9 / 16, 0.234], AN7: ['7/16-20 UNF', 5 / 8, 0.281], AN8: ['1/2-20 UNF', 3 / 4, 0.312], AN9: ['9/16-18 UNF', 7 / 8, 0.359], AN10: ['5/8-18 UNF', 15 / 16, 0.406] };
  const ANROWS = {}; for (const [k, [tk, s, h]] of Object.entries(AN)) ANROWS[k] = [T[tk][0], T[tk][1], r3(s * IN), r3(h * IN)];
  FL.register(null, null, ['anBolt', { std: 'AN3–AN20 aircraft bolts (typical head sizes)', cols: ['d', 'P', 's', 'k'], rows: ANROWS }]);
  FL.register('anBolt', { cat: 'Aerospace', label: 'AN hex aircraft bolt (AN3–AN10)', tags: 'aerospace AN bolt AN3 AN4 AN5 AN6 AN7 AN8 aircraft drilled shank drilled head cotter lockwire MS20004 NAS6203 close tolerance',
    note: 'Length dash: first digit inches, second eighths (12 = 1 2/8"). Suffix A = undrilled shank, H = drilled head. Head sizes are typical; check against the AN standard.',
    params: [{ k: 'size', label: 'Bolt', type: 'size', table: 'anBolt', def: 'AN4' }, { k: 'len', label: 'Length dash', def: 12, batch: true }, { k: 'drill', label: 'Drilling', type: 'select', options: ['Drilled shank (cotter hole)', 'Undrilled (A)', 'Drilled head (H)', 'Drilled head + shank (H)'], def: 'Undrilled (A)' },
      { k: 'views', label: 'Views', type: 'select', options: ['Side + end', 'Side only'], def: 'Side + end' }],
    make(p, o) {
      const r = FL.row('anBolt', p.size), L = anLen(p.len), tk = AN[p.size] ? AN[p.size][0] : null;
      const suf = p.drill.startsWith('Undrilled') ? 'A' : p.drill.startsWith('Drilled head') ? 'H' : '';
      const sh = p.drill.includes('shank') && !p.drill.startsWith('Undrilled');
      const thread = tk && FL.tables.threads.rows[tk] ? tk : Object.keys(FL.tables.threads.rows).find((k) => Math.abs(+FL.tables.threads.rows[k][0] - r.d) < 0.01) || 'M10';
      const part = makeScrew({ ...FL.defaults('screw'), thread, L, head: 'Hex', headD: r.s, headH: r.k, shank: 'Partly threaded', b: Math.min(L, r.d * 2.2 + 1.5), cotter: sh, lockwire: suf === 'H', views: p.views }, o);
      const name = `${p.size}${suf ? (suf === 'H' ? 'H' : '') : ''}-${Math.round(p.len)}${suf === 'A' ? 'A' : ''}`;
      part.title = `AN bolt ${name} (${thread}, ${f(L)} mm)`; part.block = name;
      return part;
    } });
  FL.register('nas12pt', { cat: 'Aerospace', label: '12-point flange bolt (NAS close tolerance)', tags: 'aerospace NAS 12-point twelve point flange bolt NAS1003 NAS1004 NAS6603 NAS624 high strength close tolerance aircraft',
    params: [THREAD('3/8-24 UNF'), { k: 'L', label: 'Length under head (mm)', def: 30, batch: true }, { k: 'b', label: 'Thread length (0 = auto)', def: 0 }, { k: 'cotter', label: 'Cotter-pin hole', type: 'bool', def: false }, pick('views')[0]],
    make: preset({ head: '12-point flange', drive: 'None', shank: 'Partly threaded' }) });

  /* ---------------- expose a few helpers for scripts ---------------- */
  FL.thread = thr; FL.headDims = headDims; FL.hexAF = hexAF; FL.nearestThread = nearestThread;
})();

/* ribbon category buttons */
(() => {
  const CATS = { FL_SCREWS: 'Bolts & screws', FL_NUTS: 'Nuts', FL_WASHERS: 'Washers', FL_RIVETS: 'Rivets', FL_PINS: 'Pins & rings', FL_INSERTS: 'Inserts & studs', FL_AERO: 'aerospace', FL_AUTO: 'automotive' };
  for (const [cmd, q] of Object.entries(CATS)) Commands.defs[cmd] = [function* () { setTimeout(() => FastLib.open(q), 0); }, `Fastener library: ${q}`];
})();
