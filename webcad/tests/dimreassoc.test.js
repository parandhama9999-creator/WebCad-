/* Node tests for DIMREASSOC: an associated linear dimension follows its referenced line endpoints. */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

global.window = global;
global.Commands = { defs: {}, aliases: {} };
global.G = { dist: (a, b) => Math.hypot(a.x - b.x, a.y - b.y) };
global.Ent = { fmt: (v) => String(v) };

const full = path.join(__dirname, '..', 'js', 'updates.js');
vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: full });

const sync = window.WebCADUpdates.syncDimAssoc;
let checks = 0;
const eq = (a, b, msg) => { checks++; assert.deepStrictEqual(a, b, msg); };

assert.ok(Commands.defs.DIMREASSOC, 'DIMREASSOC is registered');

const mkLine = () => ({ id: 1, type: 'line', x1: 0, y1: 0, x2: 10, y2: 0 });
const mkDim = () => ({ id: 2, type: 'dim', x1: 0, y1: 0, x2: 10, y2: 0, ox: 5, oy: 5, assoc: { p1: { id: 1, i: 0 }, p2: { id: 1, i: 1 } } });

/* First sync records where each origin is; nothing moves. */
const list = [mkLine(), mkDim()];
eq(sync(list), [], 'nothing moves on the first sync');
eq(list[1].assoc.p2.at, { x: 10, y: 0 }, 'last seen endpoint is stored');

/* The source moves: the dimension follows and keeps its offset from the midpoint. */
list[0] = { ...list[0], x1: 5, x2: 15 };
eq(sync(list), [2], 'dimension follows the moved line');
eq([list[1].x1, list[1].x2, list[1].ox, list[1].oy], [5, 15, 10, 5], 'origins and dimension line');
eq(sync(list), [], 'a second sync changes nothing');

/* MOVE with both the line and the dimension selected: both already moved, no double shift. */
list[0] = { ...list[0], x1: 105, x2: 115 };
list[1] = { ...list[1], x1: 105, x2: 115, ox: 110 };
eq(sync(list), [], 'no second move');
eq([list[1].x1, list[1].x2, list[1].ox], [105, 115, 110], 'moved exactly once');
eq(list[1].assoc.p1.at, { x: 105, y: 0 }, 'stored endpoint is refreshed');

/* Moving only the dimension (grip edit or MOVE) drops the association. */
list[1] = { ...list[1], x1: 105, y1: 3, x2: 115, y2: 3 };
sync(list);
eq(list[1].assoc, undefined, 'association dropped');
eq(list[1].y1, 3, 'the user edit is kept');

/* A missing source leaves the dimension untouched. */
const orphan = [mkDim()];
eq(sync(orphan), [], 'erased source: nothing moves');
eq(orphan[0].assoc.p1.id, 1, 'association kept for undo');

/* Polyline: origin 0 is the first vertex, origin 1 the last. */
const pts = [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 6, y: 1 }];
const plist = [{ id: 4, type: 'pline', pts }, { id: 5, type: 'dim', x1: 0, y1: 0, x2: 6, y2: 1, ox: 0, oy: 0, assoc: { p1: { id: 4, i: 0 }, p2: { id: 4, i: 1 } } }];
sync(plist);
plist[0] = { ...plist[0], pts: [pts[0], pts[1], { x: 8, y: 1 }] };
sync(plist);
eq([plist[1].x1, plist[1].x2], [0, 8], 'only the last vertex moved');

console.log(`dimreassoc: ${checks} assertions passed`);
