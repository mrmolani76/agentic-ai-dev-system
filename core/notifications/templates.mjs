/** Escape and bound notification bodies — no secrets, no claim tokens. */
export function renderPlain({workId, eventType, status, summary, actionRequired}) {
  const clean = s => String(s ?? '').replace(/[\r\n]+/g, ' ').replace(/[\x00-\x1f\x7f]/g, '').slice(0, 500);
  return [
    `Work: ${clean(workId)}`,
    `Event: ${clean(eventType)}`,
    `Status: ${clean(status)}`,
    `Summary: ${clean(summary)}`,
    actionRequired ? `Action required: ${clean(actionRequired)}` : null,
    '',
    'This message does not grant permissions.',
  ].filter(Boolean).join('\n');
}

export function renderHtml(fields) {
  const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const plain = renderPlain(fields);
  return `<pre>${esc(plain)}</pre>`;
}

export const TEMPLATE_VERSION = 1;
