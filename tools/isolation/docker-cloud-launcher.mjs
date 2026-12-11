#!/usr/bin/env node
// Trusted Linux operator launcher. Install outside the project; pin this entire file.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import https from 'node:https';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';

const providers = Object.freeze({
  anthropic: {host:'api.anthropic.com',route:'/v1/messages',tokenField:'max_tokens'},
  openai: {host:'api.openai.com',route:'/v1/chat/completions',tokenField:'max_completion_tokens'},
});
const own=(obj,key)=>Object.hasOwn(obj,key);
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const bounded=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const inside=(root,p)=>{const rel=path.relative(root,p);return rel===''||(!path.isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+path.sep));};
const exactKeys=(x,keys)=>object(x)&&Object.keys(x).every(k=>keys.includes(k));
const text=x=>typeof x==='string';
const jsonObject=x=>{try{return object(JSON.parse(x));}catch{return false;}};
const allowModel=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,159}$/.test(x);

export function validateCloudPolicy(config){
  if(!exactKeys(config,['image','provider','keyFile','models','maxRequests','maxTokensPerRequest','allowSourceEgress']))throw Error('Unknown cloud policy field');
  if(typeof config.image!=='string'||!/^[-A-Za-z0-9_.:/]+@sha256:[a-f0-9]{64}$/.test(config.image))throw Error('Pinned image digest required');
  if(!own(providers,config.provider)||config.allowSourceEgress!==true)throw Error('Explicit approved provider and source egress required');
  if(!Array.isArray(config.models)||!config.models.length||config.models.length>32||!config.models.every(allowModel)||new Set(config.models).size!==config.models.length)throw Error('Explicit model allowlist required');
  if(!bounded(config.maxRequests,1,64)||!bounded(config.maxTokensPerRequest,1,32768))throw Error('Invalid request/token caps');
  if(typeof config.keyFile!=='string'||!path.isAbsolute(config.keyFile))throw Error('Absolute external API key path required');
  return config;
}
function textBlocks(value,provider){
  if(text(value))return true;
  if(!Array.isArray(value)||value.length>256)return false;
  return value.every(b=>{
    if(exactKeys(b,['type','text'])&&b.type==='text'&&text(b.text))return true;
    if(provider==='anthropic'&&exactKeys(b,['type','id','name','input'])&&b.type==='tool_use'&&text(b.id)&&text(b.name)&&object(b.input))return true;
    if(provider==='anthropic'&&exactKeys(b,['type','tool_use_id','content','is_error'])&&b.type==='tool_result'&&text(b.tool_use_id)&&(b.is_error===undefined||typeof b.is_error==='boolean'))return text(b.content)||(Array.isArray(b.content)&&b.content.every(t=>exactKeys(t,['type','text'])&&t.type==='text'&&text(t.text)));
    return false;
  });
}
function validTool(t,provider){
  if(provider==='anthropic')return exactKeys(t,['name','description','input_schema'])&&text(t.name)&&(t.description===undefined||text(t.description))&&object(t.input_schema);
  return exactKeys(t,['type','function'])&&t.type==='function'&&exactKeys(t.function,['name','description','parameters','strict'])&&text(t.function.name)&&(t.function.description===undefined||text(t.function.description))&&(t.function.parameters===undefined||object(t.function.parameters))&&(t.function.strict===undefined||typeof t.function.strict==='boolean');
}
function validMessage(m,provider){
  if(provider==='anthropic')return exactKeys(m,['role','content'])&&['user','assistant'].includes(m.role)&&textBlocks(m.content,provider);
  if(!exactKeys(m,['role','content','name','tool_calls','tool_call_id'])||!['system','developer','user','assistant','tool'].includes(m.role))return false;
  if(!(textBlocks(m.content,provider)||(m.role==='assistant'&&(m.content===null||m.content===undefined)&&Array.isArray(m.tool_calls))))return false;
  if(m.name!==undefined&&!text(m.name))return false;
  if(m.tool_call_id!==undefined&&(m.role!=='tool'||!text(m.tool_call_id)))return false;
  return m.tool_calls===undefined||(m.role==='assistant'&&Array.isArray(m.tool_calls)&&m.tool_calls.every(t=>exactKeys(t,['id','type','function'])&&t.type==='function'&&text(t.id)&&exactKeys(t.function,['name','arguments'])&&text(t.function.name)&&jsonObject(t.function.arguments)));
}
// Narrow text/local-function API subset: no arbitrary URLs, hosted tools, files,
// image/audio inputs, external connectors, provider-stored state or remote actions.
export function reviewRequest(config,method,url,body){
  const p=providers[config.provider];
  if(method!=='POST'||url!==p.route||!object(body)||!config.models.includes(body.model))throw Error('Request outside provider scope');
  const common=['model','messages','tools','stream','temperature','top_p'];
  const allowed=config.provider==='anthropic'?[...common,'system','max_tokens','stop_sequences','top_k']:[...common,'max_tokens','max_completion_tokens','stop','frequency_penalty','presence_penalty'];
  if(!exactKeys(body,allowed)||!Array.isArray(body.messages)||!body.messages.length||body.messages.length>512||!body.messages.every(m=>validMessage(m,config.provider)))throw Error('Unsupported request shape');
  if(body.system!==undefined&&!textBlocks(body.system,'anthropic'))throw Error('Unsupported system content');
  if(body.tools!==undefined&&(!Array.isArray(body.tools)||body.tools.length>128||!body.tools.every(t=>validTool(t,config.provider))))throw Error('Hosted or unsupported tool refused');
  if(body.stream!==undefined&&typeof body.stream!=='boolean')throw Error('Invalid stream flag');
  const result={...body};
  if(config.provider==='openai'&&own(result,'max_tokens')){
    if(own(result,'max_completion_tokens'))throw Error('Ambiguous token cap');
    result.max_completion_tokens=result.max_tokens;delete result.max_tokens;
  }
  if(!own(result,p.tokenField))result[p.tokenField]=config.maxTokensPerRequest;
  if(!bounded(result[p.tokenField],1,config.maxTokensPerRequest))throw Error('Token cap exceeded');
  return result;
}
function trustedFile(filename,{secret=false,project=null}={}){
  if(!path.isAbsolute(filename)||fs.realpathSync(filename)!==filename||(project&&inside(project,filename)))throw Error('External canonical path required');
  const s=fs.lstatSync(filename),uid=process.getuid();
  if(!s.isFile()||s.nlink!==1||![0,uid].includes(s.uid)||(s.mode&(secret?0o077:0o022))||s.size>65536)throw Error('Unsafe operator file');
  return fs.readFileSync(filename,'utf8');
}
const respond=(res,code)=>{if(!res.headersSent)res.writeHead(code,{'content-type':'application/json','cache-control':'no-store'});res.end('{"error":{"message":"Provider gateway refused or unavailable"}}');};
function createGateway(config,key){
  let requests=0,active=0;const sockets=new Set();
  const server=http.createServer((req,res)=>{
    if(req.method!=='POST'||req.url!==providers[config.provider].route||!String(req.headers['content-type']??'').toLowerCase().startsWith('application/json')||req.headers['content-encoding']||requests>=config.maxRequests||active>=2){req.resume();return respond(res,403);}
    requests++;active++;let released=false;const release=()=>{if(!released){released=true;active--;}};res.once('close',release);
    let bytes=0,chunks=[],upstream=null;const stop=()=>{upstream?.destroy();};res.once('close',stop);
    req.on('error',()=>respond(res,400));
    req.on('data',chunk=>{bytes+=chunk.length;if(bytes>2*1024*1024){chunks=[];respond(res,413);req.destroy();}else chunks.push(chunk);});
    req.on('end',()=>{
      if(res.destroyed||res.writableEnded)return;
      let body;try{body=JSON.stringify(reviewRequest(config,req.method,req.url,JSON.parse(Buffer.concat(chunks).toString('utf8'))));}catch{return respond(res,400);}
      chunks=[];const p=providers[config.provider];
      const headers={'content-type':'application/json','content-length':Buffer.byteLength(body),'accept':'application/json, text/event-stream'};
      if(config.provider==='anthropic'){headers['x-api-key']=key;headers['anthropic-version']='2023-06-01';}else headers.authorization='Bearer '+key;
      // No redirects or user-selected host, path, headers, proxy, TLS settings.
      upstream=https.request({hostname:p.host,port:443,path:p.route,method:'POST',headers,timeout:120000,rejectUnauthorized:true,agent:false},reply=>{
        if(reply.statusCode<200||reply.statusCode>=300){reply.destroy();return respond(res,502);}
        const type=String(reply.headers['content-type']??'').split(';')[0].trim().toLowerCase();
        if(!['application/json','text/event-stream'].includes(type)){reply.destroy();return respond(res,502);}
        let size=0;res.writeHead(reply.statusCode,{'content-type':type,'cache-control':'no-store'});
        reply.on('data',chunk=>{size+=chunk.length;if(size>16*1024*1024){reply.destroy();res.destroy();}});
        reply.on('error',()=>res.destroy());reply.pipe(res);
      });
      const deadline=setTimeout(()=>upstream.destroy(),180000);upstream.once('close',()=>clearTimeout(deadline));
      upstream.on('timeout',()=>upstream.destroy());upstream.on('error',()=>{if(res.headersSent)res.destroy();else respond(res,502);});upstream.end(body);
    });
  });
  server.requestTimeout=30000;server.headersTimeout=10000;server.maxConnections=8;
  server.on('connection',socket=>{sockets.add(socket);socket.setTimeout(180000,()=>socket.destroy());socket.once('close',()=>sockets.delete(socket));});
  return {server,close(){for(const socket of sockets)socket.destroy();server.close();}};
}
const waitListening=(server,socket)=>new Promise((resolve,reject)=>{server.once('error',reject);server.listen(socket,()=>{server.removeListener('error',reject);resolve();});});
function dockerRun(args){return new Promise((resolve,reject)=>{
  const child=spawn('/usr/bin/docker',args,{shell:false,stdio:['ignore','inherit','inherit'],env:{PATH:'/usr/bin:/bin',HOME:'/tmp',LANG:'C.UTF-8',DOCKER_CONFIG:'/tmp/aid-no-docker-config'}});
  child.once('error',reject);child.once('close',(code,signal)=>resolve(signal||code===null||[125,126,127].includes(code)?125:code));
});}
export async function main(){
  if(process.platform!=='linux'||!process.getuid||process.getuid()===0)throw Error('Linux non-root operator required');
  const [flag,workspace,separator,command,...args]=process.argv.slice(2);
  if(flag!=='--workspace'||separator!=='--'||!path.isAbsolute(workspace??'')||!/^[A-Za-z0-9][A-Za-z0-9_.+-]*$/.test(command??''))throw Error('Invalid launcher arguments');
  const checkout=fs.realpathSync(workspace);if(checkout!==workspace||!fs.statSync(checkout).isDirectory()||/[\n\r,]/.test(checkout)||path.basename(checkout)!=='checkout')throw Error('Invalid checkout');
  const parts=checkout.split(path.sep),idx=parts.lastIndexOf('.ai-agents');if(idx<2)throw Error('Controller-owned workspace required');const project=parts.slice(0,idx).join(path.sep);
  const self=fs.realpathSync(fileURLToPath(import.meta.url)),config=validateCloudPolicy(JSON.parse(trustedFile(self+'.json',{project})));
  const mode=process.env.AID_SANDBOX_MODE??'agent';if(!['agent','check'].includes(mode))throw Error('Invalid sandbox mode');
  const cwd=process.env.AID_CHECK_CWD??'.';if(cwd!=='.'&&(!/^[A-Za-z0-9_.\/-]+$/.test(cwd)||cwd.split('/').some(p=>!p||p==='.'||p==='..')))throw Error('Invalid working directory');
  if(mode==='agent'&&!['claude','opencode'].includes(command))throw Error('Cloud client not supported by reference gateway');
  if(mode==='agent'&&command==='claude'&&config.provider!=='anthropic')throw Error('Claude gateway requires Anthropic policy');
  const name='aid-'+createHash('sha256').update(checkout).digest('hex').slice(0,32);
  const docker=['--host','unix:///var/run/docker.sock','run','--rm','--pull','never','--name',name,'--label',`aid.isolation=${mode==='check'?'offline':'socket-provider'}`,'--network','none','--ipc','private','--read-only','--cap-drop','ALL','--security-opt','no-new-privileges','--pids-limit','128','--memory','2g','--cpus','2','--user',`${process.getuid()}:${process.getgid()}`,'--tmpfs','/tmp:rw,nosuid,nodev,size=256m','--env','HOME=/tmp','--mount',`type=bind,source=${checkout},target=/workspace`,'--workdir',cwd==='.'?'/workspace':'/workspace/'+cwd];
  // No socket or key reads for independent check commands.
  if(mode==='check')return dockerRun([...docker,'--entrypoint',command,config.image,...args]);
  const key=trustedFile(config.keyFile,{secret:true,project}).trim();if(!key||key.length>8192||/[\x00-\x20\x7f]/.test(key))throw Error('Invalid provider key');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'aid-gateway-'));fs.chmodSync(dir,0o700);const socket=path.join(dir,'provider.sock');
  const gateway=createGateway(config,key);
  try{
    await waitListening(gateway.server,socket);fs.chmodSync(socket,0o600);
    return await dockerRun([...docker,'--mount',`type=bind,source=${socket},target=/run/aid-provider.sock,readonly`,'--entrypoint','/usr/local/bin/node',config.image,'/usr/local/lib/aid/provider-bridge.mjs',config.provider,command,...args]);
  }finally{gateway.close();try{fs.unlinkSync(socket);}catch(e){if(e.code!=='ENOENT')throw e;}fs.rmdirSync(dir);}
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))main().then(code=>{process.exitCode=code;},()=>{console.error('Cloud isolation refused or uncertain; inspect container state before retry');process.exitCode=125;});
