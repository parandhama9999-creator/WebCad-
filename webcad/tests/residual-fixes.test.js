// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Regression tests for the four residual import/display issues (v1.2.94):
 *   1. paper-space viewport view centre uses codes 12/22, falling back to 17/27 only when absent
 *   2. OLE pictures in paper space become editable picture objects owned by their layout, and save/reopen
 *   3. moved / rotated / mirrored / one-side-scaled dimensions keep AutoCAD's picture (shear redraws it)
 *   4. text style font file names map to built-in families while saving their original file name;
 *      TEXT / ATTDEF / ATTRIB / MTEXT width factors (inline \W absolute) are honoured
 * Run with: node webcad/tests/residual-fixes.test.js */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
global.window = global;
const load = (rel) => { const full = path.join(ROOT, 'js', rel); vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: full }); };
for (const rel of ['geometry.js', 'mtext.js', 'entities.js', 'io.js', 'dxf2000.js', 'ole.js', 'dxfproxy.js']) load(rel);
const { buildCfb, bmp24, frameGroups } = require('./fixtures/ole-fixture.js');

const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
const dxf = (rows) => rows.flat().map(String).join('\n') + '\n';
const rec = (type, ...codes) => [0, type, ...codes];
let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };

/* ------------------------------------------------------------------ 1. viewport centre */
{
  const vp = (id, extra) => rec('VIEWPORT', 8, '0', 67, 1, 69, id, 68, 1, 10, 100, 20, 80, 30, 0, 40, 200, 41, 160, 45, 160, ...extra);
  const text = dxf([
    rec('SECTION', 2, 'ENTITIES'),
    vp(2, [12, 12, 22, 22, 17, 17, 27, 27]),   // real centre 12/22, decoy 17/27
    vp(3, [17, 5, 27, 6]),                      // 12/22 absent: fallback to 17/27
    rec('ENDSEC'), rec('EOF'),
  ]);
  const res = IO.fromDXF(text);
  const vps = res.paper.filter((e) => e.type === 'vport');
  ok(vps.length === 2, 'two paper-space viewports read');
  ok(near(vps[0].cx, 12) && near(vps[0].cy, 22), 'viewport centre uses 12/22 even when 17/27 are nonzero: ' + JSON.stringify([vps[0].cx, vps[0].cy]));
  ok(near(vps[1].cx, 5) && near(vps[1].cy, 6), 'viewport centre falls back to 17/27 only when 12/22 are absent: ' + JSON.stringify([vps[1].cx, vps[1].cy]));
}

