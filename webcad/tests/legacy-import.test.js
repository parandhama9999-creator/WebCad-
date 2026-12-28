/* Node tests: drawings from older AutoCAD releases open without losing anything.
   - block references to blocks defined later in the file (nested title blocks, R12 *U blocks)
   - R12 $MODEL_SPACE / $PAPER_SPACE block names
   - attributes keep their own place, size, angle, alignment and visibility (and those with no ATTDEF)
   - each paper-space layout keeps its own name, tab and objects; viewports of inactive layouts
   - unresolved external references are reported
   - LEADER opens as an editable leader and is saved back verbatim while unchanged
   - other kept records get display graphics, also inside blocks
   - all of the above survive a DXF 2000 and an R12 save */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

global.window = global;
for (const rel of ['geometry.js', 'mtext.js', 'entities.js', 'io.js', 'dxf2000.js', 'dxfproxy.js']) {
  const full = path.join(__dirname, '..', 'js', rel);
  vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: full });
}

let pass = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); pass++; console.log('PASS', msg); };
const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
const { r12, r2000 } = require('./fixtures/legacy-dxf.js');

function checkR12(r, label) {
  ok(!Object.keys(r.blocks).some((n) => /model_space|paper_space/i.test(n)), `${label}: $MODEL_SPACE/$PAPER_SPACE are not turned into blocks`);
  ok(r.blocks.TITLE && r.blocks.TITLE.ents.some((e) => e.type === 'insert' && e.name === 'LOGO'), `${label}: nested reference to a block defined later is kept`);
  const tb = r.paper.find((e) => e.type === 'insert' && e.name === 'TITLE');
  ok(!!tb, `${label}: title block reference is in paper space`);
  Ent.setBlockSource(() => r.blocks);
  const kids = Ent.children(tb);
  ok(kids.some((k) => k.type === 'insert' && k.name === 'LOGO' && near(k.x, 400) && near(k.y, 10)), `${label}: nested logo is drawn inside the title block`);
  const title = kids.find((k) => k.type === 'text' && k.text === 'MY PART');
  ok(title && near(title.x, 50, 1e-3) && near(title.y, 15, 1e-3) && near(title.h, 7, 1e-6) && title.align === 'center', `${label}: attribute keeps its own position, height and centring`);
  ok(!kids.some((k) => k.type === 'text' && k.text === 'D-001'), `${label}: attribute hidden in the file stays hidden`);
  ok(tb.attribs.DWGNO === 'D-001', `${label}: hidden attribute keeps its value`);
  const rev = kids.find((k) => k.type === 'text' && k.text === 'REV A');
  ok(rev && near(rev.x, 10, 1e-3) && near(rev.y, 30, 1e-3), `${label}: attribute without an ATTDEF is still drawn`);
  const rot = r.entities.find((e) => e.type === 'insert' && e.name === 'TITLE');
  const rt = Ent.children(rot).find((k) => k.type === 'text' && k.text === 'ROTATED');
  ok(rt && near(rt.x, 70, 1e-3) && near(rt.y, 70, 1e-3) && near(rt.h, 10, 1e-6) && near(rt.rot, Math.PI / 2, 1e-6), `${label}: attribute of a rotated, scaled reference is where AutoCAD put it`);
  const moved = Ent.transform(rot, G.mTranslate(5, -3));
  const mt = Ent.children(moved).find((k) => k.type === 'text' && k.text === 'ROTATED');
  ok(mt && near(mt.x, 75, 1e-3) && near(mt.y, 67, 1e-3), `${label}: the attribute moves with its block reference`);
  return r;
}

let r = checkR12(IO.fromDXF(r12), 'R12');
const rawIns = [...r.raw.entities, ...r.raw.paper, ...Object.values(r.raw.blocks).flat()].filter((x) => x.type === 'INSERT');
ok(rawIns.length === 1 && rawIns[0].groups.some(([c, v]) => c === 2 && v === 'MISSING'), 'only the reference to a block that does not exist is kept verbatim');
ok(r.raw.blocks.LOGO && r.raw.blocks.LOGO.length === 1, 'the unresolved reference stays inside its block for the next save');
ok(r.entities.length === 2 && r.paper.length === 1, 'model and paper space objects are where they were');

