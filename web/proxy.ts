import { NextResponse, type NextRequest } from 'next/server.js';
import { resolveSession, SESSION_COOKIE, sessionCookieOptions } from '../src/services/auth.js';
import { storeRedirect } from './lib/access.js';
import { config as appConfig, db } from './lib/db.js';
import { newNonce, securityHeaders } from './lib/security.js';

export async function proxy(request: NextRequest) {
  const headers = securityHeaders(newNonce());
  const { pathname } = request.nextUrl;
  let response: NextResponse;

  if (pathname === '/painel' || pathname.startsWith('/painel/')) {
    const token = request.cookies.get(SESSION_COOKIE)?.value;
    const session = token ? await resolveSession(db(), token) : null;
    const to = storeRedirect(session?.user ?? null);
    // A call to the api is not a page: without a store session it gets a 401, never a redirect.
    if (to && pathname.startsWith('/painel/api/')) response = NextResponse.json({ erro: 'Sessão inválida.' }, { status: 401 });
    else response = to ? NextResponse.redirect(new URL(to, request.url), 303) : pass(request, headers);
    if (token && !session) response.cookies.delete(SESSION_COOKIE);
    if (token && session?.renewed) response.cookies.set(SESSION_COOKIE, token, sessionCookieOptions(appConfig().baseUrl));
  } else {
    response = pass(request, headers);
  }

  for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
  return response;
}

/** Next reads the nonce from the policy on the request and stamps it on the scripts it renders. */
function pass(request: NextRequest, headers: Record<string, string>): NextResponse {
  const forwarded = new Headers(request.headers);
  forwarded.set('Content-Security-Policy', headers['Content-Security-Policy']!);
  return NextResponse.next({ request: { headers: forwarded } });
}

// Every page gets the headers; the static build files need none.
export const config = { matcher: ['/((?!_next/static/).*)'] };
