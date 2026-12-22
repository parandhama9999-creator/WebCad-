// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Rust core (WebAssembly): the DXF tokenizer must give exactly the same pairs and the same drawing as the JavaScript path.
 * Run with: node webcad/tests/browser/core-wasm.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch();
  const page = await b.newPage({ viewport: { width: 1400, height: 900 } });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.route('http://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'text/plain', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
  await page.goto('http://webcad.test/index.html'); await page.waitForTimeout(2500);
  check('core module loaded', await page.evaluate(() => CadoraCore.ready && CadoraCore.version === 1));
  const r = await page.evaluate(() => {
    let s = '0\r\nSECTION\r\n2\r\nENTITIES\r\n';
    for (let i = 0; i < 4000; i++) s += `0\r\nLINE\r\n 5 \r\n${i.toString(16)}\r\n8\r\nL${i % 7}\r\n10\r\n${i * 1.5}\r\n20\r\n${i * 0.25}\r\n11\r\n${i * 1.5 + 10}\r\n21\r\n${i * 0.25 + 5}\r\n1\r\nTé^Jxt ünïcode Ø\r\nabc\r\nBAD\r\n`;
    s += '0\r\nENDSEC\r\n0\r\nEOF\r\n';
    const lines = s.split(/\r?\n/), js = [];
    for (let i = 0; i + 1 < lines.length; i += 2) js.push([parseInt(lines[i].trim(), 10), lines[i + 1].trim()]);
    const rs = CadoraCore.dxfPairs(s);
    const same = rs.length === js.length && js.every((x, i) => (x[0] === rs[i][0] || (Number.isNaN(x[0]) && Number.isNaN(rs[i][0]))) && x[1] === rs[i][1]);
    return { n: js.length, same, lenEq: rs.length === js.length };
  });
  check('Rust tokenizer == JavaScript split/parseInt/trim (CRLF, spaces, unicode, bad codes)', r.same, JSON.stringify(r));
  // whole drawing: same entities with and without the core
  const d = await page.evaluate(() => {
    for (let i = 0; i < 1500; i++) WebCAD.api.add({ type: 'line', x1: i, y1: 0, x2: i, y2: 5 + i * 0.5 });
    const txt = IO.toDXF(WebCAD.doc);
    const withCore = IO.fromDXF(txt), ready = CadoraCore.ready; CadoraCore.ready = false;
    const without = IO.fromDXF(txt); CadoraCore.ready = ready;
    const strip = (o) => JSON.stringify(o.entities.map((e) => ({ t: e.type, a: e.x1, b: e.y1, c: e.x2, d: e.y2, l: e.layer })));
    return { len: txt.length, n1: withCore.entities.length, n2: without.entities.length, eq: strip(withCore) === strip(without) };
  });
  check('fromDXF gives the same drawing with and without the Rust core', d.eq && d.n1 === d.n2 && d.n1 > 100, JSON.stringify(d));
  // mixed drawing: fast-lane entities and slow-lane ones (extrusion, xdata, owner handles, paper space, bad numbers) side by side
  const m = await page.evaluate(() => {
    const L = [];
    const w = (c, v) => L.push(String(c), String(v));
    w(0, 'SECTION'); w(2, 'ENTITIES');
    for (let i = 0; i < 700; i++) {
      const lay = ['0', 'WALLS', 'Dim^J', 'Ünï'][i % 4];
      w(0, 'LINE'); w(5, (0x100 + i).toString(16).toUpperCase()); w(100, 'AcDbEntity'); w(8, lay); if (i % 3 === 0) w(62, (i % 255) + 1); if (i % 5 === 0) w(6, i % 2 ? 'dashed' : 'CONTINUOUS'); if (i % 7 === 0) w(370, 25 + (i % 6) * 10); if (i % 11 === 0) w(48, 0.5 + (i % 3)); if (i % 13 === 0) w(420, 16711680 + i);
      w(100, 'AcDbLine'); w(10, i * 1.25); w(20, -i * 0.5); w(30, 0); w(11, i * 1.25 + 3); w(21, 7e-3 * i); w(31, 0); if (i % 17 === 0) { w(210, 0); w(220, 0); w(230, -1); }
      w(0, 'CIRCLE'); w(8, lay); w(10, i); w(20, i); w(40, 1 + i / 3); if (i % 19 === 0) w(330, 'ABC');
      w(0, 'ARC'); w(8, lay); w(10, i); w(20, 2); w(40, 5); w(50, i % 360); w(51, (i * 7) % 360);
      w(0, 'POINT'); w(8, lay); w(10, i); w(20, 1.5);
      w(0, 'LWPOLYLINE'); w(8, lay); w(90, 3); w(70, i % 2); w(10, 0); w(20, 0); w(42, 0.25 * (i % 3)); w(10, 5); w(20, 0); w(10, 5 + i); w(20, 5); w(43, 0);
      w(0, 'LWPOLYLINE'); w(8, lay); w(90, 1); w(10, 0); w(20, 0);
      w(0, 'LINE'); w(8, lay); w(10, 'abc'); w(20, 1); w(11, 2); w(21, 2);
      w(0, 'LINE'); w(8, lay); w(67, 1); w(10, 1); w(20, 1); w(11, 2); w(21, 2);
      w(0, 'LINE'); w(8, lay); w(10, '1.5e2'); w(20, '.5'); w(11, '5.'); w(21, '+7');
      w(0, 'TEXT'); w(8, lay); w(10, i); w(20, i); w(40, 2.5); w(1, 'Hello ^J ' + i);
    }
    w(0, 'ENDSEC'); w(0, 'EOF');
    const txt = L.join('\r\n') + '\r\n';
    const withCore = IO.fromDXF(txt), ready = CadoraCore.ready; CadoraCore.ready = false;
    const without = IO.fromDXF(txt); CadoraCore.ready = ready;
    const a = JSON.stringify(withCore.entities), b = JSON.stringify(without.entities);
    const ra = JSON.stringify(withCore.raw || null), rb = JSON.stringify(without.raw || null);
    return { len: txt.length, n: withCore.entities.length, same: a === b, rawSame: ra === rb, aLen: a.length, firstDiff: a === b ? -1 : [...a].findIndex((ch, i) => ch !== b[i]) };
  });
  check('mixed fast/slow-lane drawing is identical with and without the Rust parser', m.same && m.rawSame && m.n > 3000, JSON.stringify(m));
  // TEXT, MTEXT and INSERT: every alignment, style, size, attachment, width, rotation, mirrored and undefined-block insert
  const t = await page.evaluate(() => {
    const L = [];
    const w = (c, v) => L.push(String(c), String(v));
    w(0, 'SECTION'); w(2, 'TABLES'); w(0, 'TABLE'); w(2, 'STYLE');
    w(0, 'STYLE'); w(2, 'Standard'); w(40, 0); w(41, 1); w(3, 'txt');
    w(0, 'STYLE'); w(2, 'Tall'); w(40, 4); w(41, 0.8); w(3, 'arial.ttf');
    w(0, 'ENDTAB'); w(0, 'ENDSEC');
    w(0, 'SECTION'); w(2, 'BLOCKS');
    w(0, 'BLOCK'); w(2, 'B1'); w(10, 0); w(20, 0); w(0, 'LINE'); w(8, '0'); w(10, 0); w(20, 0); w(11, 1); w(21, 1);
    w(0, 'TEXT'); w(8, '0'); w(10, 1); w(20, 1); w(40, 2); w(1, 'in block');
    w(0, 'INSERT'); w(2, 'B1'); w(10, 5); w(20, 5);
    w(0, 'ENDBLK'); w(0, 'ENDSEC');
    w(0, 'SECTION'); w(2, 'ENTITIES');
    for (let i = 0; i < 400; i++) {
      const al = i % 6, vt = i % 4, st = ['Standard', 'Tall', 'Missing'][i % 3];
      w(0, 'TEXT'); w(5, 'A' + i.toString(16)); w(8, ['0', 'TXT'][i % 2]); w(100, 'AcDbEntity'); w(100, 'AcDbText');
      w(10, i * 2); w(20, i); w(30, 0); if (i % 5) w(40, [0, 2.5, 1.75, 5][i % 4]); w(1, ['Hello %%c25 %%d %%p', 'Abc \\U+00D8 {x}', '', 'Ünï ' + i][i % 4]); w(50, (i * 13) % 360);
      if (i % 3 === 0) w(41, [0.8, 1, 1.3][i % 3 + (i % 2)] || 1); w(7, st); w(72, al); if (al) { w(11, i * 2 + 1); w(21, i + 2); w(31, 0); } w(73, vt); w(100, 'AcDbText'); w(51, 0);
      w(0, 'MTEXT'); w(8, 'M'); w(100, 'AcDbMText'); w(10, i); w(20, -i); w(30, 0); if (i % 4) w(40, [2.5, 3, 0, 1.2][i % 4]); w(41, [0, 30, 55.5][i % 3]); w(71, (i % 9) + 1); w(72, 5);
      w(3, 'Part one '); w(3, 'part two\\P'); w(1, i % 2 ? '\\pxqc;Centered ' + i + ' \\Pline two' : 'plain ' + i); if (i % 5 === 0) { w(11, 0.7); w(21, 0.7); w(31, 0); } else w(50, (i * 5) % 360); w(7, st);
      w(0, 'INSERT'); w(5, 'B' + i.toString(16)); w(8, 'I'); w(100, 'AcDbBlockReference'); w(2, i % 7 === 0 ? 'NOPE' : 'B1'); w(10, i); w(20, i * 3); w(30, i % 3 ? 0 : 1.5); if (i % 2) w(41, 1.5); if (i % 3 === 1) w(42, i % 2 ? -2 : 0.5); w(50, (i * 7) % 360); if (i % 9 === 0) w(66, 0); if (i % 11 === 0) w(43, 1); if (i % 13 === 0) { w(70, 2); w(71, 3); w(44, 5); w(45, 6); }
      if (i % 17 === 0) { w(0, 'INSERT'); w(2, 'B1'); w(10, 1); w(20, 1); w(66, 1); w(0, 'ATTRIB'); w(8, '0'); w(10, 1); w(20, 1); w(40, 1); w(1, 'v'); w(2, 'TAG'); w(0, 'SEQEND'); }
      if (i % 19 === 0) { w(0, 'TEXT'); w(8, '0'); w(10, 1); w(20, 1); w(40, 2); w(1, 'caret ^J here'); }
      if (i % 23 === 0) { w(0, 'INSERT'); w(2, ''); w(10, 1); w(20, 1); }
    }
    w(0, 'ENDSEC'); w(0, 'EOF');
    const txt = L.join('\r\n') + '\r\n';
    const withCore = IO.fromDXF(txt), ready = CadoraCore.ready; CadoraCore.ready = false;
    const without = IO.fromDXF(txt); CadoraCore.ready = ready;
    const ser = (o) => JSON.stringify([o.entities, o.blocks, o.raw, o.textStyles || null]);
    const a = ser(withCore), b = ser(without);
    const fp = CadoraCore.dxfParse(txt).fast, fc = {}; for (let r = 0; r < fp.n; r++) { const k = fp.u[r * 12 + 2]; fc[k] = (fc[k] || 0) + 1; }
    const types = {}; withCore.entities.forEach((e) => { types[e.type] = (types[e.type] || 0) + 1; });
    return { len: txt.length, same: a === b, types, fast: fc, firstDiff: a === b ? -1 : [...a].findIndex((ch, i) => ch !== b[i]), ctx: a === b ? '' : a.slice(0, 0) };
  });
  check('TEXT / MTEXT / INSERT drawing identical with and without the Rust parser', t.same && t.types.text > 300 && t.types.mtext > 300 && t.types.insert > 300 && t.fast[6] > 250 && t.fast[7] > 250 && t.fast[8] > 250, JSON.stringify(t));
  check('no page errors', !errs.length, errs.join(' | '));
  await b.close(); process.exit(fails ? 1 : 0);
})();
