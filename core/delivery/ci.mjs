import {randomUUID} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {findExecutable} from '../execution/adapters.mjs';
import {remoteURL,remoteHead} from './preflight.mjs';
export class RemoteChecks {
  constructor(engine){this.engine=engine;this.db=engine.db;}
  record(intentId,{commitSha,name,status,detail={}}){
    if(!['pending','passed','failed','missing'].includes(status))throw Error('Invalid CI status');
    const id=randomUUID();this.db.prepare('INSERT INTO remote_checks VALUES(?,?,?,?,?,?,?)').run(id,intentId,commitSha,name,status,new Date().toISOString(),JSON.stringify(detail));return {id,status};
  }
  list(intentId){return this.db.prepare('SELECT * FROM remote_checks WHERE intent=? ORDER BY at,id').all(intentId);}
  refresh(intentId,config){
    const intent=this.db.prepare('SELECT * FROM delivery_intents WHERE id=?').get(intentId);if(intent?.status!=='remote-verified')throw Error('Remote-verified push intent required');
    const d=JSON.parse(intent.detail),url=remoteURL(this.engine.root,config);if(d.operation!=='push'||d.url!==url||remoteHead(this.engine.root,url)!==intent.expected_head)throw Error('Remote HEAD or repository no longer matches intent');
    const sha=intent.expected_head,repo=config.githubRepository;
    const r=spawnSync(findExecutable('gh'),['api','--hostname','github.com','--paginate','--slurp',`repos/${repo}/commits/${sha}/check-runs?filter=latest&per_page=100`],{shell:false,encoding:'utf8',timeout:60000,maxBuffer:4*1024*1024,cwd:this.engine.root,env:{...process.env,GH_HOST:'github.com',GH_PROMPT_DISABLED:'1'}});
    if(r.error||r.status!==0)throw Error('GitHub CI retrieval unavailable');
    const pages=JSON.parse(r.stdout);if(!Array.isArray(pages)||!pages.length||pages.some(p=>!Array.isArray(p.check_runs)))throw Error('Invalid GitHub checks response');
    const runs=pages.flatMap(p=>p.check_runs);if(!Number.isSafeInteger(pages[0].total_count)||pages[0].total_count!==runs.length||new Set(runs.map(c=>c.id)).size!==runs.length)throw Error('Incomplete or duplicate GitHub check results');if(runs.some(c=>c.head_sha!==sha||typeof c.name!=='string'||!Number.isSafeInteger(c.id)||!Number.isSafeInteger(c.app?.id)))throw Error('Unexpected GitHub check identity');
    return this.engine.tx(()=>{
      // Every refresh replaces the current view logically; historic rows remain.
      const rows=runs.length?runs.map(c=>({commitSha:sha,name:`${c.app?.id??'unknown'}:${c.name}:${c.id}`,status:c.status!=='completed'?'pending':c.conclusion==='success'?'passed':'failed',detail:{checkRunId:c.id,appId:c.app.id,checkName:c.name,conclusion:c.conclusion??null,source:'github-check-runs'}})):[{commitSha:sha,name:'github-check-runs',status:'missing',detail:{source:'github-check-runs'}}];
      const snapshot=randomUUID();for(const row of rows)this.record(intentId,{...row,detail:{...row.detail,snapshot}});
      this.engine.event(intent.work,null,'remote-ci-refreshed',{intentId,sha,snapshot,count:rows.length});return {intentId,sha,snapshot,checks:rows};
    });
  }
}
