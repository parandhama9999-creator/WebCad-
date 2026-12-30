// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Drawing units: lengths, angles and points as they are typed, lengths as they are written, scales, weights and what a file says.
 * Run with: node webcad/tests/units.test.js */
'use strict';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const vm = require('vm');
global.window = global;
for (const rel of ['geometry.js', 'mtext.js', 'entities.js', 'units.js']) { const full = path.join(__dirname, '..', 'js', rel); vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: full }); }
let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; }, is = (a, b, m) => { assert.deepStrictEqual(a, b, m); pass++; }, near = (a, b, m) => ok(typeof a === 'number' && Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)), `${m}: ${a}, should be ${b}`);
const MM = { units: 'mm' }, IN = { units: 'in' }, FT = { units: 'ft' }, M = { units: 'm' }, FTIN = { units: 'in', lunits: 'architectural', lprec: 4 };

/* typed lengths: [text, in a drawing in inches, in one in mm] */
for (const [s, i, m] of [['3', 3, 3], ['-3.25', -3.25, -3.25], ['.5', 0.5, 0.5], ['3/4', 0.75, 0.75], ['2-3/8', 2.375, 2.375], ['2 3/8', 2.375, 2.375], ['1e3', 1000, 1000], [`5'`, 60, 1524], [`5'6`, 66, 1676.4], [`5'-6-1/2"`, 66.5, 1689.1], [`5' 6 1/2"`, 66.5, 1689.1],
  [`-1'6"`, -18, -457.2], [`3/4"`, 0.75, 19.05], ['3.5in', 3.5, 88.9], ['3.5 in', 3.5, 88.9], ['25.4mm', 1, 25.4], ['2.54cm', 1, 25.4], ['0.0254m', 1, 25.4], ['2ft', 24, 609.6], ['5’6”', 66, 1676.4], [`1'1/2"`, 12.5, 317.5]]) { near(Units.parse(s, IN), i, `${s} in inches`); near(Units.parse(s, MM), m, `${s} in mm`); }
