// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Cadora Assistant — message router. Order for every message:
 *   a) local intents (zero tokens): checker, BOM, selection filters, known errors, T2D fast path
 *   b) local docs lookup over the generated help index (zero tokens when confident)
 *   c) LLM only if a and b fail — with the smallest possible prompt for that sub-task.
 * Drawing context (one compact line) is attached ONLY when the message refers to the drawing.
 * Dev mode logs the route and token usage per message. */
'use strict';

(() => {
  const load = (rel, gname) => {
    const g = (typeof window !== 'undefined' && window[gname]) || (typeof globalThis !== 'undefined' && globalThis[gname]);
    if (g) return g;
    try { if (typeof require === 'function') return require(rel); } catch (e) { /* ignore */ }
    return null;
  };
  const Context = load('./context.js', 'WebCADAssistantContext');
  const Select = load('./select.js', 'WebCADAssistantSelect');
  const Checker = load('./checker.js', 'WebCADAssistantChecker');
  const Bom = load('./bom.js', 'WebCADAssistantBom');
  const Errors = load('./errors.js', 'WebCADAssistantErrors');
  const Help = load('./help.js', 'WebCADAssistantHelp');
  const Script = load('./script.js', 'WebCADAssistantScript');

  const CHECKER_RE = /\b(checker|check|validate|audit)\b[^.]*\b(drawing|model|file|for problems|for errors)\b|\bwhat'?s wrong\b[^.]*\bdrawing\b|\bfind\b[^.]*\b(problems|errors|duplicates|issues)\b/i;
  const BOM_RE = /\b(bom|bill of materials|parts list|parts count)\b|\bcount\b[^.]*\b(blocks?|fasteners?|inserts?)\b|\b(blocks?|fasteners?)\b[^.]*\bcount\b/i;
  const HELP_RE = /^\s*(how|what|where|when|can i|please explain|explain|help)\b/i;
  const CREATE_RE = /\b(draw|make|create|build|generate|add)\b[^.]{0,60}\b(circle|rect|line|plate|flange|polygon|slot|hole|arc|ellipse|room|bracket|shaft|gasket|box|square|triangle)\b/i;
  const SCRIPT_RE = /\b(script|automation|macro|program|automate)\b/i;
  const SHAPE_RE = /\b(circle|rect|line|plate|flange|polygon|slot|hole|arc|ellipse|room|bracket|shaft|gasket|square|triangle|profile|fillet|chamfer|extrude|revolve)\b/i;

  const GENERAL_SYSTEM = 'You are the Cadora Assistant in a 2D CAD program. Answer briefly and concretely. Drawing units are mm. If asked to change the drawing and no script was requested, say what command/procedure does it instead of inventing results. Never claim to have changed the drawing.';
  const SCRIPT_SYSTEM = `You write short Cadora automation JavaScript using ONLY this API (cad.*):
${Script ? Script.CAD_METHODS.join(', ') : 'line, circle, arc, rect, pline, polygon, text, mtext, dim, hatch, insert, add, part, part3d, box, cylinder, sphere, extrude, revolve, boolean, view, layer, entities, count, erase, move, copy, rotate, scale, set, select, cmd, script, zoom, log, rad, deg'}
Output ONLY JavaScript code, no markdown fences, no explanation. Use cad.layer(name,color) first when placing objects. Keep it under 30 lines. Points are plain numbers (mm).
Closed profiles with rounded ends (slot, stadium, rounded rect, cap) must be ONE cad.pline(points, true, bulges) call - never separate cad.line/cad.arc calls for one profile. bulge = tan(includedAngle / 4): a semicircle has bulge 1, positive when the arc turns left (counter-clockwise) from its start point. If you use cad.cmd, type PLINE, the points, "A" before arc segments, "L" to return to line segments and "C" at the end to close.`;
  const SELECT_SYSTEM = 'You translate a selection request into ONE Cadora filter line and nothing else. Grammar: SELECT type=circle,line minSize= maxSize= layer= color= text= . Types: circle line arc text mtext pline insert dim hatch ellipse spline solid. Sizes are mm (circle size = diameter). Omit keys you do not know.';
  const ERROR_SYSTEM = 'A Cadora command failed. Reply with ONE short line: the likely cause and the fix. No preamble.';
  const HELP_SYSTEM = 'You answer Cadora help questions briefly, using only the command entries provided. If the entries do not cover the question, say so in one line.';

  function createRouter(deps) {
    const d = deps || {};
    const stats = { handled: 0, local: 0, docs: 0, llm: 0, tokensIn: 0, tokensOut: 0 };
    const dev = () => { try { return d.dev ? !!d.dev() : !!(globalThis.AIProviders && globalThis.AIProviders.isDev && globalThis.AIProviders.isDev()); } catch (e) { return false; } };
    const log = (route, extra) => { if (dev()) console.info(`[Assistant] route=${route}${extra ? ' ' + extra : ''} session in=${stats.tokensIn} out=${stats.tokensOut} llm=${stats.llm}`); };
    const entities = () => (d.getEntities ? d.getEntities() : []);
    const layers = () => (d.getLayers ? d.getLayers() : []);
    const helpIndex = () => (d.helpIndex || (Help && Help.defaultIndex()) || []);
    const contextLine = () => (d.contextLine ? d.contextLine() : (Context && Context.gather ? Context.gather() : ''));
    const refers = (text) => (Context ? Context.refers(text) : false);
    const tryLocalT2D = (text) => {
      if (d.tryLocal) return d.tryLocal(text);
      const L = load('../t2d-local.js', 'WebCADT2DLocal');
      if (!L || !L.tryParse) return null;
      const r = L.tryParse(text);
      return r && r.ok ? r : null;
    };

    function commandMention(text) {
      const idx = helpIndex();
      if (!idx.length) return '';
      const up = String(text || '').toUpperCase();
      const word = (n) => n.length > 1 && !!Help && !Help.tokenize(n).length;      // ARE, DO ... are short names of commands, but in a sentence they are plain words
      for (const e of idx) {
        if (new RegExp(`\\b${e.name}\\b`).test(up)) return e.name;
        for (const a of e.aliases || []) if (!word(a) && new RegExp(`\\b${a}\\b`).test(up)) return e.name;
      }
      return '';
    }

    function classify(text) {
      const t = String(text || '').trim();
      if (!t) return { route: 'empty' };
      if (CHECKER_RE.test(t)) return { route: 'checker' };
      if (BOM_RE.test(t)) return { route: 'bom' };
      const filter = Select ? Select.parseSelect(t) : null;
      if (filter) return { route: 'select', filter };
      if (Errors && Errors.looksLikeError(t)) {
        const fix = Errors.matchError(t);
        if (fix) return { route: 'error-known', fix, cmd: Errors.extractCommand(t) };
        return { route: 'error-unknown', cmd: Errors.extractCommand(t) || commandMention(t), error: t };
      }
      if (HELP_RE.test(t) || /\bwhat does\b/i.test(t) || (/\?/.test(t) && commandMention(t))) return { route: 'help', query: t };
      const local = tryLocalT2D(t);
      if (local) return { route: 't2d-local', built: local };
      if (SCRIPT_RE.test(t)) return { route: 'llm-script' };
      if (CREATE_RE.test(t)) return { route: 't2d-create' };
      if (/\b(select|pick|choose|filter)\b/i.test(t)) return { route: 'llm-select' };
      return { route: 'llm' };
    }

    async function completeLLM(system, prompt, maxTokens) {
      if (d.completeLLM) {
        const r = await d.completeLLM({ system, prompt, maxTokens: maxTokens || 300 });
        const u = (r && r.usage) || null;
        if (u) { if (u.input != null) stats.tokensIn += u.input; if (u.output != null) stats.tokensOut += u.output; }
        stats.llm++;
        return (r && r.text != null) ? String(r.text) : String(r || '');
      }
      const P = globalThis.AIProviders;
      if (!P || !P.complete) throw new Error('No AI provider is configured. Open AI settings (⚙) to pick a provider and model.');
      const before = P.sessionUsage ? P.sessionUsage() : null;
      const text = await P.complete({ system, messages: [{ role: 'user', text: prompt }], maxTokens: maxTokens || 300, temperature: 0 });
      if (before && P.sessionUsage) {
        const after = P.sessionUsage();
        stats.tokensIn += Math.max(0, (after.input || 0) - (before.input || 0));
        stats.tokensOut += Math.max(0, (after.output || 0) - (before.output || 0));
      }
      stats.llm++;
      return String(text || '');
    }

    async function generateT2D(text) {
      const ctx = refers(text) ? contextLine() : '';
      if (d.generateDSL) return d.generateDSL(text, { context: ctx });
      const V = globalThis.WebCADAIValidate;
      if (!V || !V.generateDSL) throw new Error('Text-to-Drawing is not loaded.');
      let res = await V.generateDSL(text, d.history || [], { context: ctx });
      if (res && res.ok && res.hasX && res.checks && !res.checks.ok && res.checks.mismatches.length && V.repairDSL) {
        const fixed = await V.repairDSL(res.dsl, res.checks.mismatches, {});
        if (fixed && fixed.ok) res = fixed;
      }
      return res;
    }

    async function handle(text) {
      const t = String(text || '').trim();
      stats.handled++;
      const c = classify(t);
      try {
        switch (c.route) {
          case 'empty': return { route: 'empty' };
          case 'checker': {
            const issues = Checker.check(entities());
            stats.local++; log('checker', `issues=${issues.length}`);
            return { route: 'checker', issues, counts: Checker.summary(issues) };
          }
          case 'bom': {
            const bom = Bom.computeBom(entities());
            stats.local++; log('bom', `rows=${bom.rows.length}`);
            return { route: 'bom', rows: bom.rows, total: bom.total, csv: Bom.toCSV(bom.rows) };
          }
          case 'select': {
            const matched = Select.applyFilter(entities(), layers(), c.filter);
            stats.local++; log('select', `matched=${matched.length}`);
            return { route: 'select', filter: c.filter, matched, ids: matched.map((e) => e.id).filter((v) => v != null) };
          }
          case 'error-known': {
            stats.local++; log('error-known', c.cmd || '');
            return { route: 'error-known', fix: c.fix, cmd: c.cmd };
          }
          case 'error-unknown': {
            const reply = await completeLLM(ERROR_SYSTEM, `Command: ${c.cmd || '(unknown)'}\nError: ${c.error}`, 200);
            log('llm-error', c.cmd || '');
            return { route: 'llm-error', reply: reply.trim(), cmd: c.cmd };
          }
          case 'help': {
            const hits = Help.search(c.query, helpIndex());
            if (Help.confident(hits)) {
              stats.docs++; log('docs', hits[0].entry.name);
              return { route: 'docs', answer: Help.formatEntry(hits[0].entry), entry: hits[0].entry, hits };
            }
            const ctx = hits.length ? hits.map((h) => Help.formatEntry(h.entry)).join('\n') : '(no matching commands)';
            const reply = await completeLLM(HELP_SYSTEM, `Entries:\n${ctx}\n\nQuestion: ${c.query}`, 300);
            log('llm-help', hits.length ? hits[0].entry.name : '');
            return { route: 'llm-help', reply: reply.trim(), hits };
          }
          case 't2d-local': {
            stats.local++; log('t2d-local');
            return { route: 't2d-local', built: c.built };
          }
          case 't2d-create': {
            const built = await generateT2D(t);
            if (!built || !built.ok) { log('t2d-llm-failed'); return { route: 'error', errors: (built && built.errors) || ['Text-to-Drawing failed.'], raw: built && built.dsl }; }
            stats.llm++; log('t2d-llm');
            return { route: 't2d-llm', built };
          }
          case 'llm-script': {
            const prompt = refers(t) ? `${t}\nDrawing: ${contextLine()}` : t;
            const reply = await completeLLM(SCRIPT_SYSTEM, prompt, 300);
            const code = reply.replace(/^```(?:js|javascript)?\s*/i, '').replace(/\s*```\s*$/i, '').trim();
            const validation = Script ? Script.validateScript(code) : { ok: false, problems: ['validator unavailable'] };
            log('llm-script', validation.ok ? 'valid' : `rejected: ${validation.problems[0] || ''}`);
            return { route: 'llm-script', script: code, validation };
          }
          case 'llm-select': {
            const prompt = refers(t) ? `${t}\nDrawing: ${contextLine()}` : t;
            const reply = await completeLLM(SELECT_SYSTEM, prompt, 100);
            const line = reply.split('\n').map((l) => l.trim()).find((l) => /^SELECT\b/i.test(l)) || reply.trim();
            const filter = Select ? Select.parseFilterLine(line) : null;
            log('llm-select', filter ? Select.describe(filter) : 'unparsed');
            if (!filter) return { route: 'llm-select-failed', reply: reply.trim() };
            const matched = Select.applyFilter(entities(), layers(), filter);
            return { route: 'llm-select', filter, matched, ids: matched.map((e) => e.id).filter((v) => v != null) };
          }
          default: {
            if (CREATE_RE.test(t) || SHAPE_RE.test(t)) {
              const built = await generateT2D(t);
              if (built && built.ok) { stats.llm++; log('t2d-llm'); return { route: 't2d-llm', built }; }
            }
            const prompt = refers(t) ? `${t}\nDrawing: ${contextLine()}` : t;
            const reply = await completeLLM(GENERAL_SYSTEM, prompt, 300);
            log('llm');
            return { route: 'llm', reply: reply.trim() };
          }
        }
      } catch (e) {
        if (Context && Context.noteError) Context.noteError((e && e.message) || String(e));
        log('error', (e && e.message) || String(e));
        return { route: 'error', errors: [String((e && e.message) || e)] };
      }
    }

    return {
      classify, handle,
      stats: () => ({ ...stats }),
      localPercent: () => (stats.handled ? Math.round(((stats.local + stats.docs) / stats.handled) * 1000) / 10 : 0),
      avgTokensPerLLMCall: () => (stats.llm ? Math.round(((stats.tokensIn + stats.tokensOut) / stats.llm) * 10) / 10 : 0),
      reset: () => { stats.handled = stats.local = stats.docs = stats.llm = stats.tokensIn = stats.tokensOut = 0; },
    };
  }

  const api = { createRouter };
  const g = typeof window !== 'undefined' ? window : globalThis;
  g.WebCADAssistantRouter = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
