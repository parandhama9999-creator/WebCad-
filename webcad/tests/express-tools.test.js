/* Node tests for MPEDIT geometry, VPSYNC alignment, ALIASEDIT rules and the plot stamp. */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

global.window = global;
try { global.navigator = { userAgent: 'node' }; } catch (e) { /* getter-only in newer Node */ }
global.document = { createElement: () => ({ getContext: () => ({ measureText: () => ({ width: 10 }), font: '' }) }) };
const store = { 'webcad.userAliases': JSON.stringify({ QQ: 'MOCORO', LINE: 'MPEDIT' }) };
global.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem(k, v) { store[k] = v; }, removeItem(k) { delete store[k]; } };
global.Commands = { defs: { LINE: [] }, aliases: {}, selectObjects: function* () { return []; } };

const jsDir = path.join(__dirname, '..', 'js');
for (const f of ['geometry.js', 'entities.js', 'io.js', 'updates.js']) vm.runInThisContext(fs.readFileSync(path.join(jsDir, f), 'utf8'), { filename: f });

const { toPolyline, alignedView, aliasProblem } = window.WebCADUpdates;
let checks = 0;
const ok = (c, msg) => { checks++; assert.ok(c, msg); };
const near = (a, b) => Math.abs(a - b) < 1e-6;

for (const n of ['MOCORO', 'MPEDIT', 'EXOFFSET', 'VPSYNC', 'ALIASEDIT', 'PLOTSTAMP']) ok(Commands.defs[n], n + ' is registered');

/* MPEDIT: an arc becomes a polyline with the same shape, a line keeps its ends and properties. */
for (const [a1, a2] of [[0, Math.PI / 2], [0, 1.5 * Math.PI], [3, 1]]) {
  const arc = { id: 7, type: 'arc', cx: 2, cy: 3, r: 5, a1, a2, layer: 'A' };
  const pl = toPolyline(arc);
  ok(pl.type === 'pline' && pl.layer === 'A' && pl.id === 7 && pl.cx === undefined, 'arc converted, properties kept');
  ok(near(Ent.length(pl), Ent.length(arc)), 'same length for sweep ' + a1 + '..' + a2);
  const b1 = Ent.bbox(pl), b2 = Ent.bbox(arc);
  ok(['x1', 'y1', 'x2', 'y2'].every((k) => near(b1[k], b2[k])), 'same extents (bulge direction is right)');
}
const ln = toPolyline({ id: 8, type: 'line', x1: 0, y1: 0, x2: 4, y2: 3, color: '#f00' });
ok(ln.pts.length === 2 && ln.color === '#f00' && near(Ent.length(ln), 5), 'line converted');
ok(toPolyline({ type: 'circle' }) === null, 'other types are not converted');

/* VPSYNC: a model point shows at the same sheet X/Y through both viewports once aligned. */
const master = { x1: 0, y1: 0, x2: 100, y2: 80, cx: 500, cy: 300, k: 0.5 };
const other = { x1: 120, y1: 10, x2: 200, y2: 70, cx: 0, cy: 0, k: 2 };
const v = { ...other, ...alignedView(master, other) };
const sheet = (vp, m) => ({ x: (vp.x1 + vp.x2) / 2 + (m.x - vp.cx) * vp.k, y: (vp.y1 + vp.y2) / 2 + (m.y - vp.cy) * vp.k });
const p = { x: 620, y: 340 };
ok(v.k === 0.5 && near(sheet(v, p).x, sheet(master, p).x) && near(sheet(v, p).y, sheet(master, p).y), 'viewports line up');

/* ALIASEDIT: saved aliases load, built-in names are never overridden. */
ok(Commands.aliases.QQ === 'MOCORO', 'saved alias loaded');
ok(!('LINE' in Commands.aliases), 'a saved alias cannot shadow a command');
ok(aliasProblem('MM', 'MOCORO', {}) === '', 'a new alias is accepted');
ok(aliasProblem('LINE', 'MOCORO', {}) !== '', 'command names are refused');
ok(aliasProblem('QQ', 'MPEDIT', { QQ: 'MOCORO' }) === '', 'a user alias can be redefined');
ok(aliasProblem('QQ', 'MPEDIT', {}) !== '', 'a built-in alias is refused');
ok(aliasProblem('ZZ', 'NOPE', {}) !== '', 'unknown command refused');
ok(aliasProblem('TOSTRING', 'MOCORO', {}) === '' && aliasProblem('ZZ', 'CONSTRUCTOR', {}) !== '', 'object prototype names are not commands');

/* PLOTSTAMP: the stamp becomes one text op; without it none is added. */
const geom = { area: { x1: 0, y1: 0, x2: 100, y2: 100 }, k: 1, ox: 0, oy: 0, pw: 210, ph: 297 };
ok(IO.plotOps([], { ...geom, stamp: 'a.dwg | Model' }).filter((o) => o.kind === 'text').length === 1, 'stamp plotted');
ok(IO.plotOps([], { ...geom, stamp: '' }).length === 0, 'no stamp when off');

console.log(`express-tools: ${checks} assertions passed`);