for (const s of ['', '-', 'abc', '3/0', '1,5', '2x', `5"6'`, `5'6mm`, '1:2', '3 4', '@5', '5<30', '1/2/3']) is(Units.parse(s, IN), null, `"${s}" is no length`);
near(Units.parse(`12'6"`, FT), 12.5, 'feet'); near(Units.parse('250mm', M), 0.25, 'metres');
/* angles in degrees */
for (const [s, a] of [['45', 45], ['-30.5', -30.5], ['45d30', 45], [`45d30'`, 45.5], [`45°30'36"`, 45.51], [`N30d15'E`, 59.75], ['S45W', 225], ['N10W', 100], ['S20E', 290], ['100g', 90], ['1r', 180 / Math.PI], ['1e1', 10]]) { if (s === '45d30') is(Units.angle(s), null, 'minutes need their mark'); else near(Units.angle(s), a, s); }
for (const s of ['', 'x', 'N30', '4 5 x']) is(Units.angle(s), null, `"${s}" is no angle`);
/* points */
is(Units.point('1,2', IN), { rel: false, xyz: [1, 2, null] }, 'x,y'); is(Units.point(`@1'2",3/4,-1`, IN), { rel: true, xyz: [14, 0.75, -1] }, 'with marks'); is(Units.point(`2 1/2,1`, IN).xyz, [2.5, 1, null], 'a fraction with a space'); is(Units.point(`@10<45d30'`, IN), { rel: true, d: 10, a: 45.5, b: null, z: null }, 'polar');
is(Units.point('5<30<60', IN), { rel: false, d: 5, a: 30, b: 60, z: null }, 'spherical'); is(Units.point('5<30,2', IN).z, 2, 'cylindrical'); is(Units.point('@', IN).xyz, [0, 0, null], '@'); for (const s of ['1', '1,', '1,2,3,4', 'a,b', '5<', '<5']) is(Units.point(s, IN), null, `"${s}" is no point`);
/* written */
Units.setSource(() => FTIN); is(Ent.len(66.5), `5'-6 1/2"`, 'feet and inches'); is(Ent.len(0.75), `3/4"`, 'less than an inch'); is(Ent.len(12), `1'-0"`, 'a foot'); is(Ent.len(11.999), `1'-0"`, 'no twelve inches'); is(Units.label(), 'ft-in 1/16"', 'label'); ok(/ft²/.test(Ent.area(144)), 'area'); near(Ent.mm(), 25.4, 'mm of a unit');
for (const v of [0.0625, 3.375, 11.9375, 12, 47.5, 100.125]) near(Units.parse(Ent.len(v)), v, `written and read again: ${v}`); near(Units.parse(Ent.len(-18.5)), -18.5, 'a negative one, too');
Units.setSource(() => IN); near(Ent.read('1.5'), 1.5, 'read'); ok(Number.isNaN(Ent.read('x')), 'nothing to read'); is(Ent.mass(1, 7.85e-3), Units.mass(Units.grams(1, 7.85e-3)), 'a cubic inch'); near(Units.grams(1, 7.85e-3), 16387.064 * 7.85e-3, 'grams'); ok(/0\.2836 lb\/in³/.test(Ent.density(7.85e-3)), Ent.density(7.85e-3)); ok(/ lb \(/.test(Units.mass(5000)), 'pounds');
Units.setSource(() => null); is([Ent.mm(), Ent.len(2.5), Ent.density(7.85e-3)], [1, Ent.fmt(2.5), '7.85 g/cm³'], 'without a drawing: millimetres');
/* scales, factors */
near(Units.scale('1:50'), 0.02, '1:50'); near(Units.scale(`1/4"=1'-0"`), 1 / 48, `1/4"=1'-0"`); near(Units.scale(`1"=20'`), 1 / 240, `1"=20'`); is(Units.scale('5'), null, 'no scale'); is(Units.scale('1:0'), null, 'no scale');
for (const [n, d] of Object.entries({ MM, IN, FT, M, FTIN })) for (const s of Units.scales(d)) { ok(Units.scale(s) > 0, `${n} ${s}`); near(Units.scale(Units.scaleName(Units.scale(s), d)), Units.scale(s), `${n}: name of ${s}`); }
near(Units.factor('in', MM), 25.4, 'inches to mm'); near(Units.factor('mm', IN), 1 / 25.4, 'mm to inches'); is(Units.factor(undefined, IN), 1, 'a drawing without a unit');
is([Units.scaleName(1 / 48, FTIN), Units.scaleName(0.5, IN), Units.scaleName(0.03, MM)], [`1/4"=1'-0"`, '1:2', '1:33.3333'], 'names of scales');
/* what files say, and back */
is(Units.fromHeader('in', { $LUNITS: '4', $LUPREC: '5' }), { units: 'in', lunits: 'architectural', lprec: 5 }, 'architectural'); is(Units.fromHeader(undefined, { $LUNITS: '3' }), { units: 'in', lunits: 'engineering', lprec: 4 }, 'feet and inches count in inches'); is(Units.fromHeader('mm', { $LUNITS: '2' }), { units: 'mm' }, 'decimal'); is(Units.fromHeader(undefined, {}), {}, 'nothing');
for (const l of ['scientific', 'engineering', 'architectural', 'fractional']) { const h = Units.toHeader({ units: 'in', lunits: l, lprec: 3 }); is(Units.fromHeader('in', { $LUNITS: String(h.lunits), $LUPREC: h.luprec == null ? '' : String(h.luprec) }).lunits, l, l); }
/* new drawings: every kind has every setting and its dimension style (the second chamfer distance starts as the first one: null) */
for (const k of Object.keys(Units.KINDS)) { for (const q of Units.KEYS) ok(q === 'chamferDist2' ? Units.KINDS[k].S[q] === null : Units.KINDS[k].S[q] != null, `${k}: ${q}`); const d = { dimStyles: {} }; Units.setUp(d, k, () => ({ Standard: { txt: 2.5 } })); is(Units.kindOf(d), k, k); ok(k === 'mm' || k === 'cm' || d.dimStyles[Units.KINDS[k].S.dimStyle], `${k}: dimension style`); }
console.log(`units: ${pass} checks passed`);
