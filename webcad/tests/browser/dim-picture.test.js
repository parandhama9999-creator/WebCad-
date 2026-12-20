// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* A dimension read from a DXF/DWG keeps AutoCAD's own picture of it (the *D block): text position, colours and
 * layout are shown exactly as AutoCAD made them. The picture is used only while the dimension is unchanged:
 *   - opening shows the picture (red line from the block, the block's own text)
 *   - changing the dimension makes it draw from its own data again (measurement text, no picture)
 *   - undo brings the picture back
 *   - a save writes the picture block (and the text position) back for an unchanged dimension, and drops it
 *     for a changed one; reopening the saved file shows the picture again
 * Run with: node webcad/tests/browser/dim-picture.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) fails++; };

/* AutoCAD's picture: a red line at y = 5 and the text PIC above its middle (the real text position is 25,8) */
const dxf = ['0', 'SECTION', '2', 'BLOCKS',
  '0', 'BLOCK', '8', '0', '2', '*D1', '70', '1', '10', '0', '20', '0', '30', '0', '3', '*D1',
  '0', 'LINE', '8', '0', '62', '1', '10', '0', '20', '5', '30', '0', '11', '50', '21', '5', '31', '0',
  '0', 'MTEXT', '8', '0', '10', '25', '20', '8', '30', '0', '40', '3', '71', '5', '1', 'PIC',
  '0', 'ENDBLK', '8', '0',
  '0', 'ENDSEC',
  '0', 'SECTION', '2', 'ENTITIES',
  '0', 'DIMENSION', '5', 'D1', '8', '0', '100', 'AcDbDimension', '2', '*D1', '10', '50', '20', '5', '30', '0', '11', '25', '21', '8', '31', '0', '70', '33', '1', '<>', '3', 'Standard',
  '100', 'AcDbAlignedDimension', '13', '0', '23', '0', '33', '0', '14', '50', '24', '0', '34', '0', '42', '50',
  '0', 'ENDSEC', '0', 'EOF', ''].join('\n');

