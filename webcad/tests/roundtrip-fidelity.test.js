/* Round-trip fidelity tests: DXF 2000 and the bundled acad-ts DWG codec.
   Every WebCAD-representable object, style, layout flag and foreign raw record
   must survive export -> import unchanged (numbers within float tolerance). */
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

const P = (x, y) => ({ x, y });
let hseq = 0x100;
const NH = () => (hseq++).toString(16).toUpperCase();
const longText = 'L'.repeat(300) + ' Ø°±';

const mk = (e) => ({ ...e, _dxfHandle: NH() });

const doc = {
  currentLayer: 'DIMS', ltScale: 2, annoScale: 1, units: 'mm',
  layers: [
    { name: '0', color: 7, visible: true, locked: false, lt: 'CONTINUOUS', lw: 0.25 },
    { name: 'DIMS', color: 3, visible: false, locked: true, lt: 'HIDDEN', lw: 0.5, trueColor: 0x336699, _flags: 1 },
    { name: 'CUSTOM', color: 12, visible: true, locked: false, lt: 'MYDASH', lw: 0.35 },
  ],
  textStyles: {
    Standard: { font: 'Arial', height: 0, width: 1 },
    Note: { font: 'Times New Roman', height: 2, width: 0.8, fontFile: 'times.ttf', bigFont: 'big.shx', oblique: 15, flags: 0, gen: 0, lastH: 2.5, _codes: [[1071, '3']] },
  },
  dimStyles: {
    Standard: {
      txt: 2.5, asz: 2.5, exo: 0.625, exe: 1.25, dec: 2, prefix: 'X', suffix: 'Y', scale: 1,
      tstyle: 'Note', tad: 'above', arrow: 'closed', lfac: 1,
      tolUpper: 0.1, tolLower: 0.2, tolMode: 'limits', tolFac: 1, tolDec: 2,
      _codes: [[4, 'ARCHTICK'], [278, '3']],
    },
  },
  blocks: {
    Door: {
      base: P(0, 0), flags: 2, ents: [
        mk({ type: 'line', layer: '0', x1: 0, y1: 0, x2: 10, y2: 0 }),
        mk({ type: 'attdef', layer: '0', x: 2, y: 2, h: 2, rot: 0.2, tag: 'TAG1', prompt: 'Tag {one} %%c', def: 'A{B} \\U+0041', align: 'right', style: 'Note', invisible: true }),
      ],
    },
  },
  entities: [
    mk({ type: 'line', layer: '0', x1: 0, y1: 0, x2: 100, y2: 0, lt: 'HIDDEN', lw: 0.35, _lwDxf: 35, color: 3, trueColor: 0x112233 }),
    mk({ type: 'circle', layer: '0', cx: 4, cy: 5, r: 3, color: 2 }),
    mk({ type: 'arc', layer: '0', cx: 6, cy: 7, r: 2, a1: 0.2, a2: 2.4 }),
    mk({ type: 'point', layer: '0', x: 3, y: 4 }),
    mk({ type: 'xline', layer: '0', x: 5, y: 6, dx: -1 / Math.sqrt(5), dy: 2 / Math.sqrt(5) }),
    mk({ type: 'ray', layer: '0', x: 1, y: 2, dx: Math.SQRT1_2, dy: Math.SQRT1_2 }),
    mk({ type: 'text', layer: '0', x: 10, y: 10, h: 5, rot: 0.3, text: 'Ø10 ±0.1 90° %%', align: 'center', style: 'Note', wf: 1, font: 'Georgia', bold: true, italic: true }),
    mk({ type: 'text', layer: '0', x: 12, y: 12, h: 2, rot: 0, text: 'A{B} 中文 %%c \\U+0041', align: 'left', style: 'Standard' }),
    mk({ type: 'text', layer: '0', x: 5, y: 5, h: 2, rot: 0, text: longText, align: 'left', style: 'Standard' }),
    mk({ type: 'mtext', layer: '0', x: 20, y: 20, h: 3, w: 40, rot: 0.1, text: 'Hello\\PWorld', align: 'right', style: 'Note' }),
    mk({ type: 'insert', layer: '0', name: 'Door', x: 50, y: 50, sx: 2, sy: 1, rot: 0.5, attribs: { TAG1: 'B' } }),
    mk({ type: 'leader', layer: 'DIMS', pts: [P(0, 0), P(10, 10), P(20, 10)], text: 'Lead', h: 2.5, arrow: 'closed' }),
    mk({ type: 'table', layer: 'DIMS', x: 30, y: 30, rows: [5, 5], cols: [20, 20], cells: [['A', 'B'], ['1', '2']], th: 2, style: 'Note' }),
    mk({ type: 'gdtol', layer: 'DIMS', x: 60, y: 60, h: 5, sym: 'Position', tol: 0.1, dia: true, datums: ['A', 'B'], style: 'Standard' }),
    mk({ type: 'datum', layer: 'DIMS', x: 70, y: 70, h: 5, tag: 'A', style: 'Standard' }),
    mk({ type: 'wipeout', layer: '0', pts: [P(0, 40), P(20, 40), P(20, 50)] }),
    mk({ type: 'region', layer: '0', loops: [[P(0, 60), P(10, 60), P(10, 70), P(0, 70)], [P(3, 63), P(7, 63), P(7, 67), P(3, 67)]] }),
    mk({ type: 'image', layer: '0', x: 80, y: 10, w: 20, h: 10, src: 'data:image/png;base64,AAAA' }),
    mk({ type: 'spline', layer: '0', pts: [P(0, 0), P(10, 20), P(30, 10), P(40, 30)], closed: false }),
    mk({ type: 'ellipse', layer: '0', cx: 90, cy: 90, ra: 10, rb: 4, rot: 0.2 }),
    mk({ type: 'pline', layer: '0', pts: [P(0, 0), P(20, 0), P(20, 20)], bulges: [0, 0.5, 0], closed: true }),
    mk({ type: 'hatch', layer: '0', pattern: 'ANSI31', loops: [[P(0, 0), P(30, 0), P(30, 20), P(0, 20)]], pat: [{ a: 45, ox: 0, oy: 0, dx: 3.175, dy: 3.175, dash: null }], grad: { type: 'linear', c1: '#ff0000', c2: '#0000ff' } }),
    mk({ type: 'dim', layer: 'DIMS', kind: 'linear', x1: 0, y1: 80, x2: 50, y2: 80, ox: 25, oy: 90, rot: 0, dimstyle: 'Standard', prefix: 'P', suffix: 'S', h: 4 }),
    mk({ type: 'dim', layer: 'DIMS', kind: 'rad', x1: 100, y1: 100, r: 20, ox: 115, oy: 115, dimstyle: 'Standard' }),
    mk({ type: 'dim', layer: 'DIMS', kind: 'dia', x1: 100, y1: 140, r: 15, ox: 115, oy: 155, dimstyle: 'Standard' }),
    mk({ type: 'dim', layer: 'DIMS', kind: 'ang', vx: 0, vy: 160, x1: 20, y1: 160, x2: 0, y2: 180, ox: 15, oy: 170, dimstyle: 'Standard' }),
    mk({ type: 'dim', layer: 'DIMS', kind: 'ord', x1: 60, y1: 160, ox: 80, oy: 170, axis: 'x', bx: 60, by: 160, dimstyle: 'Standard' }),
    mk({ type: 'dim', layer: 'DIMS', kind: 'arcl', cx: 0, cy: 100, r: 20, a1: 0, a2: 1.2, ox: 10, oy: 110, dimstyle: 'Standard' }),
  ],
  layouts: [{
    name: 'Layout1', paper: 'ISO A3', orient: 'landscape', view: null, init: false,
    ents: [
      mk({ type: 'vport', layer: '0', x1: 10, y1: 10, x2: 210, y2: 150, cx: 50, cy: 50, k: 2, locked: true }),
      mk({ type: 'line', layer: 'DIMS', x1: 0, y1: 0, x2: 100, y2: 100 }),
    ],
  }],
  dxfMeta: {
    header: { $INSUNITS: '4' },
    headerCodes: { $INSUNITS: [[70, '4']], $USERI1: [[70, '7']], $EXTMIN: [[10, '1'], [20, '2'], [30, '0']] },
    tableHandles: { layer: {}, ltype: { MYDASH: 'LT9' }, style: {}, dimstyle: {}, block: {}, blockRec: {}, appid: {} },
    linetypes: { MYDASH: { desc: 'My dash', pat: [10, -2, 0, -2] } },
  },
  dxfRaw: {
    entities: [
      { type: 'OLE2FRAME', owner: 'BR0', groups: [['5', 'RAW1'], ['330', 'BR0'], ['100', 'AcDbEntity'], ['8', '0'], ['100', 'AcDbOle2Frame'], ['1', 'payload']] },
      { type: '3DFACE', owner: 'BR0', groups: [['5', 'RAW3'], ['330', 'BR0'], ['100', 'AcDbEntity'], ['8', '0'], ['100', 'AcDbFace'], ['10', '0'], ['20', '0'], ['30', '1'], ['11', '1'], ['21', '0'], ['31', '1'], ['12', '0'], ['22', '1'], ['32', '1'], ['13', '1'], ['23', '1'], ['33', '1']] },
    ],
    paper: [{ type: 'OLE2FRAME', owner: 'BR1', groups: [['5', 'RAW2'], ['330', 'BR1'], ['100', 'AcDbEntity'], ['8', '0'], ['100', 'AcDbOle2Frame'], ['1', 'paper']] }],
    blocks: {},
    objects: [
      { type: 'DICTIONARY', groups: [['5', 'R0'], ['330', '0'], ['100', 'AcDbDictionary'], ['281', '1'], ['3', 'ACAD_LAYOUT'], ['350', 'R1']] },
      { type: 'DICTIONARY', groups: [['5', 'R1'], ['330', 'R0'], ['100', 'AcDbDictionary'], ['281', '1']] },
      { type: 'DICTIONARYVAR', groups: [['5', 'R2'], ['330', 'R1'], ['100', 'AcDbDictionaryVar'], ['280', '0'], ['1', 'keepme']] },
    ],
    classes: [{ type: 'CLASS', groups: [['1', 'MYCLASS'], ['2', 'MyApp'], ['3', 'My App'], ['90', '0'], ['91', '1'], ['280', '0'], ['281', '0']] }],
    appIds: ['MYAPP'],
  },
};

