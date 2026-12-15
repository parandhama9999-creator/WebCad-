// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Dimension style settings of the style dialog's tabs: line and text colours, hidden extension / dimension
   line halves, separate arrowheads, centre marks, text gap / frame / direction, number format, angle format,
   alternate units, baseline spacing, and DXF round trip.
   Run with: node webcad/tests/dim-style-tabs.test.js */
'use strict';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const vm = require('vm');
global.window = global;
for (const rel of ['geometry.js', 'mtext.js', 'entities.js', 'io.js', 'dxf2000.js']) {
  const full = path.join(__dirname, '..', 'js', rel);
  vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: full });
}
let pass = 0;
const ok = (c, m) => { assert.ok(c, m); pass++; console.log('ok -', m); };
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;
let styles = DEFAULT_DIM_STYLES();
Ent.setStyleSource(() => ({ textStyles: DEFAULT_TEXT_STYLES(), dimStyles: styles }));
const setStyle = (o) => { styles = { ...DEFAULT_DIM_STYLES(), Standard: { ...DEFAULT_DIM_STYLES().Standard, ...o } }; };
const lin = (x = {}) => ({ id: 1, type: 'dim', x1: 0, y1: 0, x2: 60, y2: 0, ox: 30, oy: -14, rot: 0, dimstyle: 'Standard', ...x });
const segs = (e) => Ent.prims(e).filter((p) => p.k === 'seg');
const texts = (e) => Ent.prims(e).filter((p) => p.k === 'text');

// ---- defaults keep the old look
setStyle({});
const base = Ent.prims(lin());
ok(base.every((p) => !p.color), 'no style colours: nothing is recoloured');
ok(segs(lin()).length >= 3, 'a linear dimension: two extension lines and the dimension line');

// ---- colours
setStyle({ clrD: '#ff0000', clrE: '#00ff00', clrT: '#0000ff' });
const c1 = Ent.prims(lin());
ok(c1.filter((p) => p.k === 'text').every((p) => p.color === '#0000ff'), 'text colour applies to the text');
ok(c1.filter((p) => p.role === 'e').length === 2 && c1.filter((p) => p.role === 'e').every((p) => p.color === '#00ff00'), 'extension line colour applies to the 2 extension lines');
ok(c1.filter((p) => p.k === 'tri' || (p.k === 'seg' && p.role !== 'e')).every((p) => p.color === '#ff0000'), 'dimension line colour applies to the line and arrowheads');

// ---- hidden parts
setStyle({ se1: true });
ok(Ent.prims(lin()).filter((p) => p.role === 'e').length === 1, 'hide extension line 1: one extension line left');
setStyle({ se1: true, se2: true });
ok(Ent.prims(lin()).filter((p) => p.role === 'e').length === 0, 'hide both extension lines');
setStyle({ sd1: true });
{
  const d = segs(lin()).filter((p) => p.role !== 'e');
  ok(d.length === 1 && near(d[0].a.x, 30) && near(d[0].b.x, 60), 'hide dimension line first half: only the second half (30..60) is drawn');
}
setStyle({ sd1: true, sd2: true });
ok(segs(lin()).filter((p) => p.role !== 'e').length === 0, 'hide both halves: no dimension line');

// ---- arrowheads
setStyle({ arrow: 'closed', arrow2: 'dot' });
{
  const pr = Ent.prims(lin());
  ok(pr.some((p) => p.k === 'tri') && pr.some((p) => p.k === 'fill'), 'first arrowhead closed, second a dot');
}
setStyle({ arrow: 'oblique', arrow2: '' });
ok(Ent.prims(lin()).filter((p) => p.k === 'seg' && p.role !== 'e').length === 3, 'second arrowhead (same as first) oblique: line + 2 ticks');

// ---- centre mark on radius / diameter
const rad = (x = {}) => ({ id: 2, type: 'dim', kind: 'rad', x1: 0, y1: 0, r: 10, ox: 20, oy: 5, dimstyle: 'Standard', ...x });
setStyle({});
const n0 = segs(rad()).length;
setStyle({ cen: 2 });
const m = segs(rad()).filter((p) => near(p.a.x, -2) || near(p.a.y, -2));
ok(segs(rad()).length === n0 + 2 && m.length === 2, 'centre mark: a cross of size 2');
setStyle({ cen: -2 });
ok(segs(rad()).some((p) => near(p.a.x, -12) && near(p.b.x, 12)), 'negative size: centre lines reach beyond the circle');

