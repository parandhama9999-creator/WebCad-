// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
/* WebCAD — JOIN command and PLINE arc/close regression tests.
 * JOIN must merge mixed line/arc chains into closed polylines with bulges,
 * use a 1e-6 mm endpoint tolerance, collapse collinear lines, and report a
 * clear message when entities do not share endpoints.
 * Run: node webcad/tests/join.test.js */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

global.window = global;
const ROOT = path.join(__dirname, '..');
for (const rel of ['geometry.js', 'entities.js', 'commands.js']) {
  const full = path.join(ROOT, 'js', rel);
  vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: full });
}
const G = vm.runInThisContext('G');
const Ent = vm.runInThisContext('Ent');
const Commands = vm.runInThisContext('Commands');
const JOIN = Commands.defs.JOIN[0];
const PLINE = Commands.defs.PLINE[0];

const TOL = 1e-6;
const P = (x, y) => ({ x, y });

let pass = 0, fail = 0;
const failedNames = [];
function ok(name, cond, extra) {
  if (cond) { pass++; }
  else { fail++; failedNames.push(name); console.log(`FAIL ${name}${extra ? ' — ' + extra : ''}`); }
}
const approx = (a, b, tol = 0.01) => Math.abs(a - b) <= tol;

/* ---- Mock WebCAD API ---- */
function makeApi() {
  const ents = [];
  let nextId = 1;
  const logs = [];
  const api = {
    S: { dimStyle: 'Standard', textStyle: 'Standard', textHeight: 2.5 },
    get: (id) => ents.find((e) => e.id === id),
    add: (e) => { const ent = Object.assign({ id: 'e' + (nextId++) }, e); ents.push(ent); return ent.id; },
    remove: (id) => { const i = ents.findIndex((e) => e.id === id); if (i >= 0) ents.splice(i, 1); },
    allEntities: () => ents.map((e) => Object.assign({}, e)),
    editable: () => true,
    log: (m) => logs.push(String(m)),
    preview: null,
  };
  return { api, ents, logs: () => logs.join('\n') };
}

/* Drive a command generator: `answers` are the responses to each yield in order. */
function runCmd(gen, answers) {
  let r = gen.next();
  let i = 0;
  while (!r.done) {
    if (i >= answers.length) throw new Error('command asked for more input than the test provides');
    r = gen.next(answers[i++]);
  }
  return r.value;
}

const areaOf = (e) => {
  const poly = Ent.closedPolygon(e) || (e.pts || []).map((p) => P(p.x, p.y));
  let a = 0;
  for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length]; a += p.x * q.y - q.x * p.y; }
  return Math.abs(a) / 2;
};

/* ---- A. slot 100x20 from 2 lines + 2 arcs -> 1 closed pline, bulges [0,1,0,1] ---- */
{
  const ctx = makeApi();
  /* Slot 100 x 20: straight edges from -40..40, semicircle caps of r=10 centred at ±40. */
  const l1 = ctx.api.add({ type: 'line', x1: -40, y1: -10, x2: 40, y2: -10, layer: '0' });
  const a1 = ctx.api.add({ type: 'arc', cx: 40, cy: 0, r: 10, a1: -Math.PI / 2, a2: Math.PI / 2, layer: '0' });
  const l2 = ctx.api.add({ type: 'line', x1: 40, y1: 10, x2: -40, y2: 10, layer: '0' });
  const a2 = ctx.api.add({ type: 'arc', cx: -40, cy: 0, r: 10, a1: Math.PI / 2, a2: 3 * Math.PI / 2, layer: '0' });

  runCmd(JOIN(ctx.api), [[l1, a1, l2, a2]]);

  const all = ctx.api.allEntities();
  ok('slot: one entity remains', all.length === 1, `got ${all.length}`);
  if (all.length === 1) {
    const e = all[0];
    ok('slot: result is a closed pline', e.type === 'pline' && e.closed === true, `got type=${e.type} closed=${e.closed}`);
    ok('slot: 4 vertices', e.pts.length === 4, `got ${e.pts.length} pts`);
    ok('slot: bulges [0,1,0,1]', JSON.stringify(e.bulges) === JSON.stringify([0, 1, 0, 1]), `got ${JSON.stringify(e.bulges)}`);
    ok(`slot: area ≈ 1914.16 (got ${areaOf(e).toFixed(4)})`, approx(areaOf(e), 1914.16, 0.01));
  }
}

