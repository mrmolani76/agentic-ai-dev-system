import {evaluateGates} from '../verification/gates.mjs';
export const BOUND_OPERATIONS=new Set(['local-commit','push','delivery-execute','release-tag','release-publish', 'release-object', 'package-publish']);
const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const commit=s=>typeof s==='string'&&/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(s);
export function assertBinding(engine,req,expected=null){
  if(!BOUND_OPERATIONS.has(req.operation))return;
  if(!hex(req.scope_digest)||!hex(req.evidence_digest)||!commit(req.head))throw Error('Shipping approval must bind scope, evidence and exact HEAD');
  const detail=typeof req.detail==='string'?JSON.parse(req.detail):req.detail;
  if(typeof detail?.intentId!=='string')throw Error('Shipping approval requires an exact delivery intent');
  const intent=engine.db.prepare('SELECT * FROM delivery_intents WHERE id=?').get(detail.intentId);
  if(!intent||intent.work!==req.work||intent.status!=='proposed'||intent.expected_head!==req.head||intent.diff_digest!==req.scope_digest)throw Error('Delivery intent mismatch or no longer proposed');
  const spec=JSON.parse(intent.detail);
  if(spec.operation!==req.operation||spec.evidenceDigest!==req.evidence_digest)throw Error('Delivery operation or evidence mismatch');
  if(expected&&(expected.intentId!==detail.intentId||expected.work!==req.work||expected.scopeDigest!==req.scope_digest||expected.head!==req.head||expected.evidenceDigest!==req.evidence_digest))throw Error('Approval does not authorize this exact operation');
  const gates=evaluateGates(engine,req.work);
  if(!gates.verified||gates.evidenceDigest!==req.evidence_digest||gates.digest!==spec.sourceDigest)throw Error('Current verification no longer matches the approval');
}
