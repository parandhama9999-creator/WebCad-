// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Tolerance vertical position beside the measurement (AutoCAD DIMTOLJ): Top, Middle (default), Bottom.
   - symmetric ±0.05: bottom on the measurement's baseline, middle centred on it, top level with its top
   - deviation +upper/-lower stack: lower value on the baseline (bottom), centred (middle), upper value level with the top (top)
   - kept on a DXF/DWG save: DIMSTYLE code 283 and the per-dimension DSTYLE override; AutoCAD's 283 is read
   Run with: node webcad/tests/tol-position.test.js */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

global.window = global;
for (const rel of ['geometry.js', 'mtext.js', 'entities.js', 'io.js', 'dxf2000.js']) {
  const full = path.join(__dirname, '..', 'js', rel);
  vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: full });
}
let pass = 0;
const ok = (c, m) => { assert.ok(c, m); pass++; console.log('ok -', m); };
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;

const H = 2.5, FAC = 0.6;
const dim = (o) => ({ type: 'dim', kind: 'linear', x1: 0, y1: 0, x2: 55, y2: 0, ox: 27.5, oy: 10, rot: 0, h: H, dec: 2, tolFac: FAC, ...o });
const texts = (e) => Ent.prims(e).filter((p) => p.k === 'text');
const mainOf = (ts) => ts.find((p) => p.s.includes('55.00'));

/* ---- default and setting ---- */
ok(Ent.dimTolerance(dim({ tolMode: 'symmetric', tolUpper: 0.05 })).just === 'middle', 'AutoCAD default: middle');
ok(Ent.dimTolerance(dim({ tolMode: 'symmetric', tolUpper: 0.05, tolJust: 'top' })).j === 2 && Ent.dimTolerance(dim({ tolJust: 'bottom' })).j === 0, 'top = \\A2, bottom = \\A0');
ok(Ent.dimLabel(dim({ tolMode: 'symmetric', tolUpper: 0.05 })) === '55.00 ±0.05', 'the plain label is unchanged');

/* ---- symmetric: where ±0.05 sits next to 55.00 ---- */
const sym = {};
for (const j of ['bottom', 'middle', 'top']) {
  const ts = texts(dim({ tolMode: 'symmetric', tolUpper: 0.05, tolJust: j }));
  const m = mainOf(ts), t = ts.find((p) => p.s.startsWith('±'));
  sym[j] = { m, t, dy: t.p.y - m.p.y };
}
ok(near(sym.bottom.t.h, FAC * H) && near(sym.bottom.m.h, H), `±0.05 is drawn at the tolerance height (${FAC} × ${H})`);
ok(near(sym.bottom.dy, 0), 'bottom: ±0.05 sits on the baseline of 55.00');
ok(near(sym.middle.dy, (H - FAC * H) / 2), 'middle: ±0.05 is centred on the height of 55.00');
ok(near(sym.top.dy + FAC * H, H), 'top: the top of ±0.05 is level with the top of 55.00');
ok(near(sym.top.m.p.y, sym.bottom.m.p.y) && near(sym.middle.m.p.y, sym.bottom.m.p.y), 'the measurement itself does not move');

/* ---- deviation: the +upper / -lower stack ---- */
const dev = {};
for (const j of ['bottom', 'middle', 'top']) {
  const ts = texts(dim({ tolMode: 'deviation', tolUpper: 0.05, tolLower: 0.02, tolJust: j }));
  const m = mainOf(ts), up = ts.find((p) => p.s.startsWith('+')), lo = ts.find((p) => p.s.startsWith('-'));
  dev[j] = { m, up, lo };
}
ok(near(dev.bottom.lo.p.y, dev.bottom.m.p.y), 'bottom: the lower value sits on the baseline of the measurement');
ok(near(dev.top.up.p.y + dev.top.up.h, dev.top.m.p.y + H), 'top: the upper value is level with the top of the measurement');
{
  const d = dev.middle, c = (d.up.p.y + d.up.h + d.lo.p.y) / 2;
  ok(Math.abs(c - (d.m.p.y + H / 2)) < 0.2 * H, 'middle: the stack is centred on the measurement (unchanged)');
}
const rel = (d) => d.lo.p.y - d.m.p.y;
ok(rel(dev.top) < rel(dev.middle) && rel(dev.middle) < rel(dev.bottom), 'top / middle / bottom: the stack hangs lowest / centred / sits highest beside the measurement');
// a stack that hangs below the baseline lifts the text so it clears the dimension line
ok(dev.top.lo.p.y >= 10 - 1e-9 && dev.middle.lo.p.y >= 10 - 1e-9, 'the stack never drops onto the dimension line');

