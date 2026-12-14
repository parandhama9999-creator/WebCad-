// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
/* Leaders and multileaders in drawings opened from DXF/DWG can be selected and edited.
   - LEADER and text MULTILEADER open as Cadora leaders (path, arrowhead, landing, text, extra leader lines)
   - an unchanged one is saved back exactly as it was read; a changed one is saved with its changes
   - block-content multileaders stay display-only records
   Run with: node webcad/tests/leader-import.test.js */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

global.window = global;
for (const rel of ['geometry.js', 'mtext.js', 'entities.js', 'io.js', 'dxf2000.js', 'dxfproxy.js']) {
  const full = path.join(__dirname, '..', 'js', rel);
  vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: full });
}

let pass = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); pass++; };
const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
const dxf = (rows) => rows.flat().map(String).join('\n') + '\n';
const rec = (type, ...codes) => [0, type, ...codes];

const mleader = (handle, text, extra = []) => rec('MULTILEADER', 5, handle, 100, 'AcDbEntity', 8, 'NOTES', 100, 'AcDbMLeader', 270, 2,
  300, 'CONTEXT_DATA{', 40, 1, 10, 20, 20, 20, 30, 0, 41, 3, 140, 2, 145, 1, 290, 1, 304, text, 12, 20, 22, 20, 32, 0,
  302, 'LEADER{', 290, 1, 291, 1, 10, 18, 20, 18, 30, 0, 11, 1, 21, 0, 31, 0, 40, 2,
  304, 'LEADER_LINE{', 10, 10, 20, 10, 30, 0, 91, 0, 305, '}',
  304, 'LEADER_LINE{', 10, 10, 20, 30, 30, 0, 91, 1, 305, '}',
  303, '}', 301, '}', 172, 2, ...extra);
const file = dxf([
  rec('SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1027'), rec('ENDSEC'),
  rec('SECTION', 2, 'ENTITIES'),
  mleader('A1', 'HOLE\\PTHRU'),
  rec('MULTILEADER', 5, 'A2', 100, 'AcDbEntity', 8, '0', 100, 'AcDbMLeader', 300, 'CONTEXT_DATA{', 41, 2.5, 302, 'LEADER{', 10, 50, 20, 50, 30, 0,
    304, 'LEADER_LINE{', 10, 40, 20, 40, 30, 0, 305, '}', 303, '}', 301, '}', 172, 1),   // balloon: block content
  rec('LEADER', 5, 'A3', 100, 'AcDbEntity', 8, '0', 100, 'AcDbLeader', 3, 'Standard', 71, 0, 76, 2, 10, 0, 20, 0, 30, 0, 10, 5, 20, 5, 30, 0),
  rec('ENDSEC'), rec('EOF'),
]);

const m = IO.fromDXF(file);
const lds = m.entities.filter((e) => e.type === 'leader');
const ml = lds.find((e) => e.text), cl = lds.find((e) => !e.text);

/* ---- import ---- */
ok(lds.length === 2, 'MULTILEADER (text) and LEADER open as leaders');
ok(ml && ml.layer === 'NOTES' && /HOLE/.test(ml.text) && near(ml.h, 3) && near(ml.asz, 2) && near(ml.landingDist, 2), 'multileader keeps its layer, text, text height, arrow size and landing');
ok(ml.pts.length === 2 && near(ml.pts[0].x, 10) && near(ml.pts[0].y, 10) && near(ml.pts[1].x, 18), 'first leader line runs from the arrowhead to the landing');
ok(ml.branches && ml.branches.length === 1 && near(ml.branches[0][0].y, 30), 'the second leader line is kept');
ok(cl && cl.arrow === 'none' && cl.pts.length === 2, 'LEADER without arrowhead keeps that');
ok(m.raw.entities.length === 1 && m.raw.entities[0].type === 'MULTILEADER', 'block-content multileader stays a display-only record');

/* ---- selectable and drawn ---- */
ok(Ent.hitDist(ml, { x: 14, y: 14 }, 0.5) < 0.5, 'multileader can be picked on its first leader line');
ok(Ent.hitDist(ml, { x: 14, y: 24 }, 0.5) < 0.5, 'multileader can be picked on its second leader line');
ok(Ent.hitDist(cl, { x: 2.5, y: 2.5 }, 0.5) < 0.5, 'LEADER can be picked');
const pr = Ent.prims(ml);
ok(pr.some((q) => q.k === 'text'), 'multileader text is drawn');
ok(pr.filter((q) => q.k === 'seg' && near(q.a.y, 18) && near(q.b.y, 18) && near(Math.abs(q.b.x - q.a.x), 2)).length === 1, 'landing is drawn');

/* ---- move: the extra leader line moves too ---- */
const mv = Ent.transform(ml, G.mTranslate(5, 0));
ok(near(mv.pts[0].x, 15) && near(mv.branches[0][0].x, 15), 'moving moves every leader line');

/* ---- save: unchanged goes back verbatim, changed is saved with its changes ---- */
const docOf = (ents) => ({
  layers: m.layers, entities: ents.map((e, i) => ({ ...e, id: i + 1 })), blocks: m.blocks, nextId: 100, currentLayer: '0',
  layouts: [{ name: 'Layout1', ents: [] }], dxfRaw: m.raw,
  dxfMeta: { header: m.header, headerCodes: m.headerCodes, tableHandles: m.tableHandles, linetypes: m.linetypes },
});
const count = (t, type) => (t.match(new RegExp('\\n\\s*0\\r?\\n' + type + '\\r?\\n', 'g')) || []).length;
{
  const t = IO.toDXF2000(docOf(m.entities));
  ok(count(t, 'MULTILEADER') === 2 && count(t, 'LEADER') === 1, 'unchanged leaders are written back as MULTILEADER / LEADER');
  ok(t.includes('HOLE\\PTHRU'), 'with their original text codes');
  const back = IO.fromDXF(t);
  ok(back.entities.filter((e) => e.type === 'leader').length === 2, 'and reopen as leaders');
}
{
  const edited = m.entities.map((e) => (e === ml ? { ...e, text: 'SLOT' } : e));
  const t = IO.toDXF2000(docOf(edited));
  ok(count(t, 'MULTILEADER') === 1, 'an edited multileader is no longer written as the old record');
  ok(!t.includes('HOLE'), 'its old text is gone');
  const back = IO.fromDXF(t);
  const b = back.entities.find((e) => e.type === 'leader' && e.text === 'SLOT');
  ok(b && b.branches && b.branches.length === 1 && !b._src, 'it reopens as the edited leader, with both leader lines');
}
{
  const t = IO.toDXF2000(docOf([...m.entities, { ...ml }]));
  ok(count(t, 'MULTILEADER') === 2, 'an exact copy does not repeat the record');
  const ls = t.split(/\r?\n/).map((x) => x.trim()), hs = [];
  for (let k = 0; k < ls.length - 1; k += 2) if (ls[k] === '5') hs.push(ls[k + 1]);
  ok(hs.length > 0 && new Set(hs).size === hs.length, 'every handle in the saved file is unique');
  ok(IO.fromDXF(t).entities.filter((e) => e.type === 'leader' && e.text).length === 2, 'both copies reopen');
}
console.log(`leader-import: ${pass} checks passed`);