const IGNORE = new Set(['id', '_dxfHandle', '_af']);
function same(orig, got, where) {
  for (const k of Object.keys(orig)) {
    if (IGNORE.has(k)) continue;
    const a = orig[k], b = got[k];
    if (typeof a === 'number' && typeof b === 'number') {
      const tol = 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));
      assert.ok(Math.abs(a - b) <= tol, `${where}.${k}: ${a} != ${b}`);
    } else if (a && b && typeof a === 'object') {
      assert.ok(typeof b === 'object', `${where}.${k}: missing object`);
      if (Array.isArray(a)) {
        assert.ok(Array.isArray(b) && a.length === b.length, `${where}.${k}: array length ${b && b.length}`);
        a.forEach((v, i) => same(v, b[i], `${where}.${k}[${i}]`));
      } else same(a, b, `${where}.${k}`);
    } else {
      assert.strictEqual(b, a, `${where}.${k}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`);
    }
  }
}

function byHandle(list) {
  const m = new Map();
  for (const e of list) if (e && e._dxfHandle) m.set(String(e._dxfHandle).toUpperCase(), e);
  return m;
}

function checkRoundTrip(res, label, opts = {}) {
  assert.strictEqual(res.entities.length, doc.entities.length, `${label}: entity count`);
  const map = byHandle(res.entities);
  for (const e of doc.entities) {
    const got = map.get(e._dxfHandle);
    assert.ok(got, `${label}: missing ${e.type} handle ${e._dxfHandle}`);
    same(e, got, `${label}.${e.type}`);
  }
  const paper = byHandle(res.paper);
  for (const e of doc.layouts[0].ents) {
    const got = paper.get(e._dxfHandle);
    assert.ok(got, `${label}: missing paper ${e.type}`);
    same(e, got, `${label}.paper.${e.type}`);
  }
  assert.strictEqual(res.layers.length, doc.layers.length, `${label}: layer count`);
  for (const l of doc.layers) {
    const got = res.layers.find((x) => x.name === l.name);
    assert.ok(got, `${label}: missing layer ${l.name}`);
    for (const k of ['color', 'visible', 'locked', 'lt', 'lw', 'trueColor', '_lwDxf']) {
      if (l[k] !== undefined) assert.strictEqual(got[k], l[k], `${label}.layer.${l.name}.${k}`);
    }
  }
  assert.strictEqual(res.textStyles.Note.font, 'Times New Roman', `${label}: style font`);
  assert.ok(Math.abs(res.textStyles.Note.width - 0.8) < 1e-9, `${label}: style width`);
  assert.ok(Math.abs(res.textStyles.Note.oblique - 15) < 1e-9, `${label}: style oblique`);
  assert.strictEqual(res.textStyles.Note.bigFont, 'big.shx', `${label}: style big font`);
  if (opts.dwg) {
    for (const c of doc.dimStyles.Standard._codes) {
      assert.ok(res.dimStyles.Standard._codes.some((p) => p[0] === c[0] && p[1] === c[1]), `${label}: dimstyle code ${c[0]}`);
    }
  } else {
    assert.deepStrictEqual(res.dimStyles.Standard._codes, [[4, 'ARCHTICK'], [278, '3']], `${label}: dimstyle raw codes`);
  }
  for (const k of ['txt', 'asz', 'exo', 'exe', 'dec', 'prefix', 'suffix', 'scale', 'tstyle', 'tad', 'lfac', 'tolMode', 'tolUpper', 'tolLower', 'tolFac', 'tolDec']) {
    assert.deepStrictEqual(res.dimStyles.Standard[k], doc.dimStyles.Standard[k], `${label}.dimstyle.${k}`);
  }
  assert.strictEqual(res.units, 'mm', `${label}: units`);
  assert.strictEqual(res.header.$CLAYER, 'DIMS', `${label}: current layer`);
  assert.strictEqual(res.header.$LTSCALE, '2', `${label}: ltscale`);
  if (!opts.dwg) {
    assert.deepStrictEqual(res.headerCodes.$USERI1, [[70, '7']], `${label}: header custom var`);
    assert.deepStrictEqual(res.headerCodes.$EXTMIN, [[10, '1'], [20, '2'], [30, '0']], `${label}: header extents`);
  }
  assert.strictEqual(res.linetypes.MYDASH.desc, 'My dash', `${label}: linetype desc`);
  assert.deepStrictEqual(res.linetypes.MYDASH.pat, [10, -2, 0, -2], `${label}: linetype pattern`);
  if (!opts.dwg) assert.strictEqual(res.tableHandles.ltype.MYDASH, 'LT9', `${label}: table handle`);
  const blk = res.blocks.Door;
  assert.ok(blk, `${label}: block Door`);
  if (!opts.dwg) assert.strictEqual(blk.flags, 2, `${label}: block flags`);
  assert.strictEqual(blk.ents.length, 2, `${label}: block entity count`);
  const ba = blk.ents.find((e) => e.type === 'attdef');
  assert.strictEqual(ba.align, 'right', `${label}: attdef align`);
  assert.strictEqual(ba.style, 'Note', `${label}: attdef style`);
  assert.strictEqual(ba.invisible, true, `${label}: attdef invisible`);
  assert.strictEqual(ba.def, 'A{B} \\U+0041', `${label}: attdef default`);
  assert.strictEqual(ba.prompt, 'Tag {one} %%c', `${label}: attdef prompt`);
  assert.strictEqual(res.raw.classes.length, 1, `${label}: CLASSES`);
  assert.ok(res.raw.appIds.includes('MYAPP'), `${label}: APPID`);
  if (!opts.dwg) {
    assert.ok(res.raw.entities.some((r) => r.type === 'OLE2FRAME'), `${label}: foreign entity`);
    assert.ok(res.raw.entities.some((r) => r.type === '3DFACE'), `${label}: 3DFACE preserved raw`);
    assert.ok(res.raw.paper.some((r) => r.type === 'OLE2FRAME'), `${label}: foreign paper entity`);
    assert.ok(res.raw.objects.some((r) => r.type === 'DICTIONARYVAR' && r.groups.some((p) => p[0] === 1 && p[1] === 'keepme')), `${label}: foreign OBJECT`);
  }
}

