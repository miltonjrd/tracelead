import { randomBytes } from 'node:crypto';
import { contentSecurityPolicy } from '../../src/lib/csp.js';

export const newNonce = () => randomBytes(16).toString('base64');

/**
 * `next dev` styles its own indicator inline and React rebuilds stacks with `eval`. Only there are both
 * allowed; the production build keeps the policy of the other pages.
 */
function policy(nonce: string): string {
  const csp = contentSecurityPolicy(nonce);
  if (process.env.NODE_ENV !== 'development') return csp;
  return csp.replace("script-src 'self'", "script-src 'self' 'unsafe-eval'").replace("style-src 'self'", "style-src 'self' 'unsafe-inline'");
}

/** The headers the Fastify app sends with its pages, plus this request's nonce. */
export function securityHeaders(nonce: string): Record<string, string> {
  return {
    'Content-Security-Policy': policy(nonce),
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
    'Cache-Control': 'no-store',
  };
}
