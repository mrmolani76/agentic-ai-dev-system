export const OPERATIONS = new Set([
  'local-commit', 'push', 'delivery-prepare', 'delivery-execute', 'destructive-cleanup', 'release-tag', 'release-publish',
]);

export function assertOperation(operation) {
  if (!OPERATIONS.has(operation)) throw Error('Unknown approval operation');
  return operation;
}

/** Default deny. githubShipping must be true for push/delivery-execute/release-publish at consume time. */
export function isDeliveryOperation(operation) {
  return operation === 'push' || operation === 'delivery-execute' || operation === 'release-publish';
}
