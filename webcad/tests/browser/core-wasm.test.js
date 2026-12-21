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
  check('no page errors', !errs.length, errs.join(' | '));
  await b.close(); process.exit(fails ? 1 : 0);
})();
