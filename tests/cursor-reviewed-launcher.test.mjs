import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewCursorArgs,reviewPolicy,selectInvocation} from '../tools/isolation/cursor-reviewed-launcher.mjs';
const config={backend:'/opt/aid/cursor-backend',backendSha256:'a'.repeat(64),offlineLauncher:'/opt/aid/offline',offlineLauncherSha256:'b'.repeat(64),models:['reviewed-model'],allowSourceEgress:true,reviewedIsolation:true,reviewedHostManagedCredentials:true,reviewedDefaultDenyEgress:true};
const argv=['--print','--model','reviewed-model','--output-format','text','--mode','ask','Use installed role .cursor/agents/aid-reviewer.md as your task contract.'];
test('requires explicit model and exact adapter argument shape',()=>{
  assert.deepEqual(reviewCursorArgs(argv,config.models),argv);
  for(const args of [argv.filter((_,i)=>i!==1&&i!==2),argv.map(x=>x==='reviewed-model'?'other':x),[...argv,'--force'],argv.map(x=>x==='ask'?'agent':x)])assert.throws(()=>reviewCursorArgs(args,config.models));
});
test('fails closed without reviewed egress, credentials and executable digest',()=>{
  assert.equal(reviewPolicy(config),config);
  for(const bad of [{reviewedDefaultDenyEgress:false},{reviewedHostManagedCredentials:false},{allowSourceEgress:false},{backendSha256:'unknown'},{models:[]},{extra:true}])assert.throws(()=>reviewPolicy({...config,...bad}));
});
test('independent checks select only offline launcher and no agent fallback',()=>{
  const workspace='/project/.ai-agents/workers/example/checkout';
  const check=selectInvocation(config,'check','node',['--test'],workspace,'src');
  assert.equal(check.executable,config.offlineLauncher);assert.equal(check.env.AID_CHECK_CWD,'src');
  assert.equal(selectInvocation(config,'agent','agent',argv,workspace).executable,config.backend);
  assert.throws(()=>selectInvocation(config,'agent','claude',argv,workspace));
  assert.throws(()=>selectInvocation(config,'check','node',[],workspace,'../outside'));
});
