// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
'use strict';
/* The desktop bridge with a stand-in for the Rust side: files that are open already, files dropped on the window, cancelled exports,
   the version of a file on Save, and the files of the offline text reader. */
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH }); let bad = 0;
  const ok = (c, m, got) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', m, c ? '' : JSON.stringify(got).slice(0, 900)); };
  try {
    const page = await browser.newPage(), errors = []; page.on('pageerror', (e) => errors.push(String(e)));
    await page.addInitScript(() => {
      window.calls = []; window.disk = {}; window.answer = {}; window.on = {};
      window.__TAURI__ = { core: { invoke: async (n, a) => { calls.push([n, a]); if (n in answer) return typeof answer[n] === 'function' ? answer[n](a) : answer[n]; if (n === 'open_drawing') { const t = disk[a.path]; if (t == null) return null; const name = a.path.split(/[\\/]/).pop(); return { name, path: a.path, ext: name.split('.').pop().toLowerCase(), text: t }; } if (n === 'recent_files' || n === 'backup_list') return []; if (n === 'read_dropped') return btoa(disk[a.path] || ''); return null; } }, event: { listen: async (n, f) => { on[n] = f; return () => {}; } } };
    });
    await page.route('http://localhost/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
    await page.goto('http://localhost/index.html'); await page.waitForFunction(() => window.WebCAD?.api && window.WebCADDesktop && window.importSTEPFile); await page.waitForTimeout(300);
    await page.evaluate(() => { window.said = (n = 6) => [...document.querySelector('#cmdHistory').children].slice(-n).map((x) => x.textContent).join(' | '); window.w = (n) => new Promise((f) => setTimeout(f, n)); window.dxf = (ver, x) => ['0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', ver, '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES', '0', 'LINE', '8', '0', '10', '0', '20', '0', '11', String(x), '21', '0', '0', 'ENDSEC', '0', 'EOF'].join('\n'); });
    /* a file that is open is shown, not opened twice */
    let r = await page.evaluate(async () => { disk['C:\\d\\Plan.dxf'] = dxf('AC1027', 10); disk['C:\\d\\other.dxf'] = dxf('AC1015', 20); disk['c:\\D\\PLAN.DXF'] = disk['C:\\d\\Plan.dxf']; await WebCADDesktop.open('C:\\d\\Plan.dxf'); await WebCADDesktop.open('C:\\d\\other.dxf'); const n = WebCAD.tabsInfo().length, there = WebCAD.doc.entities[0].x2; WebCAD.recordChange(() => WebCAD.api.add({ type: 'circle', layer: '0', cx: 0, cy: 0, r: 1 })); await WebCADDesktop.open('c:\\D\\PLAN.DXF'); return { n, n2: WebCAD.tabsInfo().length, there, back: WebCAD.doc.entities[0].x2, s: said(1) }; });
    ok(r.n === r.n2 && r.there === 20 && r.back === 10 && /open already/.test(r.s), 'a file that is open already is shown (small and capital letters are the same on Windows)', r);
    /* Save keeps the version of the file */
    r = await page.evaluate(async () => { const out = []; answer.save_text = (a) => a.path || 'C:\\d\\new.dxf'; for (const [p, ver] of [['C:\\d\\Plan.dxf', 'AC1027'], ['C:\\d\\other.dxf', 'AC1015']]) { await WebCADDesktop.open(p); WebCAD.recordChange(() => WebCAD.api.add({ type: 'circle', layer: '0', cx: 0, cy: 0, r: 2 })); calls.length = 0; await WebCAD.saveNative(false); const c = calls.find((q) => q[0] === 'save_text'); out.push([ver, c && c[1].path === p, c && (/\$ACADVER\s+1\s+(AC\d+)/.exec(c[1].content) || [])[1]]); } return out; });
    ok(r.every(([v, same, got]) => same && got === v), 'Save writes the same file in the version it had', r);
    r = await page.evaluate(async () => { disk['C:\\d\\old.dxf'] = dxf('AC1009', 30); await WebCADDesktop.open('C:\\d\\old.dxf'); return said(4); }); ok(/R12/.test(r) && /2000/.test(r), 'R12: told that Save makes DXF 2000 of it', r);
    /* dropped files */
    r = await page.evaluate(async () => { const out = []; const drop = async (...p) => { calls.length = 0; on['tauri://drag-drop']({ payload: { paths: p } }); await w(400); return calls.map((c) => c[0]).filter((n) => /open_drawing|read_dropped/.test(n)); }; disk['C:\\d\\bad.step'] = 'hello'; out.push(await drop('C:\\d\\bad.step'), said(2)); out.push(await drop('C:\\d\\note.txt'), said(1)); out.push(await drop('C:\\d\\other.dxf'), said(1)); return out; });
    ok(r[0].join() === 'read_dropped' && /not a STEP file/.test(r[1]), 'a dropped STEP file is read', r.slice(0, 2)); ok(!r[2].length && /Drop a/.test(r[3]), 'a dropped file of another kind: told what can be dropped', r.slice(2, 4)); ok(r[4].join() === 'open_drawing' && /open already/.test(r[5]), 'a dropped drawing is opened as with OPEN', r.slice(4));
    /* a cancelled file window is no export */
    r = await page.evaluate(async () => { const out = {}; WebCAD.recordChange(() => { WebCAD.doc.blocks.B = { base: { x: 0, y: 0 }, ents: [{ type: 'attdef', layer: '0', tag: 'T', def: '1', x: 0, y: 0, h: 2 }] }; WebCAD.api.add({ type: 'insert', layer: '0', name: 'B', x: 0, y: 0, sx: 1, sy: 1, rot: 0, attribs: { T: '5' } }); });
      for (const p of [null, 'C:\\d\\x']) { answer.save_text = answer.save_binary = () => p; for (const c of ['EXPORTPDF', 'SVG', 'ATTEXT', 'ATTOUT']) { document.querySelector('#cmdHistory').textContent = ''; WebCAD.submit(c); for (let i = 0; i < 40 && !/Cancelled|Saved|Unknown/.test(said(5)); i++) await w(25); await w(30); (out[c] = out[c] || []).push(said(9)); WebCAD.cancelCommand(); } } return out; });
    for (const [c, [no, yes]] of Object.entries(r)) ok(/Cancelled: nothing was saved/.test(no) && !/Exported|-> cadora|Saved/.test(no) && /Saved C:/.test(yes) && /Exported|-> cadora|Saved other\.pdf/.test(yes), `${c}: "exported" only when the file was written`, [no, yes]);
    /* the offline text reader: only its own files are taken, a cancelled window ends the command */
    const choose = async (files) => { const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.evaluate(() => { WebCAD.submit('OCRTEXT'); return new Promise((f) => { const t = setInterval(() => { const c = WebCAD._int.cmd(); if (c && c.req && /OCR/.test(c.req.prompt)) { clearInterval(t); WebCAD.submit('Import'); f(); } }, 20); }); })]); if (files) await fc.setFiles(files); await page.waitForFunction(() => !WebCAD._int.cmd(), null, { timeout: 8000 }); return page.evaluate(() => said(4)); };
    r = await choose([{ name: 'worker.min.js', mimeType: 'text/javascript', buffer: Buffer.from('alert(1)') }, { name: 'readme.txt', mimeType: 'text/plain', buffer: Buffer.from('x') }]); ok(/worker\.min\.js is not the file that Cadora was tested with/.test(r) && /None of these files/.test(r), 'OCR: a program that is not the tested one is not taken', r);
    r = await choose([{ name: 'eng.traineddata.gz', mimeType: 'application/gzip', buffer: Buffer.from('abc') }]); ok(/1 file\(s\) stored/.test(r) && /Still needed: tesseract\.min\.js, worker\.min\.js/.test(r), 'OCR: what is still missing is told', r);
    ok(!errors.length, 'no errors', errors);
  } finally { await browser.close(); }
  console.log(bad ? `${bad} FAILED` : 'desktop files: all passed'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
