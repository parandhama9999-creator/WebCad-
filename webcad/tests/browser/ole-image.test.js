// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Pictures pasted into a drawing (OLE2FRAME) in the real app.
 * A drawing with a picture in model space and a picture inside a block (inserted scaled and rotated)
 * must show both pictures, the right way up, in the right place; indents written inside the text of a
 * block's MTEXT must scale with the block reference; a save keeps the pictures.
 * Run with: node webcad/tests/browser/ole-image.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const { buildCfb, bmp24, frameDxf } = require('../fixtures/ole-fixture.js');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) fails++; };
const near = (a, b, t = 1e-6) => Math.abs(a - b) < t;

/* a 4 x 4 picture: top-left red, top-right green, bottom-left blue, bottom-right yellow */
const RED = [230, 20, 20], GREEN = [20, 200, 30], BLUE = [30, 40, 230], YELLOW = [240, 220, 20];
const quad = (x, y) => (y < 2 ? (x < 2 ? RED : GREEN) : (x < 2 ? BLUE : YELLOW));
const cfb = buildCfb([{ name: '\u0001Ole', data: Buffer.from([1, 0, 0, 2]) }, { name: 'CONTENTS', data: bmp24(4, 4, quad) }]);

const dxf = ['0', 'SECTION', '2', 'BLOCKS',
  '0', 'BLOCK', '8', '0', '2', 'SEAL', '70', '0', '10', '0', '20', '0', '30', '0', '3', 'SEAL',
  ...frameDxf(0, 10, 10, 0, cfb, 'A1', '2F'),
  '0', 'MTEXT', '5', 'A2', '8', '0', '10', '0', '20', '-5', '30', '0', '40', '2', '41', '30', '71', '1', '1', '\\pi3;AB',
  '0', 'ENDBLK', '8', '0',
  '0', 'ENDSEC',
  '0', 'SECTION', '2', 'ENTITIES',
  ...frameDxf(0, 100, 40, 60, cfb, 'B1', '1F'),
  '0', 'INSERT', '8', '0', '2', 'SEAL', '10', '100', '20', '0', '30', '0', '41', '2', '42', '2', '43', '2', '50', '0',
  '0', 'INSERT', '8', '0', '2', 'SEAL', '10', '200', '20', '0', '30', '0', '41', '1', '42', '1', '43', '1', '50', '90',
  '0', 'ENDSEC', '0', 'EOF', ''].join('\n');

