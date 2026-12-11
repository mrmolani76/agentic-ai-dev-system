import test from 'node:test';
import assert from 'node:assert/strict';
import {runProcess} from '../core/execution/adapters.mjs';
import {forceStopRequested,watchForceStop} from '../core/parallel/force-stop.mjs';

function fixture(){
  let row=null,cancelled=false,fail=false;
  const engine={db:{prepare(sql){assert.match(sql,/worker-force-stop-requested/);return {get(){if(fail)throw Error('read failure');return row;}};}},cancellation(){return cancelled?{work:'work'}:null;}};
  return {engine,event(batch){row={detail:JSON.stringify({batch})};},cancel(){cancelled=true;},fail(){fail=true;}};
}
test('force request requires exact batch and cancellation',()=>{
  const f=fixture();f.event('batch');assert.equal(forceStopRequested(f.engine,'work','batch'),false);
  f.cancel();assert.equal(forceStopRequested(f.engine,'work','other'),false);assert.equal(forceStopRequested(f.engine,'work','batch'),true);
});
test('controller signal aborts on exact request or uncertain state read',()=>{
  const f=fixture(),w=watchForceStop(f.engine,'work','batch');
  try{assert.equal(w.signal.aborted,false);f.cancel();f.event('batch');w.poll();assert.equal(w.signal.aborted,true);}finally{w.close();}
  const g=fixture(),v=watchForceStop(g.engine,'work','batch');try{g.fail();v.poll();assert.equal(v.signal.aborted,true);}finally{v.close();}
});
test('pre-aborted invocation does not launch a process',async()=>{
  const c=new AbortController();c.abort();assert.deepEqual(await runProcess('/nonexistent-launcher',[],{abortSignal:c.signal}),{kind:'uncertain'});
});
