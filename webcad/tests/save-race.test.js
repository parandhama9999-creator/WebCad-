// Run the actual save handlers with a controllable native write delay.
'use strict';
const assert = require('node:assert/strict');
const vm = require('node:vm');
const source = require('node:fs').readFileSync(require('node:path').join(__dirname,'../js/app.js'),'utf8');
function excerpt(start,end) {
  const i=source.indexOf(start), j=source.indexOf(end,i);
  assert(i>=0 && j>i);
  return source.slice(i,j);
}
let finish;
const discarded=[], noop=()=>{};
const env = {
  console, document:{}, $:()=>({}), esc:String, renderFileTabs:noop, autosave:noop, log:noop,
  tabs:[{id:1},{id:2}], activeTab:0, fileName:'A', doc:{entities:[]}, S:{}, modified:false,
  window:{__TAURI__:{core:{invoke:()=>new Promise(resolve=>{finish=resolve;})}},
    WebCADDesktop:{setDirty:noop, discardBackup:id=>discarded.push(id)}}
};
vm.runInNewContext(excerpt('function setModified(', 'function restore(json)')+
  excerpt('async function writeAs(', 'function saveAsDialog('),env);
const save=()=>env.writeAs({id:'wcad',ext:'json',label:'drawing'},env.fileName,null);
(async()=>{
  env.setModified(true);
  const first=save();
  env.activeTab=1; env.fileName='B'; env.doc={entities:[]}; env.setModified(true);
  finish('/test/first.wcad.json');
  assert.equal(await first,true);
  assert.equal(env.tabs[0].fileName,'first');
  assert.equal(env.tabs[0].modified,false);
  assert.equal(env.fileName,'B');
  assert.equal(env.modified,true);
  assert.equal(env.tabs[1].modified,true);
  assert.deepEqual(discarded,[1]);
  const second=save();
  env.setModified(true);
  assert.equal(await save(),false);
  finish('/test/second.wcad.json');
  assert.equal(await second,false);
  assert.equal(env.modified,true);
  assert.deepEqual(discarded,[1]);
  const cancelled=save(); finish(null);
  assert.equal(await cancelled,false);
  assert.equal(env.modified,true);
  const retry=save(); finish('/test/second.wcad.json');
  assert.equal(await retry,true);
  assert.equal(env.modified,false);
  assert.deepEqual(discarded,[1,2]);
  console.log('Delayed write, tab change, edit, cancellation and retry passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
