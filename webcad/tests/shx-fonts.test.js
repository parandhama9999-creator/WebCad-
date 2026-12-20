// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Tests for clean-room single-stroke SHX vector fonts (ISOCP, SIMPLEX, ROMANS, TXT):
 *   1. Profile matching for .shx file names, CAD UI font names, and TTF non-match
 *   2. Monospace vs proportional widths and calibrated profile width differences
 *   3. Unicode fallback check (canDraw) and measure() mixed-script fallback
 *   4. Ent.prims propagation on TEXT, MTEXT (\f override & \W), DIM, TABLE, ATTDEF
 *   5. IO.toSVG vector stroke emission (<path> without <text>) for pure SHX text
 *   6. DXF2000 export preserving isocp.shx / romans.shx / simplex.shx / txt.shx
 * Run with: node webcad/tests/shx-fonts.test.js */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
global.window = global;
const load = (rel) => { const full = path.join(ROOT, 'js', rel); vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: full }); };
for (const rel of ['geometry.js', 'mtext.js', 'shxfonts.js', 'entities.js', 'io.js', 'dxf2000.js']) load(rel);

const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };

// 1. Profile matching
ok(SHXFonts.match('isocp.shx') === 'isocp', 'isocp.shx matches isocp profile');
ok(SHXFonts.match('C:\\Fonts\\ROMANS.SHX') === 'romans', 'full path ROMANS.SHX matches romans profile');
ok(SHXFonts.match('simplex.shx') === 'simplex', 'simplex.shx matches simplex profile');
ok(SHXFonts.match('txt.shx') === 'txt', 'txt.shx matches txt profile');
ok(SHXFonts.match('monotxt.shx') === 'monotxt', 'monotxt.shx matches monotxt profile');
ok(SHXFonts.match('CAD ISOCP') === 'isocp', 'CAD ISOCP UI name matches isocp');
ok(SHXFonts.match('CAD Romans') === 'romans', 'CAD Romans UI name matches romans');
ok(SHXFonts.match('Arial') === null, 'Arial TTF does not match SHX');
ok(SHXFonts.match('Arial', 'isocp.shx') === 'isocp', 'fallback family Arial with fontFile isocp.shx matches isocp');

// 2. Character advance widths and proportional vs monospace geometry
const wI_iso = SHXFonts.measure('iii', 10, 'isocp', 1);
const wW_iso = SHXFonts.measure('WWW', 10, 'isocp', 1);
const wW_simp = SHXFonts.measure('WWW', 10, 'simplex', 1);
const wI_mono = SHXFonts.measure('iii', 10, 'monotxt', 1);
const wW_mono = SHXFonts.measure('WWW', 10, 'monotxt', 1);
ok(wI_iso > 0 && wI_iso < wW_iso, 'proportional SHX gives narrow i vs wide W');
ok(wW_iso < wW_simp, 'isocp has slightly narrower advance than simplex');
ok(near(wI_mono, wW_mono), 'monotxt has equal advance for iii and WWW');
ok(near(SHXFonts.measure('ABC', 10, 'isocp', 0.7), SHXFonts.measure('ABC', 10, 'isocp', 1) * 0.7), 'width factor scales advance linearly');

// 3. Layout polylines + Unicode fallback
const layIso = SHXFonts.layout('Ø25 ±0.1°', 10, 'isocp', { align: 'center', x: 50, y: 20 });
ok(layIso.polylines.length > 5 && layIso.strokeRatio < 0.08, 'SHX layout emits thin single-stroke polylines');
let minX = Infinity, maxX = -Infinity;
for (const pl of layIso.polylines) for (const pt of pl) { if (pt.x < minX) minX = pt.x; if (pt.x > maxX) maxX = pt.x; }
ok(minX < 50 && maxX > 50, 'center-aligned SHX layout straddles anchor x');
ok(SHXFonts.canDraw('Ø25 ±0.1° [A-Z]') === true, 'ASCII + CAD symbols supported directly');
ok(SHXFonts.canDraw('తెలుగు 25') === false, 'non-Latin scripts trigger fallback in canDraw');
ok(SHXFonts.measure('Aతె', 10, 'isocp', 1, () => 9) > SHXFonts.measure('A', 10, 'isocp', 1), 'mixed script uses fallback measure for unsupported chars');

// 4. Ent.prims propagation across entities and style resolution
Ent.setStyleSource(() => ({
  textStyles: {
    Standard: { font: 'Arial', height: 0, width: 1 },
    ISO: { font: 'Arial', fontFile: 'isocp.shx', height: 0, width: 0.85 },
    UI_ROM: { font: 'CAD Romans', height: 0, width: 1 },
  },
  dimStyles: {
    Standard: { tstyle: 'ISO', txt: 2.5, asz: 2.5, exo: 0.6, exe: 1.2, scale: 1 },
  },
}));

