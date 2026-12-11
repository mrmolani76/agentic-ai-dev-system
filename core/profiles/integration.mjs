import {digestJSON} from '../verification/gates.mjs';
import {CheckRegistry} from '../verification/registry.mjs';
import {acquireGuard,releaseGuard} from '../security/guard.mjs';
import {resolveForProject,planChecks} from './resolve.mjs';
export function profileProposal(root,work=null){
  const profiles=resolveForProject(root);const checks=planChecks(root,work).checks.map(c=>({...c,id:digestJSON(c)}));
  return {work,profiles,checks,proposalDigest:digestJSON({profiles,checks})};
}
export function registerProfileChecks(engine,work,review){
  const guard=acquireGuard(engine,'profile-check-registration',work);
  try{
    engine.status(work);const p=profileProposal(engine.root,work);
    if(review?.proposalDigest!==p.proposalDigest||!Array.isArray(review.checks)||!review.checks.length)throw Error('Review exact current profile proposal first');
    const registry=new CheckRegistry(engine),ids=new Set();
    if(!review.checks.some(c=>c.required===true))throw Error('At least one independent required check must be selected');
    return engine.tx(()=>{const checks=review.checks.map(c=>{
      if(typeof c.required!=='boolean'||ids.has(c.id))throw Error('Duplicate or invalid reviewed check');ids.add(c.id);
      const candidate=p.checks.find(x=>x.id===c.id);if(!candidate)throw Error('Unknown candidate');
      const id='profile-'+digestJSON({work,candidate,required:c.required});
      const existing=engine.db.prepare('SELECT 1 FROM check_definitions WHERE id=?').get(id);
      const def={id,work,kind:candidate.kind,argv:candidate.argv,required:c.required,acceptanceCriteria:candidate.acceptanceCriteria,expectedArtifacts:c.expectedArtifacts??[]};
      if(existing){const old=registry.get(id);if(JSON.stringify(old.expectedArtifacts)!==JSON.stringify(def.expectedArtifacts))throw Error('Artifact scope changed; use separately reviewed check definition');return {id,existing:true};}
      return registry.register(def);
    });engine.event(work,null,'profile-checks-registered',{proposalDigest:p.proposalDigest,checks:checks.map(c=>c.id)});return {work,checks};});
  }finally{releaseGuard(engine,guard);}
}
