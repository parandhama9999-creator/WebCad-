// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* The Text Style dialog lists the built-in fonts and the fonts installed on this computer; installed fonts
 * are used by name, unknown names still fall back to Arial.
 * Run with: node webcad/tests/browser/text-fonts.test.js */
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
  await ev(() => window.WebCAD.submit('STYLE')); await page.waitForTimeout(500);
  const opts = await ev(() => [...document.querySelectorAll('#tsFont option')].map((o) => o.textContent));
  check('the built-in fonts are listed', ['Arial', 'Times New Roman', 'Courier New'].every((f) => opts.includes(f)));
  check('installed fonts are listed too (more than the 7 built-in)', opts.length > 7, String(opts.length));
  const extra = opts.find((f) => !['Arial', 'Arial Narrow', 'Times New Roman', 'Courier New', 'Verdana', 'Georgia', 'Tahoma'].includes(f));
  check('an installed font is used by its own name', !!extra && (await ev((f) => Ent.fontCss(f), extra)).includes('"' + extra + '"'), String(extra));
  check('an unknown name (a font file) falls back to Arial', (await ev(() => Ent.fontCss('simplex.shx'))).startsWith('Arial'));
  check('the list keeps the style\'s own font even if not installed here', await ev(() => { window.WebCAD.doc.textStyles.Standard.font = 'Zapfino Nonexistent'; window.WebCAD.submit('STYLE'); return [...document.querySelectorAll('#tsFont option')].some((o) => o.textContent === 'Zapfino Nonexistent'); }));
  check('the All installed fonts button is there', await ev(() => !!document.getElementById('tsAllFonts')));
  check('no page errors', errs.length === 0, errs.join(' | '));
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
