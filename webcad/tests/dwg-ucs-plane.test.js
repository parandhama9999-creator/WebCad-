// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* DWG drawings authored in an elevation (side-view) model-space UCS.
 * When the model-space UCS plane is not parallel to world XY (e.g. UCS X = world Y,
 * UCS Y = world Z, plane normal (1,0,0)), a 2D drawing saved from a DWG carries:
 *   - OCS entities (circle, arc, hatch, polyline, text, insert ...) whose x/y are
 *     already the drawing's own coordinates, with extrusion (1,0,0);
 *   - WCS entities (line, mtext, leader, tolerance, dimension points) whose world
 *     coordinates lie in the YZ plane as (0, x, y);
 *   - direction vectors (mtext x-axis, leader/tolerance direction) in world space;
 *   - a linear dimension "measurement" (42) computed as if the plane were world XY.
 * The built-in DWG converter must flatten these into world XY with extrusion (0,0,1)
 * so every object, note and dimension lands in one place and is parsed as a real
 * object. Run with: node webcad/tests/dwg-ucs-plane.test.js */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
global.window = global;
const load = (rel) => { const full = path.join(ROOT, 'js', rel); vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: full }); };
for (const rel of ['geometry.js', 'mtext.js', 'entities.js', 'io.js', 'dxf2000.js', 'dxfproxy.js']) load(rel);

