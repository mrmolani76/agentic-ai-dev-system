import fs from 'node:fs';
import {WorkflowEngine} from '../workflow/engine.mjs';
import {WorkTracker} from '../tracking/tracker.mjs';
import {ExecutionRunner} from './runner.mjs';
import {propose} from './plan.mjs';
export async function executionCLI(root,variant,config,args){
  const [cmd,...rest]=args;
  if(cmd==='plan'&&rest.length===1)return propose(JSON.parse(fs.readFileSync(rest[0],'utf8')));
  const e=new WorkflowEngine(root);
  try{
    const tracker=new WorkTracker(e),runner=new ExecutionRunner(e,tracker,{variant,config});
    if(cmd==='create'&&rest.length===1){const result=runner.create(JSON.parse(fs.readFileSync(rest[0],'utf8')));try{tracker.sync();}catch{ return {...result,projectionError:'Work persisted; resolve tracker conflict and run work sync. Do not repeat create.'};}return result;}
    if(cmd==='messages'&&rest.length===1){runner.plan(rest[0]);return {work:rest[0],messages:runner.mailbox.history(rest[0])};}
    if(cmd==='run'&&rest.length===2&&rest[1]==='--confirm-isolated')return await runner.run(rest[0],{confirmedIsolated:true});
    if(cmd==='recover'&&rest.length===3&&rest[2]==='--confirmed-stopped')return runner.recover(rest[0],rest[1],true);
    throw Error('execution plan REQUEST.json | create PLAN.json | run WORK --confirm-isolated | messages WORK | recover WORK TASK --confirmed-stopped');
  }finally{e.close();}
}
