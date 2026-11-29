import type { SessionUser } from '../../src/services/auth.js';

/** Where a request for a store screen must go instead; null lets it through. */
export function storeRedirect(user: SessionUser | null): '/login' | '/senha' | '/admin' | null {
  if (!user) return '/login';
  // Same order as the Fastify hooks: the first password is replaced before any area opens.
  if (user.mustChangePassword) return '/senha';
  return user.role === 'client' ? null : '/admin';
}
