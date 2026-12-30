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
  /* XOPEN: the attached drawing in a window of its own, with its blocks under their own names and its layers */
  const wait = (n) => page.waitForTimeout(n); await page.evaluate(() => WebCAD.submit('0,0')); await wait(200);
  const x = await page.evaluate(async () => { const d = WebCAD.doc, tabs = WebCAD.tabsInfo().length; WebCAD.recordChange(() => { d.layers.push(WebCAD.newLayer('PIPE', 3)); d.blocks['part|VALVE'] = { base: { x: 0, y: 0 }, ents: [{ type: 'circle', layer: 'PIPE', cx: 0, cy: 0, r: 2 }] }; d.blocks.part.ents.push({ type: 'insert', layer: 'PIPE', name: 'part|VALVE', x: 5, y: 5, sx: 1, sy: 1, rot: 0 }); }); WebCAD.submit('XOPEN'); await new Promise((f) => setTimeout(f, 300)); const n = WebCAD.doc; return { more: WebCAD.tabsInfo().length - tabs, types: n.entities.map((e) => e.type).sort().join(), ins: n.entities.filter((e) => e.type === 'insert').map((e) => e.name).join(), blocks: Object.keys(n.blocks).join(), layers: n.layers.map((l) => l.name).join(), title: WebCAD.fileName, old: Object.keys(d.blocks).includes('part'), said: document.querySelector('#cmdHistory').lastElementChild.textContent }; });
  check('XOPEN opens the attached drawing', x.more === 1 && x.types === 'circle,insert,line,line' && x.ins === 'VALVE' && x.blocks === 'VALVE' && /PIPE/.test(x.layers) && /part/.test(x.title) && x.old && /open as a copy \(4 objects\)/.test(x.said), JSON.stringify(x));
  check('no page errors', errs.length === 0, errs.join('|'));
  await b.close();
  process.exit(fails ? 1 : 0);
})();
