// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
/* WebCAD — headless Text-to-Drawing accept smoke.
 * Reproduces the Text to Drawing "Accept" flow end to end without a browser: local fast path
 * for "slot 100x20" -> built spec -> execute through the real app context (recordChange /
 * api / WebCADAutomation / WebCADAIExecute) -> inserted closed pline -> area.
 * Run: node webcad/tests/t2d-browser-smoke.js */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

global.window = global;
const ROOT = path.join(__dirname, '..');
for (const rel of ['geometry.js', 'mtext.js', 'entities.js']) {
  const full = path.join(ROOT, 'js', rel);
  vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: full });
}
const Ent = vm.runInThisContext('Ent');
const L = require(path.join(ROOT, 'js', 't2d-local.js'));
const D = require(path.join(ROOT, 'js', 't2d-dsl.js'));
const E = require(path.join(ROOT, 'js', 'ai-execute.js'));

const SLOT_TEXT = 'slot 100x20 at 0,0';

/* Headless stand-in for the WebCAD application context the Accept path runs against. */
function setupApp() {
  const ents = [];
  let nextId = 1;
  const layers = [{ name: 'AI', color: 7 }];
  const api = {
    add: (e) => { const ent = Object.assign({ id: 'e' + (nextId++) }, e); ents.push(ent); return ent.id; },
    allEntities: () => ents.map((e) => Object.assign({}, e)),
    allLayers: () => layers,
    layer: (n, c) => { const L = layers.find((l) => l.name === n); if (L) L.color = c; return n; },
    S: { dimStyle: 'Standard' },
  };
  const cad = { layer: (n, c) => { const L = layers.find((l) => l.name === n); if (L) L.color = c; return n; }, add: (e) => api.add(e) };
  let changes = 0;
  const fakeWebCAD = { api, recordChange: (fn) => { changes++; fn(); }, Kernel: null, WebCADAutomation: { makeCad: () => ({ cad, out: [] }) } };
  global.WebCAD = fakeWebCAD;
  global.WebCADAIExecute = E;
  return { ents, cad, changes: () => changes };
}

(async () => {
  const ctx = setupApp();

  /* 1. Local fast path must recognise the slot. */
  const built = L.tryParse(SLOT_TEXT);
  assert.ok(built.ok, 'fast path must accept "' + SLOT_TEXT + '" (got ' + built.reason + ')');

  /* 2. Accept executes it through the real app context and returns the added pline. */
  const res = await D.execute(built.spec, { layerName: 'AI' });
  const added = (res.added || []).filter((e) => e.type === 'pline');
  assert.strictEqual(added.length, 1, 'Accept must insert exactly one closed pline');
  const e = added[0];
  assert.strictEqual(e.closed, true, 'inserted pline must be closed');
  assert.strictEqual(e.pts.length, 4, 'slot pline keeps 4 vertices');
  assert.deepStrictEqual(e.bulges, [0, 1, 0, 1], 'slot semicircles must use bulge 1');

  /* 3. The closed bulged pline must report the true area (stadium: (l-w)*w + pi*(w/2)^2). */
  const poly = Ent.closedPolygon(e) || e.pts.map((p) => (Array.isArray(p) ? { x: p[0], y: p[1] } : { x: p.x, y: p.y }));
  let area = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    area += a.x * b.y - b.x * a.y;
  }
  area = Math.abs(area) / 2;
  console.log('slot inserted: closed=%s pts=%d bulges=%s area=%s', e.closed, e.pts.length, JSON.stringify(e.bulges), area);
  assert.ok(Math.abs(area - 1914.16) <= 0.01, `inserted slot area ${area} must be 1914.16 +-0.01`);

  /* 4. The undo boundary must be a single recordChange group. */
  const before = ctx.changes();
  const ex = E.executeEntities(ctx.cad, [built.spec.entities[0]], [{ name: 'AI', color: 7 }], [], {});
  assert.strictEqual(ctx.changes() - before, 1, 'Accept must run inside one recordChange (single undo step)');

  console.log('t2d-browser-smoke: headless accept smoke passed (slot area ' + area + ')');
  process.exit(0);
})().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