/* save and reopen: DXF 2000 and R12 */
const asDoc = (res) => ({
  layers: res.layers, entities: res.entities.map((e, i) => ({ ...e, id: i + 1 })), blocks: res.blocks, nextId: 100, currentLayer: '0',
  layouts: [{ name: 'Layout1', paper: 'ISO A3', orient: 'landscape', ents: res.paper.map((e, i) => ({ ...e, id: 50 + i })) }], dxfRaw: res.raw,
  dxfMeta: { header: res.header, headerCodes: res.headerCodes, tableHandles: res.tableHandles, linetypes: res.linetypes },
});
checkR12(IO.fromDXF(IO.toDXF2000(asDoc(r))), 'DXF 2000 round trip');
{
  // the R12 writer keeps model space only: check the rotated reference there
  const back = IO.fromDXF(IO.toDXF(asDoc(r)));
  Ent.setBlockSource(() => back.blocks);
  const rot = back.entities.find((e) => e.type === 'insert' && e.name === 'TITLE');
  const rt = rot && Ent.children(rot).find((k) => k.type === 'text' && k.text === 'ROTATED');
  ok(rt && near(rt.x, 70, 1e-3) && near(rt.y, 70, 1e-3) && near(rt.rot, Math.PI / 2, 1e-6), 'R12 round trip keeps the attribute placement');
}

/* ATTSYNC-style reset: without attribGeo the ATTDEF places are used again */
{
  Ent.setBlockSource(() => r.blocks);
  const tb = { ...r.paper.find((e) => e.name === 'TITLE') };
  delete tb.attribGeo;
  const t = Ent.children(tb).find((k) => k.type === 'text' && k.text === 'MY PART');
  ok(t && near(t.x, 10) && near(t.y, 10) && near(t.h, 5), 'without its own placement an attribute sits on its ATTDEF');
}