// ---- text gap, frame, direction
setStyle({});
const y0 = texts(lin())[0].p.y;
setStyle({ gap: 3 });
ok(texts(lin())[0].p.y > y0 + 0.5, 'a larger text distance lifts the text');
setStyle({ frame: true });
ok(segs(lin()).filter((p) => p.role === 't').length === 4, 'frame: a box of 4 lines around the text');
setStyle({ talign: 'horizontal' });
const vdim = lin({ x1: 0, y1: 0, x2: 0, y2: 40, ox: -10, oy: 20, rot: Math.PI / 2 });
ok(near(texts(vdim)[0].rot, 0), 'text direction "always horizontal" on a vertical dimension');
setStyle({});
ok(!near(texts(vdim)[0].rot, 0), 'default: text follows the vertical dimension line');
setStyle({ tad: 'below' });
setStyle({ tad: 'below' });
ok(texts(lin())[0].p.y < y0 - 1, 'text below the dimension line');

// ---- number format
const lab = (o, v = 12.5, kind) => { setStyle(o); return Ent.dimLabel(lin({ x2: v, ox: v / 2 }), undefined, false); };
ok(lab({ dec: 2 }) === '12.50', 'decimal, 2 places');
ok(lab({ dec: 2, dsep: ',' }) === '12,50', 'decimal separator comma');
ok(lab({ dec: 2, zsup: 'trail' }) === '12.5', 'trailing zero suppression');
ok(lab({ dec: 2, zsup: 'lead' }, 0.5) === '.50', 'leading zero suppression');
ok(lab({ dec: 2, rnd: 0.5 }, 12.3) === '12.50', 'round off to 0.5');
ok(lab({ dec: 1, ufmt: 'scientific' }, 1250) === '1.3E+3', 'scientific');
ok(lab({ dec: 3, ufmt: 'fractional' }, 2.75) === '2 3/4', 'fractional');
ok(lab({ dec: 4, ufmt: 'architectural' }, 30.5) === '2\'-6 1/2"', 'architectural');
ok(lab({ dec: 2, ufmt: 'engineering' }, 30.5) === '2\'-6.5"', 'engineering');
ok(lab({ dec: 2, prefix: '~', suffix: ' mm' }) === '~12.50 mm', 'prefix and suffix still work');

// ---- angle format
const ang = (o) => { setStyle(o); return Ent.dimLabel({ id: 3, type: 'dim', kind: 'ang', vx: 0, vy: 0, x1: 10, y1: 0, x2: 7.0711, y2: 7.0711, ox: 6, oy: 2, dimstyle: 'Standard' }, undefined, false); };
ok(ang({ dec: 1 }) === '45.0°', 'angle: decimal degrees');
ok(ang({ afmt: 'dms', adec: 0 }) === '45°', 'angle: degrees, minutes, seconds (whole degrees)');
ok(ang({ afmt: 'dms', adec: 0, dec: 0 }) === '45°', 'angle: DMS 45°');
ok(ang({ afmt: 'rad', adec: 3 }) === '0.785r', 'angle: radians');
ok(ang({ afmt: 'grad', adec: 1 }) === '50.0g', 'angle: gradians');
ok(ang({ afmt: 'deg', adec: 3 }) === '45.000°', 'angle precision separate from length precision');

// ---- alternate units
ok(lab({ dec: 2, alt: true, altf: 0.03937, altd: 3 }, 25.4) === '25.40 [1.000]', 'alternate units in brackets');
ok(lab({ dec: 2, alt: true, altf: 0.03937, altd: 1, altPre: '(', altSuf: 'in)' }, 25.4) === '25.40 [(1.0in)]', 'alternate units prefix and suffix');

// ---- an old drawing's style (no new settings) still works
styles = { Standard: { txt: 3.5, asz: 3, arrow: 'closed', exo: 1, exe: 2, dec: 2 } };
ok(Ent.dimLabel(lin({ x2: 12.5, ox: 6 }), undefined, false) === '12.50', 'a style without the new settings gives the old result');

// ---- tolerance zero suppression
setStyle({ dec: 2, tolMode: 'symmetric', tolUpper: 0.05, tolLower: 0.05, tolDec: 3, tolZsup: 'lead' });
ok(Ent.dimLabel(lin({ x2: 12.5, ox: 6 }), undefined, false) === '12.50 ±.050', 'tolerance: leading zero suppressed');
setStyle({ dec: 2, tolMode: 'symmetric', tolUpper: 0.5, tolLower: 0.5, tolDec: 3, tolZsup: 'trail' });
ok(Ent.dimLabel(lin({ x2: 12.5, ox: 6 }), undefined, false) === '12.50 ±0.5', 'tolerance: trailing zeros suppressed');
setStyle({ dec: 2, tolMode: 'symmetric', tolUpper: 0.5, tolLower: 0.5, tolDec: 3 });
ok(Ent.dimLabel(lin({ x2: 12.5, ox: 6 }), undefined, false) === '12.50 ±0.500', 'tolerance: no suppression by default');

