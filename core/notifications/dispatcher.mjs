import {randomUUID} from 'node:crypto';
import {createTransport,validRecipient} from './transport.mjs';
import {currentPreference} from './outbox.mjs';
export class NotificationDispatcher {
  constructor(engine,config={}){this.engine=engine;this.db=engine.db;this.config=config;}
  async dispatch({dryRun=true,confirmLive=false,id=null}={}){
    const live=this.config.emailTransport==='sendmail'&&this.config.emailShipping===true;
    if(!dryRun&&live&&(!confirmLive||!id))throw Error('Live send requires one reviewed notification ID and --confirm-live');
    const queued=this.db.prepare("SELECT * FROM notification_outbox WHERE state='queued' ORDER BY created_at,id").all().filter(r=>!id||r.id===id);
    const results=[];const transport=dryRun?null:createTransport(this.config,this.engine.root);
    for(const row of queued){
      const payload=JSON.parse(row.payload);
      if(dryRun){results.push({id:row.id,outcome:'dry-run',preview:payload.body?.slice(0,200)});continue;}
      const attempt=randomUUID();
      const claimed=this.engine.tx(()=>{
        const pref=currentPreference(this.db,row.recipient_ref);
        if(!validRecipient(row.recipient_ref)||!pref?.enabled||!JSON.parse(pref.events).includes(row.event_type)){
          this.db.prepare("UPDATE notification_outbox SET state='suppressed' WHERE id=? AND state='queued'").run(row.id);return false;
        }
        if(this.db.prepare("UPDATE notification_outbox SET state='sending' WHERE id=? AND state='queued'").run(row.id).changes!==1)return false;
        this.db.prepare('INSERT INTO notification_attempts VALUES(?,?,?,?,?)').run(attempt,row.id,new Date().toISOString(),'sending','{}');return true;
      });
      if(!claimed)continue;
      let state='uncertain';
      try{const res=await transport.send({to:row.recipient_ref,subject:`[aid] ${row.event_type} ${row.work??''}`.trim(),body:payload.body});if(res.accepted)state=res.mock?'mocked':'accepted-by-mta';}catch{/* uncertain, never blind resend */}
      this.engine.tx(()=>{this.db.prepare('UPDATE notification_outbox SET state=? WHERE id=?').run(state,row.id);this.db.prepare('UPDATE notification_attempts SET outcome=?,detail=? WHERE id=?').run(state,JSON.stringify({provider:live?'sendmail':'mock'}),attempt);});
      results.push({id:row.id,outcome:state});
    }
    return {dryRun,processed:results.length,results};
  }
  reconcile(id,{confirmed=false}={}){
    if(!confirmed)throw Error('Review MTA records and confirm process stopped; no automatic resend');
    return this.engine.tx(()=>{if(this.db.prepare("UPDATE notification_outbox SET state='operator-reviewed' WHERE id=? AND state IN ('sending','uncertain')").run(id).changes!==1)throw Error('No uncertain notification');this.db.prepare("UPDATE notification_attempts SET outcome='operator-reviewed' WHERE outbox=? AND outcome IN ('sending','uncertain')").run(id);return {id,state:'operator-reviewed'};});
  }
}