/* ---- B. 3 collinear lines -> 1 line ---- */
{
  const ctx = makeApi();
  const l1 = ctx.api.add({ type: 'line', x1: 0, y1: 0, x2: 10, y2: 0, layer: '0' });
  const l2 = ctx.api.add({ type: 'line', x1: 10, y1: 0, x2: 20, y2: 0, layer: '0' });
  const l3 = ctx.api.add({ type: 'line', x1: 20, y1: 0, x2: 30, y2: 0, layer: '0' });

  runCmd(JOIN(ctx.api), [[l1, l2, l3]]);

  const all = ctx.api.allEntities();
  ok('collinear: one entity remains', all.length === 1, `got ${all.length}`);
  if (all.length === 1) {
    const e = all[0];
    ok('collinear: result is a line', e.type === 'line', `got type=${e.type}`);
    ok('collinear: spans the full range', e.x1 === 0 && e.y1 === 0 && e.x2 === 30 && e.y2 === 0, `got (${e.x1},${e.y1})->(${e.x2},${e.y2})`);
  }
}

/* ---- C. 0.5e-6 mm gap is inside the tolerance -> joins ---- */
{
  const ctx = makeApi();
  const l1 = ctx.api.add({ type: 'line', x1: 0, y1: 0, x2: 10, y2: 0, layer: '0' });
  const l2 = ctx.api.add({ type: 'line', x1: 10 + 0.5e-6, y1: 0, x2: 20, y2: 0, layer: '0' });

  runCmd(JOIN(ctx.api), [[l1, l2]]);

  const all = ctx.api.allEntities();
  ok('0.5e-6 gap: entities joined into one', all.length === 1, `got ${all.length} entities`);
  if (all.length === 1) ok('0.5e-6 gap: result is a line', all[0].type === 'line', `got ${all[0].type}`);
}

/* ---- D. 2e-6 mm gap is outside the tolerance -> no join + clear message ---- */
{
  const ctx = makeApi();
  const l1 = ctx.api.add({ type: 'line', x1: 0, y1: 0, x2: 10, y2: 0, layer: '0' });
  const l2 = ctx.api.add({ type: 'line', x1: 10 + 2e-6, y1: 0, x2: 20, y2: 0, layer: '0' });

  runCmd(JOIN(ctx.api), [[l1, l2]]);

  const all = ctx.api.allEntities();
  ok('2e-6 gap: not joined (2 entities remain)', all.length === 2, `got ${all.length} entities`);
  ok('2e-6 gap: clear tolerance message', ctx.logs().includes('Entities do not share endpoints within tolerance'), `got: ${ctx.logs()}`);
}

/* ---- E. PLINE slot path: line, arc, line, arc, Close -> one closed pline with bulges ---- */
{
  const ctx = makeApi();
  runCmd(PLINE(ctx.api), [
    P(-40, -10),                 // start
    P(40, -10),                  // line
    { option: 'Arc' },           // arc mode
    P(40, 10),                   // semicircle (bulge 1)
    { option: 'Line' },          // line mode
    P(-40, 10),                  // top line
    { option: 'Arc' },           // arc mode
    P(-40, -10),                 // semicircle back to start (bulge 1)
    { option: 'Close' },         // close: drop the duplicate point, keep the closing bulge
  ]);
  const all = ctx.api.allEntities();
  ok('pline slot: one entity added', all.length === 1, `got ${all.length}`);
  if (all.length === 1) {
    const e = all[0];
    ok('pline slot: closed pline', e.type === 'pline' && e.closed === true, `got type=${e.type} closed=${e.closed}`);
    ok('pline slot: 4 vertices', e.pts.length === 4, `got ${e.pts.length}`);
    ok('pline slot: bulges [0,1,0,1]', JSON.stringify(e.bulges) === JSON.stringify([0, 1, 0, 1]), `got ${JSON.stringify(e.bulges)}`);
    ok(`pline slot: area ≈ 1914.16 (got ${areaOf(e).toFixed(4)})`, approx(areaOf(e), 1914.16, 0.01));
  }
}

