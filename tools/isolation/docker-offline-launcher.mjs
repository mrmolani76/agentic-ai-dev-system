#!/usr/bin/env node
// Install and review OUTSIDE the target project. This launcher is offline:
// it cannot authenticate to or invoke a cloud model provider by itself.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
const die=()=>{console.error('Isolation launcher refused or failed; inspect container state before retry');process.exitCode=125;};
try{
  if(process.platform!=='linux'||!process.getuid||process.getuid()===0)throw Error('Linux non-root operator required');
  const [flag,workspace,separator,command,...args]=process.argv.slice(2);
  if(flag!=='--workspace'||separator!=='--'||!path.isAbsolute(workspace??'')||!/^[A-Za-z0-9][A-Za-z0-9_.+-]*$/.test(command??''))throw Error('Invalid launcher arguments');
  const checkout=fs.realpathSync(workspace);if(checkout!==workspace||!fs.statSync(checkout).isDirectory()||/[\n\r,]/.test(checkout)||path.basename(checkout)!=='checkout')throw Error('Invalid checkout');
  const self=fs.realpathSync(fileURLToPath(import.meta.url)),configPath=self+'.json';
  const st=fs.lstatSync(configPath);if(!st.isFile()||st.nlink!==1||st.uid!==process.getuid()||(st.mode&0o022))throw Error('Trusted operator config required');
  const config=JSON.parse(fs.readFileSync(configPath,'utf8'));
  if(typeof config.image!=='string'||!/^[-A-Za-z0-9_.:/]+@sha256:[a-f0-9]{64}$/.test(config.image))throw Error('Pinned local image digest required');
  const cwd=process.env.AID_CHECK_CWD??'.';if(cwd!=='.'&&(!/^[A-Za-z0-9_.\/-]+$/.test(cwd)||cwd.split('/').some(p=>!p||p==='.'||p==='..')))throw Error('Invalid working directory');
  const docker='/usr/bin/docker';fs.accessSync(docker,fs.constants.X_OK);
  const name='aid-'+createHash('sha256').update(checkout).digest('hex').slice(0,32);
  const dockerArgs=['--host','unix:///var/run/docker.sock','run','--rm','--pull','never','--name',name,'--label','aid.isolation=offline','--network','none','--ipc','private','--read-only','--cap-drop','ALL','--security-opt','no-new-privileges','--pids-limit','128','--memory','2g','--cpus','2','--user',`${process.getuid()}:${process.getgid()}`,'--tmpfs','/tmp:rw,nosuid,nodev,size=256m','--env','HOME=/tmp','--mount',`type=bind,source=${checkout},target=/workspace`,'--workdir',cwd==='.'?'/workspace':'/workspace/'+cwd,'--entrypoint',command,config.image,...args];
  const child=spawn(docker,dockerArgs,{shell:false,stdio:['ignore','inherit','inherit'],env:{PATH:'/usr/bin:/bin',HOME:'/tmp',LANG:'C.UTF-8',DOCKER_CONFIG:'/tmp/aid-no-docker-config'}});
  child.on('error',die);child.on('close',(code,signal)=>{if(signal||code===125||code===126||code===127||code===null)die();else process.exitCode=code;});
}catch{die();}
