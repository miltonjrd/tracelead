import { randomBytes } from 'node:crypto';
import { contentSecurityPolicy } from '../../src/lib/csp.js';

export const newNonce = () => randomBytes(16).toString('base64');

/** The headers the Fastify app sends with its pages, plus this request's nonce. */
export function securityHeaders(nonce: string): Record<string, string> {
  return {
    'Content-Security-Policy': contentSecurityPolicy(nonce),
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
    'Cache-Control': 'no-store',
  };
}
