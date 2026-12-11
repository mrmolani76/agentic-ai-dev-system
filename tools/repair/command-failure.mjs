#!/usr/bin/env node
import fs from 'node:fs';
import {status,projectConfig} from '../../src/install.mjs';
import {assertDevelopmentPolicy} from '../../src/rulebook.mjs';
import {WorkflowEngine} from '../../core/workflow/engine.mjs';
import {WorkTracker} from '../../core/tracking/tracker.mjs';
import {ExecutionRunner} from '../../core/execution/runner.mjs';
import {CommandFailureRepair} from '../../core/repair/command-failure.mjs';
let engine;
try{
  const [work,scope,run,confirm,...extra]=process.argv.slice(2);
  if(!work||!scope||!run||confirm!=='--confirmed-isolated-and-failure-reviewed'||extra.length)throw Error('Usage: node command-failure.mjs WORK PATHS.json CHECK_RUN --confirmed-isolated-and-failure-reviewed');
  const root=process.cwd(),s=status(root),config=projectConfig(root);
  assertDevelopmentPolicy(config);
  if(s.modified.length||!s.rulebookInstalled)throw Error('Review installed rules and agents');
  const paths=JSON.parse(fs.readFileSync(scope,'utf8'));
  engine=new WorkflowEngine(root);
  const runner=new ExecutionRunner(engine,new WorkTracker(engine),{variant:s.variant,config});
  const result=await new CommandFailureRepair(runner,{reviewedRun:run}).run(work,paths,{confirmedIsolated:true});
  console.log(JSON.stringify(result,null,2));
  if(result.state!=='verified')process.exitCode=1;
}catch(e){console.error(e.message);process.exitCode=1;}finally{engine?.close();}
