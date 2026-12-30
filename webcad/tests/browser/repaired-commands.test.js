// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Commands that said they worked and did not, with the objects the real app makes: files that must arrive, tables, multilines, variables,
 * jogged radius, network surface, PDF underlay; and the help list against the commands of the running app.
 * Run with: node webcad/tests/browser/repaired-commands.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const eq = (n, a, b) => { const ok = JSON.stringify(a) === JSON.stringify(b); console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : `  ${JSON.stringify(a)} instead of ${JSON.stringify(b)}`)); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch(), page = await b.newPage({ viewport: { width: 1280, height: 720 } }), errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.route('http://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404 }); });
  await page.goto('http://webcad.test/index.html'); await page.waitForFunction(() => window.WebCAD && window.Kernel && Kernel.ok() && typeof Commands !== 'undefined' && !!Commands.defs.BOLD, null, { timeout: 60000 });
  const ev = (f, a) => page.evaluate(f, a);
  await ev(() => { WebCAD.S.osnap = false; WebCAD.S.dynamicUcs = false; });
  /* a text is typed; { id, pt } picks an object; [ids] a selection */
  const S = async (...l) => { for (const x of l) await ev((x) => (typeof x === 'string' ? WebCAD.submit(x) : WebCAD._int.step(x)), x); };
  const end = () => ev(() => { while (WebCAD.busy) WebCAD.cancelCommand(); }), all = () => ev(() => WebCAD.doc.entities), last = () => ev(() => WebCAD.doc.entities.slice(-1)[0]), clear = async () => { await end(); await ev(() => { for (const e of WebCAD.doc.entities.slice()) WebCAD.api.remove(e.id); WebCAD.doc.groups = {}; }); };
  const at = (id, x, y) => ({ id, pt: { x, y } });
  const file = async (...l) => { const d = page.waitForEvent('download', { timeout: 8000 }).catch(() => null); await S(...l); const f = await d; return f ? [f.suggestedFilename(), fs.readFileSync(await f.path(), 'utf8')] : null; };

  /* tables: the cells of a table made by TABLE */
  await ev(() => { const a = WebCAD.api; a.add({ type: 'table', x: 0, y: 50, cols: [30, 40], rows: [12, 10, 10, 10], cells: [['PARTS', ''], ['No', 'Name'], ['1', 'Pin, long'], ['2']], th: 4, titleRow: true }); a.defineBlock('KEYBLOCK', { base: { x: 0, y: 0 }, ents: [{ id: 1, type: 'circle', cx: 0, cy: 0, r: 50, layer: '0' }] }); });
  const T = (await last()).id, cells = () => ev((id) => WebCAD.doc.entities.find((e) => e.id === id).cells, T);
  await S('TABLEDIT', at(T, 100, 100), '3', '2', 'Bush %%c12'); await end(); eq('TABLEDIT writes into the cell', (await cells())[2], ['1', 'Bush %%c12']);
  await S('TABLEDIT', at(T, 50, 13), '', '', 'Ring'); await end(); eq('TABLEDIT offers the clicked cell, also an empty one', (await cells())[3], ['2', 'Ring']);
  await S('MATCHCELL', at(T, 100, 100), '4', '2', '2', '2'); await end(); eq('MATCHCELL copies the cell', (await cells())[1], ['No', 'Ring']);
  let f = await file('TABLEEXPORT', at(T, 0, 50)); await end(); eq('TABLEEXPORT: every row, signs as letters', f, ['PARTS.csv', '\ufeffPARTS,\nNo,Ring\n1,Bush Ø12\n2,Ring']);
  await S('TINSERT', at(T, 100, 100), 'KEYBLOCK', '3', '1'); await end();
  eq('TINSERT draws the block in the cell', await ev((id) => { const e = WebCAD.doc.entities.find((q) => q.id === id), c = Ent.prims(e).filter((q) => q.k === 'circ'); return [e.cells[2][0], c.map((q) => [q.c.x, q.c.y, q.r]), Ent.prims(e).some((q) => /Block/.test(q.s || ''))]; }, T), ['[Block: KEYBLOCK]', [[15, 23, 4]], false]);
  await ev(() => WebCAD.submit('UNDO')); await S('1'); await end(); eq('Undo takes the block out again', (await cells())[2][0], '1');

  /* attributes and data as files */
  await clear(); await ev(() => { const a = WebCAD.api; a.defineBlock('PARTNOTE', { base: { x: 0, y: 0 }, ents: [{ id: 1, type: 'circle', cx: 0, cy: 0, r: 5, layer: '0' }, { id: 2, type: 'attdef', tag: 'CODE', prompt: 'Code', def: '', x: 0, y: 0, h: 2, layer: '0' }] }); a.add({ type: 'insert', name: 'PARTNOTE', x: 10, y: 10, sx: 1, sy: 1, rot: 0, attribs: { CODE: 'A-7, left' } }); a.add({ type: 'line', x1: 0, y1: 0, x2: 9, y2: 0 }); });
  f = await file('ATTEXT'); await end(); eq('ATTEXT gives the file', f && [f[0], f[1].trim().split('\r\n')], ['cadora-attributes.csv', ['Block,Layer,Tag,Value', 'PARTNOTE,0,CODE,"A-7, left"']]);
  f = await file('ATTOUT'); await end(); eq('ATTOUT gives the file', f && [f[0], /PARTNOTE.*CODE=A-7, left/.test(f[1])], ['cadora-attributes.txt', true]);
  f = await file('DATAEXTRACTION', ''); await end(); eq('DATAEXTRACTION gives the file, a row for every object', f && [f[0], f[1].trim().split('\r\n').length, /"A-7, left"/.test(f[1])], ['cadora-dataextraction.csv', 3, true]);

  /* a solid, and one inside a block, as OBJ */
  await clear(); await S('BOX', '0,0,0', '20,10', '5'); await end(); const box = await last();
  await ev((e) => { const { id, ...q } = e; WebCAD.api.defineBlock('SOLIDBLOCK', { base: { x: 0, y: 0 }, ents: [{ ...q, id: 1 }] }); }, box); await ev(() => WebCAD.api.add({ type: 'insert', name: 'SOLIDBLOCK', x: 100, y: 0, sx: 1, sy: 1, rot: 0 }));
  const ids = (await all()).map((e) => e.id); await ev((l) => WebCAD.api.setSelection(l), ids); f = await file('OBJOUT', ''); await end();
  const v = f ? f[1].split('\n').filter((l) => l.startsWith('v ')).map((l) => l.split(' ').slice(1).map(Number)) : []; const span = [0, 1, 2].map((k) => [Math.min(...v.map((p) => p[k])), Math.max(...v.map((p) => p[k]))]);
  eq('OBJOUT gives the file, with the solid in the block too', [f && f[0], span, f && f[1].split('\n').filter((l) => l.startsWith('f ')).length], ['cadora-selection.obj', [[0, 120], [0, 10], [0, 5]], 24]);

  /* variables */
  await clear(); await S('CELTSCALE', '2.5'); await end(); await S('LINE', '0,0', '50,0', ''); await end(); eq('CELTSCALE: new objects take the scale, no error', [(await last()).ltScale, errs.length], [2.5, 0]); await S('CELTSCALE', '1'); await end();
  await S('SETVAR', 'LTSCALE', '3'); await end(); eq('SETVAR sets a variable', await ev(() => WebCAD.S.ltScale), 3); await S('SYSVDLG', 'LTSCALE', '1'); await end(); eq('SYSVDLG sets a variable', await ev(() => WebCAD.S.ltScale), 1);
  await S('SETVAR', '?'); eq('SETVAR ? ends by itself', await ev(() => WebCAD.busy), false);

  /* multilines made by MLINE: middle line and width of what is there */
  const ML = () => ev(() => Object.entries(WebCAD.doc.groups).filter(([n]) => n.startsWith('*MLINE')).map(([, ids]) => { const l = ids.map((i) => WebCAD.doc.entities.find((e) => e.id === i)), p = l.filter((e) => e.type === 'pline'); return { n: l.length, closed: p[0].closed, w: Math.round(G.dist(p[0].pts[0], p[1].pts[0]) * 1000) / 1000, mid: p[0].pts.map((q, i) => [q.x + p[1].pts[i].x, q.y + p[1].pts[i].y].map((x) => Math.round(x * 500) / 1000)), color: p[0].color, layer: p[0].layer }; }));
  const mline = async (...p) => { await S('MLINE', 'Justification', 'Zero', 'Scale', '4', ...p, ''); await end(); };
  await clear(); await mline('0,0', '100,0', '100,60'); await ev(() => { for (const e of WebCAD.doc.entities.slice()) WebCAD.api.replace(e.id, { ...e, color: 3 }); });
  const some = async () => { const e = (await all()).find((q) => q.type === 'pline'); return at(e.id, e.pts[0].x, e.pts[0].y); };
  await S('MLEDIT', await some(), 'Close'); await end(); let m = await ML(); eq('MLEDIT Close', m, [{ n: 2, closed: true, w: 14.985, /* across the sharp corner: 4 / sin(15.48 deg) */ mid: [[0, 0], [100, 0], [100, 60]], color: 3, layer: '0' }]);
  await S('MLEDIT', await some(), 'Open'); await end(); eq('MLEDIT Open', await ML(), [{ n: 4, closed: false, w: 4, mid: [[0, 0], [100, 0], [100, 60]], color: 3, layer: '0' }]);
  await S('MLEDIT', await some(), 'Cut', '40,1', '60,-1'); await end(); eq('MLEDIT Cut with a gap', (await ML()).map((q) => [q.w, q.mid]), [[4, [[0, 0], [40, 0]]], [4, [[60, 0], [100, 0], [100, 60]]]]); eq('nothing is left over', (await all()).length, 8);
  const two = await ev(() => Object.values(WebCAD.doc.groups).map((l) => l[0])); await S('MLEDIT', at(two[1], 0, 0), 'Join', at(two[0], 0, 0)); await end(); eq('MLEDIT Join closes the gap, without a needless corner', (await ML()).map((q) => [q.w, q.mid.map(String).sort()]), [[4, ['0,0', '100,0', '100,60']]]);
  await S('-MLEDIT', await some(), 'Cut', '50,0', ''); await end(); eq('-MLEDIT Cut without a gap', (await ML()).map((q) => q.mid), [[[0, 0], [50, 0]], [[50, 0], [100, 0], [100, 60]]]); await ev(() => { WebCAD.doc.groups = {}; });
  await S('MLEDIT', await some(), 'Delete'); await end(); eq('MLEDIT Delete, found by its shape when the group is gone', (await all()).length, 4);
  await clear(); await S('PLINE', '0,0', '50,0', '', 'PLINE', '0,4', '50,4', ''); await end(); await S('MLEDIT', await some()); eq('two parallel polylines are not a multiline', [await ev(() => WebCAD.busy), (await all()).length], [false, 2]);

  /* jogged radius */
  await clear(); await S('ARC', '-200,346.41016', '0,400', '200,346.41016'); await end(); const arc = await last(); await S('DIMJOGGED', at(arc.id, 0, 400), '20,250', '0,340', '10,300'); await end(); const d = await last();
  const lines = (e) => ev((e) => { const p = Ent.prims(e), t = p.find((q) => q.k === 'text'), s = p.filter((q) => q.k === 'seg').map((q) => [q.a, q.b].map((w) => [w.x, w.y].map((x) => Math.round(x)))); return { text: t && t.s, s }; }, e), g = await lines(d);
  eq('DIMJOGGED: from the shown centre, over the jog, to the arc', [g.text, g.s.slice(0, 3)], ['R400.00', [[[20, 250], [20, 290]], [[20, 290], [0, 310]], [[0, 310], [0, 400]]]]); eq('still one radius dimension of the arc', [d.kind, Math.round(d.r)], ['rad', 400]);
  eq('it moves, turns and is mirrored with its jog', await ev((e) => { const p = (q) => Ent.prims(q).filter((w) => w.k === 'seg').slice(0, 3).flatMap((w) => [w.a, w.b]), near = (a, b) => a.every((w, i) => G.dist(w, b[i]) < 1e-6), was = p(e); return [G.mTranslate(30, 20), G.mRotate({ x: 0, y: 0 }, 1), G.mMirror({ x: 0, y: 0 }, { x: 1, y: 1 })].map((m) => near(p(Ent.transform(e, m)), was.map((w) => G.ap(m, w)))); }, d), [true, true, true]);
  eq('its place on the arc can be changed, the centre stays', await ev((e) => { const t = Ent.clone(e), g = Ent.grips(e); g[0].move(t, { x: 100, y: 380 }); const s = Ent.prims(t).find((q) => q.k === 'seg').a; return [g.length > 4, Math.round(s.x), Math.round(s.y)]; }, d), [true, 20, 250]);
  await S('DIMJOGGED', at(arc.id, 0, 400), '', '0,340', ''); await end(); const own = await lines(await last()); eq('Enter: centre and jog by themselves', [own.s.length >= 3, own.text], [true, 'R400.00']);
  eq('kept in a DXF file', await ev(() => { const l = IO.fromDXF(IO.toDXF2000(WebCAD.doc)).entities.filter((e) => e.type === 'dim'), o = WebCAD.doc.entities.filter((e) => e.type === 'dim'); return l.map((e, i) => !!e.jogr && Math.abs(e.jogr.b - o[i].jogr.b) < 1e-6); }), [true, true]);

  /* surface through a network of curves: a quarter ring of known area */
  await clear(); await S('SURFNETWORK'); await end(); await ev(() => { const a = WebCAD.api, k = Math.PI / 4; for (const r of [10, 25, 40]) a.add({ type: 'arc', cx: 0, cy: 0, r, a1: 0, a2: 2 * k }); for (const w of [0, k, 2 * k]) a.add({ type: 'line', x1: 5 * Math.cos(w), y1: 5 * Math.sin(w), x2: 45 * Math.cos(w), y2: 45 * Math.sin(w) }); a.setSelection(WebCAD.doc.entities.map((e) => e.id)); });
  await S('SURFNETWORK', ''); await end(); let s = await last(); eq('SURFNETWORK: one surface, the area is right', await ev((e) => [WebCAD.doc.entities.length, e.surface === true, Math.round(Kernel.massProps(Kernel.shapeOf(e)).area * 100) / 100], s), [1, true, 1178.1]);
  const wave = await ev(() => { const F = (x, y) => 5 * Math.sin(x / 12) + y * y / 60, row = (n, f) => ({ type: 'poly3d', pts: Array.from({ length: n + 1 }, (_, i) => f(i / n)) }), l = [0, 20, 45].map((y) => row(40, (t) => ({ x: 60 * t, y, z: F(60 * t, y) }))).concat([0, 25, 60].map((x) => row(40, (t) => ({ x, y: 45 * t, z: F(x, 45 * t) })))), q = Kernel.networkSurface(l), off = Math.max(...l.flatMap((c) => c.pts.filter((p, i) => i % 5 === 0).map((p) => Kernel.distTo(q, [p.x, p.y, p.z])))); return [Kernel.isValid(q), off < 0.02 ? 'on all curves' : off]; }).catch((e) => e.message.split('\n')[0]); eq('it runs through every curve in space', wave, [true, 'on all curves']);
  eq('curves that do not fit are told', await ev(() => { const L = (x1, y1, x2, y2) => ({ type: 'line', x1, y1, x2, y2 }); try { Kernel.networkSurface([L(0, 0, 60, 0), L(0, 40, 60, 40), L(0, 0, 0, 40), L(30, 0, 30, 20)]); return 'made'; } catch (e) { return e.message; } }), 'every curve of one direction must cross every curve of the other');

  /* a PDF page behind the drawing: 288 x 144 points = 101.6 x 50.8 mm, black in the lower left quarter of page 2 */
  const pg = (c) => `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 288 144] /Contents ${c} 0 R >>`, st = (t) => `<< /Length ${t.length} >>\nstream\n${t}\nendstream`, objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>', pg(5), pg(6), st('0 0 1 rg 0 0 288 144 re f'), st('0 g 0 0 144 72 re f')];
  let pdf = '%PDF-1.4\n'; const off = objs.map((o, i) => { const k = pdf.length; pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; return k; }), xr = pdf.length; pdf += `xref\n0 7\n0000000000 65535 f \n${off.map((k) => String(k).padStart(10, '0') + ' 00000 n \n').join('')}trailer << /Size 7 /Root 1 0 R >>\nstartxref\n${xr}\n%%EOF\n`;
  await clear(); await S('LINE', '0,0', '10,10', ''); await end(); const ch = page.waitForEvent('filechooser'); await S('PDFUNDERLAY'); await (await ch).setFiles({ name: 'sheet.pdf', mimeType: 'application/pdf', buffer: Buffer.from(pdf) });
  await page.waitForFunction(() => /page number/.test(WebCAD.prompt), null, { timeout: 15000 }); await S('2'); await page.waitForFunction(() => /insertion point/.test(WebCAD.prompt), null, { timeout: 15000 }); await S('10,20', '2'); await end();
  eq('PDFUNDERLAY: to scale, behind the drawing, on its own layer', await ev(() => { const e = WebCAD.doc.entities[0]; return [e.type, e.x, e.y, Math.round(e.w * 10) / 10, Math.round(e.h * 10) / 10, e.layer, e.name, WebCAD.doc.entities.length]; }), ['image', 10, 20, 203.2, 101.6, 'PDF_Underlay', 'sheet.pdf, page 2', 2]);
  eq('the page is seen, the right way up', await ev(async () => { const i = new Image(); i.src = WebCAD.doc.entities[0].src; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0); return [[0.25, 0.75], [0.25, 0.25], [0.75, 0.75]].map(([u, w]) => x.getImageData(Math.round(u * i.width), Math.round(w * i.height), 1, 1).data[0]); }), [0, 255, 255]);

  /* help: every command of the app, except those whose tables this build leaves out */
  const help = new Set(JSON.parse(fs.readFileSync(path.join(ROOT, 'js', 'assistant', 'help-index.json'), 'utf8')).map((e) => e.name)), names = await ev(() => Object.keys(Commands.defs));
  eq('commands missing in the help list', names.filter((n) => !help.has(n)).sort(), ['BOLT', 'CAPSCREW', 'CSKSCREW', 'FL_PINS', 'FL_RIVETS', 'NUT', 'RIVET', 'WASHER']); eq('help for commands that do not exist', [...help].filter((n) => !names.includes(n)), []);
  eq('no errors in the page', errs, []);
  console.log(fails ? `${fails} FAILED` : 'All repaired commands work.'); await b.close(); process.exit(fails ? 1 : 0);
})();