/* ------------------------------------------------------------------ 2. paper-space OLE pictures */
{
  const app = fs.readFileSync(path.join(ROOT, 'js', 'app.js'), 'utf8');
  function bodyOf(src, sig) {
    const start = src.indexOf(sig);
    assert.ok(start >= 0, 'found ' + sig);
    const brace = src.indexOf('{', start);
    let d = 0;
    for (let i = brace; i < src.length; i++) {
      if (src[i] === '{') d++;
      else if (src[i] === '}') { d--; if (d === 0) return src.slice(start, i + 1); }
    }
    throw new Error('unbalanced ' + sig);
  }
  window.Ole = Ole;
  const adopt = vm.runInThisContext('(' + bodyOf(app, 'function adoptRawOle(') + ')');
  const cfb = buildCfb([{ name: 'CONTENTS', data: bmp24(4, 3, [220, 20, 20]) }]);
  const paperOle = (owner, handle, x1, y1, x2, y2) => ({ type: 'OLE2FRAME', owner, groups: frameGroups(x1, y1, x2, y2, cfb, handle, owner) });
  const r0 = paperOle('50', 'A1', 10, 20, 40, 50);
  const r1 = paperOle('60', 'A2', 5, 6, 15, 16);   // second layout, no parsed ents -> first-layout fallback after first matches
  const r2 = paperOle('ZZ', 'A3', 0, 0, 8, 8);     // unknown owner -> first layout
  const nd = {
    layers: [], entities: [], blocks: {}, nextId: 1,
    layouts: [
      { name: 'Detail', dxfRec: '50', dxfShift: { x: 100, y: 200 }, ents: [] },
      { name: 'A1 Sheet', dxfRec: '60', ents: [] },
    ],
    dxfRaw: { entities: [], paper: [r0, r1, r2], blocks: {} },
  };
  adopt(nd);
  ok(nd.dxfRaw.paper.length === 0, 'paper-space OLE records are taken out of the raw list');
  ok(Object.keys(nd.dxfRaw.ole).length === 3, 'each OLE record is kept for saving: ' + Object.keys(nd.dxfRaw.ole));
  const L0 = nd.layouts[0], L1 = nd.layouts[1];
  ok(L0.ents.length === 2 && L1.ents.length === 1, 'pictures are attached to their layouts (owner match and fallback): ' + JSON.stringify([L0.ents.length, L1.ents.length]));
  const p0 = L0.ents.find((e) => e._dxfHandle === 'A1');
  ok(p0 && p0.type === 'image' && near(p0.x, 110) && near(p0.y, 220) && near(p0.w, 30) && near(p0.h, 30), 'picture gets the layout dxfShift: ' + JSON.stringify(p0 && [p0.x, p0.y, p0.w, p0.h]));
  ok(p0.id > 0 && p0._oleKey && nd.dxfRaw.ole[p0._oleKey] && p0._oleSig === Ole.frameSig(p0), 'picture has an id, OLE key and frame signature');
  const p1 = L0.ents.find((e) => e._dxfHandle === 'A3');
  ok(p1 && near(p1.x, 100) && near(p1.y, 200), 'unknown owner picture goes on the first layout with its shift');
  const p2 = L1.ents[0];
  ok(p2 && near(p2.x, 5) && near(p2.y, 6), 'owned picture on a layout without shift stays at its corners');

  // saving writes the picture as the layout's OLE2FRAME, at its moved corners, and reopening keeps it editable
  const doc = {
    currentLayer: '0', ltScale: 1, annoScale: 1, units: 'mm',
    layers: [{ name: '0', color: 7, visible: true, locked: false, lt: 'CONTINUOUS', lw: 0.25 }],
    textStyles: { Standard: { font: 'Arial', height: 0, width: 1 } }, dimStyles: {}, blocks: {},
    entities: [], layouts: nd.layouts, dxfRaw: nd.dxfRaw, nextId: 20,
  };
  p0.x += 7; p0.y += 3;   // as MOVE would
  const out = IO.toDXF2000(doc);
  ok((out.match(/\nOLE2FRAME\r?\n/g) || []).length === 3, 'all three paper-space pictures are written once');
  const lines = out.split(/\r?\n/);
  const frames = [];
  for (let k = 0; k < lines.length - 1; k += 2) {
    if (lines[k].trim() === '0' && lines[k + 1].trim() === 'OLE2FRAME') {
      const g = {}; let q = k + 2;
      for (; q < lines.length - 1 && lines[q].trim() !== '0'; q += 2) if (!(lines[q].trim() in g)) g[lines[q].trim()] = lines[q + 1].trim();
      frames.push({ g, paper: false });
      for (let j = k + 2; j < q; j++) if (lines[j].trim() === '67' && lines[j + 1].trim() === '1') frames[frames.length - 1].paper = true;
    }
  }
  ok(frames.length === 3 && frames.every((f) => f.paper), 'pictures are written in paper space (code 67 = 1)');
  const moved = frames.find((f) => +f.g['10'] >= 117 && +f.g['20'] >= 223);
  ok(moved && near(+moved.g['10'], 117, 1e-3) && near(+moved.g['20'], 223, 1e-3), 'the moved picture is saved at its new corners: ' + JSON.stringify(moved && [moved.g['10'], moved.g['20']]));
  const back = IO.fromDXF(out);
  const rawPaper = back.raw.paper.filter((r) => r.type === 'OLE2FRAME');
  ok(rawPaper.length === 3, 'the saved file reopens with the three OLE records');
  const layoutRecs = back.paperLayouts.map((L) => L.rec);
  ok(layoutRecs.filter(Boolean).length >= 2, 'named layouts still carry their block-record handles');
  const reLay = back.paperLayouts.map((L) => ({ name: L.name, dxfRec: L.rec, ents: [] }));
  const nd2 = { layers: back.layers, entities: [], blocks: back.blocks, layouts: reLay, nextId: 1, dxfRaw: { entities: back.raw.entities, paper: back.raw.paper, blocks: back.raw.blocks, objects: back.raw.objects, classes: back.raw.classes, appIds: back.raw.appIds } };
  adopt(nd2);
  ok(nd2.dxfRaw.paper.filter((r) => r.type === 'OLE2FRAME').length === 0, 'reopened paper pictures are adopted again');
  const all = nd2.layouts.flatMap((L) => L.ents).filter((e) => e.type === 'image');
  ok(all.length === 3 && all.some((e) => near(e.x, 117, 1e-3) && near(e.y, 223, 1e-3)), 'reopened pictures sit in layouts at their saved corners: ' + JSON.stringify(all.map((e) => [e.x, e.y])));
}

