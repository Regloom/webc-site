import { redirect } from '@sveltejs/kit';
import { sequence } from '@sveltejs/kit/hooks';
import { building } from '$app/env';
import { LANGS, pickLang, pickTheme, UI5_THEMES } from '#lib/config.js';
import { getAuth } from '#lib/server/auth.js';
import { ensureDbReady } from '#lib/server/db/index.js';

const YEAR = 60 * 60 * 24 * 365;

/** @type {import('@sveltejs/kit/hooks').Handle} */
async function authHandle({ event, resolve }) {
  if (building) {
    event.locals.user = null;
    event.locals.session = null;
    return resolve(event);
  }

  await ensureDbReady();
  const auth = getAuth();

  if (event.url.pathname === '/api/auth' || event.url.pathname.startsWith('/api/auth/')) {
    return auth.handler(event.request);
  }

  const sessionData = await auth.api.getSession({
    headers: event.request.headers
  });

  event.locals.user = sessionData?.user ?? null;
  event.locals.session = sessionData?.session ?? null;

  // Guard private invoice routes by matched route.id (never raw pathname)
  const routeId = event.route.id ?? '';
  if (routeId.startsWith('/invoices') && !event.locals.user) {
    const next = encodeURIComponent(event.url.pathname + event.url.search);
    redirect(303, `/login?next=${next}`);
  }
  if (routeId.startsWith('/api/invoices') && !event.locals.user) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  return resolve(event);
}

/** @type {import('@sveltejs/kit/hooks').Handle} */
async function i18nThemeHandle({ event, resolve }) {
  const query = event.url.searchParams.get('lang');
  const lang = pickLang(event.cookies.get('lang'), event.request.headers.get('accept-language'), query);
  const theme = pickTheme(event.cookies.get('theme'));
  event.locals.lang = lang;
  event.locals.theme = theme;

  // An explicit ?lang= (e.g. from a search result) is remembered for the following pages
  if (query && LANGS.includes(query) && event.cookies.get('lang') !== query) {
    event.cookies.set('lang', query, { path: '/', maxAge: YEAR, sameSite: 'lax', httpOnly: false });
  }

  // Render <html lang>, data-theme and the UI5 boot config on the server so there is no flash on load.
  const response = await resolve(event, {
    transformPageChunk: ({ html }) =>
      html
        .replace('%lang%', lang)
        .replace('%theme%', theme)
        .replace('%ui5-theme%', UI5_THEMES[theme])
        .replace('%ui5-lang%', lang)
  });

  // Without ?lang= the same URL can render in either language
  if (response.headers.get('content-type')?.startsWith('text/html')) {
    response.headers.append('Vary', 'Accept-Language, Cookie');
  }
  return response;
}

export const handle = sequence(authHandle, i18nThemeHandle);
