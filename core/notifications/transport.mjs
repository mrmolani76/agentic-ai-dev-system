/** Provider-neutral transport. Mock by default — never sends live email without config. */
export class MockTransport {
  constructor() {
    this.sent = [];
  }
  async send(message) {
    this.sent.push({...message, at: new Date().toISOString()});
    return {accepted: true, provider: 'mock', id: 'mock-' + this.sent.length};
  }
}

export class DisabledTransport {
  async send() {
    throw Error('Live email transport not configured');
  }
}

export function createTransport(config = {}) {
  if (config.emailTransport === 'mock' || !config.emailTransport) return new MockTransport();
  return new DisabledTransport();
}