/* ------------------------------------------------------------------ 3. dimension pictures under mirror / one-side scale */
{
  const dimDxf = dxf([
    rec('SECTION', 2, 'BLOCKS'),
    rec('BLOCK', 8, '0', 2, '*D1', 70, 1, 10, 0, 20, 0, 30, 0, 3, '*D1'),
    rec('LINE', 8, '0', 62, 1, 10, 0, 20, 5, 30, 0, 11, 50, 21, 5, 31, 0),
    rec('MTEXT', 8, '0', 10, 25, 20, 8, 30, 0, 40, 3, 71, 5, 1, 'PIC'),
    rec('ENDBLK', 8, '0'),
    rec('ENDSEC'),
    rec('SECTION', 2, 'ENTITIES'),
    rec('DIMENSION', 5, 'D1', 8, '0', 100, 'AcDbDimension', 2, '*D1', 10, 50, 20, 5, 30, 0, 11, 25, 21, 8, 31, 0, 70, 33, 1, '<>', 3, 'Standard',
      100, 'AcDbAlignedDimension', 13, 0, 23, 0, 33, 0, 14, 50, 24, 0, 34, 0, 42, 50),
    rec('ENDSEC'), rec('EOF'),
  ]);
  const docFrom = (r, entities) => ({
    currentLayer: '0', ltScale: 1, annoScale: 1, units: 'mm',
    layers: r.layers, textStyles: r.textStyles, dimStyles: r.dimStyles, blocks: r.blocks,
    entities: (entities || r.entities).map((e, i) => ({ ...e, id: i + 1 })),
    layouts: [{ name: 'Layout1', ents: [] }],
    dxfRaw: r.raw || { entities: [], paper: [] },
    dxfMeta: { header: r.header || {}, headerCodes: r.headerCodes || {}, tableHandles: r.tableHandles || {}, linetypes: r.linetypes || {} },
  });
  const bind = (d) => {
    Ent.setBlockSource(() => d.blocks);
    Ent.setStyleSource(() => ({ textStyles: d.textStyles, dimStyles: d.dimStyles }));
  };
  const texts = (e) => Ent.prims(e).filter((p) => p.k === 'text').map((p) => ({ s: p.s, x: p.p.x, y: p.p.y, h: p.h, wf: p.wf }));
  const save = (d) => { bind(d); return IO.toDXF2000(d); };
  const reopen = (out) => { const r = IO.fromDXF(out); const d = docFrom(r); bind(d); Ent.sealDimPictures(d); return d; };

  const baseDoc = docFrom(IO.fromDXF(dimDxf));
  bind(baseDoc); Ent.sealDimPictures(baseDoc);
  const base = baseDoc.entities[0];
  ok(base._pic && base._pic.sig && Ent.dimPicture(base), 'imported dimension starts with its picture');
  const baseT = texts(base);
  ok(baseT.length === 1 && baseT[0].s === 'PIC' && near(baseT[0].x, 22.3, 1e-6) && near(baseT[0].y, 6.5, 1e-6), 'picture text is AutoCAD\'s text: ' + JSON.stringify(baseT));

  const cases = [
    ['mirror X', [-1, 0, 0, 1, 100, 0]],
    ['mirror Y', [1, 0, 0, -1, 0, 0]],
    ['one-side scale X', [2, 0, 0, 1, 0, 0]],
    ['one-side scale Y', [1, 0, 0, 3, 5, 7]],
    ['mirror and uneven scale', [-2, 0, 0, 3, 10, 20]],
    ['even scale and tourn', [0, 3, -3, 0, 4, 5]],
    ['rotate 90', [0, -1, 1, 0, 0, 0]],
  ];
  for (const [name, m] of cases) {
    bind(baseDoc);
    const t = Ent.transform(base, m);
    const want = texts(t);
    ok(Ent.dimPicture(t) && want.length === 1 && want[0].s === 'PIC', name + ': the dimension keeps its picture instead of redrawing: ' + JSON.stringify(want));
    const d2 = { ...baseDoc, entities: [t], dxfRaw: { entities: [], paper: [] } };
    const out = save(d2);
    const d3 = reopen(out);
    const re = d3.entities[0];
    const got = texts(re);
    ok(re.type === 'dim' && re._pic && Ent.dimPicture(re) && got.length === 1 && got[0].s === 'PIC', name + ': saved and reopened, the picture is still the dimension: ' + JSON.stringify(got));
    ok(near(got[0].x, want[0].x, 1e-4) && near(got[0].y, want[0].y, 1e-4) && near(got[0].h, want[0].h, 1e-4) && near(got[0].x * 0 + want[0].x, want[0].x), name + ': picture text stays at its transformed position/size: ' + JSON.stringify([want[0], got[0]]));
    const star = Object.keys(d3.blocks).filter((n) => /^\*D\d+$/i.test(n));
    ok(star.length === 1, name + ': the old picture block is dropped and one new picture block is written: ' + JSON.stringify(star));
  }

  bind(baseDoc);
  const sh = Ent.transform(base, [1, 0.5, 0, 1, 0, 0]);
  ok(!Ent.dimPicture(sh) && !texts(sh).some((p) => p.s === 'PIC'), 'a shear redraws the dimension from its data');
  const shBack = reopen(save({ ...baseDoc, entities: [sh], dxfRaw: { entities: [], paper: [] } }));
  ok(!shBack.entities[0]._pic && !Ent.dimPicture(shBack.entities[0]) && Object.keys(shBack.blocks).filter((n) => /^\*D/.test(n)).length === 0, 'a sheared dimension is saved without the old picture');

  // dimension inside a block referenced mirrored and one-side scaled: the picture still goes along
  const blkDxf = dxf([
    rec('SECTION', 2, 'BLOCKS'),
    rec('BLOCK', 8, '0', 2, '*D1', 70, 1, 10, 0, 20, 0, 30, 0, 3, '*D1'),
    rec('LINE', 8, '0', 62, 1, 10, 0, 20, 5, 30, 0, 11, 50, 21, 5, 31, 0),
    rec('MTEXT', 8, '0', 10, 25, 20, 8, 30, 0, 40, 3, 71, 5, 1, 'PIC'),
    rec('ENDBLK', 8, '0'),
    rec('BLOCK', 8, '0', 2, 'PART', 70, 0, 10, 0, 20, 0, 30, 0, 3, 'PART'),
    rec('DIMENSION', 5, 'D1', 8, '0', 100, 'AcDbDimension', 2, '*D1', 10, 50, 20, 5, 30, 0, 11, 25, 21, 8, 31, 0, 70, 33, 1, '<>', 3, 'Standard',
      100, 'AcDbAlignedDimension', 13, 0, 23, 0, 33, 0, 14, 50, 24, 0, 34, 0, 42, 50),
    rec('ENDBLK', 8, '0'),
    rec('ENDSEC'),
    rec('SECTION', 2, 'ENTITIES'),
    rec('INSERT', 8, '0', 2, 'PART', 10, 100, 20, 0, 30, 0, 41, -2, 42, 1, 43, 1, 50, 0),
    rec('ENDSEC'), rec('EOF'),
  ]);
  const bd = docFrom(IO.fromDXF(blkDxf));
  bind(bd); Ent.sealDimPictures(bd);
  const ins = bd.entities[0];
  const wantIns = texts(ins);
  ok(wantIns.length === 1 && wantIns[0].s === 'PIC', 'a mirrored + one-side-scaled block keeps its dimension picture');
  const pair = (() => { const t = Ent.transform(bd.blocks.PART.ents[0], Ent.insertMatrix(ins, bd.blocks.PART.base || { x: 0, y: 0 })); return texts(t); })();
  ok(near(wantIns[0].x, pair[0].x, 1e-6) && near(wantIns[0].y, pair[0].y, 1e-6) && near(wantIns[0].h, pair[0].h, 1e-6), 'block picture text matches the reference transform');
  const bd2 = reopen(save(bd));
  const ins2 = bd2.entities[0];
  const gotIns = texts(ins2);
  ok(gotIns.length === 1 && gotIns[0].s === 'PIC' && near(gotIns[0].x, wantIns[0].x, 1e-4) && near(gotIns[0].y, wantIns[0].y, 1e-4), 'after saving and reopening, the block reference still shows the picture');
}

