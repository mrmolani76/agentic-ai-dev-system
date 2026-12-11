// Pure state transitions; persistence and runtime integration are separate.
export const roles = Object.freeze(["aid-supervisor","aid-analyst","aid-architect","aid-ui-ux","aid-backend","aid-frontend","aid-database","aid-tester","aid-debugger","aid-reviewer","aid-security","aid-performance","aid-devops","aid-documentation"]);
const gates = ['aid-tester','aid-reviewer','aid-security'];
const states = {
 created:['planned','blocked','cancelled'],
 planned:['running','blocked','cancelled'],
 running:['verifying','blocked','cancelled'],
 verifying:['verified','repairing','blocked','cancelled'],
 repairing:['verifying','blocked','cancelled'],
 verified:[],blocked:[],cancelled:[]
};
const nonempty = x => typeof x==='string' && x.trim().length>0;
export function createWork(id,{performanceRequired=false}={}){
 if(!nonempty(id)||typeof performanceRequired!=='boolean')throw Error('Invalid work');
 return {id,state:'created',repairs:0,requiredGates:[...gates,...(performanceRequired?['aid-performance']:[])],results:{}};
}
export function validateResult(r){
 if(!r||![r.workId,r.taskId,r.summary].every(nonempty)||!roles.includes(r.role)||!['passed','failed','blocked'].includes(r.status))throw Error('Invalid result metadata');
 for(const k of ['changedFiles','evidence','findings','blockers','nextSteps'])if(!Array.isArray(r[k]))throw Error('Missing result array: '+k);
 if(r.status==='passed'&&(!r.evidence.length||r.blockers.length))throw Error('Passed result requires evidence and no blockers');
 return r;
}
export function recordResult(w,r){
 validateResult(r);
 if(w.state!=='verifying'||w.id!==r.workId||!w.requiredGates.includes(r.role))throw Error('Result outside active verification');
 if(Object.hasOwn(w.results,r.role))throw Error('Duplicate gate result');
 return {...w,results:{...w.results,[r.role]:structuredClone(r)}};
}
export function transition(w,next){
 if(!states[w.state]?.includes(next))throw Error('Invalid transition');
 const results=Object.values(w.results);
 if(next==='verified'&&!w.requiredGates.every(role=>w.results[role]?.status==='passed'))throw Error('Required verification missing or failed');
 if(next==='repairing'){
  if(w.repairs>=3)throw Error('Repair limit reached; block work');
  if(!results.some(r=>r.status==='failed')||results.some(r=>r.status==='blocked'))throw Error('Repair requires failed and no blocked gates');
  return {...w,state:next,repairs:w.repairs+1,results:{}};
 }
 return {...w,state:next};
}
