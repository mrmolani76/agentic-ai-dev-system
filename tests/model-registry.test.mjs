import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {WorkflowEngine} from '../core/workflow/engine.mjs';
import {ModelRegistry} from '../core/models/registry.mjs';

test('Codex is accepted as a native model client',t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'aid-model-codex-'));
  const engine=new WorkflowEngine(root);
  t.after(()=>{engine.close();fs.rmSync(root,{recursive:true,force:true});});
  const registry=new ModelRegistry(engine);
  const result=registry.upsert({provider:'openai',model:'codex-test-model',client:'codex'});
  assert.equal(result.updated,false);
  assert.equal(registry.list()[0].client,'codex');
  assert.throws(()=>registry.upsert({provider:'unknown',model:'test',client:'unknown'}),/Unsupported model client/);
});
