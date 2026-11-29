import { NextResponse, type NextRequest } from 'next/server.js';
import { resolveSession, SESSION_COOKIE, sessionCookieOptions } from '../src/services/auth.js';
import { storeRedirect } from './lib/access.js';
import { config as appConfig, db } from './lib/db.js';

export async function proxy(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const session = token ? await resolveSession(db(), token) : null;
  const to = storeRedirect(session?.user ?? null);

  const response = to ? NextResponse.redirect(new URL(to, request.url), 303) : NextResponse.next();
  if (token && !session) response.cookies.delete(SESSION_COOKIE);
  if (token && session?.renewed) response.cookies.set(SESSION_COOKIE, token, sessionCookieOptions(appConfig().baseUrl));
  return response;
}

export const config = { matcher: ['/painel/:path*'] };
