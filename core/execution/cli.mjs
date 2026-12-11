import fs from 'node:fs';
import {WorkflowEngine} from '../workflow/engine.mjs';
import {WorkTracker} from '../tracking/tracker.mjs';
import {ExecutionRunner} from './runner.mjs';
import {propose} from './plan.mjs';
import {ParallelScheduler} from '../parallel/scheduler.mjs';
import {ParallelRecovery} from '../parallel/recovery.mjs';
import {Integrator} from '../parallel/integrator.mjs';

export async function executionCLI(root, variant, config, args) {
  const [cmd, ...rest] = args;
  if (cmd === 'plan' && rest.length === 1) return propose(JSON.parse(fs.readFileSync(rest[0], 'utf8')));
  const e = new WorkflowEngine(root);
  try {
    const tracker = new WorkTracker(e);
    const runner = new ExecutionRunner(e, tracker, {variant, config});
    if (cmd === 'create' && rest.length === 1) {
      const result = runner.create(JSON.parse(fs.readFileSync(rest[0], 'utf8')));
      try { tracker.sync(); } catch {
        return {...result, projectionError: 'Work persisted; resolve tracker conflict and run work sync. Do not repeat create.'};
      }
      return result;
    }
    if (cmd === 'messages' && rest.length === 1) {
      runner.plan(rest[0]);
      return {work: rest[0], messages: runner.mailbox.history(rest[0])};
    }
    if (cmd === 'run' && rest.length >= 2 && rest[1] === '--confirm-isolated') {
      const parallelIdx = rest.indexOf('--parallel');
      if (parallelIdx !== -1) {
        const n = Number(rest[parallelIdx + 1]);
        if (!Number.isInteger(n) || n < 1 || n > 2) throw Error('Invalid --parallel value');
        const plan = runner.plan(rest[0]);
        const scheduler = new ParallelScheduler(e, {...config, maxConcurrentWriters: Math.min(n, config.maxConcurrentWriters)});
        const batch = scheduler.proposeBatch(rest[0], plan, {confirmedIsolated: true});
        // Batch metadata is always recorded; task execution stays on the serial runner until
        // isolationVerified workspaces are proven. Multi-writer apply is future hardening.
        const result = await runner.run(rest[0], {confirmedIsolated: true});
        return {
          ...result,
          parallelBatch: batch,
          note: config.maxConcurrentWriters > 1 && config.isolationVerified === true
            ? 'Parallel batch recorded; runner still serializes claims in this preview'
            : 'Parallel batch proposed; execution remains serial until isolationVerified and maxConcurrentWriters>1',
        };
      }
      return await runner.run(rest[0], {confirmedIsolated: true});
    }
    if (cmd === 'workers' && rest.length === 1) {
      return new ParallelRecovery(e).status(rest[0]);
    }
    if (cmd === 'recover' && rest.length === 3 && rest[2] === '--confirmed-stopped') {
      return runner.recover(rest[0], rest[1], true);
    }
    if (cmd === 'recover-parallel' && rest.length === 3 && rest[2] === '--confirmed-stopped') {
      const rec = new ParallelRecovery(e).recover(rest[0], rest[1], {confirmedStopped: true});
      const execution = runner.recover(rest[0], rest[1], true);
      return {...rec, execution};
    }
    if (cmd === 'cleanup' && rest.length >= 1) {
      const dry = !rest.includes('--execute');
      const confirmed = rest.includes('--confirmed-stopped');
      return new ParallelRecovery(e).cleanup(rest[0], {dryRun: dry, confirmedStopped: confirmed});
    }
    if (cmd === 'integration' && rest.length === 1) {
      return {work: rest[0], journal: new Integrator(e).journal(rest[0])};
    }
    throw Error('execution plan REQUEST.json | create PLAN.json | run WORK --confirm-isolated [--parallel N] | messages WORK | workers WORK | recover WORK TASK --confirmed-stopped | cleanup WORK [--dry-run|--execute --confirmed-stopped] | integration WORK');
  } finally {
    e.close();
  }
}
