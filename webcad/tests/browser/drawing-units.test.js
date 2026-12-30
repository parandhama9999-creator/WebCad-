'use strict';
/* Drawings in inches, feet and metres: what is typed, written, weighed, plotted and put into files has its real size. */
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const page = await browser.newPage(), errors = []; page.on('pageerror', (e) => errors.push(String(e)));
    await page.route('http://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
    await page.goto('http://webcad.test/index.html'); await page.waitForFunction(() => window.WebCAD?.api);
    await page.evaluate(async () => {
      const W = WebCAD, near = (a, b, what, tol = 1e-6) => { if (!(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)))) throw Error(`${what}: ${a}, should be ${b}`); }, is = (a, b, what) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw Error(`${what}: ${JSON.stringify(a)}, should be ${JSON.stringify(b)}`); };
      const run = (...l) => { for (const x of l) W.submit(x); }, last = (t) => W.doc.entities.filter((e) => !t || e.type === t).pop(), said = (n = 12) => [...document.querySelector('#cmdHistory').children].slice(-n).map((x) => x.textContent).join('\n'), label = (d) => Ent.dimLabel(d);
      const files = []; IO.download = (n, d) => files.push([n, d]); const bytes = async (d) => (typeof d === 'string' ? new TextEncoder().encode(d) : new Uint8Array(d instanceof Blob ? await d.arrayBuffer() : d)), text = async (d) => new TextDecoder('latin1').decode(await bytes(d));
      await Kernel.load(); const vol = (e) => Kernel.massProps(Kernel.shapeOf(e)).volume, tick = () => new Promise((r) => setTimeout(r, 30));
      // ---- millimetres stay as they were, and take marked lengths
      is([W.doc.units || 'mm', W.S.textHeight, W.doc.layouts[0].paper], ['mm', 2.5, 'ISO A3'], 'first drawing');
      run('LINE', '0,0', '3-1/2",0', ''); near(last().x2, 88.9, 'inches typed in a drawing in mm'); run('CIRCLE', '200,0', "1'"); near(last().r, 304.8, 'a foot typed in mm');
      W.selection.clear(); W.selection.add(W.doc.entities[0].id); run('COPYCLIP');
      // ---- inches
      W.newDrawing('in'); is([W.doc.units, W.S.textHeight, W.S.gridSize, W.S.dimStyle, W.doc.layouts[0].paper, W.doc.layouts[0].unit], ['in', 0.125, 0.5, 'Inches', 'ANSI B (Tabloid)', 'in'], 'new drawing in inches');
      run('PASTEORIG'); near(last('line').x2, 3.5, 'a line copied from a drawing in mm'); W.doc.entities = [];
      run('LINE', '0,0', `1'2-1/2",0`, ''); near(last().x2, 14.5, 'feet and inches'); run('CIRCLE', '0,0', '25.4mm'); near(last().r, 1, 'mm typed in inches');
      run('LINE', '0,0', `@10<45d30'`, ''); near(last().x2, 10 * Math.cos(45.5 * Math.PI / 180), 'an angle in degrees and minutes');
      W.doc.entities = []; run('BOX', '0,0,0', '@2,1', '0.5'); W.cancelCommand(); const box = last('solid'); near(vol(box), 1, 'box of one cubic inch');
      const pick = (...es) => { W.selection.clear(); es.forEach((e) => W.selection.add(e.id)); };
      pick(box); run('MASSPROP', ''); W.cancelCommand(); { const s = said(30), g = 16.387064 * 7.85; if (!s.includes('in³') || !new RegExp(`Mass: +${(g / 453.59237 * 16).toFixed(3).replace('.', '\\.')} oz \\(${g.toFixed(3)} g\\)`).test(s)) throw Error('weight of a cubic inch of steel: ' + s); }
      for (const c of ['STEPOUT', 'IGESOUT', 'STLOUT']) { pick(box); run(c); await tick(); W.cancelCommand(); }
      const step = await text(files.find(([n]) => /step$/.test(n))[1]); if (!/SI_UNIT\(\.MILLI\.,\.METRE\.\)/.test(step) || !/50\.8/.test(step)) throw Error('the STEP file is not in millimetres');
      { const u = await bytes(files.find(([n]) => /stl$/.test(n))[1]), v = new DataView(u.buffer, u.byteOffset); let m = 0; for (let i = 0; i < v.getUint32(80, true); i++) for (let k = 3; k < 12; k += 3) m = Math.max(m, v.getFloat32(84 + i * 50 + k * 4, true)); near(m, 50.8, 'length in the STL file', 1e-5); }
      if (!/2HMM/.test(await text(files.find(([n]) => /igs$/.test(n))[1]))) throw Error('IGES');
      await importSTEPFile(new File([step], 'x.step')); near(vol(last('solid')), 1, 'the STEP file read back'); W.doc.entities.pop();
      // a threaded rod and library parts
      { const had = W.doc.entities.length; View3D.setView('SE Isometric'); run('THREAD', 'Size', '1/4-20 UNC', 'Length', '1', '5,5'); await tick(); W.cancelCommand(); const rod = last('solid'); if (W.doc.entities.length !== had + 1) throw Error('no thread: ' + said(4)); const b = Kernel.shapeOf(rod).boundingBox.bounds; near(b[1][2] - b[0][2], 1, 'length of the thread', 1e-3); near(b[1][0] - b[0][0], 0.25, 'diameter of 1/4-20', 0.01); W.doc.entities.pop(); run('VS_2D'); W.cancelCommand(); }
      { const ids = FastLib.scriptPart(W.api, 'hexBolt', { size: 'M10', L: 50.8 }, 0, 0, 0, { dims: false, centers: false }), es = ids.map((i) => W.api.get(i)), w = es.reduce((a, e) => { const b = Ent.bbox(e); return [Math.min(a[0], b.x1), Math.max(a[1], b.x2)]; }, [9, -9]), m = FastLib.make('hexBolt', { size: 'M10', L: 50.8 }, { dims: false, centers: false }).bbox; near(w[1] - w[0], (m.x2 - m.x1) / 25.4, 'a bolt M10 x 50.8'); if (!es.some((e) => e.type === 'line' && Math.abs(Math.abs(e.x2 - e.x1) - 2) < 1e-9) && !(w[1] - w[0] > 2)) throw Error('length of the bolt'); ids.forEach((i) => W.api.remove(i)); }
      // files
      { const t = IO.toDXF2000(W.doc), a = IO.fromDXF(t), r = IO.fromDXF(IO.toDXF(W.doc)), d = IO.fromDXF(await DWG.toDXF(await DWG.fromDXF(t, 'AC1032'))); is([a.units, a.header.$MEASUREMENT, r.units, d.units], ['in', '0', 'in', 'in'], 'unit in DXF, R12 and DWG'); }
      // plotting: a line of 2 in, 1:1 and 1:2
      { W.doc.entities = []; run('LINE', '0,0', '2,0', ''); const span = async (o) => { files.length = 0; Object.assign(W.S.plot, { fit: false, paper: 'ANSI A (Letter)', area: 'extents', custom: 1, ...o }); run('EXPORTPDF'); await tick(); W.cancelCommand(); const t = await text(files.pop()[1]), m = [...t.matchAll(/([\d.]+) ([\d.]+) m\s+([\d.]+) ([\d.]+) l/g)].map((q) => Math.abs(q[3] - q[1])); return Math.max(...m); };
        near(await span({ scale: '1:1' }), 50.8, '2 in at 1:1, in mm of paper', 2e-4); near(await span({ scale: '1:2' }), 25.4, '2 in at 1:2', 2e-4); near(await span({ scale: `1/4"=1'-0"` }), 50.8 / 48, `2 in at 1/4"=1'-0"`, 1e-3); }
      // a sheet in inches with a viewport at a named scale, through DXF
      W.api.showLayout(0); await tick(); { const L = W.doc.layouts[0], v = L.ents.find((e) => e.type === 'vport'); near(v.x2, 17 - 10 / 25.4, 'the sheet is measured in inches'); v.k = 0.5; W.doc.layouts[0].name = 'Part'; }
      W.api.switchToModel(); { const t = IO.toDXF2000(W.doc); W.loadText('again.dxf', t); const L = W.doc.layouts[0]; is([W.doc.units, L.unit, L.paper, L.ents.find((e) => e.type === 'vport').k], ['in', 'in', 'ANSI B (Tabloid)', 0.5], 'sheet in inches after DXF'); files.length = 0; }
      // ---- feet and inches
      W.newDrawing('ftin'); is([W.doc.units, W.doc.lunits, document.querySelector('#unitsLabel').textContent], ['in', 'architectural', 'ft-in 1/16"'], 'drawing in feet and inches'); run('LINE', '0,0', `@12'6-1/2"<0`, ''); near(last().x2, 150.5, `12'-6 1/2"`);
      run('DIMLINEAR', '0,0', '150.5,0', '75,-24'); W.cancelCommand(); is(label(last('dim')), `12'-6 1/2"`, 'dimension in feet and inches'); run('LIST'); W.cancelCommand(); run('DIST', '0,0', '150.5,0'); W.cancelCommand(); if (!said(6).includes(`12'-6 1/2"`)) throw Error('DIST: ' + said(6));
      { const a = IO.fromDXF(IO.toDXF2000(W.doc)); W.loadText('feet.dxf', IO.toDXF2000(W.doc)); is([a.header.$LUNITS, a.header.$LUPREC, W.doc.lunits, W.doc.lprec, W.S.gridSize], ['4', '4', 'architectural', 4, 12], 'format of lengths in DXF'); }
      // ---- metres, and back to the settings of millimetres
      W.newDrawing('m'); is([W.S.dimStyle, W.S.textHeight, W.doc.layouts[0].paper], ['Metres', 0.25, 'ISO A3'], 'drawing in metres'); W.S.textHeight = 0.5; run('BOX', '0,0,0', '@1,1', '1'); W.cancelCommand(); pick(last()); run('MASSPROP', ''); W.cancelCommand(); if (!/7850\.\d+ kg/.test(said(30))) throw Error('a cubic metre of steel');
      W.newDrawing('mm'); is([W.S.textHeight, W.S.gridSize, W.S.dimStyle, W.S.precision, W.S.ltScale], [2.5, 10, 'ISO-25', 2, 1], 'settings of millimetres came back'); W.newDrawing('m'); is(W.S.textHeight, 0.5, 'and those of metres'); 
      // ---- the window: change the unit, with and without scaling
      const $ = (s) => document.querySelector(s), set = (s, v) => { $(s).value = v; $(s).dispatchEvent(new Event('change', { bubbles: true })); };
      W.newDrawing('mm'); run('LINE', '0,0', '50.8,0', ''); run('UNITS'); set('#duUnit', 'in'); is($('#dlgSettings [data-set="textHeight"]').value, '0.125', 'the sizes follow the unit in the window'); $('#duScale').checked = true; $('#dsOk').click(); near(last('line').x2, 2, 'scaled to inches'); is(W.doc.units, 'in', 'unit'); W.undo(); near(last('line').x2, 50.8, 'undone'); is([W.doc.units || 'mm', W.S.textHeight], ['mm', 2.5], 'unit undone');
      run('UNITS'); set('#duUnit', 'in'); set('#duFormat', 'architectural'); $('#dsOk').click(); near(last('line').x2, 50.8, 'not scaled'); is([W.doc.units, W.doc.lunits, W.S.dimStyle], ['in', 'architectural', 'Feet and inches'], 'only the unit changed');
      // ---- one drawing in another
      { const mm = JSON.stringify({ units: 'mm', layers: [{ name: '0', color: 7 }], blocks: {}, entities: [{ id: 1, type: 'line', x1: 0, y1: 0, x2: 254, y2: 0, layer: '0' }] }); W.newDrawing('in'); const pickFile = new Promise((r) => { const c = document.createElement.bind(document); document.createElement = (t) => { const e = c(t); if (t === 'input') { document.createElement = c; e.click = () => {}; r(e); } return e; }; }); run('XATTACH'); const inp = await pickFile; Object.defineProperty(inp, 'files', { value: [new File([mm], 'plate.wcad.json')] }); inp.onchange ? inp.onchange({ target: inp }) : inp.dispatchEvent(new Event('change')); for (let i = 0; i < 40 && !W.busy; i++) await tick(); W.submit('0,0'); const e = last('insert'), b = Ent.bbox(e, W.doc.blocks); near(b.x2 - b.x1, 10, 'a drawing in mm attached to one in inches'); }
    });
    // the start page keeps the unit for new drawings
    await page.evaluate(() => { CadoraUX.openStartTab(); }); await page.waitForSelector('#stUnit'); await page.selectOption('#stUnit', 'in'); await page.click('#stNewDef');
    const r = await page.evaluate(() => [WebCAD.doc.units, WebCAD.S.newUnit]); if (r.join() !== 'in,in') throw Error('start page: ' + r);
    await page.waitForTimeout(1200); await page.evaluate(() => localStorage.removeItem('webcad.autosave.v1')); await page.reload(); await page.waitForFunction(() => window.WebCAD?.api); const u = await page.evaluate(() => WebCAD.doc.units); if (u !== 'in') throw Error('after a new start: ' + u);
    if (errors.length) throw Error(errors.join('\n'));
    console.log('drawing units: ok');
  } finally { await browser.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
