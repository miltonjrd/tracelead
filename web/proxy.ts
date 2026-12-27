import { NextResponse, type NextRequest } from 'next/server.js';
import { resolveSession, SESSION_COOKIE, sessionCookieOptions } from '../src/services/auth.js';
import { listStages } from '../src/services/funnel.js';
import { adminRedirect, loginRedirect, passwordRedirect, storeRedirect } from './lib/access.js';
import { config as appConfig, db } from './lib/db.js';
import { decodeFilters, filtersCookieName } from './lib/filters.js';
import { decodePeriod, periodCookieName } from './lib/period.js';
import { newNonce, securityHeaders } from './lib/security.js';

export async function proxy(request: NextRequest) {
  const headers = securityHeaders(newNonce());
  const { pathname } = request.nextUrl;
  let response: NextResponse;

  const area = ['painel', 'admin'].find((a) => pathname === `/${a}` || pathname.startsWith(`/${a}/`));

  const screen = pathname === '/login' ? loginRedirect : pathname === '/senha' ? passwordRedirect : null;

  if (area || screen) {
    const token = request.cookies.get(SESSION_COOKIE)?.value;
    const session = token ? await resolveSession(db(), token) : null;
    if (screen) {
      const away = screen(session?.user ?? null);
      response = away ? NextResponse.redirect(new URL(away, request.url), 303) : pass(request, headers);
    } else {
      const to = (area === 'admin' ? adminRedirect : storeRedirect)(session?.user ?? null);
      // A call to the api is not a page: without the area's session it gets a 401, never a redirect.
      if (to && pathname.startsWith(`/${area}/api/`)) response = NextResponse.json({ erro: 'Sessão inválida.' }, { status: 401 });
      else if (to) response = NextResponse.redirect(new URL(to, request.url), 303);
      else if (area === 'admin') response = pass(request, headers);
      else response = (await rememberedList(request, session!.user.clientId!)) ?? rememberedPeriod(request, session!.user.clientId!) ?? pass(request, headers);
    }
    if (token && !session) response.cookies.delete(SESSION_COOKIE);
    if (token && session?.renewed) response.cookies.set(SESSION_COOKIE, token, sessionCookieOptions(appConfig().baseUrl));
  } else {
    response = pass(request, headers);
  }

  for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
  return response;
}

/**
 * The list opened with no address parameter at all goes back to the filters the browser remembers for
 * this store. Any parameter, even an empty one, is the store's own choice and is left alone.
 */
async function rememberedList(request: NextRequest, clientId: number): Promise<NextResponse | null> {
  if (request.method !== 'GET' || request.nextUrl.pathname !== '/painel' || request.nextUrl.search) return null;
  const saved = request.cookies.get(filtersCookieName(clientId))?.value;
  if (!saved) return null;
  const stages = await listStages(db(), clientId);
  const filters = decodeFilters(saved, stages.map((s) => s.id));
  if (!Object.keys(filters).length) return null;
  return NextResponse.redirect(new URL(`/painel?${new URLSearchParams(filters)}`, request.url), 307);
}

/** The results opened with no address parameter at all go back to the period the browser remembers for this store. */
function rememberedPeriod(request: NextRequest, clientId: number): NextResponse | null {
  if (request.method !== 'GET' || request.nextUrl.pathname !== '/painel/resultados' || request.nextUrl.search) return null;
  const period = decodePeriod(request.cookies.get(periodCookieName(clientId))?.value);
  if (!Object.keys(period).length) return null;
  return NextResponse.redirect(new URL(`/painel/resultados?${new URLSearchParams(period)}`, request.url), 307);
}

/** Next reads the nonce from the policy on the request and stamps it on the scripts it renders. */
function pass(request: NextRequest, headers: Record<string, string>): NextResponse {
  const forwarded = new Headers(request.headers);
  forwarded.set('Content-Security-Policy', headers['Content-Security-Policy']!);
  return NextResponse.next({ request: { headers: forwarded } });
}

// Every page gets the headers; the static build files need none.
export const config = { matcher: ['/((?!_next/static/).*)'] };
