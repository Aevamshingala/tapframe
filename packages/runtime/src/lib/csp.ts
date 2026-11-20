// Content-Security-Policy the worker sets on app HTML responses (spec + C1).
import type { NetworkPolicy } from '@tapframe/schema';

// A host source: optional http(s) scheme, optional "*." wildcard, host, optional port.
// Anything else (spaces, ";", quotes, paths) is dropped so a value can't add directives.
const SOURCE = /^(?:https?:\/\/)?(?:\*\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*(?::\d{1,5})?$/i;

/**
 * Browsers check CSP before a request reaches the worker, so every origin in the session's
 * HAR and every live host must be in `connect-src`, or those requests can never be replayed.
 */
export function buildCsp(harOrigins: readonly string[], liveHosts: readonly string[]): string {
  const connect = ["'self'", ...new Set([...harOrigins, ...liveHosts].filter(isSource))];
  return [
    "default-src 'self' data: blob:",
    "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:",
    "style-src 'self' 'unsafe-inline' https:",
    'img-src * data: blob:',
    'font-src * data:',
    `connect-src ${connect.join(' ')}`,
    "frame-src 'none'",
    "worker-src 'self' blob:",
  ].join('; ');
}

/**
 * Least privilege: only origins the policy can actually reach go into `connect-src`.
 * `replay-only` never fetches live hosts; `live` never replays the HAR (M1.2-a).
 */
export function connectSources(
  policy: NetworkPolicy,
  harOrigins: readonly string[],
  liveHosts: readonly string[],
): { harOrigins: readonly string[]; liveHosts: readonly string[] } {
  if (policy === 'replay-only') return { harOrigins, liveHosts: [] };
  if (policy === 'live') return { harOrigins: [], liveHosts };
  return { harOrigins, liveHosts };
}

export function isSource(value: string): boolean {
  return SOURCE.test(value);
}
