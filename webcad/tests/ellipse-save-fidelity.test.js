'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
global.window = global;
for (const name of ['geometry','mtext','entities','io','dxf2000']) {
  const file = path.resolve(__dirname,'../js',name+'.js');
  require('vm').runInThisContext(require('fs').readFileSync(file,'utf8'),{filename:file});
}
const near = (a,b) => assert.ok(Math.abs(a-b)<1e-8, a+' != '+b);
const base = {type:'ellipse',layer:'0',cx:5,cy:-3,ra:10,rb:20,rot:0.4,trueColor:0};
function roundtrip(e) {
  const result = IO.fromDXF(IO.toDXF2000({layers:[{name:'0',color:7,trueColor:0}],entities:[e],blocks:{}}));
  const got = result.entities[0];
  assert.equal(got.type,'ellipse');
  assert.equal(result.layers[0].trueColor,0);
  assert.equal(got.trueColor,0);
  near(got.ra,20); near(got.rb,10);
  return got;
}
const full = roundtrip(base);
near(full.rot,base.rot+Math.PI/2);
assert.equal(full.a1,undefined);
for(const [a1,a2] of [[0,5e-7],[5.5,0.2],[1,3],[0,Math.PI/2]]) {
  const e = {...base,a1,a2}, got = roundtrip(e);
  assert.notEqual(got.a1,undefined);
  const pts = Ent.ellipsePts(got,96);
  Ent.ellipsePts(e,96).forEach((p,i)=>{near(pts[i].x,p.x); near(pts[i].y,p.y);});
  assert.equal(Ent.closedPolygon(got),null);
  assert.equal(Ent.prims(got).length,96);
  near(Ent.length(e),Ent.length(got));
}
const p={type:'poly3d',pts:[{x:0,y:0,z:0},{x:3,y:4,z:12},{x:3,y:4,z:0}]};
near(Ent.length(p),25); near(Ent.length({...p,closed:true}),30);
console.log('Ellipse DXF, true black and poly3d checks passed');
