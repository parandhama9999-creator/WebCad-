// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Runs the pressed head (forge-tools.js) with Cadora's own solver beside the window, so the window stays quick. */
'use strict';
self.window = self;
importScripts('fea-materials.js', 'fea-head.js', 'flow-solver.js', 'forge-tools.js', 'elastic-solver.js', 'coupled-tool-fea.js', 'tool-life.js', 'tool-advice.js', 'forge-after.js');
self.onmessage = async (e) => {
  const { job, mesh } = e.data; try { self.postMessage({ sim: await self.ForgeTools.simulate(job, mesh, null, (q) => self.postMessage({ say: q })) }); } catch (x) { self.postMessage({ error: String((x && x.message) || x) }); }
};
