import fs from 'node:fs';
import {WorkflowEngine} from '../workflow/engine.mjs';
import {ApprovalRequests} from './requests.mjs';
import {ApprovalReview} from './review.mjs';
import {ApprovalConsume} from './consume.mjs';
import {assertDevelopmentPolicy} from '../../src/rulebook.mjs';

export function approvalCLI(root, config, args) {
  assertDevelopmentPolicy({...config,githubShipping:false});
  const [cmd, ...rest] = args;
  const e = new WorkflowEngine(root);
  try {
    const requests = new ApprovalRequests(e);
    const review = new ApprovalReview(e);
    const consume = new ApprovalConsume(e, config);
    if (cmd === 'request' && rest.length === 1) {
      const body = JSON.parse(fs.readFileSync(rest[0], 'utf8'));
      return requests.request(body.work, body);
    }
    if (cmd === 'inspect' && rest.length === 1) return requests.get(rest[0]);
    if (cmd === 'decide' && rest.length === 2) {
      const decision = rest[1] === '--approve' ? 'approved' : rest[1] === '--deny' ? 'denied' : rest[1] === '--revoke' ? 'revoked' : null;
      if (!decision) throw Error('Use --approve | --deny | --revoke');
      return review.decide(rest[0], decision);
    }
    if (cmd === 'status' && rest.length === 1) return {work: rest[0], requests: requests.list(rest[0])};
    if (cmd === 'consume' && rest.length === 2) return consume.consume(rest[0], rest[1]);
    throw Error('approval request BODY.json | inspect ID | decide ID --approve|--deny|--revoke | status WORK | consume ID OPERATION');
  } finally {
    e.close();
  }
}