/* ---- DXF / DWG: per-dimension override and the style ---- */
const docOf = (ents, dimStyles) => ({ layers: [{ name: '0', color: 7 }], entities: ents.map((e, i) => ({ ...e, id: i + 1 })), blocks: {}, nextId: 9, currentLayer: '0', layouts: [{ name: 'Layout1', ents: [] }], ...(dimStyles ? { dimStyles } : {}) });
const withoutCadora = (txt) => {   // what AutoCAD keeps: the file without Cadora's own data
  const L = txt.split(/\r?\n/), out = []; let skip = false;
  for (let k = 0; k < L.length; k += 2) { const c = L[k].trim(), v = (L[k + 1] || '').trim(); if (c === '1001') skip = v === 'WEBCAD'; else if (+c < 1000) skip = false; if (!skip) out.push(L[k], L[k + 1]); }
  return out.join('\n');
};
for (const j of ['top', 'bottom', 'middle']) {
  const d0 = { layer: '0', ...dim({ tolMode: 'symmetric', tolUpper: 0.05, tolJust: j }) };
  delete d0.h;
  const txt = IO.toDXF2000(docOf([d0]));
  const d1 = IO.fromDXF(txt).entities.find((e) => e.type === 'dim');
  ok(d1.tolJust === j, `${j}: Cadora reopens the dimension with the same position`);
  const b = IO.fromDXF(withoutCadora(txt)), d2 = b.entities.find((e) => e.type === 'dim');
  ok(b.dimStyles[d2.dimstyle].tolJust === j, `${j}: written as AutoCAD's DIMTOLJ override (283), read back from it alone`);
}
{
  const styles = { ...DEFAULT_DIM_STYLES(), Mech: { ...DEFAULT_DIM_STYLES().Standard, tolMode: 'symmetric', tolUpper: 0.05, tolJust: 'top' } };
  const txt = IO.toDXF2000(docOf([{ layer: '0', type: 'dim', kind: 'linear', x1: 0, y1: 0, x2: 55, y2: 0, ox: 27.5, oy: 10, rot: 0, dimstyle: 'Mech' }], styles));
  ok(/AcDbDimStyleTableRecord[\s\S]*?\n\s*2\r?\nMech[\s\S]*?\n\s*283\r?\n\s*2\r?\n/.test(txt), 'the dimension style is written with DIMTOLJ = 2 (top)');
  ok(IO.fromDXF(txt).dimStyles.Mech.tolJust === 'top', 'and read back as top');
}
{
  // an AutoCAD DIMSTYLE: 283 = 0 is bottom; without 283 AutoCAD's default, middle
  const rec = (...c) => c;
  const file = [
    rec(0, 'SECTION', 2, 'TABLES', 0, 'TABLE', 2, 'DIMSTYLE', 70, 2),
    rec(0, 'DIMSTYLE', 105, 'D1', 100, 'AcDbSymbolTableRecord', 100, 'AcDbDimStyleTableRecord', 2, 'LOW', 70, 0, 140, 2.5, 71, 1, 47, 0.05, 48, 0.05, 283, 0),
    rec(0, 'DIMSTYLE', 105, 'D2', 100, 'AcDbSymbolTableRecord', 100, 'AcDbDimStyleTableRecord', 2, 'PLAIN', 70, 0, 140, 2.5, 71, 1, 47, 0.05, 48, 0.05),
    rec(0, 'ENDTAB', 0, 'ENDSEC', 0, 'EOF'),
  ].flat().map(String).join('\n') + '\n';
  const s = IO.fromDXF(file).dimStyles;
  ok(s.LOW.tolJust === 'bottom' && s.PLAIN.tolJust === 'middle', 'AutoCAD styles: DIMTOLJ 0 reads as bottom, no DIMTOLJ as middle');
}
console.log(`tol-position: ${pass} checks passed`);
