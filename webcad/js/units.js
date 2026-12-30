// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Drawing units: what one unit of a drawing is (doc.units: mm, cm, m, in, ft), how its lengths are written (doc.lunits: decimal, fractional,
 * feet and inches with fractions or decimals, scientific) and how typed lengths, angles and points are read:
 *   5'6-1/2"   3/4   2-3/8"   12'   25mm   1.5in   45d30'15"   N30d15'E   0.5r   50g
 * A length with a mark (' " mm cm m in ft) is turned into the unit of the drawing; without a mark it is in drawing units.
 * Everything Cadora makes to a real size (paper, fasteners, threads, weights, STEP files) asks here for the millimetres of one unit. */
'use strict';
const Units = (() => {
  const MM = { mm: 1, cm: 10, m: 1000, in: 25.4, ft: 304.8 }, NAME = { mm: 'millimetres', cm: 'centimetres', m: 'metres', in: 'inches', ft: 'feet' };
  const FORMATS = { decimal: 'Decimal', fractional: 'Fractions (3 1/2)', architectural: 'Feet and inches, fractions (5\'-6 1/2")', engineering: 'Feet and inches, decimals (5\'-6.50")', scientific: 'Scientific (1.55E+01)' };
  /* the ways a new drawing can be set up; S: the settings that go with it (sizes in drawing units), span: width of the empty drawing on the screen */
  const KINDS = {
    mm: { name: 'Millimetres', units: 'mm', span: 300, S: { gridSize: 10, snapSize: 10, precision: 2, textHeight: 2.5, dimHeight: 2.5, offsetDist: 10, filletRadius: 0, chamferDist: 5, chamferDist2: null, ltScale: 1, lastHeight: 10, hatchScale: 1, dimStyle: 'ISO-25' } },
    cm: { name: 'Centimetres', units: 'cm', span: 300, S: { gridSize: 10, snapSize: 5, precision: 1, textHeight: 2.5, dimHeight: 2.5, offsetDist: 10, filletRadius: 0, chamferDist: 1, chamferDist2: null, ltScale: 1, lastHeight: 10, hatchScale: 1, dimStyle: 'ISO-25' } },
    m: { name: 'Metres', units: 'm', span: 30, S: { gridSize: 1, snapSize: 0.5, precision: 3, textHeight: 0.25, dimHeight: 0.25, offsetDist: 0.2, filletRadius: 0, chamferDist: 0.1, chamferDist2: null, ltScale: 0.1, lastHeight: 1, hatchScale: 0.1, dimStyle: 'Metres' }, style: { txt: 0.25, asz: 0.25, exo: 0.06, exe: 0.12, dec: 2 } },
    in: { name: 'Inches', units: 'in', span: 12, S: { gridSize: 0.5, snapSize: 0.25, precision: 3, textHeight: 0.125, dimHeight: 0.125, offsetDist: 0.5, filletRadius: 0, chamferDist: 0.125, chamferDist2: null, ltScale: 0.04, lastHeight: 1, hatchScale: 0.04, dimStyle: 'Inches' }, style: { txt: 0.125, asz: 0.125, exo: 0.0625, exe: 0.125, dec: 3, zsup: 'lead' } },
    ftin: { name: 'Feet and inches', units: 'in', lunits: 'architectural', lprec: 4, span: 480, S: { gridSize: 12, snapSize: 6, precision: 2, textHeight: 6, dimHeight: 6, offsetDist: 6, filletRadius: 0, chamferDist: 6, chamferDist2: null, ltScale: 2, lastHeight: 96, hatchScale: 2, dimStyle: 'Feet and inches' }, style: { txt: 0.125, asz: 0.125, exo: 0.0625, exe: 0.125, dec: 4, scale: 48, arrow: 'oblique', ufmt: 'architectural' } },
    ft: { name: 'Feet, decimal', units: 'ft', span: 400, S: { gridSize: 10, snapSize: 5, precision: 2, textHeight: 2, dimHeight: 2, offsetDist: 10, filletRadius: 0, chamferDist: 2, chamferDist2: null, ltScale: 0.8, lastHeight: 8, hatchScale: 0.8, dimStyle: 'Feet' }, style: { txt: 2, asz: 2, exo: 0.6, exe: 1.2, dec: 2 } },
  };
  const KEYS = Object.keys(KINDS.mm.S);
  let source = () => null;
  const cur = (d) => d || source() || {};
  const of = (d) => (MM[cur(d).units] ? cur(d).units : 'mm'), mm = (d) => MM[of(d)], imperial = (d) => of(d) === 'in' || of(d) === 'ft';
  const format = (d) => (FORMATS[cur(d).lunits] ? cur(d).lunits : 'decimal'), kindOf = (d) => (of(d) === 'in' && ['architectural', 'engineering'].includes(format(d)) ? 'ftin' : of(d));
  /* how many of this drawing's units one unit of another drawing is; 1 where the other one does not say */
  const factor = (from, d) => (MM[from] ? MM[from] / mm(d) : 1);

  /* ---- reading ---- */
  const marks = (s) => String(s).replace(/[\u2019\u2032\u00b4`]/g, "'").replace(/[\u201d\u2033]/g, '"').replace(/''/g, '"').replace(/\u2212/g, '-');
  const NUM = '(?:\\d+\\.?\\d*|\\.\\d+)(?:e[-+]?\\d+)?', LEN = new RegExp(`^([-+]?)(?:(${NUM})'[- ]?)?(?:(${NUM})(?:[- ](\\d+)/(\\d+))?|(\\d+)/(\\d+))?("|mm|cm|in|ft|m)?$`, 'i');
  function parse(text, d) {
    const s = marks(text).trim().replace(/\s+/g, ' ').replace(/ (?=["a-z])/gi, ''), t = s.match(LEN); if (!t || !/\d/.test(s)) return null;
    const [, sign, ft, whole, n1, d1, n2, d2, mark] = t, frac = (n, q) => (+q ? +n / +q : NaN), u = mark && mark.toLowerCase();
    let v = (whole ? +whole : 0) + (n1 ? frac(n1, d1) : 0) + (n2 ? frac(n2, d2) : 0);
    if (ft != null) { if (u && u !== '"' && u !== 'in') return null; v = (+ft * 12 + v) * 25.4 / mm(d); } else if (u) v = v * (u === '"' ? 25.4 : MM[u]) / mm(d);
    if (ft != null || u) v = +v.toPrecision(13);      // 3.5 in = 88.9 mm, not 88.89999999999999
    v = sign === '-' ? -v : v; return Number.isFinite(v) ? v : null;
  }
  const DMS = /^(\d+(?:\.\d*)?|\.\d+)(?:[d\u00b0](?:(\d+(?:\.\d*)?)'(?:(\d+(?:\.\d*)?)")?)?)?$/i;
  /* degrees */
  function angle(text) {
    const s = marks(text).replace(/\s+/g, ''), dms = (t) => { const p = t.match(DMS); return p ? +p[1] + (+p[2] || 0) / 60 + (+p[3] || 0) / 3600 : null; }, b = s.match(/^([NS])(.+)([EW])$/i);
    if (b) { const a = dms(b[2]); if (a == null) return null; const n = /n/i.test(b[1]), e = /e/i.test(b[3]); return n ? (e ? 90 - a : 90 + a) : e ? 270 + a : 270 - a; }
    const p = s.match(/^([-+]?)(.+)$/); if (!p) return null; const g = p[2].match(new RegExp(`^(${NUM})([gr])$`, 'i')); let v = g ? +g[1] * (/g/i.test(g[2]) ? 0.9 : 180 / Math.PI) : new RegExp(`^${NUM}$`, 'i').test(p[2]) ? +p[2] : dms(p[2]);
    return v == null ? null : p[1] === '-' ? -v : v;
  }
  /* a typed point: x,y  x,y,z  d<a  d<a,z  d<a<b, with @ before it from the last point and # or nothing from the origin.
   * { rel, xyz: [x, y, z|null] } or { rel, d, a, b|null, z|null }; null when it is something else */
  function point(text, d) {
    let t = marks(text).trim().replace(/(\d)\s+(?=\d+\/\d)/g, '$1-').replace(/\s+/g, ''); const rel = t[0] === '@'; if (rel || t[0] === '#') t = t.slice(1);
    if (rel && !t) return { rel, xyz: [0, 0, null] };
    if (t.includes('<')) {
      const p = t.split('<'), D = parse(p[0], d); if (D == null || p.length > 3) return null; if (p.length === 3) { const a = angle(p[1]), b = angle(p[2]); return a == null || b == null ? null : { rel, d: D, a, b, z: null }; }
      const q = p[1].split(','), a = angle(q[0]), z = q.length > 1 ? parse(q[1], d) : null; return a == null || q.length > 2 || (q.length === 2 && z == null) ? null : { rel, d: D, a, b: null, z };
    }
    const c = t.split(','); if (c.length < 2 || c.length > 3) return null; const v = c.map((x) => parse(x, d)); return v.some((x) => x == null) ? null : { rel, xyz: [v[0], v[1], c.length > 2 ? v[2] : null] };
  }

  /* ---- writing ---- */
  const prec = (d) => (cur(d).lprec == null ? 4 : Math.max(0, Math.min(8, Math.round(+cur(d).lprec) || 0)));
  function len(v, d) {
    const f = format(d); if (f === 'decimal') return Ent.fmt(v); if (f === 'scientific') return Ent.dimNum(v, { ufmt: 'scientific', rnd: 0 }, Ent.precision);
    return Ent.dimNum(f === 'fractional' ? v : v * mm(d) / 25.4, { ufmt: f, rnd: 0 }, f === 'engineering' ? Ent.precision : prec(d));
  }
  const area = (v, d) => { const u = of(d); return `${Ent.fmt(v)} ${u}²${u === 'in' && format(d) !== 'decimal' ? ` (${Ent.fmt(v / 144)} ft²)` : ''}`; };
  const volume = (v, d) => { const u = of(d); return `${Ent.fmt(v)} ${u}³${u === 'in' && format(d) !== 'decimal' ? ` (${Ent.fmt(v / 1728)} ft³)` : ''}`; };
  /* weight of a volume in drawing units; rho in g/mm³ */
  const LB = 453.59237, grams = (v, rho, d) => v * rho * mm(d) ** 3;
  function mass(g, d) {
    const si = g >= 1000 ? `${Ent.fmt(g / 1000)} kg` : `${Ent.fmt(g)} g`; if (!imperial(d)) return si;
    const lb = g / LB; return `${lb >= 1 ? `${Ent.fmt(lb)} lb` : `${Ent.fmt(lb * 16)} oz`} (${si})`;
  }
  const density = (rho, d) => `${+(rho * 1000).toFixed(4)} g/cm³${imperial(d) ? ` (${(rho * 16387.064 / LB).toFixed(4)} lb/in³)` : ''}`;
  const label = (d) => { const f = format(d), u = of(d); return f === 'architectural' ? `ft-in 1/${2 ** prec(d)}"` : f === 'engineering' ? 'ft-in 0' + (Ent.precision ? '.' + '0'.repeat(Ent.precision) : '') : f === 'fractional' ? `${u} 1/${2 ** prec(d)}` : `${u} ${(0).toFixed(Ent.precision)}`; };

  /* ---- scales of paper: 1:50, 1/4"=1'-0" ; ratio = paper size / real size ---- */
  const scale = (s) => { const t = marks(s).trim(), m = t.match(/^([\d.]+)\s*:\s*([\d.]+)$/); if (m) return +m[1] > 0 && +m[2] > 0 ? +m[1] / +m[2] : null; const p = t.split('='); if (p.length !== 2) return null; const a = parse(p[0], { units: 'mm' }), b = parse(p[1], { units: 'mm' }); return a > 0 && b > 0 ? a / b : null; };
  const RATIOS = ['1:1', '1:2', '1:5', '1:10', '1:20', '1:25', '1:50', '1:100', '1:200', '1:250', '1:500', '1:1000', '1:2000', '1:5000', '2:1', '5:1', '10:1'];
  const FOOT = ['3"=1\'-0"', '1-1/2"=1\'-0"', '1"=1\'-0"', '3/4"=1\'-0"', '1/2"=1\'-0"', '3/8"=1\'-0"', '1/4"=1\'-0"', '3/16"=1\'-0"', '1/8"=1\'-0"', '3/32"=1\'-0"', '1/16"=1\'-0"', '1"=10\'', '1"=20\'', '1"=30\'', '1"=40\'', '1"=50\'', '1"=60\'', '1"=100\''];
  const scales = (d) => (kindOf(d) === 'ftin' || of(d) === 'ft' ? ['1:1', ...FOOT, ...RATIOS.slice(1)] : of(d) === 'in' ? ['1:1', '1:2', '1:4', '1:8', '1:10', '1:16', '1:20', '1:50', '1:100', '2:1', '4:1', '8:1', '10:1', ...FOOT] : RATIOS);
  const scaleName = (k, d) => { const l = scales(d).find((s) => Math.abs(scale(s) / k - 1) < 1e-6); return l || (k >= 1 ? `${+k.toFixed(4)}:1` : `1:${+(1 / k).toFixed(4)}`); };

  /* ---- a drawing gets its unit ---- */
  function setUp(doc, kind, styles) {
    const K = KINDS[kind] || KINDS.mm; doc.units = K.units; if (K.lunits) { doc.lunits = K.lunits; doc.lprec = K.lprec; } else { delete doc.lunits; delete doc.lprec; }
    return addStyle(doc, kind, styles);
  }
  function addStyle(doc, kind, styles) {      // the dimension style with sizes that suit the unit
    const K = KINDS[kind] || KINDS.mm, n = K.S.dimStyle; if (K.style && doc.dimStyles && !Object.hasOwn(doc.dimStyles, n)) doc.dimStyles = { ...doc.dimStyles, [n]: { ...(styles || DEFAULT_DIM_STYLES)().Standard, ...K.style } }; return doc;
  }
  /* what a DXF or DWG file says: $INSUNITS, and feet and inches count in inches where the file names no unit */
  function fromHeader(units, h) {
    const o = {}, f = { 1: 'scientific', 3: 'engineering', 4: 'architectural', 5: 'fractional' }[+(h || {}).$LUNITS]; if (MM[units]) o.units = units; else if (f === 'engineering' || f === 'architectural') o.units = 'in';
    if (f) { o.lunits = f; const p = +h.$LUPREC; o.lprec = Number.isFinite(p) ? Math.max(0, Math.min(8, p)) : 4; } return o;
  }
  const toHeader = (d) => ({ lunits: { scientific: 1, decimal: 2, engineering: 3, architectural: 4, fractional: 5 }[format(d)], luprec: ['architectural', 'fractional'].includes(format(d)) ? prec(d) : null });
  const setSource = (f) => { source = f; };
  Object.assign(Ent, { read: (s) => { const v = parse(s); return v == null ? NaN : v; }, len: (v) => len(v), mm: () => mm(), area: (v) => area(v), volume: (v) => volume(v), mass: (v, rho) => mass(grams(v, rho)), density: (rho) => density(rho) });
  return { MM, NAME, FORMATS, KINDS, KEYS, of, mm, imperial, format, kindOf, factor, parse, angle, point, len, prec, area, volume, grams, mass, density, label, scale, scales, scaleName, setUp, addStyle, fromHeader, toHeader, setSource };
})();
if (typeof window !== 'undefined') window.Units = Units;
