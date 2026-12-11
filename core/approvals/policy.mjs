export const OPERATIONS = new Set([
  'local-commit', 'push', 'delivery-prepare', 'delivery-execute', 'destructive-cleanup', 'release-tag', 'release-publish', 'release-object', 'package-publish',
]);

export function assertOperation(operation) {
  if (!OPERATIONS.has(operation)) throw Error('Unknown approval operation');
  return operation;
}

/** Default deny. githubShipping must be true for all remote delivery/publication operations. */
export function isDeliveryOperation(operation) {
  return operation === 'push' || operation === 'delivery-execute' || operation === 'release-publish' || operation === 'release-object' || operation === 'package-publish';
}
