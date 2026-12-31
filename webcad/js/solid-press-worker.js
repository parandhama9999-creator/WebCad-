// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Runs solid-press.js (bricks) or tet-press.js (tetrahedra) beside the window, so the window stays quick. */
'use strict';
self.window = self;
importScripts('fea-materials.js', 'fea-head.js', 'flow-solver.js', 'elastic-solver.js', 'solid-press.js', 'sparse-ldl.js', 'tet-fill.js', 'tet-press.js', 'forge-after.js', 'tool-life.js', 'tool-stress.js');
self.onmessage = async (e) => {
  try { if (e.data.own) self.FeaMaterials.setOwn(e.data.own); self.postMessage({ result: await (e.data.spec.tet ? self.TetPress : self.SolidPress).press(e.data.spec, (q) => self.postMessage({ say: q })) }); } catch (x) { self.postMessage({ error: String((x && x.message) || x) }); }
};
