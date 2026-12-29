// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Which equation solver CalculiX uses. Every build of CalculiX brings its own ones, and picks one by itself. With friction the equations
 * are not symmetric, and in some builds the solver that is picked then gives wrong displacements: the job stops within the first
 * steps, while a job without friction is right. So: a job that dies at the very beginning is asked again with SPOOLES, then with the
 * iterative solver. The first one that gets through is kept. It is never changed in the middle of a job that runs.
 * Pure (webcad/tests/fea-solve.test.js); run(text, seconds) -> answer of the desktop app. */
'use strict';

const FeaSolve = (() => {
  const METHODS = [{ key: '', name: 'its own choice' }, { key: 'SPOOLES', name: 'SPOOLES' }, { key: 'ITERATIVE SCALING', name: 'the iterative solver' }], EARLY = 0.05;
  let use = 0, sure = false;
  const withSolver = (text, key) => (key ? String(text).replace(/^\*STATIC(?!.*SOLVER=)([^\n]*)$/gm, `*STATIC, SOLVER=${key}$1`) : text);
  const reach = (r) => (r && r.forces && r.forces.length ? r.forces.reduce((m, p) => Math.max(m, p.time || 0), 0) : (r && r.last_time) || 0);
  async function ask(run, text, seconds, say = () => {}) {
    let best = null, first = null, at = use;
    for (let n = 0; n < METHODS.length; n++) {
      const i = (use + n) % METHODS.length; let r = null;
      try { r = await run(withSolver(text, METHODS[i].key), seconds); } catch (e) { if (/cancel|timed out|failed to launch|not found|not set/i.test(String(e))) throw e; if (!first) first = e; }
      if (r && (!best || reach(r) > reach(best) + 1e-9)) { best = r; at = i; }
      if (r && (sure || reach(r) > EARLY)) break;
      if (sure) break;      // this solver has already worked: the fault lies in the job
      if (n + 1 < METHODS.length) say(`CalculiX stopped at the very beginning with ${METHODS[i].name}. Trying ${METHODS[(use + n + 1) % METHODS.length].name}...`);
    }
    if (!best) throw first || new Error('CalculiX gave no answer');
    if (reach(best) > EARLY) { if (at !== use) say(`${METHODS[at].name} works with this CalculiX and is used from now on.`); use = at; if (/^\*FRICTION/m.test(text)) sure = true; }
    return best;
  }
  return { METHODS, withSolver, reach, ask, reset() { use = 0; sure = false; }, state: () => ({ solver: METHODS[use].name, sure }) };
})();

if (typeof module !== 'undefined') module.exports = FeaSolve;
if (typeof window !== 'undefined') window.FeaSolve = FeaSolve;
