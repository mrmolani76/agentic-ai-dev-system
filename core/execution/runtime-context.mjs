import {rolePolicy,checkTaskRole} from '../roles/registry.mjs';
import {MAX_PROMPT_BYTES} from '../communication/mailbox.mjs';
import {MemoryStore} from '../memory/store.mjs';
import {MemoryRetrieve} from '../memory/retrieve.mjs';
import {ModelRouter} from '../models/router.mjs';
import {ModelBudget} from '../models/budget.mjs';
import {taskPrompt,commandFor} from './adapters.mjs';

// This controller is intentionally opt-in. Neither memory nor routing grants
// authority, expands paths, changes role contracts, or enables remote shipping.
export function prepareRuntimeContext(engine, config, variant, work, task, instruction, context) {
  const specialization=checkTaskRole(rolePolicy(config),task);
  const render=memory=>taskPrompt(work,task,instruction,context.results,context.messages,memory,specialization);
  if(specialization)engine.event(work,task.id,'custom-role-selected',{id:specialization.id,digest:specialization.digest,baseRole:specialization.baseRole});
  // The OpenCode supervisor wrapper also consumes bytes. Check the full argv,
  // not just the inner prompt, before appending optional memory.
  const fits=(prompt,model=null)=>Buffer.byteLength(prompt,'utf8')<=MAX_PROMPT_BYTES &&
    commandFor(variant,task,prompt,{model}).args.every(arg=>Buffer.byteLength(arg,'utf8')<=MAX_PROMPT_BYTES);
  let model=null;
  if(config.runtimeModelRouting===true){
    new ModelBudget(engine).assertWithinBudget(work);
    const decision=new ModelRouter(engine).route({work,task:task.id,role:task.role,client:variant,strictClient:true});
    if(!decision.selected)throw Error('No compatible configured model');
    const {provider,model:identifier}=decision.selected;
    model=variant==='opencode'?`${provider}/${identifier}`:identifier;
  }
  let prompt=render([]);
  if(!fits(prompt,model))throw Error('Prompt exceeds safe budget');
  if(config.runtimeMemory===true){
    const store=new MemoryStore(engine);
    // Filter before ranking: candidates cannot crowd out reviewed records or
    // enter a prompt. Store is scoped to the current project's SQLite state.
    const retrieve=new MemoryRetrieve({list:()=>store.list({status:'approved'})});
    const query=`${task.objective}\n${instruction}`;
    const {results}=retrieve.search(query,{role:task.role,limit:5});
    const accepted=[];
    for(const entry of results){
      if(entry.status!=='approved')continue;
      const next=[...accepted,entry];
      const candidate=render(next);
      if(!fits(candidate,model))continue;
      accepted.push(entry);
      prompt=candidate;
    }
    engine.event(work,task.id,'runtime-memory-selected',{ids:accepted.map(e=>e.id)});
  }
  return {prompt,model};
}
