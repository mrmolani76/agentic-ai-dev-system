import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {applyBatch} from '../core/parallel/apply.mjs';
import {sourceSnapshot} from '../core/parallel/runtime-workspace.mjs';
import {compareSnapshots} from '../core/execution/snapshot.mjs';

function fixture(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'aid-phase18-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const root=path.join(dir,'project');fs.mkdirSync(root);
  fs.writeFileSync(path.join(root,'old.txt'),'original');
  const base=sourceSnapshot(root),events=[];
  const journal={record(work,event){events.push(event);}};
  function worker(name,allowedPaths,edit){
    const reservation={dir:path.join(dir,name)};fs.mkdirSync(reservation.dir);
    const checkout=path.join(reservation.dir,'checkout');fs.cpSync(root,checkout,{recursive:true});
    edit(checkout);const after=sourceSnapshot(checkout);
    return {root:checkout,reservation,after,task:{writer:true,allowedPaths},diff:compareSnapshots(base,after,allowedPaths)};
  }
  return {root,base,events,worker,apply:workers=>applyBatch({root},'work','batch',base,workers,journal)};
}
test('approved file deletion is backed up and nested file addition is integrated',t=>{
  const f=fixture(t),w=f.worker('one',['old.txt','new/nested/file.txt'],p=>{
    fs.unlinkSync(path.join(p,'old.txt'));
    fs.mkdirSync(path.join(p,'new/nested'),{recursive:true,mode:0o700});
    fs.writeFileSync(path.join(p,'new/nested/file.txt'),'added');
  });
  const result=f.apply([w]);
  assert.deepEqual(result.paths.sort(),['new/nested/file.txt','old.txt']);
  assert.equal(fs.existsSync(path.join(f.root,'old.txt')),false);
  assert.equal(fs.readFileSync(path.join(f.root,'new/nested/file.txt'),'utf8'),'added');
  const intent=f.events.find(e=>e.kind==='apply-intent');
  const removed=intent.payload.files.find(e=>e.path==='old.txt');
  assert.equal(removed.next,null);assert.equal(fs.readFileSync(removed.backup,'utf8'),'original');
});
test('new directory shared across workers is refused before source mutation',t=>{
  const f=fixture(t);
  const make=(name)=>f.worker(name,[`new/${name}.txt`],p=>{fs.mkdirSync(path.join(p,'new'),{mode:0o700});fs.writeFileSync(path.join(p,`new/${name}.txt`),name);});
  assert.throws(()=>f.apply([make('a'),make('b')]),/Overlapping integration path/);
  assert.equal(fs.existsSync(path.join(f.root,'new')),false);
});
test('unapproved deletion and empty new directory are refused',t=>{
  const f=fixture(t);
  const w=f.worker('one',[],p=>fs.unlinkSync(path.join(p,'old.txt')));
  assert.throws(()=>f.apply([w]),/scope violation/);
  const empty=f.worker('two',['new/file.txt'],p=>fs.mkdirSync(path.join(p,'new'),{mode:0o700}));
  assert.throws(()=>f.apply([empty]),/Unapproved or empty new directory/);
  assert.equal(fs.readFileSync(path.join(f.root,'old.txt'),'utf8'),'original');
});
