// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Basic electrical, mechanical and civil commands (js/cadora-disciplines.js):
   geometry helpers, every command driven through a stand-in command API, and a DXF round trip.
   Run with: node webcad/tests/disciplines.test.js */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

global.window = global;
global.Commands = { defs: {}, aliases: {} };
for (const rel of ['geometry.js', 'mtext.js', 'entities.js', 'io.js', 'dxf2000.js', 'dxfproxy.js', 'cadora-disciplines.js']) {
  const full = path.join(__dirname, '..', 'js', rel);
  vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: full });
}
const D = CadoraDisciplines;
let pass = 0;
const ok = (c, m) => { assert.ok(c, m); pass++; };
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;
const P = (x, y) => ({ x, y });

/* ---------------- registration ---------------- */
const NAMES = ['LADDER', 'ESYM', 'WIRE', 'WIRENUM', 'GEAR', 'SHAFT', 'SURFSYM', 'WELDSYM', 'BALLOON', 'GRIDLINES', 'LEVELMARK', 'SLOPELABEL', 'COORDLABEL', 'NORTHARROW', 'SCALEBAR', 'CHAINAGE'];
ok(NAMES.every((n) => typeof Commands.defs[n][0] === 'function' && Commands.defs[n][1]), 'all 16 commands are registered with a description');

/* ---------------- helpers ---------------- */
ok(JSON.stringify(D.spacings('3@6000, 4500')) === '[6000,6000,6000,4500]' && D.spacings('6000,abc') === null, 'grid spacings: count@spacing and lists');
ok(D.gridLetter(0) === 'A' && D.gridLetter(8) === 'J' && D.gridLetter(23) === 'Z' && D.gridLetter(24) === 'AA', 'grid letters skip I and O');
ok(D.chainageText(0) === '0+000' && D.chainageText(1020) === '1+020' && D.chainageText(12.5) === '0+012.5' && D.chainageText(2000) === '2+000', 'chainage text km+m');
ok(near(D.readable(Math.PI), 0) && near(D.readable(Math.PI / 2), Math.PI / 2) && near(D.readable(-Math.PI / 2), Math.PI / 2), 'text angles read left to right');
{
  const g = D.grade(P(0, 0), P(100, 0), 10, 8);
  ok(near(g.pct, -2) && near(g.ratio, 50) && g.down && D.gradeText(g) === '2.00% (1:50)', 'grade 10 -> 8 over 100 is 2% (1:50) downhill');
  ok(D.gradeText(D.grade(P(0, 0), P(10, 0), 5, 5)) === '0.00% (level)' && D.grade(P(1, 1), P(1, 1), 0, 1) === null, 'level ground and coincident points');
}
{
  const st = D.stations([P(0, 0), P(30, 0), P(30, 30)], 20, 0);
  ok(st.map((s) => s.ch).join() === '0,20,40,60' && near(st[2].p.x, 30) && near(st[2].p.y, 10) && near(st[2].ang, Math.PI / 2), 'stations every 20 along an L-shaped polyline');
}
{
  const m = 2, z = 20, g = D.gearOutline(m, z, 20, P(0, 0));
  const rs = g.pts.map((p) => Math.hypot(p.x, p.y));
  ok(near(g.rp, 20) && near(g.ra, 22) && near(g.rf, 17.5), 'gear radii: pitch m·z/2, outside +m, root -1.25m');
  ok(Math.max(...rs) <= g.ra + 1e-9 && Math.min(...rs) >= g.rf - 1e-9, 'gear outline stays between root and outside circle');
  let teeth = 0;
  for (let k = 0; k < z; k++) { const ca = 2 * Math.PI * k / z; if (g.pts.some((p) => near(Math.hypot(p.x, p.y), g.ra, 1e-6) && Math.abs(Math.atan2(Math.sin(Math.atan2(p.y, p.x) - ca), Math.cos(Math.atan2(p.y, p.x) - ca))) < Math.PI / z / 2)) teeth++; }
  ok(teeth === z, 'one tooth tip at every tooth position');
  // tooth thickness on the pitch circle is half the circular pitch (π·m/2)
  const flank = (sgn) => { let best = null; for (const p of g.pts) { const a = Math.atan2(p.y, p.x); if (Math.abs(a) < Math.PI / z && Math.sign(a) === sgn) { const r = Math.hypot(p.x, p.y); if (!best || Math.abs(r - g.rp) < Math.abs(best.r - g.rp)) best = { r, a }; } } return best; };
  const L = flank(1), R = flank(-1);
  ok(near((L.a - R.a) * g.rp, Math.PI * m / 2, 0.15), 'tooth thickness at the pitch circle ≈ π·m/2');
}
{
  const segs = D.parseShaft('20x30 25x40 20X30');
  ok(segs && segs.length === 3 && segs[1].d === 25 && D.parseShaft('20x') === null, 'shaft steps parsed');
  const g = D.shaftGeometry(segs, P(0, 0));
  ok(near(g.length, 100) && g.shoulders.length === 2 && near(g.shoulders[0][1].y - g.shoulders[0][0].y, 20), 'shaft length and shoulder lines');
  ok(near(Math.max(...g.outline.map((p) => p.y)), 12.5) && near(Math.min(...g.outline.map((p) => p.y)), -12.5), 'shaft outline is symmetric about its axis');
}
{
  const g = D.gridGeometry(P(0, 0), [6000, 6000, 6000], [5000, 5000], 1000);
  ok(g.X.length === 4 && g.Y.length === 3 && g.lines.length === 7 && g.bubbles.length === 14, 'grid 4 × 3 with bubbles at both ends');
  ok(g.bubbles.some((b) => b.t === 'C') && g.bubbles.some((b) => b.t === '4'), 'grid labels 1–4 and A–C');
}

