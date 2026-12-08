import { describe, expect, it } from 'vitest';
import { EMPTY_SHA256, harKey, hostListed, normalizeUrl } from './har-key.js';

// The runtime's har.test.ts covers replay through these same functions; this pins the shared module.
const IGNORE = ['_', 't', 'timestamp', 'cacheBust'];

describe('har-key (shared by the runtime replay and tapframe record)', () => {
  it('normalizes: sorted query, ignoreParams dropped, fragment dropped', () => {
    expect(normalizeUrl('https://api.test/a?b=2&_=1&a=1#x', IGNORE)).toBe(
      'https://api.test/a?a=1&b=2',
    );
  });

  it('keys body methods with the body hash (empty body = sha256 of nothing)', () => {
    expect(harKey('post', 'https://api.test/a', IGNORE)).toBe(
      `POST https://api.test/a ${EMPTY_SHA256}`,
    );
    expect(harKey('GET', 'https://api.test/a', IGNORE, 'ignored')).toBe('GET https://api.test/a');
  });

  it('matches host lists like seed.liveHosts: host, host:port, origin; never wildcards', () => {
    expect(hostListed('https://api.test/x', ['api.test'])).toBe(true);
    expect(hostListed('http://localhost:8080/x', ['localhost:8080'])).toBe(true);
    expect(hostListed('http://localhost:8080/x', ['localhost:9090'])).toBe(false);
    expect(hostListed('https://api.test/x', ['https://api.test'])).toBe(true);
    expect(hostListed('http://api.test/x', ['https://api.test'])).toBe(false);
    expect(hostListed('https://a.api.test/x', ['*.api.test'])).toBe(false);
    expect(hostListed('https://evilapi.test/x', ['api.test'])).toBe(false);
    expect(hostListed('https://api.test/x', ['https://['])).toBe(false);
  });
});
