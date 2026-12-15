// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Feature control frames (TOLERANCE) and leaders from an opened AutoCAD drawing, in the real app:
 * a click on the frame text selects it, a double-click opens the editor with its text (H13), the change
 * is drawn and undoable, a double-click on the leader that points to the frame edits the frame, and the
 * Properties palette shows the contents.
 * Run with: node webcad/tests/browser/tolerance-edit.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.json': 'application/json', '.svg': 'image/svg+xml' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) fails++; };

const rec = (type, ...codes) => [0, type, ...codes];
const tolRec = (handle, text, x, y) => rec('TOLERANCE', 5, handle, 100, 'AcDbEntity', 8, '0', 100, 'AcDbFcf', 3, 'Standard',
  10, x, 20, y, 30, 0, 1, text, 11, 1, 21, 0, 31, 0);
const DXF = [
  rec('SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1027'), rec('ENDSEC'),
  rec('SECTION', 2, 'ENTITIES'),
  rec('LEADER', 5, 'L1', 100, 'AcDbEntity', 8, '0', 100, 'AcDbLeader', 3, 'Standard', 71, 1, 76, 3, 10, -20, 20, -15, 30, 0, 10, -8, 20, 0, 30, 0, 10, 0, 20, 0, 30, 0, 340, 'T1'),
  tolRec('T1', '%%vH13', 0, 0),
  tolRec('T2', '%%v46-48HRC', 0, -8),
  rec('LINE', 5, 'A1', 100, 'AcDbEntity', 8, '0', 100, 'AcDbLine', 10, -30, 20, -30, 30, 0, 11, 40, 21, 20, 31, 0),
  rec('ENDSEC'), rec('EOF'),
].flat().map(String).join('\n') + '\n';