/* ------------------------------------------------------------------ 4. text styles and width factors */
{
  const style = (name, file, extra = []) => rec('STYLE', 2, name, 3, file, 40, 0, 41, 1, 50, 0, 70, 0, ...extra);
  const table = dxf([
    rec('SECTION', 2, 'TABLES'),
    style('SIMPLEX', 'simplex.shx'), style('ROMANS', 'romans.shx'), style('ISO', 'isocp.shx'),
    style('ARIALF', 'arial.ttf'), style('TIMESF', 'times.ttf'), style('COURF', 'cour.ttf'), style('NARROW', 'arialn.ttf'),
    style('WEIRD', 'someunknown.shx'), style('CALIBRI', 'Calibri.ttf'), style('PLAIN', 'MyFamilyFont'),
    rec('ENDSEC'), rec('EOF'),
  ]);
  const res = IO.fromDXF(table);
  const ts = res.textStyles;
  ok(ts.SIMPLEX.font === 'Arial' && ts.SIMPLEX.fontFile === 'simplex.shx', 'simplex.shx maps to Arial and keeps its file name');
  ok(ts.ROMANS.font === 'Times New Roman' && ts.ROMANS.fontFile === 'romans.shx', 'romans.shx maps to Times New Roman');
  ok(ts.ISO.font === 'Arial' && ts.ISO.fontFile === 'isocp.shx', 'isocp.shx maps to Arial');
  ok(ts.ARIALF.font === 'Arial' && ts.TIMESF.font === 'Times New Roman' && ts.COURF.font === 'Courier New' && ts.NARROW.font === 'Arial Narrow', 'arial/times/cour/arialn TTF names map to built-in families');
  ok(ts.WEIRD.font === 'Arial' && ts.WEIRD.fontFile === 'someunknown.shx', 'an unknown SHX still falls back to Arial');
  ok(ts.CALIBRI.font === 'Calibri' && ts.CALIBRI.fontFile === 'Calibri.ttf', 'an installed TTF family keeps its family name');
  ok(ts.PLAIN.font === 'MyFamilyFont' && ts.PLAIN.fontFile === 'MyFamilyFont', 'a plain family name keeps its spelling');
  ok(Ent.fontCss('simplex.shx').startsWith('Arial') && Ent.fontCss('someunknown.shx').startsWith('Arial'), 'fontCss falls back to Arial for SHX names');
  ok(Ent.fontCss('romans.shx').includes('Times New Roman'), 'fontCss draws roman SHX as Times New Roman');
  ok(Ent.fontCss('Calibri.ttf').includes('"Calibri"') && Ent.fontCss('Calibri.ttf').includes('Arial'), 'fontCss tries a TTF family by name then Arial');

  // save writes the original font file names back
  const doc = {
    currentLayer: '0', ltScale: 1, annoScale: 1, units: 'mm',
    layers: [{ name: '0', color: 7, visible: true, locked: false, lt: 'CONTINUOUS', lw: 0.25 }],
    textStyles: ts, dimStyles: {}, blocks: {}, entities: [], layouts: [{ name: 'Layout1', ents: [] }],
  };
  const saved = IO.toDXF2000(doc);
  const savedLines = saved.split(/\r?\n/);
  for (const f of ['simplex.shx', 'romans.shx', 'isocp.shx', 'arial.ttf', 'times.ttf', 'cour.ttf', 'arialn.ttf', 'someunknown.shx', 'Calibri.ttf', 'MyFamilyFont']) ok(savedLines.includes(f), 'saved STYLE keeps the original font file name ' + f);
  const back = IO.fromDXF(saved);
  ok(back.textStyles.SIMPLEX.font === 'Arial' && back.textStyles.SIMPLEX.fontFile === 'simplex.shx' && back.textStyles.ROMANS.font === 'Times New Roman' && back.textStyles.CALIBRI.font === 'Calibri', 'font mapping and original file names survive a save/reopen');

  // width factors: style width, entity override, MTEXT inline \W absolute
  const wdoc = {
    currentLayer: '0', ltScale: 1, annoScale: 1, units: 'mm',
    layers: [{ name: '0', color: 7, visible: true, locked: false, lt: 'CONTINUOUS', lw: 0.25 }],
    textStyles: { Standard: { font: 'Arial', height: 0, width: 1 }, Squeeze: { font: 'Arial', height: 0, width: 0.8, fontFile: 'arial.ttf' } },
    dimStyles: {}, blocks: {},
    entities: [
      { id: 1, type: 'text', layer: '0', x: 0, y: 0, h: 10, text: 'AA', style: 'Squeeze' },
      { id: 2, type: 'text', layer: '0', x: 0, y: 20, h: 10, text: 'BB', style: 'Squeeze', wf: 1.25 },
      { id: 3, type: 'mtext', layer: '0', x: 0, y: 40, h: 10, w: 50, text: 'CC', style: 'Squeeze' },
      { id: 4, type: 'mtext', layer: '0', x: 0, y: 60, h: 10, w: 50, text: '\\W1.25;DD', style: 'Squeeze' },
      { id: 5, type: 'mtext', layer: '0', x: 0, y: 80, h: 10, w: 50, text: 'EE', style: 'Squeeze', wf: 0.6 },
      { id: 6, type: 'mtext', layer: '0', x: 0, y: 100, h: 10, w: 50, text: '\\W1.5;FF', style: 'Squeeze', wf: 0.6 },
      { id: 7, type: 'attdef', layer: '0', x: 0, y: 120, h: 10, text: 'GG', tag: 'G', def: 'GG', prompt: 'G', style: 'Squeeze' },
      { id: 8, type: 'attdef', layer: '0', x: 0, y: 140, h: 10, text: 'HH', tag: 'H', def: 'HH', prompt: 'H', style: 'Squeeze', wf: 1.25 },
    ],
    layouts: [{ name: 'Layout1', ents: [] }],
  };
  Ent.setBlockSource(() => wdoc.blocks); Ent.setStyleSource(() => ({ textStyles: wdoc.textStyles, dimStyles: wdoc.dimStyles }));
  const wfOf = (e) => { const t = Ent.prims(e).filter((p) => p.k === 'text'); ok(t.length > 0, 'text prims for ' + e.id); return t[0].wf; };
  const [e1, e2, e3, e4, e5, e6, e7, e8] = wdoc.entities;
  ok(near(wfOf(e1), 0.8), 'TEXT inherits its style width factor: ' + wfOf(e1));
  ok(near(wfOf(e2), 1.25), 'TEXT entity width factor overrides the style: ' + wfOf(e2));
  ok(near(wfOf(e3), 0.8), 'MTEXT inherits its style width factor: ' + wfOf(e3));
  ok(near(wfOf(e4), 1.25), 'MTEXT inline \\W is an absolute width factor, not multiplied by the style width: ' + wfOf(e4));
  ok(near(wfOf(e5), 0.6), 'MTEXT entity width factor overrides its style: ' + wfOf(e5));
  ok(near(wfOf(e6), 1.5), 'MTEXT inline \\W overrides the entity width factor: ' + wfOf(e6));
  ok(near(wfOf(e7), 0.8), 'ATTDEF inherits its style width factor: ' + wfOf(e7));
  ok(near(wfOf(e8), 1.25), 'ATTDEF entity width factor overrides the style: ' + wfOf(e8));
  ok(MText.parse('\\W1.25;x')[0][0].width === 1.25 && MText.parse('plain')[0][0].width === null, 'MTEXT parser keeps an explicit width and leaves an absent width unset');

  const wout = IO.toDXF2000(wdoc);
  const wback = IO.fromDXF(wout);
  const wt = wback.entities.filter((e) => e.type === 'text'), wm = wback.entities.filter((e) => e.type === 'mtext'), wa = wback.entities.filter((e) => e.type === 'attdef');
  ok(wt.length === 2 && !wt[0].wf && near(wt[1].wf, 1.25), 'TEXT width factors survive DXF save/reopen: ' + JSON.stringify(wt.map((e) => e.wf)));
  ok(wm.length === 4 && wm[0].text === 'CC' && wm[1].text.includes('\\W1.25;') && near(wm[2].wf, 0.6) && wm[3].text.includes('\\W1.5;') && near(wm[3].wf, 0.6), 'MTEXT text (inline \\W) and entity width factor survive DXF save/reopen');
  ok(wa.length === 2 && !wa[0].wf && near(wa[1].wf, 1.25), 'ATTDEF width factors survive DXF save/reopen: ' + JSON.stringify(wa.map((e) => e.wf)));
  Ent.setBlockSource(() => wback.blocks); Ent.setStyleSource(() => ({ textStyles: wback.textStyles, dimStyles: wback.dimStyles }));
  ok(near(wfOf(wback.entities.find((e) => e.type === 'text' && !e.wf)), 0.8), 'reopened TEXT still inherits style width 0.8');
  const rem = wback.entities.filter((e) => e.type === 'mtext');
  ok(near(wfOf(rem[1]), 1.25) && near(wfOf(rem[3]), 1.5), 'reopened MTEXT inline \\W still wins over the style width: ' + JSON.stringify([wfOf(rem[1]), wfOf(rem[3])]));
}

console.log('residual-fixes: all ' + checks + ' checks passed');
