// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* AUTOSTAGE: a finished headed part (STEP file, drawing in a PDF, or a solid of this drawing) becomes a forging plan by itself.
 *   file -> solid -> part-reader.js (sizes, thread, recess) -> part-to-forge.js (wire, blows) -> stage-sheet.js (drawings) -> forge-tools.js (blows pressed)
 * What a solid cannot tell (material, a thread drawn as a plain cylinder) is looked for in the texts of the drawing, and otherwise asked for.
 * pick() and what it uses are plain and tested without the app (webcad/tests/auto-stage.test.js). */
'use strict';

const AutoStage = (() => {
  const load = (g, f) => { if (typeof window !== 'undefined' && window[g]) return window[g]; try { if (typeof require !== 'undefined') return require(f); } catch (e) { /* not there */ } return null; };
  const Reader = () => load('PartReader', './part-reader.js'), PTF = () => load('PartToForge', './part-to-forge.js');
  const Std = () => { if (typeof ThreadStd !== 'undefined') return ThreadStd; try { return require('./threads.js').ThreadStd; } catch (e) { return null; } };
  const clean = (s) => String(s || '').replace(/%%c/gi, 'Ø').replace(/%%d/gi, '°').replace(/[×✕]/g, 'x').replace(/\\P/g, '\n');

  /* ---------------- the thread ---------------- */
  /* threads named in the texts: M10, M10x1.25 - 6g, 3/8-16 UNC-2A */
  function threadsIn(texts) {
    const out = [], T = Std(); if (!T) return out; const add = (s) => { const t = T.parse(s); if (t && !out.some((q) => q.name === t.name)) out.push(t); };
    for (const raw of texts) { const s = clean(raw).toUpperCase(); let m; const a = /\bM\s?(\d{1,3}(?:\.\d+)?)(?:\s?X\s?(\d?\.\d+|\d(?:\.\d+)?))?(?![\d.])/g; while ((m = a.exec(s))) add(`M${m[1]}${m[2] && +m[2] < +m[1] / 2 ? `x${m[2]}` : ''}`); const b = /(#\d+|(?:\d+[ -])?\d+\/\d+|\d*\.\d+)\s?["”]?\s?-\s?(\d+)\s?(UNC|UNF|UNJC|UNJF|BSW|BSF)/g; while ((m = b.exec(s))) add(`${m[1]}-${m[2]} ${m[3].replace('J', '')}`); }
    return out;
  }
  /* the standard thread whose outside diameter a piece of the shank has */
  function likeThread(d) { const T = Std(); if (!T) return null; const near = T.list.filter((t) => ['Metric', 'UNC'].includes(t.std) && d <= t.d + 0.03 && d >= t.d - (0.05 + 0.18 * t.P)); return near.sort((a, b) => Math.abs(a.d - d) - Math.abs(b.d - d) || (a.std === 'Metric' ? -1 : 1))[0] || null; }
  /* { name, from: 'solid' | 'text' } when it is sure, { maybe } when only the diameter speaks for it */
  function threadOf(h, texts = []) {
    const T = Std(), found = threadsIn(texts); if (!T) return {};
    if (h.thread) { const t = h.thread, near = (q) => Math.abs(q.d - t.d) < 0.035 * q.d && Math.abs(q.P - t.pitch) < 0.03 * q.P, q = found.find(near) || T.list.filter(near).sort((a, b) => Math.abs(a.d - t.d) - Math.abs(b.d - t.d))[0]; return q ? { name: q.name, from: 'solid', left: t.left } : { from: 'solid', odd: true, left: t.left }; }
    const ds = h.steps.filter((q) => q.d), fits = found.filter((t) => ds.some((q) => q.d <= t.d + 0.05 && q.d >= t.d - 1.3 * t.P)); if (fits.length === 1 || (fits.length > 1 && fits.every((t) => t.d === fits[0].d))) return { name: fits[0].name, from: 'text' };
    for (const q of ds.slice().reverse()) { const t = likeThread(q.d); if (t && q.l > 0.6 * q.d) return { maybe: t.name, at: q.d }; } return {};
  }

  /* ---------------- the material ---------------- */
  const NAMES = [['SS204Cu', /\b(?:(SS|AISI)?\s?-?\s?204\s?-?\s?CU\b|S20430\b|1\.4597\b)/], ['SS174PH', /\b(?:17\s?-\s?4\s?(PH)?\b|\bS17400)\b/], ['SS155PH', /\b(?:15\s?-\s?5\s?(PH)?\b|\bS15500)\b/], ['SS138Mo', /\b(?:13\s?-\s?8\s?(PH|MO)\b|\bS13800)\b/], ['N06625', /\b(?:(INCONEL|ALLOY)\s?-?\s?625\b|\bN06625)\b/], ['N07750', /\b(?:X\s?-\s?750\b|\bN07750)\b/], ['N06002', /\b(?:N06002)\b/], ['N10276', /\b(?:C\s?-?276\b|\bN10276)\b/], ['N07001', /\b(?:WASPALOY\b|\bN07001)\b/], ['N07041', /\b(?:N07041)\b/], ['N07080', /\b(?:N07080)\b/], ['R30035', /\b(?:MP\s?-?35\s?N\b|\bR30035)\b/], ['R30605', /\b(?:L\s?-?605\b|\bR30605)\b/], ['N05500', /\b(?:K\s?-\s?500\b|\bN05500)\b/], ['AISI8740', /\b(?:(AISI|SAE)?\s?-?\s?8740)\b/], ['AISI300M', /\b(?:300\s?M(?= STEEL|\s*$))/], ['AISI9310', /\b(?:(AISI|SAE)\s?-?\s?9310)\b/], ['AISI4130', /\b(?:(AISI|SAE)\s?-?\s?4130)\b/], ['20MnB4', /\b(?:20\s?MN\s?B\s?4)\b/], ['23MnB4', /\b(?:23\s?MN\s?B\s?4)\b/], ['30MnB4', /\b(?:30\s?MN\s?B\s?4)\b/], ['36MnB4', /\b(?:36\s?MN\s?B\s?4)\b/], ['34CrMo4', /\b(?:34\s?CR\s?MO\s?4)\b/], ['41Cr4', /\b(?:41\s?CR\s?4)\b/], ['Ti45Nb', /\b(?:TI\s?-?\s?45\s?NB)\b/], ['Ti1023', /\b(?:TI\s?-?\s?10\s?V?\s?-\s?2\s?(FE)?\s?-\s?3\s?(AL)?)\b/], ['Ti3Al25V', /\b(?:TI\s?-?\s?3\s?AL\s?-?\s?2[.,]5\s?V)\b/], ['Al2117T4', /\b(?:2117\s?-?\s?T4)\b/], ['Al7075T6', /\b(?:7075\s?-?\s?T6(51)?)\b/], ['Al7050T74', /\b(?:7050\s?-?\s?T74(51)?)\b/], ['10B21', /\b10\s?B\s?21\b/], ['10B33', /\b10\s?B\s?33\b/], ['10B38', /\b10\s?B\s?38\b/], ['15B25', /\b15\s?B\s?25\b/], ['16MnCr5', /\b16\s?MN\s?CR\s?5\b/], ['20MnCr5', /\b20\s?MN\s?CR\s?5\b/], ['42CrMo4', /\b42\s?CR\s?MO\s?4\b/], ['AISI4037', /\b(AISI|SAE)?\s?-?\s?4037\b/], ['SCM435', /\bSCM\s?435\b/], ['SS302HQ', /\b(SS|AISI|SAE|SUS|STAINLESS( STEEL)?)?\s?-?\s?302\s?HQ\b/], ['SS316Cu', /\b(SS|AISI|SAE|SUS|STAINLESS( STEEL)?)?\s?-?\s?316\s?CU\b/], ['SS316L', /\b(SS|AISI|SAE|SUS|ST\.?\s?STL\.?|STAINLESS( STEEL)?)\s?-?\s?316(\s?L)?\b|\b316\s?L\b|\b1\.4404\b/], ['SS321', /\b(SS|AISI|SAE|SUS|STAINLESS( STEEL)?)?\s?-?\s?321\b|\b1\.4541\b/], ['SS304', /\b(SS|AISI|SAE|SUS|ST\.?\s?STL\.?|STAINLESS( STEEL)?)\s?-?\s?304\b|\b1\.4301\b/], ['SS410', /\b(SS|AISI|SUS|STAINLESS( STEEL)?)\s?-?\s?410\b/], ['SS420', /\b(SS|AISI|SUS|STAINLESS( STEEL)?)\s?-?\s?420\b/], ['SS430', /\b(SS|AISI|SUS|STAINLESS( STEEL)?)\s?-?\s?430\b/], ['A286', /\bA\s?-?286\b/], ['Inconel718', /\bINCONEL\s?-?\s?718\b|\bALLOY\s?718\b/], ['Monel400', /\bMONEL\s?-?\s?400\b/], ['Ti6Al4V', /\bTI\s?-?\s?6\s?AL\s?-?\s?4\s?V\b/], ['Al2024T4', /\b2024\s?-?\s?T4\b/], ['Al2024O', /\b2024\s?-?\s?O\b/], ['Al5052O', /\b5052\s?-?\s?O\b/], ['Al5056O', /\b5056\s?-?\s?O\b/], ['Al6061T6', /\b6061\s?-?\s?T6\b/], ['Al1100', /\b1100\s?-?\s?(O|H14)\b/], ['CuZn37', /\bCU\s?ZN\s?37\b|\bC27200\b/]];
  for (const [k, n] of [['C1006', '1006'], ['C1008', '1008'], ['C1010', '1010'], ['C1015', '1015'], ['C1018', '1018'], ['C1022', '1022'], ['C1035', '1035'], ['C1038', '1038'], ['C1045', '1045'], ['AISI4140', '4140'], ['AISI4135', '4135'], ['AISI4340', '4340'], ['AISI5140', '5140'], ['AISI52100', '52100'], ['AISI8620', '8620']]) NAMES.push([k, new RegExp(`\\b(AISI|SAE|C|CQ|GR(ADE)?\\.?|ALLOY( STEEL)?)\\s?-?\\s?${n}\\b|MAT[A-Z.]*\\s?[:=-]?\\s?([A-Z]+\\s)*${n}\\b`)]);
  function materialIn(texts) { const hit = new Set(); for (const t of texts) { const s = clean(t).toUpperCase(); for (const [k, r] of NAMES) if (r.test(s)) hit.add(k); } return hit.size === 1 ? [...hit][0] : ''; }

  /* ---------------- which body, and what it is ---------------- */
  /* list: [{ mesh in mm, name }]; answers { ok, h, name, thread, material, notes } or { ok: false, why } */
  function pick(list, texts = []) {
    const R = Reader(), tried = []; for (const q of list) { try { const form = R.read(q.mesh); tried.push({ ...q, h: form && form.ok === false ? form : R.headed(form), big: Math.abs(form.volume || 0) }); } catch (e) { tried.push({ ...q, h: { ok: false, why: `The solid could not be read (${e.message || e}).` }, big: 0 }); } }
    if (!tried.length) return { ok: false, why: 'There is no solid to read.' };
    tried.sort((a, b) => ((b.h.ok && b.h.part && b.h.part.partKind === 'headed') ? 1 : 0) - ((a.h.ok && a.h.part && a.h.part.partKind === 'headed') ? 1 : 0) || b.big - a.big);
    const good = tried.filter((q) => q.h.ok), one = good[0] || tried[0]; if (!one.h.ok) return { ok: false, why: one.h.why, name: one.name };
    const thread = threadOf(one.h, texts), material = materialIn(texts), notes = []; if (tried.length > 1) notes.push(`${tried.length} solids were found: the largest headed one was taken.`);
    if (thread.name) notes.push(thread.from === 'solid' ? `The modelled thread is ${thread.name}${thread.left ? ', left-hand' : ''}.` : `Thread ${thread.name}: from a text of the drawing.`); if (thread.odd) notes.push('The modelled thread fits no size of the tables: the blank diameter is taken from its volume.'); if (material) notes.push('The material was taken from a text of the drawing: check it.');
    return { ok: true, h: one.h, name: one.name, thread, material, notes };
  }
  /* sizes in plain words */
  function words(h) {
    const p = h.part, f = (v) => +(+v).toFixed(2);
    const shapeWord = p.headShape === 'bihex' ? `12-point ${f(p.headD)} AF` : p.headShape === 'hex' ? `hexagon ${f(p.headD)} across flats` : `round Ø${f(p.headD)}`;
    const o = [p.partKind && p.partKind !== 'headed' ? `${p.partKind[0].toUpperCase() + p.partKind.slice(1)}: ${shapeWord}, ${f(p.headH)} high` : `Head: ${shapeWord}, ${f(p.headH)} high`];
    if (p.boreD > 0) o.push(`Through bore: Ø${f(p.boreD)}`);
    if (p.flangeD > 0) o.push(`Flange: Ø${f(p.flangeD)}, ${f(p.flangeH)} at the edge${p.flangeConeDeg ? `, top ${f(p.flangeConeDeg)}°` : ''}`);
    if (p.recess) o.push(`Recess: ${p.recess.kind === 'hex' ? `hexagon ${f(p.recess.af)}` : `Ø${f(p.recess.d)}`}, ${f(p.recess.depth)} deep`);
    if (h.steps.length) o.push(`Shank: ${h.steps.map((q) => (q.d ? `Ø${f(q.d)} × ${f(q.l)}` : `Ø${f(q.from)} to Ø${f(q.to)} over ${f(q.l)}`)).join(', then ')}`);
    o.push(`Length ${f(h.length)} mm, volume ${f(h.volume)} mm³`); return o;
  }

  /* ---------------- in the app ---------------- */
  const W = () => window.WebCAD, isPart = (f) => /\.(stp|step)$/i.test(f.name), isPdf = (f) => /\.pdf$/i.test(f.name) || f.type === 'application/pdf'; let waiting = null;
  /* triangles fine enough to tell a radius from a corner, in millimetres */
  function meshOf(e) {
    const k = Ent.mm(); let m = null; if (Kernel.ok() && Kernel.hasBrep(e)) { try { const s = Kernel.shapeOf(e), q = s.mesh({ tolerance: Math.max(1e-4 / k, Kernel.sizeOf(s) * 2e-4), angularTolerance: 0.1 }); m = { v: Array.from(q.vertices), t: Array.from(q.triangles) }; } catch (x) { m = null; } }
    if (!m) m = e.m ? CSG3.transform(e.mesh, e.m) : e.mesh; return k === 1 ? m : { v: m.v.map((x) => x * k), t: m.t };
  }
  const solids = () => W().doc.entities.filter((e) => e.type === 'solid' && e.mesh), wordsOf = (list) => list.filter((e) => ['text', 'mtext', 'dim', 'leader'].includes(e.type) && e.text).map((e) => String(e.text));
  /* the news in the command line, and in the window when it is open: it may cover the command line */
  const no = (api, why) => { api.log(why, 'err'); PTF().refuse(why); };
  function* AUTOSTAGE(api) {
    const wait = Commands.waitFor, old = new Set(W().doc.entities.map((e) => e.id)); let src = waiting, list = null, name = ''; waiting = null; if (src && src.solids) { list = src.solids; src = null; }
    if (!list && !(src && src.name)) { const own = src && src.pick ? [] : solids().filter((e) => W().selection.has(e.id)); if (own.length) list = own; else { api.log('Choose the finished part: a STEP file (.stp, .step) or a drawing in a PDF.', 'muted'); src = yield* wait(window.CadoraPlus2.pickFile('.stp,.step,.pdf,application/pdf')); if (!src) return; } }
    if (!list) {
      name = src.name.replace(/\.[^.]+$/, ''); PTF().refuse('');
      if (isPart(src)) { api.log(`Importing ${src.name}…`, 'muted'); let ents; try { ents = yield* wait(StepExport.readSTEP(src)); } catch (e) { no(api, `Could not import ${src.name}: ${e.message || e}`); return; } for (const e of ents) api.add(e); }
      else if (isPdf(src)) yield* Pdf3D.run(api, new Uint8Array(yield* wait(src.arrayBuffer())), src.name); else { no(api, `${src.name} is neither a STEP file nor a PDF.`); return; }
      list = solids().filter((e) => !old.has(e.id)); if (!list.length) { no(api, isPdf(src) ? 'AUTOSTAGE needs the 3D of the part, and this PDF gave none. Import a STEP file, or make the solid yourself and start AUTOSTAGE with the solid selected.' : 'No solid came out of this file.'); return; }
    }
    if (!Kernel.ok()) yield* wait(Kernel.load()); api.log('Reading the part…', 'muted'); yield* wait(new Promise((f) => setTimeout(f, 20)));
    const news = W().doc.entities.filter((e) => !old.has(e.id)), r = pick(list.slice(0, 40).map((e) => ({ mesh: meshOf(e), name: name || e.name || W().fileName })), wordsOf(news.length ? news : W().doc.entities));
    if (!r.ok) { no(api, `No forging plan: ${r.why}`); return; } api.log(`Read from ${name || 'the solid'}: ${words(r.h).join('. ')}.`); setTimeout(() => PTF().take(r), 0);      // after this command: the drawings are a step of their own for undo
  }
  /* starts the command with a file, with { solids }, or with { pick: true }: a file is asked for in any case */
  function open(what) { waiting = what; W().api.startCommand('AUTOSTAGE'); }
  if (typeof Commands !== 'undefined') { Commands.defs.AUTOSTAGE = [AUTOSTAGE, 'Makes the forging sequence of a headed part by itself: from a STEP file, a PDF or a solid to wire, blows, stage and tool drawings, and presses every blow']; Object.assign(Commands.aliases, { STAGEPLAN: 'AUTOSTAGE', AUTOSEQUENCE: 'AUTOSTAGE' }); }

  return { threadsIn, likeThread, threadOf, materialIn, pick, words, meshOf, open };
})();

if (typeof module !== 'undefined') module.exports = AutoStage;
if (typeof window !== 'undefined') window.AutoStage = AutoStage;
