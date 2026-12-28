// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* One drawing with every kind of object, every state of a layer, names and texts in other scripts, a long paragraph, a 3D solid with holes and
 * a large picture: through undo, and three times through a save and an opening in every format that Cadora writes. Nothing may change.
 * Run with: node webcad/tests/browser/save-everything.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x && !ok ? '  ' + x : '')); if (!ok) fails++; };

const inPage = () => {
  const P = (x, y) => ({ x, y }), W = WebCAD;
  window.LONG = Array.from({ length: 60 }, (_, i) => `word${i}`.padEnd(5 + (i % 7), 'x')).join(' ') + ' తెలుగు Ø20 ±0.1 45° ⌀ ≤ ≥ 😀 ^J {a}  two  spaces ';
  window.make = () => {
    W.cancelCommand(); W.api.switchToModel(); W.selection.clear(); const d = W.doc; for (const k of ['dxfRaw', 'dxfMeta', 'constraints']) delete d[k];
    const L = (name, o) => ({ ...W.api.newLayer ? {} : {}, name, color: 3, visible: true, frozen: false, locked: false, plot: true, transp: 0, desc: '', lt: 'CONTINUOUS', lw: 0.25, ...o });
    d.layers = [L('0', { color: 7 }), L('Off', { visible: false }), L('Frozen', { visible: false, frozen: true, color: 4 }), L('Locked', { locked: true, color: 5 }), L('No plot', { plot: false, color: 6 }), L('Glass', { transp: 40, desc: 'పారదర్శక layer Ø' }), L('పొర Ø25 😀', { color: 1, lw: 0.5, lt: 'DASHED' })]; d.currentLayer = '0';
    d.textStyles = { Standard: { font: 'Arial', height: 0, width: 1 }, 'శైలి': { font: 'Times New Roman', height: 0, width: 0.8 } };
    const std = { ...Object.values(d.dimStyles)[0], arrow: 'closed' };
    d.dimStyles = { Standard: { ...std }, 'కొలత': { ...std, prefix: 'Ø ', suffix: ' ±', dec: 3, zsup: '', arrow: 'dot', arrow2: 'open', clrD: '#123456', gap: null, tolMode: 'symmetric', tolUpper: 0.1, tolLower: 0 }, Basic: { ...std, tolMode: 'basic', arcSym: 'none', tstyle: 'శైలి' } };
    d.blocks = {
      'భాగం': { base: P(1, 2), ents: [{ type: 'circle', cx: 0, cy: 0, r: 4, layer: '0' }, { type: 'line', x1: -6, y1: 0, x2: 6, y2: 0, layer: '0' }, { type: 'attdef', layer: '0', x: 5, y: 5, h: 2, rot: 0, tag: 'T1', prompt: 'పేరు', def: 'A', align: 'left', style: 'Standard' }] },
      B2: { base: P(7, 8), ents: [{ type: 'line', x1: 0, y1: 0, x2: 10, y2: 0, layer: '0' }, { type: 'insert', name: 'భాగం', x: 5, y: 5, sx: 0.5, sy: 0.5, rot: 0.4, layer: '0', attribs: { T1: 'in' } }] },
    };
    const E = [], add = (o) => E.push({ layer: '0', ...o }), D = { type: 'dim', dimstyle: 'కొలత' };
    add({ type: 'line', x1: 0, y1: 0, x2: 100, y2: 0, trueColor: 0x12ab34, color: 3, lw: 0.5, lt: 'DASHED', ltScale: 2 }); add({ type: 'line', x1: 0, y1: 5, x2: 10, y2: 5, _hidden: true, layer: 'Off' }); add({ type: 'circle', cx: 150, cy: 0, r: 20, layer: 'పొర Ø25 😀' }); add({ type: 'arc', cx: 200, cy: 0, r: 15, a1: 5, a2: 1, layer: 'Frozen' });
    add({ type: 'ellipse', cx: 300, cy: 0, ra: 30, rb: 12, rot: 0.5, layer: 'Glass' }); add({ type: 'ellipse', cx: 300, cy: 60, ra: 10, rb: 25, rot: 0 }); add({ type: 'ellipse', cx: 300, cy: 120, ra: 20, rb: 8, rot: 0.2, a1: 0.5, a2: 2.5 });
    add({ type: 'pline', pts: [P(0, 50), P(40, 50), P(40, 80), P(0, 80)], bulges: [0, 0.4, 0, 0], closed: true, layer: 'Locked' }); add({ type: 'pline', pts: [P(60, 50), P(90, 50), P(90, 80)], closed: false, layer: 'No plot' });
    add({ type: 'spline', pts: [P(160, 50), P(170, 80), P(185, 55), P(200, 75)], closed: false }); add({ type: 'spline', pts: [P(160, 150), P(170, 180), P(185, 155), P(200, 145)], closed: true });
    add({ type: 'text', x: 0, y: 100, h: 5, rot: 0.3, text: '  తెలుగు Ø20 ±0.1 45° ^ {x} ', align: 'left', style: 'శైలి' }); add({ type: 'text', x: 0, y: 115, h: 5, rot: 0, text: 'bold', align: 'right', style: 'Standard', bold: true, italic: true, wf: 0.7 }); add({ type: 'text', x: 0, y: 125, h: 2, rot: 0, text: window.LONG, align: 'left', style: 'Standard' });
    add({ type: 'mtext', x: 50, y: 210, h: 3, w: 90, rot: 0, text: window.LONG + '\n' + window.LONG, align: 'left', style: 'Standard', bold: true }); add({ type: 'mtext', x: 50, y: 110, h: 3, w: 40, rot: 0, text: 'మధ్య\ntwo', align: 'center', style: 'శైలి', italic: true });
    add({ type: 'insert', name: 'భాగం', x: 120, y: 105, sx: -1, sy: 1, rot: 0.2, attribs: { T1: 'విలువ Ø' } }); add({ type: 'insert', name: 'B2', x: 140, y: 125, sx: 2, sy: 2, rot: 0 }); add({ type: 'insert', name: 'B2', x: 500, y: 0, sx: 2, sy: 1, rot: 0.3, arr: { kind: 'rect', cols: 4, rows: 3, dx: 20, dy: 30, mi: true } });
    add({ type: 'leader', pts: [P(150, 100), P(160, 110), P(170, 110)], text: 'గమనిక Ø5 ±0.2 45°', h: 2.5, arrow: 'open' }); add({ type: 'table', x: 50, y: 150, rows: [5, 5], cols: [20, 20], cells: [['A Ø', 'బి'], ['±1', '2°']], th: 2, style: 'Standard' });
    add({ type: 'hatch', pattern: 'ANSI31', scale: 2.5, angle: 0.5, loops: [[P(0, 130), P(30, 130), P(30, 150), P(0, 150)]] }); add({ type: 'hatch', pattern: 'SOLID', loops: [[P(0, 160), P(30, 160), P(30, 180), P(0, 180)], [P(5, 165), P(15, 165), P(15, 175), P(5, 175)]], grad: { type: 'linear', c1: '#1e64c8', c2: '#ffffff', angle: 0.5 } });
    add({ type: 'gdtol', x: 110, y: 140, h: 3, rot: 0, sym: 'Position', tol: 0.1, dia: true, datums: ['A', 'B'], style: 'Standard' }); add({ type: 'gdtol', x: 110, y: 160, h: 7, rot: 0, rows: [['⌖', 'Ø0.1Ⓜ', '', 'A', 'B', ''], ['∥', '0.02', '', 'A', '', '']], dimstyle: 'Standard' }); add({ type: 'datum', x: 150, y: 140, h: 3, tag: 'A', style: 'Standard' });
    add({ ...D, kind: 'lin', x1: 0, y1: 0, x2: 100.12345, y2: 0, ox: 50, oy: -30, rot: 0 }); add({ ...D, x1: 0, y1: 0, x2: 60, y2: 20, ox: 20, oy: 30, asz: 6, arrow: 'oblique', exo: 3, exe: 4, h: 5, tad: 'centered', scale: 1.5, tstyle: 'శైలి', jog: true, text: '4x <> తె' }); add({ ...D, kind: 'rad', x1: 150, y1: 0, r: 20, ox: 165, oy: 25 }); add({ ...D, kind: 'dia', x1: 350, y1: 200, r: 20, ox: 365, oy: 225, tolMode: 'deviation', tolUpper: 0.2, tolLower: 0.1 }); add({ ...D, kind: 'ang', vx: 200, vy: 100, x1: 220, y1: 100, x2: 200, y2: 120, ox: 215, oy: 112, dimstyle: 'Basic' }); add({ ...D, kind: 'ord', axis: 'y', x1: 10, y1: 20, bx: 3, by: 4, ox: 30, oy: 25 }); add({ ...D, kind: 'arcl', cx: 400, cy: 0, r: 20, a1: 0, a2: 1.5, ox: 430, oy: 20, dimstyle: 'Basic' });
    add({ type: 'point', x: 230, y: 0 }); add({ type: 'xline', x: 0, y: 180, dx: 1, dy: 0 }); add({ type: 'ray', x: 0, y: 190, dx: 0.8, dy: 0.6 }); add({ type: 'wipeout', pts: [P(200, 130), P(220, 130), P(220, 145)] }); add({ type: 'region', loops: [[P(230, 50), P(250, 50), P(250, 70), P(230, 70)], [P(235, 55), P(240, 55), P(240, 60)]] });
    add({ type: 'poly3d', pts: [{ x: 230, y: 90, z: 0 }, { x: 250, y: 90, z: 10 }, { x: 250, y: 110, z: 20 }], closed: true }); add({ type: 'solid2d', pts: [P(230, 130), P(250, 130), P(250, 145), P(230, 145)] }); add({ type: 'solid2d', pts: [P(230, 150), P(250, 150), P(250, 165)] }); add({ type: 'trace2d', pts: [P(260, 130), P(280, 130), P(280, 133), P(260, 133)] }); add({ type: 'helix', cx: 0, cy: -100, z: 0, r1: 10, r2: 10, h: 30, turns: 4, ccw: true, a0: 0 });
    const cv = document.createElement('canvas'); cv.width = 320; cv.height = 200; const c = cv.getContext('2d'), im = c.createImageData(320, 200); let s = 7; for (let i = 0; i < im.data.length; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; im.data[i] = i % 4 === 3 ? 255 : (s >> 16) & 255; } c.putImageData(im, 0, 0);
    add({ type: 'image', x: 0, y: 300, w: 32, h: 20, rot: 0.4, src: cv.toDataURL('image/png'), fade: 20 });
    let body = Kernel.prim.box(0, -200, 0, 80, 40, 20); for (let i = 0; i < 5; i++) body = Kernel.boolean('subtract', body, Kernel.prim.cylinder(10 + 15 * i, -180, -1, 4, 30)); add(Kernel.toEnt(body, 'ప్లేట్'));
    d.entities = E.map((e, i) => ({ id: i + 1, ...e })); d.nextId = E.length + 1; W.api.markDirty(); W.refreshAll();
  };
  const R = (v) => (typeof v === 'number' ? (Math.abs(v) < 1e-4 ? 0 : +v.toFixed(3)) : Array.isArray(v) ? v.map(R) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => [k, /^(a1|a2|rot)$/.test(k) ? +(((v[k] % 6.283185307) + 6.283185307 + 1e-4) % 6.283185307).toFixed(2) : R(v[k])])) : v);
  /* what is on the screen and what the palettes show, kind by kind */
  window.state = () => {
    const d = W.doc, o = {}, put = (k, v) => { (o[k] = o[k] || []).push(typeof v === 'string' ? v : JSON.stringify(R(v))); };
    for (const e of d.entities) {
      const { layer, color, trueColor, lt, ltScale, lw, bold, italic, _hidden, text, dimstyle, arrow, asz, attribs, style, closed, name } = e;
      put(e.type + (e.kind ? ' ' + e.kind : '') + (e.rows && e.type === 'gdtol' ? ' rows' : ''), [e.type === 'solid' ? +e.vol || +Solid3D.volume?.(e) || (e.brep || '').length : Ent.prims(e).map((q) => JSON.stringify(R(q))).sort(), { layer, color, trueColor, lt, ltScale, lw, bold: bold || undefined, italic: italic || undefined, _hidden, text: text ? text.replace(/\n/g, '\\P') : undefined, dimstyle, arrow, asz, attribs, style, closed: closed || undefined, name: e.type === 'insert' || e.type === 'solid' ? name : undefined, src: e.src && e.src.length + e.src.slice(-60) }]);
    }
    for (const l of d.layers) put('layer ' + l.name, { color: l.color, visible: l.visible, frozen: !!l.frozen, locked: !!l.locked, plot: l.plot !== false, transp: l.transp || 0, desc: l.desc || '', lt: l.lt, lw: l.lw });
    for (const [n, s] of Object.entries(d.textStyles)) put('text style ' + n, { font: s.font, width: s.width });
    for (const [n, s] of Object.entries(d.dimStyles)) if (/^(Standard|Basic|కొలత)$/.test(n)) { const x = { ...s, ...Ent.dimExtra(s) }; delete x._codes; delete x.arrow1; for (const k of ['arrow2', 'tmove', 'anno', 'tmove0']) if (!x[k]) delete x[k]; put('dimension style ' + n, x); }
    put('blocks', Object.keys(d.blocks).sort()); return o;
  };
  window.differs = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])).map((k) => { const x = JSON.stringify(a[k] || null), y = JSON.stringify(b[k] || null); let i = 0; while (x[i] === y[i] && i < x.length) i++; return `${k}: …${x.slice(Math.max(0, i - 40), i + 60)} -> …${y.slice(Math.max(0, i - 40), i + 60)}`; });
  window.throughFile = async (type, ver) => {
    if (type === 'json') return W.loadText('b.json', W.json(), 'b');
    const dxf = IO.toDXF2000(W.doc, ver); let t = dxf; if (type === 'dwg') t = await DWG.toDXF(await DWG.fromDXF(dxf, ver)); else if (ver !== '2000') t = await DWG.dxfAs(dxf, ver);
    if (type === 'dxf' && (ver === '2000' || ver === 'AC1015' || ver === 'AC1018') && /[^\x00-\x7f]/.test(t)) throw new Error('letters beyond ASCII in the file'); W.loadText('b.dxf', t, 'b');
  };
};

