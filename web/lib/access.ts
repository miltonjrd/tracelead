import type { SessionUser } from '../../src/services/auth.js';

/** Where a request for a store screen must go instead; null lets it through. */
export function storeRedirect(user: SessionUser | null): '/login' | '/senha' | '/admin' | null {
  if (!user) return '/login';
  // Same order as the Fastify hooks: the first password is replaced before any area opens.
  if (user.mustChangePassword) return '/senha';
  return user.role === 'client' ? null : '/admin';
}

/** Where a request for an admin screen must go instead; null lets it through. The same answers as Fastify's. */
export function adminRedirect(user: SessionUser | null): '/login' | '/senha' | '/painel' | null {
  if (!user) return '/login';
  if (user.mustChangePassword) return '/senha';
  return user.role === 'admin' ? null : '/painel';
}

/** The password screen is for any session, the first access included. */
export function passwordRedirect(user: SessionUser | null): '/login' | null {
  return user ? null : '/login';
}

/** The login is only for who has no session. */
export function loginRedirect(user: SessionUser | null): '/admin' | '/painel' | null {
  if (!user) return null;
  return user.role === 'admin' ? '/admin' : '/painel';
}