const near = (a, b, msg, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${msg || 'value'}: ${a} != ${b}`);
const rec = (type, groups) => [[0, type], ...groups.map(([c, v]) => [String(c), String(v)])];
const nx = [[210, 1], [220, 0], [230, 0]];   // extrusion of everything drawn in that UCS plane

/* minimal DXF text in the same shape the built-in writer produces */
function dxfText(entRecs, blockRecs = []) {
  const lines = [];
  const put = (r) => { for (const [c, v] of r) { lines.push(String(c).padStart(3, ' ')); lines.push(String(v)); } };
  put(rec('SECTION', [[2, 'HEADER']])); put([[9, '$ACADVER'], [1, 'AC1032']]); put(rec('ENDSEC', []));
  put(rec('SECTION', [[2, 'BLOCKS']])); for (const r of blockRecs) put(r); put(rec('ENDSEC', []));
  put(rec('SECTION', [[2, 'ENTITIES']])); for (const r of entRecs) put(r); put(rec('ENDSEC', []));
  put(rec('EOF', []));
  return lines.join('\n') + '\n';
}
const normalOf = (r) => {
  const n = { x: 0, y: 0, z: 1 };
  for (const [c, v] of r) { if (c === '210') n.x = +v; else if (c === '220') n.y = +v; else if (c === '230') n.z = +v; }
  return n;
};
const fakeDoc = (entRecs, ucs) => ({
  header: { modelSpaceUcs: ucs },
  modelSpace: { name: '*Model_Space', entities: { count: entRecs.length, getAt: (i) => ({ normal: normalOf(entRecs[i]) }) } },
});

/* read back the flat group list of one entity type from DXF text (to check vectors the importer does not keep) */
function rawRecords(dxf) {
  const L = dxf.split(/\r?\n/), out = [];
  let sec = null, cur = null;
  for (let i = 0; i + 1 < L.length; i += 2) {
    const c = L[i].trim(), v = L[i + 1];
    if (c === '0') {
      if (cur) out.push(cur);
      if (v === 'SECTION') { sec = L[i + 3] && L[i + 3].trim(); cur = null; i += 2; continue; }
      if (v === 'ENDSEC') { sec = null; cur = null; continue; }
      cur = { section: sec, type: v, g: [] };
      continue;
    }
    if (cur) cur.g.push([c, v]);
  }
  return out;
}
const codeVal = (r, code) => { const f = r.g.find(([c]) => c === String(code)); return f ? +f[1] : null; };

(async () => {
  /* ---------- model space drawn in a side-view UCS ---------- */
  const ents = [
    // WCS line stored as (0, x, y)
    rec('LINE', [[8, 0], [10, 0], [20, 100], [30, 200], [11, 0], [21, 150], [31, 220], ...nx]),
    // a plan-view line with the normal extrusion: must stay where it is
    rec('LINE', [[8, 0], [10, 10], [20, 20], [30, 0], [11, 30], [21, 40], [31, 0]]),
    // OCS entities: coordinates already are the drawing plane
    rec('CIRCLE', [[8, 0], [10, 100], [20, 200], [30, 0], [40, 5], ...nx]),
    rec('ARC', [[8, 0], [10, 100], [20, 200], [30, 0], [40, 5], [50, 0], [51, 90], ...nx]),
    rec('LWPOLYLINE', [[8, 0], [90, 3], [70, 0], [10, 100], [20, 210], [10, 130], [20, 210], [10, 130], [20, 230], ...nx]),
    rec('HATCH', [[8, 0], [2, 'ANSI31'], [70, 0], [71, 0], [91, 1], [92, 2], [72, 0], [73, 1], [93, 3],
      [10, 100], [20, 210], [10, 130], [20, 210], [10, 130], [20, 230], [78, 0], ...nx]),
    rec('INSERT', [[8, 0], [2, 'B1'], [10, 105], [20, 205], [30, 0], [41, 1], [42, 1], [43, 1], [50, 0], ...nx]),
    rec('TEXT', [[8, 0], [10, 110], [20, 220], [30, 0], [40, 3.5], [1, 'NOTE'], [50, 30], [7, 'Standard'], ...nx]),
    // MTEXT point is WCS, its 11 direction vector is world (0,1,0) -> (1,0,0)
    rec('MTEXT', [[8, 0], [10, 0], [20, 300], [30, 400], [40, 2.5], [41, 20], [71, 1], [72, 5], [1, 'HELLO'], [7, 'Standard'],
      [210, 1], [220, 0], [230, 0], [11, 0], [21, 1], [31, 0], [73, 1], [44, 1]]),
    rec('LEADER', [[8, 0], [3, 'Standard'], [71, 1], [72, 0], [76, 2], [10, 0], [20, 100], [30, 200], [10, 0], [20, 120], [30, 210], ...nx,
      [211, 0], [221, 1], [231, 0], [212, 1], [222, 0], [232, 0], [213, 0], [223, 0], [233, 1]]),
    rec('TOLERANCE', [[8, 0], [10, 0], [20, 300], [30, 500], [1, '{\\Fgdt;j}%%v0.1%%vA'], [11, 0], [21, 1], [31, 0], ...nx]),
    // vertical linear dimension: 50 is already relative to the drawing X axis, 42 is wrong
    rec('DIMENSION', [[8, 0], [70, 160], [42, 3.3], [50, 90], [10, 0], [20, 100], [30, 100],
      [13, 0], [23, 100], [33, 200], [14, 0], [24, 100], [34, 260], [11, 110], [21, 230], [31, 0], [3, 'Standard'], ...nx]),
    // horizontal linear dimension, 42 again bogus (would also hide a wrong plane)
    rec('DIMENSION', [[8, 0], [70, 32], [42, 999], [50, 0], [10, 0], [20, 100], [30, 230],
      [13, 0], [23, 100], [33, 200], [14, 0], [24, 160], [34, 200], [3, 'Standard'], ...nx]),
    // angular dimension: 16 (arc point) is already in the drawing plane and must not move
    rec('DIMENSION', [[8, 0], [70, 34], [42, Math.PI / 2], [50, 0], [10, 0], [20, 100], [30, 300],
      [13, 0], [23, 100], [33, 200], [14, 0], [24, 150], [34, 200], [15, 0], [25, 100], [35, 200],
      [16, 110], [26, 220], [36, 0], [3, 'Standard'], ...nx]),
    // radius dimension: 11 (text point) is already in the drawing plane
    rec('DIMENSION', [[8, 0], [70, 36], [42, 5], [10, 0], [20, 100], [30, 200], [15, 0], [25, 105], [35, 200],
      [11, 110], [21, 220], [31, 0], [3, 'Standard'], ...nx]),
  ];
  const blocks = [
    rec('BLOCK', [[8, 0], [2, 'B1'], [70, 0], [10, 0], [20, 0], [30, 0], [3, 'B1'], [1, '']]),
    rec('LINE', [[8, 0], [10, 0], [20, 0], [30, 0], [11, 5], [21, 0], [31, 0]]),
    rec('ENDBLK', []),
  ];
  const ucs = { origin: { x: 0, y: 0, z: 0 }, xAxis: { x: 0, y: 1, z: 0 }, yAxis: { x: 0, y: 0, z: 1 } };

  // DWG.toDXF goes through the injected acad-ts stub: DwgReader returns our doc, DxfWriter writes our raw DXF
  let curDoc = null, curDxf = null;
  window.__ACAD_TS__ = {
    DwgReader: { readFromStream: () => curDoc },
    DxfWriter: class { constructor(sink) { this.sink = sink; } write() { this.sink.write(curDxf); } },
  };
  load('dwg.js');
  const DWG = vm.runInThisContext('DWG');
  const toDXF = async (doc, dxf) => { curDoc = doc; curDxf = dxf; return DWG.toDXF(new Uint8Array([0x41, 0x43, 0x31, 0x30, 0x33, 0x32, 0, 0, 0, 0])); };

  const rawDxf = dxfText(ents, blocks);
  const fixed = await toDXF(fakeDoc(ents, ucs), rawDxf);
  assert.notStrictEqual(fixed, rawDxf, 'DXF was flattened');
  assert.ok(fixed.includes(rawDxf.slice(0, 40)), 'header kept as written');
  const doc = IO.fromDXF(fixed);
  const by = (t) => doc.entities.filter((e) => e.type === t);

  /* every maintained entity lands in the drawing plane and keeps its extrusion (0,0,1) */
  const flat = rawRecords(fixed).filter((r) => r.section === 'ENTITIES' && ['LINE', 'CIRCLE', 'ARC', 'HATCH', 'LWPOLYLINE', 'INSERT', 'TEXT', 'MTEXT', 'LEADER', 'TOLERANCE', 'DIMENSION'].includes(r.type));
  assert.strictEqual(flat.length, ents.length, 'all entities still written');
  for (const r of flat) {
    const ex = r.g.some(([c]) => c === '210' || c === '220' || c === '230');   // the untouched plan-view line has the default normal
    if (r.type === 'LINE' && codeVal(r, 10) === 10) assert.ok(!ex, 'the untouched plan-view line is left as it was');
    else assert.ok(ex, r.type + ' keeps an explicit extrusion');
    assert.strictEqual(codeVal(r, 210) ?? 0, 0, r.type + ' 210');
    assert.strictEqual(codeVal(r, 220) ?? 0, 0, r.type + ' 220');
    assert.strictEqual(codeVal(r, 230) ?? 1, 1, r.type + ' 230');
  }
  // block definition content is untouched
  const blockLine = rawRecords(fixed).find((r) => r.section === 'BLOCKS' && r.type === 'LINE');
  assert.strictEqual(codeVal(blockLine, 10), 0);
  assert.strictEqual(codeVal(blockLine, 11), 5);
  // imported leader / tolerance records carry the drawing-plane direction as their source
  const leadRaw = rawRecords(fixed).filter((r) => r.section === 'ENTITIES' && r.type === 'LEADER').pop();
  assert.strictEqual(codeVal(leadRaw, 211), 1, 'LEADER 211 direction x');
  assert.strictEqual(codeVal(leadRaw, 221), 0, 'LEADER 221 direction y');
  assert.strictEqual(codeVal(leadRaw, 231), 0, 'LEADER 231 direction z');
  const tolRaw = rawRecords(fixed).find((r) => r.section === 'ENTITIES' && r.type === 'TOLERANCE');
  assert.strictEqual(codeVal(tolRaw, 11), 1, 'TOLERANCE 11 direction x');
  assert.strictEqual(codeVal(tolRaw, 21), 0, 'TOLERANCE 21 direction y');

  // LINE: the WCS line moved into the drawing plane; the plan-view line stayed
  const lines = by('line');
  assert.strictEqual(lines.length, 2, 'both lines imported');
  const moved = lines.find((e) => e.x1 === 10);
  assert.ok(moved, 'plan-view line kept');
  assert.deepStrictEqual([moved.x1, moved.y1, moved.x2, moved.y2], [10, 20, 30, 40]);
  const wcsLine = lines.find((e) => e !== moved);
  assert.deepStrictEqual([wcsLine.x1, wcsLine.y1, wcsLine.x2, wcsLine.y2], [100, 200, 150, 220], 'WCS line flattened');

  // OCS geometry stays at its own coordinates
  const [circle] = by('circle');
  assert.deepStrictEqual([circle.cx, circle.cy, circle.r], [100, 200, 5]);
  const [arc] = by('arc');
  assert.deepStrictEqual([arc.cx, arc.cy, arc.r], [100, 200, 5]);
  near(arc.a2, Math.PI / 2, 'arc end angle');
  const [pl] = by('pline');
  assert.deepStrictEqual(pl.pts.map((p) => [p.x, p.y]), [[100, 210], [130, 210], [130, 230]], 'polyline points');
  const [hatch] = by('hatch');
  assert.strictEqual(hatch.loops.length, 1);
  assert.strictEqual(hatch.pattern, 'ANSI31', 'hatch pattern kept');
  assert.deepStrictEqual(hatch.loops[0].map((p) => [+p.x.toFixed(6), +p.y.toFixed(6)]), [[100, 210], [130, 210], [130, 230]], 'hatch boundary in the drawing plane');
  const [ins] = by('insert');
  assert.deepStrictEqual([ins.name, ins.x, ins.y], ['B1', 105, 205], 'insert in the drawing plane');
  const [text] = by('text');
  assert.deepStrictEqual([text.x, text.y, text.text], [110, 220, 'NOTE'], 'text in the drawing plane');
  near(text.rot, 30 * Math.PI / 180, 'text rotation is already a drawing-plane angle');

  // MTEXT / LEADER / TOLERANCE: WCS points and direction vectors
  const [mtext] = by('mtext');
  assert.deepStrictEqual([mtext.x, mtext.y, mtext.text], [300, 400, 'HELLO'], 'mtext insert point flattened');
  near(mtext.rot, 0, 'mtext direction (0,1,0) becomes the horizontal (1,0,0)');
  const [leader] = by('leader');
  assert.deepStrictEqual(leader.pts.map((p) => [p.x, p.y]), [[100, 200], [120, 210]], 'leader vertices flattened');
  const [tol] = by('gdtol');
  assert.deepStrictEqual([tol.x, tol.y], [300, 500], 'tolerance point flattened');
  near(tol.rot, 0, 'tolerance direction becomes horizontal');

  // dimensions: all four import as real dimensions with the right geometry and values
  const dims = by('dim');
  assert.strictEqual(dims.length, 4, 'every dimension parses as a real dimension');
  assert.ok(!by('insert').some((e) => String(e.name).startsWith('*D')), 'no dimension falls back to a picture block');
  const vdim = dims.find((e) => (e.kind || 'line') === 'line' && e.x2 === e.x1);
  assert.ok(vdim, 'vertical dimension');
  assert.deepStrictEqual([vdim.x1, vdim.y1, vdim.x2, vdim.y2, vdim.ox, vdim.oy], [100, 200, 100, 260, 100, 100], 'vertical dimension points');
  near(vdim.rot, Math.PI / 2, 'vertical dimension rotation');
  assert.deepStrictEqual([vdim.tpx, vdim.tpy], [110, 230], 'hand-placed text point is not shifted');
  near(Ent.dimValue(vdim), 60, 'vertical dimension value (42 recomputed from the plane)');
  const hdim = dims.find((e) => (e.kind || 'line') === 'line' && e.x2 !== e.x1);
  assert.ok(hdim, 'horizontal dimension');
  assert.deepStrictEqual([hdim.x1, hdim.y1, hdim.x2, hdim.y2, hdim.ox, hdim.oy], [100, 200, 160, 200, 100, 230], 'horizontal dimension points');
  near(hdim.rot, 0, 'horizontal dimension rotation');
  near(Ent.dimValue(hdim), 60, 'horizontal dimension value');
  const adim = dims.find((e) => e.kind === 'ang');
  assert.ok(adim, 'angular dimension');
  assert.deepStrictEqual([adim.vx, adim.vy, adim.x1, adim.y1, adim.x2, adim.y2, adim.ox, adim.oy], [100, 200, 150, 200, 100, 300, 110, 220], 'angular dimension points');
  near(Ent.dimValue(adim), 90, 'angular dimension value (degrees)');
  const rdim = dims.find((e) => e.kind === 'rad');
  assert.ok(rdim, 'radius dimension');
  assert.deepStrictEqual([rdim.x1, rdim.y1, rdim.r, rdim.ox, rdim.oy], [100, 200, 5, 110, 220], 'radius dimension points');
  near(Ent.dimValue(rdim), 5, 'radius dimension value');

  /* ---------- files that must not be touched ---------- */
  const planEnts = [rec('LINE', [[8, 0], [10, 10], [20, 20], [30, 0], [11, 30], [21, 40], [31, 0]])];
  const planDxf = dxfText(planEnts);
  const plan = await toDXF(fakeDoc(planEnts, { origin: { x: 0, y: 0, z: 0 }, xAxis: { x: 1, y: 0, z: 0 }, yAxis: { x: 0, y: 1, z: 0 } }), planDxf);
  assert.strictEqual(plan, planDxf, 'a plan-view UCS (normal +Z) leaves the DXF alone');
  const turnedUcs = await toDXF(fakeDoc(planEnts, { origin: { x: 0, y: 0, z: 0 }, xAxis: { x: 0, y: 1, z: 0 }, yAxis: { x: -1, y: 0, z: 0 } }),
    planDxf);
  assert.strictEqual(turnedUcs, planDxf, 'a UCS turned about Z is still a plan view: nothing to flatten');
  const noMatch = await toDXF(fakeDoc(planEnts, ucs), planDxf);
  assert.strictEqual(noMatch, planDxf, 'an elevation UCS on entities that use the world plane leaves the DXF alone');
  const oddAxes = await toDXF(fakeDoc(ents, { origin: { x: 0, y: 0, z: 0 }, xAxis: { x: 0, y: 0, z: 1 }, yAxis: { x: 0, y: -1, z: 0 } }), rawDxf);
  assert.strictEqual(oddAxes, rawDxf, 'a UCS plane whose axes are not the OCS axes of its normal is left alone (no guessing)');

  console.log('dwg-ucs-plane: all tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
