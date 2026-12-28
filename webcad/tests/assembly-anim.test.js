// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Unit tests for Assembly Animation pure math engine (webcad/js/assembly-anim.js).
 * Run with: node webcad/tests/assembly-anim.test.js */
'use strict';
const A = require('../js/assembly-anim.js');
let fails = 0;
const near = (a, b, t = 1e-5) => Math.abs(a - b) <= t;
const check = (name, ok, extra = '') => {
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '  ' + extra));
  if (!ok) fails++;
};

// ease
check('ease linear', near(A.ease(0.5, 'linear'), 0.5));
check('ease inout bounds and midpoint', near(A.ease(0, 'inout'), 0) && near(A.ease(1, 'inout'), 1) && near(A.ease(0.5, 'inout'), 0.5));
check('ease in < linear < out at 0.3', A.ease(0.3, 'in') < 0.3 && A.ease(0.3, 'out') > 0.3);
check('ease clamps out-of-range t', near(A.ease(-2, 'linear'), 0) && near(A.ease(3, 'linear'), 1));

// spinOffset keeps solid center fixed in world space
{
  const center = [10, 20, 30];
  const sp = A.spinOffset(center, 'z', Math.PI / 2);
  const rotated = A.rotVec(center, sp.quat);
  const final = [rotated[0] + sp.offset[0], rotated[1] + sp.offset[1], rotated[2] + sp.offset[2]];
  check('spinOffset keeps solid center stationary on 90deg Z spin',
    near(final[0], center[0]) && near(final[1], center[1]) && near(final[2], center[2]),
    JSON.stringify(final));
}

// computeExplodeOffsets
const solids = [
  { id: 1, name: 'Base', center: [0, 0, 0], size: [20, 20, 10] },
  { id: 2, name: 'Bolt', center: [0, 0, 20], size: [6, 6, 15] },
  { id: 3, name: 'Lid', center: [0, 0, 10], size: [20, 20, 5] },
];
{
  const rad = A.computeExplodeOffsets(solids, 'radial', 1);
  check('radial explode pushes top bolt upward and base downward', rad['2'][2] > 0 && rad['1'][2] < 0, JSON.stringify(rad));
  const z = A.computeExplodeOffsets(solids, 'z', 1);
  check('Z explode orders Base < Lid < Bolt along Z', z['1'][2] < z['3'][2] && z['3'][2] < z['2'][2], JSON.stringify(z));
  check('Z explode keeps X and Y at 0', near(z['2'][0], 0) && near(z['2'][1], 0), JSON.stringify(z));
  const single = A.computeExplodeOffsets([solids[0]], 'radial', 1);
  check('single solid explode offset is zero', near(single['1'][0], 0) && near(single['1'][1], 0) && near(single['1'][2], 0));
}

// interpolatePartTrack
{
  const kfs = [
    { partId: 2, t: 0, dx: 0, dy: 0, dz: 50, rotAxis: 'z', rotDeg: 0, opacity: 0.2, visible: true },
    { partId: 2, t: 1, dx: 0, dy: 0, dz: 0, rotAxis: 'z', rotDeg: 720, opacity: 1, visible: true },
  ];
  const m = A.interpolatePartTrack(kfs, 0.5);
  check('interpolatePartTrack interpolates bolt drop and spin', near(m.dz, 25) && near(m.rotDeg, 360) && near(m.opacity, 0.6), JSON.stringify(m));
  check('interpolatePartTrack clamps before t=0', near(A.interpolatePartTrack(kfs, -1).dz, 50));
  check('interpolatePartTrack clamps after t=1', near(A.interpolatePartTrack(kfs, 2).rotDeg, 720));
}

// buildFramePose
{
  const st = A.sanitizeTrack({
    explodeMode: 'z', explodePct: 100, easing: 'linear', reverse: false,
    keyframes: [
      { partId: 2, t: 0, dx: 0, dy: 0, dz: 10, rotAxis: 'z', rotDeg: 0, opacity: 1 },
      { partId: 2, t: 1, dx: 0, dy: 0, dz: 10, rotAxis: 'z', rotDeg: 180, opacity: 0.5 },
    ],
  });
  const p0 = A.buildFramePose(solids, st, 0);
  const p1 = A.buildFramePose(solids, st, 1);
  const b0 = p0.find((p) => p.id === 2), b1 = p1.find((p) => p.id === 2);
  check('buildFramePose starts at zero explode with keyframe offset', near(b0.pz, 10) && near(b0.opacity, 1), JSON.stringify(b0));
  check('buildFramePose combines explode + keyframe + opacity at t=1', b1.pz > b0.pz && near(b1.opacity, 0.5), JSON.stringify(b1));
  const rev = A.buildFramePose(solids, { ...st, reverse: true }, 0);
  check('buildFramePose reverse flips timeline', near(rev.find((p) => p.id === 2).pz, b1.pz));
}

// sanitizeTrack guards invalid values
{
  const s = A.sanitizeTrack({ explodeMode: 'invalid', explodePct: 9999, duration: -5, speed: 99, easing: 'bogus', keyframes: [null, { partId: 1, t: 5, dz: NaN, rotAxis: 'q' }] });
  check('sanitizeTrack clamps and falls back safely',
    s.explodeMode === 'radial' && s.explodePct === 300 && s.duration === 1 && s.speed === 4 && s.easing === 'inout' &&
    s.keyframes.length === 1 && s.keyframes[0].t === 1 && s.keyframes[0].dz === 0 && s.keyframes[0].rotAxis === 'z',
    JSON.stringify(s));
}

console.log(fails ? `${fails} failed` : 'assembly-anim: all passed');
process.exit(fails ? 1 : 0);