/* ---------------- commands through a stand-in API ---------------- */
function makeApi() {
  const doc = { entities: [], layers: [{ name: '0', color: 7, visible: true, locked: false, lt: 'CONTINUOUS', lw: 0.25 }], blocks: {}, nextId: 1 };
  const logs = [];
  const api = {
    S: { textHeight: 2.5 }, preview: null, doc, logs,
    add: (e) => { const t = { ...e, id: doc.nextId++ }; if (!t.layer) t.layer = '0'; doc.entities.push(t); return t; },
    replace: (id, e) => { const i = doc.entities.findIndex((x) => x.id === id); doc.entities[i] = { ...e, id }; },
    get: (id) => JSON.parse(JSON.stringify(doc.entities.find((x) => x.id === id) || null)),
    allEntities: () => doc.entities, allLayers: () => doc.layers, layerExists: (n) => doc.layers.some((l) => l.name === n),
    blocks: () => doc.blocks, defineBlock: (n, d) => { doc.blocks[n] = d; }, log: (s) => logs.push(s),
  };
  return api;
}
function run(api, name, answers) {
  const gen = Commands.defs[name][0](api);
  let r = gen.next(), i = 0;
  while (!r.done) {
    if (typeof api.preview === 'function') api.preview(P(1, 1)).forEach((e) => Ent.prims(e));   // previews must draw
    assert.ok(i < answers.length, `${name}: unexpected prompt "${r.value.prompt}"`);
    r = gen.next(answers[i++]);
  }
  assert.strictEqual(i, answers.length, `${name}: ${answers.length - i} answers left over`);
  return api.doc.entities;
}
const api = makeApi();
Ent.setBlockSource(() => api.doc.blocks);
const count = (pred) => api.doc.entities.filter(pred).length;
const K = (o) => ({ option: o });

run(api, 'LADDER', [P(0, 200), 3, 10, 100]);
ok(count((e) => e.layer === 'E-LADDER' && e.type === 'line') === 2 && count((e) => e.layer === 'E-WIRE') === 3 && count((e) => e.type === 'text' && e.text === '3') === 1, 'LADDER: 2 rails, 3 rungs, rung numbers');

run(api, 'ESYM', [K('COIL'), '', 1, P(50, 190), 0]);
run(api, 'ESYM', [K('NO'), '', 1, P(20, 190), 0]);
run(api, 'ESYM', [K('MOTOR'), 'm1', 2, P(80, 180), 90]);
const ins = api.doc.entities.filter((e) => e.type === 'insert' && /^ESYM_/.test(e.name));
ok(ins.length === 3 && ins[0].attribs.TAG === 'K1' && ins[1].attribs.TAG === 'K2' && ins[2].attribs.TAG === 'M1' && near(ins[2].rot, Math.PI / 2) && ins[2].sx === 2, 'ESYM: tags K1, K2 (next free), typed M1; scale and rotation');
ok(api.doc.blocks.ESYM_COIL && api.doc.blocks.ESYM_COIL.ents.some((e) => e.type === 'attdef' && e.tag === 'TAG'), 'ESYM: symbol block with a TAG attribute');
ok(D.SYMBOLS && Object.keys(D.SYMBOLS).every((k) => D.symbolBlock(k).ents.length >= 2), 'every symbol has artwork');

run(api, 'WIRE', [P(0, 100), P(40, 100), P(40, 80), null, '']);
run(api, 'WIRE', [P(0, 150), P(60, 150), null, '']);
let wn = api.doc.entities.filter((e) => e.layer === 'E-WIRENO');
ok(wn.map((e) => e.text).join() === 'W1,W2' && near(wn[0].x, 20) && wn[0].y > 100, 'WIRE: numbers W1, W2 on the longest segment');
run(api, 'WIRENUM', [K('Yes')]);
wn = api.doc.entities.filter((e) => e.layer === 'E-WIRENO');
ok(wn.find((e) => e.y > 140).text === 'W1' && wn.find((e) => e.y < 140).text === 'W2', 'WIRENUM: renumbered top to bottom');

