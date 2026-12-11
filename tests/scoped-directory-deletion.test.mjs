import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {applyBatch} from '../core/parallel/apply.mjs';
import {sourceSnapshot} from '../core/parallel/runtime-workspace.mjs';
import {compareSnapshots} from '../core/execution/snapshot.mjs';

const scope=['obsolete','obsolete/empty','obsolete/nested','obsolete/nested/file.txt','obsolete/a.txt'];
function fixture(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'aid-delete-dir-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const root=path.join(dir,'project');fs.mkdirSync(root);
  fs.mkdirSync(path.join(root,'obsolete/nested'),{recursive:true});
  fs.mkdirSync(path.join(root,'obsolete/empty'));
  fs.writeFileSync(path.join(root,'obsolete/nested/file.txt'),'nested');
  fs.writeFileSync(path.join(root,'obsolete/a.txt'),'original');
  fs.writeFileSync(path.join(root,'keep.txt'),'keep');
  const base=sourceSnapshot(root),events=[];
  const journal={record(work,event){events.push(event);}};
  function worker(name,allowedPaths,edit){
    const reservation={dir:path.join(dir,name)};fs.mkdirSync(reservation.dir);
    const checkout=path.join(reservation.dir,'checkout');fs.cpSync(root,checkout,{recursive:true,preserveTimestamps:true});
    edit(checkout);const after=sourceSnapshot(checkout);
    return {root:checkout,reservation,after,task:{writer:true,allowedPaths},diff:compareSnapshots(base,after,allowedPaths,{allowDirectoryDeletion:true})};
  }
  return {root,base,events,journal,worker,apply:workers=>applyBatch({root},'work','batch',base,workers,journal)};
}
const removeTree=p=>fs.rmSync(path.join(p,'obsolete'),{recursive:true});
test('approved directory deletion removes children first and preserves recovery evidence',t=>{
  const f=fixture(t),w=f.worker('one',scope,removeTree),result=f.apply([w]);
  assert.deepEqual(result.removedDirectories,['obsolete/empty','obsolete/nested','obsolete']);
  assert.deepEqual(result.paths,['obsolete/a.txt','obsolete/nested/file.txt']);
  assert.equal(fs.existsSync(path.join(f.root,'obsolete')),false);
  assert.equal(fs.readFileSync(path.join(f.root,'keep.txt'),'utf8'),'keep');
  const intent=f.events.find(e=>e.kind==='apply-intent').payload;
  assert.deepEqual(intent.removedDirectories.map(d=>d.path),result.removedDirectories);
  assert.equal(intent.removedDirectories.every(d=>d.old.kind==='dir'&&Number.isInteger(d.old.mode)),true);
  assert.equal(fs.readFileSync(intent.files.find(e=>e.path==='obsolete/a.txt').backup,'utf8'),'original');
});
test('directory approval alone or a missing descendant is insufficient',t=>{
  const f=fixture(t);
  for(const [i,allowed] of [['one',['obsolete']],['two',scope.filter(p=>p!=='obsolete/empty')]]){
    const w=f.worker(i,allowed,removeTree);assert.ok(w.diff.violations.length);assert.throws(()=>f.apply([w]),/scope violation/);
  }
  assert.equal(fs.readFileSync(path.join(f.root,'obsolete/a.txt'),'utf8'),'original');
});
test('legacy snapshot comparison still refuses directory deletions',t=>{
  const f=fixture(t),w=f.worker('one',scope,removeTree);
  assert.ok(compareSnapshots(f.base,w.after,scope).violations.includes('obsolete'));
});
test('cross-worker additions inside deleted directories are refused before mutation',t=>{
  const f=fixture(t),a=f.worker('one',scope,removeTree),b=f.worker('two',['obsolete/new.txt'],p=>fs.writeFileSync(path.join(p,'obsolete/new.txt'),'new'));
  assert.throws(()=>f.apply([a,b]),/Overlapping directory deletion/);
  assert.equal(fs.readFileSync(path.join(f.root,'obsolete/a.txt'),'utf8'),'original');
  assert.equal(f.events.some(e=>e.kind==='apply-intent'),false);
});
test('unexpected child during apply is never recursively removed',t=>{
  const f=fixture(t),w=f.worker('one',scope,removeTree),record=f.journal.record;
  f.journal.record=(work,event)=>{record(work,event);if(event.kind==='file-applied'&&event.payload.path==='obsolete/nested/file.txt')fs.writeFileSync(path.join(f.root,'obsolete/nested/unexpected.txt'),'keep');};
  assert.throws(()=>f.apply([w]));
  assert.equal(fs.readFileSync(path.join(f.root,'obsolete/nested/unexpected.txt'),'utf8'),'keep');
  assert.ok(f.events.some(e=>e.kind==='apply-intent'));
  assert.equal(f.events.some(e=>e.kind==='apply-complete'),false);
});
test('worker snapshot drift and omitted removal manifest are refused',t=>{
  const f=fixture(t),w=f.worker('one',scope,removeTree);
  const manifest=w.diff.deletedDirectories;delete w.diff.deletedDirectories;
  assert.throws(()=>f.apply([w]),/audit mismatch/);
  w.diff.deletedDirectories=manifest;fs.mkdirSync(path.join(w.root,'obsolete'));
  assert.throws(()=>f.apply([w]),/snapshot changed/);
  assert.equal(fs.readFileSync(path.join(f.root,'obsolete/a.txt'),'utf8'),'original');
});
