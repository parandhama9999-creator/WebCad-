// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
/* The command line minimises itself while idle (S.cmdAutoHide, on by default) and comes back for
 * typing, a running command, F2 history and the mouse; CMDAUTOHIDE / Drafting Settings turn it off.
 * Run with: node webcad/tests/browser/cmd-mini.test.js */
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
  const state = () => ev(() => {
    const w = document.getElementById('cmdWrap'), bar = document.getElementById('cmdBar'), mini = document.getElementById('cmdMini');
    const br = bar.getBoundingClientRect();
    return { mini: w.classList.contains('mini'), barShown: br.height > 20 && br.width > 600 && getComputedStyle(bar).opacity === '1', btnShown: getComputedStyle(mini).display !== 'none', barH: br.height, pe: getComputedStyle(w).pointerEvents };
  });
  await page.mouse.move(700, 400);
  await page.waitForTimeout(2200);
  let s = await state();
  check('idle: the command line is minimised to the small Command button', s.mini && !s.barShown && s.btnShown, JSON.stringify(s));
  check('idle: the minimised command line lets the mouse through to the drawing', s.pe === 'none', s.pe);
  const cvHit = await ev(() => { const r = document.getElementById('cv').getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width * 0.75, r.bottom - 8); return e && e.id; });
  check('idle: clicks along the bottom of the drawing reach the canvas', cvHit === 'cv', String(cvHit));

  await page.keyboard.press('l'); await page.waitForTimeout(80);
  s = await state();
  check('typing a letter brings the full command line back at once', !s.mini && s.barShown, JSON.stringify(s));
  check('the typed letter is in the command line', (await ev(() => document.getElementById('cmd').value)) === 'l');
  await page.keyboard.press('Enter'); await page.waitForTimeout(120);
  await page.waitForTimeout(2200);
  s = await state();
  check('while a command runs the command line stays open', !s.mini && s.barShown, JSON.stringify(s));
  check('the running command prompt is visible', /LINE/.test(await ev(() => document.getElementById('prompt').textContent)));
  await page.keyboard.press('Escape'); await page.waitForTimeout(2300);
  s = await state();
  check('after the command ends it minimises again', s.mini && !s.barShown, JSON.stringify(s));

  await page.hover('#cmdMini'); await page.waitForTimeout(300);
  check('hovering the Command button does not pop the bar up by itself', (await state()).mini);
  await page.click('#cmdMini'); await page.waitForTimeout(80);
  s = await state();
  check('clicking the Command button opens the full bar', !s.mini && s.barShown);
  await page.waitForTimeout(2300);
  check('…and it stays open while the mouse is over it', !(await state()).mini);
  check('…with the cursor in the command line', await ev(() => document.activeElement && document.activeElement.id === 'cmd'));
  await page.mouse.move(700, 400); await page.waitForTimeout(2300);
  check('…and it minimises again once the mouse leaves and nothing is typed', (await state()).mini);

  await page.keyboard.press('F2'); await page.waitForTimeout(2300);
  check('F2 history keeps the command line open', !(await state()).mini);
  await page.keyboard.press('F2'); await page.waitForTimeout(2300);

  await ev(() => window.WebCAD.submit('CMDAUTOHIDE')); await page.waitForTimeout(2300);
  s = await state();
  check('CMDAUTOHIDE turns it off: the full bar stays while idle', !s.mini && s.barShown, JSON.stringify(s));
  check('the setting is saved', (await ev(() => JSON.parse(localStorage.getItem('webcad.settings.v2') || '{}').cmdAutoHide)) === false);
  await ev(() => window.WebCAD.submit('CMDAUTOHIDE')); await page.waitForTimeout(2300);
  check('CMDAUTOHIDE again turns it back on', (await state()).mini);

  await ev(() => { document.getElementById('dlgSettings').hidden = false; });
  await ev(() => window.WebCAD._int && 0);
  const cb = await ev(() => !!document.querySelector('#dlgSettings [data-set="cmdAutoHide"]'));
  check('Drafting Settings has the "Auto-minimise command line" option', cb);

  await ev(() => window.WebCAD.submit('CMDAUTOHIDE'));
  await page.waitForTimeout(300);
  check('no page errors', errs.length === 0, errs.join(' | '));
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