(async () => {
  const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1400, height: 900 } });
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await page.route('http://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'text/plain', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
  await page.goto('http://webcad.test/index.html'); await page.waitForTimeout(2000);
  await page.evaluate((d) => { window.WebCAD.loadText('ole.dxf', d); for (const x of ['ZOOM', 'E']) window.WebCAD.submit(x); }, dxf);
  await page.waitForTimeout(1500);

  const info = await page.evaluate(() => {
    const d = window.WebCAD.doc;
    return { raw: ((d.dxfRaw && d.dxfRaw.entities) || []).filter((r) => r.type === 'OLE2FRAME').length, blockRaw: (((d.blocks.SEAL || {}).raw) || []).filter((r) => r.type === 'OLE2FRAME').length, inserts: d.entities.filter((e) => e.type === 'insert').length };
  });
  const pic0 = await page.evaluate(() => { const e = window.WebCAD.doc.entities.find((x) => x.type === 'image'); return e && { x: e.x, y: e.y, w: e.w, h: e.h, key: !!e._oleKey, raw: !!(window.WebCAD.doc.dxfRaw.ole && window.WebCAD.doc.dxfRaw.ole[e._oleKey]) }; });
  check('model-space picture is a picture object (can be selected and moved), its record kept', info.raw === 0 && pic0 && pic0.key && pic0.raw, JSON.stringify([info, pic0]));
  const blk = await page.evaluate(() => { const d = window.WebCAD.doc, e = ((d.blocks.SEAL || {}).ents || []).find((x) => x.type === 'image'); return e && { key: !!e._oleKey, rec: !!(d.dxfRaw.ole && d.dxfRaw.ole[e._oleKey]) }; });
  check('block picture is a picture object inside the block, its record kept', info.blockRaw === 0 && blk && blk.key && blk.rec, JSON.stringify([info, blk]));
  await page.evaluate(() => { window.WebCAD.submit('BEDIT'); window.WebCAD.submit('SEAL'); }); await page.waitForTimeout(1200);
  const inEd = await page.evaluate(() => window.WebCAD.doc.entities.some((x) => x.type === 'image'));
  check('the Block Editor shows the picture (it can be selected and moved there)', inEd);
  await page.evaluate(() => window.WebCAD.submit('BCLOSE')); await page.waitForTimeout(800);


  /* what the canvas shows at a world point */
  const px = async (pts) => page.evaluate((list) => {
    const v = window.WebCAD.view, c = document.getElementById('cv'), dpr = c.width / parseFloat(c.style.width);
    const W = parseFloat(c.style.width), H = parseFloat(c.style.height);
    const g = c.getContext('2d');
    return list.map(([x, y]) => {
      const sx = (x * v.scale + W / 2 - v.cx * v.scale) * dpr, sy = (-y * v.scale + H / 2 + v.cy * v.scale) * dpr;
      return [...g.getImageData(Math.round(sx), Math.round(sy), 1, 1).data].slice(0, 3);
    });
  }, pts);
  const is = (got, want, t = 24) => got.every((v, i) => Math.abs(v - want[i]) <= t);
  const show = (got) => JSON.stringify(got);

  let got = await px([[10, 90], [30, 90], [10, 70], [30, 70]]);
  check('model space: the picture is drawn, the right way up', is(got[0], RED) && is(got[1], GREEN) && is(got[2], BLUE) && is(got[3], YELLOW), show(got));

  got = await px([[105, 15], [115, 15], [105, 5], [115, 5]]);
  check('block reference scaled x2: its picture is drawn in place', is(got[0], RED) && is(got[1], GREEN) && is(got[2], BLUE) && is(got[3], YELLOW), show(got));

  got = await px([[192.5, 2.5], [192.5, 7.5], [197.5, 2.5], [197.5, 7.5]]);
  check('block reference rotated 90: its picture turns with it', is(got[0], RED) && is(got[1], GREEN) && is(got[2], BLUE) && is(got[3], YELLOW), show(got));

  /* the indent written in a block's MTEXT scales with the reference (indent 3 x scale 2 = 6) */
  const t = await page.evaluate(() => {
    const ins = window.WebCAD.doc.entities.filter((e) => e.type === 'insert');
    return ins.map((i) => {
      const k = Ent.children(i).find((q) => q.type === 'mtext');
      const pr = Ent.prims(k).filter((p) => p.k === 'text')[0];
      return { sx: i.sx, ix: i.x, text: k.text, h: k.h, px: pr.p.x, py: pr.p.y };
    });
  });
  const big = t.find((r) => r.sx === 2);
  check('MTEXT in a scaled block: height scaled', big && near(big.h, 4), JSON.stringify(big));
  check('MTEXT in a scaled block: the \\p indent is scaled with it', big && big.text.startsWith('\\pi6;'), JSON.stringify(big));
  check('MTEXT in a scaled block: text starts at the scaled indent', big && near(big.px, big.ix + 6, 1e-6), JSON.stringify(big));

  /* a save keeps the pictures (DXF 2000), and reopening shows them again */
  const saved = await page.evaluate(() => IO.toDXF2000(window.WebCAD.doc));
  check('DXF 2000 save writes both picture records', (saved.match(/\nOLE2FRAME\r?\n/g) || []).length === 2);
  await page.evaluate((d) => { window.WebCAD.loadText('ole-saved.dxf', d); for (const x of ['ZOOM', 'E']) window.WebCAD.submit(x); }, saved);
  await page.waitForTimeout(1500);
  got = await px([[10, 90], [30, 90], [10, 70], [30, 70]]);
  check('the saved drawing, reopened, shows the picture again', is(got[0], RED) && is(got[1], GREEN) && is(got[2], BLUE) && is(got[3], YELLOW), show(got));
  got = await px([[105, 15], [115, 5]]);
  check('and the block picture', is(got[0], RED) && is(got[1], YELLOW), show(got));

  /* move the picture: it follows, and the file gets the record with the new corners */
  await page.evaluate((p) => { for (const x of ['MOVE', `${p.x + 1},${p.y + 1}`, '', '0,0', '300,0']) window.WebCAD.submit(x); }, pic0);
  await page.waitForTimeout(800);
  const pic1 = await page.evaluate(() => { const e = window.WebCAD.doc.entities.find((x) => x.type === 'image'); return e && { x: e.x, y: e.y }; });
  check('MOVE moves the picture', pic1 && near(pic1.x, pic0.x + 300) && near(pic1.y, pic0.y), JSON.stringify([pic0, pic1]));
  const moved = await page.evaluate(() => IO.toDXF2000(window.WebCAD.doc));
  const ls = moved.split(/\r?\n/); const oi = ls.findIndex((l, k) => l.trim() === '0' && ls[k + 1] === 'OLE2FRAME' && !/SEAL/.test(ls.slice(Math.max(0, k - 30), k).join(' ')));
  const frames = []; ls.forEach((l, k) => { if (l.trim() === '0' && ls[k + 1] === 'OLE2FRAME') { const gs = []; for (let q = k + 2; q < ls.length - 1 && ls[q].trim() !== '0'; q += 2) gs.push([ls[q].trim(), ls[q + 1]]); frames.push(gs); } });
  const xs = frames.map((gs) => +(gs.find(([c]) => c === '10') || [])[1]);
  check('the saved file has the picture records, the model one at its new corner', frames.length === 2 && xs.some((x) => near(x, pic0.x + 300, 1e-3)), JSON.stringify(xs));
  await page.evaluate((t) => { window.WebCAD.loadText('ole2.dxf', t); for (const x of ['ZOOM', 'E']) window.WebCAD.submit(x); }, moved);
  await page.waitForTimeout(1200);
  const pic2 = await page.evaluate(() => { const e = window.WebCAD.doc.entities.find((x) => x.type === 'image'); return e && { x: e.x, y: e.y }; });
  check('reopened, the picture is where it was moved to', pic2 && near(pic2.x, pic0.x + 300, 1e-3), JSON.stringify(pic2));

  await b.close();
  if (fails) { console.log(fails + ' FAILED'); process.exit(1); }
  console.log('ALL PASSED');
})().catch((e) => { console.error(e); process.exit(1); });
