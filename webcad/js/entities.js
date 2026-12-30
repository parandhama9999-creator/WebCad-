// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Cadora — entity model: primitives, hit-testing, snaps, grips, transforms */
'use strict';

/* AutoCAD Color Index subset */
const ACI = {
  1: '#ff0000', 2: '#ffff00', 3: '#00ff00', 4: '#00ffff', 5: '#0000ff',
  6: '#ff00ff', 7: '#ffffff', 8: '#808080', 9: '#c0c0c0', 30: '#ff7f00',
};
(() => {
  /* fill the rest of the AutoCAD Color Index (10-255) */
  const hsv = (h, s, v) => {
    const f = (n) => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
    return '#' + [f(5), f(3), f(1)].map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('');
  };
  const vals = [1, 0.8, 0.6, 0.5, 0.3];
  for (let i = 10; i <= 249; i++) {
    if (ACI[i]) continue;
    const h = Math.floor((i - 10) / 10) * 15, k = (i - 10) % 10;
    ACI[i] = hsv(h, k % 2 ? 0.5 : 1, vals[Math.floor(k / 2)]);
  }
  ['#333333', '#505050', '#696969', '#828282', '#bebebe', '#ffffff'].forEach((c, j) => { ACI[250 + j] = c; });
})();
const ACI_NAMES = {
  1: 'Red', 2: 'Yellow', 3: 'Green', 4: 'Cyan', 5: 'Blue',
  6: 'Magenta', 7: 'White', 8: 'Gray', 9: 'Light gray', 30: 'Orange',
};

/* Linetypes: dash pattern in drawing units (positive = dash, negative = gap, 0 = dot) */
const LINETYPES = {
  CONTINUOUS: { desc: 'Solid line', pat: [] },
  DASHED: { desc: 'Dashed __ __ __ __', pat: [12, -6] },
  HIDDEN: { desc: 'Hidden _ _ _ _ _ _', pat: [6, -3] },
  CENTER: { desc: 'Center ____ _ ____ _', pat: [24, -4, 4, -4] },
  PHANTOM: { desc: 'Phantom ____ _ _ ____', pat: [24, -4, 4, -4, 4, -4] },
  DASHDOT: { desc: 'Dash dot __ . __ . __', pat: [12, -4, 0, -4] },
  DOT: { desc: 'Dot . . . . . . . .', pat: [0, -3] },
};
const LINEWEIGHTS = [0, 0.05, 0.09, 0.13, 0.15, 0.18, 0.2, 0.25, 0.3, 0.35, 0.4, 0.5, 0.53, 0.6, 0.7, 0.8, 0.9, 1.0, 1.06, 1.2, 1.4, 1.58, 2.0, 2.11];

/* Hatch patterns, AutoCAD .pat style, in drawing units at scale 1.
   Each family: a = angle (deg), ox/oy = origin, dx = shift along the line, dy = spacing, dash = [dash, -gap, 0 = dot …] */
const HATCH_PATTERNS = {
  SOLID: null,
  ANSI31: [{ a: 45, ox: 0, oy: 0, dx: 0, dy: 3.175 }],
  ANSI32: [{ a: 45, ox: 0, oy: 0, dx: 0, dy: 9.525 }, { a: 45, ox: 4.49, oy: 0, dx: 0, dy: 9.525 }],
  ANSI33: [{ a: 45, ox: 0, oy: 0, dx: 0, dy: 6.35 }, { a: 45, ox: 4.49, oy: 0, dx: 4.49, dy: 6.35, dash: [3.175, -1.5875] }],
  ANSI37: [{ a: 45, ox: 0, oy: 0, dx: 0, dy: 3.175 }, { a: 135, ox: 0, oy: 0, dx: 0, dy: 3.175 }],
  BRICK: [{ a: 0, ox: 0, oy: 0, dx: 0, dy: 6.35 }, { a: 90, ox: 0, oy: 0, dx: 6.35, dy: 6.35, dash: [6.35, -6.35] }],
  NET: [{ a: 0, ox: 0, oy: 0, dx: 0, dy: 3.175 }, { a: 90, ox: 0, oy: 0, dx: 0, dy: 3.175 }],
  LINE: [{ a: 0, ox: 0, oy: 0, dx: 0, dy: 3.175 }],
  DOTS: [{ a: 0, ox: 0, oy: 0, dx: 0.79375, dy: 1.5875, dash: [0, -1.5875] }],
  DASH: [{ a: 0, ox: 0, oy: 0, dx: 3.175, dy: 3.175, dash: [3.175, -3.175] }],
  SQUARE: [{ a: 0, ox: 0, oy: 0, dx: 0, dy: 3.175, dash: [3.175, -3.175] }, { a: 90, ox: 0, oy: 0, dx: 0, dy: 3.175, dash: [3.175, -3.175] }],
};

const FONTS = {
  'Arial': 'Arial, Helvetica, sans-serif',
  'Arial Narrow': '"Arial Narrow", Arial, sans-serif',
  'Times New Roman': '"Times New Roman", Times, serif',
  'Courier New': '"Courier New", Courier, monospace',
  'Verdana': 'Verdana, Geneva, sans-serif',
  'Georgia': 'Georgia, serif',
  'Tahoma': 'Tahoma, Geneva, sans-serif',
};
const DEFAULT_TEXT_STYLES = () => ({ Standard: { font: 'Arial', height: 0, width: 1 } });
const DEFAULT_DIM_STYLES = () => ({
  Standard: { txt: 3.5, asz: 3, arrow: 'closed', exo: 1, exe: 2, dec: 2, prefix: '', suffix: '', scale: 1, tstyle: 'Standard', tad: 'above', lfac: 1, tolMode: '', tolUpper: 0, tolLower: 0, tolFac: 0.7, tolDec: null, tolJust: 'middle' },
  'ISO-25': { txt: 2.5, asz: 2.5, arrow: 'closed', exo: 0.625, exe: 1.25, dec: 2, prefix: '', suffix: '', scale: 1, tstyle: 'Standard', tad: 'above', lfac: 1, tolMode: '', tolUpper: 0, tolLower: 0, tolFac: 0.7, tolDec: null, tolJust: 'middle' },
  Annotative: { txt: 2.5, asz: 2.5, arrow: 'closed', exo: 0.625, exe: 1.25, dec: 2, prefix: '', suffix: '', scale: 1, tstyle: 'Standard', tad: 'above', lfac: 1, tolMode: '', tolUpper: 0, tolLower: 0, tolFac: 0.7, tolDec: null, tolJust: 'middle', anno: true },
  Architectural: { txt: 2.5, asz: 2.5, arrow: 'oblique', exo: 1, exe: 1.5, dec: 0, prefix: '', suffix: '', scale: 1, tstyle: 'Standard', tad: 'above', lfac: 1, tolMode: '', tolUpper: 0, tolLower: 0, tolFac: 0.7, tolDec: null, tolJust: 'middle' },
});

