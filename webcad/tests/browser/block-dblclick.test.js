// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Real-browser test: one double-click on a block opens the Block Editor, and the changes reach the
 * drawing. Covers a block edge under the command history lines, block names with ':' or spaces, the
 * Block Editor view (no block edge under its buttons), the Block Editor button of the attribute
 * dialog, and going back to the drawing tab with unsaved block changes.
 * Run with: node webcad/tests/browser/block-dblclick.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : '  ' + x)); if (!ok) fails++; };
const sq = (s) => [[0, 0, s, 0], [s, 0, s, s], [s, s, 0, s], [0, s, 0, 0]].map(([a, b, c, d]) => ({ type: 'line', layer: '0', x1: a, y1: b, x2: c, y2: d }));
(async () => {
  const b = await chromium.launch();
  const errors = [];
  const open = async (drawing) => {
    const page = await b.newPage({ viewport: { width: 1400, height: 900 } });
    page.on('pageerror', (e) => { errors.push(e.message); console.log('PAGEERROR', e.message); });
    await page.route('http://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
    await page.goto('http://webcad.test/index.html'); await page.waitForTimeout(1500);
    await page.evaluate((d) => { window.WebCAD.loadText('blk.json', JSON.stringify(d)); window.WebCAD.submit('ZE'); }, drawing);
    await page.waitForTimeout(300);
    const ev = (fn, arg) => page.evaluate(fn, arg);
    const at = (x, y) => ev(([px, py]) => { const s = window.WebCAD._int.w2s({ x: px, y: py }); const r = document.querySelector('#cv').getBoundingClientRect(); return { x: r.left + s.x, y: r.top + s.y }; }, [x, y]);
    const onCanvas = async (x, y) => { const p = await at(x, y); return ev(([sx, sy]) => document.elementFromPoint(sx, sy).id === 'cv', [p.x, p.y]); };
    const dbl = async (x, y) => { const p = await at(x, y); await page.mouse.dblclick(p.x, p.y); await page.waitForTimeout(300); };
    const tabs = () => ev(() => window.WebCAD.tabCount);
    const editing = () => ev(() => { const be = window.WebCAD.blockEditInfo(); return be ? be.name : null; });
    return { page, ev, at, onCanvas, dbl, tabs, editing };
  };
  const one = (name, extra = []) => ({ layers: [{ name: '0', color: 7 }], entities: [{ id: 1, type: 'insert', layer: '0', name, x: 0, y: 0, sx: 1, sy: 1, rot: 0 }], blocks: { [name]: { base: { x: 0, y: 0 }, ents: [...sq(40), ...extra] } }, currentLayer: '0', nextId: 2 });

  /* 1. the bottom edge of a title block lies under the command history lines, which show (an error line) for a few seconds */
  let t = await open(one('TITLE'));
  await t.ev(() => window.WebCAD.log('a message, so the history lines are showing', 'err'));
  check('the history lines are showing', await t.ev(() => !document.querySelector('#cmdHistory').classList.contains('faded')));
  const histTop = await t.ev(() => document.querySelector('#cmdHistory').getBoundingClientRect().top);
  const bottom = await t.at(20, 0);
  check('the bottom edge of the block is under the history lines', bottom.y > histTop, `${bottom.y} <= ${histTop}`);
  check('a click there reaches the drawing, not the history', await t.onCanvas(20, 0));
  await t.dbl(20, 0);
  check('one double-click on the edge opens the Block Editor', (await t.tabs()) === 2 && (await t.editing()) === 'TITLE', `${await t.tabs()} ${await t.editing()}`);

  /* 2. in the Block Editor no edge of the block is under the banner, the buttons or the command line */
  for (const [x, y, side] of [[20, 40, 'top'], [20, 0, 'bottom'], [0, 20, 'left'], [40, 20, 'right']]) {
    check(`Block Editor: the ${side} edge can be clicked`, await t.onCanvas(x, y));
  }
  const barBottom = await t.ev(() => document.querySelector('#blockEditBar').getBoundingClientRect().bottom);
  check('Block Editor: the top edge is below the buttons', (await t.at(20, 40)).y > barBottom + 4);

  /* 3. edit, then click the drawing's tab: asks; Yes saves the block */
  const p = await t.at(20, 40); await t.page.mouse.click(p.x, p.y); await t.page.waitForTimeout(150);
  await t.page.keyboard.press('Delete'); await t.page.waitForTimeout(150);
  check('the top edge was erased in the editor', (await t.ev(() => window.WebCAD.doc.entities.length)) === 3);
  await t.page.locator('#fileTabs .ftab[data-i="0"]').click(); await t.page.waitForTimeout(200);
  const ask = await t.ev(() => (document.querySelector('.askbox') || {}).textContent || '');
  check('going back to the drawing asks about the changed block', /block "TITLE"/.test(ask), ask);
  await t.page.locator('.askbox button', { hasText: /^\s*Yes/i }).click(); await t.page.waitForTimeout(200);
  check('Yes saves the block and shows the drawing', (await t.editing()) === null && (await t.ev(() => window.WebCAD.doc.blocks.TITLE.ents.length)) === 3);
  check('the reference draws the saved block', (await t.ev(() => Ent.prims(window.WebCAD.doc.entities[0]).length)) === 3);
  await t.page.close();

  /* 4. block names that the command line would change */
  for (const name of ['A:B', 'part 1 ', 'Mixed_Case']) {
    t = await open(one(name));
    await t.dbl(20, 40);
    check(`double-click opens block "${name}"`, (await t.editing()) === name, String(await t.editing()));
    await t.page.close();
  }
  t = await open(one('A:B'));
  await t.ev(() => window.WebCAD.submit('BEDIT:A:B')); await t.page.waitForTimeout(200);
  check('BEDIT:A:B on the command line opens "A:B"', (await t.editing()) === 'A:B');
  await t.page.close();

  /* 5. a block with attributes: double-click edits the values (as AutoCAD); the dialog also opens the Block Editor */
  t = await open({ ...one('TB', [{ type: 'attdef', layer: '0', tag: 'TITLE', prompt: 'Title', def: 'X', x: 3, y: 3, h: 3 }]), entities: [{ id: 1, type: 'insert', layer: '0', name: 'TB', x: 0, y: 0, sx: 1, sy: 1, rot: 0, attribs: { TITLE: 'OLD' } }] });
  await t.ev(() => window.WebCAD.log('history showing'));
  await t.dbl(20, 0);
  check('double-click on an attributed block opens the attribute editor', await t.ev(() => !document.querySelector('#dlgAttr').hidden));
  await t.page.locator('#attRows input').first().fill('NEW');
  await t.page.click('#attOk'); await t.page.waitForTimeout(150);
  check('the attribute value is changed', (await t.ev(() => window.WebCAD.doc.entities[0].attribs.TITLE)) === 'NEW');
  await t.dbl(20, 0);
  check('the attribute editor has a Block Editor button', await t.page.locator('#attBedit').isVisible());
  await t.page.click('#attBedit'); await t.page.waitForTimeout(300);
  check('the button opens the block in the Block Editor', (await t.editing()) === 'TB' && (await t.ev(() => document.querySelector('#dlgAttr').hidden)));
  await t.page.close();

  /* 6. a title block inside a border block: edit the inner block from the outer one's Block Editor */
  t = await open({
    layers: [{ name: '0', color: 7 }],
    entities: [{ id: 1, type: 'insert', layer: '0', name: 'BORDER', x: 0, y: 0, sx: 1, sy: 1, rot: 0 }],
    blocks: {
      BORDER: { base: { x: 0, y: 0 }, ents: [...sq(100), { type: 'insert', layer: '0', name: 'TB_INNER', x: 60, y: 0, sx: 1, sy: 1, rot: 0 }] },
      TB_INNER: { base: { x: 0, y: 0 }, ents: [{ type: 'line', layer: '0', x1: 0, y1: 0, x2: 40, y2: 0 }, { type: 'line', layer: '0', x1: 40, y1: 0, x2: 40, y2: 20 }, { type: 'line', layer: '0', x1: 40, y1: 20, x2: 0, y2: 20 }, { type: 'line', layer: '0', x1: 0, y1: 20, x2: 0, y2: 0 }] },
    },
    currentLayer: '0', nextId: 2,
  });
  await t.dbl(50, 100);
  check('nested: the border block opens', (await t.editing()) === 'BORDER');
  await t.dbl(80, 20);
  check('nested: double-click on the title block inside it opens that block', (await t.editing()) === 'TB_INNER' && (await t.tabs()) === 3, String(await t.editing()));
  await t.ev(() => { window.WebCAD.submit('LINE'); window.WebCAD._int.step({ x: 5, y: 5 }); window.WebCAD._int.step({ x: 35, y: 15 }); window.WebCAD.cancelCommand(); });
  await t.page.click('#blockEditBar [data-cmd="BSAVE"]'); await t.page.waitForTimeout(150);
  await t.page.click('#blockEditBar [data-cmd="BCLOSE"]'); await t.page.waitForTimeout(300);
  check('nested: back in the border block, which shows the change', (await t.editing()) === 'BORDER' && (await t.ev(() => window.WebCAD.doc.blocks.TB_INNER.ents.length)) === 5);
  await t.page.click('#blockEditBar [data-cmd="BSAVE"]'); await t.page.waitForTimeout(150);
  await t.page.click('#blockEditBar [data-cmd="BCLOSE"]'); await t.page.waitForTimeout(300);
  check('nested: the drawing gets the changed title block', (await t.editing()) === null && (await t.ev(() => window.WebCAD.doc.blocks.TB_INNER.ents.length)) === 5,
    String(await t.ev(() => window.WebCAD.doc.blocks.TB_INNER.ents.length)));
  check('nested: the reference draws the change', (await t.ev(() => Ent.prims(window.WebCAD.doc.entities[0]).length)) >= 9);
  await t.page.close();

  /* 7. a dimension's Text override shows the default (measured) text */
  t = await open({ layers: [{ name: '0', color: 7 }], entities: [{ id: 1, type: 'dim', kind: 'linear', layer: '0', x1: 0, y1: 0, x2: 29.82, y2: 0, ox: 15, oy: 10, rot: 0, prefix: '%%c', tolMode: 'symmetric', tolUpper: 0 }], blocks: {}, currentLayer: '0', nextId: 2 });
  await t.ev(() => { window.WebCAD.selection.clear(); window.WebCAD.selection.add(1); window.WebCAD._int.refreshSelectionUI && window.WebCAD._int.refreshSelectionUI(); window.WebCAD.submit('PROPERTIES'); });
  await t.page.waitForTimeout(300);
  const ovr = () => t.page.locator('#props label', { hasText: /^Text override$/ }).locator('xpath=..').locator('input');
  check('Text override holds the measured text, ready to edit', (await ovr().inputValue()) === 'Ø29.82 ±0.00', await ovr().inputValue());
  const dimText = () => t.ev(() => window.WebCAD.doc.entities[0].text || '');
  await ovr().click(); await t.page.keyboard.press('Home'); await t.page.keyboard.type('2X '); await t.page.keyboard.press('Enter'); await t.page.waitForTimeout(200);
  check('text typed around it keeps the measurement as <>', (await dimText()) === '2X <>', await dimText());
  await ovr().fill('Ø29.80 ±0.05'); await t.page.keyboard.press('Enter'); await t.page.waitForTimeout(200);
  check('a changed value becomes the override', (await dimText()) === 'Ø29.80 ±0.05', await dimText());
  await ovr().fill(''); await t.page.keyboard.press('Enter'); await t.page.waitForTimeout(200);
  check('clearing it goes back to the measured value', (await dimText()) === '' && (await ovr().inputValue()) === 'Ø29.82 ±0.00', `${await dimText()} | ${await ovr().inputValue()}`);
  await ovr().click(); await t.page.keyboard.press('End'); await t.page.keyboard.press('Tab'); await t.page.waitForTimeout(200);
  check('leaving the default text unchanged adds no override', (await dimText()) === '');
  /* the double-click text editor shows the same real text */
  const spec = await t.ev(() => window.WebCAD._int.editorSpecFor(window.WebCAD.doc.entities[0]));
  check('the dimension text editor holds the real text, not <>', spec && spec.value === 'Ø29.82 ±0.00', spec && spec.value);
  const viaEditor = (v) => t.ev((x) => { const d = Ent.clone(window.WebCAD.doc.entities[0]); window.WebCAD._int.applyTextEdit(d, x); return d.text || ''; }, v);
  check('editor: unchanged text adds no override', (await viaEditor('Ø29.82 ±0.00')) === '');
  check('editor: text around it keeps the measurement', (await viaEditor('2X Ø29.82 ±0.00 TYP')) === '2X <> TYP', await viaEditor('2X Ø29.82 ±0.00 TYP'));
  check('editor: a changed value becomes the override', (await viaEditor('Ø30.00')) === 'Ø30.00');
  await t.ev(() => { window.WebCAD.doc.entities[0].text = '2X <>'; });
  check('editor: an override shows the measurement written out', (await t.ev(() => window.WebCAD._int.editorSpecFor(window.WebCAD.doc.entities[0]).value)) === '2X Ø29.82 ±0.00');
  await t.page.close();

  /* 8. angular dimension: Text pos vert = Centered puts the text on the arc and breaks the arc */
  {
    const r = Math.PI / 180, P2 = (a) => ({ x: 50 * Math.cos(a * r), y: 50 + 50 * Math.sin(a * r) });
    const p1 = P2(-110), p2 = P2(-70);
    t = await open({ layers: [{ name: '0', color: 7 }], entities: [{ id: 1, type: 'dim', kind: 'ang', layer: '0', vx: 0, vy: 50, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, ox: 0, oy: 10 }], blocks: {}, currentLayer: '0', nextId: 2 });
    const shape = () => t.ev(() => { const ps = Ent.prims(window.WebCAD.doc.entities[0]); const tx = ps.find((q) => q.k === 'text'); return { arcs: ps.filter((q) => q.k === 'arc').length, ty: tx ? tx.p.y : null, h: tx ? tx.h : 0 }; });
    const before = await shape();
    await t.ev(() => { window.WebCAD.selection.clear(); window.WebCAD.selection.add(1); window.WebCAD.submit('PROPERTIES'); });
    await t.page.waitForTimeout(300);
    const sel = t.page.locator('#props label', { hasText: /^Text pos vert$/ }).locator('xpath=..').locator('select');
    await sel.selectOption('centered'); await t.page.waitForTimeout(200);
    const after = await shape();
    check('angular: Centered is stored', (await t.ev(() => window.WebCAD.doc.entities[0].tad)) === 'centered');
    check('angular: Centered breaks the arc around the text', before.arcs === 1 && after.arcs === 2, JSON.stringify([before, after]));
    // the arc passes through the arc point (0, 10): centred text straddles it, Above keeps it clear
    check('angular: Centered text sits on the arc', after.ty < 10 && after.ty + after.h > 10, JSON.stringify(after));
    check('angular: Above text is clear of the arc', before.ty + before.h < 10 || before.ty > 10, JSON.stringify(before));
    await t.page.close();
  }

  check('no page errors', !errors.length, errors.join(' | '));
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  process.exit(fails ? 1 : 0);
})();
