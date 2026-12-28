// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Bold, italic, underline, overline and strikethrough, in the real app: typed in the editor, on marked words, for whole objects (ribbon,
 * Properties, text style), on dimensions, leaders and table cells; drawn, printed (PDF, SVG) and kept in DXF and DWG, where other
 * programs find them, too; nothing a text already has gets lost in the editor.
 * Run with: node webcad/tests/browser/text-looks.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.json': 'application/json', '.svg': 'image/svg+xml' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok || !x ? '' : '  ' + x)); if (!ok) fails++; }; const eq = (n, a, b) => check(n, JSON.stringify(a) === JSON.stringify(b), JSON.stringify(a) + ' instead of ' + JSON.stringify(b));

(async () => {
  const b = await chromium.launch(), page = await b.newPage({ viewport: { width: 1400, height: 900 } }), errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.route('http://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404 }); });
  await page.goto('http://webcad.test/index.html'); await page.waitForFunction(() => window.WebCAD && window.TextFmt && typeof Commands !== 'undefined' && !!Commands.defs.BOLD, null, { timeout: 20000 });
  const ev = (f, a) => page.evaluate(f, a), K = page.keyboard, open = () => ev(() => WebCAD.textEdit.active()), S = (...l) => ev((l) => { for (const x of l) WebCAD.submit(x); }, l);
  const get = (id) => ev((id) => { const e = id == null ? WebCAD.doc.entities[WebCAD.doc.entities.length - 1] : WebCAD.api.get(id); if (!e) return null; const { layer, ...o } = e; return o; }, id);
  const put = (e) => ev((e) => { WebCAD.recordChange(() => { WebCAD.api.add(e); }); return WebCAD.doc.entities[WebCAD.doc.entities.length - 1].id; }, e);
  const edit = async (id) => { await ev((id) => { WebCAD.selection.clear(); WebCAD.selection.add(id); WebCAD.submit('TEXTEDIT'); }, id); if (!await open()) { await ev((id) => { const e = WebCAD.api.get(id), q = Ent.prims(e).find((p) => p.k === 'text'), s = WebCAD._int.w2s({ x: q.p.x + q.h * 0.3, y: q.p.y + q.h * 0.3 }), r = document.querySelector('#cv').getBoundingClientRect(); window.__p = [r.left + s.x, r.top + s.y]; WebCAD.cancelCommand(); }, id); await page.mouse.dblclick(...await ev(() => window.__p)); } await page.waitForFunction(() => WebCAD.textEdit.active(), null, { timeout: 5000 }).catch(() => {}); };
  await ev(() => { WebCAD.S.osnap = false; WebCAD.S.textHeight = 5; });

  /* 1. typing */
  await S('MTEXT', '0,100', '120,60'); await page.waitForFunction(() => WebCAD.textEdit.active());
  await K.type('Plain '); await K.press('Control+b'); await K.type('Bold'); await K.press('Control+b'); await K.type(' '); await K.press('Control+i'); await K.type('slant'); await K.press('Control+i'); await K.type(' '); await K.press('Control+u'); await K.type('under'); await K.press('Control+u'); await K.press('Enter');
  await page.click('.mt-look[data-look=overline]'); await K.type('over'); await page.click('.mt-look[data-look=overline]'); await K.type(' '); await page.click('.mt-look[data-look=strike]'); await K.type('gone'); await page.click('.mt-look[data-look=strike]'); await K.type(' %%c10 {a\\b}');
  await K.press('Control+Enter'); let e = await get(); const mid = e.id;
  eq('words typed bold, slanted, under-, overlined and struck', e.text, 'Plain {\\f|b1|i0|c0|p0;Bold} {\\f|b0|i1|c0|p0;slant} {\\Lunder}\n{\\Oover} {\\Kgone} Ø10 \\{a\\\\b\\}');
  const drawn = (id) => ev((id) => Ent.prims(WebCAD.api.get(id)).map((p) => (p.k === 'text' ? p.s + (p.bold ? '*' : '') + (p.italic ? '/' : '') : p.k)).filter((x) => x.trim()).join(' '), id);
  eq('and drawn so', await drawn(mid), 'Plain Bold* slant/ under seg over seg gone seg Ø10 {a\\b}');

  /* 2. opened again and closed: nothing changes; marked words; steps back */
  const was = JSON.stringify(await get(mid)); await S('ZE'); await edit(mid); check('a double-click opens it', await open()); eq('the editor shows the words without codes', await ev(() => WebCAD.textEdit.rich.value), 'Plain Bold slant under\nover gone Ø10 {a\\b}'); await K.press('Control+Enter'); eq('OK without a change changes nothing', JSON.stringify(await get(mid)), was);
  await edit(mid); await ev(() => WebCAD.textEdit.rich.select(0, 5)); await K.press('Control+b'); await K.press('Control+u'); check('the button shows it', await ev(() => document.querySelector('.mt-look[data-look=bold]').classList.contains('on'))); await ev(() => WebCAD.textEdit.rich.select(6, 10)); await K.press('Control+b'); await K.press('Control+Enter');
  check('marked words get the look or lose it', (await get(mid)).text.startsWith('{\\f|b1|i0|c0|p0;\\LPlain} Bold {'), (await get(mid)).text); await S('U'); eq('undo', JSON.stringify(await get(mid)), was);
  await edit(mid); await ev(() => WebCAD.textEdit.rich.select(0, 5)); await K.type('X'); await K.press('Control+z'); eq('Ctrl+Z in the editor', await ev(() => WebCAD.textEdit.rich.value.slice(0, 6)), 'Plain '); await K.press('Control+y'); eq('Ctrl+Y', await ev(() => WebCAD.textEdit.rich.value.slice(0, 3)), 'X B'); await K.press('Escape'); eq('Esc keeps the text as it was', JSON.stringify(await get(mid)), was);
  /* what the editor has no button for stays: sizes, colours, fonts, stacks, tabs and indents */
  for (const text of ['{\\C1;Red} {\\H1.5x;big} {\\fTimes New Roman|b0|i0|c0|p0;serif}', '20 {\\H0.7x;\\S+0.2^-0.1;} and \\S1/2; \\S3#4;', '\\pxi-4,l4,t4;1.\tFirst point\n2.\tSecond', '\\pxqc;middle', '{\\W0.8;\\T1.2;\\Q15;narrow}']) {
    const id = await put({ type: 'mtext', x: 200, y: 100, w: 100, h: 5, rot: 0, text, align: 'left', style: 'Standard' }), look = (i) => ev((i) => JSON.stringify(Ent.prims(WebCAD.api.get(i))), i), before = await look(id);
    await S('ZE'); await edit(id); await K.press('End'); await ev(() => { const r = WebCAD.textEdit.rich; r.select([...r.sel().chars].length); }); await K.press('Control+Enter'); eq('kept: ' + text.slice(0, 30), await look(id), before); await ev((id) => WebCAD.recordChange(() => WebCAD.api.remove(id)), id);
  }
  /* 1/2 marked: one over the other */
  await edit(mid); await K.press('Control+End'); await K.type(' 1/2'); for (let i = 0; i < 3; i++) await K.press('Shift+ArrowLeft'); await page.click('#mtStack'); await K.press('Control+Enter'); check('a/b makes a stacked fraction', / \\S1\/2;$/.test((await get(mid)).text), (await get(mid)).text); await S('U');
  /* a paragraph in Telugu through an input method */
  await S('MTEXT', '0,200', '120,180'); await page.waitForFunction(() => WebCAD.textEdit.active()); await K.press('Control+b'); const cdp = await page.context().newCDPSession(page); await cdp.send('Input.imeSetComposition', { text: 'తె', selectionStart: 2, selectionEnd: 2 }); await cdp.send('Input.insertText', { text: 'తెలుగు' }); await K.press('Control+Enter'); e = await get(); eq('typed through an input method while bold is on', [e.text, e.bold], ['{\\f|b1|i0|c0|p0;తెలుగు}', undefined]);

  /* 3. whole objects */
  const T = await put({ type: 'text', x: 0, y: 40, h: 5, rot: 0, text: 'Note', align: 'left', style: 'Standard' }), D = await put({ type: 'dim', kind: 'lin', x1: 0, y1: 0, x2: 40, y2: 0, ox: 20, oy: 10, rot: 0, dimstyle: 'Standard', text: '' }), L = await put({ type: 'leader', pts: [{ x: 60, y: 0 }, { x: 70, y: 10 }], h: 4, text: 'See note' });
  const sel = (...ids) => ev((ids) => { WebCAD.selection.clear(); ids.forEach((i) => WebCAD.selection.add(i)); WebCAD.api.refreshSelection && WebCAD.api.refreshSelection(); }, ids);
  const has = (id) => ev((id) => TextFmt.FLAGS.filter((k) => TextFmt.state(WebCAD.api.get(id), k)).join(' '), id);
  for (const c of ['BOLD', 'ITALIC', 'UNDERLINE', 'OVERLINE', 'STRIKETHROUGH']) { await sel(T, D, L); await S(c); }
  for (const [n, id] of [['a text', T], ['a dimension', D], ['a leader', L]]) eq(`${n} has all five`, await has(id), 'bold italic underline overline strike');
  e = await get(T); eq('a single-line text keeps lines as %%u %%o %%k', [e.text, e.bold, e.italic], ['%%u%%o%%kNote%%u%%o%%k', true, true]); eq('its picture', await drawn(T), 'Note*/ seg seg seg'); check('the dimension still measures', /<>/.test((await get(D)).text) && /40/.test(await drawn(D)), (await get(D)).text + ' ' + await drawn(D));
  await sel(T, D, L); await S('BOLD'); eq('a second time takes it off', [await has(T), await has(D), await has(L)], Array(3).fill('italic underline overline strike')); for (const c of ['ITALIC', 'UNDERLINE', 'OVERLINE', 'STRIKETHROUGH']) { await sel(D); await S(c); } eq('a dimension without any look has no own text', (await get(D)).text, '');
  for (const c of ['BOLD', 'UNDERLINE']) { await sel(D); await S(c); }
  await sel(T); await S('BOLD'); await ev(() => { WebCAD.togglePalette('#palProps', true); WebCAD.refreshAll(); }); await page.waitForTimeout(150); const rows = await ev(() => document.querySelector('#props').textContent); check('Properties offers them', ['Bold', 'Italic', 'Underline', 'Overline', 'Strikethrough'].every((w) => rows.includes(w)), rows.slice(0, 500)); await ev(() => WebCAD.togglePalette('#palProps', false));
  /* the editor on a dimension: the number stays a measurement */
  await S('ZE'); await edit(D); eq('the editor on a dimension shows the number', await ev(() => WebCAD.textEdit.active() && WebCAD.textEdit.rich.value), '40.00'); await K.press('Control+End'); await K.type(' H7'); await K.press('Control+Enter'); check('a text added behind the number', /<> H7/.test((await get(D)).text), (await get(D)).text);
  /* a table cell */
  const C = await put({ type: 'table', x: 120, y: 40, rows: [10, 10], cols: [40, 40], cells: [['a', 'b\\c'], ['', '']], th: 4, style: 'Standard' }); await S('ZE'); const cell = (x, y) => ev(([x, y]) => { const s = WebCAD._int.w2s({ x, y }), r = document.querySelector('#cv').getBoundingClientRect(); return [r.left + s.x, r.top + s.y]; }, [x, y]);
  await page.mouse.dblclick(...await cell(140, 36)); await page.waitForTimeout(200); await K.press('Control+a'); await K.press('Control+b'); await K.press('Control+Enter'); await page.mouse.dblclick(...await cell(180, 36)); await page.waitForTimeout(200); await K.press('Control+Enter'); eq('a bold word in a table; a cell with a backslash stays', (await get(C)).cells[0], ['{\\f|b1|i0|c0|p0;a}', 'b\\c']); check('drawn bold', / a\* .*b\\c/.test(await drawn(C)), await drawn(C));

  /* 4. a bold and slanted text style */
  await ev(() => { WebCAD.submit('STYLE'); }); await page.waitForTimeout(150); await page.check('#tsBold'); await page.check('#tsItalic'); await page.click('#tsClose'); eq('the text style is bold and slanted', await ev(() => [WebCAD.doc.textStyles.Standard.bold, WebCAD.doc.textStyles.Standard.italic]), [true, true]); check('texts of the style are, too', /over\*\/ /.test(await drawn(mid)) && !/slant\*/.test(await drawn(mid)), await drawn(mid));

  /* 5. files: what comes back is what was there, and other programs find the look */
  const all = () => ev(() => JSON.stringify(WebCAD.doc.entities.map((e) => [e.type, Ent.prims(e).map((p) => (p.k === 'text' ? [p.s, !!p.bold, !!p.italic, +p.h.toFixed(4), +p.p.x.toFixed(4), +p.p.y.toFixed(4)] : p.k === 'seg' ? [+p.a.x.toFixed(4), +p.a.y.toFixed(4), +p.b.x.toFixed(4), +p.b.y.toFixed(4)] : p.k))]))); const L0 = await ev(() => JSON.stringify(WebCAD.doc.textStyles.Standard.bold));
  const now = await all(), texts = () => ev(() => WebCAD.doc.entities.map((e) => [e.text, e.bold, e.italic, e.style])), t0 = await texts(), native = await ev(() => WebCAD.json());
  const dxf = await ev(() => IO.toDXF2000(WebCAD.doc)); check('other programs: font flags in paragraphs', /\\fArial\|b1\|i0/.test(dxf) && !/\\f\|/.test(dxf.replace(/\r?\n1001\r?\nWEBCAD[\s\S]*?(?=\r?\n0\r?\n)/g, ''))); check('other programs: a text style with the bold face', /\r?\n3\r?\narialbi\.ttf/.test(dxf));
  for (const how of ['dxf', 'dwg2018', 'dwg2000']) {
    await ev(async ([how, native]) => { WebCAD.newDrawing(); await new Promise((r) => setTimeout(r, 50)); WebCAD.loadText('a.wcad.json', native); await new Promise((r) => setTimeout(r, 50)); const t = how === 'dxf' ? IO.toDXF2000(WebCAD.doc) : null; if (t) WebCAD.loadText('b.dxf', t); else { const ver = how === 'dwg2018' ? 'AC1032' : 'AC1015', u = await DWG.fromDXF(IO.toDXF2000(WebCAD.doc, ver), ver), x = await DWG.toDXF(u); WebCAD.loadText('b.dxf', typeof x === 'string' ? x : x.text || x.dxf); } }, [how, native]); await page.waitForTimeout(200);
    const back = JSON.parse(await all()), want = JSON.parse(now), diff = want.find((w) => !back.some((q) => JSON.stringify(q) === JSON.stringify(w)) && w[0] !== 'table'); check(`${how}: every text looks as before`, !diff, JSON.stringify(diff)); eq(`${how}: one text style, no made one left`, await ev(() => Object.keys(WebCAD.doc.textStyles)), ['Standard']);
  }
  /* 6. PDF and SVG */
  const out = await ev(async () => { const e = [{ type: 'mtext', x: 0, y: 20, w: 100, h: 5, rot: 0, text: 'a {\\f|b1|i0;bold} {\\f|b0|i1;slant} {\\fTimes New Roman|b1|i1;both} {\\C1;\\Lred}', align: 'left', style: 'None' }], items = e.map((e) => ({ e, color: '#ffffff', lt: 'CONTINUOUS', lw: 0.25 })), geom = (o) => ({ area: { x1: 0, y1: 0, x2: 100, y2: 50 }, k: 1, ox: 0, oy: 0, pw: 100, ph: 50, clip: { x1: 0, y1: 0, x2: 100, y2: 50 }, ltScale: 1, ...o }); const st = WebCAD.doc.textStyles.Standard, b = [st.bold, st.italic]; delete st.bold; delete st.italic; const str = async (x) => new TextDecoder('latin1').decode(await x.arrayBuffer()); const r = { pdf: await str(IO.toPDF(items, geom())), mono: await str(IO.toPDF(items, geom({ mono: true }))), svg: IO.toSVG(items, geom()) }; [st.bold, st.italic] = b; return r; });
  for (const f of ['Helvetica-Bold', 'Helvetica-Oblique', 'Times-BoldItalic']) check('PDF has ' + f, out.pdf.includes('/' + f + ' ')); check('PDF: the line under a red word is red', /1 0 0 RG/.test(out.pdf)); check('a black plot has nothing red', !/1 0 0 (RG|rg)/.test(out.mono)); check('SVG says bold and italic', /font-weight="bold"/.test(out.svg) && /font-style="italic"/.test(out.svg));
  /* letters that the fonts of a PDF do not have: as a sharp picture in the text's place, those the fonts have as letters */
  const pdf2 = await ev(async () => { const f = async (text, o) => { const items = [{ e: { type: 'text', x: 10, y: 20, h: 5, rot: 0, text, align: 'left', style: 'None', ...o }, color: '#ff0000', lt: 'CONTINUOUS', lw: 0.25 }], s = new TextDecoder('latin1').decode(await IO.toPDF(items, { area: { x1: 0, y1: 0, x2: 100, y2: 50 }, k: 1, ox: 0, oy: 0, pw: 100, ph: 50, clip: { x1: 0, y1: 0, x2: 100, y2: 50 }, ltScale: 1 }).arrayBuffer()); return [(s.match(/\/ImageMask true/g) || []).length, /\) Tj/.test(s), /1 0 0 rg/.test(s)]; }; return [await f('\u2300 \u20b9 \u03a9 \u2264'), await f('\u0c24\u0c46\u0c32\u0c41\u0c17\u0c41', { bold: true }), await f('10\u00b0 \u00b15 \u00d820')]; });
  eq('PDF: signs, Telugu, and letters every PDF font has', pdf2, [[4, true, true], [1, false, true], [0, true, true]]);
  eq('no error in the page', errs, []); await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
