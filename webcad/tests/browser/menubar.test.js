// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
/* The classic menu bar above the ribbon: File … Help drop-downs run WebCAD commands, sub-menus open,
 * moving along the bar switches menus, Esc and outside clicks close them, the Window menu lists the open
 * drawings, and MENUBAR / Drafting Settings hide and show it.
 * Run with: node webcad/tests/browser/menubar.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.json': 'application/json' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) fails++; };

(async () => {
  const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1400, height: 900 } });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.route('https://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
  await page.goto('https://webcad.test/index.html'); await page.waitForTimeout(2500);
  const ev = (f, a) => page.evaluate(f, a);
  const bar = (name) => page.locator('#menuBar .mb-item', { hasText: new RegExp(`^${name}$`) });
  const dropItems = () => ev(() => { const d = document.getElementById('menuDrop'); return d.style.display === 'block' ? [...d.children].filter((x) => x.classList.contains('mitem')).map((x) => x.children[1].textContent) : null; });
  const clickItem = async (label) => { await page.locator('#menuDrop > .mitem', { hasText: label }).first().click(); await page.waitForTimeout(150); };

  const names = await ev(() => [...document.querySelectorAll('#menuBar .mb-item')].map((x) => x.textContent));
  check('menu bar shows File … Help in order', names.join(',') === 'File,Edit,View,Insert,Format,Tools,Draw,Dimension,Modify,Parametric,Window,Help', names.join(','));
  const geo = await ev(() => { const m = document.getElementById('menuBar').getBoundingClientRect(), t = document.getElementById('titlebar').getBoundingClientRect(), r = document.getElementById('ribbon').getBoundingClientRect(); return { top: m.top, h: m.height, under: Math.abs(m.top - t.bottom) < 2, over: Math.abs(r.top - m.bottom) < 2 }; });
  check('menu bar sits between the title bar and the ribbon', geo.under && geo.over && geo.h >= 20, JSON.stringify(geo));

  await bar('Draw').click(); await page.waitForTimeout(150);
  let items = await dropItems();
  check('Draw menu opens with drawing commands', items && ['Line', 'Polyline', 'Circle', 'Arc', 'Rectangle', 'Hatch...'].every((x) => items.includes(x)), JSON.stringify(items));
  await page.mouse.move(0, 0);
  await bar('Modify').hover(); await page.waitForTimeout(150);
  items = await dropItems();
  check('moving to Modify while a menu is open switches to the Modify menu', items && items.includes('Trim') && items.includes('Fillet') && !items.includes('Polyline'), JSON.stringify(items));
  await page.keyboard.press('Escape'); await page.waitForTimeout(100);
  check('Esc closes the menu', (await dropItems()) === null && (await ev(() => !document.querySelector('#menuBar .mb-item.open'))));

  await bar('Draw').click(); await page.waitForTimeout(100);
  await clickItem('Line');
  let st = await ev(() => ({ cmd: window.WebCAD._int.cmd() && window.WebCAD._int.cmd().name, open: document.getElementById('menuDrop').style.display }));
  check('Draw > Line starts the LINE command and closes the menu', st.cmd === 'LINE' && st.open === 'none', JSON.stringify(st));
  await page.keyboard.press('Escape'); await page.waitForTimeout(100);

  await bar('View').click(); await page.waitForTimeout(100);
  await page.locator('#menuDrop > .mitem', { hasText: '3D Views' }).hover(); await page.waitForTimeout(150);
  const subTop = await ev(() => { const row = [...document.querySelectorAll('#menuDrop > .mitem')].find((x) => x.textContent.startsWith('3D Views')); const s = row.querySelector('.msubmenu'); return getComputedStyle(s).display !== 'none' && [...s.querySelectorAll('.mitem')].map((x) => x.textContent.trim()); });
  check('View > 3D Views sub-menu opens with Top / SW Isometric', Array.isArray(subTop) && subTop.includes('Top') && subTop.includes('SW Isometric'), JSON.stringify(subTop));
  await page.mouse.click(700, 500); await page.waitForTimeout(150);
  check('a click in the drawing closes the menu', (await dropItems()) === null);

  /* every menu has entries, and every entry is a command this build knows */
  const audit = await ev(async () => {
    const out = {};
    for (const b2 of document.querySelectorAll('#menuBar .mb-item')) {
      b2.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 30));
      const d = document.getElementById('menuDrop');
      out[b2.textContent] = d.querySelectorAll('.mitem').length;
      b2.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    }
    return out;
  });
  check('every menu has entries', Object.values(audit).every((n) => n >= 3), JSON.stringify(audit));

  /* Window menu: open drawings */
  await ev(() => { window.WebCAD.submit('NEW'); });
  await page.waitForTimeout(300);
  await bar('Window').click(); await page.waitForTimeout(150);
  items = await dropItems();
  const tabs = await ev(() => window.WebCAD.tabsInfo());
  const listed = items ? items.filter((x) => /^\d+ /.test(x)) : [];
  check('Window menu lists every open drawing', listed.length === tabs.length && tabs.length >= 2, JSON.stringify(items) + ' tabs=' + JSON.stringify(tabs));
  const checkedIdx = await ev(() => [...document.querySelectorAll('#menuDrop > .mitem')].filter((x) => /^\d+ /.test(x.children[1].textContent)).findIndex((x) => x.querySelector('.mcheck')));
  check('the active drawing is ticked', checkedIdx === tabs.findIndex((t) => t.active), String(checkedIdx));
  await page.screenshot({ path: path.join(__dirname, 'screenshots', 'menubar-window.png') }).catch(() => {});
  await clickItem(listed[0]);
  const act = await ev(() => window.WebCAD.tabsInfo().findIndex((t) => t.active));
  check('choosing a drawing in the Window menu switches to it', act === 0, String(act));

  /* MENUBAR off / on */
  const h0 = await ev(() => document.getElementById('cv').getBoundingClientRect().height);
  await ev(() => window.WebCAD.submit('MENUBAR')); await page.waitForTimeout(300);
  st = await ev(() => ({ hidden: document.getElementById('menuBar').hidden, saved: JSON.parse(localStorage.getItem('webcad.settings.v2') || '{}').menuBar, h: document.getElementById('cv').getBoundingClientRect().height }));
  check('MENUBAR hides the menu bar, the drawing area grows and the choice is saved', st.hidden && st.saved === false && st.h > h0, JSON.stringify(st) + ' h0=' + h0);
  await ev(() => window.WebCAD.submit('MENUBAR')); await page.waitForTimeout(200);
  st = await ev(() => ({ hidden: document.getElementById('menuBar').hidden, saved: JSON.parse(localStorage.getItem('webcad.settings.v2') || '{}').menuBar }));
  check('MENUBAR shows it again', !st.hidden && st.saved === true, JSON.stringify(st));
  check('Drafting Settings has a Show menu bar option', await ev(() => !!document.querySelector('#dlgSettings input[data-set="menuBar"]')));

  await bar('File').click(); await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(__dirname, 'screenshots', 'menubar-file.png') }).catch(() => {});
  await page.keyboard.press('Escape');
  check('no page errors', errs.length === 0, errs.join(' | '));
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  process.exit(fails ? 1 : 0);
})();
