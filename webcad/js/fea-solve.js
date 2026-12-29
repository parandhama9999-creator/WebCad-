// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* A second and third way for a CalculiX job that dies.
 * Seen on Windows: the self-test passes, but a job in which one step does not converge at once never recovers. Other builds repeat the step
 * with a smaller one and go on; there the displacements are no numbers any more. So a job that dies at the very beginning is asked again
 *   1. with other steps, so that no step has to be repeated,  2. with SPOOLES,  3. with the iterative solver.
 * The way that gets through is kept for the next jobs, but a later job that dies early tries the others again: a passed self-test proves nothing here.
 * Pure (webcad/tests/fea-solve.test.js); run(text, seconds) -> answer of the desktop app. */
'use strict';

const FeaSolve = (() => {
  const METHODS = [{ key: '', name: 'the usual steps' }, { key: '', steps: 0.5, name: 'half as long steps' }, { key: 'SPOOLES', name: 'SPOOLES' }, { key: 'ITERATIVE SCALING', name: 'the iterative solver' }], EARLY = 0.05;
  let use = 0;
  const withSolver = (text, key) => (key ? String(text).replace(/^\*STATIC(?!.*SOLVER=)([^\n]*)$/gm, `*STATIC, SOLVER=${key}$1`) : text);
  /* first and longest step of every *STATIC, shorter by the factor f */
  const withSteps = (text, f) => (f ? String(text).replace(/^(\*STATIC[^\n]*\n)([^\n]+)$/gm, (all, head, row) => { const v = row.split(',').map((x) => x.trim()); if (v.length < 4 || !v.every((x) => Number.isFinite(+x))) return all; const longest = +v[3] * f; return `${head}${[longest, v[1], Math.min(+v[2], longest / 4), longest].join(', ')}`; }) : text);
  const change = (text, m) => withSteps(withSolver(text, m.key), m.steps);
  const reach = (r) => (r && r.forces && r.forces.length ? r.forces.reduce((m, p) => Math.max(m, p.time || 0), 0) : (r && r.last_time) || 0);
  async function ask(run, text, seconds, say = () => {}) {
    let best = null, first = null, at = use;
    for (let n = 0; n < METHODS.length; n++) {
      const i = (use + n) % METHODS.length; let r = null;
      try { r = await run(change(text, METHODS[i]), seconds); } catch (e) { if (/cancel|timed out|failed to launch|not found|not set/i.test(String(e))) throw e; if (!first) first = e; }
      if (r && (!best || reach(r) > reach(best) + 1e-9)) { best = r; at = i; }
      if (r && reach(r) > EARLY) break;
      if (n + 1 < METHODS.length) say(`CalculiX stopped at the very beginning with ${METHODS[i].name}. Trying ${METHODS[(use + n + 1) % METHODS.length].name}...`);
    }
    if (!best) throw first || new Error('CalculiX gave no answer');
    if (reach(best) > EARLY) { if (at !== use) say(`It went through with ${METHODS[at].name}: used from now on.`); use = at; }
    return best;
  }
  return { METHODS, withSolver, withSteps, reach, ask, reset() { use = 0; }, state: () => ({ way: METHODS[use].name }) };
})();

if (typeof module !== 'undefined') module.exports = FeaSolve;
if (typeof window !== 'undefined') window.FeaSolve = FeaSolve;
