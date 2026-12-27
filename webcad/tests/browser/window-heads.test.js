// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* The letters in the heads of the windows can be read: About (with the version), the licence window, messages and palettes, in both themes, with and without depth.
 * The colour of the letters and of what lies behind them are compared (contrast of at least 4.5 to 1). Run with: node webcad/tests/browser/window-heads.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..'), MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x && !ok ? '  ' + x : '')); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch(), page = await b.newPage({ viewport: { width: 1200, height: 800 } }); page.on('pageerror', (e) => check('no page errors', false, e.message));
  await page.route('https://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404 }); });
  await page.goto('https://webcad.test/index.html'); await page.waitForFunction(() => window.WebCAD && WebCAD.api);
  await page.evaluate(() => {
    document.getElementById('aboutDlg').hidden = false;
    const d = document.createElement('div'); d.innerHTML = '<div class="about-box"><div class="about-head"><div class="about-title">Activate</div></div></div><div class="palette"><div class="pal-head">Palette</div></div><div class="askbox"><div class="askbox-title">Question</div></div>'; document.body.append(d); d.id = 'samples';
    const nums = (c) => (c.match(/[\d.]+/g) || []).map(Number), lum = (c) => { const [r, g, b2] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b2; };
    /* every colour that a plain or graded background can show behind the element */
    const behind = (e) => { for (let q = e; q; q = q.parentElement) { const s = getComputedStyle(q), g = (s.backgroundImage.match(/rgba?\([^)]*\)/g) || []).map(nums).filter((c) => c.length < 4 || c[3] > 0.9); if (g.length) return g; const c = nums(s.backgroundColor); if (c.length === 3 || c[3] > 0.9) return [c]; } return [[255, 255, 255]]; };
    window.contrast = (sel) => [...document.querySelectorAll(sel)].map((e) => { const t = lum(nums(getComputedStyle(e).color).slice(0, 3)); return Math.min(...behind(e).map((c) => { const l = lum(c.slice(0, 3)); return (Math.max(t, l) + 0.05) / (Math.min(t, l) + 0.05); })); });
  });
  for (const light of [false, true]) for (const depth of [false, true]) {
    await page.evaluate(([l, d]) => { document.documentElement.classList.toggle('ui-light', l); document.documentElement.classList.toggle('ui-depth', d); }, [light, depth]);
    for (const [n, s] of [['the name in About', '#aboutTitle'], ['the maker', '.about-head .about-by'], ['the line below it', '.about-head .about-tagline'], ['the version', '#aboutSub'], ['the title of the licence window', '#samples .about-title'], ['the title of a palette', '#samples .pal-head'], ['the title of a message', '#samples .askbox-title']]) {
      const c = await page.evaluate((q) => contrast(q), s); check(`${n} can be read (${light ? 'light' : 'dark'}${depth ? ', depth' : ''})`, c.length > 0 && c.every((v) => v >= 4.5), c.map((v) => v.toFixed(1)).join(' '));
    }
  }
  await b.close(); console.log(fails ? `\n${fails} failed` : '\nAll passed'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
