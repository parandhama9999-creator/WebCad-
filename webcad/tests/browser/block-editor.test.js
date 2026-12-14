// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
/* Real-browser test of the Block Editor and saving: SAVE / Ctrl+S save the block (not a file),
 * the Save / Close buttons, *U dynamic-block copies, right-click "Block Editor", closing tabs with
 * unsaved block changes, the autosave copy, and "save everything before quitting".
 * Run with: node webcad/tests/browser/block-editor.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : '  ' + x)); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1400, height: 900 } });
  const errors = []; page.on('pageerror', (e) => { errors.push(e.message); console.log('PAGEERROR', e.message); });
  await page.route('http://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
  await page.goto('http://webcad.test/index.html'); await page.waitForTimeout(2000);

  const drawing = {
    layers: [{ name: '0', color: 7 }],
    entities: [
      { id: 1, type: 'line', layer: '0', x1: -20, y1: -20, x2: 40, y2: -20 },
      { id: 2, type: 'insert', layer: '0', name: 'PLATE', x: 0, y: 0, sx: 1, sy: 1, rot: 0 },
      { id: 3, type: 'insert', layer: '0', name: '*U7', x: 30, y: 0, sx: 1, sy: 1, rot: 0 },
    ],
    blocks: {
      PLATE: { base: { x: 0, y: 0 }, ents: [{ type: 'line', layer: '0', x1: -5, y1: 0, x2: 5, y2: 0 }] },
      '*U7': { base: { x: 0, y: 0 }, ents: [{ type: 'circle', layer: '0', cx: 0, cy: 0, r: 3 }] },
    },
    currentLayer: '0', nextId: 4,
  };
  await page.evaluate((d) => { window.WebCAD.loadText('be.json', JSON.stringify(d)); window.WebCAD.submit('ZE'); }, drawing);
  await page.waitForTimeout(300);

  const ev = (fn, arg) => page.evaluate(fn, arg);
  const submit = async (t) => { await ev((c) => window.WebCAD.submit(c), t); await page.waitForTimeout(100); };
  const at = async (x, y) => ev(([px, py]) => { const s = window.WebCAD._int.w2s({ x: px, y: py }); const r = document.querySelector('#cv').getBoundingClientRect(); return { x: r.left + s.x, y: r.top + s.y }; }, [x, y]);
  const drawLine = () => ev(() => { window.WebCAD.submit('LINE'); window.WebCAD._int.step({ x: 0, y: 0 }); window.WebCAD._int.step({ x: 2, y: 4 }); window.WebCAD.cancelCommand(); });
  const tabs = () => ev(() => window.WebCAD.tabCount);
  const count = (name) => ev((n) => window.WebCAD.docOfTab(0).blocks[n].ents.length, name);
  const askText = () => ev(() => (document.querySelector('.askbox') || {}).textContent || '');
  const bar = () => page.locator('#blockEditBar').isVisible();

  check('button bar is hidden in a drawing', !(await bar()));
  await drawLine(); await page.waitForTimeout(500);   // a change in the drawing, so it has a recovery copy
  let p = await at(3, 0);
  await page.mouse.dblclick(p.x, p.y); await page.waitForTimeout(200);
  check('double-click opens the Block Editor with its buttons', (await tabs()) === 2 && (await bar()));

  await drawLine(); await page.waitForTimeout(500);
  check('the recovery copy keeps the drawing, not the block', await ev(() => { const s = localStorage.getItem('webcad.autosave.v1'); const d = s && JSON.parse(s); return !!d && d.entities.length === 4 && d.entities.some((e) => e.type === 'insert'); }),
    await ev(() => String(localStorage.getItem('webcad.autosave.v1')).slice(0, 200)));
  await page.keyboard.press('Control+s'); await page.waitForTimeout(200);
  check('Ctrl+S saves the block and asks for no file', (await count('PLATE')) === 2 && !(await askText()), await askText());

  await drawLine();
  await page.click('#blockEditBar [data-cmd="BCLOSE"]'); await page.waitForTimeout(200);
  check('Close Block Editor asks about unsaved changes', /block "PLATE"/.test(await askText()), await askText());
  check('only one question is shown', (await page.locator('.askbox').count()) === 1, String(await page.locator('.askbox').count()));
  await page.locator('.askbox button', { hasText: /^\s*Yes/i }).click(); await page.waitForTimeout(200);
  check('Yes saves and closes', (await tabs()) === 1 && (await count('PLATE')) === 3 && !(await bar()));
  check('the edited block survives DXF export and re-import', (await ev(() => IO.fromDXF(IO.toDXF2000(window.WebCAD.doc)).blocks.PLATE.ents.length)) === 3);

  await submit('BEDIT:*U7');
  check('a *U dynamic block opens in the editor', (await tabs()) === 2);
  await drawLine(); await submit('BSAVE'); await submit('BCLOSE');
  check('the *U block is saved', (await tabs()) === 1 && (await count('*U7')) === 2);

  await ev(() => { window.WebCAD.selection.clear(); window.WebCAD.selection.add(2); });
  p = await at(15, -10);   // an empty spot well inside the drawing area
  check('the right-click lands on the drawing', await ev(([x, y]) => document.elementFromPoint(x, y).id === 'cv', [p.x, p.y]));
  await page.mouse.click(p.x, p.y, { button: 'right' }); await page.waitForTimeout(150);
  check('right-click on a reference offers Block Editor', /Block Editor/.test(await ev(() => document.querySelector('#ctxMenu').textContent)));
  await page.keyboard.press('Escape');

  await ev(() => window.WebCAD.selection.clear());
  await submit('BEDIT:PLATE'); await drawLine();
  await ev(() => { window.WebCAD.closeTab(0); }); await page.waitForTimeout(200);
  check('closing the drawing asks about the open block first', /block "PLATE"/.test(await askText()), await askText());
  await page.locator('.askbox button', { hasText: /cancel/i }).click(); await page.waitForTimeout(150);
  check('Cancel keeps the drawing and the editor', (await tabs()) === 2);

  await ev(() => { window.__all = undefined; window.WebCAD.saveAll().then((v) => { window.__all = v; }); }); await page.waitForTimeout(300);
  check('save-everything saves the open block', (await count('PLATE')) === 4, String(await count('PLATE')));
  check('then asks where to save the drawing', await page.locator('.askbox.saveas').isVisible());
  await page.click('.askbox.saveas [data-cancel]'); await page.waitForTimeout(200);
  check('a cancelled save is reported (WebCAD must stay open)', (await ev(() => window.__all)) === false);

  check('no page errors', !errors.length, errors.join('; '));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  await b.close(); process.exit(fails ? 1 : 0);
})();