/* ---- F. The same slot via AI Assistant cad.pline(pts, closed, bulges) ---- */
{
  const Auto = path.join(ROOT, 'js', 'automation.js');
  // automation.js needs the full app object; only the pline helper is exercised here,
  // so supply a minimal WebCAD context.
  const ctx0 = makeApi();
  ctx0.api.allLayers = () => [{ name: '0', color: 7 }];
  ctx0.api.layer = () => ({ name: '0', color: 7 });
  ctx0.api.setCurrentLayer = () => {};
  ctx0.api.S = { textStyle: 'Standard', dimStyle: 'Standard' };
  global.WebCAD = { api: ctx0.api, newLayer: (n, c) => ({ name: n, color: c }) };
  vm.runInThisContext(fs.readFileSync(Auto, 'utf8'), { filename: Auto });
  const A = vm.runInThisContext('WebCADAutomation');
  const { cad } = A.makeCad();
  cad.pline([P(-40, -10), P(40, -10), P(40, 10), P(-40, 10)], true, [0, 1, 0, 1]);
  const all = ctx0.api.allEntities();
  ok('assistant pline: one entity added', all.length === 1, `got ${all.length}`);
  if (all.length === 1) {
    const e = all[0];
    ok('assistant pline: closed with bulges', e.closed === true && JSON.stringify(e.bulges) === JSON.stringify([0, 1, 0, 1]), `got closed=${e.closed} bulges=${JSON.stringify(e.bulges)}`);
    ok(`assistant pline: area ≈ 1914.16 (got ${areaOf(e).toFixed(4)})`, approx(areaOf(e), 1914.16, 0.01));
  }
  /* an OPEN pline whose last point repeats the start becomes closed, without the duplicate */
  cad.pline([P(-40, -10), P(40, -10), P(40, 10), P(-40, 10), P(-40, -10)], false, [0, 1, 0, 1, 0]);
  const all2 = ctx0.api.allEntities();
  const e2 = all2[all2.length - 1];
  ok('assistant pline: repeated start vertex becomes closed', e2.closed === true, `got closed=${e2.closed}`);
  ok('assistant pline: duplicate closing vertex dropped', e2.pts.length === 4, `got ${e2.pts.length} pts`);
  ok('assistant pline: bulges aligned after dedupe', JSON.stringify(e2.bulges) === JSON.stringify([0, 1, 0, 1]), `got ${JSON.stringify(e2.bulges)}`);
}

/* ---- G. Two semicircle arcs forming a full circle -> CIRCLE ---- */
{
  const ctx = makeApi();
  const a1 = ctx.api.add({ type: 'arc', cx: 0, cy: 0, r: 5, a1: 0, a2: Math.PI, layer: '0' });
  const a2 = ctx.api.add({ type: 'arc', cx: 0, cy: 0, r: 5, a1: Math.PI, a2: 2 * Math.PI, layer: '0' });
  runCmd(JOIN(ctx.api), [[a1, a2]]);
  const all = ctx.api.allEntities();
  ok('circle: one entity remains', all.length === 1, `got ${all.length}`);
  if (all.length === 1) {
    const e = all[0];
    ok('circle: result is a circle', e.type === 'circle', `got ${e.type}`);
    ok('circle: centre and radius kept', approx(e.cx, 0) && approx(e.cy, 0) && approx(e.r, 5), `got c=(${e.cx},${e.cy}) r=${e.r}`);
  }
}

console.log(`\nJOIN/PLINE tests: ${pass} passed, ${fail} failed`);
if (failedNames.length) console.log(`Failed: ${failedNames.join(', ')}`);
process.exit(fail > 0 ? 1 : 0);
