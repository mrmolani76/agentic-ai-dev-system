import fs from 'node:fs';
import {WorkflowEngine} from './engine.mjs';
import {databaseRecoveryCLI} from '../migrations/recovery.mjs';
import {WorkTracker} from '../tracking/tracker.mjs';
import {requestForceStop} from '../parallel/force-stop.mjs';
const [cmd,...args]=process.argv.slice(2);
let e,committed=false;
try{
 if(cmd==='database-recovery'){
  console.log(JSON.stringify(databaseRecoveryCLI(process.cwd(),args),null,2));
 }else{
 e=new WorkflowEngine(process.cwd());const tracker=new WorkTracker(e);let id=args[0],result;
 switch(cmd){
 case 'init': case 'sync': if(args.length)throw Error('Use init or sync without arguments');id=null;break;
 case 'create': {const plan=JSON.parse(fs.readFileSync(args[0],'utf8'));id=e.create(plan.instruction,plan.tasks);result={work:id};committed=true;break}
 case 'cancel': {if(args.length!==3||args[1]!=='--confirmed-stopped-and-reviewed')throw Error('work cancel WORK --confirmed-stopped-and-reviewed REASON');result=e.cancel(id,args[2],true);committed=true;break}
 case 'request-stop': {if(args.length!==3||args[1]!=='--confirm-drain')throw Error('work request-stop WORK --confirm-drain REASON');result=e.cancel(id,args[2],true,{drain:true});committed=true;break}
 case 'force-stop': {if(args.length!==4||args[2]!=='--confirm-force-stop')throw Error('work force-stop WORK BATCH --confirm-force-stop REASON');result=requestForceStop(e,id,args[1],args[3],true);committed=true;break}
 case 'leases': {if(args.length!==1)throw Error('work leases WORK');result=e.leases(id);break}
 case 'claim':result=e.claim(id,args[1]===undefined?2:Number(args[1]));committed=true;break;
 case 'finish':result=e.finish(id,args[1],args[2],args[3],args.slice(4).join(' '));committed=true;break;
 case 'recover':result=e.recover(id,args[1],args[2],args[3]==='--confirmed-stopped');committed=true;break;
 case 'note':result={note:tracker.record(id,JSON.parse(fs.readFileSync(args[1],'utf8')))};committed=true;break;
 case 'status':result=e.status(id);break;
 case 'report':result=e.status(id);break;
 default:throw Error('Commands: init | sync | create PLAN.json | cancel WORK --confirmed-stopped-and-reviewed REASON | request-stop WORK --confirm-drain REASON | force-stop WORK BATCH --confirm-force-stop REASON | leases WORK | database-recovery COMMAND | claim WORK [LIMIT] | finish WORK TASK TOKEN STATUS EVIDENCE | recover WORK TASK TOKEN --confirmed-stopped | note WORK NOTE.json | status WORK | report WORK');
 }
 // A failed export must not hide a committed work ID or claim token. Never retry a mutation blindly.
 let projection;
 try{projection=tracker.sync();}catch(error){console.log(JSON.stringify({result,work:id??null,committed,projectionError:error.message},null,2));throw Error('SQLite state retained; resolve projection error and run sync. Do not repeat a committed operation.');}
 const report=id?tracker.reportPath(id):null;
 if(cmd==='report')result=fs.readFileSync(report,'utf8');
 console.log(JSON.stringify({result:result??projection,report,projection},null,2));
 }
}catch(error){console.error(error.message);process.exitCode=1}finally{e?.close()}
