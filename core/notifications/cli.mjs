import fs from 'node:fs';
import {WorkflowEngine} from '../workflow/engine.mjs';
import {NotificationOutbox} from './outbox.mjs';
import {NotificationDispatcher} from './dispatcher.mjs';
import {assertDevelopmentPolicy} from '../../src/rulebook.mjs';

export async function notifyCLI(root, config, args) {
  assertDevelopmentPolicy(config);
  const [cmd, ...rest] = args;
  const e = new WorkflowEngine(root);
  try {
    const outbox = new NotificationOutbox(e);
    const dispatcher = new NotificationDispatcher(e, config);
    if (cmd === 'prefer' && rest.length === 1) {
      const body = JSON.parse(fs.readFileSync(rest[0], 'utf8'));
      return outbox.setPreference(body.recipientRef, body.events, body.enabled === true);
    }
    if (cmd === 'enqueue' && rest.length === 1) {
      return outbox.enqueue(JSON.parse(fs.readFileSync(rest[0], 'utf8')));
    }
    if (cmd === 'status' && rest.length === 1) return {work: rest[0], outbox: outbox.list(rest[0])};
    if (cmd === 'preview' && rest.length === 1) return outbox.get(rest[0]);
    if(cmd==='dispatch'){
      const idIdx=rest.indexOf('--id');const id=idIdx<0?null:rest[idIdx+1];
      if(idIdx>=0&&!id)throw Error('Notification ID required');
      if(rest.filter((_,i)=>i!==idIdx+1||idIdx<0).some(x=>!['--execute','--dry-run','--confirm-live','--id'].includes(x)))throw Error('Unknown dispatch option');
      return await dispatcher.dispatch({dryRun:!rest.includes('--execute')||rest.includes('--dry-run'),confirmLive:rest.includes('--confirm-live'),id});
    }
    if(cmd==='reconcile'&&rest.length===2&&rest[1]==='--confirmed-reviewed')return dispatcher.reconcile(rest[0],{confirmed:true});
    throw Error('notify prefer PREF.json | enqueue EVENT.json | status WORK | preview ID | dispatch [--dry-run|--execute]');
  } finally {
    e.close();
  }
}
