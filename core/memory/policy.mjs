/** Memory never grants permissions; only reviewed active records are eligible for prompts. */
export function eligibleForContext(entry) {
  return Boolean(entry && entry.status === 'approved');
}

export function isActive(entry) {
  return entry && ['approved'].includes(entry.status);
}

export function sanitizeForPrompt(entry, maxBytes = 4096) {
  const text = `[memory:${entry.kind}/${entry.status}] ${entry.title}\n${entry.body}`;
  const buf = Buffer.from(text, 'utf8');
  if (buf.length <= maxBytes) return text;
  return buf.subarray(0, maxBytes).toString('utf8') + '\n…[truncated]';
}
