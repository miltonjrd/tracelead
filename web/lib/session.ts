import { cookies } from 'next/headers.js';
import { redirect } from 'next/navigation.js';
import { eq } from 'drizzle-orm';
import { clients, type Client } from '../../src/db/schema.js';
import { resolveSession, SESSION_COOKIE } from '../../src/services/auth.js';
import { adminRedirect, storeRedirect } from './access.js';
import { db } from './db.js';

/**
 * The store of the logged-in user, and the only source of a store id in this app. Renewing the cookie
 * is the proxy's job, because Server Components cannot write cookies.
 */
export async function requireStore(): Promise<Client> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const user = token ? ((await resolveSession(db(), token))?.user ?? null) : null;
  const to = storeRedirect(user);
  if (to) redirect(to);
  const client = await db().query.clients.findFirst({ where: eq(clients.id, user!.clientId!) });
  if (!client) redirect('/login');
  return client;
}

/** The admin of the session; anyone else is sent where Fastify would send them. */
export async function requireAdmin(): Promise<{ username: string }> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const user = token ? ((await resolveSession(db(), token))?.user ?? null) : null;
  const to = adminRedirect(user);
  if (to) redirect(to);
  return { username: user!.username };
}
