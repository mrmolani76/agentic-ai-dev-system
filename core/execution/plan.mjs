import {coreRoles,rolePolicy,customBinding,checkPlanRoles} from '../roles/registry.mjs';
export const writerRoles = new Set(['backend','frontend','database','debugger','devops','documentation']);
export const finalRoles = ['tester','reviewer','security'];
const validId = s => typeof s === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(s);
const str = (s, n=16000) => typeof s === 'string' && s.trim() && s.length <= n;
const protectedPart = /^(?:\.git|\.ai-agents|\.claude|\.cursor|\.opencode|\.codex|\.agents|\.env(?:\..*)?|node_modules|work|AGENTS\.md|CLAUDE\.md|\.gitignore|\.gitmodules|\.npmrc|\.netrc|\.ssh|\.aws|\.github)$/i;
export function validPath(p) {
  return typeof p==='string' && p.length>0 && p.length<=512 && !/[\\:<>"|?*\x00-\x1f\x7f]/.test(p) && !p.startsWith('/') && p.split('/').every(x=>x && x!=='.' && x!=='..' && !/[. ]$/.test(x) && !/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(x) && !protectedPart.test(x) && !/\.(?:pem|key|p12|pfx)$/i.test(x));
}
export function selectRoles(instruction) {
  if(!str(instruction))throw Error('Instruction required');
  const rules=[['database',/database|migration|schema|sql|postgres|mysql|डेटाबेस/i],['backend',/api\b|backend|server|endpoint|auth|business logic|बैकएंड/i],['frontend',/frontend|react|next\.js|nuxt|vue|screen|page|form|फ्रंटएंड/i],['ui-ux',/design|layout|accessibility|ui\b|ux\b|डिजाइन/i],['debugger',/bug|fix|regression|debug|बग/i],['devops',/local build|ci\b|docker|devops/i],['documentation',/documentation|readme|docs\b/i],['performance',/performance|latency|slow|optimi[sz]/i]];
  return rules.filter(([,re])=>re.test(instruction)).map(([r])=>r);
}
export function propose({instruction,roles,scopes={},customAgents=[]},config={}) {
  if(!str(instruction))throw Error('Instruction required');
  if(!scopes || typeof scopes!=='object'||Array.isArray(scopes))throw Error('Invalid scopes');
  const policy=rolePolicy(config);
  const chosen=roles??selectRoles(instruction);
  if(!Array.isArray(customAgents)||customAgents.length>30||new Set(customAgents).size!==customAgents.length)throw Error('Invalid custom agent selection');
  if(!Array.isArray(chosen)||chosen.some(r=>!coreRoles.includes(r)||['supervisor','analyst','architect',...finalRoles].includes(r)))throw Error('Invalid specialist roles');
  if(Object.keys(scopes).some(r=>!chosen.includes(r)||!writerRoles.has(r)))throw Error('Scope for unselected or read-only role');
  const unique=[...new Set(chosen)], tasks=[];
  const add=(role,objective,deps,writer=false,allowedPaths=[])=>tasks.push({id:role,role,objective,deps,writer,allowedPaths});
  add('analyst','Analyze request; identify acceptance criteria and unknowns.',[]);
  add('architect','Design a minimal solution and identify dependencies and risks.',['analyst']);
  let prev='architect';
  for(const role of unique.filter(r=>r==='ui-ux')){add(role,'Review interaction and accessibility requirements.',[prev]);prev=role;}
  for(const role of unique.filter(r=>writerRoles.has(r))){add(role,'Implement only your assigned role requirements and exact approved paths; record evidence.',[prev],true,scopes[role]??[]);prev=role;}
  if(unique.includes('performance'))add('performance','Independently assess performance and record observed evidence.',[prev]);
  for(const id of customAgents){
    const binding=customBinding(policy,id),m=policy.profiles.get(id);
    tasks.push({id:'custom-'+id,role:m.baseRole,objective:'Perform the reviewed read-only specialization; report evidence without editing or delegating.',deps:[prev],writer:false,allowedPaths:[],customAgent:binding});
  }
  const deps=tasks.map(t=>t.id);
  for(const role of finalRoles)add(role,'Independently verify request acceptance criteria and all changes. Report missing checks as blocked.',deps);
  return checkPlanRoles(config,{instruction,tasks});
}
export function validatePlan(plan) {
  if(!plan||!str(plan.instruction)||!Array.isArray(plan.tasks)||!plan.tasks.length||plan.tasks.length>80)throw Error('Invalid execution plan');
  const ids=new Set();
  for(const t of plan.tasks){
    if(!t||!validId(t.id)||ids.has(t.id)||!coreRoles.includes(t.role)||t.role==='supervisor'||!str(t.objective,8000)||!Array.isArray(t.deps)||t.deps.some(d=>!validId(d))||new Set(t.deps).size!==t.deps.length||typeof t.writer!=='boolean'||!Array.isArray(t.allowedPaths)||t.allowedPaths.length>100||t.allowedPaths.some(p=>!validPath(p))||new Set(t.allowedPaths).size!==t.allowedPaths.length)throw Error('Invalid execution task');
    if(t.writer!==writerRoles.has(t.role)||(!t.writer&&t.allowedPaths.length)|| (t.writer&&!t.allowedPaths.length))throw Error('Writer requires exact approved paths; read-only roles cannot write: '+t.id);
    if(t.customAgent!==undefined){const b=t.customAgent;if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).sort().join(',')!=='digest,id'||typeof b.id!=='string'||!/^[a-z][a-z0-9-]{0,39}$/.test(b.id)||typeof b.digest!=='string'||!/^[a-f0-9]{64}$/.test(b.digest)||!'ui-ux performance'.split(' ').includes(t.role)||t.writer)throw Error('Invalid custom role binding');}
    ids.add(t.id);
  }
  // Existing workflow engine verifies dependency cycles and independent final gates.
  return {instruction:plan.instruction,tasks:plan.tasks.map(({id,role,objective,deps,writer,allowedPaths,customAgent})=>({id,role,objective,deps,writer,allowedPaths,...(customAgent===undefined?{}:{customAgent:{id:customAgent.id,digest:customAgent.digest}})}))};
}
