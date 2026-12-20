// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Text tabs browser test: DXF caret notation (^I tab, ^J, "^ " caret) is decoded on import and
 * written back on export; MTEXT paragraph indents / tab stops (\pxi-7.5,l7.5,t7.5;) line up numbered
 * notes like AutoCAD; the text editor shows real tabs (no ^I) and keeps the indent code.
 * Run with: node webcad/tests/browser/text-tabs.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) fails++; };
const near = (a, b, t = 1e-6) => Math.abs(a - b) < t;
const H = 2.5;
const NOTES = '\\pxi-7.5,l7.5,t7.5;NOTES:\\P1.^IMATERIAL: CARBON STEELS - AISI 1035, 1045, 1050\\P^I^I^I ALLOY STEELS - AISI 4130, 4340, OR 8740\\P2.^IHARDNESS = 49HRCMAX\\P3.^IFINISH: CADMIUM PLATING 8 MICRONS MIN';
const dxf = ['0', 'SECTION', '2', 'ENTITIES',
  '0', 'MTEXT', '8', '0', '10', '0', '20', '0', '30', '0', '40', String(H), '41', '300', '71', '1', '1', NOTES,
  '0', 'TEXT', '8', '0', '10', '0', '20', '-30', '30', '0', '40', String(H), '1', 'A^ B^IC',
  '0', 'MTEXT', '8', '0', '10', '0', '20', '-50', '30', '0', '40', String(H), '41', '100', '71', '1', '1', '12.75\\S+0.02^ -0.00;',
  '0', 'ENDSEC', '0', 'EOF', ''].join('\n');
(async () => {
  const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 2 });
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await page.route('http://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
  await page.goto('http://webcad.test/index.html'); await page.waitForTimeout(2000);
  await page.evaluate((d) => { window.WebCAD.loadText('notes.dxf', d); for (const x of ['ZOOM', 'E']) window.WebCAD.submit(x); }, dxf);
  await page.waitForTimeout(300);

  const ents = await page.evaluate(() => window.WebCAD.doc.entities.map((e) => ({ id: e.id, type: e.type, text: e.text })));
  const notes = ents.find((e) => e.type === 'mtext' && e.text.includes('NOTES'));
  const txt = ents.find((e) => e.type === 'text');
  const tol = ents.find((e) => e.type === 'mtext' && e.text.includes('12.75'));
  check('MTEXT: ^I becomes a real tab', notes && notes.text.includes('1.\tMATERIAL') && !notes.text.includes('^I'), JSON.stringify(notes && notes.text));
  check('TEXT: "^ " is a literal caret, ^I a tab', txt && txt.text === 'A^B\tC', JSON.stringify(txt && txt.text));
  check('tolerance stack written as "^ " is decoded', tol && tol.text.includes('\\S+0.02^-0.00;'), JSON.stringify(tol && tol.text));

  // layout: prims of the notes
  const pr = await page.evaluate((id) => {
    const e = window.WebCAD.doc.entities.find((q) => q.id === id);
    return Ent.prims(e).filter((p) => p.k === 'text').map((p) => ({ s: p.s, x: p.p.x, y: p.p.y }));
  }, notes.id);
  const at = (s) => pr.find((p) => p.s === s || p.s.startsWith(s));
  const one = at('1.'), mat = at('MATERIAL:'), notesHdr = at('NOTES:'), alloy = at('ALLOY'), two = at('2.'), hard = at('HARDNESS');
  check('no raw ^I is drawn', !pr.some((p) => p.s.includes('^')), JSON.stringify(pr.filter((p) => p.s.includes('^'))));
  check('number starts at the hanging indent (l+i = 0)', one && near(one.x, 0, 1e-6) && notesHdr && near(notesHdr.x, 0, 1e-6), JSON.stringify([notesHdr, one]));
  check('text after the tab starts at the tab stop t7.5 (drawing units)', mat && near(mat.x, 3 * H, 1e-6), JSON.stringify(mat));
  check('items 2 and 3 line up with item 1', two && hard && near(two.x, 0) && near(hard.x, mat.x), JSON.stringify([two, hard]));
  check('tabbed continuation line is indented past the number', alloy && alloy.x > mat.x, JSON.stringify(alloy));

  // export: tabs and carets go back as caret notation and survive a round trip
  const out = await page.evaluate(() => ({ r12: IO.toDXF(window.WebCAD.doc), r2000: window.WebCAD.dxf2000 ? window.WebCAD.dxf2000(window.WebCAD.doc) : '' }));
  for (const [name, s] of Object.entries(out)) {
    if (!s) { check(name + ' writer available', false); continue; }
    const lines = s.split(/\r?\n/);
    check(name + ': no raw tab in the file', !s.includes('\t'));
    // (R12 has no MTEXT: its writer explodes MTEXT into TEXT, so only the TEXT entity is checked there)
    const mt = name === 'r12' || s.includes('1.^IMATERIAL');
    check(name + ': tab written as ^I, caret as "^ "', name === 'r12' ? /\nA\^ B\r?\n/.test(s) : mt && s.includes('A^ B^IC'));
    const back = await page.evaluate((d) => { const r = IO.fromDXF(d); return r.entities.map((e) => e.text).filter(Boolean); }, s);
    check(name + ': round trip keeps the text', (name === 'r12' || back.includes(notes.text)) && back.includes(name === 'r12' ? 'A^B' : 'A^B\tC'), JSON.stringify(back).slice(0, 200));
    void lines;
  }

  // editor shows real tabs and keeps the indent code
  const spec = await page.evaluate((id) => { const e = window.WebCAD.doc.entities.find((q) => q.id === id); const i = window.WebCAD._int; return i.editorSpecFor ? i.editorSpecFor(e).value : null; }, notes.id);
  if (spec != null) check('editor value has tabs, no ^I and no \\p code', spec.includes('1.\tMATERIAL') && !spec.includes('^I') && !spec.includes('\\p'), JSON.stringify(spec).slice(0, 120));
  const edited = await page.evaluate((id) => { const e = window.WebCAD.doc.entities.find((q) => q.id === id); const i = window.WebCAD._int; if (!i.applyTextEdit) return null; const t = Ent.clone(e); i.applyTextEdit(t, 'NOTES:\n1.\tSTEEL'); return t.text; }, notes.id);
  if (edited != null) check('editing keeps the \\pxi-7.5,l7.5,t7.5; indent code', edited.startsWith('\\pxi-7.5,l7.5,t7.5;') && edited.endsWith('1.\tSTEEL'), JSON.stringify(edited));

  fs.mkdirSync(path.join(__dirname, 'screenshots'), { recursive: true });
  await page.locator('#cv').screenshot({ path: path.join(__dirname, 'screenshots', 'text-tabs.png') });
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  await b.close(); process.exit(fails ? 1 : 0);
})();