(async () => {
  const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1400, height: 900 } });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.route('http://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
  await page.goto('http://webcad.test/index.html'); await page.waitForTimeout(2000);
  const ev = (f, a) => page.evaluate(f, a);
  await ev((t) => { window.WebCAD.loadText('fcf.dxf', t); window.WebCAD.submit('ZE'); }, DXF);
  await page.waitForTimeout(500);
  const at = (x, y) => ev(([px, py]) => { const s = window.WebCAD._int.w2s({ x: px, y: py }); const r = document.querySelector('#cv').getBoundingClientRect(); return { x: r.left + s.x, y: r.top + s.y }; }, [x, y]);
  const tolOf = (h) => ev((hh) => { const e = window.WebCAD.doc.entities.find((x) => x._dxfHandle === hh); return e ? { type: e.type, rows: e.rows, id: e.id } : null; }, h);
  const editorOpen = () => ev(() => !document.getElementById('mtEditor').hidden);
  const editorText = () => ev(() => document.querySelector('#mtEditor textarea').value);

  const t1 = await tolOf('T1');
  check('the frame opens as an editable tolerance, not a display-only copy', t1 && t1.type === 'gdtol', JSON.stringify(t1));
  check('the drawing still has its leader', await ev(() => window.WebCAD.doc.entities.some((e) => e.type === 'leader')));

  /* a click on the text H13 selects the frame */
  const bb = await ev(() => { const e = window.WebCAD.doc.entities.find((x) => x._dxfHandle === 'T1'); return Ent.bbox(e); });
  const mid = { x: (bb.x1 + bb.x2) / 2, y: (bb.y1 + bb.y2) / 2 };
  let p = await at(bb.x2 - 0.1, mid.y);   // right edge of the frame around H13
  await page.mouse.click(p.x, p.y); await page.waitForTimeout(250);
  check('a click on the frame selects it', await ev((id) => window.WebCAD.selection.has(id), t1.id));
  await page.keyboard.press('Escape'); await page.waitForTimeout(100);

  /* a double-click on the frame edits it */
  p = await at(bb.x2 - 0.1, mid.y);
  await page.mouse.dblclick(p.x, p.y); await page.waitForTimeout(350);
  check('a double-click on the frame opens the text editor', await editorOpen());
  check('the editor shows the frame text H13 (not empty)', (await editorText()) === 'H13', JSON.stringify(await editorText()));
  await ev(() => { document.querySelector('#mtEditor textarea').value = 'H14'; });
  await page.click('#mtOk'); await page.waitForTimeout(250);
  let r = await tolOf('T1');
  check('the new text is stored in the same cell', JSON.stringify(r && r.rows) === JSON.stringify([['', 'H14']]), JSON.stringify(r));
  await ev(() => window.WebCAD.submit('U')); await page.waitForTimeout(250);
  r = await tolOf('T1');
  check('undo brings H13 back', JSON.stringify(r && r.rows) === JSON.stringify([['', 'H13']]), JSON.stringify(r));

  /* a double-click on the leader edits the frame it points to */
  p = await at(-14, -7.5);
  await page.mouse.dblclick(p.x, p.y); await page.waitForTimeout(350);
  check('a double-click on the leader opens the editor with the frame text', (await editorOpen()) && (await editorText()) === 'H13', JSON.stringify(await editorText()));
  await page.click('#mtCancel'); await page.waitForTimeout(150);

  /* the second frame (46-48HRC) also edits */
  const bb2 = await ev(() => Ent.bbox(window.WebCAD.doc.entities.find((x) => x._dxfHandle === 'T2')));
  p = await at(bb2.x2 - 0.1, (bb2.y1 + bb2.y2) / 2);
  await page.mouse.dblclick(p.x, p.y); await page.waitForTimeout(350);
  check('the 46-48HRC frame edits too', (await editorOpen()) && (await editorText()) === '46-48HRC', JSON.stringify(await editorText()));
  await page.click('#mtCancel'); await page.waitForTimeout(150);

  /* Properties show the contents */
  await ev((id) => { const s = window.WebCAD.selection; s.clear(); s.add(id); window.WebCAD._int.refreshSelectionUI && window.WebCAD._int.refreshSelectionUI(); }, t1.id);
  await ev(() => window.WebCAD.submit('PROPERTIES')); await page.waitForTimeout(300);
  const props = await ev(() => document.getElementById('palProps') ? document.getElementById('palProps').innerText : '');
  check('Properties shows a Contents field for the frame', /Contents/.test(props));

  /* a dimension whose text was typed in AutoCAD as "11.91±0.25": changing its tolerance in Properties shows the new tolerance */
  await ev(() => { window.WebCAD.loadText('dimtol.json', JSON.stringify({ layers: [{ name: '0', color: 7 }], currentLayer: '0', nextId: 5, blocks: {},
    entities: [{ id: 1, type: 'dim', kind: 'linear', layer: '0', x1: 0, y1: 0, x2: 11.91, y2: 0, ox: 6, oy: 6, rot: 0, dec: 2, text: '11.91%%p0.25' }] })); window.WebCAD.submit('ZE'); });
  await page.waitForTimeout(400);
  await ev(() => { const s = window.WebCAD.selection; s.clear(); s.add(1); window.WebCAD._int.refreshSelectionUI(); window.WebCAD.submit('PROPERTIES'); });
  await page.waitForTimeout(300);
  const setField = async (label, v) => { await ev(([l, val]) => {
    const lab = [...document.querySelectorAll('#props label')].find((x) => x.textContent.trim() === l);
    const inp = lab.parentElement.querySelector('select, input'); inp.value = val; inp.dispatchEvent(new Event('change'));
  }, [label, v]); await page.waitForTimeout(250); };
  const dimNow = () => ev(() => { const e = window.WebCAD.doc.entities.find((x) => x.id === 1); return { text: e.text || '', mode: e.tolMode, up: e.tolUpper, lo: e.tolLower, shown: Ent.prims(e).filter((q) => q.k === 'text' || q.k === 'rich').map((q) => q.s || JSON.stringify(q.runs || q.lines || '')).join(' ') }; });
  await setField('Tolerance type', 'limits');
  await setField('Upper tolerance', '1.25');
  await setField('Lower tolerance', '0.25');
  let dn = await dimNow();
  check('the typed "±0.25" goes and the measurement is live again', dn.text === '' && dn.mode === 'limits' && dn.up === 1.25 && dn.lo === 0.25, JSON.stringify(dn));
  check('limits show AutoCAD style: 13.16 over 11.66, without the measurement', /13\.16/.test(dn.shown) && /11\.66/.test(dn.shown) && !/11\.91/.test(dn.shown) && !/±/.test(dn.shown), dn.shown);
  const stackOk = await ev(() => { const e = window.WebCAD.doc.entities.find((x) => x.id === 1); const ts = Ent.prims(e).filter((q) => q.k === 'text');
    const hi = ts.find((q) => q.s === '13.16'), lo = ts.find((q) => q.s === '11.66'); return !!(hi && lo && hi.p.y > lo.p.y); });
  check('the largest size is on top', stackOk);
  await setField('Tolerance type', 'deviation');
  dn = await dimNow();
  check('deviation shows 11.91 +1.25 / -0.25', /11\.91/.test(dn.shown) && /1\.25/.test(dn.shown) && /0\.25/.test(dn.shown), dn.shown);
  await ev(() => { const e = window.WebCAD.doc.entities.find((x) => x.id === 1); e.text = '2X 11.91%%p0.25 TYP'; window.WebCAD._int.refreshSelectionUI(); });
  await setField('Tolerance type', 'symmetric');
  dn = await dimNow();
  check('other typed text around it is kept', dn.text === '2X <> TYP', JSON.stringify(dn));

  await page.screenshot({ path: path.join(__dirname, 'screenshots', 'tolerance-edit.png') }).catch(() => {});
  check('no page errors', errs.length === 0, errs.join(' | '));
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  process.exit(fails ? 1 : 0);
})();