run(api, 'GEAR', [null, 2, 20, 20, P(300, 0), 10]);
ok(count((e) => e.type === 'pline' && e.closed && e.layer === 'M-PART' && e.pts.length > 200) === 1 && count((e) => e.type === 'circle' && near(e.r, 20) && e.layer === 'M-CENTER') === 1 && count((e) => e.type === 'circle' && near(e.r, 5)) === 1, 'GEAR: outline, pitch circle, bore');
run(api, 'SHAFT', ['20x30 25x40 20x30', P(400, 0)]);
ok(count((e) => e.type === 'line' && e.layer === 'M-CENTER' && e.x1 < 400 && e.x2 > 500) === 1, 'SHAFT: outline and centre line');
run(api, 'SURFSYM', [K('NoRemoval'), '', P(500, 0)]);
ok(count((e) => e.type === 'text' && e.text === 'Ra 3.2') === 1 && count((e) => e.type === 'circle' && e.layer === 'M-SYMB') === 1, 'SURFSYM: default Ra 3.2, circle for no material removal');
run(api, 'WELDSYM', [K('Fillet'), K('Both'), 'a5', K('Yes'), P(600, 0), P(610, 10)]);
ok(count((e) => e.type === 'leader' && e.layer === 'M-SYMB') === 1 && count((e) => e.type === 'text' && e.text === 'a5') === 2, 'WELDSYM: arrow, both-side fillet with size');
run(api, 'BALLOON', [P(700, 0), P(720, 20), '']);
run(api, 'BALLOON', [P(700, 5), P(730, 20), '']);
ok(api.doc.entities.filter((e) => e.name === 'BALLOON').map((e) => e.attribs.NO).join() === '1,2', 'BALLOON: numbered 1, 2');

run(api, 'GRIDLINES', [P(0, -1000), '2@6000', '5000', 1000]);
ok(count((e) => e.layer === 'C-GRID') === 5 && count((e) => e.type === 'circle' && e.layer === 'C-GRIDTAG') === 10, 'GRIDLINES: 3 + 2 lines, 10 bubbles');
run(api, 'LEVELMARK', [P(0, 12.5), '']);
ok(count((e) => e.type === 'text' && e.text === '+12.500') === 1, 'LEVELMARK: default level from the point');
run(api, 'SLOPELABEL', [P(0, 0), 10, P(100, 0), 8]);
ok(count((e) => e.type === 'text' && e.text === '2.00% (1:50)') === 1, 'SLOPELABEL: 2.00% (1:50)');
run(api, 'COORDLABEL', [P(1234.5, 678.25), P(1250, 690)]);
ok(api.doc.entities.some((e) => e.type === 'leader' && e.text === 'E 1234.500\nN 678.250'), 'COORDLABEL: easting and northing');
run(api, 'NORTHARROW', [P(0, 0), 20, 90]);
ok(count((e) => e.type === 'text' && e.text === 'N') === 1 && count((e) => e.type === 'hatch' && e.layer === 'C-ANNO') === 1, 'NORTHARROW: arrow, half filled, N');
run(api, 'SCALEBAR', [P(0, -50), 10, 4, 'm']);
ok(count((e) => e.type === 'text' && e.text === '40 m') === 1 && count((e) => e.type === 'hatch' && e.layer === 'C-ANNO') === 3, 'SCALEBAR: 4 divisions, 2 filled, labels');
const al = api.add({ type: 'pline', layer: '0', pts: [P(0, 0), P(30, 0), P(30, 30)] });
run(api, 'CHAINAGE', [{ id: al.id }, 20, 1000]);
ok(['1+000', '1+020', '1+040', '1+060'].every((t) => count((e) => e.type === 'text' && e.text === t) === 1), 'CHAINAGE: 1+000 to 1+060');

ok(['E-LADDER', 'E-WIRE', 'E-WIRENO', 'E-SYMB', 'M-PART', 'M-CENTER', 'M-SYMB', 'C-GRID', 'C-GRIDTAG', 'C-ANNO'].every((n) => api.layerExists(n)) && api.doc.layers.find((l) => l.name === 'C-GRID').lt === 'CENTER', 'discipline layers created (grid and centre lines dashed)');

/* everything draws, and survives a DXF save and reopen */
for (const e of api.doc.entities) assert.ok(Array.isArray(Ent.prims(e)), 'prims for ' + e.type);
pass++;
const doc = { layers: api.doc.layers, entities: api.doc.entities, blocks: api.doc.blocks, nextId: api.doc.nextId, currentLayer: '0', layouts: [{ name: 'Layout1', ents: [] }] };
const back = IO.fromDXF(IO.toDXF2000(doc));
const tally = (list) => list.reduce((m, e) => { m[e.type] = (m[e.type] || 0) + 1; return m; }, {});
const a = tally(api.doc.entities), b = tally(back.entities);
ok(['line', 'pline', 'circle', 'text', 'insert', 'hatch', 'leader'].every((t) => a[t] === b[t]), `DXF round trip keeps every object (${JSON.stringify(b)})`);
ok(back.entities.filter((e) => e.type === 'insert' && /^ESYM_/.test(e.name)).map((e) => e.attribs.TAG).sort().join() === 'K1,K2,M1' && back.blocks.BALLOON, 'device tags and balloon block survive');
console.log(`disciplines: ${pass} checks passed`);
