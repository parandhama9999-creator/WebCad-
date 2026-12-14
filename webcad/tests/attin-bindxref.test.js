/* Node tests for ATTIN CSV parsing/grouping and BINDXREF. */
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

const { parseCsv, groupAttRows } = window.WebCADUpdates;
let checks = 0;
const eq = (a, b, msg) => { checks++; assert.deepStrictEqual(a, b, msg); };

/* CSV: quoted commas, doubled quotes, CRLF line ends and an empty trailing line. */
eq(parseCsv('a,"b,c","say ""hi""",d\r\n1,2,3,4\r\n\r\n'), [['a', 'b,c', 'say "hi"', 'd'], ['1', '2', '3', '4']], 'CSV quoting and CRLF');
eq(parseCsv('x,y\nlast'), [['x', 'y'], ['last']], 'LF line ends and no trailing newline');

/* Round trip with the escaping ATTEXT uses (escCsv): values containing commas and quotes survive. */
const esc = (v) => { const s = String(v == null ? '' : v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const values = ['Pump, main', 'Tag "A"', 'plain'];
const csv = ['Block,Layer,Tag,Value', ...values.map((v, i) => ['PUMP', 'EQUIP', 'T' + i, v].map(esc).join(','))].join('\r\n');
const parsed = parseCsv(csv);
eq(parsed[1][3], 'Pump, main', 'comma inside a value');
eq(parsed[2][3], 'Tag "A"', 'quote inside a value');

/* Grouping: two references of the same block and layer. A repeated tag starts the second one. */
const refs = groupAttRows([
  ['Block', 'Layer', 'Tag', 'Value'],
  ['PUMP', 'EQUIP', 'TAG', 'P-1'], ['PUMP', 'EQUIP', 'RATING', '5kW'],
  ['PUMP', 'EQUIP', 'TAG', 'P-2'], ['PUMP', 'EQUIP', 'RATING', '7kW'],
  ['VALVE', 'PIPE', 'TAG', 'V-1'],
]);
eq(refs.length, 3, 'three block references recovered');
eq(refs[0].attribs, { TAG: 'P-1', RATING: '5kW' }, 'first reference');
eq(refs[1].attribs, { TAG: 'P-2', RATING: '7kW' }, 'second reference');
eq(refs[2], { block: 'VALVE', layer: 'PIPE', attribs: { TAG: 'V-1' } }, 'different block starts a new reference');

/* BINDXREF: the command clears xref flags on the blocks and marks the drawing dirty. */
const blocks = { XR: { ents: [], xref: true, xrefPath: 'x.dxf' }, LOCAL: { ents: [] } };
let dirty = 0, logs = [];
let asked = null;
const api = {
  blocks: () => blocks,
  markDirty: () => { dirty++; },
  log: (m) => logs.push(m),
};
const bind = Commands.defs.BINDXREF[0];
/* Drive the generator: the prompt answer is '*'. */
const gen = bind(api);
let step = gen.next();
asked = step.value && step.value.prompt;
step = gen.next('*');
assert.ok(step.done, 'BINDXREF finishes');
checks++;
assert.strictEqual(blocks.XR.xref, undefined, 'xref flag removed');
assert.strictEqual(blocks.XR.xrefPath, undefined, 'xref path removed');
assert.deepStrictEqual(blocks.LOCAL, { ents: [] }, 'ordinary blocks untouched');
eq(dirty, 1, 'drawing marked dirty once');
assert.ok(/Xref name/.test(asked), 'prompts for the xref name');
checks++;

/* With no xrefs, BINDXREF only reports that. */
const none = { blocks: () => ({ A: { ents: [] } }), markDirty: () => { throw new Error('should not mark dirty'); }, log: (m) => logs.push(m) };
const g2 = bind(none);
assert.ok(g2.next().done, 'no external references: nothing to prompt');
checks++;

console.log(`attin-bindxref: ${checks} assertions passed`);