(async () => {
  const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1400, height: 900 } });
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await page.route('http://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'text/plain', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
  await page.goto('http://webcad.test/index.html'); await page.waitForTimeout(2000);
  const sub = async (...xs) => { for (const x of xs) { await page.evaluate((t) => window.WebCAD.submit(t), x); await page.waitForTimeout(250); } };
  const open = async (name, text) => { await page.evaluate(({ n, t }) => { window.WebCAD.loadText(n, t); window.WebCAD.submit('ZOOM'); window.WebCAD.submit('E'); }, { n: name, t: text }); await page.waitForTimeout(1200); };
  const info = () => page.evaluate(() => {
    const d = window.WebCAD.doc, e = d.entities.find((x) => x.type === 'dim');
    if (!e) return null;
    return { texts: Ent.prims(e).filter((p) => p.k === 'text').map((p) => p.s), pic: !!Ent.dimPicture(e), has: !!e._pic, sig: !!(e._pic && e._pic.sig), block: !!d.blocks['*D1'], oy: e.oy, ox: e.ox };
  });
  /* the reddest pixel within a few pixels of a world point (lines are one pixel wide) */
  const px = (x, y) => page.evaluate(([wx, wy]) => {
    const v = window.WebCAD.view, c = document.getElementById('cv'), dpr = c.width / parseFloat(c.style.width);
    const W = parseFloat(c.style.width), H = parseFloat(c.style.height);
    const sx = Math.round((wx * v.scale + W / 2 - v.cx * v.scale) * dpr), sy = Math.round((-wy * v.scale + H / 2 + v.cy * v.scale) * dpr);
    const d = c.getContext('2d').getImageData(sx - 3, sy - 3, 7, 7).data;
    let best = [0, 0, 0], score = -1;
    for (let k = 0; k < d.length; k += 4) { const sc = d[k] - d[k + 1] - d[k + 2]; if (sc > score) { score = sc; best = [d[k], d[k + 1], d[k + 2]]; } }
    return best;
  }, [x, y]);
  const isRed = (c) => c[0] > 200 && c[1] < 60 && c[2] < 60;

  await open('dim.dxf', dxf);
  let i = await info();
  check('the dimension is read as an editable dimension with AutoCAD\'s picture attached', i && i.has && i.sig && i.block, JSON.stringify(i));
  check('the picture is what the dimension shows (its own text, not the measurement)', i && i.pic && i.texts.includes('PIC') && !i.texts.some((t) => /50/.test(t)), JSON.stringify(i && i.texts));
  let c = await px(10, 5);
  check('and its red line is drawn red', isRed(c), JSON.stringify(c));

  /* moved: the picture goes along with the dimension */
  await sub('MOVE', 'ALL', '', '0,0', '0,10');
  i = await info();
  check('a moved dimension keeps the picture', i && i.pic && i.texts.includes('PIC'), JSON.stringify(i));
  c = await px(10, 15);
  check('and its red line moved with it', isRed(c), JSON.stringify(c));
  c = await px(10, 5);
  check('and is no longer at the old place', !isRed(c), JSON.stringify(c));
  await page.evaluate(() => window.WebCAD.undo()); await page.waitForTimeout(400);

  /* a mirrored copy keeps AutoCAD's picture, transformed with the dimension */
  await sub('MIRROR', 'ALL', '', '0,0', '10,0', 'Y');
  i = await info();
  check('after a mirror the picture is still used (its own text, not redrawn measurement)', i && i.pic && i.texts.includes('PIC') && !i.texts.some((t) => /50/.test(t)), JSON.stringify(i));
  const edited = await page.evaluate(() => IO.toDXF2000(window.WebCAD.doc));
  check('a mirrored dimension is saved with its picture (not dropped)', /\nPIC\r?\n/.test(edited), '');

  /* undo: the original picture is back */
  await page.evaluate(() => window.WebCAD.undo()); await page.waitForTimeout(500);
  i = await info();
  check('undo brings the original picture back', i && i.pic && i.texts.includes('PIC'), JSON.stringify(i));

  /* save and reopen: the unchanged dimension keeps its picture and text position */
  const saved = await page.evaluate(() => IO.toDXF2000(window.WebCAD.doc));
  check('the picture block is written back once', (saved.match(/\n\*D1\r?\n/g) || []).length >= 1 && /\nPIC\r?\n/.test(saved) && (saved.match(/\nPIC\r?\n/g) || []).length === 1);
  const lines = saved.split(/\r?\n/);
  const di = lines.findIndex((l, k) => l.trim() === '0' && lines[k + 1] === 'DIMENSION');
  const rec = []; for (let k = di + 2; k < lines.length - 1; k += 2) { if (lines[k].trim() === '0') break; rec.push([lines[k].trim(), lines[k + 1]]); }
  const g = (code) => (rec.find(([cc]) => cc === code) || [])[1];
  check('the DIMENSION record points at the picture and keeps its text position', g('2') === '*D1' && Math.abs(+g('11') - 25) < 1e-6 && Math.abs(+g('21') - 8) < 1e-6, JSON.stringify(rec.filter(([cc]) => ['2', '11', '21'].includes(cc))));
  await open('dim-saved.dxf', saved);
  i = await info();
  check('the saved file, reopened, shows the picture again', i && i.pic && i.texts.includes('PIC'), JSON.stringify(i));

  /* a dimension inside a block that is inserted scaled and moved keeps the picture too (the picture is scaled with it) */
  const bl = ['0', 'SECTION', '2', 'BLOCKS',
    '0', 'BLOCK', '8', '0', '2', '*D1', '70', '1', '10', '0', '20', '0', '30', '0', '3', '*D1',
    '0', 'LINE', '8', '0', '62', '1', '10', '0', '20', '5', '30', '0', '11', '50', '21', '5', '31', '0',
    '0', 'MTEXT', '8', '0', '10', '25', '20', '8', '30', '0', '40', '3', '71', '5', '1', 'PIC',
    '0', 'ENDBLK', '8', '0',
    '0', 'BLOCK', '8', '0', '2', 'PART', '70', '0', '10', '0', '20', '0', '30', '0', '3', 'PART',
    '0', 'DIMENSION', '5', 'D1', '8', '0', '100', 'AcDbDimension', '2', '*D1', '10', '50', '20', '5', '30', '0', '11', '25', '21', '8', '31', '0', '70', '33', '1', '<>', '3', 'Standard',
    '100', 'AcDbAlignedDimension', '13', '0', '23', '0', '33', '0', '14', '50', '24', '0', '34', '0', '42', '50',
    '0', 'ENDBLK', '8', '0',
    '0', 'ENDSEC',
    '0', 'SECTION', '2', 'ENTITIES',
    '0', 'INSERT', '8', '0', '2', 'PART', '10', '100', '20', '0', '30', '0', '41', '2', '42', '2', '43', '2', '50', '0',
    '0', 'ENDSEC', '0', 'EOF', ''].join('\n');
  await open('dim-block.dxf', bl);
  const bi = await page.evaluate(() => {
    const e = window.WebCAD.doc.entities.find((x) => x.type === 'insert');
    return e ? Ent.prims(e).filter((p) => p.k === 'text').map((p) => p.s) : null;
  });
  check('a dimension inside a scaled block keeps the picture', bi && bi.includes('PIC') && !bi.some((t) => /50|100/.test(t)), JSON.stringify(bi));
  c = await px(150, 10);
  check('and its red line is drawn scaled (x 100..200, y 10)', isRed(c), JSON.stringify(c));
  const savedB = await page.evaluate(() => IO.toDXF2000(window.WebCAD.doc));
  check('saving the file writes the block\'s dimension with the picture once', (savedB.match(/\nPIC\r?\n/g) || []).length === 1);

  /* a dimension inside a block inserted mirrored and one-side-scaled keeps the picture too */
  const bl2 = ['0', 'SECTION', '2', 'BLOCKS',
    '0', 'BLOCK', '8', '0', '2', '*D1', '70', '1', '10', '0', '20', '0', '30', '0', '3', '*D1',
    '0', 'LINE', '8', '0', '62', '1', '10', '0', '20', '5', '30', '0', '11', '50', '21', '5', '31', '0',
    '0', 'MTEXT', '8', '0', '10', '25', '20', '8', '30', '0', '40', '3', '71', '5', '1', 'PIC',
    '0', 'ENDBLK', '8', '0',
    '0', 'BLOCK', '8', '0', '2', 'PART', '70', '0', '10', '0', '20', '0', '30', '0', '3', 'PART',
    '0', 'DIMENSION', '5', 'D1', '8', '0', '100', 'AcDbDimension', '2', '*D1', '10', '50', '20', '5', '30', '0', '11', '25', '21', '8', '31', '0', '70', '33', '1', '<>', '3', 'Standard',
    '100', 'AcDbAlignedDimension', '13', '0', '23', '0', '33', '0', '14', '50', '24', '0', '34', '0', '42', '50',
    '0', 'ENDBLK', '8', '0',
    '0', 'ENDSEC',
    '0', 'SECTION', '2', 'ENTITIES',
    '0', 'INSERT', '8', '0', '2', 'PART', '10', '100', '20', '0', '30', '0', '41', '-2', '42', '1', '43', '1', '50', '0',
    '0', 'ENDSEC', '0', 'EOF', ''].join('\n');
  await open('dim-block-mirror-scale.dxf', bl2);
  const bi2 = await page.evaluate(() => {
    const e = window.WebCAD.doc.entities.find((x) => x.type === 'insert');
    const t = e ? Ent.prims(e).filter((p) => p.k === 'text').map((p) => p.s) : null;
    return { texts: t, pic: !!(e && Ent.prims(e).some((p) => p.k === 'text' && p.s === 'PIC')) };
  });
  check('a mirrored + one-side-scaled block keeps the dimension picture', bi2.texts && bi2.texts.includes('PIC') && !bi2.texts.some((t) => /50/.test(t)), JSON.stringify(bi2));
  const savedB2 = await page.evaluate(() => IO.toDXF2000(window.WebCAD.doc));
  check('saving the mirrored/scaled block file writes the picture once', (savedB2.match(/\nPIC\r?\n/g) || []).length === 1);

  await b.close();
  if (fails) { console.log(fails + ' FAILED'); process.exit(1); }
  console.log('ALL PASSED');
})().catch((e) => { console.error(e); process.exit(1); });
