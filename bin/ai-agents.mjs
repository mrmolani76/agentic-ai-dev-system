#!/usr/bin/env node
import {install,roles,status,projectConfig} from '../src/install.mjs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {assertDevelopmentPolicy} from '../src/rulebook.mjs';
const [command,...args]=process.argv.slice(2), root=process.cwd();
const usage='ai-agents init [--variant opencode|claude|cursor|codex] | update | variants | list | status | work COMMAND | execution COMMAND | start "task" | memory COMMAND | repair COMMAND | verify COMMAND | approval COMMAND | delivery COMMAND | notify COMMAND | models COMMAND | profiles COMMAND | pipeline COMMAND | onboard plan [--variant NAME] [--module PATH ...] [--package-manager NAME] | release plan WORK | release publication COMMAND';
try{
 switch(command){
 case '--help': case '-h': case 'help': console.log(usage);break;
 case 'init': case 'update': {
  if(args.length && (args.length!==2 || args[0]!=='--variant'))throw Error('Use --variant opencode|claude|cursor|codex');
  console.log(JSON.stringify(install(root,command==='update',args[1]),null,2));break;
 }
 case 'install-recover': {
  if(args.length!==1||args[0]!=='--confirmed-reviewed')throw Error('Review journal and confirm exclusive checkout');
  const {recoverInstall}=await import('../src/install-transaction.mjs');console.log(JSON.stringify(recoverInstall(root,{confirmed:true}),null,2));break;
 }
 case 'onboard': {
  const {onboardingCLI}=await import('../core/onboarding/plan.mjs');
  const plan=onboardingCLI(root,args);console.log(JSON.stringify(plan,null,2));if(plan.state==='blocked')process.exitCode=1;break;
 }
 case 'variants': console.log('opencode\nclaude\ncursor\ncodex');break;
 case 'list': console.log(roles().map(x=>x.replace(/\.md$/,'')).join('\n'));break;
 case 'status': console.log(JSON.stringify(status(root),null,2));break;
 case 'work': {
  assertDevelopmentPolicy(projectConfig(root));
  const run=spawnSync(process.execPath,[fileURLToPath(new URL('../core/workflow/cli.mjs',import.meta.url)),...args],{stdio:'inherit',shell:false,cwd:root});
  if(run.error)throw run.error;process.exitCode=run.status??1;break;
 }
 case 'execution': case 'start': {
  const s=status(root),config=projectConfig(root);if(s.modified.length)throw Error('Managed files modified; review before starting');
  assertDevelopmentPolicy(config);
  if(!s.rulebookInstalled)throw Error('Central rulebook not installed; run update');
  if(command==='start'){
   if(!args.length)throw Error('Usage: ai-agents start "Describe task"');
   const {startProposal}=await import('../core/execution/start-proposal.mjs');
   const {profileProposal}=await import('../core/profiles/integration.mjs');
   const proposal=startProposal(root,args.join(' '),config);
   console.log(JSON.stringify({...proposal,technology:{...profileProposal(root),...proposal.technology}},null,2));break;
  }
  const {executionCLI}=await import('../core/execution/cli.mjs');
  const result=await executionCLI(root,s.variant,config,args);console.log(JSON.stringify(result,null,2));
  if(['blocked','cancelled','recovery-required','waiting','limit-reached','verification-pending'].includes(result.state)||result.projectionError)process.exitCode=1;
  break;
 }
 case 'pipeline': {
  const s=status(root),config=projectConfig(root);assertDevelopmentPolicy(config);
  if(s.modified.length||!s.rulebookInstalled)throw Error('Review installed rules/agents before running');
  const {pipelineCLI}=await import('../core/pipeline/cli.mjs');
  const result=await pipelineCLI(root,s.variant,config,args);console.log(JSON.stringify(result,null,2));
  if(['blocked','cancelled','recovery-required','verification-pending','waiting','limit-reached'].includes(result.state))process.exitCode=1;break;
 }
 case 'release': {
  const config=projectConfig(root);assertDevelopmentPolicy({...config,githubShipping:false});
  if(args[0]==='publication'){const {publicationCLI}=await import('../core/release/publication.mjs');const result=await publicationCLI(root,config,args.slice(1));console.log(JSON.stringify(result,null,2));if(result.status==='uncertain')process.exitCode=1;break;}
  const {releaseCLI}=await import('../core/release/cli.mjs');console.log(JSON.stringify(releaseCLI(root,config,args),null,2));break;
 }
 case 'memory': {
  const config=projectConfig(root);assertDevelopmentPolicy(config);
  const {memoryCLI}=await import('../core/memory/cli.mjs');
  console.log(JSON.stringify(memoryCLI(root,args),null,2));break;
 }
 case 'repair': {
  const config=projectConfig(root);assertDevelopmentPolicy(config);
  const {repairCLI}=await import('../core/repair/cli.mjs');
  const result=await repairCLI(root,config,args);console.log(JSON.stringify(result,null,2));if(['blocked','cancelled','recovery-required','verification-pending'].includes(result.state))process.exitCode=1;break;
 }
 case 'verify': {
  const config=projectConfig(root);assertDevelopmentPolicy(config);
  const {verifyCLI}=await import('../core/verification/cli.mjs');
  console.log(JSON.stringify(await verifyCLI(root,config,args),null,2));break;
 }
 case 'approval': {
  const config=projectConfig(root);assertDevelopmentPolicy({...config,githubShipping:false});
  const {approvalCLI}=await import('../core/approvals/cli.mjs');
  console.log(JSON.stringify(approvalCLI(root,config,args),null,2));break;
 }
 case 'delivery': {
  const config=projectConfig(root);assertDevelopmentPolicy({...config,githubShipping:false});
  const {deliveryCLI}=await import('../core/delivery/cli.mjs');
  console.log(JSON.stringify(deliveryCLI(root,config,args),null,2));break;
 }
 case 'notify': {
  const config=projectConfig(root);assertDevelopmentPolicy(config);
  const {notifyCLI}=await import('../core/notifications/cli.mjs');
  console.log(JSON.stringify(await notifyCLI(root,config,args),null,2));break;
 }
 case 'models': {
  const config=projectConfig(root);assertDevelopmentPolicy(config);
  const {modelsCLI}=await import('../core/models/cli.mjs');
  console.log(JSON.stringify(modelsCLI(root,config,args),null,2));break;
 }
 case 'profiles': {
  const config=projectConfig(root);assertDevelopmentPolicy(config);
  const {profilesCLI}=await import('../core/profiles/cli.mjs');
  console.log(JSON.stringify(profilesCLI(root,config,args),null,2));break;
 }
 default: console.log(usage);if(command)process.exitCode=1;
 }
}catch(e){console.error(e.message);process.exitCode=1}
