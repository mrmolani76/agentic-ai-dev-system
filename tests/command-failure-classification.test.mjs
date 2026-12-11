import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyCheckResult} from '../core/verification/runner.mjs';

test('known nonzero exits are distinguished from audit failures',()=>{
  assert.deepEqual(classifyCheckResult({kind:'exit',code:1}),{outcome:'failed',failureReason:'command-exit'});
  for(const reason of ['scope-violation','artifact-invalid','snapshot-audit-failed']){
    assert.deepEqual(classifyCheckResult({kind:'exit',code:1},reason),{outcome:'failed',failureReason:reason});
    assert.deepEqual(classifyCheckResult({kind:'ok'},reason),{outcome:'failed',failureReason:reason});
  }
});
test('uncertain and unsupported exits are not command repair evidence',()=>{
  for(const result of [null,{kind:'uncertain'},{kind:'timeout'}])assert.equal(classifyCheckResult(result).failureReason,'interrupted');
  for(const code of [0,125,126,127,137,null])assert.equal(classifyCheckResult({kind:'exit',code}).failureReason,'unclassified-exit');
  assert.deepEqual(classifyCheckResult({kind:'ok'}),{outcome:'passed',failureReason:null});
});
