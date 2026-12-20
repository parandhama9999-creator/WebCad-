// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Test fixtures for OLE pictures: a minimal OLE compound-file writer, small bitmaps, and DXF OLE2FRAME records.
 * Used by tests/ole-pictures.test.js and tests/browser/ole-image.test.js. */
'use strict';

/* ---------- a minimal compound-file writer (512-byte sectors) for the tests ---------- */
function buildCfb(streams) {
  const SS = 512, MS = 64, END = 0xFFFFFFFE, FATSECT = 0xFFFFFFFD, FREE = 0xFFFFFFFF;
  const pad = (b, n) => { const o = Buffer.alloc(n); b.copy(o); return o; };
  const small = streams.filter((s) => s.data.length < 4096), big = streams.filter((s) => s.data.length >= 4096);
  const miniFat = [], miniParts = [];
  for (const s of small) {
    s.miniStart = miniFat.length;
    const n = Math.max(1, Math.ceil(s.data.length / MS));
    for (let i = 0; i < n; i++) miniFat.push(i === n - 1 ? END : miniFat.length + 1);
    miniParts.push(pad(s.data, n * MS));
  }
  const mini = Buffer.concat(miniParts);
  const secs = (len) => Math.max(1, Math.ceil(len / SS));
  let next = 1;   // sector 0 is the FAT
  const dirSec = next++;
  let miniFatSec = END, miniStreamSec = END;
  if (small.length) { miniFatSec = next++; }
  const miniN = small.length ? secs(mini.length) : 0;
  if (small.length) { miniStreamSec = next; next += miniN; }
  big.forEach((s) => { s.start = next; s.n = secs(s.data.length); next += s.n; });
  const total = next;
  const fat = new Array(128).fill(FREE);
  fat[0] = FATSECT; fat[dirSec] = END;
  if (small.length) {
    fat[miniFatSec] = END;
    for (let i = 0; i < miniN; i++) fat[miniStreamSec + i] = i === miniN - 1 ? END : miniStreamSec + i + 1;
  }
  big.forEach((s) => { for (let i = 0; i < s.n; i++) fat[s.start + i] = i === s.n - 1 ? END : s.start + i + 1; });
  const dirEntry = (name, type, start, size, left, right, child) => {
    const e = Buffer.alloc(128);
    const nm = Buffer.from(name + '\0', 'utf16le');
    nm.copy(e, 0); e.writeUInt16LE(nm.length, 64); e[66] = type; e[67] = 1;
    e.writeUInt32LE(left, 68); e.writeUInt32LE(right, 72); e.writeUInt32LE(child, 76);
    e.writeUInt32LE(start, 116); e.writeUInt32LE(size, 120);
    return e;
  };
  const all = [...small, ...big];
  const entries = [dirEntry('Root Entry', 5, small.length ? miniStreamSec : END, mini.length, FREE, FREE, all.length ? 1 : FREE)];
  all.forEach((s, i) => entries.push(dirEntry(s.name, 2, s.start != null ? s.start : s.miniStart, s.data.length, FREE, i + 1 < all.length ? i + 2 : FREE, FREE)));
  while (entries.length % 4) entries.push(Buffer.alloc(128));
  const hdr = Buffer.alloc(512);
  Buffer.from([0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1]).copy(hdr, 0);
  hdr.writeUInt16LE(0x3E, 24); hdr.writeUInt16LE(3, 26); hdr.writeUInt16LE(0xFFFE, 28); hdr.writeUInt16LE(9, 30); hdr.writeUInt16LE(6, 32);
  hdr.writeUInt32LE(1, 44); hdr.writeUInt32LE(dirSec, 48); hdr.writeUInt32LE(4096, 56);
  hdr.writeUInt32LE(miniFatSec, 60); hdr.writeUInt32LE(small.length ? 1 : 0, 64); hdr.writeUInt32LE(END, 68); hdr.writeUInt32LE(0, 72);
  for (let i = 0; i < 109; i++) hdr.writeUInt32LE(i === 0 ? 0 : FREE, 76 + i * 4);
  const body = Buffer.alloc((total - 0) * SS);
  Buffer.from(fat.flatMap((v) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255])).copy(body, 0);
  Buffer.concat(entries).copy(body, dirSec * SS);
  if (small.length) {
    Buffer.from(miniFat.concat(new Array(128 - miniFat.length).fill(FREE)).flatMap((v) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255])).copy(body, miniFatSec * SS);
    mini.copy(body, miniStreamSec * SS);
  }
  big.forEach((s) => s.data.copy(body, s.start * SS));
  return Buffer.concat([hdr, body]);
}

/* a w x h 24-bit bitmap (with its file header); `color` is [r,g,b] for one colour or (x, y) => [r,g,b] with y = 0 the TOP row */
function bmp24(w, h, color) {
  const row = Math.ceil(w * 3 / 4) * 4, size = 54 + row * h;
  const o = Buffer.alloc(size);
  o.write('BM', 0); o.writeUInt32LE(size, 2); o.writeUInt32LE(54, 10);
  o.writeUInt32LE(40, 14); o.writeInt32LE(w, 18); o.writeInt32LE(h, 22); o.writeUInt16LE(1, 26); o.writeUInt16LE(24, 28); o.writeUInt32LE(row * h, 34);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [r, g, b] = typeof color === 'function' ? color(x, h - 1 - y) : color;   // BMP rows run bottom-up
    const p = 54 + y * row + x * 3; o[p] = b; o[p + 1] = g; o[p + 2] = r;
  }
  return o;
}


/* the 128-byte header AutoCAD writes before the container */
const PREFIX = Buffer.alloc(128, 0x55);

/* groups of an OLE2FRAME record as the DXF reader keeps them (strings), frame from upper-left (x1,y1) to lower-right (x2,y2) */
function frameGroups(x1, y1, x2, y2, cfb, handle, owner, layer) {
  const data = Buffer.concat([PREFIX, cfb]);
  const chunks = [];
  for (let i = 0; i < data.length; i += 127) chunks.push([310, data.subarray(i, i + 127).toString('hex').toUpperCase()]);
  return [[5, handle], [330, owner], [100, 'AcDbEntity'], [8, layer || '0'], [100, 'AcDbOle2Frame'], [70, 2], [3, 'Paintbrush Picture'],
    [10, x1], [20, y1], [30, 0], [11, x2], [21, y2], [31, 0], [71, 2], [72, 0], [73, 3], [90, data.length], [1, 'OLEBEGIN'], ...chunks, [1, 'OLEEND']]
    .map(([c, v]) => [c, String(v)]);
}
/* the same record as DXF text lines */
const frameDxf = (...a) => ['0', 'OLE2FRAME', ...frameGroups(...a).flatMap(([c, v]) => [String(c), v])];

module.exports = { buildCfb, bmp24, PREFIX, frameGroups, frameDxf };