(async () => {
  const b = await chromium.launch();
  const open = async () => {
    const page = await b.newPage({ viewport: { width: 1200, height: 800 } }); page.on('pageerror', (e) => check('no page errors', false, e.message));
    await page.route('https://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404 }); });
    await page.goto('https://webcad.test/index.html'); await page.waitForFunction(() => window.Kernel && Kernel.ok(), null, { timeout: 60000 }); await page.evaluate(inPage); return page;
  };
  const only = process.argv[2], all = [['json', ''], ['dxf', '2000'], ...['AC1018', 'AC1021', 'AC1024', 'AC1027', 'AC1032'].map((v) => ['dxf', v]), ...['AC1015', 'AC1018', 'AC1021', 'AC1024', 'AC1027', 'AC1032'].map((v) => ['dwg', v])].filter((f) => !only || f.join(' ').includes(only));
  const lane = async (list) => {
    const page = await open();
    for (const [type, ver] of list) {
      const r = await page.evaluate(async ([type, ver]) => { try { make(); const a = state(), kinds = WebCAD.doc.entities.length; const out = []; for (let k = 1; k <= 3; k++) { await throughFile(type, ver); const d = differs(a, state()); if (d.length) { out.push(`save ${k}: ${d.slice(0, 5).join(' | ')} (${d.length} kinds)`); break; } } return { out, kinds }; } catch (e) { return { out: [String(e.stack).slice(0, 400)] }; } }, [type, ver]);
      check(`${type} ${ver}: ${r.kinds} objects are the same after three saves`, !r.out.length, r.out.join('\n     '));
    }
    await page.close();
  };
  const undo = async () => {
    const page = await open();
    const r = await page.evaluate(() => { make(); WebCAD.submit('POINT'); WebCAD.submit('1,1'); WebCAD.cancelCommand(); const a = state(); for (let k = 0; k < 3; k++) { WebCAD.submit('LINE'); WebCAD.submit('0,0'); WebCAD.submit(`5,${k}`); WebCAD.submit(''); } for (let k = 0; k < 3; k++) WebCAD.undo(); return differs(a, state()); });
    check('undo brings back every kind of object as it was', !r.length, r.join('\n     '));
    const r12 = await page.evaluate(() => { make(); const t = IO.toDXF(WebCAD.doc), ascii = !/[^\x00-\x7f]/.test(t); WebCAD.loadText('b.dxf', t, 'b'); const d = WebCAD.doc, L = (n) => d.layers.find((l) => l.name === n) || {}; return { ascii, off: L('Off').visible === false && !L('Off').frozen, frozen: L('Frozen').frozen === true, name: !!L('పొర Ø25 😀').name, arr: d.entities.filter((e) => e.arr && e.arr.cols === 4 && e.arr.rows === 3).length, quads: d.entities.filter((e) => e.type === 'solid2d').length, text: d.entities.some((e) => e.type === 'text' && e.text === '  తెలుగు Ø20 ±0.1 45° ^ {x} ') }; });
    check('DXF R12: plain letters, layer states, names, repeated references, filled quads and texts', r12.ascii && r12.off && r12.frozen && r12.name && r12.arr === 1 && r12.quads >= 2 && r12.text, JSON.stringify(r12));
    await page.close();
  };
  await Promise.all([lane(all.filter((_, i) => i % 2 === 0)), (async () => { if (!only) await undo(); await lane(all.filter((_, i) => i % 2 === 1)); })()]);
  await b.close(); console.log(fails ? `${fails} failed` : 'save-everything: all checks passed'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
