/* ==========================================================================
   Cadora OLE pictures

   A picture pasted into a drawing from Paint, Word, a scanner or the clipboard is stored in the file as an
   OLE2FRAME object: an OLE compound file (the same container old Office documents use) holding the picture.
   This module opens that container and returns the picture, so the drawing can show it.

     Ole.frameCorners(groups)         -> { x1, y1, x2, y2 } upper-left / lower-right corners of the frame
     Ole.framePicture(groups)         -> { mime, bytes, w, h } | null        (a DXF OLE2FRAME record)
     Ole.pictureFromBytes(bytes)      -> { mime, bytes, w, h } | null        (raw frame data, container or not)
     Ole.readContainer(bytes)         -> Map(name -> Uint8Array) | null      (the streams of a compound file)
     Ole.dataUrl(picture)             -> 'data:image/...;base64,...'

   Own implementation of the public, documented compound-file layout (sectors, FAT, mini-FAT, directory).
   ========================================================================== */
(function (root) {
  'use strict';
  const SIG = [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1];
  const MAXREG = 0xFFFFFFFA;       // sector numbers above this are markers (free, end of chain, FAT, DIFAT)
  const MAX_SECTORS = 1 << 22;     // a guard against damaged files

  const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
  const u16 = (b, o) => b[o] | (b[o + 1] << 8);
  const hasSig = (b, o) => { if (o + 8 > b.length) return false; for (let i = 0; i < 8; i++) if (b[o + i] !== SIG[i]) return false; return true; };

  function indexOfSig(b) {
    for (let i = 0; i + 8 <= b.length; i++) if (b[i] === SIG[0] && hasSig(b, i)) return i;
    return -1;
  }

  /* Read every stream of a compound file. Returns a Map(name -> bytes) or null when `b` is not one. */
  function readContainer(b0) {
    if (!b0 || b0.length < 512) return null;
    const at = indexOfSig(b0);
    if (at < 0) return null;
    const b = at ? b0.subarray(at) : b0;
    const ss = 1 << u16(b, 30), mss = 1 << u16(b, 32);
    if (ss < 128 || ss > 65536 || mss < 16 || mss > ss) return null;
    const cut = u32(b, 56), dirStart = u32(b, 48), miniStart = u32(b, 60), difStart = u32(b, 68), nDif = u32(b, 72);
    const secOff = (i) => (i + 1) * ss;
    const perSec = ss >> 2;
    // the FAT (which sectors follow which) is listed in the header (109 entries) and then in DIFAT sectors
    const fatSecs = [];
    for (let i = 0; i < 109; i++) { const s = u32(b, 76 + i * 4); if (s < MAXREG) fatSecs.push(s); }
    let ds = difStart;
    for (let n = 0; n < nDif && ds < MAXREG && n < 4096; n++) {
      const o = secOff(ds);
      if (o + ss > b.length) break;
      for (let i = 0; i < perSec - 1; i++) { const s = u32(b, o + i * 4); if (s < MAXREG) fatSecs.push(s); }
      ds = u32(b, o + (perSec - 1) * 4);
    }
    const fat = [];
    for (const s of fatSecs) {
      const o = secOff(s);
      if (o + ss > b.length) continue;
      for (let i = 0; i < perSec; i++) fat.push(u32(b, o + i * 4));
    }
    const chain = (start, table) => {
      const out = [], seen = new Set();
      let s = start;
      while (s < MAXREG && s < table.length && !seen.has(s) && out.length < MAX_SECTORS) { seen.add(s); out.push(s); s = table[s]; }
      return out;
    };
    const readSectors = (start) => {
      const secs = chain(start, fat);
      const out = new Uint8Array(secs.length * ss);
      let n = 0;
      for (const s of secs) { const o = secOff(s); if (o >= b.length) break; const part = b.subarray(o, Math.min(b.length, o + ss)); out.set(part, n); n += ss; }
      return out;
    };
    const dir = readSectors(dirStart);
    const entries = [];
    for (let p = 0; p + 128 <= dir.length; p += 128) {
      const nameLen = u16(dir, p + 64);
      let name = '';
      for (let i = 0; i + 1 < Math.min(64, Math.max(0, nameLen - 2)); i += 2) name += String.fromCharCode(u16(dir, p + i));
      const size = u32(dir, p + 120) + u32(dir, p + 124) * 4294967296;
      entries.push({ name, type: dir[p + 66], start: u32(dir, p + 116), size });
    }
    if (!entries.length || entries[0].type !== 5) return null;
    // the mini-FAT and the mini stream (small streams share one container stream in short sectors)
    let miniFat = [];
    if (miniStart < MAXREG) {
      const mf = readSectors(miniStart);
      for (let i = 0; i + 4 <= mf.length; i += 4) miniFat.push(u32(mf, i));
    }
    const mini = entries[0].start < MAXREG ? readSectors(entries[0].start) : new Uint8Array(0);
    const streams = new Map();
    for (let i = 1; i < entries.length; i++) {
      const en = entries[i];
      if (en.type !== 2 || en.size > 0x7fffffff) continue;
      let data;
      if (en.size < cut) {
        const secs = chain(en.start, miniFat);
        data = new Uint8Array(secs.length * mss);
        let n = 0;
        for (const s of secs) { const o = s * mss; if (o >= mini.length) break; data.set(mini.subarray(o, Math.min(mini.length, o + mss)), n); n += mss; }
      } else data = readSectors(en.start);
      if (data.length > en.size) data = data.subarray(0, en.size);
      if (!streams.has(en.name)) streams.set(en.name, data);
    }
    return streams;
  }

  /* ----- pictures ----- */
  function bmpSize(b, o) {   // width/height of a BMP (with or without its file header) or 0s
    const h = o + 14 <= b.length && b[o] === 0x42 && b[o + 1] === 0x4D ? o + 14 : o;
    if (h + 16 > b.length) return null;
    const hs = u32(b, h);
    if (hs === 12) return { w: u16(b, h + 4), h: u16(b, h + 6) };
    if (hs >= 40 && hs <= 124) { const w = u32(b, h + 4) | 0, hh = u32(b, h + 8) | 0; return { w: Math.abs(w), h: Math.abs(hh) }; }
    return null;
  }
  function sniff(b, o) {   // a picture that starts at b[o]
    const n = b.length - o;
    if (n < 16) return null;
    if (b[o] === 0x89 && b[o + 1] === 0x50 && b[o + 2] === 0x4E && b[o + 3] === 0x47) {
      const be = (p) => ((b[p] << 24) | (b[p + 1] << 16) | (b[p + 2] << 8) | b[p + 3]) >>> 0;
      return { mime: 'image/png', w: be(o + 16), h: be(o + 20) };
    }
    if (b[o] === 0xFF && b[o + 1] === 0xD8 && b[o + 2] === 0xFF) return { mime: 'image/jpeg', w: 0, h: 0 };
    if (b[o] === 0x47 && b[o + 1] === 0x49 && b[o + 2] === 0x46 && b[o + 3] === 0x38) return { mime: 'image/gif', w: u16(b, o + 6), h: u16(b, o + 8) };
    if (b[o] === 0x42 && b[o + 1] === 0x4D) {   // "BM": check the sizes make sense before believing it
      const sz = bmpSize(b, o), fileSize = u32(b, o + 2), off = u32(b, o + 10);
      if (sz && sz.w > 0 && sz.h > 0 && sz.w < 30000 && sz.h < 30000 && off >= 26 && off < n && (fileSize === 0 || fileSize <= n + 64)) return { mime: 'image/bmp', w: sz.w, h: sz.h };
    }
    return null;
  }
  /* A bare DIB (BITMAPINFOHEADER + pixels, as the clipboard and the presentation cache store it): put a file header on it. */
  function wrapDib(b, o) {
    const hs = u32(b, o);
    if (!(hs === 40 || hs === 108 || hs === 124) || o + hs > b.length) return null;
    const bits = u16(b, o + 14), comp = u32(b, o + 16), used = u32(b, o + 32);
    if (![1, 4, 8, 16, 24, 32].includes(bits)) return null;
    const w = Math.abs(u32(b, o + 4) | 0), h = Math.abs(u32(b, o + 8) | 0);
    if (!w || !h || w > 30000 || h > 30000) return null;
    const masks = hs === 40 && comp === 3 ? 12 : hs === 40 && comp === 6 ? 16 : 0;
    const pal = bits <= 8 ? (used || (1 << bits)) * 4 : 0;
    const off = 14 + hs + masks + pal;
    const len = b.length - o;
    const out = new Uint8Array(14 + len);
    out[0] = 0x42; out[1] = 0x4D;
    const total = 14 + len;
    out[2] = total & 255; out[3] = (total >> 8) & 255; out[4] = (total >> 16) & 255; out[5] = (total >>> 24) & 255;
    out[10] = off & 255; out[11] = (off >> 8) & 255; out[12] = (off >> 16) & 255; out[13] = (off >>> 24) & 255;
    out.set(b.subarray(o), 14);
    return { mime: 'image/bmp', bytes: out, w, h };
  }
  function findPicture(b, maxScan) {   // a picture at the start of `b`, or a little way into it
    const lim = Math.min(b.length - 16, maxScan == null ? 512 : maxScan);
    for (let o = 0; o <= lim; o++) {
      const c = b[o];
      if (c !== 0x42 && c !== 0x89 && c !== 0xFF && c !== 0x47) continue;
      const s = sniff(b, o);
      if (s) return { mime: s.mime, bytes: o ? b.subarray(o) : b, w: s.w, h: s.h };
    }
    return null;
  }

  /* The picture inside the streams of an OLE object. Paint and most image editors keep it in CONTENTS;
     "Package" objects wrap a file in \x01Ole10Native; Office objects keep a cached copy in \x02OlePres000. */
  function pictureFromStreams(streams) {
    if (!streams) return null;
    const pick = (name) => { for (const [k, v] of streams) if (k.replace(/[\x00-\x04]/g, '').toLowerCase() === name) return v; return null; };
    const c = pick('contents');
    if (c) {
      const p = findPicture(c, 64) || (c.length > 44 ? wrapDib(c, 0) : null);
      if (p) return p;
    }
    const n10 = pick('ole10native');
    if (n10) { const p = findPicture(n10, Math.min(2048, n10.length)); if (p) return p; }
    for (const [k, v] of streams) {
      if (!/^\x02?olepres\d*$/i.test(k.replace(/[\x01\x03]/g, ''))) continue;
      // header: clipboard format marker (4+4), target device (4 = none), aspect, lindex, advf, reserved, width, height, size, then the data
      const p = findPicture(v, 96) || (v.length > 80 ? wrapDib(v, 28) : null);
      if (p) return p;
    }
    for (const [, v] of streams) { const p = findPicture(v, 64); if (p && p.bytes.length > 64) return p; }
    return null;
  }

  function pictureFromBytes(bytes) {
    if (!bytes || bytes.length < 32) return null;
    const streams = readContainer(bytes);
    if (streams) { const p = pictureFromStreams(streams); if (p) return p; }
    return findPicture(bytes, 256);
  }

  /* ----- DXF OLE2FRAME record ----- */
  function frameBytes(groups) {
    const parts = [];
    let total = 0;
    for (const p of groups) {
      if (+p[0] !== 310) continue;
      const hex = String(p[1]).trim();
      const n = hex.length >> 1;
      const a = new Uint8Array(n);
      for (let i = 0; i < n; i++) { const v = parseInt(hex.substr(i * 2, 2), 16); a[i] = isNaN(v) ? 0 : v; }
      parts.push(a); total += n;
    }
    if (parts.length === 1) return parts[0];
    const out = new Uint8Array(total);
    let o = 0;
    for (const a of parts) { out.set(a, o); o += a.length; }
    return out;
  }
  const num = (groups, code) => { for (const p of groups) if (+p[0] === code) { const v = parseFloat(p[1]); return isNaN(v) ? null : v; } return null; };
  function frameCorners(groups) {
    const x1 = num(groups, 10), y1 = num(groups, 20), x2 = num(groups, 11), y2 = num(groups, 21);
    if ([x1, y1, x2, y2].some((v) => v == null || !isFinite(v))) return null;
    return { x1: Math.min(x1, x2), y1: Math.min(y1, y2), x2: Math.max(x1, x2), y2: Math.max(y1, y2) };
  }
  /* the corners of a frame as picture object data: a signature to see whether the picture was changed, and the record's
     groups with the corners of a changed picture (a turned picture keeps the box around it) */
  function frameSig(e) { return [e.x, e.y, e.w, e.h, e.rot || 0].map((v) => Math.round(v * 1e6) / 1e6).join(','); }
  function moveFrame(groups, e) {
    const co = Math.cos(e.rot || 0), si = Math.sin(e.rot || 0);
    const pts = [[0, 0], [e.w, 0], [e.w, e.h], [0, e.h]].map(([u, v]) => [e.x + u * co - v * si, e.y + u * si + v * co]);
    const x1 = Math.min(...pts.map((q) => q[0])), x2 = Math.max(...pts.map((q) => q[0])), y1 = Math.min(...pts.map((q) => q[1])), y2 = Math.max(...pts.map((q) => q[1]));
    const ax = num(groups, 10), bx = num(groups, 11), ay = num(groups, 20), by = num(groups, 21);
    const nx = { 10: ax <= bx ? x1 : x2, 11: ax <= bx ? x2 : x1 }, ny = { 20: ay <= by ? y1 : y2, 21: ay <= by ? y2 : y1 };
    return groups.map((p) => { const c = +p[0]; return nx[c] != null ? [p[0], String(nx[c])] : (ny[c] != null ? [p[0], String(ny[c])] : p); });
  }
  function framePicture(groups) {
    const bytes = frameBytes(groups);
    return bytes.length ? pictureFromBytes(bytes) : null;
  }

  /* ----- encoding ----- */
  const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  function base64(bytes) {
    if (typeof Buffer !== 'undefined' && Buffer.from) return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length).toString('base64');
    let out = '';
    const n = bytes.length;
    for (let i = 0; i < n; i += 3) {
      const a = bytes[i], b = i + 1 < n ? bytes[i + 1] : 0, c = i + 2 < n ? bytes[i + 2] : 0;
      out += B64[a >> 2] + B64[((a & 3) << 4) | (b >> 4)] + (i + 1 < n ? B64[((b & 15) << 2) | (c >> 6)] : '=') + (i + 2 < n ? B64[c & 63] : '=');
    }
    return out;
  }
  const dataUrl = (pic) => `data:${pic.mime};base64,${base64(pic.bytes)}`;

  const api = { readContainer, pictureFromBytes, pictureFromStreams, framePicture, frameCorners, frameSig, moveFrame, frameBytes, dataUrl, base64 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.Ole = api;
})(typeof window !== 'undefined' ? window : globalThis);
