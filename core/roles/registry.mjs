import {createHash} from 'node:crypto';

export const coreRoles=Object.freeze('supervisor analyst architect ui-ux backend frontend database tester debugger reviewer security performance devops documentation task-planner issue-manager pr-manager agent-evaluator workflow-optimizer code-explorer code-simplifier refactor build-error-resolver dependency-manager silent-failure-hunter technical-debt laravel php nuxt vue typescript node-js react next-js python flutter tdd e2e-testing api-testing regression-testing accessibility-testing docker deployment cloud monitoring cross-platform seo product specification-miner knowledge'.split(' '));
const bases=new Set(['ui-ux','performance']);
const mandatory=['analyst','architect','tester','reviewer','security'];
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const validId=x=>typeof x==='string'&&/^[a-z][a-z0-9-]{0,39}$/.test(x)&&!coreRoles.includes(x);

// Operator-owned, inline manifests. No arbitrary executable, native tools,
// instructions file, write grants or gate substitution can be registered.
export function rolePolicy(config={}){
  const manifests=config.customAgents??[],allow=config.delegationAllowlist??coreRoles.filter(r=>r!=='supervisor');
  if(!Array.isArray(manifests)||manifests.length>30||!Array.isArray(allow)||new Set(allow).size!==allow.length||allow.some(r=>!coreRoles.includes(r)||r==='supervisor'))throw Error('Invalid role policy');
  if(mandatory.some(r=>!allow.includes(r)))throw Error('Mandatory planning and verification roles cannot be disabled');
  const profiles=new Map();
  for(const m of manifests){
    if(!m||typeof m!=='object'||Array.isArray(m)||Object.keys(m).sort().join(',')!=='baseRole,guidance,id'||!validId(m.id)||profiles.has(m.id)||!bases.has(m.baseRole)||typeof m.guidance!=='string'||!m.guidance.trim()||m.guidance.length>2000||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(m.guidance))throw Error('Invalid custom agent manifest; only read-only ui-ux/performance specializations supported');
    const normalized={id:m.id,baseRole:m.baseRole,guidance:m.guidance};
    profiles.set(m.id,{...normalized,digest:digest(normalized)});
  }
  return {profiles,allow:new Set(allow)};
}
export function customBinding(policy,id){
  const m=policy.profiles.get(id);
  if(!m||!policy.allow.has(m.baseRole))throw Error('Custom agent not registered or its base role is not delegated: '+id);
  return {id:m.id,digest:m.digest};
}
export function checkTaskRole(policy,task){
  if(!policy.allow.has(task.role))throw Error('Role not allowed by operator delegation policy: '+task.role);
  if(task.customAgent===undefined)return null;
  const b=task.customAgent,m=policy.profiles.get(b.id);
  if(!m||m.digest!==b.digest||m.baseRole!==task.role||task.writer||task.allowedPaths.length)throw Error('Custom agent manifest changed or task exceeds its read-only role; create a new reviewed plan');
  return m;
}
export function checkPlanRoles(config,plan){const policy=rolePolicy(config);for(const task of plan.tasks)checkTaskRole(policy,task);return plan;}