/* ---------------- 2. AutoCAD 2000+ drawing: named layouts, viewports, xref, LEADER, table in a block ---------------- */
const m = IO.fromDXF(r2000);
ok(m.paperLayouts.map((L) => L.name).join('|') === 'Detail|A1 Sheet', 'layouts keep their names in tab order');
const det = m.paperLayouts[0], sheet = m.paperLayouts[1];
ok(det.rec === '50' && sheet.rec === '1B' && sheet.current, 'each layout knows its block record; the current one is marked');
ok(sheet.ents.some((e) => e.type === 'insert' && e.name === 'FRAME') && sheet.ents.filter((e) => e.type === 'vport').length === 1, 'current layout: its frame and its one model viewport');
ok(det.ents.some((e) => e.type === 'line') && det.ents.filter((e) => e.type === 'vport').length === 1, 'inactive layout: its line and its model viewport (the sheet viewport is skipped)');
const dv = det.ents.find((e) => e.type === 'vport');
ok(dv && near(dv.x1, 50) && near(dv.y1, 60) && near(dv.x2, 150) && near(dv.y2, 140) && near(dv.k, 0.5) && near(dv.cx, 50) && near(dv.cy, 40), 'inactive layout viewport keeps its size, centre and scale');
ok(m.paper.length === sheet.ents.length + det.ents.length, 'the combined paper list still has everything');
ok(m.xrefs.length === 1 && m.xrefs[0].name === 'SITE' && m.xrefs[0].path === 'C:\\Projects\\site.dwg' && m.blocks.SITE.xref === true, 'an external reference is reported with its path');
ok(m.raw.paper.some((x) => x.type === 'ACAD_TABLE' && String(x.owner).toUpperCase() === '50'), 'a table in an inactive layout is kept with its layout owner');
const ld = m.entities.find((e) => e.type === 'leader');
ok(ld && ld.pts.length === 3 && near(ld.pts[1].x, 20) && ld.arrow === 'closed' && ld._src && !m.raw.entities.some((x) => x.type === 'LEADER'), 'LEADER opens as an editable leader with its path and arrowhead');
{
  const pr = Ent.prims(ld);
  ok(pr.filter((q) => q.k === 'seg').length >= 2 && pr.length > 2, 'the leader draws its path and arrowhead');
  ok(Ent.hitDist(ld, { x: 25, y: 10 }, 1) < 1, 'the leader can be picked on its line');
  Ent.setBlockSource(() => m.blocks);
  const fr = sheet.ents.find((e) => e.type === 'insert' && e.name === 'FRAME');
  const kids = Ent.children(fr);
  ok(kids.some((k) => k.type === 'insert' && k.name === '*T1' && near(k.x, 5) && near(k.y, 5)), 'a table kept inside a block is drawn with the block');
}
{
  // the DXF writer still gets a valid file from a multi-layout drawing
  const doc = {
    layers: m.layers, entities: m.entities.map((e, i) => ({ ...e, id: i + 1 })), blocks: m.blocks, nextId: 200, currentLayer: '0', dxfRaw: m.raw,
    dxfMeta: { header: m.header, headerCodes: m.headerCodes, tableHandles: m.tableHandles, linetypes: m.linetypes },
    layouts: m.paperLayouts.map((L, k) => ({ name: L.name, paper: 'ISO A3', orient: 'landscape', ents: L.ents.map((e, i) => ({ ...e, id: 100 + k * 20 + i })) })),
  };
  doc.layouts.forEach((L, k) => { L.dxfRec = m.paperLayouts[k].rec; });
  const text = IO.toDXF2000(doc);
  if (process.env.LEGACY_DXF_OUT) fs.writeFileSync(process.env.LEGACY_DXF_OUT, text);
  const back = IO.fromDXF(text);
  ok(back.entities.some((e) => e.type === 'line') && /\n\s*0\r?\nLEADER\r?\n/.test(text) && back.entities.some((e) => e.type === 'leader' && e.pts.length === 3), 'save keeps model space and writes the unchanged LEADER back as a LEADER');
  ok(back.blocks.FRAME && back.blocks.FRAME.raw && back.blocks.FRAME.raw.some((x) => x.type === 'ACAD_TABLE'), 'save keeps the table record inside its block');
  ok(back.paperLayouts.map((L) => L.name).join('|') === 'Detail|A1 Sheet', 'save keeps both layouts with their names and order');
  const bd = back.paperLayouts[0], bs = back.paperLayouts[1];
  ok(bd.ents.some((e) => e.type === 'line') && bd.ents.filter((e) => e.type === 'vport').length === 1, 'second layout keeps its objects and its viewport after a save');
  const v2 = bd.ents.find((e) => e.type === 'vport');
  ok(v2 && near(v2.x1, 50) && near(v2.x2, 150) && near(v2.k, 0.5), 'its viewport keeps size and scale');
  ok(bs.ents.some((e) => e.type === 'insert' && e.name === 'FRAME') && bs.ents.filter((e) => e.type === 'vport').length === 1, 'first layout keeps its frame and viewport');
  ok(back.raw.paper.some((x) => x.type === 'ACAD_TABLE' && String(x.owner).toUpperCase() === bd.rec), 'a table record stays in the layout it came from');
  ok(back.blocks.SITE && back.blocks.SITE.xref && back.blocks.SITE.xrefPath === 'C:\\Projects\\site.dwg', 'external reference path is written back');
  const again = IO.fromDXF(IO.toDXF2000({ ...doc, dxfRaw: back.raw, dxfMeta: { header: back.header, headerCodes: back.headerCodes, tableHandles: back.tableHandles, linetypes: back.linetypes } }));
  ok(again.paperLayouts.length === 2 && (again.raw.objects || []).filter((x) => x.type === 'LAYOUT').length === 3, 'a second save writes the layouts once (no duplicates)');
  // a drawing with only its first layout in use is written exactly as before (no layout objects)
  const one = (name) => IO.toDXF2000({ ...doc, layouts: [{ ...doc.layouts[1], name }, { name: 'Layout2', paper: 'ISO A3', orient: 'landscape', ents: [] }], dxfRaw: { ...m.raw, objects: [], paper: [] } }), single = one('Layout1');
  ok(IO.fromDXF(one('A1 Sheet')).paperLayouts.some((L) => L.name === 'A1 Sheet'), 'a single layout with a name of its own keeps the name');
  ok(!/\nLAYOUT\r?\n/.test(single) && !/\*Paper_Space0/.test(single), 'single-layout drawings keep the old output');
}
{
  // the layout's own sheet comes before its other viewports: DWG keeps no viewport ids, only the order tells them apart
  const V = (id, x) => ({ id, type: 'vport', x1: x, y1: 20, x2: x + 100, y2: 120, cx: id, cy: 5, k: 0.5, layer: '0' }), base = { layers: [{ name: '0', color: 7, visible: true, lt: 'CONTINUOUS', lw: 0.25 }], entities: [], blocks: {}, nextId: 20, currentLayer: '0' };
  const noIds = (text) => { const L = text.split(/\r?\n/), out = []; for (let i = 0; i + 1 < L.length; i += 2) if (L[i].trim() !== '69') out.push(L[i], L[i + 1]); return out.join('\n') + '\n'; };
  for (const ents of [[V(3, 10)], [V(3, 10), V(4, 150)]]) {
    let doc = { ...base, layouts: [{ name: 'Layout1', paper: 'ISO A3', orient: 'landscape', ents }] };
    for (let k = 0; k < 2; k++) { const r = IO.fromDXF(noIds(IO.toDXF2000(doc))), vp = r.paperLayouts[0].ents.filter((e) => e.type === 'vport'); ok(vp.map((e) => [e.x1, e.cx, e.k].map((q) => +q.toFixed(6))).join('|') === ents.map((e) => [e.x1, e.cx, e.k]).join('|'), `${ents.length} viewport(s) come back from a file without viewport ids, save ${k + 1}`); doc = { ...doc, dxfRaw: r.raw, layouts: [{ ...doc.layouts[0], ents: vp.map((e, i) => ({ ...e, id: i + 3 })), dxfRec: r.paperLayouts[0].rec }] }; }
  }
}

console.log(`\n${pass} checks passed`);
