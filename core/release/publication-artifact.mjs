import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {git,nulList} from '../delivery/git.mjs';
const MAX=64*1024*1024;
const sha=(algorithm,b)=>createHash(algorithm).update(b).digest('hex');
const field=(b,a,n)=>b.subarray(a,a+n).toString('utf8').split('\0')[0];
function octal(s){s=s.trim();if(!/^[0-7]+$/.test(s))throw Error('Unsupported tar number');const n=parseInt(s,8);if(!Number.isSafeInteger(n))throw Error('Invalid tar number');return n;}
export function packageIdentity(p,tag){
  if(!p||p.private!==false)throw Error('Package must explicitly set private:false in the reviewed signed commit');
  if(typeof p.name!=='string'||!/^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/.test(p.name)||p.name.length>214)throw Error('Unsupported npm package name');
  if(typeof p.version!=='string'||!/^\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?$/.test(p.version)||tag!=='v'+p.version)throw Error('Package version must match the signed tag');
  if(p.publishConfig!==undefined||p.workspaces!==undefined)throw Error('Publish configuration overrides and workspaces are not supported');
  return {name:p.name,version:p.version,distTag:p.version.includes('-')?'next':'latest'};
}
// Only an ordinary bounded npm tarball. No links, PAX overrides, special files,
// duplicate entries or paths outside package/. Every file must match a Git blob.
export function inspectTarball(bytes,tracked,algorithm){
  if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>MAX)throw Error('Artifact size outside limit');
  const tar=gunzipSync(bytes,{maxOutputLength:MAX});let pos=0,manifest=null;const seen=new Set(),files=[];
  while(pos+512<=tar.length){
    const h=tar.subarray(pos,pos+512);pos+=512;
    if(h.every(x=>x===0)){
      if(tar.length-pos<512||!tar.subarray(pos).every(x=>x===0))throw Error('Invalid tar end');
      if(!manifest||!files.length)throw Error('Package manifest missing');return {manifest,files:files.sort()};
    }
    const check=octal(field(h,148,8));let sum=0;for(let i=0;i<512;i++)sum+=i>=148&&i<156?32:h[i];if(sum!==check)throw Error('Tar checksum mismatch');
    const prefix=field(h,345,155),name=(prefix?prefix+'/':'')+field(h,0,100),kind=h[156],size=octal(field(h,124,12));
    if(!name.startsWith('package/')||size>MAX||pos+Math.ceil(size/512)*512>tar.length)throw Error('Invalid tar entry');
    const rel=name.slice(8).replace(/\/$/,'');
    if(!rel&&kind===53&&size===0)continue;
    if(!rel||rel.split('/').some(p=>!p||p==='.'||p==='..'||!/^[-A-Za-z0-9_ .@()+]+$/.test(p))||/^(?:\.git|\.ai-agents|work|node_modules)(?:\/|$)/i.test(rel)||seen.has(rel.toLowerCase())||seen.size>=20000)throw Error('Unsafe or duplicate tar path');
    seen.add(rel.toLowerCase());
    if(kind===53){if(size!==0)throw Error('Invalid directory entry');continue;}
    if(kind!==0&&kind!==48)throw Error('Only ordinary files supported in package');
    const data=tar.subarray(pos,pos+size);pos+=Math.ceil(size/512)*512;
    const entry=tracked.get(rel);const id=createHash(algorithm).update(`blob ${data.length}\0`).update(data).digest('hex');
    if(!entry||entry!==id)throw Error('Artifact file not identical to committed blob: '+rel);
    files.push(rel);if(rel==='package.json')manifest=JSON.parse(data.toString('utf8'));
  }
  throw Error('Truncated tarball');
}
export function reviewedArtifact(root,artifact,head,tag){
  if(typeof artifact!=='string'||!path.isAbsolute(artifact)||fs.realpathSync(artifact)!==artifact||!artifact.endsWith('.tgz'))throw Error('Use an absolute non-symlink .tgz path');
  const rel=path.relative(root,artifact);if(!rel||(!rel.startsWith('..'+path.sep)&&rel!=='..'&&!path.isAbsolute(rel)))throw Error('Artifact must be outside project');
  const fd=fs.openSync(artifact,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);let bytes;
  try{const st=fs.fstatSync(fd);if(!st.isFile()||st.nlink!==1||st.size>MAX||st.mode&0o022||(typeof process.getuid==='function'&&st.uid!==process.getuid()))throw Error('Trusted operator-owned artifact required');bytes=fs.readFileSync(fd);if(bytes.length!==st.size)throw Error('Artifact changed during read');}finally{fs.closeSync(fd);}
  const algorithm=git(root,['rev-parse','--show-object-format']).trim();if(!['sha1','sha256'].includes(algorithm))throw Error('Unknown Git object format');
  const tracked=new Map();for(const line of nulList(git(root,['ls-tree','-r','-z',head]))){const m=/^(?:100644|100755) blob ([a-f0-9]+)\t([\s\S]+)$/.exec(line);if(m)tracked.set(m[2],m[1]);}
  const inspected=inspectTarball(bytes,tracked,algorithm),identity=packageIdentity(inspected.manifest,tag);
  return {bytes,spec:{...identity,artifact,artifactSha256:sha('sha256',bytes),integrity:'sha512-'+createHash('sha512').update(bytes).digest('base64'),filesDigest:sha('sha256',JSON.stringify(inspected.files)),fileCount:inspected.files.length}};
}
