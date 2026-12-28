// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Work that must not get lost: objects pasted into another drawing bring what they need, the reload keys do nothing, many steps of Undo in
 * a big drawing, backups while a command runs and after a crash, DCCONVERT, and drawings with the incomplete constraints of older versions.
 * Run with: node webcad/tests/browser/work-kept.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x && !ok ? '  ' + x : '')); if (!ok) fails++; };
const J = JSON.stringify;

(async () => {
  const b = await chromium.launch();
  const open = async (init, arg) => {
    const page = await b.newPage({ viewport: { width: 1200, height: 800 } }); page.on('pageerror', (e) => check('no page errors', false, e.message)); if (init) await page.addInitScript(init, arg);
    await page.route('https://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404 }); });
    await page.goto('https://webcad.test/index.html'); await page.waitForFunction(() => window.Kernel && Kernel.ok(), null, { timeout: 60000 }); return page;
  };
  let page = await open();

  /* ---------- paste into another drawing ---------- */
  let r = await page.evaluate(() => {
    const W = WebCAD, P = (x, y) => ({ x, y }), d = W.doc, std = Object.values(d.dimStyles)[0];
    d.layers.push({ ...W.newLayer('Steel', 5), lt: 'MYDASH' }, W.newLayer('Inner', 2)); d.dxfMeta = { header: {}, headerCodes: {}, tableHandles: { layer: { Steel: 'AB' } }, linetypes: { MYDASH: { desc: 'x', pattern: [1, -1] } } };
    d.textStyles.Big = { font: 'Georgia', height: 0, width: 1.3 }; d.dimStyles.Mine = { ...std, txt: 9, tstyle: 'Big', _codes: [['342', 'FF']] };
    d.blocks = { Bolt: { base: P(1, 1), _dxfHandle: 'A1', ents: [{ type: 'circle', cx: 0, cy: 0, r: 4, layer: 'Inner' }, { type: 'insert', name: 'Core', x: 0, y: 0, sx: 1, sy: 1, rot: 0, layer: '0' }] }, Core: { base: P(0, 0), ents: [{ type: 'line', x1: 0, y1: 0, x2: 3, y2: 0, layer: '0' }] }, Same: { base: P(0, 0), ents: [{ type: 'circle', cx: 0, cy: 0, r: 1, layer: '0' }] }, Unused: { base: P(0, 0), ents: [] } };
    d.entities = [{ id: 1, type: 'insert', name: 'Bolt', x: 10, y: 10, sx: 1, sy: 1, rot: 0, layer: 'Steel' }, { id: 2, type: 'text', x: 0, y: 0, h: 2, rot: 0, text: 'a', style: 'Big', layer: '0', align: 'left' }, { id: 3, type: 'dim', kind: 'lin', x1: 0, y1: 0, x2: 9, y2: 0, ox: 4, oy: 5, rot: 0, dimstyle: 'Mine', layer: '0' }, { id: 4, type: 'insert', name: 'Same', x: 50, y: 0, sx: 1, sy: 1, rot: 0, layer: '0' }]; d.nextId = 5; W.api.markDirty(); W.refreshAll();
    const look = () => JSON.stringify(WebCAD.doc.entities.filter((e) => e.name !== 'Same').map((e) => Ent.prims(e))); const before = look();
    W.submit('COPYCLIP'); W.submit('ALL'); W.submit(''); W.newDrawing(); const n = W.doc; n.blocks = { Same: { base: P(0, 0), ents: [{ type: 'line', x1: 0, y1: 0, x2: 1, y2: 1, layer: '0' }] } }; W.api.markDirty();
    const was = JSON.stringify([n.blocks, n.layers, n.textStyles, n.dimStyles]); W.submit('PASTECLIP'); const during = Object.keys(W.doc.blocks); W.cancelCommand(); const clean = JSON.stringify([W.doc.blocks, W.doc.layers, W.doc.textStyles, W.doc.dimStyles]) === was;
    W.submit('PASTEORIG'); const q = W.doc; const out = { during, clean, same: look() === before, blocks: Object.keys(q.blocks).sort(), layers: q.layers.map((l) => l.name), mine: q.dimStyles.Mine && q.dimStyles.Mine.txt, codes: !!(q.dimStyles.Mine || {})._codes, handle: !!q.blocks.Bolt._dxfHandle, big: q.textStyles.Big && q.textStyles.Big.width, kept: q.blocks.Same.ents[0].type, layer: q.entities[0].layer };
    W.undo(); out.undone = W.doc.entities.length === 0 && !W.doc.blocks.Bolt; W.redo(); out.redone = W.doc.entities.length === 4 && !!W.doc.blocks.Core;
    W.submit('PASTEBLOCK'); W.submit('100,100'); out.asBlock = W.doc.entities.length === 5 && !!W.doc.blocks.A$C1; return out;
  });
  check('pasted objects look as in their own drawing', r.same && r.layer === 'Steel', J(r)); check('blocks (also nested ones), layers, text and dimension styles come along, and nothing else', J(r.blocks) === J(['Bolt', 'Core', 'Same']) && r.layers.includes('Steel') && r.layers.includes('Inner') && r.mine === 9 && r.big === 1.3, J(r));
  check('records of the other file are not pointed at', !r.codes && !r.handle, J(r)); check('what the drawing has under the same name stays', r.kept === 'line', J(r)); check('Esc leaves nothing behind, Undo and Redo work', r.clean && r.during.includes('Bolt') && r.undone && r.redone && r.asBlock, J(r));

  /* ---------- keys that load the page again ---------- */
  await page.evaluate(() => { window.__same = 1; window.__k = []; window.addEventListener('keydown', (ev) => setTimeout(() => window.__k.push([ev.key, ev.defaultPrevented]))); if (document.querySelector('#palProps').hidden) WebCAD.submit('PROPERTIES'); });
  for (const where of ['field', 'command line', 'nothing']) {
    await page.evaluate((w) => { window.__k.length = 0; document.activeElement.blur(); if (w === 'field') { const i = document.createElement('input'); i.id = 'tstf'; document.body.appendChild(i); i.focus(); i.addEventListener('keydown', (ev) => ev.stopPropagation()); } if (w === 'command line') document.querySelector('#cmd').focus(); }, where);
    for (const k of ['F5', 'Control+F5', 'Shift+F5', 'Control+r', 'Control+Shift+R']) await page.keyboard.press(k); await page.waitForTimeout(60);
    r = await page.evaluate(() => ({ same: window.__same, k: window.__k.filter(([k]) => !/Control|Shift/.test(k)) })); check(`the reload keys do nothing (${where})`, r.same === 1 && (where === 'field' || (r.k.length === 5 && r.k.every((q) => q[1]))), J(r));
  }

  /* ---------- undo in a big drawing ---------- */
  r = await page.evaluate(() => {
    const W = WebCAD; W.newDrawing(); const pic = Array.from({ length: 6e6 }, (_, i) => String.fromCharCode(65 + (i * 7919 % 26))).join('');
    W.doc.entities = Array.from({ length: 60000 }, (_, i) => ({ id: i + 1, type: 'line', layer: '0', x1: i, y1: 0, x2: i, y2: 10.123456789 })); W.doc.entities.push({ id: 60001, type: 'image', x: 0, y: 0, w: 5, h: 5, rot: 0, layer: '0', src: 'data:image/png;base64,' + pic }); W.doc.nextId = 60002; const want = [], S = () => { const t = JSON.stringify(W.doc.entities); let h = 0; for (let i = 0; i < t.length; i += 997) h = (h * 31 + t.charCodeAt(i)) | 0; return h + ':' + t.length; };
    for (let k = 0; k < 30; k++) { want.push(S()); W.recordChange(() => { const e = W.doc.entities; if (k % 3 === 0) e[(k * 1999) % 60000].y2 += 1; else if (k % 3 === 1) { e.splice(k * 100, 3); e[50000].x1 = -k; } else e[e.length - 1].x++; }); }
    const end = S(); let ok = 0; for (let k = 29; k >= 0; k--) { W.undo(); if (S() === want[k]) ok++; } let re = 0; for (let k = 1; k < 30; k++) { W.redo(); if (S() === want[k]) re++; } W.redo(); return { ok, re, end: S() === end };
  });
  check('30 steps back and forward in a drawing of 60,000 objects and a picture of 6 MB', r.ok === 30 && r.re === 29 && r.end, J(r));

  /* ---------- DCCONVERT and incomplete constraints ---------- */
  r = await page.evaluate(() => {
    const W = WebCAD, P = (x, y) => ({ x, y }), one = (ents) => { W.newDrawing(); W.doc.entities = ents.map((e, i) => ({ id: i + 1, layer: '0', ...e })); W.doc.nextId = ents.length + 1; W.refreshAll(); W.api.markDirty(); W.submit('DCCONVERT'); W.submit('ALL'); W.submit(''); return { t: (W.doc.constraints || []).map((c) => c.type), dims: W.doc.entities.filter((e) => e.type === 'dim').length, params: (W.doc.params || []).map((p) => p.expr) }; };
    const L = { type: 'line', x1: 0, y1: 0, x2: 30, y2: 40 }, D = { type: 'dim', dimstyle: 'Standard' }, out = {};
    out.ali = one([L, { ...D, x1: 0, y1: 0, x2: 30, y2: 40, ox: 10, oy: 30 }]); W.submit('LINE'); W.submit('0,100'); W.submit('5,100'); W.submit(''); out.works = W.doc.entities.length;      // drawing goes on afterwards
    W.doc.params[0].expr = '100'; W.recordChange(() => { W.doc.entities[0].x2 += 0.5; }); const q = W.doc.entities[0]; out.len = Math.hypot(q.x2 - q.x1, q.y2 - q.y1);
    out.lin = one([L, { ...D, kind: 'lin', rot: 0, x1: 0, y1: 0, x2: 30, y2: 40, ox: 10, oy: 60 }, { ...D, kind: 'lin', rot: Math.PI / 2, x1: 0, y1: 0, x2: 30, y2: 40, ox: -10, oy: 20 }]); out.dia = one([{ type: 'circle', cx: 5, cy: 5, r: 7 }, { ...D, kind: 'dia', x1: 5, y1: 5, r: 7, ox: 20, oy: 20 }]);
    out.ang = one([{ type: 'line', x1: 0, y1: 0, x2: 10, y2: 0 }, { type: 'line', x1: 0, y1: 0, x2: 0, y2: 10 }, { ...D, kind: 'ang', vx: 0, vy: 0, x1: 10, y1: 0, x2: 0, y2: 10, ox: 5, oy: 5 }]); out.free = one([L, { ...D, x1: 1, y1: 200, x2: 30, y2: 240, ox: 10, oy: 230 }]);
    const j = JSON.parse(W.json()); j.constraints = [{ kind: 'dist', id: 1, value: 5 }]; W.loadText('old.json', JSON.stringify(j), 'old'); W.submit('LINE'); W.submit('0,0'); W.submit('5,5'); W.submit(''); out.old = { n: W.doc.entities.length, c: W.doc.constraints.length }; return out;
  });
  check('DCCONVERT: an aligned dimension holds its size, and drawing goes on', J(r.ali) === J({ t: ['dimAligned'], dims: 0, params: ['50'] }) && r.works === 2 && Math.abs(r.len - 100) < 1e-6, J(r));
  check('DCCONVERT: horizontal and vertical, diameter, angle', J(r.lin.t) === J(['dimHorizontal', 'dimVertical']) && J(r.lin.params) === J(['30', '40']) && J(r.dia) === J({ t: ['dimDiameter'], dims: 0, params: ['14'] }) && J(r.ang) === J({ t: ['dimAngular'], dims: 0, params: ['90'] }), J(r));
  check('DCCONVERT: a dimension that measures no object stays', r.free.dims === 1 && !r.free.t.length, J(r)); check('a drawing with an incomplete constraint of an older version can be edited', r.old.n === 3 && r.old.c === 0, J(r)); await page.close();

  /* ---------- backups of the desktop program ---------- */
  const shell = ({ ask, damaged, noWrite }) => {
    const doc = JSON.stringify({ app: 'WebCAD', version: 3, entities: [{ id: 1, type: 'line', layer: '0', x1: 0, y1: 0, x2: 5, y2: 5 }], nextId: 2 }), D = window.__D = { calls: [], asked: [], backups: {} };
    const H = { recover_list: () => [{ path: 'a', name: 'Part A' }, { path: 'b', name: 'Part B' }], recover_read: (a) => { if (damaged && a.path === 'b') throw 'cannot be read'; return doc; }, recover_discard: () => null, ask_user: (a) => { D.asked.push(a.message); return ask[D.asked.length - 1]; }, backup_write: (a) => { if (noWrite) throw 'disk full'; D.backups[a.name] = a.content; return null; }, licence_status: () => ({ active: true, state: 'active' }) };
    window.__TAURI__ = { core: { invoke: async (c, a) => { D.calls.push(c); if (!H[c]) throw 'not here: ' + c; return H[c](a || {}); } }, event: { listen: async () => () => {} } }; const si = window.setInterval; window.setInterval = (f, ms) => { if (ms === 60000) window.__backup = f; return si(f, ms); };
  };
  const desk = async (o) => { const p = await open(shell, o); await p.waitForFunction(() => window.__D.asked.length && window.__D.calls.includes('startup_file'), null, { timeout: 15000 }); const s = await p.evaluate(() => ({ asked: window.__D.asked.length, gone: window.__D.calls.includes('recover_discard'), before: window.__D.calls.indexOf('recover_discard') > window.__D.calls.lastIndexOf('backup_write'), backups: Object.keys(window.__D.backups) })); return [p, s]; };
  let [p, s] = await desk({ ask: [true] }); check('after a crash: both drawings are opened and backed up again before the old backups go', s.gone && s.before && s.backups.length === 2, J(s));
  r = await p.evaluate(async () => { const W = WebCAD; W.submit('LINE'); W.submit('0,0'); W.submit('7,7'); await window.__backup(); const all = Object.values(window.__D.backups).map((t) => JSON.parse(t)); const busy = W.busy; W.cancelCommand(); return { busy, n: all.map((d) => d.entities.length), app: all.map((d) => d.app) }; }); check('a backup is written while a command runs, with the finished steps', r.busy && r.n.includes(2) && r.app.every((a) => a === 'WebCAD'), J(r)); await p.close();
  [[p, s]] = [await desk({ ask: [false, false] })]; check('Cancel keeps the backups', !s.gone && s.asked === 2, J(s)); await p.close();
  [[p, s]] = [await desk({ ask: [false, true] })]; check('they are deleted only after a second question', s.gone && s.asked === 2, J(s)); await p.close();
  [[p, s]] = [await desk({ ask: [true], damaged: true })]; check('one that cannot be read keeps its backup', !s.gone, J(s)); await p.close();
  [[p, s]] = [await desk({ ask: [true], noWrite: true })]; check('no new backup possible: the old ones stay', !s.gone, J(s)); await p.close();
  await b.close(); console.log(fails ? `${fails} failed` : 'work-kept: all checks passed'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