// ---- radius / diameter stay on their object, wherever the click is
setStyle({});
{
  const far = rad({ ox: 500, oy: 0 }), near = rad({ ox: 20, oy: 0 });
  const reach = (e) => Math.max(...Ent.prims(e).flatMap((p) => (p.k === 'seg' ? [p.a.x, p.b.x] : p.k === 'text' ? [p.p.x] : [])));
  ok(reach(far) < 40, 'radius: a click 500 away does not draw a line out to it (reach ' + reach(far).toFixed(1) + ')');
  ok(Math.abs(reach(near) - reach(rad({ ox: 20, oy: 0 }))) < 1e-9 && reach(near) > 20, 'radius: a click close to the circle is used as given');
  const dfar = rad({ kind: 'dia', ox: 0, oy: -300 });
  ok(Math.min(...Ent.prims(dfar).filter((p) => p.k === 'seg').flatMap((p) => [p.a.y, p.b.y])) > -40, 'diameter: the line stays on the circle and a short leader to the text');
}

// ---- angular and arc length dimensions stay by their object
{
  const angd = (o) => ({ id: 5, type: 'dim', kind: 'ang', vx: 0, vy: 0, x1: 20, y1: 0, x2: 0, y2: 20, ox: o, oy: o, dimstyle: 'Standard' });
  const far = (e) => Math.max(...Ent.prims(e).flatMap((p) => (p.k === 'seg' ? [Math.hypot(p.a.x, p.a.y), Math.hypot(p.b.x, p.b.y)] : p.k === 'arc' ? [p.r] : [])));
  ok(far(angd(400)) < 40, 'angular: a click far away keeps the arc by the lines (reach ' + far(angd(400)).toFixed(1) + ')');
  ok(near(far(angd(10)), far(angd(10))) && far(angd(10)) > 10 && far(angd(10)) < 40, 'angular: a click close by is used as given');
  const arcl = (o) => ({ id: 6, type: 'dim', kind: 'arcl', cx: 0, cy: 0, r: 15, a1: 0, a2: Math.PI / 2, ox: o, oy: 0, dimstyle: 'Standard' });
  ok(far(arcl(400)) < 40, 'arc length: a click far away keeps the dimension by the arc (reach ' + far(arcl(400)).toFixed(1) + ')');
}

// ---- DXF round trip
setStyle({ se1: true, sd2: true, cen: 2.5, gap: 1.2, frame: true, talign: 'horizontal', ufmt: 'fractional', dsep: ',', rnd: 0.25, zsup: 'both', afmt: 'dms', adec: 2, alt: true, altf: 0.04, altd: 3, altPre: '[', altSuf: ']', bsp: 8, tad: 'below' });
const doc = { currentLayer: '0', units: 'mm', layers: [{ name: '0', color: 7, visible: true, locked: false, lt: 'CONTINUOUS', lw: 0.25 }], entities: [lin()], blocks: {}, dimStyles: styles, textStyles: DEFAULT_TEXT_STYLES(), layouts: [] };
let res;
try { res = IO.fromDXF(IO.toDXF2000(doc)); } catch (er) { console.log(er.stack); throw er; }
const g = res.dimStyles.Standard;
ok(g.se1 === true && g.sd2 === true && !g.se2 && !g.sd1, 'DXF: hidden parts');
ok(near(g.cen, 2.5) && near(g.gap, 1.2) && g.frame === true, 'DXF: centre mark, gap, frame (negative gap)');
ok(g.talign === 'horizontal' && g.tad === 'below', 'DXF: text direction and below');
ok(g.ufmt === 'fractional' && g.dsep === ',' && near(g.rnd, 0.25) && g.zsup === 'both', 'DXF: unit format, separator, rounding, zero suppression');
ok(g.afmt === 'dms' && g.adec === 2, 'DXF: angle format and precision');
ok(g.alt === true && near(g.altf, 0.04) && g.altd === 3 && g.altPre === '[' && g.altSuf === ']', 'DXF: alternate units');
ok(near(g.bsp, 8), 'DXF: baseline spacing');
console.log(`dim-style-tabs: ${pass} checks passed`);
