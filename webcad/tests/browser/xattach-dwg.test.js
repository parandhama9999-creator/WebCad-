// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* XATTACH accepts a DWG file: it is read with the built-in converter and attached like a DXF.
 * Run with: node webcad/tests/browser/xattach-dwg.test.js */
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
  // a small DWG made by the app itself
  const b64 = await page.evaluate(async () => {
    const doc = { entities: [{ id: 1, type: 'line', layer: '0', x1: 0, y1: 0, x2: 100, y2: 0 }, { id: 2, type: 'circle', layer: '0', cx: 50, cy: 20, r: 10 }, { id: 3, type: 'line', layer: '0', x1: 0, y1: 0, x2: 0, y2: 50 }], layers: [{ name: '0', color: 7 }], blocks: {}, units: 'mm' };
    const bytes = await DWG.fromDXF(IO.toDXF2000(doc));
    let s = ''; for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s);
  });
  const before = await page.evaluate(() => Object.keys(WebCAD.doc.blocks).length);
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.evaluate(() => WebCAD.submit('XATTACH'))]);
  await chooser.setFiles({ name: 'part.dwg', mimeType: 'application/acad', buffer: Buffer.from(b64, 'base64') });
  await page.waitForTimeout(2500);
  const r = await page.evaluate(() => ({ blocks: Object.keys(WebCAD.doc.blocks), ents: WebCAD.doc.blocks.part ? WebCAD.doc.blocks.part.ents.map((e) => e.type).sort() : [], log: document.body.innerText.includes('DWG open requires') }));
  check('DWG content became a block (2 lines + 1 circle)', r.blocks.length > before && r.ents.join() === 'circle,line,line', JSON.stringify(r));
  check('old "requires the desktop app" message is gone', !r.log);
  check('no page errors', errs.length === 0, errs.join('|'));
  await b.close();
  process.exit(fails ? 1 : 0);
})();
