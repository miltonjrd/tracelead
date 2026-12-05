import { eq } from 'drizzle-orm';
import type { Db } from '../../src/db/client.js';
import { clients, type Client } from '../../src/db/schema.js';
import { resolveSession, SESSION_COOKIE } from '../../src/services/auth.js';
import { adminRedirect, storeRedirect } from './access.js';
import { db } from './db.js';

/** A JSON answer that no cache keeps, since every one of them is about one store. */
export function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

const cookieOf = (req: Request, name: string) =>
  req.headers
    .get('cookie')
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`))
    ?.slice(name.length + 1);

const sessionUser = async (req: Request, database: Db) => {
  const token = cookieOf(req, SESSION_COOKIE);
  return token ? ((await resolveSession(database, token))?.user ?? null) : null;
};

/** The admin of the session; anyone else gets the 401 in JSON, with nothing of any store. */
export async function adminFromRequest(req: Request, database: Db = db()): Promise<{ userId: number; username: string } | Response> {
  const user = await sessionUser(req, database);
  return user && !adminRedirect(user) ? { userId: user.id, username: user.username } : json({ erro: 'Sessão inválida.' }, 401);
}

/**
 * The store and the user of the session, and the only source of a store id in the api. Without a valid
 * store session the answer is a 401 in JSON: an api call is never redirected, and nothing of the store
 * goes out. Renewing the cookie is the proxy's job.
 */
export async function sessionFromRequest(req: Request, database: Db = db()): Promise<{ client: Client; userId: number } | Response> {
  const user = await sessionUser(req, database);
  const client = user && !storeRedirect(user) ? await database.query.clients.findFirst({ where: eq(clients.id, user.clientId!) }) : undefined;
  return user && client ? { client, userId: user.id } : json({ erro: 'Sessão inválida.' }, 401);
}

/** The store of the session, for the routes that only read. */
export async function storeFromRequest(req: Request, database: Db = db()): Promise<Client | Response> {
  const session = await sessionFromRequest(req, database);
  return session instanceof Response ? session : session.client;
}

/**
 * A write must come from this site's own page: `Origin` is the host the browser used (the proxy in
 * front passes it as `x-forwarded-host`), and the body is JSON, which a form of another site cannot send.
 * Null lets the request through.
 */
export function guardWrite(req: Request): Response | null {
  const origin = req.headers.get('origin');
  const host = (req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? '').split(',')[0]!.trim();
  let from: string | null = null;
  try {
    from = origin ? new URL(origin).host : null;
  } catch {
    /* an Origin that is no URL is no match */
  }
  if (!from || !host || from !== host) return json({ erro: 'Pedido recusado.' }, 403);
  if (!/^application\/json\s*(;|$)/i.test(req.headers.get('content-type') ?? '')) return json({ erro: 'Pedido recusado.' }, 403);
  return null;
}
