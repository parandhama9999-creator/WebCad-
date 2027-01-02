// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* The list of heads (js/fastener-catalog.js): every kind in both fields gives a part whose volume is right, a plan and sheets.
 * The heads are pressed in fastener-press.test.js. Run with: node webcad/tests/fastener-catalog.test.js */
'use strict';
const path = require('path'), at = (f) => require(path.join(__dirname, '..', 'js', f)), C = at('fastener-catalog.js'), PTF = at('part-to-forge.js'), FT = at('forge-tools.js'), SS = at('stage-sheet.js'), A = at('auto-stage.js'), M = at('fea-materials.js');
let bad = 0, n = 0; const ok = (name, v, more = '') => { n++; if (!v) { bad++; console.log(`FAIL ${name}  ${more}`); } };
const plan = (r) => PTF.optimizeForging({ ...r.h.part, name: r.name, thread: r.thread.name || '', threadL: 0, matKey: r.material, maxPressKN: 1200, ...(r.warm ? { processMode: 'warm', tempC: r.warm } : {}) });
(async () => {
  ok('ids are unique', new Set(C.kinds().map((f) => f.id)).size === C.kinds().length); ok('every wire is known', C.kinds().every((f) => f.for.every((q) => C.materials(f, q).every((k) => M.billetKeys().includes(k)))));
  ok('no standard is claimed in the names', C.kinds().every((f) => !/ISO|DIN|ASME|NAS|MS\d|AN\d/.test(f.label)));
  for (const f of C.kinds()) for (const field of f.for) {
    const all = C.sizes(f, field), mid = f.rivet ? '5/32 in' : field === 'aero' ? '1/4-28 UNF' : 'M8'; ok(`${f.id}: all sizes are known`, all.every((s) => C.diameter(s)));
    for (const size of [all[0], mid]) for (const drive of f.drives) {
      const d = C.diameter(size).d, name = `${f.id} ${field} ${size} ${drive}`, r = C.make({ kind: f.id, field, size, L: Math.round(4 * d), drive, material: C.materials(f, field)[0] }); if (!r.ok) { ok(name, false, r.why); continue; }
      const res = plan(r), b = res.best, v = PTF.partVolumes(res.part), cut = (Math.PI / 4) * b.dWire ** 2 * b.lBlank; ok(`${name}: the wire has the metal of the part`, cut > v.vNet * (v.flashPct < 0 ? 0.98 : 0.995) && cut < v.vNet * 1.03 && Math.abs(r.h.volume / v.vNet - 1) < 0.01, `${cut} ${v.vNet} ${r.h.volume}`);
      const job = FT.headJob(res); ok(`${name}: every blow can be calculated`, !job.why, job.why); ok(`${name}: words and sheets`, A.words(r.h).length >= 3 && SS.sequence(res).ents.length > 10 && SS.layout(res).ents.length > 10 && SS.details(res).ents.length > 3);
      if (drive !== 'none') { const q = FT.cavity(res.part, b.headVol), W = 2 * Math.max(...res.part.outline.map((p) => p[0])); ok(`${name}: the socket has a blow of its own`, job.blows.at(-1).kind === 'recess'); ok(`${name}: the head before the socket goes into its die`, q.size <= W + 0.02, `${q.size} ${W}`); }
      const pin = FT.tools(res).find((t) => t.kind === 'pin' && !t.push); if (pin) ok(`${name}: the drawn punch has the form that is calculated`, Boolean(pin.face) === Boolean(job.blows.at(-1).held && !job.blows.at(-1).held.flat) && (!pin.face || pin.face.every((q, i, l) => !i || q[0] >= l[i - 1][0])), JSON.stringify(pin.face));
      if (drive === 'hex') { const e = res.part.recess; ok(`${name}: the key goes to the bottom of the socket`, e.af - 2 * Math.tan((e.draftDeg * Math.PI) / 180) * e.depth > Number(/for a ([\d.]+) mm key/.exec(r.h.note.join())[1])); }
    }
  }
  const part = C.make({ kind: 'bihex', field: 'aero', size: '3/8-24 UNF', L: 40, threadL: 16, material: 'A286' }).h.part; ok('a grip keeps its diameter, the thread gets that for rolling', part.steps.length === 2 && part.steps[0].d > 9.3 && part.steps[1].d < 9.1 && part.steps[1].rolled && Math.abs(part.steps[1].l - 16) < 1e-6, JSON.stringify(part.steps));
  ok('titanium is planned warm', C.make({ kind: 'hex', field: 'aero', size: 'M6', L: 25, material: 'Ti6Al4V' }).warm > 400); for (const c of [{ kind: 'x', size: 'M8', L: 30 }, { kind: 'hex', size: 'M999', L: 30 }, { kind: 'hex', size: 'M8', L: 2 }, { kind: 'csk90', size: 'M8', L: 8 }]) { const r = C.make(c); ok(`refused with a reason: ${JSON.stringify(c)}`, r.ok === false && r.why.length > 10); }
  console.log(bad ? `${bad} of ${n} FAILED` : `fastener-catalog: ${n} checks passed`); process.exit(bad ? 1 : 0);
})();
