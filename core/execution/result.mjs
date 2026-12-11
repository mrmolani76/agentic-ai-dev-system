import {resultFields} from './adapters.mjs';
import {validPath} from './plan.mjs';
const arrays=['changedFiles','evidence','findings','blockers','nextSteps'];
export function parseResult(raw,work,task){
  let r;try{r=JSON.parse(raw);}catch{throw Error('Malformed agent JSON');}
  if(!r||typeof r!=='object'||Array.isArray(r)||Object.keys(r).length!==resultFields.length||resultFields.some(k=>!Object.hasOwn(r,k)))throw Error('Invalid result fields');
  if(r.workId!==work||r.taskId!==task.id||r.role!=='aid-'+task.role||!['passed','failed','blocked'].includes(r.status)||typeof r.summary!=='string'||!r.summary.trim()||r.summary.length>4000)throw Error('Invalid result identity or status');
  for(const k of arrays)if(!Array.isArray(r[k])||r[k].length>100||r[k].some(s=>typeof s!=='string'||!s.trim()||s.length>4000))throw Error('Invalid result array: '+k);
  if(r.status==='passed'&&(!r.evidence.length||r.blockers.length))throw Error('Passed result requires evidence and no blockers');
  if(r.changedFiles.some(p=>!validPath(p)||!task.allowedPaths.includes(p))||new Set(r.changedFiles).size!==r.changedFiles.length)throw Error('Reported change outside scope');
  if(!task.writer&&r.changedFiles.length)throw Error('Read-only task reported changes');
  return r;
}
