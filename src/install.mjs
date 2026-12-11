import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const base = fileURLToPath(new URL('../', import.meta.url));
export const version = JSON.parse(fs.readFileSync(path.join(base,'package.json'))).version;
const hash = data => createHash('sha256').update(data).digest('hex');
const agentRoot = path.join(base,'agents');
const roleDirs = () => fs.readdirSync(agentRoot,{withFileTypes:true}).filter(x=>x.isDirectory()&&/^[a-z-]+$/.test(x.name)&&fs.existsSync(path.join(agentRoot,x.name,'agent.md'))).map(x=>x.name).sort();
export const roles = () => roleDirs().map(name=>'aid-'+name+'.md');
const agentSource = name => path.join(agentRoot,name.slice(4,-3),'agent.md');
function safe(root, rel){
 const full=path.resolve(root,rel); if(!full.startsWith(root+path.sep)) throw Error('Unsafe path: '+rel);
 let p=root; for(const seg of path.relative(root,full).split(path.sep)){p=path.join(p,seg);try{if(fs.lstatSync(p).isSymbolicLink())throw Error('Symlink refused: '+p)}catch(e){if(e.code!=='ENOENT')throw e}}
 return full;
}
export function readState(root){return JSON.parse(fs.readFileSync(safe(root,'.ai-agents/manifest.json'),'utf8'))}
export function install(dir, update=false){
 const root=fs.realpathSync(dir); const manifestPath=safe(root,'.ai-agents/manifest.json'); const configPath=safe(root,'.ai-agents/project.json');
 const old=fs.existsSync(manifestPath)?readState(root):null;
 if(update&&!old)throw Error('Run init first');
 if(!update&&old)throw Error('Already installed; use update');
 const files={};const pending=[];
 for(const name of roles()){
  const rel='.opencode/agents/'+name, dest=safe(root,rel), data=fs.readFileSync(agentSource(name));
  if(fs.existsSync(dest)&&hash(fs.readFileSync(dest))!==old?.files?.[rel])throw Error('Existing or locally modified agent preserved: '+rel);
  files[rel]=hash(data);pending.push([dest,data]);
 }
 // Removed upstream roles are deliberately preserved; report rather than delete.
 const retained=Object.keys(old?.files??{}).filter(x=>!Object.hasOwn(files,x));
 for(const rel of retained){safe(root,rel);files[rel]=old.files[rel]}
 for(const [dest,data] of pending){fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,data)}
 fs.mkdirSync(path.dirname(manifestPath),{recursive:true});
 if(!fs.existsSync(configPath))fs.writeFileSync(configPath,JSON.stringify({project:path.basename(root),mode:'development',production:false,githubShipping:false,customAgents:[],maxConcurrentWriters:1,maxRetries:3},null,2)+'\n',{flag:'wx'});
 fs.writeFileSync(manifestPath,JSON.stringify({version,files},null,2)+'\n');
 return {version,installed:pending.length,retained};
}
export function status(dir){const root=fs.realpathSync(dir),m=readState(root);return {version:m.version,managedAgents:Object.keys(m.files).length,modified:Object.entries(m.files).filter(([rel,digest])=>{const p=safe(root,rel);return !fs.existsSync(p)||hash(fs.readFileSync(p))!==digest}).map(([rel])=>rel)}}
export function projectConfig(dir){return JSON.parse(fs.readFileSync(safe(fs.realpathSync(dir),'.ai-agents/project.json'),'utf8'))}
