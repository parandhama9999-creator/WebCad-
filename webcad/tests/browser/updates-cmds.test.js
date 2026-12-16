// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Real-browser test of DIMREASSOC (follow, no double move, undo, detach), MOCORO, MPEDIT,
 * ALIASEDIT, PLOTSTAMP, BINDXREF and ATTIN.
 * Run with: node webcad/tests/browser/updates-cmds.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1400, height: 900 } });
  const errors = []; page.on('pageerror', (e) => { errors.push(e.message); console.log('PAGEERROR', e.message); });
  await page.route('http://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
  await page.goto('http://webcad.test/index.html'); await page.waitForTimeout(2000);

  const drawing = {
    layers: [{ name: '0', color: 7 }, { name: 'LOCK', color: 1, locked: true }],
    entities: [
      { id: 1, type: 'line', layer: '0', x1: 0, y1: 0, x2: 10, y2: 0 },
      { id: 2, type: 'dim', layer: '0', x1: 0, y1: 0, x2: 10, y2: 0, ox: 5, oy: 5, dimstyle: 'ISO-25' },
      { id: 3, type: 'arc', layer: '0', cx: 30, cy: 0, r: 5, a1: 0, a2: Math.PI / 2 },
      { id: 4, type: 'insert', layer: '0', name: 'TAGGED', x: 40, y: 0, sx: 1, sy: 1, rot: 0, attribs: { TAG: 'old' } },
      { id: 5, type: 'insert', layer: 'LOCK', name: 'TAGGED', x: 50, y: 0, sx: 1, sy: 1, rot: 0, attribs: { TAG: 'keep' } },
      { id: 6, type: 'dim', layer: 'LOCK', x1: 0, y1: 0, x2: 10, y2: 0, ox: 5, oy: -5, dimstyle: 'ISO-25' },
    ],
    blocks: {
      TAGGED: { base: { x: 0, y: 0 }, ents: [{ type: 'attdef', tag: 'TAG', x: 0, y: 0, h: 2.5, def: '' }] },
      XR: { base: { x: 0, y: 0 }, ents: [], xref: true, xrefPath: 'x.dxf' },
    },
    currentLayer: '0', nextId: 7,
  };
  await page.evaluate((d) => window.WebCAD.loadText('cmds.json', JSON.stringify(d)), drawing);

  /* run a command and answer its prompts with values, as picks would */
  const run = (name, ...answers) => page.evaluate(([n, a]) => {
    window.WebCAD.cancelCommand(); window.WebCAD.submit(n);
    for (const v of a) window.WebCAD._int.step(v);
  }, [name, answers]);
  const ent = (id) => page.evaluate((i) => window.WebCAD.doc.entities.find((e) => e.id === i), id);
  const pt = (x, y) => ({ x, y });

  await run('DIMREASSOC', { id: 2 }, { id: 1 }, { id: 1 });
  let d = await ent(2);
  check('DIMREASSOC stores both origins', !!(d.assoc && d.assoc.p1 && d.assoc.p2), JSON.stringify(d.assoc));

  await run('DIMREASSOC', { id: 6 }, { id: 1 }, { id: 1 });
  check('DIMREASSOC leaves a locked dimension alone', !(await ent(6)).assoc);

  await run('MOVE', [1], pt(0, 0), pt(5, 0));
  d = await ent(2);
  check('dimension follows the moved line', d.x1 === 5 && d.x2 === 15 && d.ox === 10, JSON.stringify([d.x1, d.x2, d.ox]));

  await run('MOVE', [1, 2], pt(0, 0), pt(100, 0));
  d = await ent(2);
  check('moving line and dimension together moves the dimension once', d.x1 === 105 && d.x2 === 115 && d.ox === 110, JSON.stringify([d.x1, d.x2, d.ox]));

  await page.evaluate(() => { window.WebCAD.cancelCommand(); window.WebCAD.submit('U'); });
  d = await ent(2);
  check('undo restores the dimension', d.x1 === 5 && d.x2 === 15, JSON.stringify([d.x1, d.x2]));

  await run('MOVE', [2], pt(0, 0), pt(0, 20));
  d = await ent(2);
  check('moving only the dimension detaches it', !d.assoc && d.y1 === 20, JSON.stringify(d));

  await run('MOCORO', [1], pt(0, 0), { option: 'Move' }, pt(0, 7), { option: 'Copy' }, pt(0, 9), { option: 'eXit' });
  const mc = await page.evaluate(() => window.WebCAD.doc.entities.filter((e) => e.type === 'line').map((e) => e.y1).sort((a, c) => a - c));
  check('MOCORO moves, then copies', JSON.stringify(mc) === '[7,9]', JSON.stringify(mc));

  await run('MPEDIT', [3], { option: 'Pline' });
  const arc = await ent(3);
  const len = await page.evaluate(() => Ent.length(window.WebCAD.doc.entities.find((e) => e.id === 3)));
  check('MPEDIT turns an arc into a polyline of the same length', arc.type === 'pline' && Math.abs(len - 5 * Math.PI / 2) < 1e-6, String(len));

  await run('ALIASEDIT', { option: 'Add' }, 'qq', 'mocoro');
  const started = await page.evaluate(() => { window.WebCAD.cancelCommand(); window.WebCAD.submit('QQ'); const c = window.WebCAD._int.cmd(); return c && c.name; });
  check('a new alias starts its command', started === 'MOCORO', String(started));

  await run('PLOTSTAMP', { option: 'ON' });
  const pdf = await page.evaluate(async () => {
    let out = null; const real = IO.download;
    IO.download = (n, data) => { out = data; };
    window.WebCAD.cancelCommand(); window.WebCAD.submit('EXPORTPDF');
    IO.download = real;
    return out ? new Blob([out]).text() : '';
  });
  check('plot stamp is written to the PDF', pdf.includes('cmds') && pdf.includes('Model'));

  await run('BINDXREF', '*');
  const xr = await page.evaluate(() => window.WebCAD.doc.blocks.XR);
  check('BINDXREF makes the xref an ordinary block', !xr.xref && !xr.xrefPath);

  const chooser = page.waitForEvent('filechooser');
  await run('ATTIN');
  await (await chooser).setFiles({ name: 'a.csv', mimeType: 'text/csv', buffer: Buffer.from('Block,Layer,Tag,Value\r\nTAGGED,0,TAG,"P-1, main"\r\nTAGGED,LOCK,TAG,changed\r\n') });
  await page.waitForTimeout(500);
  const ins = await ent(4);
  check('ATTIN sets the attribute value', ins.attribs.TAG === 'P-1, main', JSON.stringify(ins.attribs));

  const lockedIns = await ent(5);
  check('ATTIN leaves a locked reference alone', lockedIns.attribs.TAG === 'keep', JSON.stringify(lockedIns.attribs));

  // Bidirectional associative radial dimension: circle -> dim and dim (TEXTEDIT) -> circle + undo
  await run('CIRCLE', pt(200, 100), 25);
  const cid = await page.evaluate(() => window.WebCAD.doc.entities.at(-1).id);
  await run('DIMRADIUS', { id: cid, pt: pt(225, 100) }, pt(235, 100));
  const rdid = await page.evaluate(() => window.WebCAD.doc.entities.at(-1).id);
  let rdim = await ent(rdid);
  check('DIMRADIUS auto-associates to circle', !!(rdim.assoc && rdim.assoc.obj && rdim.assoc.obj.id === cid), JSON.stringify(rdim.assoc));

  await run('TEXTEDIT', { id: rdid }, 'R60', null);
  const cAfter = await ent(cid);
  rdim = await ent(rdid);
  check('TEXTEDIT numeric value resizes circle radius and retains assoc', cAfter.r === 60 && rdim.r === 60 && rdim.cx === undefined && !!(rdim.assoc && rdim.assoc.obj), JSON.stringify({ cr: cAfter.r, dr: rdim.r, assoc: rdim.assoc }));

  await page.evaluate(() => { window.WebCAD.cancelCommand(); window.WebCAD.submit('U'); });
  const cUndo = await ent(cid);
  check('undo after dim-driven resize restores circle radius', cUndo.r === 25, String(cUndo.r));

  // SolidWorks-style Auto Editable Dimensions (toggle ON by default, shown on draw, single-click inline spinbox resizes object)
  const adOn = await page.evaluate(() => !!document.querySelector('#adBtn.on'));
  check('Auto Editable Dimensions status toggle (AD) is ON by default', adOn);
  await run('LINE', pt(100, 100), pt(160, 100), null);
  const lid = await page.evaluate(() => window.WebCAD.doc.entities.at(-1).id);
  await page.waitForTimeout(150);
  const boxPt = await page.evaluate((id) => {
    const e = window.WebCAD.doc.entities.find((x) => x.id === id);
    const st = { w2s: (p) => window.WebCAD._int ? p : p };
    const hit = window.CadoraUX.hitInstantDim;
    // Trigger one render so lastInstantBoxes is populated, then read box coords from canvas compute
    window.WebCAD.cancelCommand();
    return {
      // use CadoraUX.hitInstantDim via searching step grid? Better: compute via WebCAD canvas coords by clicking #cv or testing computeInstantDims!
      exists: !!hit,
    };
  }, lid);
  check('CadoraUX.hitInstantDim API is exposed', boxPt.exists);

  const clickTarget = await page.evaluate((id) => {
    // Wait until frame renders; probe screen coords for len badge via W().doc & canvas center check
    const cv = document.getElementById('cv');
    const r = cv.getBoundingClientRect();
    for (let sx = 10; sx < r.width - 10; sx += 12) {
      for (let sy = 10; sy < r.height - 10; sy += 8) {
        const h = window.CadoraUX.hitInstantDim(sx, sy);
        if (h && h.id === id && h.kind === 'len') return { x: r.left + h.sx, y: r.top + h.sy };
      }
    }
    return null;
  }, lid);
  check('drawn line automatically shows clickable length callout', !!clickTarget, JSON.stringify(clickTarget));
  if (clickTarget) {
    await page.mouse.click(clickTarget.x, clickTarget.y);
    await page.waitForSelector('#dimQuickWrap:not([hidden])', { timeout: 2000 });
    await page.fill('#dimQuickEd', '110');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(100);
    const lAfter = await ent(lid);
    check('single-click auto-dim inline edit resizes line cleanly', Math.abs((lAfter.x2 - lAfter.x1) - 110) < 1e-6, JSON.stringify(lAfter));
  }

  check('no page errors', !errors.length, errors.join('; '));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  await b.close(); process.exit(fails ? 1 : 0);
})();
