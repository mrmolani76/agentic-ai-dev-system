import {spawnSync} from 'node:child_process';
import {findExecutable} from '../execution/adapters.mjs';

export function assertNoForce(args) {
  if(args.some(a=>a==='-f'||a.startsWith('--force')||a.startsWith('+')))throw Error('Force push refused');
}
export function assertMainOnly(branch) {
  if(branch!=='main')throw Error('Only main is supported; PR/merge/delete disabled');
}
// Trusted operator Git configuration and credential helper are prerequisites.
// Ignore inherited Git overrides; never invoke a shell or repository hooks.
export function git(root,args,{input,remote=false}={}) {
  assertNoForce(args);
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!k.startsWith('GIT_')));
  env.GIT_TERMINAL_PROMPT='0';env.GIT_NO_REPLACE_OBJECTS='1';
  const result=spawnSync(findExecutable('git'),['-C',root,'-c','core.hooksPath=/dev/null','-c','core.fsmonitor=false','-c','protocol.allow=never','-c','protocol.https.allow=always','-c','http.followRedirects=false',...args],{input,env,encoding:'utf8',shell:false,timeout:remote?120000:30000,maxBuffer:4*1024*1024});
  if(result.error||result.signal||result.status!==0)throw Error(`Git ${args[0]} did not finish successfully`);
  return result.stdout;
}
export const nulList=s=>s.split('\0').filter(Boolean);
