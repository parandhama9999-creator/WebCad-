// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Runs every test: all *.test.js files below webcad/tests are found by themselves, plus the two runners listed in EXTRA. A new test only has
 * to be put in the folder. Do not add test steps to .github/workflows: a release cannot be made for a tag whose workflow files differ from
 * those on main, so a workflow file that changes with every new test makes releases fail.
 *
 *   node webcad/tests/run-all.js              all tests, a few at a time
 *   node webcad/tests/run-all.js snap dim-    only tests whose path contains one of the words
 *   JOBS=1 node webcad/tests/run-all.js       one after the other */
'use strict';
const { spawn } = require('child_process'); const fs = require('fs'); const os = require('os'); const path = require('path');
const HERE = __dirname, ROOT = path.join(HERE, '..', '..'), EXTRA = ['t2d-browser-smoke.js', path.join('t2d-parity', 'run.js')], LIMIT = 300000;
const find = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.name === 'node_modules' ? [] : d.isDirectory() ? find(path.join(dir, d.name)) : d.name.endsWith('.test.js') ? [path.join(dir, d.name)] : []));
const words = process.argv.slice(2), rel = (f) => path.relative(ROOT, f).split(path.sep).join('/');
const files = [...find(HERE), ...EXTRA.map((f) => path.join(HERE, f))].filter((f) => !words.length || words.some((w) => rel(f).includes(w))).sort();
const jobs = Math.max(1, +process.env.JOBS || Math.min(3, os.cpus().length - 1)), failed = [];
let next = 0, done = 0;
function run(f) {
  return new Promise((resolve) => {
    const t0 = Date.now(), p = spawn(process.execPath, [f], { cwd: ROOT }); let out = '', late = false;
    const timer = setTimeout(() => { late = true; p.kill('SIGKILL'); }, LIMIT);
    p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
    p.on('error', (e) => { out += e.message; });
    p.on('close', (code) => {
      clearTimeout(timer); const ok = code === 0; done++;
      console.log(`${ok ? 'ok  ' : 'FAIL'} ${String(done).padStart(3)}/${files.length} ${((Date.now() - t0) / 1000).toFixed(0).padStart(3)}s ${rel(f)}`);
      if (!ok) { failed.push(rel(f)); console.log(`${late ? `(stopped after ${LIMIT / 1000} s)\n` : ''}${out.split('\n').filter((l) => !/^PASS|^ok\b/.test(l)).slice(-60).join('\n')}\n`); }
      resolve();
    });
  });
}
(async () => {
  if (!files.length) { console.error('No test matches.'); process.exit(1); }
  await Promise.all(Array.from({ length: jobs }, async () => { while (next < files.length) await run(files[next++]); }));
  console.log(failed.length ? `\n${failed.length} of ${files.length} tests failed:\n  ${failed.join('\n  ')}` : `\nAll ${files.length} tests passed.`);
  process.exit(failed.length ? 1 : 0);
})();