/* ---------- DXF 2000 round trip ---------- */
const dxf = IO.toDXF2000(doc);
if (process.env.DEBUG_RT) fs.writeFileSync(process.env.DEBUG_RT, dxf);
assert.ok(dxf.includes('WEBCAD'), 'private XDATA appid is written');
assert.ok(dxf.includes('3DFACE'), 'foreign 3DFACE is written verbatim');
const seen = new Set();
const lines = dxf.split(/\r?\n/);
for (let i = 0; i + 1 < lines.length; i += 2) {
  const c = lines[i].trim(), v = lines[i + 1].trim();
  if ((c === '5' || c === '105') && v && v !== '0') {
    assert.ok(!seen.has(v), 'duplicate DXF handle ' + v);
    seen.add(v);
  }
}
const res = IO.fromDXF(dxf);
checkRoundTrip(res, 'DXF');

/* ---------- bundled acad-ts DWG round trip ---------- */
(async () => {
  const A = await import('file://' + path.join(__dirname, '..', 'vendor', 'acad-ts', 'acad-ts.min.js'));
  const ascii = dxf.replace(/[^\x00-\x7f]/g, (c) => '\\U+' + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0'));
  const adoc = A.DxfReader.readFromStream(new TextEncoder().encode(ascii), () => {});
  adoc.header.version = A.ACadVersion.AC1032;
  const dwg = new Uint8Array(A.DwgWriter.writeToBuffer(adoc));
  assert.ok(dwg.length > 1000, 'DWG bytes written');
  const back = A.DwgReader.readFromStream(dwg, () => {});
  const parts = [];
  new A.DxfWriter({ write: (s) => parts.push(s) }, back, false).write();
  if (process.env.DEBUG_RT) fs.writeFileSync(process.env.DEBUG_RT + '.dwg.dxf', parts.join(''));
  const res2 = IO.fromDXF(parts.join(''));
  checkRoundTrip(res2, 'DWG', { dwg: true });
  console.log('roundtrip-fidelity: all assertions passed');
})().catch((e) => {
  console.error(e && e.stack || e);
  process.exit(1);
});
