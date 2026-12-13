// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
/* Opening drawings from older AutoCAD releases in the real app: the title block (nested blocks and
 * attributes) shows up, every layout keeps its own tab and name, kept objects (tables, leaders) are drawn
 * in model and paper space, unresolved external references are reported, and nothing throws.
 * Run with: node webcad/tests/browser/legacy-open.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const { r12, r2000 } = require('../fixtures/legacy-dxf.js');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.json': 'application/json' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) fails++; };

(async () => {
  const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1400, height: 900 } });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.route('https://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
  await page.goto('https://webcad.test/index.html'); await page.waitForTimeout(2500);
  const ev = (f, a) => page.evaluate(f, a);
  const tabClick = async (name) => { await ev((n) => { const t = [...document.querySelectorAll('#layoutTabs .ltab')].find((x) => x.textContent.trim() === n); t.click(); }, name); await page.waitForTimeout(250); };

  /* ---- R12 title block ---- */
  await ev((t) => window.WebCAD.loadText('legacy-r12.dxf', t), r12);
  await page.waitForTimeout(400);
  let s = await ev(() => {
    const d = window.WebCAD.doc, L = d.layouts[0];
    const tb = L.ents.find((e) => e.type === 'insert' && e.name === 'TITLE');
    const kids = tb ? Ent.children(tb) : [];
    return { layouts: d.layouts.map((x) => x.name), hasLogo: kids.some((k) => k.type === 'insert' && k.name === 'LOGO'), texts: kids.filter((k) => k.type === 'text').map((k) => [k.text, +k.x.toFixed(2), +k.y.toFixed(2), +k.h.toFixed(2)]), blocks: Object.keys(d.blocks) };
  });
  check('R12: the title block is in the layout with its nested logo', s.hasLogo, JSON.stringify(s));
  check('R12: attributes are drawn where AutoCAD had them; the hidden one is not', JSON.stringify(s.texts) === JSON.stringify([['MY PART', 50, 15, 7], ['REV A', 10, 30, 2.5]]), JSON.stringify(s.texts));
  check('R12: no $MODEL_SPACE / $PAPER_SPACE blocks', !s.blocks.some((n) => /space/i.test(n)), s.blocks.join(','));
  await tabClick('Layout1');
  await page.screenshot({ path: path.join(__dirname, 'screenshots', 'legacy-r12-layout.png') }).catch(() => {});

  /* ---- AutoCAD 2000+ drawing with two named layouts ---- */
  await ev((t) => window.WebCAD.loadText('legacy-2000.dxf', t), r2000);
  await page.waitForTimeout(400);
  s = await ev(() => {
    const d = window.WebCAD.doc;
    return { layouts: d.layouts.map((x) => ({ name: x.name, n: x.ents.length, vp: x.ents.filter((e) => e.type === 'vport').length, rec: x.dxfRec })), tabs: [...document.querySelectorAll('#layoutTabs .ltab')].map((x) => x.textContent.trim()),
      log: document.getElementById('cmdHistory').textContent };
  });
  check('2000: each AutoCAD layout opens as its own tab, by name and in tab order', JSON.stringify(s.layouts.map((x) => x.name)) === '["Detail","A1 Sheet"]' && s.tabs.includes('Detail') && s.tabs.includes('A1 Sheet') && s.tabs.indexOf('Detail') < s.tabs.indexOf('A1 Sheet'), JSON.stringify(s.layouts) + ' tabs=' + s.tabs.join('|'));
  check('2000: each layout has its own objects and viewport', s.layouts[0].n === 2 && s.layouts[0].vp === 1 && s.layouts[1].n === 2 && s.layouts[1].vp === 1, JSON.stringify(s.layouts));
  check('2000: the unresolved external reference is reported by name and path', /SITE \(C:\\Projects\\site\.dwg\)/.test(s.log) && /XATTACH/.test(s.log), s.log.slice(-300));
  for (const n of ['Detail', 'A1 Sheet', 'Model']) { await tabClick(n); }
  await tabClick('Detail');
  const proxies = await ev(() => { const L = window.WebCAD.doc.layouts[0]; return { raw: (window.WebCAD.doc.dxfRaw.paper || []).filter((r) => String(r.owner).toUpperCase() === L.dxfRec).map((r) => r.type) }; });
  check('2000: the table kept in the Detail layout belongs to that layout', proxies.raw.includes('ACAD_TABLE'), JSON.stringify(proxies));
  // the Detail layout shows the table (a 30-unit line from *T1 at 200,20) in paper space: look for dark pixels there
  const px = await ev(() => {
    const W = window.WebCAD, cv = document.getElementById('cv'), c = cv.getContext('2d'), dpr = window.devicePixelRatio || 1;
    const a = W._int.w2s({ x: 205, y: 20 }), b2 = W._int.w2s({ x: 225, y: 20 });
    let dark = 0;
    for (let x = Math.round(a.x); x <= Math.round(b2.x); x += 2) for (let dy = -2; dy <= 2; dy++) { const d = c.getImageData(Math.round(x * dpr), Math.round((a.y + dy) * dpr), 1, 1).data; if (d[0] + d[1] + d[2] < 500) dark++; }
    return dark;
  });
  check('2000: the kept table is drawn on the Detail sheet', px > 3, 'dark px=' + px);
  await page.screenshot({ path: path.join(__dirname, 'screenshots', 'legacy-2000-detail.png') }).catch(() => {});

  /* save as DXF and reopen: both layouts survive */
  s = await ev(() => { const t = window.WebCAD.dxf2000(); window.WebCAD.loadText('again.dxf', t); return window.WebCAD.doc.layouts.map((x) => `${x.name}:${x.ents.length}`); });
  check('2000: saving to DXF and reopening keeps both layouts', JSON.stringify(s) === '["Detail:2","A1 Sheet:2"]', JSON.stringify(s));
  check('no page errors', errs.length === 0, errs.join(' | '));
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  process.exit(fails ? 1 : 0);
})();