const Ent = (() => {
  const P = (x, y) => ({ x, y });
  let precision = 2;
  let blockSource = () => ({});
  let styleSource = () => ({ textStyles: DEFAULT_TEXT_STYLES(), dimStyles: DEFAULT_DIM_STYLES() });
  const tstyle = (name) => { const s = styleSource().textStyles || {}; return s[name] || s.Standard || { font: 'Arial', height: 0, width: 1 }; };
  /* Fonts installed on this computer (found by the app) are usable by name next to the built-in list.
     Common AutoCAD SHX and Windows TTF file names map to their closest family; the original file name is kept
     on the text style (st.fontFile) so saving writes it back. Unknown names fall back to Arial. */
  const FONT_ALIASES = {
    arial: 'Arial', arialmt: 'Arial', arialbd: 'Arial', arialb: 'Arial', ariali: 'Arial', arialbi: 'Arial', arialblack: 'Arial',
    helvetica: 'Arial', swiss: 'Arial', sans: 'Arial', 'sans-serif': 'Arial', simplex: 'Arial', isocp: 'Arial', isocp2: 'Arial', isocpeur: 'Arial',
    isoct: 'Arial', gothic: 'Arial', gdt: 'Arial', romans: 'Times New Roman', romand: 'Times New Roman', romant: 'Times New Roman',
    romanc: 'Times New Roman', complex: 'Times New Roman', italic: 'Times New Roman', italicc: 'Times New Roman', italict: 'Times New Roman', greekc: 'Times New Roman', greeks: 'Times New Roman', scriptc: 'Times New Roman', scripts: 'Times New Roman', times: 'Times New Roman', timesnewroman: 'Times New Roman', timesbd: 'Times New Roman',
    timesb: 'Times New Roman', timesi: 'Times New Roman', timesbi: 'Times New Roman', serif: 'Times New Roman',
    cour: 'Courier New', courier: 'Courier New', couriernew: 'Courier New', courbd: 'Courier New', courierbd: 'Courier New', txt: 'Courier New', monotxt: 'Courier New', monospace: 'Courier New',
    arialn: 'Arial Narrow', arialnb: 'Arial Narrow', arialni: 'Arial Narrow', arialnarrow: 'Arial Narrow', 'arial narrow': 'Arial Narrow',
    verdana: 'Verdana', georgia: 'Georgia', tahoma: 'Tahoma',
  };
  const sysFonts = new Map();   // normalised name -> family name as installed
  const shxLib = () => (typeof SHXFonts !== 'undefined' ? SHXFonts : (typeof window !== 'undefined' && window.SHXFonts) || null);
  const shxUiSet = new Set(['cad isocp', 'cad romans', 'cad simplex', 'cad txt']);
  const resolveShx = (fontOverride, st) => {
    const api = shxLib();
    if (!api) return null;
    if (fontOverride) {
      const m = api.match(fontOverride);
      if (m) return m;
      if (!st || fontOverride !== st.font) return null;
    }
    return st ? api.match(st.font, st.fontFile) : null;
  };
  const fontNorm = (f) => String(f == null ? '' : f).trim().replace(/^.*[\\/]/, '').replace(/\.(ttf|otf|shx|ttc)$/i, '').replace(/[\s_-]+/g, '').toLowerCase();
  /* bold / slanted faces of the common families, as font files: [regular, bold, italic, bold italic] */
  const FACES = { Arial: ['arial', 'arialbd', 'ariali', 'arialbi'], 'Arial Narrow': ['arialn', 'arialnb', 'arialni', 'arialnbi'], 'Times New Roman': ['times', 'timesbd', 'timesi', 'timesbi'], 'Courier New': ['cour', 'courbd', 'couri', 'courbi'],
    Verdana: ['verdana', 'verdanab', 'verdanai', 'verdanaz'], Georgia: ['georgia', 'georgiab', 'georgiai', 'georgiaz'], Tahoma: ['tahoma', 'tahomabd', 'tahoma', 'tahomabd'], Calibri: ['calibri', 'calibrib', 'calibrii', 'calibriz'],
    Cambria: ['cambria', 'cambriab', 'cambriai', 'cambriaz'], Consolas: ['consola', 'consolab', 'consolai', 'consolaz'], 'Segoe UI': ['segoeui', 'segoeuib', 'segoeuii', 'segoeuiz'], 'Trebuchet MS': ['trebuc', 'trebucbd', 'trebucit', 'trebucbi'] };
  /* is a text style read from a drawing bold or slanted: its font file says so, or the note next to it (1071) */
  function styleLook(st) {
    const o = { bold: false, italic: false }, f = /\.shx$/i.test(st.fontFile || '') ? '' : fontNorm(st.fontFile);
    if (f) for (const l of Object.values(FACES)) { const n = l.indexOf(f, 1); if (n > 0) { o.bold = !!(n & 1); o.italic = n > 1; } }
    let app = ''; for (const [c, v] of st._codes || []) if (+c === 1001) app = v; else if (+c === 1071 && app === 'ACAD' && !/\.shx$/i.test(st.fontFile || '')) { if (+v & 0x2000000) o.bold = true; if (+v & 0x1000000) o.italic = true; }
    return o;
  }
  /* what is written for a style that is bold or slanted: the font file and the note */
  function faceOf(st) {
    const n = (st.bold ? 1 : 0) + (st.italic ? 2 : 0), l = FACES[st.font], old = styleLook(st);
    if (!!st.bold === old.bold && !!st.italic === old.italic) return null;      // as it was read
    const codes = []; let app = ''; for (const c of st._codes || []) { if (+c[0] === 1001) app = c[1]; if (app !== 'ACAD') codes.push(c); }
    if (n) codes.push([1001, 'ACAD'], [1000, st.font], [1071, (st.bold ? 0x2000000 : 0) + (st.italic ? 0x1000000 : 0) + 34]);
    return { file: l ? l[n] + '.ttf' : st.fontFile || '', codes };
  }
  const clip = (s) => String(s).replace(/"/g, '');
  const fontCss = (f) => {
    if (f == null || f === '') return FONTS.Arial;
    const raw = String(f).trim();
    if (FONTS[raw]) return FONTS[raw];
    const low = raw.toLowerCase();
    const builtin = Object.keys(FONTS).find((k) => k.toLowerCase() === low);
    if (builtin) return FONTS[builtin];
    if (shxUiSet.has(low)) return `"${clip(raw)}", Arial, sans-serif`;
    const k = fontNorm(raw);
    const sys = sysFonts.get(k) || sysFonts.get(raw) || sysFonts.get(low);
    if (sys) return `"${clip(sys)}", Arial, sans-serif`;
    const alias = FONT_ALIASES[k] || FONT_ALIASES[low.replace(/\.(ttf|otf|shx|ttc)$/i, '')];
    if (alias && FONTS[alias]) return FONTS[alias];
    if (/\.shx$/i.test(raw)) return FONTS.Arial;
    // a TTF/OTF family name (installed or not) is tried by name, then falls back to Arial
    const stem = raw.replace(/^.*[\\/]/, '').replace(/\.(ttf|otf|ttc)$/i, '').replace(/[_-]+/g, ' ').trim();
    return stem ? `"${clip(stem)}", Arial, sans-serif` : FONTS.Arial;
  };
  const addFonts = (list) => {
    let n = 0;
    for (const f of list || []) {
      const name = String(f == null ? '' : f).trim();
      if (!name || shxUiSet.has(name.toLowerCase())) continue;
      const k = fontNorm(name);
      if (!k || FONTS[name] || FONTS[k] || Object.keys(FONTS).some((b) => b.toLowerCase() === name.toLowerCase()) || sysFonts.has(k)) continue;
      sysFonts.set(k, name); n++;
    }
    return n;
  };
  const fontNames = () => {
    const out = [...Object.keys(FONTS)], seen = new Set(out.map((x) => x.toLowerCase()));
    for (const name of [...sysFonts.values()].sort((x, y) => x.localeCompare(y))) {
      const k = name.toLowerCase();
      if (!seen.has(k)) { seen.add(k); out.push(name); }
    }
    const api = shxLib();
    if (api && Array.isArray(api.UI_NAMES)) {
      for (const name of api.UI_NAMES) {
        const k = name.toLowerCase();
        if (!seen.has(k)) { seen.add(k); out.push(name); }
      }
    }
    return out;
  };
  let depth = 0;

  const clone = (e) => JSON.parse(JSON.stringify(e));
  /* n decimals, a half goes up as on paper: 1.005 is 1.01 although the machine holds a little less than 1.005 */
  const fix = (n, d) => { const v = +n; return (v + Math.sign(v) * Math.min(Math.abs(v) * 1e-12, 1e-4 * 10 ** -d)).toFixed(d); };
  const fmt = (n) => {
    const s = fix(n, precision);
    return s === '-' + (0).toFixed(precision) ? (0).toFixed(precision) : s;
  };

  /* text measuring (single-stroke SHX widths for SHX styles, canvas in browser, estimate elsewhere) */
  let rawMeasure = (s, h, font, wf = 1) => 0.6 * h * String(s).length * wf;
  if (typeof document !== 'undefined') {
    const mc = document.createElement('canvas').getContext('2d');
    let curFont = '';
    rawMeasure = (s, h, font, wf = 1, bold = false, italic = false) => {
      const f = `${italic ? 'italic ' : ''}${bold ? 'bold ' : ''}100px ${fontCss(font)}`;
      if (f !== curFont) { mc.font = f; curFont = f; }
      return mc.measureText(String(s)).width / 100 * h * (wf || 1);
    };
  }
  const measure = (s, h, font, wf = 1, bold = false, italic = false, shx = null) => {
    const api = shxLib();
    const prof = shx || (api ? api.match(font) : null);
    if (prof && api) {
      return api.measure(s, h, prof, wf, (ch, hh) => rawMeasure(ch, hh, font, 1, bold, italic));
    }
    return rawMeasure(s, h, font, wf, bold, italic);
  };

  const arrowTri = (tip, dir, al) => {
    const n = G.perp(dir), aw = al * 0.18;
    const b = G.add(tip, G.mul(dir, al));
    return { k: 'tri', pts: [tip, G.add(b, G.mul(n, aw)), G.add(b, G.mul(n, -aw))] };
  };
  const readable = (a) => {
    a = G.normAng(a);
    if (a > Math.PI / 2 + 1e-6 && a <= Math.PI * 1.5 + 1e-6) a -= Math.PI;
    return a;
  };

  /* ================= Dimensions ================= */
  function dimGeom(e) {
    const p1 = P(e.x1, e.y1), p2 = P(e.x2, e.y2), o = P(e.ox, e.oy);
    const rot = e.rot == null ? G.angle(p1, p2) : e.rot;
    const u = P(Math.cos(rot), Math.sin(rot));
    const d1 = G.add(o, G.mul(u, G.dot(G.sub(p1, o), u)));
    const d2 = G.add(o, G.mul(u, G.dot(G.sub(p2, o), u)));
    const value = Math.abs(G.dot(G.sub(p2, p1), u));
    return { p1, p2, o, u, d1, d2, value, rot };
  }
  function angGeom(e) {
    const v = P(e.vx, e.vy), p1 = P(e.x1, e.y1), p2 = P(e.x2, e.y2), o = P(e.ox, e.oy);
    const u1 = G.norm(G.sub(p1, v)), u2 = G.norm(G.sub(p2, v));
    const a1 = Math.atan2(u1.y, u1.x), a2 = Math.atan2(u2.y, u2.x);
    const cands = [a1, a1 + Math.PI, a2, a2 + Math.PI].map(G.normAng).sort((x, y) => x - y);
    const ao = G.normAng(G.angle(v, o));
    let s = cands[3], en = cands[0];
    for (let i = 0; i < 4; i++) {
      const x = cands[i], y = cands[(i + 1) % 4];
      if (G.angInArc(ao, x, y) && G.arcSpan(x, y) > 1e-9) { s = x; en = y; break; }
    }
    return { v, p1, p2, o, s, en, r: Math.max(G.dist(v, o), 1e-9), value: G.arcSpan(s, en) };
  }
  /* Dimension-style settings beyond size and tolerance (Lines / Symbols / Text / Units / Alternate tabs of the
     style dialog). Missing values give the look the program always had. Colours are '#rrggbb' or '' (the object's own). */
  const dimExtra = (d) => ({
    tolZsup: d.tolZsup || '', clrD: d.clrD || '', clrE: d.clrE || '', clrT: d.clrT || '', se1: !!d.se1, se2: !!d.se2, sd1: !!d.sd1, sd2: !!d.sd2,
    arrow1: d.arrow1 || '', arrow2: d.arrow2 || '', cen: +d.cen || 0, arcSym: d.arcSym || 'above',
    gap: d.gap == null || d.gap === '' ? null : +d.gap, frame: !!d.frame, talign: d.talign || 'aligned',
    ufmt: d.ufmt || 'decimal', dsep: d.dsep || '.', rnd: +d.rnd > 0 ? +d.rnd : 0, zsup: d.zsup || '',
    afmt: d.afmt || 'deg', adec: d.adec == null || d.adec === '' ? null : Math.max(0, Math.min(8, Math.round(+d.adec))),
    alt: !!d.alt, altf: +d.altf > 0 ? +d.altf : 0.0393701, altd: d.altd == null || d.altd === '' ? 2 : Math.max(0, Math.min(8, Math.round(+d.altd))),
    altPre: d.altPre || '', altSuf: d.altSuf || '', bsp: +d.bsp > 0 ? +d.bsp : 0,
  });
  /* A number written the way the style asks: rounding, notation, decimal separator, zero suppression. */
  function dimNum(v, ds, dec) {
    if (dec == null) dec = ds.dec;
    v = +v;
    if (ds.rnd > 0) v = Math.round(v / ds.rnd) * ds.rnd;
    const neg = v < 0 && Math.abs(v) >= 0.5 * Math.pow(10, -dec);
    let a = Math.abs(v), out;
    const frac = (x, den) => {   // x in whole units: 'W n/d' with the denominator 2^dec at most
      const dn = Math.pow(2, Math.max(0, Math.min(8, dec))); let n = Math.round(x * dn), w = Math.floor(n / dn); n -= w * dn;
      if (!n) return String(w);
      let d2 = dn; while (n % 2 === 0) { n /= 2; d2 /= 2; }
      return (w ? w + ' ' : '') + n + '/' + d2;
    };
    if (ds.ufmt === 'scientific') out = a.toExponential(dec).replace('e+', 'E+').replace('e-', 'E-');
    else if (ds.ufmt === 'fractional') out = frac(a);
    else if (ds.ufmt === 'architectural' || ds.ufmt === 'engineering') {
      const q = ds.ufmt === 'architectural' ? Math.pow(2, Math.max(0, Math.min(8, dec))) : Math.pow(10, dec); a = Math.round(a * q) / q;      // rounded first: 11.999" is 1'-0", never 12"
      const ft = Math.floor(a / 12 + 1e-9), inch = a - ft * 12;
      const inS = ds.ufmt === 'architectural' ? frac(inch) : (+fix(inch, dec)).toString();
      out = (ft ? ft + "'" : '') + (ft && inS !== '0' || !ft ? (ft ? '-' : '') + inS + '"' : '');
      if (ft && inS === '0') out = ft + "'-0\"";
    } else {
      out = fix(a, dec);
      if (ds.zsup === 'trail' || ds.zsup === 'both') out = out.includes('.') ? out.replace(/0+$/, '').replace(/\.$/, '') : out;
      if (ds.zsup === 'lead' || ds.zsup === 'both') out = out.replace(/^0(?=\.)/, '');
      if (ds.dsep && ds.dsep !== '.') out = out.replace('.', ds.dsep);
    }
    return (neg ? '-' : '') + out;
  }
  /* An angle (radians already converted to degrees) in the style's angular units. */
  function fmtAng(deg, ds) {
    const dec = ds.adec == null ? ds.dec : ds.adec;
    if (ds.afmt === 'dms') {
      let tot = Math.abs(deg), d = Math.floor(tot + 1e-9); tot = (tot - d) * 60; let m = Math.floor(tot + 1e-9); let sec = (tot - m) * 60;
      if (+sec.toFixed(dec) >= 60) { sec = 0; m++; } if (m >= 60) { m -= 60; d++; }
      return (deg < 0 ? '-' : '') + d + '°' + (m || sec || dec ? String(m).padStart(2, '0') + "'" : '') + (sec || dec ? (+sec.toFixed(dec)).toString() + '"' : '');
    }
    if (ds.afmt === 'grad') return dimNum(deg * 10 / 9, { ...ds, ufmt: 'decimal' }, dec) + 'g';
    if (ds.afmt === 'rad') return dimNum(deg * Math.PI / 180, { ...ds, ufmt: 'decimal' }, dec) + 'r';
    return dimNum(deg, { ...ds, ufmt: 'decimal', rnd: 0 }, dec) + '°';
  }
  function dimStyleOf(e) {
    const af = e._af || 1;
    if (e.h && !e.dimstyle) {
      const sc = e.scale != null ? e.scale : 1, k = sc * af, h = e.h * sc;
      const ts = tstyle(e.tstyle);
      return {
        txt: h, asz: e.asz != null ? e.asz * k : h,
        exo: e.exo != null ? e.exo * k : h * 0.3, exe: e.exe != null ? e.exe * k : h * 0.5,
        dec: e.dec != null ? e.dec : precision,
        prefix: e.prefix != null ? e.prefix : '', suffix: e.suffix != null ? e.suffix : '',
        arrow: e.arrow || 'closed', tad: e.tad || 'above',
        lfac: e.lfac != null ? e.lfac : 1, tolMode: e.tolMode || '', tolUpper: e.tolUpper != null ? +e.tolUpper : 0, tolLower: e.tolLower != null ? +e.tolLower : 0, tolFac: e.tolFac != null ? +e.tolFac : 0.7, tolDec: e.tolDec != null ? +e.tolDec : null, tolJust: e.tolJust || 'middle', font: ts.font, shx: resolveShx(null, ts), bold: !!ts.bold, italic: !!ts.italic, wf: ts.width || 1, ...dimExtra({}),
      };
    }
    const all = styleSource().dimStyles || {};
    const d = all[e.dimstyle] || all.Standard || DEFAULT_DIM_STYLES().Standard;
    const sc = e.scale != null ? e.scale : (d.scale || 1), k = sc * af;
    const ts = tstyle(e.tstyle || d.tstyle);
    return {
      txt: e.h != null ? e.h * sc : d.txt * k,
      asz: (e.asz != null ? e.asz : d.asz) * k,
      exo: (e.exo != null ? e.exo : d.exo) * k,
      exe: (e.exe != null ? e.exe : d.exe) * k,
      dec: e.dec != null ? e.dec : (d.dec == null ? precision : d.dec),
      prefix: e.prefix != null ? e.prefix : (d.prefix || ''),
      suffix: e.suffix != null ? e.suffix : (d.suffix || ''),
      arrow: e.arrow || d.arrow || 'closed', tad: e.tad || d.tad || 'above',
      lfac: e.lfac != null ? e.lfac : (d.lfac || 1), tolMode: e.tolMode != null ? e.tolMode : (d.tolMode || ''), tolUpper: e.tolUpper != null ? +e.tolUpper : (d.tolUpper || 0), tolLower: e.tolLower != null ? +e.tolLower : (d.tolLower || 0), tolFac: e.tolFac != null ? +e.tolFac : (d.tolFac == null ? 1 : +d.tolFac), tolDec: e.tolDec != null ? +e.tolDec : (d.tolDec == null ? null : +d.tolDec), tolJust: e.tolJust || d.tolJust || 'middle', tmove: e.tmove != null ? e.tmove : (d.tmove || ''), font: ts.font, shx: resolveShx(null, ts), bold: !!ts.bold, italic: !!ts.italic, wf: ts.width || 1, ...dimExtra(d),
    };
  }
  function dimValue(e) {
    if (e.kind === 'rad') return e.r;
    if (e.kind === 'dia') return e.r * 2;
    if (e.kind === 'ang') return G.deg(angGeom(e).value);
    if (e.kind === 'ord') return e.axis === 'y' ? e.y1 - (e.by || 0) : e.x1 - (e.bx || 0);
    if (e.kind === 'arcl') return e.r * G.arcSpan(e.a1, e.a2);
    return dimGeom(e).value;
  }
  /* Dimensional tolerance (AutoCAD DIMTOL/DIMLIM/DIMTP/DIMTM):
     'symmetric' 50.00 ±0.10 (DIMTOL, DIMTP = DIMTM), 'deviation' 50.00 +0.10/-0.05 stacked (DIMTOL),
     'limits' the largest and smallest size stacked, 50.10 over 49.95 (DIMLIM), 'basic' (parenthesised).
     tolUpper/tolLower are positive magnitudes; tolDec falls back to dec.
     just: where the tolerance sits beside the measurement (DIMTOLJ): 'top', 'middle' (AutoCAD's default)
     or 'bottom'; j is the MTEXT \A code for it (0 bottom, 1 middle, 2 top). */
  function dimTolerance(e, ds) {
    ds = ds || dimStyleOf(e);
    const mode = ds.tolMode || '';
    const upper = Math.abs(+ds.tolUpper || 0), lower = Math.abs(+ds.tolLower || 0);
    const dec = ds.tolDec == null ? ds.dec : Math.max(0, Math.min(8, Math.round(+ds.tolDec || 0)));
    const zs = ds.tolZsup || '';      // zero suppression of the tolerance values (own setting)
    const f = (x) => { let o = fix(x, dec); if (zs === 'trail' || zs === 'both') o = o.includes('.') ? o.replace(/0+$/, '').replace(/\.$/, '') : o; if (zs === 'lead' || zs === 'both') o = o.replace(/^0(?=\.)/, ''); return o; };
    let suffix = '';
    if (mode === 'symmetric') suffix = ' ±' + f(upper);
    else if (mode === 'deviation') suffix = ' +' + f(upper) + '/-' + f(lower);
    const just = ds.tolJust === 'top' || ds.tolJust === 'bottom' ? ds.tolJust : 'middle';
    return { mode, upper, lower, dec, f, suffix, fac: ds.tolFac == null ? 1 : +ds.tolFac, just, j: just === 'top' ? 2 : just === 'bottom' ? 0 : 1 };
  }
  /* rich: MTEXT-coded label for drawing (smaller / stacked tolerance); plain otherwise (reports, measuring). */
  const dimLabel = (e, ds, rich) => {
    ds = ds || dimStyleOf(e);
    let v = dimValue(e);
    if (e.kind !== 'ang') v *= ds.lfac;
    const num = e.kind === 'ang' ? '' : dimNum(e.kind === 'ord' ? Math.abs(v) : v, ds);
    let base = e.kind === 'rad' ? 'R' + num : e.kind === 'dia' ? 'Ø' + num : e.kind === 'ang' ? fmtAng(v, ds) : num;
    if (ds.alt && e.kind !== 'ang') base += ' [' + ds.altPre + dimNum(Math.abs(v) * ds.altf, { ...ds, ufmt: 'decimal', rnd: 0, zsup: '' }, ds.altd) + ds.altSuf + ']';
    const tol = dimTolerance(e, ds);
    if (tol.mode === 'limits') {
      // AutoCAD limits (DIMLIM): the largest and smallest size instead of the measurement, largest on top,
      // at the primary precision; stacked at DIMTFAC x the text height when drawn
      const lim = (x) => dimNum(e.kind === 'ord' ? Math.abs(x) : x, ds);
      const deg = e.kind === 'ang' ? '°' : '';
      const hi = lim(v + tol.upper) + deg, lo = lim(v - tol.lower) + deg;
      const sym = e.kind === 'rad' ? 'R' : e.kind === 'dia' ? 'Ø' : '';
      const k = +(tol.fac > 0 ? tol.fac : 1).toFixed(4);
      const stack = rich ? `{\\H${k / 0.7}x;\\S${hi}^${lo};}` : `${hi}/${lo}`;
      const full = ds.prefix + sym + stack + ds.suffix;
      return e.text && e.text.length ? e.text.replace('<>', full) : full;
    }
    let tolPart = tol.suffix;
    if (rich && tol.fac > 0) {
      // Drawn like AutoCAD: tolerance text at DIMTFAC x the dimension text height; deviation
      // values stacked upper over lower, MTEXT-style (\S+0.02^-0.00;).
      const k = +tol.fac.toFixed(4);
      const f = tol.f;
      // \A: vertical position beside the measurement (DIMTOLJ top / middle / bottom)
      if (tol.mode === 'deviation') tolPart = `{\\H${k / 0.7}x;\\A${tol.j};\\S+${f(tol.upper)}^-${f(tol.lower)};}`;
      else if (tol.mode === 'symmetric') tolPart = ` {\\H${k}x;\\A${tol.j};±${f(tol.upper)}}`;
    }
    let inner = ds.prefix + base + tolPart + ds.suffix;
    if (tol.mode === 'basic') inner = '(' + inner + ')';
    const full = inner;
    return e.text && e.text.length ? e.text.replace('<>', full) : full;
  };
  function arrowShape(tip, dir, size, type) {
    if (type === 'none' || size <= 0) return [];
    const n = G.perp(dir);
    if (type === 'oblique') {
      const d = G.mul(G.norm(G.add(dir, n)), size * 0.5);
      return [{ k: 'seg', a: G.sub(tip, d), b: G.add(tip, d) }];
    }
    if (type === 'dot') {
      const pts = [];
      for (let i = 0; i < 12; i++) pts.push(G.polar(tip, i * G.TAU / 12, size * 0.25));
      return [{ k: 'fill', loops: [pts] }];
    }
    const b = G.add(tip, G.mul(dir, size)), aw = size * 0.18;
    const p1 = G.add(b, G.mul(n, aw)), p2 = G.add(b, G.mul(n, -aw));
    if (type === 'open') return [{ k: 'seg', a: tip, b: p1 }, { k: 'seg', a: tip, b: p2 }];
    return [{ k: 'tri', pts: [tip, p1, p2] }];
  }

  /* ---- AutoCAD's own picture of a dimension read from a file ----
     The importer keeps the anonymous block (*D...) that AutoCAD drew the dimension with (e._pic = { name, tm, sig }).
     While nothing about the dimension or its style has changed, that picture is what is shown, picked and plotted:
     text position, colours, tolerance layout and arrowheads exactly as AutoCAD made them. Any change makes the
     dimension draw from its own data again (the picture belongs to the old geometry). */
  const PIC_SKIP = new Set(['id', 'layer', 'color', 'trueColor', 'lt', 'lw', 'ltScale', 'plane', 'ps', 'anno']);
  function dimPicSig(e, styleTable) {
    const a = [];
    for (const k of Object.keys(e)) { if (k.charCodeAt(0) === 95 || PIC_SKIP.has(k) || e[k] === undefined) continue; a.push(k, e[k]); }
    const st = styleTable || styleSource().dimStyles || {};
    a.push(st[e.dimstyle] || null);
    try { return JSON.stringify(a); } catch (err) { return ''; }
  }
  /* the block reference that stands for the picture, or null when the dimension draws from its own data */
  function dimPicture(e) {
    const p = e && e._pic;
    if (!p || !p.sig || !p.name || (e._af && e._af !== 1) || e.breaks || e.kind === 'arcl') return null;
    if (!blockSource()[p.name]) return null;
    if (dimPicSig(e) !== p.sig) return null;
    const ins = { type: 'insert', name: p.name, x: 0, y: 0, sx: 1, sy: 1, rot: 0, layer: e.layer, color: e.color, trueColor: e.trueColor, lt: e.lt, lw: e.lw, _dimPic: true };
    if (p.m) {   // the dimension was moved / turned / scaled / mirrored (also by the block it sits in): the picture goes along
      const d = orthDecomp(p.m);
      if (!d) return null;
      ins.x = p.m[4]; ins.y = p.m[5]; ins.sx = d.sx; ins.sy = d.sy; ins.rot = d.rot;
    }
    return ins;
  }
  /* after a drawing is opened: remember what each imported dimension looked like when it was read */
  function sealDimPictures(doc) {
    const seal = (list) => { for (const e of list || []) if (e && e.type === 'dim' && e._pic && e._pic.sig == null) { e._pic.sig = dimPicSig(e, doc.dimStyles || {}); } };
    seal(doc.entities);
    for (const L of doc.layouts || []) seal(L && L.ents);
    for (const b of Object.values(doc.blocks || {})) seal(b && b.ents);
  }
  function pictureGeometry(ins) {
    const out = [];
    for (const k of children(ins)) for (const pr of prims(k)) out.push(pr);
    return out;
  }

  /* Colours from the style: dimension line and arrows, extension lines, text. A prim with no style colour
     keeps the object's own colour (the renderer only recolours prims that carry `color`). */
  function dimPrims(e) {
    const ds = dimStyleOf(e);
    const out = dimPrims0(e);
    if (!ds.clrD && !ds.clrE && !ds.clrT) return out;
    return out.map((pr) => {
      const c = pr.role === 'e' ? ds.clrE : (pr.k === 'text' || pr.role === 't') ? ds.clrT : ds.clrD;
      return c ? { ...pr, color: c } : pr;
    });
  }
  /* ---------- dimension text placed by hand ----------
     The text must still show which dimension it belongs to. Close to the dimension line it simply sits by it (the line is lengthened when
     the text is beyond its end, and broken where the text lies on it); farther away a leader runs from the dimension line to the text. */
  function textBox(prims, tc, tr) {      // extents of the drawn text about its centre point, along and across the text
    const c = Math.cos(tr), s = Math.sin(tr), b = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
    const add = (q) => { const dx = q.x - tc.x, dy = q.y - tc.y, x = dx * c + dy * s, y = dy * c - dx * s; b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x); b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y); };
    for (const pr of prims) { if (pr.k === 'text') textRect(pr).forEach(add); else if (pr.k === 'seg') { add(pr.a); add(pr.b); } }
    if (!(b.x1 >= b.x0)) return { x0: 0, x1: 0, y0: 0, y1: 0, pts: [tc] };
    b.pts = [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]].map(([x, y]) => P(tc.x + x * c - y * s, tc.y + x * s + y * c));
    return b;
  }
  function textLeader(from, tc, tr, b, h, beside) {
    const c = Math.cos(tr), s = Math.sin(tr), W = (x, y) => P(tc.x + x * c - y * s, tc.y + x * s + y * c), pad = h * 0.25;
    const dx = from.x - tc.x, dy = from.y - tc.y, x = dx * c + dy * s, y = dy * c - dx * s, my = (b.y0 + b.y1) / 2;
    if (beside && (x < b.x0 - pad || x > b.x1 + pad)) {      // style with the text in the line: the leader ends beside the text
      const sg = x < b.x0 ? -1 : 1, e = sg < 0 ? b.x0 - pad : b.x1 + pad;
      return [{ k: 'seg', a: from, b: W(e + sg * h * 0.6, my) }, { k: 'seg', a: W(e + sg * h * 0.6, my), b: W(e, my) }];
    }
    if (beside) return [{ k: 'seg', a: from, b: W(x, y > my ? b.y1 + pad : b.y0 - pad) }];
    const ly = y > b.y1 ? b.y1 + pad : b.y0 - pad;           // the text rests on the leader's landing (on the side the leader comes from, so it never crosses the text)
    const near = Math.abs(x - b.x0) <= Math.abs(x - b.x1) ? b.x0 : b.x1;
    return [{ k: 'seg', a: from, b: W(near, ly) }, { k: 'seg', a: W(b.x0, ly), b: W(b.x1, ly) }];
  }
  /* where a dimension's text belongs: the middle of the dimension line or arc, and its direction */
  function dimTextFrame(e) {
    if (e.kind === 'ang') { const g = angGeom(e), m = g.s + G.arcSpan(g.s, g.en) / 2; return { o: G.polar(g.v, m, g.r), a: m }; }
    if (e.kind === 'arcl') { const c = P(e.cx, e.cy), m = e.a1 + G.arcSpan(e.a1, e.a2) / 2; return { o: G.polar(c, m, Math.max(G.dist(c, P(e.ox, e.oy)), 1e-9)), a: m }; }
    if (e.kind) return null;
    const g = dimGeom(e); return { o: G.mid(g.d1, g.d2), a: g.rot };
  }
  /* A dimension was changed from 'from' to 'to' (moved line, moved points, followed object): text placed by hand goes with it. */
  function keepDimText(from, to) {
    if (!from || !to || from.type !== 'dim' || from.kind !== to.kind || from.tpx == null || to.tpx !== from.tpx || to.tpy !== from.tpy) return to;
    const A = dimTextFrame(from), B = dimTextFrame(to); if (!A || !B) return to;
    const v = G.rot(P(from.tpx - A.o.x, from.tpy - A.o.y), B.a - A.a); if (!isFinite(B.o.x + B.o.y + v.x + v.y)) return to;
    to.tpx = B.o.x + v.x; to.tpy = B.o.y + v.y; return to;
  }
  function dimPrims0(e) {
    const ds = dimStyleOf(e);
    const h = ds.txt;
    const out = [];
    // a stacked tolerance (deviation or limits) reaches below the baseline: lift the text so it clears the line
    const tolI = dimTolerance(e, ds);
    // (how far depends on the tolerance position: a bottom-aligned stack starts on the baseline, a top-aligned one hangs lowest)
    const stackLow = tolI.mode === 'limits' || tolI.just === 'middle' ? 1.15 * tolI.fac * h - 0.5 * h : tolI.just === 'top' ? 2.3 * tolI.fac * h - h : 0;
    const lift = (tolI.mode === 'deviation' || tolI.mode === 'limits') && (tolI.fac > 0 || tolI.mode === 'limits') && ds.tad !== 'centered' ? Math.max(0, stackLow) : 0;
    const txt = (p, rot, s, align) => {
      const q = lift ? P(p.x - Math.sin(rot) * lift, p.y + Math.cos(rot) * lift) : p;
      out.push(...richTextPrims(s, q, h, rot, { align, font: ds.font, wf: ds.wf, shx: ds.shx, bold: ds.bold, italic: ds.italic }));
      if (ds.frame) {     // box around the text
        const w = measure(plain0, h, ds.font, ds.wf, !!ds.bold, !!ds.italic, ds.shx), x0 = align === 'center' ? -w / 2 : align === 'right' ? -w : 0, pad = h * 0.3;
        const c = Math.cos(rot), sn = Math.sin(rot), at = (x, y) => P(q.x + x * c - y * sn, q.y + x * sn + y * c);
        const A = at(x0 - pad, -pad), B = at(x0 + w + pad, -pad), C = at(x0 + w + pad, h + pad), D = at(x0 - pad, h + pad);
        out.push({ k: 'seg', a: A, b: B, role: 't' }, { k: 'seg', a: B, b: C, role: 't' }, { k: 'seg', a: C, b: D, role: 't' }, { k: 'seg', a: D, b: A, role: 't' });
      }
    };
    const plain0 = dimLabel(e, ds);
    const gapv = ds.gap == null ? h * 0.35 : ds.gap;
    const arrow = (tip, dir, size, which) => out.push(...arrowShape(tip, dir, size, (which === 1 ? ds.arrow1 : which === 2 ? ds.arrow2 : which === 3 ? ds.arrowL : '') || ds.arrow));
    const label = dimLabel(e, ds, true), plain = dimLabel(e, ds);
    if (e.kind === 'rad' || e.kind === 'dia') {
      const { c, o, dir } = radVisualOut(e, ds);
      const pa = G.add(c, G.mul(dir, e.r)), pb = G.sub(c, G.mul(dir, e.r));
      const outside = G.dist(o, c) > e.r, jg = e.kind === 'rad' && e.jogr ? radJog(e, dir, ds) : null;
      const al = Math.min(ds.asz, e.r * 0.8);
      // the arrow lands outside the measured arc: continue the arc up to it (thin extension arc)
      if (e.a1 != null && e.a2 != null && G.arcSpan(e.a1, e.a2) < Math.PI * 2 - 1e-6) {
        const extArc = (ang) => {
          if (G.angInArc(G.normAng(ang), G.normAng(e.a1), G.normAng(e.a2))) return;
          const d1 = G.arcSpan(e.a2, ang), d2 = G.arcSpan(ang, e.a1);   // ccw from end a2 / cw from start a1
          const gap = Math.min(ds.exo / e.r, 0.5), over = Math.min(ds.exe / e.r, 0.5);
          if (d1 <= d2) { if (d1 > gap) out.push({ k: 'arc', c, r: e.r, a1: e.a2 + gap, a2: ang + over }); }
          else if (d2 > gap) out.push({ k: 'arc', c, r: e.r, a1: ang - over, a2: e.a1 - gap });
        };
        const ang = Math.atan2(dir.y, dir.x);
        extArc(ang);
        if (e.kind === 'dia') extArc(ang + Math.PI);
      }
      if (e.kind === 'dia') { out.push({ k: 'seg', a: pb, b: outside ? o : pa }); arrow(pa, G.mul(dir, -1), al, 1); arrow(pb, dir, al, 2); }
      else if (jg) {      // from a centre put nearer by, with a jog, to the arc
        jg.line.slice(1).forEach((q, i) => out.push({ k: 'seg', a: jg.line[i], b: q })); arrow(pa, G.mul(dir, -1), al, 1);
        if (outside) out.push({ k: 'seg', a: pa, b: o });
      }
      else if (outside) { out.push({ k: 'seg', a: pa, b: o }); arrow(pa, dir, al, 1); }
      else { out.push({ k: 'seg', a: c, b: pa }); arrow(pa, G.mul(dir, -1), al, 1); }
      if (ds.cen) {     // centre mark (positive size) or centre lines (negative), as the style asks
        const m = Math.abs(ds.cen) * (e._af || 1) * (e.scale != null ? e.scale : 1) , ext = ds.cen < 0 ? e.r + m : m;
        out.push({ k: 'seg', a: P(c.x - ext, c.y), b: P(c.x + ext, c.y) }, { k: 'seg', a: P(c.x, c.y - ext), b: P(c.x, c.y + ext) });
      }
      if (outside) {
        const sx = dir.x >= 0 ? 1 : -1;
        const w = measure(plain, h, ds.font, ds.wf, false, false, ds.shx) + h * 0.6;
        out.push({ k: 'seg', a: o, b: P(o.x + sx * w, o.y) });
        txt(P(o.x + sx * h * 0.3, o.y + h * 0.25), 0, label, sx > 0 ? 'left' : 'right');
      } else { const q = jg ? jg.on(o) : o; txt(P(q.x, q.y + h * 0.25), 0, label, 'center'); }
      return out;
    }
    if (e.kind === 'ang' || e.kind === 'arcl') {
      let v, R, s0, s1, ends;
      if (e.kind === 'ang') {
        const g = angGeom(e); v = g.v; R = g.r; s0 = g.s; s1 = g.en; ends = [g.p1, g.p2];
      } else {
        v = P(e.cx, e.cy); R = Math.max(G.dist(v, P(e.ox, e.oy)), 1e-9); s0 = e.a1; s1 = e.a2;
        ends = [G.polar(v, e.a1, e.r), G.polar(v, e.a2, e.r)];
      }
      /* like radius and diameter: the dimension stays by its object, however far the click is */
      const reachO = e.kind === 'ang' ? Math.max(G.dist(v, ends[0]), G.dist(v, ends[1])) : e.r;
      R = Math.min(R, reachO + Math.max(2 * ds.asz, 2.5 * h));
      const span = G.arcSpan(s0, s1);
      const m = s0 + span / 2;
      const tr = readable(m - Math.PI / 2);
      const up = P(-Math.sin(tr), Math.cos(tr));
      /* Text pos vert = Centered (DIMTAD 0): the text sits on the arc, which is broken around it */
      const handText = e.tpx != null && isFinite(e.tpx) && isFinite(e.tpy);   // text dragged by its grip: the arc then runs whole
      const centered = ds.tad === 'centered' && !handText;
      const gapA = centered ? (measure(plain, h, ds.font, ds.wf, false, false, ds.shx) / 2 + h * 0.4) / R : 0;
      if (centered && span / 2 > gapA) out.push({ k: 'arc', c: v, r: R, a1: s0, a2: m - gapA }, { k: 'arc', c: v, r: R, a1: m + gapA, a2: s1 });
      else if (!handText) out.push({ k: 'arc', c: v, r: R, a1: s0, a2: s1 });
      const ext = (ang) => {
        const d = P(Math.cos(ang), Math.sin(ang));
        let L = 0;
        for (const p of ends) { const w = G.sub(p, v); if (G.dot(w, d) > G.len(w) * 0.9999) L = Math.max(L, G.len(w)); }
        if (Math.abs(R - L) > ds.exo) {
          const sg = R > L ? 1 : -1;
          out.push({ k: 'seg', a: G.add(v, G.mul(d, L + sg * ds.exo)), b: G.add(v, G.mul(d, R + sg * ds.exe)) });
        }
      };
      ext(s0); ext(s1);
      const al = Math.min(ds.asz, R * span / 2.5);
      arrow(G.polar(v, s0, R), P(-Math.sin(s0), Math.cos(s0)), al, 1);
      arrow(G.polar(v, s1, R), P(Math.sin(s1), -Math.cos(s1)), al, 2);
      let tpos;
      if (handText) tpos = G.add(P(e.tpx, e.tpy), G.mul(up, -h / 2));
      else if (centered) tpos = G.add(G.polar(v, m, R), G.mul(up, -h / 2));
      else {
        const tp = G.polar(v, m, R + h * 0.4);
        const off = G.dot(up, P(Math.cos(m), Math.sin(m))) >= 0 ? 0 : h;
        tpos = G.add(tp, G.mul(up, -off));
      }
      const i0 = out.length;
      txt(tpos, tr, label, 'center');
      if (handText) {
        const tc = P(e.tpx, e.tpy), b = textBox(out.slice(i0), tc, tr), rs = b.pts.map((q) => G.dist(q, v)), lo = Math.min(...rs), hi = Math.max(...rs), clear = lo > R ? lo - R : hi < R ? R - hi : 0;
        let dA = G.normAng(G.angle(v, tc) - m); if (dA > Math.PI) dA -= 2 * Math.PI;
        const wA = (b.x1 - b.x0) / 2 / R, pA = h * 0.3 / R, H = span / 2, arc = (p, q) => { if (q > p + 1e-9) out.push({ k: 'arc', c: v, r: R, a1: m + p, a2: m + q }); };
        if (clear <= h * 1.2 && Math.abs(dA) - H < 0.6 && span < 2 * Math.PI - 0.7) {
          if (clear > 0) arc(Math.min(-H, dA - wA), Math.max(H, dA + wA));
          else { arc(-H, Math.min(H, dA - wA - pA)); arc(Math.max(-H, dA + wA + pA), H); if (dA - wA - pA > H) arc(H, dA - wA - pA); if (dA + wA + pA < -H) arc(dA + wA + pA, -H); }
        } else { arc(-H, H); if (ds.tmove !== 'free') out.push(...textLeader(G.polar(v, m, R), tc, tr, b, h, ds.tad === 'centered')); }
      }
      if (e.kind === 'arcl' && ds.arcSym !== 'none') {      // arc-length symbol above the text, or in front of it
        const pre = ds.arcSym === 'preceding';
        const top = pre ? G.add(tpos, G.add(G.mul(P(Math.cos(tr), Math.sin(tr)), -(measure(plain, h, ds.font, ds.wf, false, false, ds.shx) / 2 + h * 0.6)), G.mul(up, h * 0.5)))
          : G.add(tpos, G.mul(up, h * 1.25));
        out.push({ k: 'arc', c: pre ? top : G.add(top, G.mul(up, -h * 0.35)), r: h * 0.45, a1: tr + 0.5, a2: tr + Math.PI - 0.5 });
      }
      return out;
    }
    if (e.kind === 'ord') {
      const f = P(e.x1, e.y1), o = P(e.ox, e.oy);
      const isX = e.axis !== 'y';
      const pts = [];
      if (isX) {
        const sg = o.y >= f.y ? 1 : -1;
        pts.push(P(f.x, f.y + sg * ds.exo));
        if (Math.abs(o.x - f.x) > 1e-9) { const dy = o.y - f.y; pts.push(P(f.x, f.y + dy / 3), P(o.x, f.y + dy * 2 / 3)); }
        pts.push(o);
        for (let i = 0; i < pts.length - 1; i++) out.push({ k: 'seg', a: pts[i], b: pts[i + 1] });
        txt(P(o.x + h * 0.35, o.y + sg * h * 0.3), Math.PI / 2, label, sg > 0 ? 'left' : 'right');
      } else {
        const sg = o.x >= f.x ? 1 : -1;
        pts.push(P(f.x + sg * ds.exo, f.y));
        if (Math.abs(o.y - f.y) > 1e-9) { const dx = o.x - f.x; pts.push(P(f.x + dx / 3, f.y), P(f.x + dx * 2 / 3, o.y)); }
        pts.push(o);
        for (let i = 0; i < pts.length - 1; i++) out.push({ k: 'seg', a: pts[i], b: pts[i + 1] });
        txt(P(o.x + sg * h * 0.3, o.y - h * 0.35), 0, label, sg > 0 ? 'left' : 'right');
      }
      return out;
    }
    const g = dimGeom(e);
    [[g.p1, g.d1, ds.se1], [g.p2, g.d2, ds.se2]].forEach(([p, d, off]) => {
      if (off) return;      // extension line suppressed by the style
      const v = G.sub(d, p), L = G.len(v);
      if (L > 1e-9) {
        const dir = G.mul(v, 1 / L);
        out.push({ k: 'seg', a: G.add(p, G.mul(dir, Math.min(ds.exo, L))), b: G.add(d, G.mul(dir, ds.exe)), role: 'e' });
      }
    });
    const dl = G.dist(g.d1, g.d2);
    const horiz = ds.talign === 'horizontal';
    const tr = horiz ? 0 : readable(g.rot);
    const up = P(-Math.sin(tr), Math.cos(tr));
    const mid = G.mid(g.d1, g.d2);
    const u0 = dl > 1e-9 ? G.norm(G.sub(g.d2, g.d1)) : P(1, 0);
    const dimLine = [];       // pieces of the dimension line, trimmed where a half is suppressed
    const addLine = (a, b) => {
      const A = G.dist(a, g.d1) / (dl || 1), B = G.dist(b, g.d1) / (dl || 1);
      const lo = Math.max(A, ds.sd1 ? 0.5 : 0), hi = Math.min(B, ds.sd2 ? 0.5 : 1);
      if (hi > lo + 1e-9) dimLine.push({ k: 'seg', a: G.lerp(g.d1, g.d2, lo), b: G.lerp(g.d1, g.d2, hi) });
    };
    if (e.tpx != null && isFinite(e.tpx) && isFinite(e.tpy)) {      // text placed by hand: the line runs whole, the text sits at its own place
      const tc = P(e.tpx, e.tpy), i0 = out.length;
      txt(G.add(tc, G.mul(up, -h / 2)), tr, label, 'center');
      const b = textBox(out.slice(i0), tc, tr), nn = G.perp(u0), ts = b.pts.map((q) => G.dot(G.sub(q, mid), u0)), ns = b.pts.map((q) => G.dot(G.sub(q, mid), nn));
      const t0 = Math.min(...ts), t1 = Math.max(...ts), n0 = Math.min(...ns), n1 = Math.max(...ns), clear = n0 > 0 ? n0 : n1 < 0 ? -n1 : 0, H = dl / 2, pd = h * 0.3, at = (t) => G.add(mid, G.mul(u0, t));
      const more = (p, q) => out.push({ k: 'seg', a: at(p), b: at(q) });
      if (clear === 0) {               // on the line: the line is broken around it, and reaches out to it beyond its ends
        const a = t0 - pd, z = t1 + pd;
        if (a > -H) addLine(g.d1, at(Math.min(H, a))); if (z < H) addLine(at(Math.max(-H, z)), g.d2);
        if (a > H) more(H, a); if (z < -H) more(-H, z);
      } else {
        addLine(g.d1, g.d2);
        if (clear <= h * 1.2) { if (t1 > H) more(H, t1); if (t0 < -H) more(-H, t0); }      // beside the line: lengthened to run past the whole text
        else if (ds.tmove !== 'free') out.push(...textLeader(mid, tc, tr, b, h, ds.tad === 'centered'));
      }
    } else if (ds.tad === 'centered' && dl > 1e-9 && !horiz) {
      const w = measure(plain, h, ds.font, ds.wf, false, false, ds.shx) / 2 + h * 0.4;
      if (dl / 2 > w) { addLine(g.d1, G.sub(mid, G.mul(u0, w))); addLine(G.add(mid, G.mul(u0, w)), g.d2); }
      else addLine(g.d1, g.d2);
      txt(G.add(mid, G.mul(up, -h / 2)), tr, label, 'center');
    } else {
      addLine(g.d1, g.d2);
      const side = ds.tad === 'below' ? -1 : 1;
      if (horiz && Math.abs(Math.cos(g.rot)) < 0.5) txt(G.add(mid, P(gapv, -h / 2)), 0, label, 'left');   // a steep line: the text sits beside it
      else txt(G.add(mid, G.mul(up, side > 0 ? gapv : -gapv - h)), tr, label, 'center');
    }
    if (e.jog != null && dimLine.length === 1 && dl > ds.asz * 4) {
      const s = dimLine[0], jt = Math.max(0.15, Math.min(0.85, +e.jog || 0.25)), jw = Math.min(ds.asz * 0.7, dl * 0.08), jh = ds.asz * 0.6;
      const jm = G.lerp(s.a, s.b, jt), ju = G.norm(G.sub(s.b, s.a)), jn = G.perp(ju);
      const ja = G.sub(jm, G.mul(ju, jw)), jb = G.add(jm, G.mul(ju, jw));
      const j1 = G.add(G.lerp(ja, jb, 0.33), G.mul(jn, jh)), j2 = G.sub(G.lerp(ja, jb, 0.67), G.mul(jn, jh));
      out.push({ k: 'seg', a: s.a, b: ja }, { k: 'seg', a: ja, b: j1 }, { k: 'seg', a: j1, b: j2 }, { k: 'seg', a: j2, b: jb }, { k: 'seg', a: jb, b: s.b });
    } else {
      out.push(...dimLine);
    }
    if (dl > 1e-9) {
      const w = u0;
      const al = Math.min(ds.asz, dl / 2.5) || ds.asz;
      arrow(g.d1, w, al, 1); arrow(g.d2, G.mul(w, -1), al, 2);
    }
    return applyDimBreaks(out, e.breaks);
  }
  function applyDimBreaks(prims, breaks) {
    if (!Array.isArray(breaks) || !breaks.length) return prims;
    const res = [];
    for (const pr of prims) {
      if (pr.k !== 'seg') { res.push(pr); continue; }
      const L = G.dist(pr.a, pr.b);
      if (L < 1e-9) { res.push(pr); continue; }
      const cuts = [];
      for (const br of breaks) {
        if (br && br.a && br.b) {
          if (G.distPtSeg(br.a, pr.a, pr.b) < 1e-4 + L * 1e-6 && G.distPtSeg(br.b, pr.a, pr.b) < 1e-4 + L * 1e-6) {
            const t1 = Math.max(0, Math.min(1, G.projT(br.a, pr.a, pr.b)));
            const t2 = Math.max(0, Math.min(1, G.projT(br.b, pr.a, pr.b)));
            if (Math.abs(t2 - t1) > 1e-6) cuts.push([Math.min(t1, t2), Math.max(t1, t2)]);
          }
        } else if (br && br.r > 0) {
          const c = P(br.x, br.y);
          const d = G.distPtSeg(c, pr.a, pr.b);
          if (d < br.r - 1e-9) {
            const tc = G.projT(c, pr.a, pr.b);
            const dt = Math.sqrt(Math.max(0, br.r * br.r - d * d)) / L;
            const t1 = Math.max(0, tc - dt), t2 = Math.min(1, tc + dt);
            if (t2 - t1 > 1e-6) cuts.push([t1, t2]);
          }
        }
      }
      if (!cuts.length) { res.push(pr); continue; }
      cuts.sort((a, b) => a[0] - b[0]);
      let cur = 0;
      for (const [t1, t2] of cuts) {
        if (t1 > cur + 1e-6) res.push({ ...pr, a: G.lerp(pr.a, pr.b, cur), b: G.lerp(pr.a, pr.b, t1) });
        cur = Math.max(cur, t2);
      }
      if (cur < 1 - 1e-6) res.push({ ...pr, a: G.lerp(pr.a, pr.b, cur), b: pr.b });
    }
    return res;
  }

  /* ================= Multiline text & leaders ================= */
  const LINE_SPACING = 1.667;

  /* Resolve a run's colour to a canvas colour string. */
  function runColor(run) {
    if (run.color != null) {
      if (typeof run.color === 'string') return run.color;
      const n = Math.max(0, Math.min(0xffffff, Math.round(run.color)));
      return '#' + n.toString(16).padStart(6, '0');
    }
    if (run.colorIndex != null && typeof ACI !== 'undefined' && ACI[run.colorIndex]) return ACI[run.colorIndex];
    return undefined;
  }

  /* Lay out parsed MTEXT runs, including inline stacked fractions.
   * opt: { width, align, top, font, wf, lineSpacing, shx } */
  function richTextPrims(text, anchor, h, rot, opt = {}) {
    const font0 = opt.font || 'Arial';
    const bold0 = !!opt.bold;
    const italic0 = !!opt.italic;
    const wf0 = opt.wf != null ? opt.wf : 1;
    const api = shxLib();
    const shx0 = opt.shx != null ? opt.shx : (api ? api.match(font0) : null);
    const align = opt.align || 'left';
    const maxW = opt.width && opt.width > 0 ? opt.width : 0;
    const spacing = opt.lineSpacing || LINE_SPACING;
    const paras = (typeof MText !== 'undefined') ? MText.parse(text)
      : [[{ text: String(text == null ? '' : text), width: 1 }]];

    const runH = (run) => (run.height != null ? run.height : h * (run.relHeight != null ? run.relHeight : 1));
    const runFont = (run) => run.font || font0;
    const runShx = (run) => (run.font ? (api ? api.match(run.font) : null) : shx0);
    const runBold = (run) => !!(run.setBI ? run.bold : run.bold || bold0);
    const runItalic = (run) => !!(run.setBI ? run.italic : run.italic || italic0);
    const runWf = (run) => (run.width != null ? run.width : wf0);

    /* Break paragraphs into positioned lines and segments. */
    const lines = [];
    for (const para of paras) {
      const pAlign = (para.find((r) => r.paraAlign) || {}).paraAlign || align;
      // \p indents / tab stops are drawing units (AutoCAD writes them already scaled to the text): first line starts at l + i, wrapped lines at l
      const fmt = (para.find((r) => r.paraFmt) || {}).paraFmt;
      const left = fmt ? fmt.l : 0, first = fmt ? Math.max(0, fmt.l + fmt.i) : 0;
      const stops = fmt ? fmt.tabs.slice() : [];
      const tabStep = 4 * h;   // default tab stops after the explicit ones
      const nextTab = (x) => {
        const s = stops.find((t) => t > x + 1e-9);
        return s != null ? s : (Math.floor((x + 1e-9) / tabStep) + 1) * tabStep;
      };
      let line = { segs: [], width: first, align: pAlign, lead: first };
      const pushLine = () => { lines.push(line); line = { segs: [], width: left, align: pAlign, lead: left, wrapped: true }; };
      for (const run of para) {
        const rh = runH(run), fn = runFont(run), shx = runShx(run), bd = runBold(run), it = runItalic(run), wf = runWf(run);
        if (run.stack) {
          const ch = rh * 0.7;
          const nw = measure(run.stack.num, ch, fn, wf, bd, it, shx);
          const dw = measure(run.stack.den, ch, fn, wf, bd, it, shx);
          const sw = Math.max(nw, dw, ch * 0.25) + ch * 0.22;
          if (maxW && line.width > line.lead && line.width + sw > maxW) pushLine();
          line.segs.push({ kind: 'stack', x: line.width, w: sw, run, rh, ch, nw, dw, shx, bd, it });
          line.width += sw;
          continue;
        }
        const parts = String(run.text).split(/(\t| +)/);
        for (const part of parts) {
          if (!part) continue;
          if (part === '\t') { line.width = nextTab(line.width); line.tabbed = true; continue; }
          const pw = measure(part, rh, fn, wf, bd, it, shx);
          const blank = /^ +$/.test(part);
          if (maxW && line.width > line.lead && line.width + pw > maxW && !blank) pushLine();
          if (!line.segs.length && blank && !line.tabbed) continue;
          line.segs.push({ kind: 'text', x: line.width, w: pw, text: part, run, rh, fn, shx, wf, bd, it });
          line.width += pw;
        }
      }
      /* trim trailing blanks */
      while (line.segs.length) {
        const last = line.segs[line.segs.length - 1];
        if (last.kind !== 'text' || !/^[ \t]+$/.test(last.text)) break;
        line.width -= last.w;
        line.segs.pop();
      }
      pushLine();
    }

    const co = Math.cos(rot), si = Math.sin(rot);
    const ux = P(co, si), uy = P(-si, co);
    const at = (dx, dy) => P(anchor.x + ux.x * dx + uy.x * dy, anchor.y + ux.y * dx + uy.y * dy);
    const top = !!opt.top;
    const out = [];

    const decorate = (dx, dy, w, rh, run, seg) => {
      if (!run) return;
      const col = runColor(run), line = (dy0) => out.push({ k: 'seg', a: at(dx, dy + dy0 * rh), b: at(dx + w, dy + dy0 * rh), ...(col ? { color: col } : {}) });      // in the colour of the letters
      if (run.underline) line(-0.12);
      if (run.overline) { const lib = shxLib(); line(seg && (seg.shx || (lib && lib.match(seg.fn))) ? 1.14 : 0.82); }      // (capitals of single-line fonts are as high as the text)
      if (run.strike) line(0.35);
    };

    lines.forEach((line, li) => {
      const baseDy = (top ? -h : 0) - li * h * spacing;
      const la = line.align || align;
      const ls = opt.width
        ? (la === 'center' ? opt.width / 2 - line.width / 2 : la === 'right' ? opt.width - line.width : 0)
        : (la === 'center' ? -line.width / 2 : la === 'right' ? -line.width : 0);
      for (const seg of line.segs) {
        const x = ls + seg.x;
        if (seg.kind === 'text') {
          const col = runColor(seg.run);
          // \A on smaller text (a tolerance beside the measurement): bottom, middle or top of the main text, like AutoCAD
          const small = seg.run.align != null && seg.rh < h * 0.999;
          const dy = baseDy + (small ? (seg.run.align === 2 ? h - seg.rh : seg.run.align === 1 ? (h - seg.rh) / 2 : 0)
            : seg.run.align === 2 ? -0.2 * seg.rh : seg.run.align === 1 ? -0.1 * seg.rh : 0);
          const pr = { k: 'text', p: at(x, dy), h: seg.rh, rot, s: seg.text, align: 'left', font: seg.fn, wf: seg.wf };
          if (seg.shx) pr.shx = seg.shx;
          if (seg.bd) pr.bold = true;
          if (seg.it) pr.italic = true;
          if (col) pr.color = col;
          out.push(pr);
          decorate(x, dy, seg.w, seg.rh, seg.run, seg);
        } else {
          const rh = seg.rh, ch = seg.ch;
          const numX = x + (seg.w - seg.nw) / 2, denX = x + (seg.w - seg.dw) / 2;
          // a tolerance stack (^) is centred on the middle of the main text, like AutoCAD;
          // fractions (/ and #) keep their baseline-hugging layout
          const tolStack = seg.run.stack.kind !== 'bar' && seg.run.stack.kind !== 'diag';
          // with \A0 / \A2 (DIMTOLJ bottom / top) the stack's bottom / top lines up with the main text's
          const mid = baseDy + 0.5 * h, ja = tolStack ? seg.run.align : null;
          const nDy = ja === 0 ? baseDy + 1.3 * ch : ja === 2 ? baseDy + h - ch : tolStack ? mid + 0.15 * ch : baseDy + 0.12 * rh;
          const dDy = ja === 0 ? baseDy : ja === 2 ? baseDy + h - 2.3 * ch : tolStack ? mid - 1.15 * ch : baseDy - 0.62 * rh;
          const col = runColor(seg.run);
          if (seg.run.stack.num) {
            const pr = { k: 'text', p: at(numX, nDy), h: ch, rot, s: seg.run.stack.num, align: 'left', font: runFont(seg.run), wf: runWf(seg.run) };
            if (seg.shx) pr.shx = seg.shx;
            if (seg.bd) pr.bold = true;
            if (seg.it) pr.italic = true;
            if (col) pr.color = col;
            out.push(pr);
            decorate(numX, nDy, seg.nw, ch, seg.run, seg);
          }
          if (seg.run.stack.den) {
            const pr = { k: 'text', p: at(denX, dDy), h: ch, rot, s: seg.run.stack.den, align: 'left', font: runFont(seg.run), wf: runWf(seg.run) };
            if (seg.shx) pr.shx = seg.shx;
            if (seg.bd) pr.bold = true;
            if (seg.it) pr.italic = true;
            if (col) pr.color = col;
            out.push(pr);
            decorate(denX, dDy, seg.dw, ch, seg.run, seg);
          }
          if (seg.run.stack.kind === 'bar') out.push({ k: 'seg', a: at(x, baseDy + 0.1 * rh), b: at(x + seg.w, baseDy + 0.1 * rh) });
          else if (seg.run.stack.kind === 'diag') out.push({ k: 'seg', a: at(x, baseDy - 0.62 * rh), b: at(x + seg.w, baseDy + 0.82 * rh) });
        }
      }
    });
    return out;
  }

  function wrapLines(text, h, w, font, wf, shx = null) {
    const out = [];
    const src = (typeof MText !== 'undefined') ? MText.plain(text) : String(text);
    for (const para of src.split('\n')) {
      if (!w || w <= 0) { out.push(para); continue; }
      const words = para.split(/(\s+)/);
      let line = '';
      for (const wd of words) {
        const test = line + wd;
        if (line && measure(test.trimEnd(), h, font, wf, false, false, shx) > w) { out.push(line.trimEnd()); line = wd.trimStart(); }
        else line = test;
      }
      out.push(line.trimEnd());
    }
    return out;
  }
  function mtextPrims(e) {
    const st = tstyle(e.style);
    return richTextPrims(e.text, P(e.x, e.y), e.h, e.rot || 0, {
      font: e.font || st.font, shx: resolveShx(e.font, st), bold: e.bold != null ? !!e.bold : !!st.bold, italic: e.italic != null ? !!e.italic : !!st.italic, wf: e.wf != null ? e.wf : st.width, align: e.align || 'left', width: e.w || 0, top: true,
    });
  }
  /* ---- FIELD: text whose value comes from the drawing (date, file, sheet, object area/length…) ---- */
  function fieldText(e) {
    const fd = e.field || {}, w = (typeof window !== 'undefined' && window.WebCAD) || {}, d = w.doc || {};
    const all = () => [...(d.entities || []), ...(d.layouts || []).flatMap((L) => L.ents || [])];
    const sheetOf = () => (d.layouts || []).findIndex((L) => (L.ents || []).some((q) => q.id === e.id));
    const ref = () => all().find((q) => q.id === fd.ref);
    const num = (v) => (v == null || !isFinite(v) ? '####' : fmtNum(v * (fd.factor || 1)));
    let v = '';
    try {
      switch (fd.kind) {
        case 'date': { const t = new Date(); v = `${String(t.getDate()).padStart(2, '0')}-${String(t.getMonth() + 1).padStart(2, '0')}-${t.getFullYear()}`; break; }
        case 'filename': v = w.fileName || 'Drawing1'; break;
        case 'author': v = d.author || ''; break;
        case 'custom': v = (d.customProps || {})[fd.name] || ''; break;
        case 'sheetcount': v = String((d.layouts || []).length); break;
        case 'sheetnumber': { const i = sheetOf(), L = (d.layouts || [])[i]; v = L ? (L.sheetNo || String(i + 1)) : '--'; break; }
        case 'sheettitle': { const L = (d.layouts || [])[sheetOf()]; v = L ? (L.sheetTitle || L.name) : '--'; break; }
        case 'area': { const r = ref(); if (!r) { v = '####'; break; } if (r.type === 'circle') v = num(Math.PI * r.r * r.r); else if (r.type === 'hatch') v = num(Math.abs(hatchArea(r.loops))); else { const l = closedPolygon(r); v = l ? num(Math.abs(G.polyArea(l))) : '####'; } break; }
        case 'perimeter': case 'length': { const r = ref(); v = r ? num(length(r.type === 'pline' && fd.kind === 'perimeter' ? { ...r, closed: true } : r)) : '####'; break; }
        case 'radius': { const r = ref(); v = r && r.r != null ? num(r.r) : '####'; break; }
        case 'blockname': { const r = ref(); v = r && r.name ? r.name : '####'; break; }
        default: v = e.text || '';
      }
    } catch (x) { v = '####'; }
    const pre = fd.prefix || '';
    return pre && !/\s$/.test(pre) ? `${pre} ${v}` : pre + v;   // typed labels lose their trailing space on the command line
  }
  const fmtNum = (v) => { const r = Math.round(v * 100) / 100; return String(+r.toFixed(2)); };
  /* multileader style of a leader (only for leaders that name one) */
  function mleaderStyleOf(e) {
    if (!e.mlstyle) return null;
    const d = (typeof window !== 'undefined' && window.WebCAD && window.WebCAD.doc) || {};
    return ((d.mleaderStyles || {})[e.mlstyle]) || null;
  }
  function leaderPrims(e) {
    const ms = mleaderStyleOf(e);
    if (ms) return styledLeaderPrims(e, ms);
    const out = [], pts = e.pts, h = e.h || 3.5;
    for (const path of [pts, ...(e.branches || [])]) {
      for (let i = 0; i < path.length - 1; i++) out.push({ k: 'seg', a: path[i], b: path[i + 1] });
      if (path.length < 2) continue;
      const d = G.norm(G.sub(path[1], path[0])), lim = G.dist(path[0], path[1]) / 2;
      if (e.arrow || e.asz != null) out.push(...arrowShape(path[0], d, Math.min(e.asz != null ? e.asz : h, lim), e.arrow || 'closed'));
      else out.push(arrowTri(path[0], d, Math.min(h, lim)));
    }
    if (e.text) {
      const last = pts[pts.length - 1], prev = pts[pts.length - 2] || P(last.x - 1, last.y);
      const sx = last.x >= prev.x ? 1 : -1;
      const ld = e.landingDist != null ? e.landingDist : h;
      const land = ld > 0 ? P(last.x + sx * ld, last.y) : last;
      if (ld > 0) out.push({ k: 'seg', a: last, b: land });
      out.push(...richTextPrims(e.text, P(land.x + sx * h * 0.4, last.y - h * 0.5), h, 0, { align: sx > 0 ? 'left' : 'right', width: e.w || 0 }));
    }
    return out;
  }

  function styledLeaderPrims(e, ms) {
    const out = [], pts = e.pts, h = e.h || ms.h || 2.5, asz = ms.asz != null ? ms.asz : h;
    for (const path of [pts, ...(e.branches || [])]) {
      for (let i = 0; i < path.length - 1; i++) out.push({ k: 'seg', a: path[i], b: path[i + 1] });
      if (path.length >= 2) out.push(...arrowShape(path[0], G.norm(G.sub(path[1], path[0])), Math.min(asz, G.dist(path[0], path[1]) / 2), ms.arrow || 'closed'));
    }
    if (e.text) {
      const last = pts[pts.length - 1], prev = pts[pts.length - 2] || P(last.x - 1, last.y);
      const sx = last.x >= prev.x ? 1 : -1, ld = ms.ld != null ? ms.ld : (e.landingDist != null ? e.landingDist : h);
      const land = ld > 0 ? P(last.x + sx * ld, last.y) : last;
      if (ld > 0) out.push({ k: 'seg', a: last, b: land });
      const tp = richTextPrims(e.text, P(land.x + sx * h * 0.4, last.y - h * 0.5), h, 0, { align: sx > 0 ? 'left' : 'right', width: e.w || 0 });
      out.push(...tp);
      if (ms.frame) {
        let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
        for (const pr of tp) if (pr.k === 'text') for (const q of textRect(pr)) { x1 = Math.min(x1, q.x); y1 = Math.min(y1, q.y); x2 = Math.max(x2, q.x); y2 = Math.max(y2, q.y); }
        if (x1 < Infinity) { const g = h * 0.3; const R = [P(x1 - g, y1 - g), P(x2 + g, y1 - g), P(x2 + g, y2 + g), P(x1 - g, y2 + g)]; R.forEach((q, i) => out.push({ k: 'seg', a: q, b: R[(i + 1) % 4] })); }
      }
    }
    return out;
  }
  /* ================= Polyline arc segments (bulges) ================= */
  function bulgeArc(a, b, bul) {
    const chord = G.dist(a, b);
    const th = 4 * Math.atan(bul);
    const r = chord / (2 * Math.sin(Math.abs(th) / 2));
    const m = G.mid(a, b), n = G.perp(G.norm(G.sub(b, a)));
    const c = G.add(m, G.mul(n, (chord / 2) / Math.tan(th / 2)));
    return bul > 0 ? { c, r, a1: G.angle(c, a), a2: G.angle(c, b) } : { c, r, a1: G.angle(c, b), a2: G.angle(c, a) };
  }
  /* the simple piece of an object under a pick point: the line or arc itself, or for a polyline
     its nearest segment as { type: 'line', x1.. } or { type: 'arc', cx, cy, r, a1, a2 } */
  function segAt(e, pt) {
    if (!e) return null;
    if (e.type !== 'pline' || !Array.isArray(e.pts) || e.pts.length < 2 || !pt) return e;
    const n = e.closed ? e.pts.length : e.pts.length - 1;
    let best = null, bd = Infinity;
    for (let i = 0; i < n; i++) {
      const a = e.pts[i], b = e.pts[(i + 1) % e.pts.length], bul = (e.bulges && e.bulges[i]) || 0;
      let seg, d;
      if (Math.abs(bul) > 1e-12) {
        const k = bulgeArc(a, b, bul);
        seg = { type: 'arc', cx: k.c.x, cy: k.c.y, r: k.r, a1: k.a1, a2: k.a2 };
        d = G.distPtArc(P(pt.x, pt.y), k.c, k.r, k.a1, k.a2);
      } else {
        seg = { type: 'line', x1: a.x, y1: a.y, x2: b.x, y2: b.y };
        d = G.distPtSeg(P(pt.x, pt.y), P(a.x, a.y), P(b.x, b.y));
      }
      if (d < bd) { bd = d; best = seg; }
    }
    return best || e;
  }
  const hasBulges = (e) => e.type === 'pline' && Array.isArray(e.bulges) && e.bulges.some((b) => b && Math.abs(b) > 1e-12);
  function plineFlat(e) {
    if (!hasBulges(e)) return e.pts.map((p) => P(p.x, p.y));
    const out = [];
    const push = (p) => { const q = P(p.x, p.y); const l = out[out.length - 1]; if (!l || Math.hypot(l.x - q.x, l.y - q.y) > 1e-9) out.push(q); };
    const n = e.pts.length;
    const closed = !!e.closed;
    const m = n < 2 ? 0 : (closed ? n : n - 1);
    for (let i = 0; i < m; i++) {
      const j = closed ? (i + 1) % n : i + 1;
      const a = e.pts[i], b = e.pts[j], bul = e.bulges[i] || 0;
      push(a);
      if (Math.abs(bul) > 1e-12) {
        const th = 4 * Math.atan(bul), arc = bulgeArc(a, b, bul);
        const steps = Math.max(2, Math.ceil(Math.abs(th) / (Math.PI / 512)));
        const a0 = G.angle(arc.c, a);
        for (let k = 1; k < steps; k++) push(G.polar(arc.c, a0 + th * k / steps, arc.r));
      }
      push(b);
    }
    if (out.length === 0) return e.pts.map((p) => P(p.x, p.y));
    return out;
  }
  const flatPline = (e) => (hasBulges(e) ? { ...e, pts: plineFlat(e), bulges: undefined } : e);

  /* ================= Optional 3D drawing plane =================
     An entity may carry plane = { o, x, y }: a world-space origin and two unit axes.
     Its stored coordinates are then 2D coordinates inside that plane, and the world
     point is o + u*x + v*y. Entities without a plane live on the world XY plane
     (classic 2D behaviour, zero overhead). */
  const hasPlane = (e) => !!(e && e.plane && e.plane.o && e.plane.x && e.plane.y);
  const planeTo3D = (pl, p) => (pl
    ? {
      x: pl.o.x + pl.x.x * p.x + pl.y.x * p.y,
      y: pl.o.y + pl.x.y * p.x + pl.y.y * p.y,
      z: (pl.o.z || 0) + (pl.x.z || 0) * p.x + (pl.y.z || 0) * p.y,
    }
    : { x: p.x, y: p.y, z: 0 });
  /* an object on a plane parallel to the XY plane, facing up: its height z, and m, the way from the coordinates of the plane to
     those of the drawing (null when they are the same); null for objects without a plane or on a slanting one */
  const levelOf = (e) => {
    if (!hasPlane(e)) return null;
    const { o, x, y } = e.plane, small = (v) => Math.abs(v || 0) < 1e-9; if (!small(x.z) || !small(y.z) || x.x * y.y - x.y * y.x <= 0) return null;
    return { z: o.z || 0, m: small(o.x) && small(o.y) && small(x.x - 1) && small(x.y) && small(y.x) && small(y.y - 1) ? null : [x.x, x.y, y.x, y.y, o.x, o.y] };
  };
  /* a flat object that only lies at a height: its coordinates are those of the drawing, so in plan nothing about it is different */
  const isRaised = (e) => { const l = hasPlane(e) ? levelOf(e) : null; return !!l && !l.m; };
  const levelPlane = (z) => ({ o: { x: 0, y: 0, z }, x: { x: 1, y: 0, z: 0 }, y: { x: 0, y: 1, z: 0 } });
  /* a point given in the coordinates of plane pl with a height z above it, in space */
  const spaceOf = (pl, p) => {
    if (!pl) return { x: p.x, y: p.y, z: p.z || 0 };
    const q = planeTo3D(pl, p); if (!p.z) return q;
    const n = planeNorm3(pl); return { x: q.x + n.x * p.z, y: q.y + n.y * p.z, z: q.z + n.z * p.z };
  };
  /* plane q, given in the coordinates of plane pl, in space */
  const planeOnPlane = (pl, q) => {
    if (!pl) return q;
    const o0 = spaceOf(pl, { x: 0, y: 0, z: 0 }), dir = (v) => { const w = spaceOf(pl, { x: v.x, y: v.y, z: v.z || 0 }); return { x: w.x - o0.x, y: w.y - o0.y, z: w.z - o0.z }; };
    return { o: spaceOf(pl, { x: q.o.x, y: q.o.y, z: q.o.z || 0 }), x: dir(q.x), y: dir(q.y) };
  };
  /* the plane on which an object of a block lies in space, when the reference (or the block it is in) lies on plane pl */
  const planeIn = (pl, k) => (k.type === 'poly3d' || !(hasPlane(k) || k.z) ? pl || null : planeOnPlane(pl, hasPlane(k) ? k.plane : levelPlane(k.z)));
  /* does the block of this reference have heights in it? */
  const tallDefs = new WeakMap();
  function isTall(e, blocks = blockSource()) {
    const look = (def, n) => {
      if (!def || n > 8) return false; const c = tallDefs.get(def); if (c && c.ents === def.ents && c.blocks === blocks) return c.v;
      const v = (def.ents || []).some((k) => k.z || k.type === 'poly3d' || hasPlane(k) || (k.type === 'insert' && look(blocks[k.name], n + 1))); tallDefs.set(def, { ents: def.ents, blocks, v }); return v;
    };
    return e.type === 'insert' && !!blocks && look(blocks[e.name], 0);
  }
  /* the axes that DXF gives an object facing n (unit vector) */
  const axesFor = (n) => {
    const c3 = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
    const v = Math.abs(n.x) < 1 / 64 && Math.abs(n.y) < 1 / 64 ? c3({ x: 0, y: 1, z: 0 }, n) : c3({ x: 0, y: 0, z: 1 }, n), l = Math.hypot(v.x, v.y, v.z) || 1, x = { x: v.x / l, y: v.y / l, z: v.z / l };
    return { x, y: c3(n, x) };
  };
  /* an object on a plane as DXF tells it: n the direction it faces, x and y the axes that belong to it, z its height along n, and m the
     way from the coordinates of the plane to those axes (null when they are the same), turned by the angle turn */
  const dxfSpace = (e) => {
    if (!hasPlane(e)) return null;
    const l = levelOf(e); if (l) return { n: { x: 0, y: 0, z: 1 }, x: { x: 1, y: 0, z: 0 }, y: { x: 0, y: 1, z: 0 }, z: l.z, m: l.m, turn: l.m ? Math.atan2(l.m[1], l.m[0]) : 0, up: true };
    const pl = e.plane, d = (a, b) => a.x * b.x + a.y * b.y + (a.z || 0) * (b.z || 0), n = planeNorm3(pl), a = axesFor(n), m = [d(pl.x, a.x), d(pl.x, a.y), d(pl.y, a.x), d(pl.y, a.y), d(pl.o, a.x), d(pl.o, a.y)];
    return { n, x: a.x, y: a.y, z: d(pl.o, n), m, turn: Math.atan2(m[1], m[0]), up: false };
  };
  /* a straight line between two points of space, as a line on a plane through both: level ones at their height, others on the
     plane that rises with the line and is level across it */
  const lineInSpace = (a, b, rest = {}) => {
    const dz = (b.z || 0) - (a.z || 0), h = Math.hypot(b.x - a.x, b.y - a.y), L = Math.hypot(h, dz), z = a.z || 0;
    if (Math.abs(dz) <= 1e-9 * Math.max(1, L)) return { ...rest, type: 'line', x1: a.x, y1: a.y, x2: b.x, y2: b.y, ...(Math.abs(z) > 1e-9 ? { plane: levelPlane(z) } : {}) };
    const x = { x: (b.x - a.x) / L, y: (b.y - a.y) / L, z: dz / L }, y = h > 1e-9 * L ? { x: -(b.y - a.y) / h, y: (b.x - a.x) / h, z: 0 } : { x: 1, y: 0, z: 0 };
    return { ...rest, type: 'line', x1: 0, y1: 0, x2: L, y2: 0, plane: { o: { x: a.x, y: a.y, z }, x, y } };
  };
  /* where a point of the plan (it has no height) lies on plane pl: straight above or below it. A plane seen from the side has no
     such point: there the nearest one */
  const planeFromPlan = (pl, p) => {
    if (!pl || p.z) return planeFrom3D(pl, p);
    const det = pl.x.x * pl.y.y - pl.y.x * pl.x.y; if (Math.abs(det) < 1e-9) return planeFrom3D(pl, p);
    const dx = p.x - pl.o.x, dy = p.y - pl.o.y; return P((dx * pl.y.y - dy * pl.y.x) / det, (dy * pl.x.x - dx * pl.x.y) / det);
  };
  const planeFrom3D = (pl, p) => {
    if (!pl) return P(p.x, p.y);
    const dx = p.x - pl.o.x, dy = p.y - pl.o.y, dz = (p.z || 0) - (pl.o.z || 0);
    return P(dx * pl.x.x + dy * pl.x.y + dz * pl.x.z, dx * pl.y.x + dy * pl.y.y + dz * pl.y.z);
  };
  /* 2D prims of an entity projected onto the world XY plane (what the 2D canvas shows).
     Arc prims become segments because an affine image of an arc is an ellipse. */
  function displayPrims(e) {
    if (e.type === 'insert' && hasPlane(e) && !isRaised(e)) { const all = []; for (const k of placedKids(e)) for (const q of viewPrims(k)) all.push(q); return all; }
    const pr = prims(e);
    if (!hasPlane(e) || isRaised(e)) return pr;
    const pl = e.plane, map = (p) => { const q = planeTo3D(pl, p); return P(q.x, q.y); };
    const out = [];
    for (const q of pr) {
      if (q.k === 'seg') out.push({ ...q, a: map(q.a), b: map(q.b) });
      else if (q.k === 'tri') out.push({ ...q, pts: q.pts.map(map) });
      else if (q.k === 'text') out.push({ ...q, p: map(q.p) });
      else if (q.k === 'fill') out.push({ ...q, loops: q.loops.map((l) => l.map(map)) });
      else if (q.k === 'circ' || q.k === 'arc') for (const l of tessAll(q)) for (let i = 0; i < l.length - 1; i++) out.push({ k: 'seg', a: map(l[i]), b: map(l[i + 1]) });
      else out.push(q);
    }
    return out;
  }
  const viewPrims = (e) => (hasPlane(e) ? displayPrims(e) : prims(e));

  /* ================= Splines (centripetal Catmull-Rom through fit points) ================= */
  /* Each span as a cubic Bezier [p1, c1, c2, p2]; exact, so DXF/DWG can store it as a B-spline. */
  function splineBeziers(e) {
    const src = e.pts;
    if (src.length < 3) return src.length < 2 ? [] : [[src[0], G.lerp(src[0], src[1], 1 / 3), G.lerp(src[0], src[1], 2 / 3), src[1]]];
    const pts = e.closed ? [src[src.length - 1], ...src, src[0], src[1]] : [G.sub(G.mul(src[0], 2), src[1]), ...src, G.sub(G.mul(src[src.length - 1], 2), src[src.length - 2])];
    const out = [];
    const segs = e.closed ? src.length : src.length - 1;
    for (let i = 0; i < segs; i++) {
      const p0 = pts[i], p1 = pts[i + 1], p2 = pts[i + 2], p3 = pts[i + 3];
      const t01 = Math.pow(G.dist(p0, p1), 0.5) || 1e-6, t12 = Math.pow(G.dist(p1, p2), 0.5) || 1e-6, t23 = Math.pow(G.dist(p2, p3), 0.5) || 1e-6;
      const m1 = G.mul(G.add(G.sub(G.mul(G.sub(p1, p0), 1 / t01), G.mul(G.sub(p2, p0), 1 / (t01 + t12))), G.mul(G.sub(p2, p1), 1 / t12)), t12);
      const m2 = G.mul(G.add(G.sub(G.mul(G.sub(p2, p1), 1 / t12), G.mul(G.sub(p3, p1), 1 / (t12 + t23))), G.mul(G.sub(p3, p2), 1 / t23)), t12);
      out.push([p1, G.add(p1, G.mul(m1, 1 / 3)), G.sub(p2, G.mul(m2, 1 / 3)), p2]);
    }
    return out;
  }
  function splinePts(e) {
    const src = e.pts;
    if (src.length < 3) return src.map((p) => P(p.x, p.y));
    const out = [], n = 16;
    for (const [a, b, c, d] of splineBeziers(e)) {
      for (let k = 0; k < n; k++) {
        const t = k / n, u = 1 - t;
        const w0 = u * u * u, w1 = 3 * u * u * t, w2 = 3 * u * t * t, w3 = t * t * t;
        out.push(P(w0 * a.x + w1 * b.x + w2 * c.x + w3 * d.x, w0 * a.y + w1 * b.y + w2 * c.y + w3 * d.y));
      }
    }
    if (!e.closed) out.push(P(src[src.length - 1].x, src[src.length - 1].y));
    return out;
  }

  /* ================= Tables ================= */
  const CELL_CODES = /\{\\(?:[LOK]|f[^;{}|]*\|b[01]\|)/;
  /* a block drawn in a table cell: centred and as large as the cell allows */
  function cellBlock(name, c, w, h) {
    const def = blockSource()[name]; if (!def || depth > 8) return null;
    depth++;
    try {
      const e = { type: 'insert', name, x: 0, y: 0, sx: 1, sy: 1, rot: 0, layer: '0' }, b = bbox(e); if (!b || !isFinite(b.x1 + b.x2 + b.y1 + b.y2)) return null;
      const k = Math.min(w / Math.max(b.x2 - b.x1, 1e-9), h / Math.max(b.y2 - b.y1, 1e-9)); if (!(k > 0) || !isFinite(k)) return null;
      return prims({ ...e, sx: k, sy: k, x: c.x - k * (b.x1 + b.x2) / 2, y: c.y - k * (b.y1 + b.y2) / 2 });
    } finally { depth--; }
  }
  const turned = (prims, o, a) => { const co = Math.cos(a), si = Math.sin(a), T = (p) => P(o.x + (p.x - o.x) * co - (p.y - o.y) * si, o.y + (p.x - o.x) * si + (p.y - o.y) * co); return prims.map((q) => ({ ...q, ...(q.a && q.a.x != null ? { a: T(q.a), b: T(q.b) } : {}), ...(q.p ? { p: T(q.p) } : {}), ...(q.c && q.c.x != null ? { c: T(q.c) } : {}), ...(q.a1 != null ? { a1: q.a1 + a, a2: q.a2 + a } : {}), ...(q.pts ? { pts: q.pts.map(T) } : {}), ...(q.loops ? { loops: q.loops.map((l) => l.map(T)) } : {}), ...(q.k === 'text' ? { rot: (q.rot || 0) + a } : {}) })); };
  const tableSize = (e) => [e.cols.reduce((a, b) => a + b, 0), e.rows.reduce((a, b) => a + b, 0)];
  function tablePrims(e) {
    if (e.rot) return turned(tablePrims({ ...e, rot: 0 }), P(e.x, e.y), e.rot);
    const out = [], st = tstyle(e.style), shx = resolveShx(null, st);
    const dd = (typeof window !== 'undefined' && window.WebCAD && window.WebCAD.doc) || {};
    const ts = (e.tstyle && (dd.tableStyles || {})[e.tstyle]) || null;
    const align = ts && ts.align ? ts.align : 'center', tScale = ts && ts.titleScale ? ts.titleScale : 1.25;
    const W = e.cols.reduce((a, b) => a + b, 0), Hh = e.rows.reduce((a, b) => a + b, 0);
    const x0 = e.x, y0 = e.y;
    out.push({ k: 'seg', a: P(x0, y0), b: P(x0 + W, y0) }, { k: 'seg', a: P(x0, y0 - Hh), b: P(x0 + W, y0 - Hh) });
    out.push({ k: 'seg', a: P(x0, y0), b: P(x0, y0 - Hh) }, { k: 'seg', a: P(x0 + W, y0), b: P(x0 + W, y0 - Hh) });
    let y = y0;
    e.rows.forEach((rh, r) => {
      if (r > 0) out.push({ k: 'seg', a: P(x0, y), b: P(x0 + W, y) });
      let x = x0;
      e.cols.forEach((cw, c) => {
        const merged = e.titleRow && r === 0;
        if (c > 0 && !merged) out.push({ k: 'seg', a: P(x, y), b: P(x, y - rh) });
        const s = (e.cells[r] && e.cells[r][c]) || '';
        if (s && (!merged || c === 0)) {
          const th = Math.min(e.th * (merged ? tScale : 1), rh * 0.7), mg = Math.min(cw * 0.1, e.th * 0.6);
          const al = merged ? 'center' : align;
          const blk = /^\[Block: (.+)\]$/.exec(s), pic = blk && cellBlock(blk[1], P(merged ? x0 + W / 2 : x + cw / 2, y - rh / 2), (merged ? W : cw) * 0.86, rh * 0.8); if (pic) { out.push(...pic); x += cw; return; }
          const cx = merged ? x0 + W / 2 : al === 'left' ? x + mg : al === 'right' ? x + cw - mg : x + cw / 2;
          if (CELL_CODES.test(s)) out.push(...richTextPrims(s, P(cx, y - rh / 2 - th * 0.38), th, 0, { align: al, font: st.font, wf: st.width, shx, bold: !!st.bold, italic: !!st.italic }));      // letters with a look of their own
          else out.push({ k: 'text', p: P(cx, y - rh / 2 - th * 0.38), h: th, rot: 0, s, align: al, font: st.font, wf: st.width, ...(shx ? { shx } : {}), ...(st.bold ? { bold: true } : {}), ...(st.italic ? { italic: true } : {}) });
        }
        x += cw;
      });
      y -= rh;
    });
    return out;
  }
  function tableCellAt(e, p) {
    if (e.rot) return tableCellAt({ ...e, rot: 0 }, G.ap(G.mRotate(P(e.x, e.y), -e.rot), p));
    let y = e.y;
    for (let r = 0; r < e.rows.length; r++) {
      if (p.y <= y && p.y >= y - e.rows[r]) {
        if (e.titleRow && r === 0) return { r, c: 0 };
        let x = e.x;
        for (let c = 0; c < e.cols.length; c++) { if (p.x >= x && p.x <= x + e.cols[c]) return { r, c }; x += e.cols[c]; }
      }
      y -= e.rows[r];
    }
    return null;
  }

  /* ================= Hatch ================= */
  const hatchCache = new WeakMap();
  function hatchFamilies(e) {
    if (e.pat) return e.pat; const X = e.ox || 0, Y = e.oy || 0;      // where the pattern starts: it goes along when the hatch is moved
    const fams = HATCH_PATTERNS[e.pattern || 'ANSI31'];
    if (!fams) return null;
    const s = e.scale || 1, ang = e.angle || 0;
    const co = Math.cos(ang), si = Math.sin(ang);
    return fams.map((f) => ({
      a: f.a + G.deg(ang), ox: (f.ox * co - f.oy * si) * s + X, oy: (f.ox * si + f.oy * co) * s + Y,
      dx: f.dx * s, dy: f.dy * s, dash: f.dash ? f.dash.map((d) => d * s) : null,
    }));
  }
  function hatchSegs(e) {
    const c = hatchCache.get(e);
    if (c) return c;
    const fams = hatchFamilies(e);
    const segs = [];
    let budget = 150000;
    for (const f of fams || []) {
      if (!(Math.abs(f.dy) > 1e-9)) continue;
      const th = G.rad(f.a), co = Math.cos(th), si = Math.sin(th);
      const toF = (p) => { const x = p.x - f.ox, y = p.y - f.oy; return P(x * co + y * si, -x * si + y * co); };
      const fromF = (x, y) => P(f.ox + x * co - y * si, f.oy + x * si + y * co);
      const loops = e.loops.map((l) => l.map(toF));
      let ymin = Infinity, ymax = -Infinity;
      for (const l of loops) for (const p of l) { ymin = Math.min(ymin, p.y); ymax = Math.max(ymax, p.y); }
      const dy = Math.abs(f.dy);
      const k0 = Math.ceil(ymin / dy), k1 = Math.floor(ymax / dy);
      if (k1 - k0 > 20000) continue;
      const dash = f.dash && f.dash.length ? f.dash : null;
      const cyc = dash ? dash.reduce((a, b) => a + Math.abs(b), 0) : 0;
      for (let k = k0; k <= k1; k++) {
        const y = k * dy;
        const xs = [];
        for (const l of loops) for (let i = 0; i < l.length; i++) {
          const a = l[i], b = l[(i + 1) % l.length];
          if ((a.y > y) !== (b.y > y)) xs.push(a.x + (y - a.y) * (b.x - a.x) / (b.y - a.y));
        }
        xs.sort((p, q) => p - q);
        const shift = k * f.dx * Math.sign(f.dy);
        for (let i = 0; i + 1 < xs.length; i += 2) {
          const x0 = xs[i], x1 = xs[i + 1];
          if (!dash || cyc < 1e-9) { segs.push({ k: 'seg', a: fromF(x0, y), b: fromF(x1, y) }); if (--budget < 0) break; continue; }
          let pos = x0 - (((x0 - shift) % cyc) + cyc) % cyc;
          let n = 0;
          while (pos < x1 && n++ < 100000) {
            for (const d of dash) {
              const L = Math.abs(d);
              if (d >= 0) {
                const s0 = Math.max(pos, x0), s1 = Math.min(pos + (d === 0 ? cyc * 0.02 : L), x1);
                if (s1 > s0 && pos >= x0 - 1e-9) segs.push({ k: 'seg', a: fromF(s0, y), b: fromF(s1, y) });
                else if (d > 0 && s1 > s0) segs.push({ k: 'seg', a: fromF(s0, y), b: fromF(s1, y) });
              }
              pos += L;
              if (pos >= x1) break;
            }
          }
          if (--budget < 0) break;
        }
        if (budget < 0) break;
      }
    }
    hatchCache.set(e, segs);
    return segs;
  }
  function pointInLoops(p, loops) {
    let inside = false;
    for (const l of loops) if (G.pointInPoly(p, l)) inside = !inside;
    return inside;
  }
  function hatchArea(loops) {
    // even-odd: outer minus islands (depth parity)
    let total = 0;
    loops.forEach((l, i) => {
      let d = 0;
      for (let j = 0; j < loops.length; j++) if (j !== i && G.pointInPoly(l[0], loops[j])) d++;
      total += (d % 2 ? -1 : 1) * Math.abs(G.polyArea(l));
    });
    return total;
  }

  /* ================= Blocks ================= */
  const kidCache = new WeakMap();
  function insertMatrix(e, base) {
    const co = Math.cos(e.rot || 0), si = Math.sin(e.rot || 0);
    const sx = e.sx == null ? 1 : e.sx, sy = e.sy == null ? 1 : e.sy;
    const a = co * sx, b = si * sx, c = -si * sy, d = co * sy;
    return [a, b, c, d, e.x - (a * base.x + c * base.y), e.y - (b * base.x + d * base.y)];
  }
  /* Dynamic blocks: def.dyn.params apply to the block's objects (by index) with the insert's values e.dynv.
   * linear {name, base, end, rect, sel}: stretch the objects in rect along base→end to the new distance
   * flip {name, a, b, sel}: mirror about the line a-b when on;  visibility {name, states: {state: [indices]}, def} */
  function dynEnts(def, v = {}) {
    let list = def.ents.map((e, i) => ({ i, e }));
    for (const pr of def.dyn.params || []) {
      const on = (i) => !pr.sel || pr.sel.includes(i);
      if (pr.type === 'linear') {
        const L0 = G.dist(pr.base, pr.end), val = v[pr.name] != null ? +v[pr.name] : L0, u = G.norm(G.sub(pr.end, pr.base));
        const dx = u.x * (val - L0), dy = u.y * (val - L0);
        if (Math.abs(val - L0) > 1e-12 && pr.rect) list = list.map((o) => (on(o.i) ? { i: o.i, e: stretch(o.e, pr.rect, dx, dy) } : o));
        else if (Math.abs(val - L0) > 1e-12) list = list.map((o) => (on(o.i) ? { i: o.i, e: transform(o.e, G.mTranslate(dx, dy)) } : o));
      } else if (pr.type === 'polar') {
        const L0 = G.dist(pr.base, pr.end), val = v[pr.name] != null ? +v[pr.name] : L0;
        const a0 = G.angle(pr.base, pr.end), a1 = v[pr.name + '_ang'] != null ? +v[pr.name + '_ang'] : a0;
        const end1 = G.polar(pr.base, a1, val);
        const mm = mmul(G.mTranslate(end1.x - pr.base.x, end1.y - pr.base.y), G.mRotate(pr.base, a1 - a0));
        list = list.map((o) => (on(o.i) ? { i: o.i, e: transform(o.e, mm) } : o));
      } else if (pr.type === 'xy') {
        const dx = (v[pr.name + '_x'] != null ? +v[pr.name + '_x'] : pr.end.x - pr.base.x) - (pr.end.x - pr.base.x);
        const dy = (v[pr.name + '_y'] != null ? +v[pr.name + '_y'] : pr.end.y - pr.base.y) - (pr.end.y - pr.base.y);
        if (dx || dy) list = list.map((o) => (on(o.i) ? { i: o.i, e: transform(o.e, G.mTranslate(dx, dy)) } : o));
      } else if (pr.type === 'alignment') {
        // Snap the first selected object base to the insertion point line (best-effort: translate to `a`).
        list = list.map((o) => (on(o.i) ? { i: o.i, e: transform(o.e, G.mTranslate(pr.a.x - pr.a.x, pr.a.y - pr.a.y)) } : o));
      } else if (pr.type === 'lookup') {
        const keep = new Set(pr.values || []);
        const cur = v[pr.name] != null ? String(v[pr.name]) : pr.def;
        if (cur && pr.sel && pr.sel.length) list = list.filter((o) => keep.has(cur) || !pr.sel.includes(o.i) ? true : o.i === pr.sel[Math.max(0, (pr.values || []).indexOf(cur))] || !pr.sel.includes(o.i));
      } else if (pr.type === 'scaleAction') {
        const s = v[pr.name] != null ? +v[pr.name] : 1;
        if (s && Math.abs(s - 1) > 1e-12) list = list.map((o) => (on(o.i) ? { i: o.i, e: transform(o.e, G.mScale(pr.a, s)) } : o));
      } else if (pr.type === 'arrayAction') {
        const n = Math.max(1, Math.round(v[pr.name] != null ? +v[pr.name] : pr.count || 1));
        const extra = [];
        for (const o of list) {
          if (!on(o.i)) continue;
          for (let k = 1; k < n; k++) extra.push({ i: `${o.i}.${k}`, e: transform(o.e, G.mTranslate(k * (Math.abs(pr.a.x) + 10 || 10), 0)) });
        }
        list = [...list, ...extra];
      } else if (pr.type === 'flip' && v[pr.name]) {
        const mm = G.mMirror(pr.a, pr.b);
        list = list.map((o) => (on(o.i) ? { i: o.i, e: transform(o.e, mm) } : o));
      } else if (pr.type === 'visibility') {
        const st = pr.states[v[pr.name]] ? v[pr.name] : pr.def;
        if (pr.states[st]) { const keep = new Set(pr.states[st]); list = list.filter((o) => keep.has(o.i)); }
      }
    }
    return list.map((o) => o.e);
  }
  /* inserts of dynamic blocks become plain inserts of anonymous blocks holding their current geometry (for DXF/DWG) */
  function flattenDyn(doc) {
    const blocks = { ...doc.blocks }, made = new Map();
    const fix = (e) => {
      const def = e.type === 'insert' && blocks[e.name];
      if (!def || !def.dyn) return e;
      const key = e.name + '|' + JSON.stringify(e.dynv || {});
      if (!made.has(key)) { const nm = `${e.name}$D${made.size + 1}`; blocks[nm] = { base: def.base, ents: dynEnts(def, e.dynv) }; made.set(key, nm); }
      return { ...e, name: made.get(key) };
    };
    const out = { ...doc, entities: doc.entities.map(fix), layouts: (doc.layouts || []).map((L) => ({ ...L, ents: L.ents.map(fix) })) };
    for (const [n, b] of Object.entries(doc.blocks)) if (!b.dyn) blocks[n] = { ...b, ents: b.ents.map(fix) };
    for (const n of Object.keys(blocks)) if (blocks[n].dyn) delete blocks[n].dyn;
    out.blocks = blocks;
    return out;
  }
  const invAff = (m) => { const det = m[0] * m[3] - m[1] * m[2], a = m[3] / det, b = -m[1] / det, c = -m[2] / det, d = m[0] / det; return [a, b, c, d, -(a * m[4] + c * m[5]), -(b * m[4] + d * m[5])]; };
  /* grips that change a dynamic block reference */
  function dynGrips(e, tr) {
    const def = blockSource()[e.name];
    if (!def || !def.dyn) return;
    const m = insertMatrix(e, def.base || P(0, 0)), inv = invAff(m), v = e.dynv || {};
    for (const pr of def.dyn.params || []) {
      if (pr.type === 'linear') {
        const L0 = G.dist(pr.base, pr.end), val = v[pr.name] != null ? +v[pr.name] : L0, u = G.norm(G.sub(pr.end, pr.base));
        const g = G.ap(m, G.add(pr.base, G.mul(u, val)));
        tr(g.x, g.y, (t, p) => { const q = G.ap(inv, p); t.dynv = { ...(e.dynv || {}), [pr.name]: Math.max(0, G.dot(G.sub(q, pr.base), u)) }; });
      } else if (pr.type === 'flip') {
        const g = G.ap(m, G.mid(pr.a, pr.b));
        tr(g.x, g.y, (t) => { t.dynv = { ...(e.dynv || {}), [pr.name]: !v[pr.name] }; });
      } else if (pr.type === 'polar') {
        const val = v[pr.name] != null ? +v[pr.name] : G.dist(pr.base, pr.end);
        const a1 = v[pr.name + '_ang'] != null ? +v[pr.name + '_ang'] : G.angle(pr.base, pr.end);
        const g = G.ap(m, G.polar(pr.base, a1, val));
        tr(g.x, g.y, (t, p) => { const q = G.ap(inv, p); t.dynv = { ...(e.dynv || {}), [pr.name]: G.dist(pr.base, q), [pr.name + '_ang']: G.angle(pr.base, q) }; });
      } else if (pr.type === 'xy') {
        const g = G.ap(m, pr.end);
        tr(g.x, g.y, (t, p) => { const q = G.ap(inv, p); t.dynv = { ...(e.dynv || {}), [pr.name + '_x']: q.x - pr.base.x, [pr.name + '_y']: q.y - pr.base.y }; });
      } else if (pr.type === 'scaleAction') {
        const g = G.ap(m, G.add(pr.a, P(10 * (v[pr.name] || 1), 0)));
        tr(g.x, g.y, (t, p) => { const q = G.ap(inv, p); const s = Math.max(0.01, G.dist(pr.a, q) / 10); t.dynv = { ...(e.dynv || {}), [pr.name]: s }; });
      } else if (pr.type === 'arrayAction') {
        const g = G.ap(m, G.add(pr.a, P(10, 0)));
        tr(g.x, g.y, (t, p) => { const q = G.ap(inv, p); const n = Math.max(1, Math.round(G.dist(pr.a, q) / 10)); t.dynv = { ...(e.dynv || {}), [pr.name]: n }; });
      } else if (pr.type === 'lookup') {
        const b = bbox({ ...e, dynv: e.dynv }), vals = pr.values || [], cur = v[pr.name] != null ? v[pr.name] : pr.def;
        tr(b.x2, b.y2, (t) => { const i = Math.max(0, vals.indexOf(cur)); t.dynv = { ...(e.dynv || {}), [pr.name]: vals[(i + 1) % vals.length] }; });
      } else if (pr.type === 'visibility') {
        const names = Object.keys(pr.states); if (names.length < 2) continue;
        const b = bbox({ ...e, dynv: e.dynv }), cur = pr.states[v[pr.name]] ? v[pr.name] : pr.def;
        tr(b.x2, b.y2, (t) => { t.dynv = { ...(e.dynv || {}), [pr.name]: names[(names.indexOf(cur) + 1) % names.length] }; });
      }
    }
  }
  /* ---- associative arrays: an insert with e.arr repeats its block; instance matrices in block coordinates ---- */
  const mmul = (A, B) => [A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1], A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3], A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5]];
  /* A matrix whose columns stay perpendicular is a turn plus an even scale along each axis:
     m = R(rot) * diag(sx, sy) with sy negative for a mirror. Null when the columns are sheared. */
  const orthDecomp = (m) => {
    if (!Array.isArray(m)) return null;
    const sx = Math.hypot(m[0], m[1]);
    if (!(sx > 1e-12)) return null;
    const sy = (m[0] * m[3] - m[1] * m[2]) / sx;
    const rot = Math.atan2(m[1], m[0]);
    const co = Math.cos(rot), si = Math.sin(rot);
    const tol = 1e-8 * (1 + Math.abs(m[2]) + Math.abs(m[3]) + Math.abs(sy));
    if (Math.abs(m[2] + si * sy) > tol || Math.abs(m[3] - co * sy) > tol) return null;
    return { sx, sy, rot };
  };
  /* path helpers (block coordinates): cumulative lengths, point + tangent at a distance, nearest distance */
  function arrPath(a) {
    const pts = a.pts, cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + G.dist(pts[i - 1], pts[i]));
    const L = cum[cum.length - 1];
    const at = (s) => { let i = 1; while (i < pts.length - 1 && cum[i] < s) i++; const t = (s - cum[i - 1]) / Math.max(cum[i] - cum[i - 1], 1e-12); return { p: G.lerp(pts[i - 1], pts[i], t), a: G.angle(pts[i - 1], pts[i]) }; };
    const near = (q) => { let best = Infinity, bs = 0; for (let i = 1; i < pts.length; i++) { const A = pts[i - 1], B = pts[i], d = G.sub(B, A), l2 = G.dot(d, d) || 1e-12; const t = Math.max(0, Math.min(1, G.dot(G.sub(q, A), d) / l2)); const dd = G.dist(q, G.add(A, G.mul(d, t))); if (dd < best) { best = dd; bs = cum[i - 1] + t * Math.sqrt(l2); } } return bs; };
    return { L, at, near };
  }
  /* distances along the path of the items: Divide spreads n items over the whole path, Measure puts them ds apart */
  function arrPathStations(a, L) {
    const n = Math.max(1, a.n | 0), out = [];
    if (a.method === 'measure' && a.ds > 1e-12) { for (let i = 0; i < n; i++) out.push(Math.min(i * a.ds, L)); return out; }
    for (let i = 0; i < n; i++) out.push(a.closed ? L * i / n : n < 2 ? 0 : L * i / (n - 1));
    return out;
  }
  function arrMatrices(a) {
    const out = [];
    if (a.kind === 'rect') {
      const R = Math.max(1, a.rows | 0), C = Math.max(1, a.cols | 0);
      for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) out.push(G.mTranslate(c * a.dx, r * a.dy));
    } else if (a.kind === 'polar') {
      const n = Math.max(1, a.n | 0), full = Math.abs(Math.abs(a.fill) - 360) < 1e-9, step = full || n < 2 ? a.fill / n : a.fill / (n - 1), c = P(a.cx, a.cy);
      const rows = Math.max(1, a.rows | 0), u = G.norm(G.sub(P(a.bx, a.by), c));   // rows step outward from the centre
      for (let r = 0; r < rows; r++) {
        const off = G.mul(u.x || u.y ? u : P(1, 0), r * (a.dr || 0)), T = G.mTranslate(off.x, off.y), b = G.add(P(a.bx, a.by), off);
        for (let i = 0; i < n; i++) {
          const m = G.mRotate(c, G.rad(step * i));
          if (a.rotate !== false) out.push(mmul(m, T));
          else { const q = G.ap(m, b); out.push(G.mTranslate(q.x - a.bx, q.y - a.by)); }
        }
      }
    } else if (a.kind === 'path' && a.pts && a.pts.length > 1) {
      const { L, at } = arrPath(a), a0 = a.tan != null ? a.tan : at(0).a, rows = Math.max(1, a.rows | 0);
      for (let r = 0; r < rows; r++) {
        for (const s of arrPathStations(a, L)) {
          const q = at(Math.min(s, L)), nrm = P(-Math.sin(q.a), Math.cos(q.a)), p = G.add(q.p, G.mul(nrm, r * (a.dr || 0)));
          let m = G.mTranslate(p.x - a.bx, p.y - a.by);
          if (a.align !== false) m = mmul(G.mRotate(p, q.a - a0), m);
          out.push(m);
        }
      }
    }
    return out.length ? out : [[1, 0, 0, 1, 0, 0]];
  }
  /* levels of an array: copies of the whole array stacked along the normal of its plane (world Z for a
     drawing on the XY plane), arr.levels of them arr.dz apart. One plane per level, null = no offset. */
  function arrLevelPlanes(e) {
    const a = e.arr, L = a ? Math.max(1, a.levels | 0) : 1, dz = (a && a.dz) || 0;
    // an insert's elevation (z, e.g. read from DXF) lifts it like a plane at that height
    const pl = hasPlane(e) ? e.plane : e.z ? { o: { x: 0, y: 0, z: e.z }, x: { x: 1, y: 0, z: 0 }, y: { x: 0, y: 1, z: 0 } } : null;
    if (L < 2 || !dz) return [pl];
    const X = pl ? pl.x : { x: 1, y: 0, z: 0 }, Y = pl ? pl.y : { x: 0, y: 1, z: 0 }, O = pl ? pl.o : { x: 0, y: 0, z: 0 };
    const n = { x: (X.y || 0) * (Y.z || 0) - (X.z || 0) * (Y.y || 0), y: (X.z || 0) * (Y.x || 0) - (X.x || 0) * (Y.z || 0), z: (X.x || 0) * (Y.y || 0) - (X.y || 0) * (Y.x || 0) };
    const out = [];
    for (let l = 0; l < L; l++) out.push(!l ? pl : { o: { x: O.x + n.x * l * dz, y: O.y + n.y * l * dz, z: (O.z || 0) + n.z * l * dz }, x: X, y: Y });
    return out;
  }
  /* array inserts become one plain insert per item (for DXF/DWG); levels get their elevation (z) */
  function flattenArr(doc) {
    const blocks = doc.blocks || {};
    const fixList = (list) => list.flatMap((e) => {
      if (e.type !== 'insert' || !e.arr || !blocks[e.name] || (e.arr.mi && !((e.arr.levels | 0) > 1))) return [e];      // (mi: came as one reference in columns and rows, and goes back as one)
      const base = blocks[e.name].base || P(0, 0), m = insertMatrix(e, base);
      const L = Math.max(1, e.arr.levels | 0), dz = e.arr.dz || 0;
      return arrMatrices(e.arr).flatMap((Mi) => {
        const M = mmul(m, Mi), sx = Math.hypot(M[0], M[1]), rot = Math.atan2(M[1], M[0]), sy = (M[0] * M[3] - M[1] * M[2]) / (sx || 1), q = G.ap(M, base);
        const { arr, id, ...rest } = e;
        const one = { ...rest, x: q.x, y: q.y, rot, sx, sy };
        if (L < 2 || !dz) return [one];
        return Array.from({ length: L }, (_, l) => (l ? { ...one, z: (e.z || 0) + l * dz } : one));
      });
    });
    return { ...doc, entities: fixList(doc.entities), layouts: (doc.layouts || []).map((L) => ({ ...L, ents: fixList(L.ents) })),
      blocks: Object.fromEntries(Object.entries(blocks).map(([n, b]) => [n, { ...b, ents: fixList(b.ents) }])) };
  }
  /* array grips (like the CAD standard): rectangular: column / row spacing at the second item, count at the
     last column / row, both counts at the far corner; polar: angle between at the second item, fill angle at
     the last item, row spacing on the second row; path: item spacing at the second item, item count at the
     last item, row spacing on the second row. (The insertion point grip moves the whole array.) */
  function arrGrips(e, tr) {
    const def = blockSource()[e.name], a = e.arr;
    if (!def || !a) return;
    const base = def.base || P(0, 0), m = insertMatrix(e, base), inv = invAff(m);
    const g = (dx, dy) => G.ap(m, P(base.x + dx, base.y + dy));
    const loc = (p) => { const q = G.ap(inv, p); return P(q.x - base.x, q.y - base.y); };
    const W = (p) => G.ap(m, p), B = (p) => G.ap(inv, p);
    if (a.kind === 'rect') {
      if (a.cols > 1) {
        let q = g(a.dx, 0); tr(q.x, q.y, (t, p) => { const l = loc(p); if (Math.abs(l.x) > 1e-9) t.arr = { ...a, dx: l.x }; });
        q = g(a.dx * (a.cols - 1), 0); tr(q.x, q.y, (t, p) => { const l = loc(p); t.arr = { ...a, cols: Math.max(1, Math.round(l.x / a.dx) + 1) }; });
      }
      if (a.rows > 1) {
        let q = g(0, a.dy); tr(q.x, q.y, (t, p) => { const l = loc(p); if (Math.abs(l.y) > 1e-9) t.arr = { ...a, dy: l.y }; });
        q = g(0, a.dy * (a.rows - 1)); tr(q.x, q.y, (t, p) => { const l = loc(p); t.arr = { ...a, rows: Math.max(1, Math.round(l.y / a.dy) + 1) }; });
      }
      if (a.cols > 1 && a.rows > 1) {
        const q = g(a.dx * (a.cols - 1), a.dy * (a.rows - 1));
        tr(q.x, q.y, (t, p) => { const l = loc(p); t.arr = { ...a, cols: Math.max(1, Math.round(l.x / a.dx) + 1), rows: Math.max(1, Math.round(l.y / a.dy) + 1) }; });
      }
    } else if (a.kind === 'polar') {
      const c = P(a.cx, a.cy), b0 = P(a.bx, a.by), n = Math.max(1, a.n | 0), full = Math.abs(Math.abs(a.fill) - 360) < 1e-9;
      const step = full || n < 2 ? a.fill / n : a.fill / (n - 1), ang = (p) => G.deg(G.angle(c, B(p)) - G.angle(c, b0));
      const norm180 = (d) => { d %= 360; if (d > 180) d -= 360; if (d < -180) d += 360; return d; };
      if (n > 1) {
        let q = W(G.add(c, G.rot(G.sub(b0, c), G.rad(step))));
        tr(q.x, q.y, (t, p) => { const d = norm180(ang(p)); if (Math.abs(d) < 1e-6) return; let f = d * (full ? n : n - 1); if (Math.abs(f) >= 360 - 1e-6) f = Math.sign(f) * 360; t.arr = { ...a, fill: f }; });
        if (!full) {
          q = W(G.add(c, G.rot(G.sub(b0, c), G.rad(a.fill))));
          tr(q.x, q.y, (t, p) => { let d = ang(p); d = ((d % 360) + 360) % 360; if (a.fill < 0) d -= 360; if (Math.abs(d) < 1e-6) return; t.arr = { ...a, fill: d }; });
        }
      }
      const u = G.norm(G.sub(b0, c)), rows = Math.max(1, a.rows | 0);
      if (u.x || u.y) {
        const q = W(G.add(b0, G.mul(u, rows > 1 ? (a.dr || 0) : G.dist(c, b0) * 0.5)));
        tr(q.x, q.y, (t, p) => { const d = G.dot(G.sub(B(p), b0), u); if (Math.abs(d) < 1e-9) return; t.arr = rows > 1 ? { ...a, dr: d } : { ...a, rows: 2, dr: d }; });
      }
    } else if (a.kind === 'path' && a.pts && a.pts.length > 1) {
      const P_ = arrPath(a), st = arrPathStations(a, P_.L);
      const itemPt = (s) => P_.at(Math.min(s, P_.L)).p;   // the grip sits on the path
      if (st.length > 1) {
        let q = W(itemPt(st[1]));
        tr(q.x, q.y, (t, p) => { const s = P_.near(B(p)); if (s < 1e-9) return; t.arr = a.method === 'measure' ? { ...a, ds: s } : { ...a, method: 'measure', ds: s }; });
        q = W(itemPt(st[st.length - 1]));
        tr(q.x, q.y, (t, p) => { const s = P_.near(B(p)); const n = a.method === 'measure' && a.ds > 0 ? Math.max(1, Math.floor(s / a.ds + 1e-9) + 1) : Math.max(2, Math.round((a.n | 0) * s / (st[st.length - 1] || 1))); t.arr = { ...a, n }; });
      }
      const q0 = P_.at(0), nrm = P(-Math.sin(q0.a), Math.cos(q0.a)), rows = Math.max(1, a.rows | 0);
      const rg = W(G.add(q0.p, G.mul(nrm, rows > 1 ? (a.dr || 0) : Math.max(P_.L * 0.1, 1e-6))));
      tr(rg.x, rg.y, (t, p) => { const d = G.dot(G.sub(B(p), q0.p), nrm); if (Math.abs(d) < 1e-9) return; t.arr = rows > 1 ? { ...a, dr: d } : { ...a, rows: 2, dr: d }; });
    }
  }
  /* anonymous blocks for DXF/DWG: names starting with '*' must be AutoCAD anonymous types (*U, *D, *X, *T, *E);
   * others (e.g. Cadora's *A arrays) are renamed *U<n>; references are updated */
  function safeBlockNames(doc) {
    const blocks = doc.blocks || {}, names = Object.keys(blocks), used = new Set(names.map((n) => n.toUpperCase())), ren = {};
    let k = 1;
    for (const n of names) {
      if (!n.startsWith('*') || /^\*[UDXTE]\d+$/i.test(n) || /^\*(model|paper)_space/i.test(n)) continue;
      let nn; do { nn = `*U${k++}`; } while (used.has(nn.toUpperCase()));
      used.add(nn.toUpperCase()); ren[n] = nn;
    }
    if (!Object.keys(ren).length) return doc;
    const fix = (e) => (e.type === 'insert' && ren[e.name] ? { ...e, name: ren[e.name] } : e);
    const out = { ...doc, entities: doc.entities.map(fix), layouts: (doc.layouts || []).map((L) => ({ ...L, ents: (L.ents || []).map(fix) })), blocks: {} };
    for (const [n, b] of Object.entries(blocks)) out.blocks[ren[n] || n] = { ...b, ents: (b.ents || []).map(fix) };
    return out;
  }
  /* The attributes of one block reference, in block coordinates. An attribute keeps its own place,
   * size and visibility when the reference carries them (e.attribGeo, set by a DXF/DWG import where
   * AutoCAD moved it); otherwise it sits where its ATTDEF is. Attributes without an ATTDEF are kept too. */
  function attribItems(e, def) {
    const out = [], seen = new Set(), geo = e.attribGeo || {};
    const val = (tag, d) => (e.attribs && e.attribs[tag] != null ? String(e.attribs[tag]) : (d || ''));
    for (const a of (def && def.ents) || []) {
      if (a.type !== 'attdef' || seen.has(a.tag)) continue;
      seen.add(a.tag);
      const g = geo[a.tag];
      out.push({ tag: a.tag, value: val(a.tag, a.def), attdef: a, inv: g ? !!g.inv : !!a.invisible,
        x: g ? g.x : a.x, y: g ? g.y : a.y, h: g ? g.h : a.h, rot: g ? g.rot || 0 : a.rot || 0, align: (g ? g.align : a.align) || 'left',
        style: g && g.style ? g.style : a.style, wf: g && g.wf != null ? g.wf : a.wf, layer: g && g.layer ? g.layer : a.layer, color: g && g.color != null ? g.color : a.color });
    }
    for (const [tag, g] of Object.entries(geo)) {
      if (seen.has(tag) || !g) continue;
      seen.add(tag);
      out.push({ tag, value: val(tag, ''), attdef: null, inv: !!g.inv, x: g.x, y: g.y, h: g.h, rot: g.rot || 0, align: g.align || 'left', style: g.style, wf: g.wf, layer: g.layer, color: g.color });
    }
    return out;
  }
  function attribText(a) {
    const t = { type: 'text', x: a.x, y: a.y, h: a.h, rot: a.rot || 0, text: a.value, align: a.align || 'left', style: a.style, layer: a.layer, color: a.color };
    if (a.wf != null) t.wf = a.wf;
    return t;
  }
  /* an object of a block that lies at a height or on a plane of its own, placed with the reference (m) whose heights are scaled by zs */
  function kidInSpace(k, m, zs) {
    if (k.type === 'solid' || k.type === 'helix') return transform(k, m);
    if (k.type === 'poly3d') { const t = transform(k, m); if (zs !== 1) t.pts = t.pts.map((p) => ({ ...p, z: (p.z || 0) * zs })); return t; }
    if (!hasPlane(k)) { const t = transform(k, m); if (k.z) t.z = k.z * zs; return t; }
    const l = levelOf(k), flat = { ...k, plane: undefined };
    if (l) { const t = transform(l.m ? transform(flat, l.m) : flat, m); t.plane = levelPlane(l.z * zs); return t; }
    /* on a slanting or upright plane: where its axes go, and how the object is stretched on the plane they span then */
    const go = (v, at) => ({ x: m[0] * v.x + m[2] * v.y + (at ? m[4] : 0), y: m[1] * v.x + m[3] * v.y + (at ? m[5] : 0), z: (v.z || 0) * zs }), dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
    const X = go(k.plane.x), Y = go(k.plane.y), lx = Math.sqrt(dot(X, X)), x = { x: X.x / lx, y: X.y / lx, z: X.z / lx }, yx = dot(Y, x), v = { x: Y.x - x.x * yx, y: Y.y - x.y * yx, z: Y.z - x.z * yx }, ly = Math.sqrt(dot(v, v));
    if (!(lx > 1e-12) || !(ly > 1e-12)) return transformInPlane(k, m);
    const same = Math.abs(lx - 1) < 1e-12 && Math.abs(ly - 1) < 1e-12 && Math.abs(yx) < 1e-12, t = same ? { ...flat } : transform(flat, [lx, 0, yx, ly, 0, 0]);
    t.plane = { o: go(k.plane.o, true), x, y: { x: v.x / ly, y: v.y / ly, z: v.z / ly } }; return t;
  }
  /* the contents of a block reference in space: on a slanting or upright reference every object gets the plane it then lies on */
  const placedCache = new WeakMap();
  function placedKids(e) {
    const kids = children(e); if (!hasPlane(e) || isRaised(e)) return kids;
    const c = placedCache.get(kids); if (c && c.plane === e.plane) return c.list;
    const list = kids.map((k) => {
      if (k.type === 'solid' || k.type === 'helix') return k;
      if (k.type === 'poly3d') return { ...k, pts: k.pts.map((p) => spaceOf(e.plane, p)) };
      const t = { ...k, plane: planeIn(e.plane, k) }; delete t.z; return t;
    });
    placedCache.set(kids, { plane: e.plane, list }); return list;
  }
  /* Files can hold blocks that contain themselves (no program can draw that) and blocks nested so that a reference stands for more
     objects than any computer holds. The first lose the reference that closes the ring; the second are kept, but shown as a point.
     Returns the names of both. */
  const HEAVY = 3e6; let heavyDefs = new WeakSet();
  function guardBlocks(blocks) {
    const state = new Map(), loops = [], heavy = [];      // name -> 'open' while it is being counted, then its number of objects
    const count = (name) => {
      const def = Object.hasOwn(blocks, name) ? blocks[name] : null; if (!def || !Array.isArray(def.ents)) return 0; if (state.has(name)) return state.get(name); state.set(name, 'open'); let n = 0, bad = null;
      for (const k of def.ents) {
        if (!k || k.type !== 'insert') { n++; continue; } const c = count(k.name); if (c === 'open') { (bad = bad || new Set()).add(k); continue; }
        const a = k.arr; n += c * (a ? Math.max(1, (a.cols | 0) || 1) * Math.max(1, (a.rows | 0) || 1) * Math.max(1, (a.levels | 0) || 1) : 1);
      }
      if (bad) { def.ents = def.ents.filter((k) => !bad.has(k)); loops.push(name); }
      if (n > HEAVY) { heavyDefs.add(def); heavy.push(name); } state.set(name, n); return n;
    };
    for (const n of Object.keys(blocks)) count(n);
    return { loops, heavy };
  }
  function children(e) {
    const blocks = blockSource();
    const def = blocks[e.name];
    if (!def || depth > 8) return [];
    if (heavyDefs.has(def)) return [{ type: 'point', x: e.x, y: e.y, layer: e.layer, ...(e.z ? { z: e.z } : {}) }];
    const attDisp = (typeof window !== 'undefined' && window.WebCAD && window.WebCAD.S && window.WebCAD.S.attDisp) || 'Normal';
    const c = kidCache.get(e);
    if (c && c.blocks === blocks && c.attDisp === attDisp) return c.kids;
    depth++;
    const m0 = insertMatrix(e, def.base || P(0, 0)), zs = e.sz != null ? e.sz : Math.abs(e.sy == null ? 1 : e.sy);
    const kids = [];
    const showAtt = (a) => attDisp !== 'OFF' && (attDisp === 'ON' || !a.inv) && !!a.value;
    try {
      const atts = attribItems(e, def), byTag = new Map(atts.map((a) => [a.tag, a]));
      for (const Mi of (e.arr ? arrMatrices(e.arr) : [null])) {
      const m = Mi ? mmul(m0, Mi) : m0;
      const put = (k) => {
        const t = hasPlane(k) || k.z || k.type === 'poly3d' ? kidInSpace(k, m, zs) : transform(k, m);
        if (!t.layer || t.layer === '0') t.layer = e.layer;
        if (t.color === 0) {
          if (e.trueColor != null) t.trueColor = e.trueColor;
          else delete t.trueColor;
          if (e.color != null && e.color !== 0) t.color = e.color;
          else delete t.color;
        }
        if (t.lt === 'BYBLOCK') {
          if (e.lt && e.lt !== 'BYBLOCK') t.lt = e.lt;
          else delete t.lt;
        }
        if (e.ltScale != null && e.ltScale > 0 && e.ltScale !== 1) t.ltScale = (t.ltScale > 0 ? t.ltScale : 1) * e.ltScale;
        kids.push(t);
      };
      const done = new Set();
      for (const k0 of (def.dyn ? dynEnts(def, e.dynv) : def.ents)) {
        let k = k0;
        if (k._hidden) continue;      // hidden by the program that made the block
        if (k.type === 'attdef') {
          const a = byTag.get(k.tag);
          if (!a || done.has(k.tag)) continue;
          done.add(k.tag);
          if (!showAtt(a)) continue;
          // own placement from the file, else the (possibly dynamic-block adjusted) ATTDEF
          k = e.attribGeo && e.attribGeo[k.tag] ? attribText(a) : attribText({ ...a, x: k0.x, y: k0.y, h: k0.h, rot: k0.rot || 0, align: k0.align || 'left', style: k0.style, wf: k0.wf, layer: k0.layer, color: k0.color });
        }
        put(k);
      }
      for (const a of atts) if (!a.attdef && showAtt(a)) put(attribText(a));   // attributes the block no longer defines
      // objects kept verbatim from DXF/DWG inside the block (tables, wipeouts, multileaders ...) are drawn too
      if (def.raw && def.raw.length && typeof window !== 'undefined' && window.DxfProxy) for (const k of window.DxfProxy.ents(def.raw, { blocks })) put(k);
      }
    } finally { depth--; }
    kidCache.set(e, { blocks, attDisp, kids });
    return kids;
  }
  /* The drawn leaves of an entity, the way the 2D view draws it: a block reference is replaced by its contents (nested blocks too, each
     with the colour, layer and linetype it ends up with), an unedited imported dimension by its original picture. Anything else is
     its own single leaf. The 3D view uses this so a drawing looks the same there as in 2D. */
  function leaves(e, out = [], depth = 0) {
    const hidden = (k) => { try { const W = typeof window !== 'undefined' && window.WebCAD; const l = W && W.layerOf ? W.layerOf(k.layer) : null; return !!(l && l.visible === false); } catch (x) { return false; } };
    if (e.type === 'dim' && e._pic && depth < 6) {
      const pic = dimPicture(e);
      if (pic) { leaves(pic, out, depth + 1); return out; }
    }
    if (e.type === 'insert' && depth < 6 && !e.z && !(e.arr && (e.arr.levels | 0) > 1) && !e.plane) {
      for (const k of children(e)) { if (hidden(k)) continue; leaves(k, out, depth + 1); }
      return out;
    }
    out.push(e);
    return out;
  }
  function usesBlock(e, name, seen = new Set()) {
    if (e.type !== 'insert') return false;
    if (e.name === name) return true;
    if (seen.has(e.name)) return false;
    seen.add(e.name);
    const def = blockSource()[e.name];
    return !!def && def.ents.some((k) => usesBlock(k, name, seen));
  }

  /* ================= Primitives ================= */
  function ellPt(e, t) {
    const x = e.ra * Math.cos(t), y = e.rb * Math.sin(t), co = Math.cos(e.rot || 0), si = Math.sin(e.rot || 0);
    return P(e.cx + x * co - y * si, e.cy + x * si + y * co);
  }
  function ellipseSpan(e) { return G.normAng(e.a2 - e.a1) || G.TAU; }
  function ellipsePts(e, n) {
    const out = [];
    const open = e.a1 != null, span = open ? ellipseSpan(e) : G.TAU;
    for (let i = 0; i < n + (open ? 1 : 0); i++) out.push(ellPt(e, (e.a1 || 0) + i * span / n));
    return out;
  }
  /* an open elliptical arc as a polyline, for commands that cut or join pieces; everything else stays as it is */
  function openCurve(e) {
    if (!e || e.type !== 'ellipse' || e.a1 == null) return e;
    const { cx, cy, ra, rb, rot, a1, a2, ...rest } = e;
    return { ...rest, type: 'pline', closed: false, pts: ellipsePts(e, Math.max(8, Math.ceil(ellipseSpan(e) / G.TAU * 96))) };
  }
  /* POINT display (DDPTYPE): mode 0 dot, 2 plus, 3 cross, 32 circle, 34 circle+plus, 35 circle+cross; size in drawing units */
  const XL = 1e6;
  function pointStyle() { const S = window.WebCAD && window.WebCAD.S; return { m: S && S.pdmode != null ? S.pdmode : 3, s: S && S.pdsize > 0 ? S.pdsize : 2 }; }
  function pointPrims(e) {
    const { m, s } = pointStyle(), h = s / 2, c = P(e.x, e.y), out = [];
    const base = m % 32;
    if (base === 0) out.push({ k: 'circ', c, r: s * 0.01, px: 1.1 });   // a dot stays a dot of the same size on screen when zoomed in
    if (base === 2) out.push({ k: 'seg', a: P(e.x - h, e.y), b: P(e.x + h, e.y) }, { k: 'seg', a: P(e.x, e.y - h), b: P(e.x, e.y + h) });
    if (base === 3) out.push({ k: 'seg', a: P(e.x - h, e.y - h), b: P(e.x + h, e.y + h) }, { k: 'seg', a: P(e.x - h, e.y + h), b: P(e.x + h, e.y - h) });
    if (m >= 32) out.push({ k: 'circ', c, r: h });
    if (!out.length) out.push({ k: 'circ', c, r: s * 0.01, px: 1.1 });
    return out;
  }
  /* AutoCAD text control codes: %%c Ø, %%d °, %%p ±, %%% %, %%nnn character nnn; %%u / %%o / %%k (lines under, over and through the letters) are dropped */
  const CTRL = { c: 'Ø', d: '°', p: '±', u: '', o: '', k: '', '%': '%' };
  const ctrlCodes = (s) => (s.indexOf('%%') < 0 ? s : s.replace(/%%(\d{3}|[cdpuok%])/gi, (m, k) => (/\d/.test(k) ? String.fromCharCode(+k) : CTRL[k.toLowerCase()])));
  /* ---- annotative objects: sizes are paper sizes, shown multiplied by the annotation factor
   * (drawing units per paper unit: the annotation scale in model space, 1 / scale inside a layout viewport) ---- */
  let annoF = 1;
  const ANNO_TYPES = new Set(['text', 'mtext', 'dim', 'leader', 'hatch', 'attdef']);
  function isAnno(e) {
    if (!e || !ANNO_TYPES.has(e.type)) return false;
    if (e.anno != null) return !!e.anno;
    const src = styleSource();
    if (e.type === 'leader' && e.mlstyle) { const ms = mleaderStyleOf(e); return !!(ms && ms.anno); }
    if (e.type === 'dim' || e.type === 'leader') { const st = (src.dimStyles || {})[e.dimstyle]; return !!(st && st.anno); }
    if (e.type === 'text' || e.type === 'mtext') { const st = (src.textStyles || {})[e.style]; return !!(st && st.anno); }
    return false;
  }
  function annoClone(e, f) {
    switch (e.type) {
      case 'text': case 'attdef': return { ...e, h: (e.h || 2.5) * f };
      case 'mtext': return { ...e, h: (e.h || 2.5) * f, w: e.w ? e.w * f : e.w, ...(typeof MText !== 'undefined' && e.text ? { text: MText.scaleCodes(e.text, f) } : {}) };
      case 'hatch': return { ...e, scale: (e.scale || 1) * f };
      default: return { ...e, _af: f, h: e.h ? e.h * f : e.h };
    }
  }
  const setAnnoFactor = (f) => { annoF = f > 0 && isFinite(f) ? f : 1; };
  const annoFactor = () => annoF;
  /* copy of a drawing with annotative objects at their real size for one scale (model space) and 1:1 (layouts), for DXF/DWG */
  function bakeAnno(doc, f) {
    f = f > 0 ? f : 1;
    const ds = { ...(doc.dimStyles || {}) }, saved = annoF;
    const derived = (name) => {
      const st = ds[name] || ds.Standard || DEFAULT_DIM_STYLES().Standard;
      const nm = `${name || 'Standard'}$A${+f.toFixed(6)}`;
      if (!ds[nm]) { const { anno, ...rest } = st; ds[nm] = { ...rest, scale: (st.scale || 1) * f }; }
      return nm;
    };
    const fix = (e, k) => {
      if (!isAnno(e)) return e;
      if (e.type === 'dim' || e.type === 'leader') return k === 1 ? { ...e, anno: false } : { ...e, anno: false, dimstyle: derived(e.dimstyle), h: e.h ? e.h * k : e.h };
      return { ...annoClone(e, k), anno: false };
    };
    try {
      const out = { ...doc, entities: doc.entities.map((e) => fix(e, f)), layouts: (doc.layouts || []).map((L) => ({ ...L, ents: L.ents.map((e) => fix(e, 1)) })) };
      out.dimStyles = ds;
      return out;
    } finally { annoF = saved; }
  }
  const badObjs = new WeakSet();
  function prims(e) {
    if (annoF !== 1 && isAnno(e)) e = annoClone(e, annoF);
    let out;
    /* a damaged object (from a hand-edited or broken file) draws nothing; it must not stop the whole drawing */
    try { out = primsRaw(e); } catch (err) { if (!badObjs.has(e)) { badObjs.add(e); if (typeof console !== 'undefined') console.warn('Cadora: skipped a damaged ' + (e && e.type) + ' object: ' + err.message); } return []; }
    for (const pr of out) if (pr.k === 'text' && typeof pr.s === 'string' && pr.s.indexOf('%%') >= 0) pr.s = ctrlCodes(pr.s);
    return out;
  }
  /* ---- GD&T: geometric-tolerance feature control frames (gdtol) and datum feature symbols (datum) ----
     Local frame coordinates: entity (x,y) is the left-middle of the frame, +X along the frame, rotated by e.rot. */
  const GDT_SYMBOLS = ['Position', 'Flatness', 'Straightness', 'Circularity', 'Cylindricity', 'Profile', 'Parallelism', 'Perpendicularity', 'Angularity', 'Concentricity', 'Coaxiality', 'Symmetry', 'Runout', 'TotalRunout'];
  function gdtSymbolPrims(name, c, s, rot) {
    const k = s * 0.32, out = [];
    const cs = Math.cos(rot || 0), sn = Math.sin(rot || 0);
    const R = (dx, dy) => P(c.x + dx * cs - dy * sn, c.y + dx * sn + dy * cs);
    const L = (a, b) => out.push({ k: 'seg', a: R(a[0] * k, a[1] * k), b: R(b[0] * k, b[1] * k) });
    const C = (r) => out.push({ k: 'circ', c: P(c.x, c.y), r: r * k });
    switch (name) {
      case 'Position': C(0.7); L([-1, 0], [1, 0]); L([0, -1], [0, 1]); break;
      case 'Flatness': L([-0.9, -0.5], [0.5, -0.5]); L([0.5, -0.5], [0.9, 0.5]); L([0.9, 0.5], [-0.5, 0.5]); L([-0.5, 0.5], [-0.9, -0.5]); break;
      case 'Straightness': L([-1, 0], [1, 0]); break;
      case 'Circularity': C(0.8); break;
      case 'Cylindricity': C(0.55); L([-0.3, -0.85], [-0.9, 0.85]); L([0.9, -0.85], [0.3, 0.85]); break;
      case 'Perpendicularity': L([-0.9, -0.8], [0.9, -0.8]); L([0, -0.8], [0, 0.9]); break;
      case 'Parallelism': L([-0.8, -0.8], [-0.1, 0.8]); L([0.1, -0.8], [0.8, 0.8]); break;
      case 'Concentricity': case 'Coaxiality': C(0.85); C(0.45); break;
      case 'Angularity': L([-0.9, -0.8], [0.9, -0.8]); L([-0.9, -0.8], [0.7, 0.8]); break;
      case 'Symmetry': L([-0.9, 0], [0.9, 0]); L([-0.55, 0.55], [0.55, 0.55]); L([-0.55, -0.55], [0.55, -0.55]); break;
      case 'Runout': case 'TotalRunout': L([-0.7, -0.8], [0.5, 0.6]); L([0.5, 0.6], [0.15, 0.5]); L([0.5, 0.6], [0.45, 0.25]); if (name === 'TotalRunout') { L([-0.7, -0.8], [0.2, -0.35]); L([0.2, -0.35], [0.45, 0.25]); } break;
      case 'Profile': { const ac = R(0, -0.4 * k); out.push({ k: 'arc', c: ac, r: 0.9 * k, a1: rot || 0, a2: (rot || 0) + Math.PI }); L([-0.9, -0.4], [0.9, -0.4]); break; }
      default: break;
    }
    return out;
  }
  const MAT_SYM = { M: 'Ⓜ', L: 'Ⓛ', R: 'Ⓡ' };
  function gdtolText(e) {
    return (e.dia ? 'Ø' : '') + (e.tol == null ? '' : String(e.tol)) + (e.mat && MAT_SYM[e.mat] ? ' ' + MAT_SYM[e.mat] : '');
  }
  /* Unicode GD&T characteristic characters (as read from AutoCAD's gdt font codes) -> symbol drawings */
  const GDT_CHAR = { '\u2220': 'Angularity', '\u27c2': 'Perpendicularity', '\u23e5': 'Flatness', '\u2313': 'Profile', '\u25cb': 'Circularity', '\u2225': 'Parallelism', '\u232d': 'Cylindricity', '\u2197': 'Runout', '\u232f': 'Symmetry', '\u2316': 'Position', '\u2312': 'Profile', '\u25ce': 'Concentricity', '\u2330': 'TotalRunout', '\u23e4': 'Straightness' };
  /* A feature control frame read from AutoCAD (e.rows: cells per row, empty cells not drawn).
     (x,y) is the left-middle of the first row; each further row sits one frame height lower. */
  function gdtolRowsPrims(e) {
    const h = e.h || 5, rot = e.rot || 0, o = P(e.x || 0, e.y || 0);
    const cs = Math.cos(rot), sn = Math.sin(rot);
    const R = (dx, dy) => P(o.x + dx * cs - dy * sn, o.y + dx * sn + dy * cs);
    const th = h * 0.5, st = tstyle(e.style), shx = resolveShx(null, st), out = [];
    (e.rows || []).forEach((cells, ri) => {
      const yc = -ri * h, y0 = yc - h / 2, y1 = yc + h / 2;
      let x = 0;
      for (const raw of cells || []) {
        const s = String(raw == null ? '' : raw).trim();
        if (!s) continue;
        const sym = GDT_CHAR[s];
        const w = sym ? h : Math.max(h, measure(s, th, st.font, st.width || 1, false, false, shx) + h * 0.6);
        const c = [R(x, y0), R(x + w, y0), R(x + w, y1), R(x, y1)];
        for (let i = 0; i < 4; i++) out.push({ k: 'seg', a: c[i], b: c[(i + 1) % 4] });
        if (sym) out.push(...gdtSymbolPrims(sym, R(x + w / 2, yc), h, rot));
        else out.push({ k: 'text', p: R(x + w / 2, yc - th * 0.5), h: th, rot, s, align: 'center', font: st.font, wf: st.width || 1, ...(shx ? { shx } : {}) });
        x += w;
      }
    });
    return out;
  }
  function gdtolPrims(e) {
    if (Array.isArray(e.rows)) return gdtolRowsPrims(e);
    const h = e.h || 5, rot = e.rot || 0, o = P(e.x || 0, e.y || 0);
    const cs = Math.cos(rot), sn = Math.sin(rot);
    const R = (dx, dy) => P(o.x + dx * cs - dy * sn, o.y + dx * sn + dy * cs);
    const th = h * 0.55;
    const st = tstyle(e.style), shx = resolveShx(null, st);
    const tolTxt = gdtolText(e);
    const datums = (e.datums || []).filter((d) => d != null && String(d).trim() !== '').map((d) => String(d).trim()).slice(0, 3);
    const tolW = Math.max(h * 1.3, measure(tolTxt, th, st.font, st.width || 1, false, false, shx) + h * 0.7);
    const cells = [h, tolW, ...datums.map((d) => Math.max(h, measure(d, th, st.font, st.width || 1, false, false, shx) + h * 0.6))];
    const out = [];
    let x = 0; const y0 = -h / 2, y1 = h / 2, total = cells.reduce((a, b) => a + b, 0);
    const corners = [R(0, y0), R(total, y0), R(total, y1), R(0, y1)];
    for (let i = 0; i < 4; i++) out.push({ k: 'seg', a: corners[i], b: corners[(i + 1) % 4] });
    cells.forEach((w, i) => {
      if (i) out.push({ k: 'seg', a: R(x, y0), b: R(x, y1) });
      const cxc = x + w / 2;
      if (i === 0) out.push(...gdtSymbolPrims(e.sym || 'Position', R(cxc, 0), h, rot));
      else {
        const txt = i === 1 ? tolTxt : datums[i - 2];
        out.push({ k: 'text', p: R(cxc, -th * 0.5), h: th, rot, s: txt, align: 'center', font: st.font, wf: st.width || 1, ...(shx ? { shx } : {}) });
      }
      x += w;
    });
    if (e.leader && typeof e.leader.x === 'number') {
      const lp = P(e.leader.x, e.leader.y), fp = (lp.x - o.x) * cs + (lp.y - o.y) * sn > total ? R(total, 0) : R(0, 0);      // from the end that is nearer
      const m = e.landing > 0 ? R((lp.x - o.x) * cs + (lp.y - o.y) * sn > total ? total + e.landing * h : -e.landing * h, 0) : null;      // a short level piece first
      if (m) out.push({ k: 'seg', a: fp, b: m }); out.push({ k: 'seg', a: m || fp, b: lp }); if (m) { out.push(...arrowShape(lp, G.norm(G.sub(m, lp)), h * 0.4, 'closed')); return out; }
      out.push(...arrowShape(lp, G.norm(G.sub(fp, lp)), h * 0.4, 'closed'));
    }
    return out;
  }
  function datumPrims(e) {
    const h = e.h || 5, rot = e.rot || 0, o = P(e.x || 0, e.y || 0);
    const cs = Math.cos(rot), sn = Math.sin(rot);
    const R = (dx, dy) => P(o.x + dx * cs - dy * sn, o.y + dx * sn + dy * cs);
    const st = tstyle(e.style), shx = resolveShx(null, st);
    const bx = h * 0.9, gap = h * 0.25;
    const out = [{ k: 'tri', pts: [R(bx, 0), R(0, -h / 2), R(0, h / 2)] }];      // the triangle stands with its base on the feature
    out.push({ k: 'seg', a: R(bx, 0), b: R(bx + gap, 0) });
    const x0 = bx + gap, x1 = x0 + h;
    const bc = [R(x0, -h / 2), R(x1, -h / 2), R(x1, h / 2), R(x0, h / 2)];
    for (let i = 0; i < 4; i++) out.push({ k: 'seg', a: bc[i], b: bc[(i + 1) % 4] });
    const up = rot - Math.round(rot / (Math.PI / 2)) * Math.PI / 2, m = R(x0 + h / 2, 0);      // the letter stays upright
    out.push({ k: 'text', p: P(m.x + Math.sin(up) * h * 0.275, m.y - Math.cos(up) * h * 0.275), h: h * 0.55, rot: up, s: String(e.letter || 'A'), align: 'center', font: st.font, wf: st.width || 1, ...(shx ? { shx } : {}) });
    if (e.leader && typeof e.leader.x === 'number') {
      const ap = R(0, 0), lp = P(e.leader.x, e.leader.y);
      out.push({ k: 'seg', a: ap, b: lp });
      out.push(...arrowShape(lp, G.norm(G.sub(ap, lp)), h * 0.4, 'closed'));
    }
    return out;
  }
  /* Block definitions referenced (transitively) by insert entities in the given entity lists. */
  function referencedBlocks(blocks, roots) {
    const used = new Set();
    const visit = (ents) => { for (const e of ents || []) { if (e && e.type === 'insert' && e.name && !used.has(e.name)) { used.add(e.name); const d = (blocks || {})[e.name]; if (d) visit(d.ents); } } };
    for (const r of roots || []) visit(Array.isArray(r) ? r : [r]);
    return used;
  }
  function collectBlockDefs(blocks, roots) {
    const out = {};
    for (const n of referencedBlocks(blocks, roots)) if (blocks && blocks[n]) out[n] = clone(blocks[n]);
    return out;
  }

  /* 3D polyline vertices: stored as {x,y,z}; the 2D view shows x,y, grips keep z. */
  const p3 = (q) => P(q.x || 0, q.y || 0);
  const isNum3 = (q) => q && isFinite(q.x) && isFinite(q.y) && isFinite(q.z || 0);

  function primsRaw(e) {
    switch (e.type) {
      case 'line': return [{ k: 'seg', a: P(e.x1, e.y1), b: P(e.x2, e.y2) }];
      case 'pline': {
        const out = [], p = e.pts, bl = e.bulges || [];
        const seg = (i, j) => {
          const bul = bl[i] || 0;
          if (Math.abs(bul) > 1e-12 && G.dist(p[i], p[j]) > 1e-12) { const a = bulgeArc(p[i], p[j], bul); out.push({ k: 'arc', c: a.c, r: a.r, a1: a.a1, a2: a.a2 }); }
          else out.push({ k: 'seg', a: p[i], b: p[j] });
        };
        for (let i = 0; i < p.length - 1; i++) seg(i, i + 1);
        if (e.closed && p.length > 2) seg(p.length - 1, 0);
        return out;
      }
      case 'spline': {
        const q = splinePts(e), out = [];
        for (let i = 0; i < q.length - 1; i++) out.push({ k: 'seg', a: q[i], b: q[i + 1] });
        if (e.closed && q.length > 2) out.push({ k: 'seg', a: q[q.length - 1], b: q[0] });
        return out;
      }
      case 'attdef': { const st = tstyle(e.style); return richTextPrims(e.tag, P(e.x, e.y), e.h, e.rot || 0, { align: e.align || 'left', font: st.font, shx: resolveShx(null, st), bold: !!st.bold, italic: !!st.italic, wf: e.wf != null ? e.wf : st.width }); }
      case 'table': return tablePrims(e);
      case 'vport': { const c = [P(e.x1, e.y1), P(e.x2, e.y1), P(e.x2, e.y2), P(e.x1, e.y2)]; return c.map((q, i) => ({ k: 'seg', a: q, b: c[(i + 1) % 4] })); }
      case 'solid': return window.Solid3D ? Solid3D.prims2D(e) : [];
      case 'helix': return window.Solid3D ? Solid3D.helixPrims(e) : [];
      case 'image': {
        if (e.clip && !e.clip.off && e.clip.pts && e.clip.pts.length >= 3) {
          return e.clip.pts.map((q, i) => ({ k: 'seg', a: q, b: e.clip.pts[(i + 1) % e.clip.pts.length] }));
        }
        const co = Math.cos(e.rot || 0), si = Math.sin(e.rot || 0);
        const c = [[0, 0], [e.w, 0], [e.w, e.h], [0, e.h]].map(([x, y]) => P(e.x + x * co - y * si, e.y + x * si + y * co));
        return c.map((q, i) => ({ k: 'seg', a: q, b: c[(i + 1) % 4] }));
      }
      case 'circle': return [{ k: 'circ', c: P(e.cx, e.cy), r: e.r }];
      case 'point': return pointPrims(e);
      case 'xline': case 'ray': {   // drawn long enough to cross any view; bbox() keeps them out of zoom extents
        const u = G.norm(P(e.dx, e.dy)), L = XL;
        return [{ k: 'seg', a: e.type === 'ray' ? P(e.x, e.y) : P(e.x - u.x * L, e.y - u.y * L), b: P(e.x + u.x * L, e.y + u.y * L) }];
      }
      case 'wipeout': {
        const out = [{ k: 'fill', loops: [e.pts], mask: true }];
        const S = window.WebCAD && window.WebCAD.S;
        if (!S || S.wipeoutFrame !== false) e.pts.forEach((q, i) => out.push({ k: 'seg', a: q, b: e.pts[(i + 1) % e.pts.length] }));
        return out;
      }
      case 'poly3d': {
        const out = [];
        for (let i = 0; i < e.pts.length - 1; i++) out.push({ k: 'seg', a: p3(e.pts[i]), b: p3(e.pts[i + 1]) });
        if (e.closed && e.pts.length > 2) out.push({ k: 'seg', a: p3(e.pts[e.pts.length - 1]), b: p3(e.pts[0]) });
        return out;
      }
      case 'trace2d': {
        // Filled quad strip: pts[0..3] are the four corners (AutoCAD TRACE = wide line segment / filled polygon).
        const pts = e.pts || [];
        if (pts.length < 3) return [];
        if (pts.length === 4) return [{ k: 'tri', pts: [pts[0], pts[1], pts[2]] }, { k: 'tri', pts: [pts[0], pts[2], pts[3]] }];
        return [{ k: 'fill', loops: [pts] }];
      }
      case 'solid2d': {
        const pts = e.pts || [];
        if (pts.length === 4) return [{ k: 'seg', a: pts[3], b: pts[0] }, { k: 'seg', a: pts[0], b: pts[1] }, { k: 'seg', a: pts[1], b: pts[2] }, { k: 'seg', a: pts[2], b: pts[3] }, { k: 'tri', pts: [pts[0], pts[1], pts[2]] }, { k: 'tri', pts: [pts[0], pts[2], pts[3]] }];
        // a triangle (3 corners): the filled arrowheads of imported dimensions
        if (pts.length === 3) return [{ k: 'seg', a: pts[2], b: pts[0] }, { k: 'seg', a: pts[0], b: pts[1] }, { k: 'seg', a: pts[1], b: pts[2] }, { k: 'tri', pts: [pts[0], pts[1], pts[2]] }];
        return [];
      }
      case 'mline': {
        // Persistent multiline: style elements are offsets; edges are named after the style.
        const pts = e.pts || [], out = [];
        const styles = (styleSource().mlineStyles || {});
        const st = styles[e.style] || styles.STANDARD || { elements: [{ offset: (e.scale || 20) / 2 }, { offset: -(e.scale || 20) / 2 }] };
        const closed = !!e.closed;
        const n = (s) => G.norm(G.sub(s.b, s.a));
        const perpAt = (i) => {
          const a = pts[Math.max(0, Math.min(i - 1, pts.length - 1))], b = pts[Math.max(0, Math.min(i + 1, pts.length - 1))];
          const d = G.sub(b, a); if (G.len(d) < 1e-12) return P(0, 0);
          return G.perp(G.norm(d));
        };
        for (const el of st.elements || []) {
          const off = el.offset != null ? el.offset * (e.scale || 1) : (e.scale || 20) / 2;
          const ep = pts.map((q, i) => { const nrm = perpAt(i); return P(q.x + nrm.x * off, q.y + nrm.y * off); });
          for (let i = 0; i < ep.length - 1; i++) out.push({ k: 'seg', a: ep[i], b: ep[i + 1], layer: e.layer });
          if (closed && ep.length > 2) out.push({ k: 'seg', a: ep[ep.length - 1], b: ep[0], layer: e.layer });
        }
        return out;
      }
      case 'region': return e.loops.flatMap((l) => l.map((q, i) => ({ k: 'seg', a: q, b: l[(i + 1) % l.length] })));
      case 'arc': return [{ k: 'arc', c: P(e.cx, e.cy), r: e.r, a1: e.a1, a2: e.a2 }];
      case 'text': { const st = tstyle(e.style); return richTextPrims(e.field ? fieldText(e) : e.text, P(e.x, e.y), e.h, e.rot || 0, { align: e.align || 'left', font: e.font || st.font, shx: resolveShx(e.font, st), bold: e.bold != null ? !!e.bold : !!st.bold, italic: (e.italic != null ? !!e.italic : !!st.italic) || /^italic/i.test(fontNorm(st.fontFile)), wf: e.wf != null ? e.wf : st.width }); }
      case 'mtext': return mtextPrims(e);
      case 'leader': return leaderPrims(e);
      case 'gdtol': return gdtolPrims(e);
      case 'datum': return datumPrims(e);
      case 'dim': { const pic = dimPicture(e); return pic ? pictureGeometry(pic) : applyDimBreaks(dimPrims(e), e.breaks); }
      case 'ellipse': {
        const pts = ellipsePts(e, 96), out = [];
        for (let i = 0; i < 96; i++) out.push({ k: 'seg', a: pts[i], b: pts[(i + 1) % pts.length] });
        return out;
      }
      case 'hatch': if (e.grad) return [{ k: 'fill', loops: e.loops, grad: e.grad }]; return (e.pattern === 'SOLID' && !e.pat) ? [{ k: 'fill', loops: e.loops }] : hatchSegs(e);
      case 'insert': {
        const out = [];
        for (const k of children(e)) for (const pr of viewPrims(k)) out.push(pr);
        return out;
      }
    }
    return [];
  }

  function textRect(pr) {
    const w = Math.max(measure(pr.s, pr.h, pr.font, pr.wf, !!pr.bold, !!pr.italic, pr.shx), pr.h * 0.3);
    const x0 = pr.align === 'center' ? -w / 2 : pr.align === 'right' ? -w : 0;
    const co = Math.cos(pr.rot), si = Math.sin(pr.rot);
    return [[x0, -0.22 * pr.h], [x0 + w, -0.22 * pr.h], [x0 + w, pr.h], [x0, pr.h]].map(([x, y]) =>
      P(pr.p.x + x * co - y * si, pr.p.y + x * si + y * co));
  }
  function arcPts(c, r, a1, span, n) {
    const out = [];
    for (let i = 0; i <= n; i++) out.push(G.polar(c, a1 + span * i / n, r));
    return out;
  }
  /* list of polylines for a primitive */
  function tessAll(pr) {
    switch (pr.k) {
      case 'seg': return [[pr.a, pr.b]];
      case 'circ': return [arcPts(pr.c, pr.r, 0, G.TAU, 72)];
      case 'arc': { const s = G.arcSpan(pr.a1, pr.a2); return [arcPts(pr.c, pr.r, pr.a1, s, Math.max(8, Math.ceil(s / G.TAU * 72)))]; }
      case 'text': { const r = textRect(pr); return [[...r, r[0]]]; }
      case 'tri': return [[...pr.pts, pr.pts[0]]];
      case 'fill': return pr.loops.map((l) => [...l, l[0]]);
    }
    return [];
  }
  const tess = (pr) => tessAll(pr)[0] || [];

  function bbox(e) {
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    const addP = (p) => { if (p.x < x1) x1 = p.x; if (p.y < y1) y1 = p.y; if (p.x > x2) x2 = p.x; if (p.y > y2) y2 = p.y; };
    const wp = (q) => (hasPlane(e) ? planeTo3D(e.plane, q) : q);
    if ((e.type === 'insert' || e.type === 'image') && e.clip && !e.clip.off && e.clip.pts && e.clip.pts.length >= 3) { e.clip.pts.forEach((q) => addP(wp(q))); }
    else if (e.type === 'hatch' || e.type === 'region') { for (const l of e.loops) l.forEach((q) => addP(wp(q))); }
    else if (e.type === 'wipeout') e.pts.forEach((q) => addP(wp(q)));
    else if (e.type === 'poly3d') (e.pts || []).forEach((q) => addP(p3(q)));
    else if (e.type === 'xline' || e.type === 'ray') addP(wp(P(e.x, e.y)));
    else for (const pr of viewPrims(e)) for (const pl of tessAll(pr)) pl.forEach(addP);
    if (x1 === Infinity) { const p = wp(P(e.x || 0, e.y || 0)); x1 = x2 = p.x; y1 = y2 = p.y; }
    return { x1, y1, x2, y2 };
  }

  function primDist(pr, p, tol = 0) {
    switch (pr.k) {
      case 'seg': return G.distPtSeg(p, pr.a, pr.b);
      case 'circ': return Math.abs(G.dist(p, pr.c) - pr.r);
      case 'arc': return G.distPtArc(p, pr.c, pr.r, pr.a1, pr.a2);
      case 'text': case 'tri': {
        const poly = pr.k === 'text' ? textRect(pr) : pr.pts;
        let m = Infinity;
        for (let i = 0; i < poly.length; i++) m = Math.min(m, G.distPtSeg(p, poly[i], poly[(i + 1) % poly.length]));
        if (G.pointInPoly(p, poly)) return pr.k === 'tri' && tol > 0 ? Math.min(m, tol * 0.85) : 0;
        return m;
      }
    }
    return Infinity;
  }
  function loopsEdgeDist(loops, p) {
    let m = Infinity;
    for (const l of loops) for (let i = 0; i < l.length; i++) m = Math.min(m, G.distPtSeg(p, l[i], l[(i + 1) % l.length]));
    return m;
  }
  function hitDistInfo(e, p, tol = 0, inBlock = false) {
    if (e.type === 'hatch') {
      const loops = hasPlane(e) ? e.loops.map((l) => l.map((q) => planeTo3D(e.plane, q))) : e.loops;
      const edge = loopsEdgeDist(loops, p);
      if (!inBlock) {
        if (pointInLoops(p, loops)) return { d: Math.min(edge, tol * 0.6), fillOnly: edge >= tol };
        return { d: edge, fillOnly: false };
      }
      // Inside a block, don't let blank empty space inside patterned hatches or huge SOLID background fills hijack clicks over the drawing
      let m = edge;
      const isSolidFill = (e.pattern === 'SOLID' && !e.pat) || !!e.grad;
      if (!isSolidFill) {
        if (m >= tol) {
          for (const pr of viewPrims(e)) { const d = primDist(pr, p, tol); if (d < m) { m = d; if (m === 0) break; } }
        }
        return { d: m, fillOnly: false };
      }
      if (m >= tol && tol > 0 && pointInLoops(p, loops)) {
        const kb = bbox(e);
        if (Math.min(kb.x2 - kb.x1, kb.y2 - kb.y1) <= tol * 16) return { d: Math.min(m, tol * 0.85), fillOnly: true };
      }
      return { d: m, fillOnly: false };
    }
    if (e.type === 'insert') {
      const childMayHit = (k, lim) => {
        if (lim <= 0 || hasPlane(k)) return true;
        if (k.type === 'line') {
          return !(Math.max(k.x1, k.x2) < p.x - lim || Math.min(k.x1, k.x2) > p.x + lim
            || Math.max(k.y1, k.y2) < p.y - lim || Math.min(k.y1, k.y2) > p.y + lim);
        }
        if (k.type === 'circle' || k.type === 'arc') {
          return !(Math.abs(p.x - k.cx) > k.r + lim || Math.abs(p.y - k.cy) > k.r + lim);
        }
        if (k.type === 'insert' || k.type === 'hatch' || k.type === 'pline' || k.type === 'spline') {
          const kb = bbox(k);
          return !(p.x < kb.x1 - lim || p.x > kb.x2 + lim || p.y < kb.y1 - lim || p.y > kb.y2 + lim);
        }
        return true;
      };
      const scanChildren = (initD) => {
        let bestD = initD, bestFill = false, geomD = initD;
        for (const k of placedKids(e)) {
          const lim = tol > 0 ? (geomD < tol ? geomD : tol) : 0;
          if (!childMayHit(k, lim)) continue;
          const inf = hitDistInfo(k, p, tol, true);
          if (inf.d >= bestD) continue;
          if (!inf.fillOnly) {
            bestD = inf.d; geomD = inf.d; bestFill = false;
            if (bestD === 0) break;
          } else if (geomD >= tol) {
            bestD = inf.d; bestFill = true;
          }
        }
        return { d: bestD, fillOnly: bestFill };
      };
      if (e.clip && !e.clip.off && e.clip.pts && e.clip.pts.length >= 3) {
        const cpts = hasPlane(e) ? e.clip.pts.map((q) => planeTo3D(e.plane, q)) : e.clip.pts;
        const edge = loopsEdgeDist([cpts], p);
        if (!pointInLoops(p, [cpts])) return { d: edge, fillOnly: false };
        return scanChildren(edge);
      }
      return scanChildren(Infinity);
    }
    let m = Infinity, edgeOnly = Infinity, hasTri = false;
    for (const pr of viewPrims(e)) {
      const d = primDist(pr, p, tol);
      if (d < m) { m = d; if (m === 0 && pr.k !== 'tri') break; }
      if (pr.k === 'tri') hasTri = true;
      else if (d < edgeOnly) edgeOnly = d;
    }
    if (hasTri && tol > 0 && (e.type === 'solid2d' || e.type === 'trace2d')) {
      const polyPts = e.pts || [];
      const edge = loopsEdgeDist([hasPlane(e) ? polyPts.map((q) => planeTo3D(e.plane, q)) : polyPts], p);
      if (edge >= tol && m < tol) {
        if (inBlock) {
          const kb = bbox(e);
          if (Math.min(kb.x2 - kb.x1, kb.y2 - kb.y1) > tol * 16) return { d: edge, fillOnly: false };
        }
        return { d: m, fillOnly: true };
      }
    }
    return { d: m, fillOnly: false };
  }
  function hitDist(e, p, tol = 0) {
    return hitDistInfo(e, p, tol, false).d;
  }

  function insideRect(e, r) {
    const b = bbox(e);
    return b.x1 >= r.x1 && b.x2 <= r.x2 && b.y1 >= r.y1 && b.y2 <= r.y2;
  }
  function crossesRect(e, r) {
    if (insideRect(e, r)) return true;
    if (e.type === 'hatch') {
      const loops = hasPlane(e) && !isRaised(e) ? e.loops.map((l) => l.map((q) => planeTo3D(e.plane, q))) : e.loops;
      for (const l of loops) for (let i = 0; i < l.length; i++) if (G.segHitsRect(l[i], l[(i + 1) % l.length], r)) return true;
      return pointInLoops(P((r.x1 + r.x2) / 2, (r.y1 + r.y2) / 2), loops);
    }
    for (const pr of viewPrims(e)) for (const pts of tessAll(pr)) {
      for (let i = 0; i < pts.length - 1; i++) if (G.segHitsRect(pts[i], pts[i + 1], r)) return true;
    }
    return false;
  }

  /* ================= Object snap points ================= */
  function snaps(e) {
    const out = snapsLocal(e);
    if (!hasPlane(e)) return out;
    /* projected onto the world XY plane, with z kept for the 3D viewport */
    return out.map((p) => { const q = spaceOf(e.plane, p); return { x: q.x, y: q.y, z: q.z, k: p.k }; });
  }
  function snapsLocal(e) {
    const out = [];
    const add = (p, k) => out.push(p.z != null ? { x: p.x, y: p.y, z: p.z, k } : { x: p.x, y: p.y, k });
    switch (e.type) {
      case 'line': add(P(e.x1, e.y1), 'end'); add(P(e.x2, e.y2), 'end'); add(P((e.x1 + e.x2) / 2, (e.y1 + e.y2) / 2), 'mid'); break;
      case 'pline':
        e.pts.forEach((p) => add(p, 'end'));
        for (const pr of prims(e)) {
          if (pr.k === 'seg') add(G.mid(pr.a, pr.b), 'mid');
          else { add(G.polar(pr.c, pr.a1 + G.arcSpan(pr.a1, pr.a2) / 2, pr.r), 'mid'); add(pr.c, 'cen'); }
        }
        break;
      case 'spline':
        e.pts.forEach((p, i) => add(p, i === 0 || i === e.pts.length - 1 ? 'end' : 'node'));
        if (e.closed && e.pts.length > 2) { const poly = flatPline(e).pts, A = G.polyArea(poly); if (Math.abs(A) > 1e-12) { let cx = 0, cy = 0; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], k = a.x * b.y - b.x * a.y; cx += (a.x + b.x) * k; cy += (a.y + b.y) * k; } add(P(cx / (6 * A), cy / (6 * A)), 'gcen'); } }
        break;
      case 'attdef': add(P(e.x, e.y), 'ins'); break;
      case 'table': { const W = e.cols.reduce((a, b) => a + b, 0), Hh = e.rows.reduce((a, b) => a + b, 0); const turn = G.mRotate(P(e.x, e.y), e.rot || 0); [[0, 0], [W, 0], [W, -Hh], [0, -Hh]].forEach(([x, y]) => add(G.ap(turn, P(e.x + x, e.y + y)), 'end')); break; }
      case 'image': case 'vport': prims(e).forEach((pr) => add(pr.a, 'end')); break;
      case 'solid': return window.Solid3D ? Solid3D.snaps2D(e) : out;
      case 'helix': { add({ x: e.cx, y: e.cy, z: e.z || 0 }, 'cen'); const hp = Solid3D.helixPath(e); add({ x: hp[0][0], y: hp[0][1], z: hp[0][2] }, 'end'); add({ x: hp[hp.length - 1][0], y: hp[hp.length - 1][1], z: hp[hp.length - 1][2] }, 'end'); break; }
      case 'point': add(P(e.x, e.y), 'node'); break;
      case 'xline': case 'ray': add(P(e.x, e.y), e.type === 'ray' ? 'end' : 'node'); break;
      case 'wipeout': e.pts.forEach((q) => add(q, 'end')); break;
      case 'poly3d': (e.pts || []).forEach((q) => add({ x: q.x, y: q.y, z: q.z || 0 }, 'end')); break;
      case 'trace2d': case 'solid2d': (e.pts || []).forEach((q) => add(q, 'end')); break;
      case 'mline': (e.pts || []).forEach((q) => add(q, 'end')); break;
      case 'region': e.loops.forEach((l) => l.forEach((q) => add(q, 'end'))); break;
      case 'circle':
        add(P(e.cx, e.cy), 'cen');
        for (let i = 0; i < 4; i++) add(G.polar(P(e.cx, e.cy), i * Math.PI / 2, e.r), 'quad');
        break;
      case 'arc': {
        const c = P(e.cx, e.cy);
        add(G.polar(c, e.a1, e.r), 'end'); add(G.polar(c, e.a2, e.r), 'end');
        add(G.polar(c, e.a1 + G.arcSpan(e.a1, e.a2) / 2, e.r), 'mid');
        add(c, 'cen');
        for (let i = 0; i < 4; i++) if (G.angInArc(i * Math.PI / 2, e.a1, e.a2)) add(G.polar(c, i * Math.PI / 2, e.r), 'quad');
        break;
      }
      case 'text': case 'mtext': add(P(e.x, e.y), 'ins'); break;
      case 'leader': e.pts.forEach((p) => add(p, 'end')); (e.branches || []).forEach((b) => b.forEach((p) => add(p, 'end'))); break;
      case 'dim':
        if (e.kind === 'rad' || e.kind === 'dia') {
          add(P(e.x1, e.y1), 'node'); add(P(e.ox, e.oy), 'node');
          const u = G.norm(G.sub(P(e.ox, e.oy), P(e.x1, e.y1)));
          if (G.len(u) > 0.5) { add(G.add(P(e.x1, e.y1), G.mul(u, e.r)), 'node'); if (e.kind === 'dia') add(G.sub(P(e.x1, e.y1), G.mul(u, e.r)), 'node'); }
        }
        else if (e.kind === 'ang') {
          add(P(e.vx, e.vy), 'node'); add(P(e.ox, e.oy), 'node');
          const ag = angGeom(e), am = ag.s + G.arcSpan(ag.s, ag.en) / 2;
          add(P(ag.v.x + Math.cos(ag.s) * ag.r, ag.v.y + Math.sin(ag.s) * ag.r), 'end');
          add(P(ag.v.x + Math.cos(ag.en) * ag.r, ag.v.y + Math.sin(ag.en) * ag.r), 'end');
          add(P(ag.v.x + Math.cos(am) * ag.r, ag.v.y + Math.sin(am) * ag.r), 'mid');
        }
        else if (e.kind === 'ord') { add(P(e.x1, e.y1), 'node'); add(P(e.ox, e.oy), 'node'); }
        else if (e.kind === 'arcl') { add(P(e.cx, e.cy), 'node'); add(P(e.ox, e.oy), 'node'); }
        else {
          add(P(e.x1, e.y1), 'node'); add(P(e.x2, e.y2), 'node');
          const dg = dimGeom(e);   // dimension line: both ends and the midpoint
          add(dg.d1, 'end'); add(dg.d2, 'end'); add(G.mid(dg.d1, dg.d2), 'mid');
        }
        break;
      case 'ellipse':
        add(P(e.cx, e.cy), 'cen');
        if (e.a1 != null) {
          add(ellPt(e, e.a1), 'end'); add(ellPt(e, e.a2), 'end');
          add(ellPt(e, e.a1 + ellipseSpan(e) / 2), 'mid');
        }
        for (let i = 0; i < 4; i++) {
          const angle = i * Math.PI / 2;
          if (e.a1 == null || G.normAng(angle - e.a1) <= ellipseSpan(e)) add(ellPt(e, angle), 'quad');
        }
        break;
      case 'gdtol':
        add(P(e.x, e.y), 'ins');
        if (e.leader && typeof e.leader.x === 'number') add(P(e.leader.x, e.leader.y), 'node');
        break;
      case 'datum':
        add(P(e.x, e.y), 'node');
        if (e.leader && typeof e.leader.x === 'number') add(P(e.leader.x, e.leader.y), 'node');
        break;
      case 'insert':
        add(P(e.x, e.y), 'ins');
        if (depth < 3) { depth++; try { for (const k of children(e)) out.push(...snaps(k).filter((s) => s.k !== 'ins')); } finally { depth--; } }
        break;
    }
    return out;
  }

  /* ================= Intersections ================= */
  function lineVsPrim(a, b, pr) {
    switch (pr.k) {
      case 'seg': { const r = G.llInt(a, b, pr.a, pr.b); return r && r.u >= -1e-9 && r.u <= 1 + 1e-9 ? [r.t] : []; }
      case 'circ': return G.lcInt(a, b, pr.c, pr.r);
      case 'arc': return G.lcInt(a, b, pr.c, pr.r).filter((t) => G.angInArc(G.angle(pr.c, G.lerp(a, b, t)), pr.a1, pr.a2));
    }
    return [];
  }
  function circleVsPrim(c, r, pr) {
    switch (pr.k) {
      case 'seg': return G.lcInt(pr.a, pr.b, c, r).filter((t) => t >= -1e-9 && t <= 1 + 1e-9).map((t) => G.lerp(pr.a, pr.b, t));
      case 'circ': return G.ccInt(c, r, pr.c, pr.r);
      case 'arc': return G.ccInt(c, r, pr.c, pr.r).filter((p) => G.angInArc(G.angle(pr.c, p), pr.a1, pr.a2));
    }
    return [];
  }
  function primInts(p, q) {
    if (p.k === 'seg') return lineVsPrim(p.a, p.b, q).filter((t) => t >= -1e-9 && t <= 1 + 1e-9).map((t) => G.lerp(p.a, p.b, t));
    if (p.k === 'circ') return circleVsPrim(p.c, p.r, q);
    if (p.k === 'arc') return circleVsPrim(p.c, p.r, q).filter((x) => G.angInArc(G.angle(p.c, x), p.a1, p.a2));
    return [];
  }
  /* the lines of e as they cross plane tp when seen from above (tp: null, the XY plane), in the coordinates of that plane. In plan
     objects at different heights meet where they look as if they do, so TRIM, EXTEND and HATCH work with these. */
  const axesMatch = (a, b) => ['x', 'y'].every((k) => Math.abs(a[k].x - b[k].x) < 1e-9 && Math.abs(a[k].y - b[k].y) < 1e-9 && Math.abs((a[k].z || 0) - (b[k].z || 0)) < 1e-9);
  function planPrims(e, tp = null) {
    const flat = !tp || isRaised({ plane: tp }), ep = hasPlane(e) ? e.plane : null;
    if (flat && (!ep || isRaised(e))) return geomPrims(e);
    const xy = levelPlane(0), a = ep || xy, b = flat ? xy : tp, na = planeNorm3(a), nb = planeNorm3(b), off = (a.o.x - b.o.x) * nb.x + (a.o.y - b.o.y) * nb.y + ((a.o.z || 0) - (b.o.z || 0)) * nb.z;
    if (na.x * nb.x + na.y * nb.y + na.z * nb.z > 1 - 1e-9 && Math.abs(off) < 1e-4) {      // the same plane, perhaps told in other axes
      if (axesMatch(a, b) && Math.abs(a.o.x - b.o.x) < 1e-9 && Math.abs(a.o.y - b.o.y) < 1e-9 && Math.abs((a.o.z || 0) - (b.o.z || 0)) < 1e-9) return geomPrims(e);
      const at = (x, y) => planeFrom3D(b, planeTo3D(a, P(x, y))), o = at(0, 0), i = at(1, 0), j = at(0, 1); return geomPrims(transform({ ...e, plane: undefined }, [i.x - o.x, i.y - o.y, j.x - o.x, j.y - o.y, o.x, o.y]));
    }
    if (!flat && Math.abs(nb.z) < 1e-6) return [];      // seen from the side nothing crosses it
    const put = (p) => { const w = ep ? planeTo3D(ep, p) : p; return flat ? P(w.x, w.y) : planeFromPlan(tp, P(w.x, w.y)); }, out = [];
    for (const pr of geomPrims(e)) for (const l of tessAll(pr)) for (let k = 0; k < l.length - 1; k++) out.push({ k: 'seg', a: put(l[k]), b: put(l[k + 1]) });
    return out;
  }
  const geomPrims = (e) => (['hatch', 'text', 'mtext', 'dim', 'attdef', 'leader'].includes(e.type)) ? [] : prims(e).filter((p) => p.k === 'seg' || p.k === 'circ' || p.k === 'arc');

  /* nearest point on an entity (for the Nearest / Perpendicular / Tangent snaps) */
  function nearestOn(e, p) {
    let best = null, bd = Infinity;
    for (const pr of geomPrims(e)) {
      let q;
      if (pr.k === 'seg') q = G.closestOnSeg(p, pr.a, pr.b);
      else {
        const a = G.angle(pr.c, p);
        if (pr.k === 'arc' && !G.angInArc(a, pr.a1, pr.a2)) {
          const s = G.polar(pr.c, pr.a1, pr.r), en = G.polar(pr.c, pr.a2, pr.r);
          q = G.dist(p, s) < G.dist(p, en) ? s : en;
        } else q = G.polar(pr.c, a, pr.r);
      }
      const d = G.dist(p, q);
      if (d < bd) { bd = d; best = q; }
    }
    return best;
  }
  function perpPoints(e, base) {
    const out = [];
    for (const pr of geomPrims(e)) {
      if (pr.k === 'seg') { const t = G.projT(base, pr.a, pr.b); if (t >= -1e-9 && t <= 1 + 1e-9) out.push(G.lerp(pr.a, pr.b, t)); }
      else {
        const a = G.angle(pr.c, base);
        for (const ang of [a, a + Math.PI]) if (pr.k === 'circ' || G.angInArc(ang, pr.a1, pr.a2)) out.push(G.polar(pr.c, ang, pr.r));
      }
    }
    return out;
  }
  function tanPoints(e, base) {
    const out = [];
    for (const pr of geomPrims(e)) {
      if (pr.k === 'seg') continue;
      const d = G.dist(base, pr.c);
      if (d <= pr.r + 1e-9) continue;
      const a = G.angle(pr.c, base), al = Math.acos(pr.r / d);
      for (const ang of [a + al, a - al]) if (pr.k === 'circ' || G.angInArc(ang, pr.a1, pr.a2)) out.push(G.polar(pr.c, ang, pr.r));
    }
    return out;
  }

  /* ================= Grips ================= */
  /* Visual landing point for rad/dia dimensions: clamps initial/un-moved clicks near the arc unless user dragged it freely (_free). */
  /* where an angular / arc-length dimension's text sits when it was not placed by hand (the point its grip starts from) */
  function angTextPoint(e, ds) {
    const h = ds.txt;
    let v, R, s0, s1, ends;
    if (e.kind === 'ang') { const g = angGeom(e); v = g.v; R = g.r; s0 = g.s; s1 = g.en; ends = [g.p1, g.p2]; }
    else { v = P(e.cx, e.cy); R = Math.max(G.dist(v, P(e.ox, e.oy)), 1e-9); s0 = e.a1; s1 = e.a2; ends = [G.polar(v, e.a1, e.r), G.polar(v, e.a2, e.r)]; }
    const reachO = e.kind === 'ang' ? Math.max(G.dist(v, ends[0]), G.dist(v, ends[1])) : e.r;
    R = Math.min(R, reachO + Math.max(2 * ds.asz, 2.5 * h));
    const m = s0 + G.arcSpan(s0, s1) / 2, tr = readable(m - Math.PI / 2), up = P(-Math.sin(tr), Math.cos(tr));
    return G.polar(v, m, R + h * 1.4);   // just outside the text, clear of the arc-middle grip
  }
  /* Jogged radius: e.jogr = { a, b, j } in shares of the radius, along the dimension's direction (a, j) and across it (b), from the true
     centre: where the shown centre lies and where the jog is. So it moves, turns and grows with the dimension. */
  function radJog(e, dir, ds) {
    const c = P(e.x1, e.y1), v = P(-dir.y, dir.x), { a, b, j } = e.jogr, r = e.r, at = (x, y) => P(c.x + dir.x * x + v.x * y, c.y + dir.y * x + v.y * y);
    const A = a * r, B = b * r, len = Math.max(r - A, 1e-9), side = Math.abs(B), small = side < ds.asz * 0.5, half = Math.min(small ? ds.asz * 0.5 : side / 2, len * 0.3);
    const J = Math.max(A + half, Math.min(r - half - Math.min(ds.asz, len * 0.15), j * r));
    const line = small ? [at(A, B), at(J - half, B), at(J - half / 3, B + half), at(J + half / 3, -half), at(J + half, 0), at(r, 0)] : [at(A, B), at(J - half, B), at(J + half, 0), at(r, 0)];
    return { line, centre: at(A, B), jog: at(J, B / 2), on: (o) => { const x = (o.x - c.x) * dir.x + (o.y - c.y) * dir.y; return x < J ? at(x, B) : at(x, 0); } };
  }
  /* the jog for a shown centre and a jog place; without them: a centre at 45 % of the radius, the jog half way from it to the arc */
  function radJogOf(e, centre, jog) {
    const { c, dir } = radVisualOut(e), v = P(-dir.y, dir.x), r = e.r || 1, x = (p) => ((p.x - c.x) * dir.x + (p.y - c.y) * dir.y) / r, y = (p) => ((p.x - c.x) * v.x + (p.y - c.y) * v.y) / r;
    const a = centre ? Math.min(x(centre), 0.95) : 0.55, b = centre ? y(centre) : Math.min(0.06, 3 * dimStyleOf(e).asz / r); return { a, b, j: jog ? Math.max(a, Math.min(1, x(jog))) : (a + 1) / 2 };
  }
  function radVisualOut(e, ds) {
    ds = ds || dimStyleOf(e);
    const c = P(e.x1, e.y1);
    let o = P(e.ox, e.oy);
    let dir = G.norm(G.sub(o, c));
    if (G.len(dir) < 0.5) dir = P(1, 0);
    const maxOut = e.r + Math.max(2 * ds.asz, 2.5 * ds.txt);
    if (!e._free && G.dist(o, c) > maxOut) o = G.add(c, G.mul(dir, maxOut));
    return { c, o, dir };
  }
  /* the grips as they lie in plan: an object on a slanting or moved plane is pulled there where it is seen */
  function planGrips(e) {
    if (!hasPlane(e) || isRaised(e)) return grips(e);
    const at = (x, y) => planeTo3D(e.plane, P(x, y)), a = e.type === 'line' ? at(e.x1, e.y1) : null, b = a && at(e.x2, e.y2);
    if (a && Math.hypot(b.x - a.x, b.y - a.y) > 1e-9) {
      const put = (t, p, q) => { const { plane, x1, y1, x2, y2, ...rest } = t, n = lineInSpace(p, q, rest); for (const k of Object.keys(t)) delete t[k]; Object.assign(t, n); }, up = (p, z) => ({ x: p.x, y: p.y, z });
      return [{ x: a.x, y: a.y, move: (t, p) => put(t, up(p, a.z), b) }, { x: b.x, y: b.y, move: (t, p) => put(t, a, up(p, b.z)) }, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, move: (t, p) => { const dx = p.x - (a.x + b.x) / 2, dy = p.y - (a.y + b.y) / 2; put(t, { x: a.x + dx, y: a.y + dy, z: a.z }, { x: b.x + dx, y: b.y + dy, z: b.z }); } }];
    }
    return grips(e).map((g) => { const w = at(g.x, g.y); return { ...g, x: w.x, y: w.y, move: (t, p) => g.move(t, planeFromPlan(e.plane, p)) }; });
  }
  function grips(e) {
    const g = [];
    const tr = (gx, gy, fn, shape) => g.push(shape ? { x: gx, y: gy, move: fn, shape } : { x: gx, y: gy, move: fn });
    const mover = (gx, gy) => tr(gx, gy, (t, p) => { const m = transform(t, G.mTranslate(p.x - gx, p.y - gy)); Object.assign(t, m); });
    switch (e.type) {
      case 'line': {
        tr(e.x1, e.y1, (t, p) => { t.x1 = p.x; t.y1 = p.y; });
        tr(e.x2, e.y2, (t, p) => { t.x2 = p.x; t.y2 = p.y; });
        mover((e.x1 + e.x2) / 2, (e.y1 + e.y2) / 2);
        break;
      }
      case 'pline': case 'spline': e.pts.forEach((v, i) => tr(v.x, v.y, (t, p) => { t.pts[i] = P(p.x, p.y); })); break;
      case 'poly3d': e.pts.forEach((v, i) => g.push({ x: v.x, y: v.y, z: v.z || 0, move: (t, p) => { t.pts[i] = { x: p.x, y: p.y, z: p.z != null ? p.z : (v.z || 0) }; } })); break;
      case 'trace2d': case 'solid2d': case 'mline': e.pts.forEach((v, i) => tr(v.x, v.y, (t, p) => { t.pts[i] = P(p.x, p.y); })); break;
      case 'attdef': tr(e.x, e.y, (t, p) => { t.x = p.x; t.y = p.y; }); break;
      case 'table': case 'image': tr(e.x, e.y, (t, p) => { t.x = p.x; t.y = p.y; }); break;
      case 'solid': { const b = bbox(e); mover((b.x1 + b.x2) / 2, (b.y1 + b.y2) / 2); break; }
      case 'helix': mover(e.cx, e.cy); break;
      case 'vport':
        tr(e.x1, e.y1, (t, p) => { t.x1 = Math.min(p.x, e.x2 - 1); t.y1 = Math.min(p.y, e.y2 - 1); });
        tr(e.x2, e.y1, (t, p) => { t.x2 = Math.max(p.x, e.x1 + 1); t.y1 = Math.min(p.y, e.y2 - 1); });
        tr(e.x2, e.y2, (t, p) => { t.x2 = Math.max(p.x, e.x1 + 1); t.y2 = Math.max(p.y, e.y1 + 1); });
        tr(e.x1, e.y2, (t, p) => { t.x1 = Math.min(p.x, e.x2 - 1); t.y2 = Math.max(p.y, e.y1 + 1); });
        break;
      case 'leader': e.pts.forEach((v, i) => tr(v.x, v.y, (t, p) => { t.pts[i] = P(p.x, p.y); })); break;
      case 'point': tr(e.x, e.y, (t, p) => { t.x = p.x; t.y = p.y; }); break;
      case 'xline': case 'ray': {
        const u = G.norm(P(e.dx, e.dy));
        tr(e.x, e.y, (t, p) => { t.x = p.x; t.y = p.y; });
        tr(e.x + u.x * 10, e.y + u.y * 10, (t, p) => { const d = P(p.x - e.x, p.y - e.y); if (G.len(d) > 1e-9) { t.dx = d.x; t.dy = d.y; } });
        break;
      }
      case 'wipeout': e.pts.forEach((v, i) => tr(v.x, v.y, (t, p) => { t.pts[i] = P(p.x, p.y); })); break;
      case 'region': mover(bbox(e).x1, bbox(e).y1); break;
      case 'circle':
        tr(e.cx, e.cy, (t, p) => { t.cx = p.x; t.cy = p.y; });
        for (let i = 0; i < 4; i++) {
          const q = G.polar(P(e.cx, e.cy), i * Math.PI / 2, e.r);
          tr(q.x, q.y, (t, p) => { t.r = Math.max(1e-6, G.dist(P(t.cx, t.cy), p)); }, 'diamond');   // quadrant grips are drawn as rhombi, the centre as a square
        }
        break;
      case 'arc': {
        const c = P(e.cx, e.cy);
        tr(c.x, c.y, (t, p) => { t.cx = p.x; t.cy = p.y; });
        const s = G.polar(c, e.a1, e.r), en = G.polar(c, e.a2, e.r), m = G.polar(c, e.a1 + G.arcSpan(e.a1, e.a2) / 2, e.r);
        tr(s.x, s.y, (t, p) => { t.a1 = G.angle(c, p); });
        tr(en.x, en.y, (t, p) => { t.a2 = G.angle(c, p); });
        tr(m.x, m.y, (t, p) => { t.r = Math.max(1e-6, G.dist(c, p)); });
        break;
      }
      case 'text': case 'mtext': tr(e.x, e.y, (t, p) => { t.x = p.x; t.y = p.y; }); break;
      case 'insert': tr(e.x, e.y, (t, p) => { t.x = p.x; t.y = p.y; }); dynGrips(e, tr); arrGrips(e, tr); break;
      case 'ellipse': {
        tr(e.cx, e.cy, (t, p) => { t.cx = p.x; t.cy = p.y; });
        const a = ellPt(e, 0), b = ellPt(e, Math.PI / 2);
        tr(a.x, a.y, (t, p) => { const c = P(t.cx, t.cy); t.ra = Math.max(1e-6, G.dist(c, p)); t.rot = G.angle(c, p); });
        tr(b.x, b.y, (t, p) => { t.rb = Math.max(1e-6, G.dist(P(t.cx, t.cy), p)); });
        break;
      }
      case 'hatch': {
        const b = bbox(e);
        mover((b.x1 + b.x2) / 2, (b.y1 + b.y2) / 2);
        if (typeof HatchEdit !== 'undefined') g.push(...HatchEdit.grips(e));      // corners, edges and curves of the outline
        break;
      }
      case 'dim':
        if (e.kind === 'rad' || e.kind === 'dia') {
          const { c, o, dir } = radVisualOut(e, dimStyleOf(e));
          const rawDist = G.dist(c, P(e.ox, e.oy));
          const dist = rawDist > 1e-6 ? rawDist : e.r * 0.6;
          // arrow point(s) on the circle: drag around the centre, the text keeps its distance
          const J = e.kind === 'rad' && e.jogr ? radJog(e, dir, dimStyleOf(e)) : null, stay = (t) => { if (J) t.jogr = radJogOf(t, J.centre, J.jog); };      // the shown centre and the jog stay where they are
          const turn = (sgn) => (t, p) => { let u = G.norm(G.sub(p, c)); if (G.len(u) < 0.5) return; u = G.mul(u, sgn); t.ox = c.x + u.x * dist; t.oy = c.y + u.y * dist; stay(t); };
          tr(c.x + dir.x * e.r, c.y + dir.y * e.r, turn(1));
          if (e.kind === 'dia') tr(c.x - dir.x * e.r, c.y - dir.y * e.r, turn(-1));
          if (J) { tr(J.centre.x, J.centre.y, (t, p) => { t.jogr = radJogOf(t, p, J.jog); }); tr(J.jog.x, J.jog.y, (t, p) => { t.jogr = radJogOf(t, J.centre, p); }); }
          tr(o.x, o.y, (t, p) => { t.ox = p.x; t.oy = p.y; t._free = true; stay(t); });   // text/landing bend
          mover(c.x, c.y);                                                        // centre: moves the whole dimension
        } else if (e.kind === 'arcl') {
          const c = P(e.cx, e.cy);
          // arc ends: slide along the arc
          tr(c.x + Math.cos(e.a1) * e.r, c.y + Math.sin(e.a1) * e.r, (t, p) => { if (G.dist(p, c) > 1e-9) t.a1 = Math.atan2(p.y - c.y, p.x - c.x); });
          tr(c.x + Math.cos(e.a2) * e.r, c.y + Math.sin(e.a2) * e.r, (t, p) => { if (G.dist(p, c) > 1e-9) t.a2 = Math.atan2(p.y - c.y, p.x - c.x); });
          tr(e.ox, e.oy, (t, p) => { t.ox = p.x; t.oy = p.y; });
          mover(c.x, c.y);
          const tpl = e.tpx != null ? P(e.tpx, e.tpy) : angTextPoint(e, dimStyleOf(e));
          tr(tpl.x, tpl.y, (t, p) => { t.tpx = p.x; t.tpy = p.y; });
        } else if (e.kind === 'ord') {
          tr(e.x1, e.y1, (t, p) => { t.x1 = p.x; t.y1 = p.y; });
          tr(e.ox, e.oy, (t, p) => { t.ox = p.x; t.oy = p.y; });
        } else if (e.kind === 'ang') {
          const ag = angGeom(e), am = ag.s + G.arcSpan(ag.s, ag.en) / 2;
          const onArc = (a) => P(ag.v.x + Math.cos(a) * ag.r, ag.v.y + Math.sin(a) * ag.r);
          const mid = onArc(am), a1 = onArc(ag.s), a2 = onArc(ag.en);
          tr(mid.x, mid.y, (t, p) => { t.ox = p.x; t.oy = p.y; });                              // arc midpoint: moves the dimension arc
          tr(e.x1, e.y1, (t, p) => { if (G.dist(p, P(e.vx, e.vy)) > 1e-9) { t.x1 = p.x; t.y1 = p.y; } });   // first line point
          tr(e.x2, e.y2, (t, p) => { if (G.dist(p, P(e.vx, e.vy)) > 1e-9) { t.x2 = p.x; t.y2 = p.y; } });   // second line point
          tr(e.vx, e.vy, (t, p) => { const dx = p.x - e.vx, dy = p.y - e.vy; Object.assign(t, { vx: e.vx + dx, vy: e.vy + dy, x1: e.x1 + dx, y1: e.y1 + dy, x2: e.x2 + dx, y2: e.y2 + dy, ox: e.ox + dx, oy: e.oy + dy }); if (e.tpx != null) { t.tpx = e.tpx + dx; t.tpy = e.tpy + dy; } });
          // arc ends: change the arc radius only (the measured angle stays the same side)
          const radius = (t, p) => { const r = G.dist(p, ag.v); if (r > 1e-9) { t.ox = ag.v.x + Math.cos(am) * r; t.oy = ag.v.y + Math.sin(am) * r; } };
          tr(a1.x, a1.y, radius); tr(a2.x, a2.y, radius);
          const tpa = e.tpx != null ? P(e.tpx, e.tpy) : angTextPoint(e, dimStyleOf(e));
          tr(tpa.x, tpa.y, (t, p) => { t.tpx = p.x; t.tpy = p.y; });                            // the text: drag it anywhere
        } else {
          // linear / aligned: the two definition points, then the dimension line at its midpoint (text)
          // and at both ends (arrow tips); each of these three drags the dimension line through the point
          const dg = dimGeom(e), m = G.mid(dg.d1, dg.d2);
          const line = (t, p) => { t.ox = p.x; t.oy = p.y; };
          tr(e.x1, e.y1, (t, p) => { t.x1 = p.x; t.y1 = p.y; });
          tr(e.x2, e.y2, (t, p) => { t.x2 = p.x; t.y2 = p.y; });
          const tr0 = dimStyleOf(e).talign === 'horizontal' ? 0 : readable(dg.rot), hh = dimStyleOf(e).txt;
          const tpt = e.tpx != null ? P(e.tpx, e.tpy) : G.add(m, G.mul(P(-Math.sin(tr0), Math.cos(tr0)), (dimStyleOf(e).gap == null ? hh * 0.35 : dimStyleOf(e).gap) + hh / 2));
          tr(m.x, m.y, line);
          tr(dg.d1.x, dg.d1.y, line);
          tr(dg.d2.x, dg.d2.y, line);
          tr(tpt.x, tpt.y, (t, p) => { t.tpx = p.x; t.tpy = p.y; });   // the text: drag it anywhere
        }
        if (e.tpx != null) for (const q of g) { const mv = q.move; q.move = (t, p) => { mv(t, p); keepDimText(e, t); }; }      // the other grips take hand-placed text along
        break;
    }
    return g;
  }

  /* ================= Affine transform ================= */
  /* a move, turn, mirror or scaling along the axes keeps the shape of a drawing; a shear does not */
  /* what a scaling that is not the same in X and Y does to letters that run along the angle rot: how their height and their width grow */
  const letterScale = (m, rot) => { const d = Math.abs(G.mDet(m)), v = G.av(m, P(Math.cos(rot || 0), Math.sin(rot || 0))), L = Math.hypot(v.x, v.y); return L > 1e-15 && d > 1e-30 ? { h: d / L, w: L * L / d } : { h: Math.sqrt(d), w: 1 }; };
  function transform(e, m) {
    const t = clone(e);
    const keepPic = e.type === 'dim' && e._pic && !!orthDecomp(mmul(m, e._pic.m || [1, 0, 0, 1, 0, 0])) && !!dimPicture(e);   // an unchanged imported dimension keeps AutoCAD's picture of itself
    const s = Math.sqrt(Math.abs(G.mDet(m)));
    const mirrored = G.mDet(m) < 0;
    const dirAng = (a) => { const v = G.av(m, P(Math.cos(a), Math.sin(a))); return Math.atan2(v.y, v.x); };
    const mp = (x, y) => G.ap(m, P(x, y));
    if (e.type === 'solid') { t.m = Solid3D.applyAffine(e.m, m); return t; }
    if (e.type === 'helix') return Solid3D.helixTransform(e, m);
    switch (e.type) {
      case 'line': { const a = mp(e.x1, e.y1), b = mp(e.x2, e.y2); Object.assign(t, { x1: a.x, y1: a.y, x2: b.x, y2: b.y }); break; }
      case 'poly3d':
        // Keep z, transform x/y by the 2D affine (callers that need true 3D use solids).
        t.pts = e.pts.map((p) => { const q = G.ap(m, p3(p)); return { x: q.x, y: q.y, z: p.z || 0 }; });
        break;
      case 'trace2d': case 'solid2d': case 'mline':
        t.pts = e.pts.map((p) => G.ap(m, p));
        break;
      case 'pline': case 'leader': case 'spline':
        t.pts = e.pts.map((p) => G.ap(m, p));
        if (e.branches) t.branches = e.branches.map((b) => b.map((p) => G.ap(m, p)));
        if (e.asz) t.asz = e.asz * s;
        if (e.landingDist) t.landingDist = e.landingDist * s;
        if (e.h) t.h = e.h * s;
        if (mirrored && e.bulges) t.bulges = e.bulges.map((b) => -(b || 0));
        break;
      case 'vport': {
        const a = mp(e.x1, e.y1), b = mp(e.x2, e.y2);
        Object.assign(t, { x1: Math.min(a.x, b.x), y1: Math.min(a.y, b.y), x2: Math.max(a.x, b.x), y2: Math.max(a.y, b.y) });
        break;
      }
      case 'table': {
        const [W, H] = tableSize(e), co = Math.cos(e.rot || 0), si = Math.sin(e.rot || 0), at = (x, y) => mp(e.x + x * co - y * si, e.y + x * si + y * co); let p = at(0, 0), r = dirAng(e.rot || 0);
        if (mirrored) { p = at(W, 0); r += Math.PI; if (Math.cos(r) < -1e-6 || (Math.abs(Math.cos(r)) <= 1e-6 && Math.sin(r) < 0)) { p = at(0, -H); r += Math.PI; } }      // a mirrored table stays readable: another corner is its first one
        r = Math.atan2(Math.sin(r), Math.cos(r)); if (Math.abs(r) < 1e-12) delete t.rot; else t.rot = r;
        Object.assign(t, { x: p.x, y: p.y, cols: e.cols.map((c) => c * s), rows: e.rows.map((r) => r * s), th: e.th * s }); break; }
      case 'image': { const p = mp(e.x, e.y); Object.assign(t, { x: p.x, y: p.y, w: e.w * s, h: e.h * s, rot: dirAng(e.rot || 0) }); if (e.clip && e.clip.pts) t.clip = { ...e.clip, pts: e.clip.pts.map((q) => mp(q.x, q.y)) }; break; }
      case 'circle': { const c = mp(e.cx, e.cy); Object.assign(t, { cx: c.x, cy: c.y, r: e.r * s }); break; }
      case 'point': { const p = mp(e.x, e.y); Object.assign(t, { x: p.x, y: p.y }); break; }
      case 'xline': case 'ray': { const p = mp(e.x, e.y), d = G.av(m, P(e.dx, e.dy)); Object.assign(t, { x: p.x, y: p.y, dx: d.x, dy: d.y }); break; }
      case 'wipeout': t.pts = e.pts.map((q) => mp(q.x, q.y)); break;
      case 'region': t.loops = e.loops.map((l) => l.map((q) => mp(q.x, q.y))); break;
      case 'arc': {
        const c = mp(e.cx, e.cy);
        let a1 = dirAng(e.a1), a2 = dirAng(e.a2);
        if (mirrored) [a1, a2] = [a2, a1];
        Object.assign(t, { cx: c.x, cy: c.y, r: e.r * s, a1, a2 });
        break;
      }
      case 'text': case 'mtext': case 'attdef': {
        const p = mp(e.x, e.y);
        let r = dirAng(e.rot || 0);
        if (mirrored) r = readable(r);
        Object.assign(t, { x: p.x, y: p.y, h: e.h * s, rot: r });
        if (e.type !== 'mtext') { const q = letterScale(m, e.rot); if (Math.abs(q.w - 1) > 1e-9) { t.h = e.h * q.h; t.wf = (e.wf > 0 ? e.wf : tstyle(e.style).width || 1) * q.w; } }      // pulled or squeezed letters
        if (e.type === 'mtext') {
          if (e.w) t.w = e.w * s;
          if (typeof MText !== 'undefined' && e.text) t.text = MText.scaleCodes(e.text, s);   // indents, tab stops and absolute sizes written in the text scale too
        }
        break;
      }
      case 'ellipse': {
        const c = mp(e.cx, e.cy), R = e.rot || 0, u = G.av(m, P(e.ra * Math.cos(R), e.ra * Math.sin(R))), w = G.av(m, P(-e.rb * Math.sin(R), e.rb * Math.cos(R)));
        if (Math.abs(G.dot(u, w)) > 1e-9 * G.len(u) * G.len(w) || Math.abs(G.len(u) / G.len(w) * e.rb / e.ra - 1) > 1e-9) {      // not the same in X and Y: its axes are looked for anew
          const t0 = Math.atan2(2 * G.dot(u, w), G.dot(u, u) - G.dot(w, w)) / 2, A = G.add(G.mul(u, Math.cos(t0)), G.mul(w, Math.sin(t0))), B = G.add(G.mul(u, -Math.sin(t0)), G.mul(w, Math.cos(t0)));
          Object.assign(t, { cx: c.x, cy: c.y, ra: G.len(A), rb: G.len(B), rot: Math.atan2(A.y, A.x) }); if (e.a1 != null) { t.a1 = mirrored ? t0 - e.a2 : e.a1 - t0; t.a2 = mirrored ? t0 - e.a1 : e.a2 - t0; } break;
        }
        if (mirrored && e.a1 != null) { t.a1 = -e.a2; t.a2 = -e.a1; }
        const v = u;
        Object.assign(t, { cx: c.x, cy: c.y, ra: G.len(v), rb: e.rb * s, rot: Math.atan2(v.y, v.x) });
        break;
      }
      case 'hatch': {
        t.loops = e.loops.map((l) => l.map((p) => G.ap(m, p)));
        if (e.assoc && e.assoc.seed) t.assoc = { ...e.assoc, seed: { p: e.assoc.seed.p.map((p) => p && G.ap(m, p)) } };
        if (e.pat) {
          t.pat = e.pat.map((f) => { const o = mp(f.ox, f.oy); return { ...f, a: G.deg(dirAng(G.rad(f.a))), ox: o.x, oy: o.y, dx: f.dx * s, dy: f.dy * s * (mirrored ? -1 : 1), dash: f.dash ? f.dash.map((d) => d * s) : f.dash }; });
        } else {
          t.scale = (e.scale || 1) * s;
          t.angle = dirAng(e.angle || 0);
          if (e.pattern !== 'SOLID' && !e.grad) { const o = mp(e.ox || 0, e.oy || 0); delete t.ox; delete t.oy; if (Math.abs(o.x) + Math.abs(o.y) > 1e-9) { t.ox = o.x; t.oy = o.y; } }
        }
        break;
      }
      case 'insert': {
        const p = mp(e.x, e.y);
        const co = Math.cos(e.rot || 0), si = Math.sin(e.rot || 0);
        const sx = e.sx == null ? 1 : e.sx, sy = e.sy == null ? 1 : e.sy;
        const c1 = G.av(m, P(co * sx, si * sx)), c2 = G.av(m, P(-si * sy, co * sy));
        const det = c1.x * c2.y - c1.y * c2.x;
        Object.assign(t, { x: p.x, y: p.y, rot: Math.atan2(-c2.x, c2.y), sy: G.len(c2), sx: det < 0 ? -G.len(c1) : G.len(c1) });
        if (e.clip && e.clip.pts) t.clip = { ...e.clip, pts: e.clip.pts.map((q) => mp(q.x, q.y)) };
        if (e.sz != null) t.sz = e.sz * s;
        break;
      }
      case 'gdtol': case 'datum': {
        const p = mp(e.x, e.y);
        Object.assign(t, { x: p.x, y: p.y, h: (e.h || 5) * s, rot: dirAng(e.rot || 0) });
        if (e.leader && typeof e.leader.x === 'number') t.leader = mp(e.leader.x, e.leader.y);
        break;
      }
      case 'dim': {
        if (e.kind === 'ord') {
          const f0 = mp(e.x1, e.y1), o = mp(e.ox, e.oy), b0 = mp(e.bx || 0, e.by || 0);
          Object.assign(t, { x1: f0.x, y1: f0.y, ox: o.x, oy: o.y, bx: b0.x, by: b0.y });
          if (e.h) t.h = e.h * s;
        } else if (e.kind === 'arcl') {
          const c = mp(e.cx, e.cy), o = mp(e.ox, e.oy);
          let a1 = dirAng(e.a1), a2 = dirAng(e.a2);
          if (mirrored) [a1, a2] = [a2, a1];
          Object.assign(t, { cx: c.x, cy: c.y, r: e.r * s, a1, a2, ox: o.x, oy: o.y });
          if (e.tpx != null) { const q = mp(e.tpx, e.tpy); t.tpx = q.x; t.tpy = q.y; }
          if (e.h) t.h = e.h * s;
        } else if (e.kind === 'rad' || e.kind === 'dia') {
          const c = mp(e.x1, e.y1), o = mp(e.ox, e.oy);
          Object.assign(t, { x1: c.x, y1: c.y, ox: o.x, oy: o.y, r: e.r * s, h: (e.h || 3.5) * s });
          if (e.a1 != null && e.a2 != null) { let a1 = dirAng(e.a1), a2 = dirAng(e.a2); if (mirrored) [a1, a2] = [a2, a1]; t.a1 = a1; t.a2 = a2; }
          if (e.jogr && mirrored) t.jogr = { ...e.jogr, b: -e.jogr.b };
        } else if (e.kind === 'ang') {
          const v = mp(e.vx, e.vy), a = mp(e.x1, e.y1), b = mp(e.x2, e.y2), o = mp(e.ox, e.oy);
          Object.assign(t, { vx: v.x, vy: v.y, x1: a.x, y1: a.y, x2: b.x, y2: b.y, ox: o.x, oy: o.y, h: (e.h || 3.5) * s });
          if (e.tpx != null) { const q = mp(e.tpx, e.tpy); t.tpx = q.x; t.tpy = q.y; }
        } else {
          const a = mp(e.x1, e.y1), b = mp(e.x2, e.y2), o = mp(e.ox, e.oy);
          Object.assign(t, { x1: a.x, y1: a.y, x2: b.x, y2: b.y, ox: o.x, oy: o.y, h: (e.h || 3.5) * s });
          if (e.rot != null) t.rot = dirAng(e.rot);
          if (e.tpx != null) { const q = mp(e.tpx, e.tpy); t.tpx = q.x; t.tpy = q.y; }
        }
        if (e.dimstyle) { if (e.h) t.h = e.h * s; else delete t.h; }
        if (Array.isArray(e.breaks)) t.breaks = e.breaks.map((br) => (br && br.a && br.b ? { a: mp(br.a.x, br.a.y), b: mp(br.b.x, br.b.y) } : { x: mp(br.x, br.y).x, y: mp(br.x, br.y).y, r: (br.r || 1) * s }));
        if (keepPic) { t._pic = { ...e._pic, m: mmul(m, e._pic.m || [1, 0, 0, 1, 0, 0]) }; t._pic.sig = dimPicSig(t); }
        break;
      }
    }
    return t;
  }

  /* objects made in millimetres (fasteners, threads, tools, title blocks), in the unit of this drawing */
  function sized(list, k = 1 / Ent.mm()) {
    if (Math.abs(k - 1) < 1e-12) return list; const m = G.mScale(P(0, 0), k);
    return list.map((e) => {
      if (e.type === 'solid') return { ...e, m: Solid3D.mmul([k, 0, 0, 0, 0, k, 0, 0, 0, 0, k, 0, 0, 0, 0, 1], e.m || [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]) };
      const t = transform(e, m); for (const q of ['z', 'elev', 'thickness']) if (e[q]) t[q] = e[q] * k; if (e.type === 'poly3d') t.pts = e.pts.map((p) => ({ ...p, x: p.x * k, y: p.y * k, z: (p.z || 0) * k }));
      if (e.plane) t.plane = { ...e.plane, o: { x: e.plane.o.x * k, y: e.plane.o.y * k, z: (e.plane.o.z || 0) * k } }; return t;
    });
  }

  /* ================= 3D / Plane-aware affine transform ================= */
  const planeNorm3 = (pl) => {
    const x = pl.x, y = pl.y, nx = x.y * (y.z || 0) - (x.z || 0) * y.y, ny = (x.z || 0) * y.x - x.x * (y.z || 0), nz = x.x * y.y - x.y * y.x;
    const L = Math.hypot(nx, ny, nz) || 1;
    return { x: nx / L, y: ny / L, z: nz / L };
  };
  const samePlane = (a, b) => {
    if (!a || !b) return false;
    const eq = (u, v) => Math.abs(u.x - v.x) < 1e-6 && Math.abs(u.y - v.y) < 1e-6 && Math.abs((u.z || 0) - (v.z || 0)) < 1e-6;
    return eq(a.o, b.o) && eq(a.x, b.x) && eq(a.y, b.y);
  };
  function transformInPlane(e, m, wp = null) {
    if (!wp && !hasPlane(e)) return transform(e, m);
    if (wp && hasPlane(e) && samePlane(e.plane, wp)) return transform(e, m);
    const s = Math.sqrt(Math.abs(G.mDet(m))) || 1;
    /* a flat object at a height, changed in plan, stays one: the same as if it lay on the ground (its texts stay readable too) */
    const l = !wp || isRaised({ plane: wp }) ? levelOf(e) : null;
    if (l) { const f = { ...e, plane: undefined }, z0 = wp ? wp.o.z || 0 : 0, t = transform(l.m ? transform(f, l.m) : f, m); t.plane = levelPlane(z0 + (l.z - z0) * (Math.abs(s - 1) > 1e-9 ? s : 1)); return t; }
    const basis = wp || { o: { x: 0, y: 0, z: 0 }, x: { x: 1, y: 0, z: 0 }, y: { x: 0, y: 1, z: 0 } };
    const bn = planeNorm3(basis);
    const mapVec = (v) => {
      const u = v.x * basis.x.x + v.y * basis.x.y + (v.z || 0) * (basis.x.z || 0);
      const w = v.x * basis.y.x + v.y * basis.y.y + (v.z || 0) * (basis.y.z || 0);
      const n = v.x * bn.x + v.y * bn.y + (v.z || 0) * bn.z;
      const u2 = m[0] * u + m[2] * w, w2 = m[1] * u + m[3] * w, n2 = n * (Math.abs(s - 1) > 1e-9 ? s : 1);
      return { x: u2 * basis.x.x + w2 * basis.y.x + n2 * bn.x, y: u2 * basis.x.y + w2 * basis.y.y + n2 * bn.y, z: u2 * (basis.x.z || 0) + w2 * (basis.y.z || 0) + n2 * bn.z };
    };
    const mapPt = (p) => {
      const d = mapVec({ x: p.x - basis.o.x, y: p.y - basis.o.y, z: (p.z || 0) - (basis.o.z || 0) });
      const tu = m[4] * basis.x.x + m[5] * basis.y.x, tv = m[4] * basis.x.y + m[5] * basis.y.y, tw = m[4] * (basis.x.z || 0) + m[5] * (basis.y.z || 0);
      return { x: basis.o.x + d.x + tu, y: basis.o.y + d.y + tv, z: (basis.o.z || 0) + d.z + tw };
    };
    if (e.type === 'solid') {
      const t = clone(e), S3 = typeof window !== 'undefined' ? window.Solid3D : null;
      if (S3 && S3.mmul) {
        const ex = mapVec({ x: 1, y: 0, z: 0 }), ey = mapVec({ x: 0, y: 1, z: 0 }), ez = mapVec({ x: 0, y: 0, z: 1 }), o0 = mapPt({ x: 0, y: 0, z: 0 });
        const M = [ex.x, ex.y, ex.z, 0, ey.x, ey.y, ey.z, 0, ez.x, ez.y, ez.z, 0, o0.x, o0.y, o0.z, 1];
        t.m = S3.mmul(M, e.m || S3.I4);
      }
      return t;
    }
    if (e.type === 'poly3d') {
      const t = clone(e);
      t.pts = (e.pts || []).map(mapPt);
      return t;
    }
    if (e.type === 'helix') {
      const t = clone(e), c0 = mapPt({ x: e.cx, y: e.cy, z: e.z || 0 }), c1 = mapPt({ x: e.cx, y: e.cy, z: (e.z || 0) + (e.h || 0) });
      t.cx = c0.x; t.cy = c0.y; t.z = c0.z; t.h = c1.z - c0.z; t.r1 *= s; t.r2 *= s;
      if (G.mDet(m) < 0) t.ccw = !t.ccw;
      return t;
    }
    const basePl = hasPlane(e) ? e.plane : { o: { x: 0, y: 0, z: 0 }, x: { x: 1, y: 0, z: 0 }, y: { x: 0, y: 1, z: 0 } };
    const t = Math.abs(s - 1) > 1e-9 ? transform(e, G.mScale(P(0, 0), s)) : clone(e);
    const no = mapPt(basePl.o), nx0 = mapVec(basePl.x), ny0 = mapVec(basePl.y);
    const lx = Math.hypot(nx0.x, nx0.y, nx0.z) || 1, ly = Math.hypot(ny0.x, ny0.y, ny0.z) || 1;
    const nx = { x: nx0.x / lx, y: nx0.y / lx, z: nx0.z / lx }, ny = { x: ny0.x / ly, y: ny0.y / ly, z: ny0.z / ly };
    if (!hasPlane(e) && Math.abs(no.z) < 1e-7 && Math.abs(nx.z) < 1e-7 && Math.abs(ny.z) < 1e-7) {
      return transform(e, [nx.x * s, nx.y * s, ny.x * s, ny.y * s, no.x, no.y]);
    }
    t.plane = { o: no, x: nx, y: ny };
    return t;
  }

  /* ================= Stretch ================= */
  function stretch(e, r, dx, dy) {
    const lv = hasPlane(e) ? levelOf(e) : null;      // at a height: as if it lay on the ground
    if (lv) { const f = { ...e, plane: undefined }, q = stretch(lv.m ? transform(f, lv.m) : f, r, dx, dy); q.plane = levelPlane(lv.z); return q; }
    const t = clone(e);
    if (e.type === 'solid') {
      const b = bbox(e), cx = (b.x1 + b.x2) / 2, cy = (b.y1 + b.y2) / 2;
      if (G.inRect(P(cx, cy), r) && typeof window !== 'undefined' && window.Solid3D) t.m = Solid3D.applyAffine(e.m, G.mTranslate(dx, dy));
      return t;
    }
    if (e.type === 'helix') { if (G.inRect(P(e.cx, e.cy), r)) { t.cx += dx; t.cy += dy; } return t; }
    if (hasPlane(e)) {
      const dl = planeFrom3D({ o: { x: 0, y: 0, z: 0 }, x: e.plane.x, y: e.plane.y }, { x: dx, y: dy, z: 0 });
      const mvW = (q) => { const w = planeTo3D(e.plane, q); return G.inRect(P(w.x, w.y), r) ? P(q.x + dl.x, q.y + dl.y) : P(q.x, q.y); };
      if (e.type === 'line') {
        const n = planeNorm3(e.plane); if (Math.abs(n.x * dx + n.y * dy) > 1e-9 * (Math.abs(dx) + Math.abs(dy))) { const go = (x, y) => { const w = planeTo3D(e.plane, P(x, y)); return G.inRect(P(w.x, w.y), r) ? { x: w.x + dx, y: w.y + dy, z: w.z } : w; }, { plane, ...rest } = t; return lineInSpace(go(e.x1, e.y1), go(e.x2, e.y2), rest); }      // it leaves its plane
        const a = mvW(P(e.x1, e.y1)), b = mvW(P(e.x2, e.y2)); Object.assign(t, { x1: a.x, y1: a.y, x2: b.x, y2: b.y }); return t; }
      if (['pline', 'leader', 'spline', 'trace2d', 'solid2d', 'mline', 'wipeout'].includes(e.type)) { t.pts = e.pts.map(mvW); return t; }
      const c0 = planeTo3D(e.plane, P(e.cx != null ? e.cx : (e.x || 0), e.cy != null ? e.cy : (e.y || 0)));
      if (G.inRect(P(c0.x, c0.y), r)) return transformInPlane(e, G.mTranslate(dx, dy));
      return t;
    }
    const inR = (x, y) => G.inRect(P(x, y), r);
    const mv = (o, kx, ky) => { if (inR(o[kx], o[ky])) { o[kx] += dx; o[ky] += dy; } };
    switch (e.type) {
      case 'line': mv(t, 'x1', 'y1'); mv(t, 'x2', 'y2'); break;
      case 'pline': case 'leader': case 'spline': t.pts = e.pts.map((p) => (inR(p.x, p.y) ? P(p.x + dx, p.y + dy) : P(p.x, p.y)));
        if (e.branches) t.branches = e.branches.map((b) => b.map((p) => (inR(p.x, p.y) ? P(p.x + dx, p.y + dy) : P(p.x, p.y)))); break;
      case 'poly3d': t.pts = e.pts.map((p) => (inR(p.x, p.y) ? { x: p.x + dx, y: p.y + dy, z: p.z || 0 } : { ...p })); break;
      case 'trace2d': case 'solid2d': case 'mline': t.pts = e.pts.map((p) => (inR(p.x, p.y) ? P(p.x + dx, p.y + dy) : P(p.x, p.y))); break;
      case 'attdef': case 'table': case 'image': case 'point': case 'xline': case 'ray': mv(t, 'x', 'y'); break;
      case 'wipeout': t.pts = e.pts.map((p) => (inR(p.x, p.y) ? P(p.x + dx, p.y + dy) : P(p.x, p.y))); break;
      case 'region': t.loops = e.loops.map((l) => l.map((p) => (inR(p.x, p.y) ? P(p.x + dx, p.y + dy) : P(p.x, p.y)))); break;
      case 'vport': mv(t, 'x1', 'y1'); mv(t, 'x2', 'y2'); if (t.x1 > t.x2) [t.x1, t.x2] = [t.x2, t.x1]; if (t.y1 > t.y2) [t.y1, t.y2] = [t.y2, t.y1]; break;
      case 'hatch': if (e.loops.every((l) => l.every((p) => inR(p.x, p.y)))) return transform(e, G.mTranslate(dx, dy)); t.loops = e.loops.map((l) => l.map((p) => (inR(p.x, p.y) ? P(p.x + dx, p.y + dy) : P(p.x, p.y)))); break;
      case 'circle': case 'arc': case 'ellipse': mv(t, 'cx', 'cy'); break;
      case 'text': case 'mtext': case 'insert': mv(t, 'x', 'y'); break;
      case 'gdtol': case 'datum': mv(t, 'x', 'y'); if (t.leader && inR(t.leader.x, t.leader.y)) t.leader = P(t.leader.x + dx, t.leader.y + dy); break;
      case 'dim':
        if (e.kind === 'rad' || e.kind === 'dia' || e.kind === 'ord') { mv(t, 'x1', 'y1'); mv(t, 'ox', 'oy'); }
        else if (e.kind === 'arcl') { mv(t, 'cx', 'cy'); mv(t, 'ox', 'oy'); if (t.tpx != null) mv(t, 'tpx', 'tpy'); }
        else if (e.kind === 'ang') { mv(t, 'vx', 'vy'); mv(t, 'x1', 'y1'); mv(t, 'x2', 'y2'); mv(t, 'ox', 'oy'); if (t.tpx != null) mv(t, 'tpx', 'tpy'); }
        else { mv(t, 'x1', 'y1'); mv(t, 'x2', 'y2'); mv(t, 'ox', 'oy'); if (t.tpx != null) mv(t, 'tpx', 'tpy'); }
        keepDimText(e, t);
        break;
    }
    return t;
  }

  /* ================= Offset ================= */
  function offset(e, d, side) {
    if (hasBulges(e)) e = flatPline(e);
    if (e.type === 'spline') e = { ...e, type: 'pline', pts: splinePts(e) }; e = openCurve(e);
    const t = clone(e);
    delete t.id;
    switch (e.type) {
      case 'line': {
        const a = P(e.x1, e.y1), b = P(e.x2, e.y2);
        const n = G.perp(G.norm(G.sub(b, a)));
        const sg = G.dot(G.sub(side, a), n) >= 0 ? 1 : -1;
        Object.assign(t, { x1: a.x + n.x * d * sg, y1: a.y + n.y * d * sg, x2: b.x + n.x * d * sg, y2: b.y + n.y * d * sg });
        return t;
      }
      case 'circle': case 'arc': {
        const out = G.dist(side, P(e.cx, e.cy)) > e.r;
        t.r = e.r + (out ? d : -d);
        return t.r > 1e-9 ? t : null;
      }
      case 'pline': {
        const pts = e.pts, segs = prims(e);
        if (!segs.length) return null;
        let best = 0, bd = Infinity;
        segs.forEach((s, i) => { const dd = G.distPtSeg(side, s.a, s.b); if (dd < bd) { bd = dd; best = i; } });
        const bs = segs[best];
        const sg = G.cross(G.sub(bs.b, bs.a), G.sub(side, bs.a)) >= 0 ? 1 : -1;
        const off = segs.map((s) => {
          const n = G.mul(G.perp(G.norm(G.sub(s.b, s.a))), d * sg);
          return { a: G.add(s.a, n), b: G.add(s.b, n) };
        });
        const join = (s1, s2) => { const r = G.llInt(s1.a, s1.b, s2.a, s2.b); return r ? r.p : s2.a; };
        const n = pts.length;
        const np = [];
        for (let i = 0; i < n; i++) {
          if (e.closed) np.push(join(off[(i - 1 + off.length) % off.length], off[i % off.length]));
          else if (i === 0) np.push(off[0].a);
          else if (i === n - 1) np.push(off[off.length - 1].b);
          else np.push(join(off[i - 1], off[i]));
        }
        t.pts = np;
        return t;
      }
    }
    return null;
  }

  /* ================= Explode ================= */
  function explode(e) {
    const base = { layer: e.layer };
    for (const k of ['color', 'lt', 'lw', 'trueColor']) if (e[k] != null) base[k] = e[k];
    if (hasPlane(e)) base.plane = clone(e.plane);
    if (e.type === 'insert' && heavyDefs.has(blockSource()[e.name])) return null;      // (its objects do not fit into any drawing)
    if (e.type === 'insert') {
      const pl = hasPlane(e) ? e.plane : e.z ? levelPlane(e.z) : null, solid = (k) => k.type === 'solid' || k.type === 'helix';
      return children(e).map((k) => {
        const t = clone(k); delete t.id; if (!pl || solid(k)) return t;
        if (k.type === 'poly3d') { t.pts = k.pts.map((p) => spaceOf(pl, p)); return t; }
        if (k.type === 'insert' && !hasPlane(k) && !hasPlane(e)) { t.z = (k.z || 0) + e.z; return t; }
        t.plane = clone(hasPlane(k) || k.z ? planeOnPlane(pl, hasPlane(k) ? k.plane : levelPlane(k.z)) : pl); delete t.z; return t;
      });
    }
    if (e.type === 'trace2d' || e.type === 'solid2d') return [{ ...base, type: 'hatch', pattern: 'SOLID', loops: [e.pts.map((q) => P(q.x, q.y))] }];
    if (e.type === 'poly3d') return [{ ...base, type: 'pline', closed: !!e.closed, pts: e.pts.map((q) => P(q.x, q.y)) }];
    if (e.type === 'ellipse') return [{ ...base, type: 'pline', closed: e.a1 == null, pts: ellipsePts(e, 96) }];
    if (e.type === 'spline') return [{ ...base, type: 'pline', closed: !!e.closed, pts: splinePts(e) }];
    if (e.type === 'attdef') return [{ ...base, type: 'text', x: e.x, y: e.y, h: e.h, rot: e.rot || 0, text: e.def || e.tag, align: e.align || 'left', style: e.style }];
    if (e.type === 'mtext') return mtextPrims(e).map((pr) => ({ ...base, type: 'text', x: pr.p.x, y: pr.p.y, h: pr.h, rot: pr.rot, text: pr.s, align: pr.align }));
    if (e.type === 'hatch') {
      if (e.pattern === 'SOLID' && !e.pat) return null;
      return hatchSegs(e).map((s) => ({ ...base, type: 'line', x1: s.a.x, y1: s.a.y, x2: s.b.x, y2: s.b.y }));
    }
    if (e.type === 'gdtol' || e.type === 'datum') {
      return prims(e).map((pr) => {
        if (pr.k === 'seg') return { ...base, type: 'line', x1: pr.a.x, y1: pr.a.y, x2: pr.b.x, y2: pr.b.y };
        if (pr.k === 'text') return { ...base, type: 'text', x: pr.p.x, y: pr.p.y, h: pr.h, rot: pr.rot, text: pr.s, align: pr.align };
        if (pr.k === 'circ') return { ...base, type: 'circle', cx: pr.c.x, cy: pr.c.y, r: pr.r };
        if (pr.k === 'arc') return { ...base, type: 'arc', cx: pr.c.x, cy: pr.c.y, r: pr.r, a1: pr.a1, a2: pr.a2 };
        if (pr.k === 'tri') return { ...base, type: 'hatch', pattern: 'SOLID', loops: [pr.pts.map((q) => P(q.x, q.y))] };
        return null;
      }).filter(Boolean);
    }
    if (!['pline', 'dim', 'leader', 'table'].includes(e.type)) return null;
    return prims(e).map((pr) => {
      if (pr.k === 'seg') return { ...base, type: 'line', x1: pr.a.x, y1: pr.a.y, x2: pr.b.x, y2: pr.b.y };
      if (pr.k === 'arc') return { ...base, type: 'arc', cx: pr.c.x, cy: pr.c.y, r: pr.r, a1: pr.a1, a2: pr.a2 };
      if (pr.k === 'text') return { ...base, type: 'text', x: pr.p.x, y: pr.p.y, h: pr.h, rot: pr.rot, text: pr.s, align: pr.align };
      if (pr.k === 'tri') return { ...base, type: 'hatch', pattern: 'SOLID', loops: [pr.pts.map((p) => P(p.x, p.y))] };
      return null;
    }).filter(Boolean);
  }

  /* ================= Measurements ================= */
  function length(e) {
    switch (e.type) {
      case 'line': return G.dist(P(e.x1, e.y1), P(e.x2, e.y2));
      case 'pline': case 'spline': return prims(e).reduce((s, p) => s + (p.k === 'arc' ? p.r * G.arcSpan(p.a1, p.a2) : G.dist(p.a, p.b)), 0);
      case 'poly3d': { let s = 0; const dz = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0)); for (let i = 0; i < e.pts.length - 1; i++) s += dz(e.pts[i], e.pts[i + 1]); if (e.closed && e.pts.length > 2) s += dz(e.pts[e.pts.length - 1], e.pts[0]); return s; }
      case 'mline': return prims(e).reduce((s, p) => s + (p.k === 'seg' ? G.dist(p.a, p.b) : 0), 0);
      case 'circle': return G.TAU * e.r;
      case 'arc': return G.arcSpan(e.a1, e.a2) * e.r;
      case 'ellipse': {
        if (e.a1 != null) {
          // Simpson integration of the parametric speed on the open sweep.
          const step = ellipseSpan(e) / 512;
          let sum = 0;
          for (let i = 0; i <= 512; i++) {
            const u = e.a1 + i * step;
            sum += (i === 0 || i === 512 ? 1 : i % 2 ? 4 : 2) * Math.hypot(e.ra * Math.sin(u), e.rb * Math.cos(u));
          }
          return sum * step / 3;
        }
        const a = e.ra, b = e.rb, h = ((a - b) / (a + b)) ** 2; return Math.PI * (a + b) * (1 + 3 * h / (10 + Math.sqrt(4 - 3 * h))); }
    }
    return 0;
  }
  /* closed outline of an entity as a polygon (for hatch boundaries), or null */
  function closedPolygon(e) {
    if (e.type === 'region') return e.loops[0].map((p) => P(p.x, p.y));
    if (e.type === 'wipeout') return e.pts.map((p) => P(p.x, p.y));
    if (hasBulges(e)) e = flatPline(e);
    if (e.type === 'spline' && e.closed) return splinePts(e);
    if (e.type === 'pline' && e.closed && e.pts.length >= 3) return e.pts.map((p) => P(p.x, p.y));
    if (e.type === 'pline' && e.pts.length >= 4 && G.dist(e.pts[0], e.pts[e.pts.length - 1]) < 1e-9) return e.pts.slice(0, -1).map((p) => P(p.x, p.y));
    if (e.type === 'circle') return arcPts(P(e.cx, e.cy), e.r, 0, G.TAU, 96).slice(0, -1);
    if (e.type === 'ellipse' && e.a1 == null) return ellipsePts(e, 96);
    return null;
  }

  return {
    clone, fmt, measure, prims, tess, tessAll, textRect, bbox, hitDist, hitDistInfo, insideRect, crossesRect, snaps, grips,
    transform, transformInPlane, stretch, offset, explode, length, dimGeom, angGeom, dimValue, ellipsePts, openCurve, lineVsPrim, circleVsPrim, primInts,
    keepDimText, leaves, geomPrims, readable, ctrlCodes, dynEnts, flattenDyn, arrMatrices, arrLevelPlanes, flattenArr, safeBlockNames, fieldText, isAnno, setAnnoFactor, annoFactor, bakeAnno, nearestOn, perpPoints, tanPoints, children, usesBlock, hatchArea, pointInLoops, closedPolygon, wrapLines, richTextPrims,
    len: (v) => fmt(v), mm: () => 1, area: (v) => fmt(v) + ' mm²', volume: (v) => fmt(v) + ' mm³',      // units.js puts the unit of the drawing here
    read: (s) => parseFloat(s), mass: (v, rho) => (v * rho >= 1000 ? `${fmt(v * rho / 1000)} kg` : `${fmt(v * rho)} g`), density: (rho) => `${+(rho * 1000).toFixed(4)} g/cm³`, sized,
    bulgeArc, segAt, plineFlat, flatPline, hasBulges, splinePts, splineBeziers, tableCellAt, tableSize, guardBlocks, letterScale, fix, isRichCell: (s) => CELL_CODES.test(s), tstyle, styleLook, faceOf, fontCss, shxOf: resolveShx, dimStyleOf, addFonts, fontNames, dimExtra, dimNum, dimAngText: fmtAng, dimLabel, dimTolerance, arrowShape, insertMatrix, invAff, attribItems, referencedBlocks, collectBlockDefs, GDT_SYMBOLS, gdtolText,
    radJogOf, planGrips, hasPlane, planPrims, levelOf, isRaised, levelPlane, spaceOf, planeOnPlane, planeIn, isTall, planeFromPlan, axesFor, dxfSpace, lineInSpace, placedKids, planeTo3D, planeFrom3D, planeNormal3: planeNorm3, displayPrims, viewPrims, dimPicture, dimPicSig, sealDimPictures,
    setStyleSource(fn) { styleSource = fn; },
    get precision() { return precision; }, set precision(v) { precision = v; },
    setBlockSource(fn) { blockSource = fn; },
  };
})();
