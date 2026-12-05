/* WebCAD — Fastener & Tool Library.
 * Parametric generators for standard fasteners (from editable size tables), cold-heading / extrusion tooling
 * and an upset-stage planner. Placed from a form (FASTLIB), in batches, or from scripts: cad.part(type, params, x, y).
 * All sizes in mm. Table values are typical values from the listed standards; check them against your own
 * standard and edit them with "Edit tables" (custom sizes, inch sizes, company or NAS/MS standards). */
'use strict';

const FastLib = (() => {
  /* Build configuration: ISO/DIN families are included by default. A distributor can exclude
     them without deleting any data by setting window.WEBCAD_BUILD_CONFIG = { excludeIsoDin: true }
     before this script loads, or by editing the default below. Excluded families are hidden from
     the part picker and cannot be opened by name; their tables remain in the source. */
  const BUILD_CONFIG = Object.assign({ excludeIsoDin: false }, (typeof window !== 'undefined' && window.WEBCAD_BUILD_CONFIG) || {});
  const EXCLUDE_ISO_DIN = BUILD_CONFIG.excludeIsoDin === true;
  const ISO_DIN_TABLES = new Set(['hexBolt', 'shcs', 'csk', 'nut', 'washer', 'rivet']);
  const ISO_DIN_PARTS = new Set(['hexBolt', 'shcs', 'csk', 'nut', 'washer', 'rivet', 'setScrew', 'buttonScrew',
    'panScrew', 'tappingScrew', 'flangeBolt', 'stud', 'dowelPin', 'springPin', 'clevisPin', 'cotterPin', 'circlipExt', 'circlipInt']);

  const P = (x, y) => ({ x, y });
  const W = () => window.WebCAD;
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const r2 = (v) => Math.round(v * 1000) / 1000;
  const f = (v) => String(+(+v).toFixed(2));

  /* ------------------------------------------------------------------ size tables ------------------------------------------------------------------ */
  const DEFAULT_TABLES = {
    hexBolt: { std: 'ISO 4014 / ISO 4017', cols: ['d', 'P', 's', 'k'], rows: {
      M3: [3, 0.5, 5.5, 2], M4: [4, 0.7, 7, 2.8], M5: [5, 0.8, 8, 3.5], M6: [6, 1, 10, 4], M8: [8, 1.25, 13, 5.3], M10: [10, 1.5, 16, 6.4],
      M12: [12, 1.75, 18, 7.5], M14: [14, 2, 21, 8.8], M16: [16, 2, 24, 10], M20: [20, 2.5, 30, 12.5], M24: [24, 3, 36, 15], M30: [30, 3.5, 46, 18.7], M36: [36, 4, 55, 22.5] } },
    shcs: { std: 'ISO 4762', cols: ['d', 'P', 'dk', 'k', 's', 't'], rows: {
      M3: [3, 0.5, 5.5, 3, 2.5, 1.3], M4: [4, 0.7, 7, 4, 3, 2], M5: [5, 0.8, 8.5, 5, 4, 2.5], M6: [6, 1, 10, 6, 5, 3], M8: [8, 1.25, 13, 8, 6, 4],
      M10: [10, 1.5, 16, 10, 8, 5], M12: [12, 1.75, 18, 12, 10, 6], M14: [14, 2, 21, 14, 12, 7], M16: [16, 2, 24, 16, 14, 8], M20: [20, 2.5, 30, 20, 17, 10],
      M24: [24, 3, 36, 24, 19, 12], M30: [30, 3.5, 45, 30, 22, 15.5], M36: [36, 4, 54, 36, 27, 19] } },
    csk: { std: 'ISO 10642', cols: ['d', 'P', 'dk', 'k', 's'], rows: {
      M3: [3, 0.5, 6.72, 1.86, 2], M4: [4, 0.7, 8.96, 2.48, 2.5], M5: [5, 0.8, 11.2, 3.1, 3], M6: [6, 1, 13.44, 3.72, 4], M8: [8, 1.25, 17.92, 4.96, 5],
      M10: [10, 1.5, 22.4, 6.2, 6], M12: [12, 1.75, 26.88, 7.44, 8], M16: [16, 2, 33.6, 8.8, 10], M20: [20, 2.5, 40.32, 10.16, 12] } },
    nut: { std: 'ISO 4032', cols: ['d', 'P', 's', 'm'], rows: {
      M3: [3, 0.5, 5.5, 2.4], M4: [4, 0.7, 7, 3.2], M5: [5, 0.8, 8, 4.7], M6: [6, 1, 10, 5.2], M8: [8, 1.25, 13, 6.8], M10: [10, 1.5, 16, 8.4],
      M12: [12, 1.75, 18, 10.8], M14: [14, 2, 21, 12.8], M16: [16, 2, 24, 14.8], M20: [20, 2.5, 30, 18], M24: [24, 3, 36, 21.5], M30: [30, 3.5, 46, 25.6], M36: [36, 4, 55, 31] } },
    washer: { std: 'ISO 7089', cols: ['d1', 'd2', 'h'], rows: {
      M3: [3.2, 7, 0.5], M4: [4.3, 9, 0.8], M5: [5.3, 10, 1], M6: [6.4, 12, 1.6], M8: [8.4, 16, 1.6], M10: [10.5, 20, 2], M12: [13, 24, 2.5],
      M14: [15, 28, 2.5], M16: [17, 30, 3], M20: [21, 37, 3], M24: [25, 44, 4], M30: [31, 56, 4], M36: [37, 66, 5] } },
    rivet: { std: 'ISO 15977 (open end, dome head)', cols: ['d', 'dk', 'k', 'dm'], rows: {
      '2.4': [2.4, 5, 1, 1.55], '3.0': [3, 6.3, 1.25, 1.95], '3.2': [3.2, 6.7, 1.3, 2], '4.0': [4, 8.4, 1.7, 2.45], '4.8': [4.8, 10.1, 2, 2.95],
      '5.0': [5, 10.5, 2.1, 2.95], '6.0': [6, 12.6, 2.5, 3.4], '6.4': [6.4, 13.4, 2.7, 3.9] } },
  };
  const LS_TABLES = 'webcad.fastlib.tables.v1';
  let tables = loadTables();
  function loadTables() {
    const t = JSON.parse(JSON.stringify(DEFAULT_TABLES));
    try {
      const u = JSON.parse(localStorage.getItem(LS_TABLES) || 'null');
      if (u && typeof u === 'object') for (const [k, v] of Object.entries(u)) if (v && v.rows && Array.isArray(v.cols)) t[k] = v;
    } catch (e) { /* ignore */ }
    return t;
  }
  function row(tab, size) {
    const T = tables[tab];
    if (!T) throw new Error(`No table "${tab}".`);
    const r = T.rows[size];
    if (!r) throw new Error(`Size ${size} is not in table ${tab} (${T.std}). Add it with Edit tables.`);
    const o = {};
    T.cols.forEach((c, i) => { o[c] = +r[i]; });
    return o;
  }

  /* ------------------------------------------------------------------ builder ------------------------------------------------------------------ */
  const LAYERS = { OUTLINE: [7, 'CONTINUOUS', 0.5], THIN: [8, 'CONTINUOUS', 0.25], THREAD: [4, 'CONTINUOUS', 0.25], HIDDEN: [6, 'HIDDEN', 0.25],
    CENTER: [1, 'CENTER', 0.25], HATCH: [8, 'CONTINUOUS', 0.18], DIMS: [3, 'CONTINUOUS', 0.25], TEXT: [2, 'CONTINUOUS', 0.25] };
  function builder(opts) {
    const ents = [];
    let layer = 'OUTLINE';
    const push = (e) => { ents.push({ layer, ...e }); };
    const pts = (a) => a.map((p) => (Array.isArray(p) ? P(p[0], p[1]) : p));
    const dimOn = opts.dims !== false, cenOn = opts.centers !== false;
    const b = {
      ents,
      L(n) { layer = n; return b; },
      line(x1, y1, x2, y2) { push({ type: 'line', x1, y1, x2, y2 }); },
      pl(a, closed = false) { push({ type: 'pline', closed, pts: pts(a) }); },
      rect(x1, y1, x2, y2) { push({ type: 'pline', closed: true, pts: [P(x1, y1), P(x2, y1), P(x2, y2), P(x1, y2)] }); },
      circle(cx, cy, r) { push({ type: 'circle', cx, cy, r }); },
      arc(cx, cy, r, a1, a2) { push({ type: 'arc', cx, cy, r, a1: G.rad(a1), a2: G.rad(a2) }); },
      poly(cx, cy, r, n, startDeg) { push({ type: 'pline', closed: true, pts: Array.from({ length: n }, (_, i) => G.polar(P(cx, cy), G.rad(startDeg) + i * G.TAU / n, r)) }); },
      hatch(a, pattern = 'ANSI31', scale = 1) { const l = layer; layer = 'HATCH'; push({ type: 'hatch', pattern, scale, angle: 0, loops: [pts(a)] }); layer = l; },
      text(x, y, h, s, align = 'left') { const l = layer; layer = 'TEXT'; push({ type: 'text', x, y, h, rot: 0, text: String(s), align }); layer = l; },
      /* horizontal dim between x1..x2 measured at y, dimension line at yd */
      dimH(x1, x2, y, yd, txt, y2) { if (!dimOn || Math.abs(x2 - x1) < 1e-9) return; const l = layer; layer = 'DIMS'; push({ type: 'dim', x1, y1: y, x2, y2: y2 == null ? y : y2, ox: (x1 + x2) / 2, oy: yd, rot: 0, dimstyle: W().S.dimStyle, ...(txt ? { text: txt } : {}) }); layer = l; },
      dimV(x, y1, y2, xd, txt, x2) { if (!dimOn || Math.abs(y2 - y1) < 1e-9) return; const l = layer; layer = 'DIMS'; push({ type: 'dim', x1: x, y1, x2: x2 == null ? x : x2, y2, ox: xd, oy: (y1 + y2) / 2, rot: Math.PI / 2, dimstyle: W().S.dimStyle, ...(txt ? { text: txt } : {}) }); layer = l; },
      cl(x1, y1, x2, y2) { if (!cenOn) return; const l = layer; layer = 'CENTER'; push({ type: 'line', x1, y1, x2, y2 }); layer = l; },
      cross(cx, cy, r) { b.cl(cx - r, cy, cx + r, cy); b.cl(cx, cy - r, cx, cy + r); },
    };
    return b;
  }
  /* mirror a half-profile (x >= 0) about the Y axis */
  const mirrorX = (a) => a.map(([x, y]) => [-x, y]);

  /* ------------------------------------------------------------------ part definitions ------------------------------------------------------------------ */
  const SIZE = { k: 'size', label: 'Size', type: 'size' };
  const LEN = (def) => ({ k: 'L', label: 'Length L', def, batch: true });
  const VIEWS = { k: 'views', label: 'Views', type: 'select', options: ['Side + end', 'Side only', 'End only'], def: 'Side + end' };

  /* thread side view: shank from x=0 to L, threaded from L-b, chamfer c at the end */
  function shank(b, d, d3, L, bl, c) {
    b.L('OUTLINE').pl([[0, d / 2], [L - c, d / 2], [L, d / 2 - c], [L, -d / 2 + c], [L - c, -d / 2], [0, -d / 2]]);
    b.L('THREAD');
    b.line(L - bl, d3 / 2, L, d3 / 2); b.line(L - bl, -d3 / 2, L, -d3 / 2);
    if (bl < L - 1e-9) b.L('OUTLINE').line(L - bl, d / 2, L - bl, -d / 2);
  }
  const minor = (d, P) => d - 1.2269 * P;
  const threadLen = (d, L) => (L <= 125 ? 2 * d + 6 : L <= 200 ? 2 * d + 12 : 2 * d + 25);   // ISO 888

  const PARTS = {
    hexBolt: {
      cat: 'Bolts & screws', tags: 'ISO 4014 ISO 4017 DIN 931 DIN 933', label: 'Hex bolt / screw (ISO 4014/4017)', table: 'hexBolt',
      params: [SIZE, LEN(50), { k: 'full', label: 'Fully threaded (ISO 4017)', type: 'bool', def: false }, VIEWS],
      make(p, o) {
        const t = row('hexBolt', p.size), { d, s, k } = t, L = +p.L;
        const e = s / Math.cos(Math.PI / 6), d3 = minor(d, t.P), bl = p.full ? L : Math.min(L, threadLen(d, L));
        const b = builder(o), side = p.views !== 'End only', end = p.views !== 'Side only';
        if (side) {
          b.L('OUTLINE').rect(-k, -e / 2, 0, e / 2);
          b.line(-k, -e / 4, 0, -e / 4); b.line(-k, e / 4, 0, e / 4);     // the two visible edges of the hexagon
          shank(b, d, d3, L, bl, t.P);
          b.cl(-k - 3, 0, L + 3, 0);
          b.dimH(0, L, -d / 2, -e / 2 - 3 * th(o, d), null);
          b.dimH(-k, 0, e / 2, e / 2 + 2 * th(o, d), null);
          b.dimV(L, -d / 2, d / 2, L + 3 * th(o, d), p.size);
          if (bl < L) b.dimH(L - bl, L, d / 2, e / 2 + 2 * th(o, d), null);
        }
        if (end) {
          const ex = side ? -k - e / 2 - Math.max(8, e * 0.6) : 0;
          b.L('OUTLINE').poly(ex, 0, e / 2, 6, 90);
          b.L('THIN').circle(ex, 0, s / 2 * 0.95);
          b.cross(ex, 0, e / 2 + 2);
          b.dimH(ex - s / 2, ex + s / 2, 0, -e / 2 - 3 * th(o, d), null);
        }
        return { title: `Hex ${p.full ? 'screw ISO 4017' : 'bolt ISO 4014'} ${p.size}×${f(L)}`, block: `${p.full ? 'ISO4017' : 'ISO4014'}-${p.size}x${f(L)}`, ents: b.ents };
      },
    },
    shcs: {
      cat: 'Bolts & screws', tags: 'ISO 4762 DIN 912 allen', label: 'Socket head cap screw (ISO 4762)', table: 'shcs',
      params: [SIZE, LEN(30), VIEWS],
      make(p, o) {
        const t = row('shcs', p.size), { d, dk, k, s } = t, L = +p.L, tt = t.t, d3 = minor(d, t.P);
        const bl = Math.min(L, 2 * d + 12) >= L - 0.5 * d ? L : 2 * d + 12;
        const b = builder(o), side = p.views !== 'End only', end = p.views !== 'Side only';
        const c = Math.min(0.08 * dk, 0.6);
        if (side) {
          b.L('OUTLINE').pl([[0, dk / 2], [-k + c, dk / 2], [-k, dk / 2 - c], [-k, -dk / 2 + c], [-k + c, -dk / 2], [0, -dk / 2]], true);
          const e = s / Math.cos(Math.PI / 6);
          b.L('HIDDEN').pl([[-k, e / 2], [-k + tt, e / 2], [-k + tt + e / 2 * 0.577, 0], [-k + tt, -e / 2], [-k, -e / 2]]);
          shank(b, d, d3, L, bl, t.P);
          b.cl(-k - 3, 0, L + 3, 0);
          b.dimH(0, L, -d / 2, -dk / 2 - 3 * th(o, d), null);
          b.dimH(-k, 0, dk / 2, dk / 2 + 2 * th(o, d), null);
          b.dimV(-k, -dk / 2, dk / 2, -k - 3 * th(o, d), 'Ø<>');
          b.dimV(L, -d / 2, d / 2, L + 3 * th(o, d), p.size);
        }
        if (end) {
          const ex = side ? -k - dk / 2 - Math.max(10, dk * 0.8) : 0, e = s / Math.cos(Math.PI / 6);
          b.L('OUTLINE').circle(ex, 0, dk / 2); b.poly(ex, 0, e / 2, 6, 0);
          b.cross(ex, 0, dk / 2 + 2);
          b.dimV(ex, -s / 2, s / 2, ex + dk / 2 + 2 * th(o, d), null, ex);
        }
        return { title: `Socket head cap screw ISO 4762 ${p.size}×${f(L)}`, block: `ISO4762-${p.size}x${f(L)}`, ents: b.ents };
      },
    },
    csk: {
      cat: 'Bolts & screws', tags: 'ISO 10642 DIN 7991 flat head', label: 'Countersunk socket screw (ISO 10642)', table: 'csk',
      params: [SIZE, LEN(25), VIEWS],
      make(p, o) {
        const t = row('csk', p.size), { d, dk, k, s } = t, L = +p.L, d3 = minor(d, t.P);
        const bl = Math.min(L, 2 * d + 12) >= L - 0.5 * d ? L : 2 * d + 12;
        const b = builder(o), side = p.views !== 'End only', end = p.views !== 'Side only';
        // overall length L includes the head for countersunk screws: head from x=0 to k, shank to L
        if (side) {
          const sh = builder(o); shank(sh, d, d3, L - k, bl - k > 0 ? Math.min(bl, L - k) : L - k, t.P);
          sh.ents.forEach((e) => b.ents.push(Ent.transform(e, G.mTranslate(k, 0))));
          b.L('OUTLINE').pl([[k, d / 2], [0, dk / 2], [0, -dk / 2], [k, -d / 2]]);
          const e = s / Math.cos(Math.PI / 6), tt = Math.min(0.6 * k + 0.3 * d, L * 0.4);
          b.L('HIDDEN').pl([[0, e / 2], [tt, e / 2], [tt + e / 2 * 0.577, 0], [tt, -e / 2], [0, -e / 2]]);
          b.cl(-3, 0, L + 3, 0);
          b.dimH(0, L, -dk / 2, -dk / 2 - 3 * th(o, d), null, -d / 2);
          b.dimV(0, -dk / 2, dk / 2, -3 * th(o, d), 'Ø<>');
          b.dimV(L, -d / 2, d / 2, L + 3 * th(o, d), p.size);
          b.text(k + 1, dk / 2 + th(o, d), th(o, d), '90°');
        }
        if (end) {
          const ex = side ? -dk / 2 - Math.max(10, dk * 0.6) : 0, e = s / Math.cos(Math.PI / 6);
          b.L('OUTLINE').circle(ex, 0, dk / 2); b.poly(ex, 0, e / 2, 6, 0);
          b.cross(ex, 0, dk / 2 + 2);
        }
        return { title: `Countersunk socket screw ISO 10642 ${p.size}×${f(L)}`, block: `ISO10642-${p.size}x${f(L)}`, ents: b.ents };
      },
    },
    nut: {
      cat: 'Nuts', tags: 'ISO 4032 DIN 934', label: 'Hex nut (ISO 4032)', table: 'nut',
      params: [SIZE, VIEWS],
      make(p, o) {
        const t = row('nut', p.size), { d, s, m } = t, e = s / Math.cos(Math.PI / 6), d3 = minor(d, t.P);
        const b = builder(o), side = p.views !== 'End only', end = p.views !== 'Side only';
        if (side) {
          b.L('OUTLINE').rect(0, -e / 2, m, e / 2);
          b.line(0, -e / 4, m, -e / 4); b.line(0, e / 4, m, e / 4);
          b.L('HIDDEN').line(0, d3 / 2, m, d3 / 2); b.line(0, -d3 / 2, m, -d3 / 2);
          b.cl(-3, 0, m + 3, 0);
          b.dimH(0, m, -e / 2, -e / 2 - 3 * th(o, d), null);
        }
        if (end) {
          const ex = side ? m + e / 2 + Math.max(8, e * 0.6) : 0;
          b.L('OUTLINE').poly(ex, 0, e / 2, 6, 90);
          b.L('THIN').circle(ex, 0, s / 2 * 0.95);
          b.L('OUTLINE').circle(ex, 0, d3 / 2);
          b.L('THREAD').arc(ex, 0, d / 2, 0, 270);                      // ¾ circle = internal thread major diameter
          b.cross(ex, 0, e / 2 + 2);
          b.dimH(ex - s / 2, ex + s / 2, 0, -e / 2 - 3 * th(o, d), null);
          b.text(ex - d / 2, e / 2 + th(o, d), th(o, d), p.size);
        }
        return { title: `Hex nut ISO 4032 ${p.size}`, block: `ISO4032-${p.size}`, ents: b.ents };
      },
    },
    washer: {
      cat: 'Washers', tags: 'ISO 7089 DIN 125', label: 'Plain washer (ISO 7089)', table: 'washer',
      params: [SIZE, VIEWS],
      make(p, o) {
        const { d1, d2, h } = row('washer', p.size);
        const b = builder(o), side = p.views !== 'End only', end = p.views !== 'Side only';
        if (side) {
          const top = [[0, d1 / 2], [h, d1 / 2], [h, d2 / 2], [0, d2 / 2]], bot = top.map(([x, y]) => [x, -y]);
          b.L('OUTLINE').pl(top, true); b.pl(bot, true);
          b.hatch(top); b.hatch(bot);
          b.cl(-3, 0, h + 3, 0);
          b.dimV(h, -d2 / 2, d2 / 2, h + 3 * th(o, d2), 'Ø<>');
          b.dimH(0, h, d2 / 2, d2 / 2 + 2 * th(o, d2), null);
        }
        if (end) {
          const ex = side ? h + d2 / 2 + Math.max(8, d2 * 0.4) : 0;
          b.L('OUTLINE').circle(ex, 0, d2 / 2); b.circle(ex, 0, d1 / 2);
          b.cross(ex, 0, d2 / 2 + 2);
          b.dimV(ex, -d1 / 2, d1 / 2, ex + d2 / 2 + 3 * th(o, d2), 'Ø<>', ex);
        }
        return { title: `Plain washer ISO 7089 ${p.size}`, block: `ISO7089-${p.size}`, ents: b.ents };
      },
    },
    rivet: {
      cat: 'Rivets', tags: 'ISO 15977 pop rivet', label: 'Blind rivet, open end (ISO 15977)', table: 'rivet',
      params: [SIZE, LEN(10), { k: 'p', label: 'Mandrel protrusion', def: 27 }, { k: 'section', label: 'Show in section', type: 'bool', def: true }],
      make(p, o) {
        const { d, dk, k, dm } = row('rivet', p.size), L = +p.L, prot = +p.p;
        const b = builder(o), bore = dm + 0.1;
        // dome head through (0, ±dk/2) and (-k, 0)
        const xc = ((dk / 2) ** 2 - k * k) / (2 * k), R = xc + k, a = G.deg(Math.atan2(dk / 2, -xc));
        b.L('OUTLINE').arc(xc, 0, R, a, 360 - a);
        b.line(0, dk / 2, 0, d / 2); b.line(0, -dk / 2, 0, -d / 2);
        b.line(0, d / 2, L, d / 2); b.line(0, -d / 2, L, -d / 2); b.line(L, d / 2, L, -d / 2);
        if (p.section) {
          const hx = xc - Math.sqrt(Math.max(0, R * R - (bore / 2) ** 2));      // where the bore meets the dome
          const tb = G.deg(Math.atan2(bore / 2, hx - xc));
          const dome = Array.from({ length: 9 }, (_, i) => { const t = G.rad(a + (tb - a) * i / 8); return [xc + R * Math.cos(t), R * Math.sin(t)]; });
          const up = [[L, bore / 2], [L, d / 2], [0, d / 2], ...dome];
          b.L('THIN').line(hx, bore / 2, L, bore / 2); b.line(hx, -bore / 2, L, -bore / 2);
          b.hatch(up); b.hatch(up.map(([x, y]) => [x, -y]));
        }
        // mandrel: shank dm through the body, head at the blind end
        const mh = Math.min(d * 0.92, dm * 1.6), mhl = Math.max(1, dm * 0.8);
        b.L('OUTLINE').pl([[-k - prot, dm / 2], [L, dm / 2], [L, mh / 2], [L + mhl, mh / 2 * 0.8], [L + mhl, -mh / 2 * 0.8], [L, -mh / 2], [L, -dm / 2], [-k - prot, -dm / 2]], true);
        b.cl(-k - prot - 3, 0, L + mhl + 3, 0);
        b.dimH(0, L, -d / 2, -dk / 2 - 3 * th(o, d), null);
        b.dimV(L + mhl, -d / 2, d / 2, L + mhl + 3 * th(o, d), 'Ø<>', L);
        b.dimV(-k, -dk / 2, dk / 2, -k - prot * 0.4, 'Ø<>', 0);
        b.dimH(-k, 0, dk / 2, dk / 2 + 2 * th(o, d), null, 0);
        b.text(-k - prot, -dk / 2 - 4 * th(o, d), th(o, d), `Grip range: check the manufacturer's table for L = ${f(L)}`);
        return { title: `Blind rivet ${tables.rivet.std} Ø${p.size}×${f(L)}`, block: `RIVET-${p.size}x${f(L)}`, ents: b.ents };
      },
    },

    /* ---------------- tooling: axis vertical, origin at the bottom centre, right half in section ---------------- */
    headingDie: {
      cat: 'Tooling', tags: 'cold heading header die', label: 'Heading die insert', params: [
        { k: 'OD', label: 'Outside Ø', def: 40 }, { k: 'H', label: 'Height', def: 60 }, { k: 'bore', label: 'Bore Ø (working land)', def: 12.2 },
        { k: 'entryD', label: 'Entry Ø', def: 14 }, { k: 'entryL', label: 'Entry depth', def: 3 }, { k: 'land', label: 'Land length', def: 25 },
        { k: 'relief', label: 'Relief Ø (0 = none)', def: 12.6 }, { k: 'ch', label: 'Outer chamfer', def: 1 }, { k: 'mat', label: 'Material', type: 'text', def: 'Carbide / HSS 60-62 HRC' }],
      make(p, o) {
        const OD = +p.OD, H = +p.H, r = p.bore / 2, eD = Math.max(+p.entryD, +p.bore), eL = +p.entryL, land = Math.min(+p.land, H - eL), ch = +p.ch;
        const rel = +p.relief > p.bore ? p.relief / 2 : r;
        const sec = [[rel, 0], [OD / 2 - ch, 0], [OD / 2, ch], [OD / 2, H - ch], [OD / 2 - ch, H], [eD / 2, H], [r, H - eL], [r, H - eL - land], [rel, H - eL - land]];
        if (rel === r) sec.splice(-1, 1);
        const b = builder(o);
        b.L('OUTLINE').pl(sec, true); b.pl(mirrorX(sec), true);
        b.hatch(sec);
        b.cl(0, -5, 0, H + 5);
        const T = th(o, OD);
        b.dimH(-OD / 2, OD / 2, 0, -3 * T);
        b.dimV(OD / 2, 0, H, OD / 2 + 3 * T);
        b.dimH(-r, r, H - eL - land / 2, H + 3 * T, 'Ø<>');
        b.dimH(-eD / 2, eD / 2, H, H + 6 * T, 'Ø<>');
        b.dimV(-OD / 2, H - eL - land, H - eL, -OD / 2 - 3 * T, null, -r);
        if (rel !== r) b.dimH(-rel, rel, 0, 3 * T, 'Ø<>');
        b.text(-OD / 2, -7 * T, T, `HEADING DIE  Ø${f(OD)} × ${f(H)}   BORE Ø${f(p.bore)}   ${p.mat}`);
        return { title: `Heading die Ø${f(OD)}×${f(H)}, bore Ø${f(p.bore)}`, block: `DIE-${f(OD)}x${f(H)}-${f(p.bore)}`, ents: b.ents, shape: { revY: [sec] } };
      },
    },
    headingPunch: {
      cat: 'Tooling', label: 'Heading punch (head cavity)', params: [
        { k: 'D', label: 'Punch Ø', def: 30 }, { k: 'L', label: 'Length', def: 70 }, { k: 'cav', label: 'Cavity Ø (head Ø)', def: 18 },
        { k: 'depth', label: 'Cavity depth (head height)', def: 7.5 }, { k: 'draft', label: 'Cavity draft (° per side)', def: 1 },
        { k: 'collar', label: 'Collar Ø (0 = none)', def: 36 }, { k: 'collarT', label: 'Collar thickness', def: 8 }, { k: 'mat', label: 'Material', type: 'text', def: 'M2 HSS 60-62 HRC' }],
      make(p, o) {
        const D = +p.D, L = +p.L, cr = p.cav / 2, dep = +p.depth, cT = +p.collarT, CD = +p.collar > D ? +p.collar : 0;
        const crTop = Math.max(0.1, cr - dep * Math.tan(G.rad(+p.draft)));
        const sec = [[cr, 0], [D / 2 - 0.5, 0], [D / 2, 0.5]];
        if (CD) sec.push([D / 2, L - cT], [CD / 2, L - cT], [CD / 2, L]); else sec.push([D / 2, L - 0.5], [D / 2 - 0.5, L]);
        sec.push([0, L], [0, dep], [crTop, dep]);
        const b = builder(o);
        b.L('OUTLINE').pl(sec, true);
        b.pl(mirrorX(sec), true);
        b.hatch(sec);
        b.cl(0, -5, 0, L + 5);
        const T = th(o, D);
        b.dimH(-D / 2, D / 2, 0.5, -3 * T, 'Ø<>');
        b.dimH(-cr, cr, 0, -6 * T, 'Ø<>');
        b.dimV(D / 2, 0, L, (CD || D) / 2 + 3 * T);
        b.dimV(-cr, 0, dep, -D / 2 - 3 * T, null, -crTop);
        if (CD) { b.dimH(-CD / 2, CD / 2, L, L + 3 * T, 'Ø<>'); b.dimV(-CD / 2, L - cT, L, -CD / 2 - 3 * T); }
        b.text(-D / 2, -9 * T, T, `HEADING PUNCH  Ø${f(D)} × ${f(L)}   CAVITY Ø${f(p.cav)} × ${f(dep)}   ${p.mat}`);
        return { title: `Heading punch Ø${f(D)}×${f(L)}`, block: `PUNCH-${f(D)}x${f(L)}`, ents: b.ents, shape: { revY: [sec] } };
      },
    },
    extrusionDie: {
      cat: 'Tooling', label: 'Forward extrusion die', params: [
        { k: 'OD', label: 'Outside Ø', def: 45 }, { k: 'H', label: 'Height', def: 50 }, { k: 'd0', label: 'Container (entry) Ø', def: 12.2 },
        { k: 'd1', label: 'Extruded Ø', def: 10.2 }, { k: 'angle', label: 'Included die angle 2α (°)', def: 30 }, { k: 'land', label: 'Land length', def: 2 },
        { k: 'relief', label: 'Relief Ø', def: 10.6 }, { k: 'mat', label: 'Material', type: 'text', def: 'Carbide' }],
      make(p, o) {
        const OD = +p.OD, H = +p.H, r0 = p.d0 / 2, r1 = p.d1 / 2, land = +p.land, rel = Math.max(+p.relief / 2, r1 + 0.05);
        const coneL = (r0 - r1) / Math.tan(G.rad(p.angle / 2));
        const yLand = H * 0.45, yCone = yLand + land;
        const sec = [[rel, 0], [OD / 2 - 1, 0], [OD / 2, 1], [OD / 2, H - 1], [OD / 2 - 1, H], [r0, H], [r0, yCone + coneL], [r1, yCone], [r1, yLand], [rel, yLand]];
        const b = builder(o);
        b.L('OUTLINE').pl(sec, true); b.pl(mirrorX(sec), true);
        b.hatch(sec);
        b.cl(0, -5, 0, H + 5);
        const T = th(o, OD);
        b.dimH(-OD / 2, OD / 2, 0, -3 * T, 'Ø<>');
        b.dimV(OD / 2, 0, H, OD / 2 + 3 * T);
        b.dimH(-r0, r0, H, H + 3 * T, 'Ø<>');
        b.dimH(-r1, r1, yCone - land / 2, H + 6 * T, 'Ø<>');
        b.dimV(-OD / 2, yLand, yCone, -OD / 2 - 3 * T, null, -r1);
        b.text(r0 + T, yCone + coneL / 2, T, `2α = ${f(p.angle)}°`);
        const red = (1 - (p.d1 / p.d0) ** 2) * 100;
        b.text(-OD / 2, -7 * T, T, `EXTRUSION DIE  Ø${f(p.d0)} → Ø${f(p.d1)}   REDUCTION ${red.toFixed(1)} %   ${p.mat}`);
        return { title: `Extrusion die Ø${f(p.d0)}→Ø${f(p.d1)} (${red.toFixed(1)} % reduction)`, block: `EXTDIE-${f(p.d0)}-${f(p.d1)}`, ents: b.ents, shape: { revY: [sec] },
          notes: red > 35 ? `Area reduction ${red.toFixed(1)} % is high for open-die forward extrusion of steel (typically ≤ 25–35 %). Check it.` : '' };
      },
    },
    ejectorPin: {
      cat: 'Tooling', label: 'Knock-out / ejector pin', params: [
        { k: 'd', label: 'Pin Ø', def: 8 }, { k: 'L', label: 'Overall length', def: 100 }, { k: 'hd', label: 'Head Ø', def: 14 }, { k: 'ht', label: 'Head thickness', def: 5 },
        { k: 'tip', label: 'Tip Ø (0 = same)', def: 0 }, { k: 'tipL', label: 'Tip length (0 = auto)', def: 0 }, { k: 'mat', label: 'Material', type: 'text', def: 'HSS 58-60 HRC' }],
      make(p, o) {
        const d = +p.d, L = +p.L, hd = +p.hd, ht = +p.ht, tip = +p.tip > 0 && +p.tip < d ? +p.tip : 0, tL = tip ? Math.min(+p.tipL || d, L - ht) : 0;
        const half = [[0, 0], [(tip || d) / 2 - 0.2, 0], [(tip || d) / 2, 0.2]];
        if (tip) half.push([tip / 2, tL], [d / 2, tL + (d - tip) / 2]);
        half.push([d / 2, L - ht], [hd / 2, L - ht], [hd / 2, L], [0, L]);
        const b = builder(o);
        b.L('OUTLINE').pl([...half, ...mirrorX(half).reverse()], true);
        b.line(-d / 2, L - ht, d / 2, L - ht);
        if (tip) b.line(-d / 2, tL + (d - tip) / 2, d / 2, tL + (d - tip) / 2);
        b.cl(0, -3, 0, L + 3);
        const T = th(o, hd);
        b.dimV(hd / 2, 0, L, hd / 2 + 3 * T, null, hd / 2);
        b.dimH(-hd / 2, hd / 2, L, L + 3 * T, 'Ø<>');
        b.dimH(-d / 2, d / 2, L / 2, -d / 2 - 3 * T, 'Ø<>');
        b.dimV(-hd / 2, L - ht, L, -hd / 2 - 3 * T);
        if (tip) { b.dimH(-tip / 2, tip / 2, tL / 2, -3 * T, 'Ø<>'); b.dimV(-tip / 2, 0, tL, -d / 2 - 6 * T, null, -tip / 2); }
        b.text(-hd / 2, -6 * T, T, `KNOCK-OUT PIN  Ø${f(d)} × ${f(L)}   ${p.mat}`);
        return { title: `Knock-out pin Ø${f(d)}×${f(L)}`, block: `KOPIN-${f(d)}x${f(L)}`, ents: b.ents, shape: { revY: [half.concat([[0, L], [0, 0]]).filter((q, i, a) => i === 0 || q[0] !== a[i - 1][0] || q[1] !== a[i - 1][1])] } };
      },
    },

    /* ---------------- cold forming: upset-stage planner ---------------- */
    upsetStages: {
      cat: 'Cold forming', label: 'Upset stage planner (headed part)', params: [
        { k: 'd0', label: 'Wire / blank Ø d0', def: 12 }, { k: 'D', label: 'Head Ø', def: 20 }, { k: 'h', label: 'Head height', def: 8 },
        { k: 'Ls', label: 'Shank length under head', def: 40 }, { k: 'limit', label: 'Max free upset length per blow (× d)', def: 2.3 },
        { k: 'mat', label: 'Material', type: 'text', def: 'Steel wire, spheroidize-annealed' }],
      make(p, o) {
        const d0 = +p.d0, D = +p.D, h = +p.h, Ls = +p.Ls, lim = +p.limit;
        if (!(D > d0)) throw new Error('Head Ø must be larger than the wire Ø.');
        const area = (dd) => Math.PI / 4 * dd * dd;
        const V = area(D) * h, Lu = V / area(d0), ratio = Lu / d0, Lb = Lu + Ls;
        // number of blows from the usual gathering rule: ≤ lim×d0 one blow, ≤ 4.5×d0 two (cone preform), ≤ 6.5×d0 three
        const n = ratio <= lim ? 1 : ratio <= 4.5 ? 2 : ratio <= 6.5 ? 3 : 4;
        const stages = [{ name: 'Cut blank', dia: d0, len: Lu }];
        if (n > 1) {
          const last = Math.min(D * 0.95, Math.max(d0 * 1.1, Math.cbrt(V / (Math.PI / 4 * lim))));   // last preform: its free length ≤ lim × its Ø
          for (let i = 1; i < n; i++) { const dia = d0 * (last / d0) ** (i / (n - 1)); stages.push({ name: `Preform ${i}`, dia, len: V / area(dia) }); }
        }
        stages.push({ name: 'Final head', dia: D, len: h });
        const blows = stages.length - 1;
        const b = builder(o), T = th(o, D);
        let x = 0;
        const gap = Math.max(D, 15) * 1.6;
        stages.forEach((s, i) => {
          const cx = x + D / 2;
          b.L('OUTLINE').rect(cx - d0 / 2, 0, cx + d0 / 2, Ls);
          b.L(i === 0 ? 'OUTLINE' : 'OUTLINE').rect(cx - s.dia / 2, Ls, cx + s.dia / 2, Ls + s.len);
          b.cl(cx, -3, cx, Ls + s.len + 3);
          b.dimH(cx - s.dia / 2, cx + s.dia / 2, Ls + s.len, Ls + s.len + 3 * T, 'Ø<>');
          b.dimV(cx + s.dia / 2, Ls, Ls + s.len, cx + Math.max(s.dia, d0) / 2 + 3 * T);
          b.text(cx - D / 2, -3 * T, T, i === 0 ? 'BLANK' : i === stages.length - 1 ? `BLOW ${i} (FINAL)` : `BLOW ${i}`);
          if (i < stages.length - 1) b.text(cx - D / 2, -4.8 * T, T * 0.8, `free length ${f(s.len / s.dia)} × Ø`);
          x += gap;
        });
        b.dimV(D / 2 - d0 / 2, 0, Ls + Lu, -3 * T, null, D / 2 - d0 / 2);
        const lines = [
          `UPSET PLAN  d0 = Ø${f(d0)}  HEAD Ø${f(D)} × ${f(h)}  SHANK ${f(Ls)}   (${p.mat})`,
          `Head volume ${f(V)} mm³  →  upset length ${f(Lu)} mm  =  ${f(ratio)} × d0   ·   Blank length ${f(Lb)} mm`,
          `${blows} blow(s) at ≤ ${f(lim)}×d free length per blow.  Rule of thumb only: check flow, die fill and buckling with your process data.`,
        ];
        lines.forEach((s, i) => b.text(0, -8 * T - i * 1.8 * T, T, s));
        return { title: `Upset plan: Ø${f(d0)} → head Ø${f(D)}×${f(h)} (${blows} blow${blows > 1 ? 's' : ''})`, block: `UPSET-${f(d0)}-${f(D)}x${f(h)}`, ents: b.ents, shape: { stages: stages.map((s2, i) => ({ cx: i * Math.max(D, 15) * 1.6 + D / 2, d0, Ls, dia: s2.dia, len: s2.len })) },
          notes: `Blank ${f(Lb)} mm, upset ratio ${f(ratio)}×d0, ${blows} blow(s).` + (blows > 1 ? ' Blow 1 needs a cone-preform punch that guides the wire (free length above the single-blow limit).' : '') + (ratio > 6.5 ? ' Upset ratio above 6.5×d0: consider a larger wire or a different process (e.g. extrude the shank).' : '') };
      },
    },
  };
  /* other modules add parts and tables here */
  function register(type, def, table) {
    if (table) {
      const [name, t] = table;
      DEFAULT_TABLES[name] = t;
      let user = null;
      try { user = (JSON.parse(localStorage.getItem(LS_TABLES) || 'null') || {})[name]; } catch (e) { /* ignore */ }
      tables[name] = user && user.rows && Array.isArray(user.cols) ? user : JSON.parse(JSON.stringify(t));
    }
    if (type) PARTS[type] = def;
  }
  /* text height for notes/dims, relative to the part size */
  function th(o, size) { return o.textH || Math.max(1, Math.min(5, size / 6)); }

  /* ------------------------------------------------------------------ make / place ------------------------------------------------------------------ */
  function defaults(type) {
    const def = PARTS[type];
    if (!def) throw new Error(`Unknown part type "${type}". Types: ${Object.keys(PARTS).join(', ')}`);
    const p = {};
    for (const q of def.params) {
      if (q.type === 'size') { const tb = q.table || def.table, sizes = Object.keys(tables[tb].rows); p[q.k] = q.def && sizes.includes(q.def) ? q.def : sizes.includes('M12') ? 'M12' : sizes[Math.floor(sizes.length / 2)]; } else p[q.k] = q.def;
    }
    return p;
  }
  function make(type, params = {}, opts = {}) {
    const def = PARTS[type];
    const p = { ...defaults(type), ...params };
    for (const q of def.params) {
      if (!q.type || q.type === 'number') {
        const v = +p[q.k];
        if (!isFinite(v) || (v < 0) || (v === 0 && !/0 =/.test(q.label))) throw new Error(`${q.label}: enter a positive number.`);
        p[q.k] = v;
      }
    }
    const r = def.make(p, opts);
    // small parts: dimension text in proportion to the part (the dimension style's height would swamp a 3 mm rivet)
    let gb = null;
    for (const e of r.ents) if (e.type !== 'dim' && e.type !== 'text') { const b = Ent.bbox(e); gb = gb ? { x1: Math.min(gb.x1, b.x1), y1: Math.min(gb.y1, b.y1), x2: Math.max(gb.x2, b.x2), y2: Math.max(gb.y2, b.y2) } : b; }
    const size = gb ? Math.max(gb.x2 - gb.x1, gb.y2 - gb.y1) : 100;
    if (size < 60 && !opts.dimStyleOnly) for (const e of r.ents) if (e.type === 'dim') { e.h = Math.max(0.6, size / 24); delete e.dimstyle; }
    let bb = null;
    for (const e of r.ents) { const b = Ent.bbox(e); bb = bb ? { x1: Math.min(bb.x1, b.x1), y1: Math.min(bb.y1, b.y1), x2: Math.max(bb.x2, b.x2), y2: Math.max(bb.y2, b.y2) } : b; }
    return { ...r, type, params: p, bbox: bb };
  }
  function ensureLayers(api) {
    for (const [n, [c, lt, lw]] of Object.entries(LAYERS)) if (!api.allLayers().some((l) => l.name === n)) api.allLayers().push({ ...W().newLayer(n, c), lt, lw });
  }
  const matrix = (at, rotDeg, s = 1) => { const a = G.rad(rotDeg || 0), c = Math.cos(a) * s, sn = Math.sin(a) * s; return [c, sn, -sn, c, at.x, at.y]; };
  /* add a made part at a point (as loose objects or as one block reference); returns the new ids */
  function addPart(api, part, at, rotDeg = 0, asBlock = false) {
    ensureLayers(api);
    if (asBlock) {
      const name = part.block.replace(/[<>/\\":;?*|=`,]/g, '_');
      if (!api.blocks()[name]) api.defineBlock(name, { base: P(0, 0), ents: part.ents.map((e) => ({ ...e })) });
      return [api.add({ type: 'insert', name, x: at.x, y: at.y, sx: 1, sy: 1, rot: G.rad(rotDeg || 0), layer: '0' }).id];
    }
    const m = matrix(at, rotDeg);
    return part.ents.map((e) => api.add(Ent.transform(e, m)).id);
  }
  /* scripting: cad.part('hexBolt', {size:'M10', L:40}, x, y, rot, {block:true, dims:false}) */
  function scriptPart(api, type, params, x = 0, y = 0, rot = 0, opts = {}) {
    const part = make(type, params, opts);
    return addPart(api, part, P(x, y), rot, !!opts.block);
  }

  /* interactive placement with preview */
  function placeInteractive(parts, opts) {
    const w = W();
    w.runGen('FASTLIB', (function* () {
      const api = w.api;
      let rot = 0;
      const bb = parts.reduce((a, q) => (a ? { x1: Math.min(a.x1, q.bbox.x1 + q.dx), y1: Math.min(a.y1, q.bbox.y1 + q.dy), x2: Math.max(a.x2, q.bbox.x2 + q.dx), y2: Math.max(a.y2, q.bbox.y2 + q.dy) } : { x1: q.bbox.x1 + q.dx, y1: q.bbox.y1 + q.dy, x2: q.bbox.x2 + q.dx, y2: q.bbox.y2 + q.dy }), null);
      const vr = api.viewRect(), bw = bb.x2 - bb.x1, bh = bb.y2 - bb.y1;
      if (!api.allEntities().length || bw > (vr.x2 - vr.x1) * 0.8 || bh > (vr.y2 - vr.y1) * 0.8 || bw < (vr.x2 - vr.x1) * 0.02) {
        api.zoomWindow(P(bb.x1 - bw * 0.3, bb.y1 - bh * 0.3), P(bb.x2 + bw * 0.3, bb.y2 + bh * 0.3));
      }
      const preview = (c) => { const out = []; for (const q of parts) { const m = matrix(c, rot); const off = G.mTranslate(q.dx, q.dy); for (const e of q.ents) out.push(Ent.transform(Ent.transform(e, off), m)); } return out; };
      for (;;) {
        api.preview = preview;
        const r = yield { type: 'point', prompt: parts.length > 1 ? `Insertion point for ${parts.length} parts` : `Insertion point for ${parts[0].title} (axis / bearing face)`, options: ['Rotate'] };
        if (r && r.option === 'Rotate') { const v = yield { type: 'angle', prompt: `Rotation angle <${rot}>`, default: rot }; if (typeof v === 'number') rot = v; continue; }
        if (!r || typeof r.x !== 'number') return;
        api.preview = null;
        let n = 0;
        for (const q of parts) {
          const a = G.rad(rot), at = P(r.x + q.dx * Math.cos(a) - q.dy * Math.sin(a), r.y + q.dx * Math.sin(a) + q.dy * Math.cos(a));
          n += addPart(api, q, at, rot, opts.block).length;
        }
        api.markDirty();
        api.log(parts.length > 1 ? `Placed ${parts.length} parts (${n} objects).` : `Placed ${parts[0].title}.`);
        if (parts.length === 1 && parts[0].notes) api.log(parts[0].notes, 'muted');
        return;
      }
    })());
  }

  /* batch: every size × every length in a grid (rows = sizes, columns = lengths) */
  function batch(type, base, sizes, lengths, opts) {
    const def = PARTS[type];
    const sp = def.params.find((q) => q.type === 'size'), sk = sp ? sp.k : 'size';
    const sz = sp ? (sizes.length ? sizes : [base[sk]]) : [null];
    const hasL = def.params.some((q) => q.batch);
    const ls = hasL && lengths.length ? lengths : [hasL ? base.L : null];
    const made = [];
    for (const s of sz) for (const L of ls) {
      const prm = { ...base };
      if (s != null) prm[sk] = s;
      if (L != null) prm.L = L;
      made.push(make(type, prm, opts));
    }
    const colW = Math.max(...made.map((m) => m.bbox.x2 - m.bbox.x1)) * 1.25 + 10;
    const rowH = Math.max(...made.map((m) => m.bbox.y2 - m.bbox.y1)) * 1.3 + 10;
    made.forEach((m, i) => {
      const r = Math.floor(i / ls.length), c = i % ls.length;
      m.dx = c * colW - m.bbox.x1; m.dy = -r * rowH;
      if (opts.labels !== false) m.ents.push({ type: 'text', layer: 'TEXT', x: m.bbox.x1, y: m.bbox.y1 - th(opts, 10) * 2.2, h: th(opts, 10), rot: 0, text: m.title, align: 'left' });
    });
    return made;
  }

  /* drawing sheet with filled title block, sized to fit the parts */
  function sheetFor(bbox) {
    const S = Commands.SHEETS || { A4: [297, 210], A3: [420, 297], A2: [594, 420], A1: [841, 594], A0: [1189, 841] };
    const w = bbox.x2 - bbox.x1, h = bbox.y2 - bbox.y1;
    const scales = [1, 2, 5, 10, 20, 50, 100], up = [2, 5, 10];
    for (const [name, [SW, SH]] of Object.entries(S)) {
      for (const k of up.slice().reverse()) if (w * k <= (SW - 30) * 0.8 && h * k <= (SH - 56) * 0.8) return { name, sc: 1 / k, label: `${k}:1` };
      for (const s of scales) if (w / s <= (SW - 30) * 0.8 && h / s <= (SH - 56) * 0.8) return { name, sc: s, label: `1:${s}` };
    }
    return { name: 'A0', sc: 100, label: '1:100' };
  }
  function placeSheet(api, bbox, fields) {
    if (!Commands.titleBlockDef) throw new Error('Title blocks are not available in this version.');
    const sh = fields.sheet && fields.sheet !== 'Auto' ? { name: fields.sheet, ...(() => { const r = sheetFor(bbox); return { sc: r.sc, label: r.label }; })() } : sheetFor(bbox);
    const [SW, SH] = Commands.SHEETS[sh.name];
    const name = 'TITLEBLOCK-' + sh.name;
    if (!api.blocks()[name]) api.defineBlock(name, Commands.titleBlockDef(sh.name));
    const cx = (bbox.x1 + bbox.x2) / 2, cy = (bbox.y1 + bbox.y2) / 2;
    const at = P(cx - (SW / 2 + 5) * sh.sc, cy - (SH / 2 + 10) * sh.sc);
    const attribs = { TITLE: fields.title || '', DWGNO: fields.dwgno || '', DRAWN: fields.drawn || '', DATE: new Date().toISOString().slice(0, 10), SCALE: sh.label, COMPANY: fields.company || '', CHECKED: '', SHEET: '1 / 1', REV: fields.rev || 'A' };
    const ins = api.add({ type: 'insert', name, x: at.x, y: at.y, sx: sh.sc, sy: sh.sc, rot: 0, attribs, layer: '0' });
    if (fields.material) api.add({ type: 'text', layer: 'TEXT', x: at.x + (SW - 190) * sh.sc, y: at.y + 50 * sh.sc, h: 3.5 * sh.sc, rot: 0, text: 'MATERIAL: ' + fields.material, align: 'left' });
    return { id: ins.id, sheet: sh.name, scale: sh.label };
  }

  /* ------------------------------------------------------------------ panel ------------------------------------------------------------------ */
  let panel = null;
  const FL3 = () => window.FastLib;
  const LS_FORM = 'webcad.fastlib.form.v1';
  function saveForm() {
    try { localStorage.setItem(LS_FORM, JSON.stringify({ type: q('#flType').value, sheet: collectSheet() })); } catch (e) { /* ignore */ }
  }
  const q = (s) => panel.querySelector(s);
  function build() {
    panel = document.createElement('div');
    panel.id = 'palFast';
    panel.className = 'palette';
    panel.hidden = true;
    panel.innerHTML = `<div class="pal-head"><span>FASTENERS &amp; TOOLS</span><span><button class="pal-close" data-x title="Close">×</button></span></div>
      <div class="pal-body fl">
        <label class="fl-row">Find <input id="flFind" placeholder="e.g. MS20470, wheel bolt, circlip, Torx"></label>
        <label class="fl-row">Part <select id="flType"></select></label>
        <div class="small muted" id="flStd"></div>
        <div id="flParams" class="fl-params"></div>
        <div class="fl-opts">
          <label><input type="checkbox" id="flDims" checked> Dimensions</label>
          <label><input type="checkbox" id="flCen" checked> Centre lines</label>
          <label><input type="checkbox" id="flBlock"> As block</label>
          <label title="Insert a 3D solid model instead of the 2D drawing"><input type="checkbox" id="fl3D"> 3D solid</label>
        </div>
        <div class="fl-btns"><button class="btn primary" id="flPlace">Place</button><button class="btn" id="flSheetBtn" title="Place the part on a drawing sheet with a filled title block">Place on sheet</button><button class="btn" id="flCopy" title="Copy a cad.part(...) line for scripts">Script line</button></div>
        <details id="flBatch"><summary>Batch: a size range in one go</summary>
          <label class="fl-row">Sizes <input id="flSizes" placeholder="e.g. M6, M8, M10  or  all"></label>
          <label class="fl-row">Lengths <input id="flLens" placeholder="e.g. 20, 25, 30, 40"></label>
          <div class="fl-btns"><button class="btn" id="flBatchGo">Place batch</button></div>
        </details>
        <details id="flSheet"><summary>Drawing sheet / title block</summary>
          <label class="fl-row">Sheet <select id="shSize"><option>Auto</option><option>A4</option><option>A3</option><option>A2</option><option>A1</option></select></label>
          <label class="fl-row">Drawing no. <input id="shNo" placeholder="e.g. FT-1001"></label>
          <label class="fl-row">Material <input id="shMat" placeholder="e.g. 8.8 steel, zinc plated"></label>
          <label class="fl-row">Drawn by <input id="shDrawn"></label>
          <label class="fl-row">Company <input id="shCo"></label>
          <label class="fl-row">Revision <input id="shRev" value="A"></label>
        </details>
        <details id="flTables"><summary>Edit tables (your standards, inch or NAS sizes)</summary>
          <div class="small muted">JSON per table: <code>"cols"</code> names the columns, each row is <code>"size": [values]</code>. Add rows or whole tables (same columns as the built-in ones). Saved on this computer.</div>
          <select id="flTab"></select>
          <textarea id="flTabText" rows="8" spellcheck="false"></textarea>
          <div class="fl-btns"><button class="btn" id="flTabSave">Save table</button><button class="btn" id="flTabReset">Reset to built-in</button></div>
        </details>
        <div class="small muted fl-disc" style="margin-top:4px;line-height:1.35">Engineering notice: Standard fastener/tooling profiles (MS, NAS, AN, ISO, DIN) and upset calculations are drafting references only. Verify tolerances and dimensions against governing standards before production. Third-party marks (e.g. Hi-Lok, Torx) belong to their respective owners.</div>
        <div id="flMsg" class="small"></div>
      </div>`;
    document.getElementById('viewport').appendChild(panel);
    q('[data-x]').onclick = () => { panel.hidden = true; };
    panel.addEventListener('keydown', (ev) => ev.stopPropagation());
    q('#flType').onchange = () => { renderParams(); saveForm(); };
    q('#flFind').oninput = () => { fillTypes(q('#flFind').value); renderParams(); };
    fillTypes('');
    q('#flPlace').onclick = () => run(() => {
      if (q('#fl3D').checked) { if (!FL3().has3D(q('#flType').value)) throw new Error('No 3D model for this part yet.'); FL3().place3D(q('#flType').value, params()); return; }
      const part = current(); placeInteractive([{ ...part, dx: 0, dy: 0 }], { block: q('#flBlock').checked });
    });
    q('#flSheetBtn').onclick = () => run(() => placeWithSheet([{ ...current(), dx: 0, dy: 0 }]));
    q('#flBatchGo').onclick = () => run(() => {
      const t = q('#flType').value, def = PARTS[t];
      let sizes = q('#flSizes').value.split(/[,;\s]+/).filter(Boolean);
      const sp = def.params.find((x) => x.type === 'size');
      if (sizes.length === 1 && /^all$/i.test(sizes[0])) sizes = sp ? Object.keys(tables[sp.table || def.table].rows) : [];
      const lens = q('#flLens').value.split(/[,;\s]+/).filter(Boolean).map(Number).filter((v) => v > 0);
      const made = batch(t, params(), sizes, lens, opts());
      if (made.length > 200) throw new Error(`${made.length} parts is too many for one batch (max 200).`);
      placeInteractive(made, { block: q('#flBlock').checked });
    });
    q('#flCopy').onclick = () => {
      const line = `cad.${q('#fl3D').checked ? 'part3d' : 'part'}('${q('#flType').value}', ${JSON.stringify(params())}, 0, 0);`;
      try { navigator.clipboard.writeText(line); } catch (e) { /* ignore */ }
      msg(`<code>${esc(line)}</code> (copied — paste it into the Automation editor)`);
    };
    const tabSel = q('#flTab');
    const fillTabs = () => { tabSel.innerHTML = Object.keys(tables).filter((k) => !EXCLUDE_ISO_DIN || !ISO_DIN_TABLES.has(k)).map((k) => `<option>${k}</option>`).join(''); };
    const showTab = () => { q('#flTabText').value = JSON.stringify(tables[tabSel.value], null, 1).replace(/\[\n\s+([^\]]*?)\n\s*\]/g, (m, a) => '[' + a.replace(/\s*\n\s*/g, ' ') + ']'); };
    fillTabs(); showTab();
    tabSel.onchange = showTab;
    q('#flTabSave').onclick = () => {
      try {
        const v = JSON.parse(q('#flTabText').value);
        if (!v || !Array.isArray(v.cols) || !v.rows || typeof v.rows !== 'object') throw new Error('needs "cols" (array) and "rows" (object)');
        for (const [k, r] of Object.entries(v.rows)) if (!Array.isArray(r) || r.length !== v.cols.length || r.some((x) => !isFinite(+x))) throw new Error(`row "${k}" must have ${v.cols.length} numbers`);
        const base = DEFAULT_TABLES[tabSel.value];
        if (base && base.cols.join() !== v.cols.join()) throw new Error(`columns must stay ${JSON.stringify(base.cols)}`);
        tables[tabSel.value] = v;
        saveTables(); renderParams(); msg(`Table ${tabSel.value} saved (${Object.keys(v.rows).length} sizes).`);
      } catch (e) { msg('Not saved: ' + esc(e.message), true); }
    };
    q('#flTabReset').onclick = () => { if (DEFAULT_TABLES[tabSel.value]) { tables[tabSel.value] = JSON.parse(JSON.stringify(DEFAULT_TABLES[tabSel.value])); saveTables(); showTab(); renderParams(); msg('Table reset.'); } };
    try {
      const s = JSON.parse(localStorage.getItem(LS_FORM) || 'null');
      if (s && PARTS[s.type]) q('#flType').value = s.type;
      if (s && s.sheet) { q('#shNo').value = s.sheet.dwgno || ''; q('#shMat').value = s.sheet.material || ''; q('#shDrawn').value = s.sheet.drawn || ''; q('#shCo').value = s.sheet.company || ''; }
    } catch (e) { /* ignore */ }
    for (const id of ['#shNo', '#shMat', '#shDrawn', '#shCo']) q(id).addEventListener('change', saveForm);
    renderParams();
    const head = q('.pal-head');
    head.addEventListener('pointerdown', (ev) => {
      if (ev.target.closest('button')) return;
      const r = panel.getBoundingClientRect(), host = panel.offsetParent.getBoundingClientRect();
      const ox = ev.clientX - r.left, oy = ev.clientY - r.top;
      const mv = (e) => { panel.style.left = (e.clientX - host.left - ox) + 'px'; panel.style.top = Math.max(0, e.clientY - host.top - oy) + 'px'; panel.style.right = 'auto'; };
      const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); };
      addEventListener('pointermove', mv); addEventListener('pointerup', up);
    });
  }
  function saveTables() {
    const diff = {};
    for (const [k, v] of Object.entries(tables)) if (JSON.stringify(v) !== JSON.stringify(DEFAULT_TABLES[k])) diff[k] = v;
    try { localStorage.setItem(LS_TABLES, JSON.stringify(diff)); } catch (e) { /* ignore */ }
  }
  function fillTypes(filter, keep) {
    const sel = q('#flType'), cur = keep || sel.value, f = String(filter || '').toLowerCase().trim();
    const groups = {};
    for (const [k, d] of Object.entries(PARTS)) {
      if (EXCLUDE_ISO_DIN && ISO_DIN_PARTS.has(k)) continue;
      const hay = `${d.cat} ${d.label} ${d.tags || ''} ${k}`.toLowerCase();
      if (f && !f.split(/\s+/).every((w) => hay.includes(w))) continue;
      (groups[d.cat] = groups[d.cat] || []).push(`<option value="${k}">${esc(d.label)}</option>`);
    }
    sel.innerHTML = Object.entries(groups).map(([g, o]) => `<optgroup label="${esc(g)}">${o.join('')}</optgroup>`).join('') || '<option value="">(no match)</option>';
    if ([...sel.options].some((o) => o.value === cur)) sel.value = cur;
  }
  function renderParams() {
    const t = q('#flType').value, def = PARTS[t];
    if (!def) { q('#flParams').innerHTML = ''; q('#flStd').textContent = 'No part matches the search.'; return; }
    if (EXCLUDE_ISO_DIN && ISO_DIN_PARTS.has(t)) { q('#flParams').innerHTML = ''; q('#flStd').textContent = 'ISO/DIN fastener families are excluded in this build (WEBCAD_BUILD_CONFIG.excludeIsoDin).'; return; }
    const d = defaults(t);
    q('#flStd').textContent = def.note || (def.table ? `Sizes from ${tables[def.table].std} (edit under “Edit tables”)` : def.cat === 'Tooling' ? 'Axis vertical, origin at the bottom centre; right half in section.' : def.cat === 'Cold forming' ? 'Rule-of-thumb planning; check against your process data.' : '');
    q('#flParams').innerHTML = def.params.map((p) => {
      const id = 'flp_' + p.k;
      if (p.type === 'size') return `<label class="fl-row">${p.label} <select id="${id}">${Object.keys(tables[p.table || def.table].rows).map((s) => `<option${s === d[p.k] ? ' selected' : ''}>${esc(s)}</option>`).join('')}</select></label>`;
      if (p.type === 'bool') return `<label class="fl-row"><span>${p.label}</span><input type="checkbox" id="${id}"${p.def ? ' checked' : ''}></label>`;
      if (p.type === 'select') return `<label class="fl-row">${p.label} <select id="${id}">${p.options.map((o) => `<option${o === p.def ? ' selected' : ''}>${o}</option>`).join('')}</select></label>`;
      if (p.type === 'text') return `<label class="fl-row">${p.label} <input id="${id}" value="${esc(p.def)}"></label>`;
      return `<label class="fl-row">${p.label} <input id="${id}" type="number" step="any" value="${p.def}"></label>`;
    }).join('');
    const sync = () => { for (const p of def.params) if (p.when) { const [k, vals] = Object.entries(p.when)[0]; const el = q('#flp_' + k); const v = el.type === 'checkbox' ? el.checked : el.value; q('#flp_' + p.k).closest('.fl-row').style.display = vals.includes(v) ? '' : 'none'; } };
    def.params.forEach((p) => { const el = q('#flp_' + p.k); if (el) el.addEventListener('change', sync); });
    sync();
    q('#flBatch').style.display = def.table || def.params.some((p) => p.batch || p.type === 'size') ? '' : 'none';
    q('#flLens').disabled = !def.params.some((p) => p.batch);
  }
  function params() {
    const def = PARTS[q('#flType').value], out = {};
    for (const p of def.params) {
      const el = q('#flp_' + p.k);
      out[p.k] = p.type === 'bool' ? el.checked : (p.type === 'size' || p.type === 'select' || p.type === 'text') ? el.value : +el.value;
    }
    return out;
  }
  const opts = () => ({ dims: q('#flDims').checked, centers: q('#flCen').checked });
  const current = () => make(q('#flType').value, params(), opts());
  const collectSheet = () => ({ sheet: q('#shSize').value, dwgno: q('#shNo').value, material: q('#shMat').value, drawn: q('#shDrawn').value, company: q('#shCo').value, rev: q('#shRev').value });
  function placeWithSheet(parts) {
    const w = W(), api = w.api;
    const part = parts[0];
    const fields = { ...collectSheet(), title: part.title };
    if (!fields.material && part.params.mat) fields.material = part.params.mat;
    w.recordChange(() => {
      const ex = w.extents();
      const at = ex ? P(ex.x2 + (part.bbox.x2 - part.bbox.x1) * 2 + 50 - part.bbox.x1, ex.y1 - part.bbox.y1) : P(0, 0);
      addPart(api, part, at, 0, q('#flBlock').checked);
      const bb = { x1: part.bbox.x1 + at.x, y1: part.bbox.y1 + at.y, x2: part.bbox.x2 + at.x, y2: part.bbox.y2 + at.y };
      const r = placeSheet(api, bb, fields);
      msg(`Placed on an ${r.sheet} sheet at ${r.scale}. Double-click the title block to edit its fields.`);
      const [SW, SH] = Commands.SHEETS[r.sheet], s = r.scale.startsWith('1:') ? +r.scale.slice(2) : 1 / +r.scale.split(':')[0];
      const cx = (bb.x1 + bb.x2) / 2, cy = (bb.y1 + bb.y2) / 2;
      api.zoomWindow(P(cx - SW * s * 0.6, cy - SH * s * 0.62), P(cx + SW * s * 0.6, cy + SH * s * 0.6));
    });
    saveForm();
  }
  function msg(html, err) { const m = q('#flMsg'); m.innerHTML = html; m.className = 'small' + (err ? ' err' : ''); }
  function run(fn) { try { msg(''); fn(); } catch (e) { msg(esc(e.message || e), true); } }
  function open(type) {
    if (!panel) build();
    if (type && EXCLUDE_ISO_DIN && ISO_DIN_PARTS.has(type)) {
      panel.hidden = false;
      msg(`The ${esc((PARTS[type] && PARTS[type].label) || type)} family is excluded in this build (ISO/DIN exclusion flag).`, true);
      return;
    }
    if (type && PARTS[type]) { q('#flFind').value = ''; fillTypes('', type); q('#flType').value = type; renderParams(); }
    else if (type) { q('#flFind').value = type; fillTypes(type); renderParams(); }
    panel.hidden = false;
  }

  /* ------------------------------------------------------------------ commands ------------------------------------------------------------------ */
  Commands.defs.FASTLIB = [function* () { setTimeout(() => open(), 0); }, 'Fastener & Tool library: standard fasteners, heading/extrusion tooling and upset stage planning'];
  const QUICK = { BOLT: 'hexBolt', CAPSCREW: 'shcs', CSKSCREW: 'csk', NUT: 'nut', WASHER: 'washer', RIVET: 'rivet', HEADDIE: 'headingDie', HEADPUNCH: 'headingPunch', EXTDIE: 'extrusionDie', KOPIN: 'ejectorPin', UPSETPLAN: 'upsetStages' };
  for (const [cmd, type] of Object.entries(QUICK)) Commands.defs[cmd] = [function* () { setTimeout(() => open(type), 0); }, `Fastener & Tool library: ${PARTS[type].label}`];
  Object.assign(Commands.aliases, { FL: 'FASTLIB', TOOLLIB: 'FASTLIB', PARTS: 'FASTLIB' });

  return { PARTS, DEFAULT_TABLES, get tables() { return tables; }, make, defaults, addPart, scriptPart, batch, placeInteractive, placeSheet, sheetFor, open, row, register,
    helpers: { builder, shank, minor, threadLen, th, f, mirrorX, P } };
})();
window.FastLib = FastLib;
