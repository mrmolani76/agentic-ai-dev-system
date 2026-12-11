import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {git,nulList,assertMainOnly} from './git.mjs';
import {validPath} from '../execution/plan.mjs';
import {snapshotDigest,sourceSnapshot} from '../parallel/runtime-workspace.mjs';
import {digestJSON} from '../verification/gates.mjs';
const oid=s=>/^[a-f0-9]{40}$|^[a-f0-9]{64}$/.test(s);
export function remoteURL(root,config){
  const repo=config.githubRepository;
  if(typeof repo!=='string'||!/^[-A-Za-z0-9_.]+\/[-A-Za-z0-9_.]+$/.test(repo)||repo.split('/').some(p=>p==='.'||p==='..'))throw Error('Configure exact githubRepository owner/name');
  const expected=`https://github.com/${repo}`;
  for(const args of [['remote','get-url','--all','origin'],['remote','get-url','--push','--all','origin']]){
    const urls=git(root,args).trim().split('\n');
    if(urls.length!==1||![expected,expected+'.git'].includes(urls[0]))throw Error('Origin must match the reviewed HTTPS GitHub repository');
  }
  return expected+'.git';
}
export function remoteHead(root,url){
  const lines=git(root,['ls-remote','--refs',url,'refs/heads/main'],{remote:true}).trim().split('\n');
  const [sha,ref]=lines[0].split('\t');
  if(lines.length!==1||!oid(sha)||ref!=='refs/heads/main')throw Error('Remote main not found or ambiguous');
  return sha;
}
function approvedPaths(engine,work){
  const row=engine.db.prepare('SELECT spec FROM execution_plans WHERE work=?').get(work);
  if(!row)throw Error('Reviewed execution plan required for delivery');
  return new Set(JSON.parse(row.spec).tasks.filter(t=>t.writer).flatMap(t=>t.allowedPaths));
}
function blobMatches(root,tree,rel,hashAlgo){
  const entries=nulList(git(root,['ls-tree','-z',tree,'--',rel]));
  const target=path.resolve(root,rel);
  if(!entries.length){if(fs.existsSync(target))throw Error('Deleted path still exists');return;}
  const m=/^(100644|100755) blob ([a-f0-9]+)\t([\s\S]+)$/.exec(entries[0]);
  if(entries.length!==1||!m||m[3]!==rel)throw Error('Only normal files supported');
  const st=fs.lstatSync(target);if(!st.isFile()||st.nlink!==1||Boolean(st.mode&0o111)!==(m[1]==='100755'))throw Error('File mode mismatch');
  const bytes=fs.readFileSync(target);
  if(createHash(hashAlgo).update(`blob ${bytes.length}\0`).update(bytes).digest('hex')!==m[2])throw Error('Staged content differs from verified source bytes');
}
export function gitPreflight(engine,work,{branch='main',operation='local-commit',message=null,config={}}={}){
  assertMainOnly(branch);const root=engine.root;
  if(git(root,['rev-parse','--show-toplevel']).trim()!==fs.realpathSync(root)||git(root,['symbolic-ref','--short','HEAD']).trim()!=='main')throw Error('Run at main checkout root');
  const head=git(root,['rev-parse','HEAD']).trim();if(!oid(head))throw Error('Invalid HEAD');
  for(const name of ['MERGE_HEAD','CHERRY_PICK_HEAD','REVERT_HEAD','rebase-merge','rebase-apply','sequencer','BISECT_LOG']){
    const loc=git(root,['rev-parse','--git-path',name]).trim();if(fs.existsSync(path.resolve(root,loc)))throw Error('Git operation in progress');
  }
  if(git(root,['ls-files','-z','--','.ai-agents','work']))throw Error('Controller records must never be tracked by Git');
  if(git(root,['ls-files','-u']).trim())throw Error('Unmerged index');
  if(git(root,['diff','--name-only','-z','--no-ext-diff'])||git(root,['ls-files','--others','--exclude-standard','-z']))throw Error('Stage only reviewed changes; no unstaged or untracked files allowed');
  const tree=git(root,['write-tree']).trim();if(!oid(tree))throw Error('Invalid index tree');
  let parent=head,url=null;
  if(operation==='push'){
    if(tree!==git(root,['rev-parse','HEAD^{tree}']).trim())throw Error('Push requires committed clean index');
    const parents=git(root,['rev-list','--parents','-n','1',head]).trim().split(' ');
    if(parents.length!==2||parents[0]!==head)throw Error('Push requires exactly one non-merge commit');
    parent=parents[1];url=remoteURL(root,config);
  }else if(operation==='local-commit'){
    if(typeof message!=='string'||!message.trim()||message.length>500||/[\x00-\x1f\x7f]/.test(message))throw Error('Explicit single-line commit message required');
  }else throw Error('Separate local-commit and push operations required');
  const paths=nulList(git(root,['diff','--name-only','-z','--no-renames',parent,tree]));
  const allowed=approvedPaths(engine,work);
  if(!paths.length||paths.some(p=>!validPath(p)||!allowed.has(p)))throw Error('Changes exceed reviewed writer scope or are empty');
  const algorithm=git(root,['rev-parse','--show-object-format']).trim();if(!['sha1','sha256'].includes(algorithm))throw Error('Unknown Git object format');
  for(const p of paths)blobMatches(root,tree,p,algorithm);
  const sourceDigest=snapshotDigest(sourceSnapshot(root));
  const scope={operation,branch,head,parent,tree,paths:paths.sort(),url,message:operation==='local-commit'?message:null,sourceDigest};
  return {...scope,scopeDigest:digestJSON(scope)};
}