const pText = Ent.prims({ id: 't1', type: 'text', x: 0, y: 0, h: 10, text: 'DIA50', style: 'ISO' }).filter((p) => p.k === 'text');
ok(pText.length === 1 && pText[0].shx === 'isocp' && near(pText[0].wf, 0.85), 'TEXT inherits fontFile SHX profile and keeps k===text');

const pMtext = Ent.prims({ id: 'm1', type: 'mtext', x: 0, y: 0, h: 5, text: 'ISO{\\fArial;TTF}ROM', style: 'ISO' }).filter((p) => p.k === 'text');
ok(pMtext.length >= 2 && pMtext[0].shx === 'isocp' && !pMtext[1].shx, 'MTEXT inline \\fArial; overrides style SHX back to TTF');

const pDim = Ent.prims({ id: 'd1', type: 'dim', kind: 'lin', x1: 0, y1: 0, x2: 100, y2: 0, ox: 50, oy: 20, dimstyle: 'Standard' }).filter((p) => p.k === 'text');
ok(pDim.length === 1 && pDim[0].shx === 'isocp', 'DIM inherits SHX profile from dimstyle -> tstyle');

const pTable = Ent.prims({ id: 'tb1', type: 'table', x: 0, y: 0, cols: [40], rows: [10], th: 4, cells: [['ITEM']], style: 'UI_ROM' }).filter((p) => p.k === 'text');
ok(pTable.length === 1 && pTable[0].shx === 'romans', 'TABLE inherits SHX profile from CAD Romans text style');

const pAtt = Ent.prims({ id: 'a1', type: 'attdef', x: 0, y: 0, h: 3, tag: 'REV', style: 'ISO' }).filter((p) => p.k === 'text');
ok(pAtt.length === 1 && pAtt[0].shx === 'isocp', 'ATTDEF inherits SHX profile');

// 5. Font UI & CSS contracts remain intact
ok(Ent.fontNames().includes('CAD ISOCP') && Ent.fontNames().includes('CAD Romans'), 'Ent.fontNames includes CAD SHX choices');
ok(Ent.fontCss('CAD ISOCP').includes('"CAD ISOCP"'), 'Ent.fontCss returns quoted family name for UI CAD SHX choices');
ok(Ent.fontCss('simplex.shx').startsWith('Arial') && Ent.fontCss('romans.shx').includes('Times New Roman'), 'legacy fontCss mappings for .shx preserved');

// 6. IO.plotOps / IO.toSVG emit thin vector stroke <path> for pure SHX and fall back to <text> for Telugu/Arial
const geom = { pw: 210, ph: 297, k: 1, ox: 10, oy: 10, area: { x1: 0, y1: 0, x2: 200, y2: 200 }, clip: { x1: 0, y1: 0, x2: 210, y2: 297 } };
const svgShx = IO.toSVG([{ e: { id: 's1', type: 'text', x: 10, y: 20, h: 8, text: 'ISOCP 123', style: 'ISO' }, color: '#000000', lw: 0.25, lt: 'Continuous' }], geom);
ok(svgShx.includes('<path d="M') && !svgShx.includes('<text'), 'SVG plot renders pure SHX text as vector stroke paths, not <text>');

const svgFallback = IO.toSVG([{ e: { id: 's2', type: 'text', x: 10, y: 20, h: 8, text: 'తెలుగు', style: 'ISO' }, color: '#000000', lw: 0.25, lt: 'Continuous' }], geom);
ok(svgFallback.includes('<text'), 'SVG plot falls back to <text> for non-Latin Unicode scripts');

const pdfBlob = IO.toPDF([{ e: { id: 's1', type: 'text', x: 10, y: 20, h: 8, text: 'ABC', style: 'ISO' }, color: '#000000', lw: 0.25, lt: 'Continuous' }], geom, 'SHX Test');
ok(pdfBlob && pdfBlob.size > 200, 'PDF plot generates valid output with SHX vector strokes');

// 7. DXF export maps CAD UI names back to .shx filenames
const dxfOut = IO.toDXF2000({
  units: 'mm',
  layers: [{ name: '0', color: 7, lw: 0.25, lt: 'Continuous' }],
  entities: [{ id: '1', type: 'text', x: 0, y: 0, h: 5, text: 'HI', style: 'UI_ROM' }],
  textStyles: { Standard: { font: 'Arial', height: 0, width: 1 }, UI_ROM: { font: 'CAD Romans', height: 0, width: 1 } },
  dimStyles: { Standard: { txt: 2.5, asz: 2.5, exo: 0.6, exe: 1.2, scale: 1 } },
  blocks: {},
  layouts: [],
});
ok(dxfOut.includes('romans.shx'), 'DXF2000 writes romans.shx for CAD Romans style');

console.log(`PASS shx-fonts (${checks} checks)`);
