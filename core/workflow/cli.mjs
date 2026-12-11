import fs from 'node:fs';
import {WorkflowEngine} from './engine.mjs';
const [cmd,...args]=process.argv.slice(2);
let e;
try{
 e=new WorkflowEngine(process.cwd());let id=args[0],result;
 switch(cmd){
 case 'create': {const plan=JSON.parse(fs.readFileSync(args[0],'utf8'));id=e.create(plan.instruction,plan.tasks);result={work:id};break}
 case 'claim':result=e.claim(id,args[1]===undefined?2:Number(args[1]));break;
 case 'finish':result=e.finish(id,args[1],args[2],args[3],args.slice(4).join(' '));break;
 case 'recover':result=e.recover(id,args[1],args[2],args[3]==='--confirmed-stopped');break;
 case 'status':result=e.status(id);break;
 case 'report':result=e.report(id);break;
 default:throw Error('Commands: create PLAN.json | claim WORK [LIMIT] | finish WORK TASK TOKEN STATUS EVIDENCE | recover WORK TASK TOKEN --confirmed-stopped | status WORK | report WORK');
 }
 const file=e.exportReport(id);console.log(JSON.stringify({result,report:file},null,2));
}catch(error){console.error(error.message);process.exitCode=1}finally{e?.close()}
