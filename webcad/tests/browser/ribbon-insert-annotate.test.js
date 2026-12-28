// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* The Insert and Annotate ribbon tabs carry the block, attribute, import, data, dimension, markup and
 * annotation-scale commands, and each button is a real command.
 * Run with: node webcad/tests/browser/ribbon-insert-annotate.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.json': 'application/json' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1600, height: 900 } });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.route('https://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
  await page.goto('https://webcad.test/index.html'); await page.waitForTimeout(2500);
  const want = { Insert: ['INSERT', 'BLOCK', 'BEDIT', 'BCONVERT', 'ATTDEF', 'BATTMAN', 'EATTEDIT', 'ATTSYNC', 'XATTACH', 'IMAGEATTACH', 'PDFIMPORT', 'TXT2MTXT', 'FIELD'],
    Annotate: ['MTEXT', 'TEXT', 'FIELD', 'DIMLINEAR', 'DIMRADIUS', 'DIMDIAMETER', 'DIMBREAK', 'DIMINSPECT', 'DIMSTYLE', 'CENTERMARK', 'MLEADER', 'TABLE', 'WIPEOUT', 'REVCLOUD', 'ANNOTATIVE', 'CANNOSCALE', 'SCALELISTEDIT', 'BOLD', 'ITALIC', 'UNDERLINE', 'OVERLINE', 'STRIKETHROUGH', 'SYMBOL'] };
  for (const [tab, cmds] of Object.entries(want)) {
    await page.click(`.rtab:text-is("${tab}")`); await page.waitForTimeout(300);
    const have = await page.evaluate(() => [...document.querySelectorAll('[data-cmd]')].filter((e) => e.offsetParent).map((e) => e.dataset.cmd));
    for (const c of cmds) check(`${tab} tab has ${c}`, have.includes(c));
    const bad = await page.evaluate((have) => have.filter((c) => !Commands.defs[c.split(':')[0]] && !Commands.aliases[c.split(':')[0]] && !['NEW', 'OPEN', 'SAVE', 'SAVEAS', 'PLOT', 'MASSPROP', 'UNDO', 'REDO', 'HELP', 'PAN', 'ZE', 'ZOOM', 'ZI', 'ZO', 'QUICKMEASURE', 'DSETTINGS', 'PROPERTIES', 'CLEANSCREEN', 'DIMSTYLE', 'LAYER', 'PASTECLIP', 'STYLE', 'SYMBOL', 'FIND', 'SCALETEXT', 'JUSTIFYTEXT', 'DIM', 'XATTACH', 'IMAGEATTACH', 'INSERTFILE'].includes(c)), have);
    check(`${tab} tab: every button is a known command`, bad.length === 0, bad.join(' '));
  }
  check('no page errors', errs.length === 0, errs.join(' | '));
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
