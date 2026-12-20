// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Pictures pasted into a drawing (OLE2FRAME objects).
 * An OLE2FRAME holds an OLE compound file with the picture inside; Cadora reads the picture and shows it,
 * and keeps the record itself so a save writes it back unchanged.
 *   1. the compound-file reader (small streams in the mini stream, large ones in normal sectors)
 *   2. picture lookup: Paint-style CONTENTS bitmap, bare DIB, "Package" payload, nothing usable
 *   3. the DXF OLE2FRAME record (hex chunks, corners) and its display graphics
 *   4. open -> save (DXF 2000 and DWG): the records, in model space and inside a block, survive
 * Run with: node webcad/tests/ole-pictures.test.js */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
global.window = global;
const load = (rel) => { const full = path.join(ROOT, 'js', rel); vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: full }); };
for (const rel of ['geometry.js', 'mtext.js', 'entities.js', 'io.js', 'dxf2000.js', 'ole.js', 'dxfproxy.js']) load(rel);

const { buildCfb, bmp24, PREFIX: prefix, frameGroups } = require('./fixtures/ole-fixture.js');

/* the same bitmap without the 14-byte file header: a bare DIB */
const dibOf = (bmp) => bmp.subarray(14);

(async () => {
  /* ---------- 1. compound file reader ---------- */
  const small = bmp24(6, 4, [200, 30, 30]);                 // < 4096 bytes: lives in the mini stream
  const large = bmp24(40, 40, [20, 120, 220]);              // > 4096 bytes: normal sectors
  assert.ok(small.length < 4096 && large.length > 4096, 'test pictures cover both storage kinds');
  const c1 = buildCfb([{ name: '\u0001Ole', data: Buffer.from([1, 0, 0, 2]) }, { name: 'CONTENTS', data: small }, { name: '\u0001CompObj', data: Buffer.from('PBrush') }]);
  const s1 = Ole.readContainer(new Uint8Array(c1));
  assert.ok(s1, 'a compound file with small streams opens');
  assert.deepStrictEqual([...s1.keys()].sort(), ['\u0001CompObj', '\u0001Ole', 'CONTENTS'], 'all streams are listed');
  assert.ok(Buffer.from(s1.get('CONTENTS')).equals(small), 'a mini-stream stream reads back byte for byte');
  assert.strictEqual(Buffer.from(s1.get('\u0001CompObj')).toString(), 'PBrush');
  const c2 = buildCfb([{ name: 'CONTENTS', data: large }, { name: '\u0001Ole', data: Buffer.from([1, 2, 3]) }]);
  const s2 = Ole.readContainer(new Uint8Array(c2));
  assert.ok(Buffer.from(s2.get('CONTENTS')).equals(large), 'a large stream reads back byte for byte');
  assert.strictEqual(Ole.readContainer(new Uint8Array(200)), null, 'not a compound file');
  assert.strictEqual(Ole.readContainer(new Uint8Array(Buffer.from('D0CF11E0A1B11AE1'.repeat(1) + '00'.repeat(600), 'hex'))), null, 'a damaged header is refused, not a crash');
  assert.doesNotThrow(() => Ole.readContainer(new Uint8Array(c2.subarray(0, 700))), 'a cut-off file does not throw');

  /* ---------- 2. picture lookup ---------- */
  let p = Ole.pictureFromBytes(new Uint8Array(Buffer.concat([prefix, c1])));
  assert.ok(p && p.mime === 'image/bmp' && p.w === 6 && p.h === 4, 'Paint-style CONTENTS bitmap found behind the prefix: ' + JSON.stringify(p && { mime: p.mime, w: p.w, h: p.h }));
  assert.ok(Buffer.from(p.bytes).equals(small), 'and returned unchanged');
  p = Ole.pictureFromBytes(new Uint8Array(c2));
  assert.ok(p && p.w === 40 && p.h === 40, 'a large bitmap');
  const c3 = buildCfb([{ name: 'CONTENTS', data: dibOf(small) }]);
  p = Ole.pictureFromBytes(new Uint8Array(c3));
  assert.ok(p && p.mime === 'image/bmp' && p.w === 6 && p.h === 4 && p.bytes[0] === 0x42 && p.bytes[1] === 0x4D, 'a bare DIB gets its file header');
  assert.strictEqual(Buffer.from(p.bytes).readUInt32LE(10), 54, 'the pixel offset points past the headers');
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 13]), Buffer.from('IHDR'), Buffer.from([0, 0, 0, 9, 0, 0, 0, 7]), Buffer.alloc(30)]);
  const c4 = buildCfb([{ name: '\u0001Ole10Native', data: Buffer.concat([Buffer.from([0, 0, 0, 0, 2, 0]), Buffer.from('pic.png\0C:\\pic.png\0'), png]) }]);
  p = Ole.pictureFromBytes(new Uint8Array(c4));
  assert.ok(p && p.mime === 'image/png' && p.w === 9 && p.h === 7, 'a picture inside a Package payload');
  const c5 = buildCfb([{ name: 'WordDocument', data: Buffer.from('not a picture at all, just words '.repeat(8)) }]);
  assert.strictEqual(Ole.pictureFromBytes(new Uint8Array(c5)), null, 'nothing usable: null');
  assert.strictEqual(Ole.pictureFromBytes(new Uint8Array(0)), null);
  assert.strictEqual(Ole.pictureFromBytes(null), null);
  const url = Ole.dataUrl(Ole.pictureFromBytes(new Uint8Array(c1)));
  assert.ok(url.startsWith('data:image/bmp;base64,Qk'), 'data URL for the page');
  assert.ok(Buffer.from(url.split(',')[1], 'base64').equals(small), 'data URL decodes to the bitmap');

  /* ---------- 3. the DXF record ---------- */
  const frame = (x1, y1, x2, y2, cfb, handle) => ({ type: 'OLE2FRAME', owner: '1F', groups: frameGroups(x1, y1, x2, y2, cfb, handle, '1F') });
  const rec = frame(100, 200, 160, 150, c1, 'AB');   // upper-left (100,200), lower-right (160,150)
  const corners = Ole.frameCorners(rec.groups);
  assert.deepStrictEqual(corners, { x1: 100, y1: 150, x2: 160, y2: 200 }, 'corners are normalised');
  const pic = Ole.framePicture(rec.groups);
  assert.ok(pic && pic.w === 6 && pic.h === 4, 'the picture is read from the hex chunks');
  const shown = DxfProxy.ents([rec, { type: 'OLE2FRAME', groups: [[8, '0'], [10, '1'], [20, '2'], [11, '3'], [21, '1']] }], {});
  assert.strictEqual(shown.length, 1, 'a frame without a readable picture draws nothing');
  const im = shown[0];
  assert.deepStrictEqual([im.type, im.x, im.y, im.w, im.h, im.rot, im.layer], ['image', 100, 150, 60, 50, 0, '0'], 'image placed over the frame');
  assert.ok(im.src.startsWith('data:image/bmp;base64,') && im._proxy, 'display-only picture');
  assert.ok(Ent.bbox(im).x2 - Ent.bbox(im).x1 === 60, 'its bounds are the frame');
  const moved = Ent.transform(im, [2, 0, 0, 2, 10, 20]);   // as when a block reference is scaled and moved
  assert.deepStrictEqual([moved.x, moved.y, moved.w, moved.h], [210, 320, 120, 100], 'a picture inside a block follows the reference');

  /* ---------- 4. open -> save ---------- */
  const baseDoc = () => ({
    currentLayer: '0', ltScale: 1, annoScale: 1, units: 'mm',
    layers: [{ name: '0', color: 7, visible: true, locked: false, lt: 'CONTINUOUS', lw: 0.25 }],
    textStyles: { Standard: { font: 'Arial', height: 0, width: 1 } }, dimStyles: {},
    blocks: { SEAL: { base: { x: 0, y: 0 }, ents: [{ id: 5, type: 'circle', layer: '0', cx: 5, cy: 5, r: 5 }] } },
    entities: [{ id: 1, type: 'line', layer: '0', x1: 0, y1: 0, x2: 10, y2: 5 }, { id: 2, type: 'insert', layer: '0', name: 'SEAL', x: 300, y: 300, sx: 3, sy: 3, rot: 0 }],
    layouts: [{ name: 'Layout1', ents: [] }], nextId: 6,
  });
  const inBlock = frame(0, 10, 10, 0, c2, 'AC');
  const doc = baseDoc();
  doc.dxfRaw = { entities: [rec], paper: [], blocks: { SEAL: [inBlock] }, objects: [], classes: [], appIds: [] };
  doc.blocks.SEAL.raw = [inBlock];
  const dxf = IO.toDXF2000(doc);
  assert.strictEqual((dxf.match(/\nOLE2FRAME\r?\n/g) || []).length, 2, 'both OLE2FRAME records are written back (model space and block)');
  const back = IO.fromDXF(dxf);
  assert.strictEqual(back.raw.entities.filter((r) => r.type === 'OLE2FRAME').length, 1, 'model-space record read again');
  assert.strictEqual(((back.raw.blocks.SEAL || []).filter((r) => r.type === 'OLE2FRAME')).length, 1, 'block record read again');
  const again = Ole.framePicture(back.raw.entities.find((r) => r.type === 'OLE2FRAME').groups);
  assert.ok(again && Buffer.from(again.bytes).equals(small), 'the picture data is unchanged after a save');
  // a block reference shows the pictures its block keeps
  Ent.setStyleSource(() => ({ dimStyles: {}, textStyles: {} }));
  Ent.setBlockSource(() => back.blocks);
  const probe = { type: 'insert', layer: '0', name: 'SEAL', x: 300, y: 300, sx: 3, sy: 3, rot: 0 };
  const kidPics = Ent.children(probe).filter((k) => k.type === 'image');
  assert.strictEqual(kidPics.length, 1, 'the block reference yields its picture');
  assert.deepStrictEqual([kidPics[0].x, kidPics[0].y, kidPics[0].w, kidPics[0].h], [300, 300, 30, 30], 'scaled and placed with the reference');

  const A = await import('file://' + path.join(ROOT, 'vendor', 'acad-ts', 'acad-ts.min.js'));
  window.__ACAD_TS__ = A;
  load('dwg.js');
  const DWG = vm.runInThisContext('DWG');
  const bytes = await DWG.fromDXF(dxf, 'AC1032');
  assert.ok(bytes && bytes.length > 1000, 'DWG 2018 save works with pictures in the drawing');
  const viaDwg = await DWG.toDXF(bytes);
  assert.ok((viaDwg.match(/\nOLE2FRAME\r?\n/g) || []).length >= 1, 'pictures survive a DWG save');
  console.log('ole-pictures: all tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
