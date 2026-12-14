// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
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

  /* 1. the bottom edge of a title block lies under the command history lines, which show for a few seconds after every command */
  let t = await open(one('TITLE'));
  await t.ev(() => window.WebCAD.log('a message, so the history lines are showing'));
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

  check('no page errors', !errors.length, errors.join(' | '));
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  process.exit(fails ? 1 : 0);
})();
