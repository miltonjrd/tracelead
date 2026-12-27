import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Config } from '../config.js';
import type { Db } from '../db/client.js';
import { changeOwnPassword } from '../services/accounts.js';
import { authenticate, createSession, deleteSession, resolveSession, SESSION_COOKIE, sessionCookieOptions } from '../services/auth.js';

export function setSessionCookie(reply: FastifyReply, token: string, config: Config): void {
  reply.setCookie(SESSION_COOKIE, token, sessionCookieOptions(config.baseUrl));
}

export function isHtmx(req: FastifyRequest): boolean {
  return req.headers['hx-request'] === 'true';
}

/** Next's screens ask for JSON; the Fastify forms do not. */
function wantsJson(req: FastifyRequest): boolean {
  return /application\/json/.test(String(req.headers.accept ?? ''));
}

function homeFor(user: FastifyRequest['user']): string {
  if (!user) return '/login';
  return user.role === 'admin' ? '/admin' : '/painel';
}

/** Also rejects cross-site form posts (CSRF) beyond what the SameSite=Lax cookie already blocks. */
export function requireRole(role: 'admin' | 'client') {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    if (!req.user) {
      if (isHtmx(req)) return reply.header('HX-Redirect', '/login').code(401).send();
      return reply.redirect('/login', 303);
    }
    if (req.user.role !== role) return reply.redirect(homeFor(req.user), 303);
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      const origin = req.headers.origin;
      if (origin && origin !== 'null') {
        let host: string | null = null;
        try {
          host = new URL(origin).host;
        } catch {}
        if (host !== req.headers.host) return reply.code(403).send('Origem não permitida');
      }
    }
  };
}

export function sessionHook(db: Db, config: Config) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const token = req.cookies[SESSION_COOKIE];
    if (!token) return;
    const session = await resolveSession(db, token);
    if (!session) {
      reply.clearCookie(SESSION_COOKIE, { path: '/' });
      return;
    }
    req.user = session.user;
    if (session.renewed) setSessionCookie(reply, token, config);
    // First access: the app areas stay closed until the password set by the admin is replaced.
    if (session.user.mustChangePassword && /^\/(painel|admin)(\/|$|\?)/.test(req.url)) {
      if (isHtmx(req)) return reply.header('HX-Redirect', '/senha').code(401).send();
      return reply.redirect('/senha', 303);
    }
  };
}

export async function authRoutes(app: FastifyInstance, opts: { db: Db; config: Config }): Promise<void> {
  const { db, config } = opts;

  app.get('/', async (req, reply) => reply.redirect(homeFor(req.user), 303));

  app.post<{ Body: { username?: string; password?: string } }>(
    '/login',
    { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const { username, password } = req.body ?? {};
      const user =
        typeof username === 'string' && typeof password === 'string' && username && password
          ? await authenticate(db, username, password)
          : null;
      if (!user) return reply.code(401).send({ erro: 'Usuário ou senha incorretos.' });
      setSessionCookie(reply, await createSession(db, user.id), config);
      const destino = user.mustChangePassword ? '/senha' : homeFor(user);
      return wantsJson(req) ? { destino } : reply.redirect(destino, 303);
    },
  );

  app.post<{ Body: { current?: string; next?: string; confirm?: string } }>(
    '/senha',
    { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const user = req.user;
      if (!user) return wantsJson(req) ? reply.code(401).send({ destino: '/login' }) : reply.redirect('/login', 303);
      const origin = req.headers.origin;
      if (origin && origin !== 'null') {
        let host: string | null = null;
        try {
          host = new URL(origin).host;
        } catch {}
        if (host !== req.headers.host) return reply.code(403).send('Origem não permitida');
      }
      const { current, next, confirm } = req.body ?? {};
      const fail = (erro: string) => reply.code(400).send({ erro });
      if (typeof current !== 'string' || typeof next !== 'string') return fail('Preencha todos os campos.');
      if (next !== confirm) return fail('A confirmação não confere com a nova senha.');
      try {
        await changeOwnPassword(db, user.id, current, next, req.cookies[SESSION_COOKIE] ?? '');
      } catch (err) {
        return fail((err as Error).message);
      }
      return wantsJson(req) ? { destino: homeFor(user) } : reply.redirect(homeFor(user), 303);
    },
  );

  app.post('/logout', async (req, reply) => {
    const token = req.cookies[SESSION_COOKIE];
    if (token) await deleteSession(db, token);
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return reply.redirect('/login', 303);
  });
}
