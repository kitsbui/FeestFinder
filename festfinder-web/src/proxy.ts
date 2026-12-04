import { NextResponse, type NextRequest } from 'next/server';
import { isCutOver } from './kd/cutover';
import { cookieLang, LANG_COOKIE, langRedirect } from './kd/lang-pref';

/*
 * Every path that is not one of this app's pages is the API's: this proxy forwards it there with
 * fetch and answers with the API's response (the `fallback` rewrite in next.config.ts only
 * catches the paths the matcher below leaves out). Not a rewrite: on Vercel, request headers a
 * proxy adds never reach a rewrite to another deployment, from next.config or from the proxy.
 *
 * Vercel overwrites X-Forwarded-For on the way in, so the API would see this app's address for
 * every visitor: one rate limit, one sign-in throttle and one view count for everyone. With
 * WEB_PROXY_SECRET set here and on the API, each request carries the visitor's address and
 * country and this site's origin (so Google sign-in comes back here), signed by the secret.
 * Without it, the API sees the request as before.
 *
 * Signed only behind an edge that names the visitor itself and overwrites what a client sent:
 * Vercel's (X-Forwarded-For, X-Vercel-IP-Country) or Cloudflare's (CF-Connecting-IP, CF-IPCountry;
 * wrangler.jsonc sets FF_EDGE=cloudflare). Anywhere else a client could put any address there, and
 * this would sign it.
 */

/** Where the FeestFinder API runs (as in next.config.ts). */
const API = process.env.FF_API_ORIGIN ?? 'http://localhost:4000';
/** Which edge sits in front of this app. Read per request: on Workers the bindings fill process.env once a request arrives. */
const edge = (): 'vercel' | 'cloudflare' | null =>
  process.env.VERCEL === '1' ? 'vercel' : process.env.FF_EDGE === 'cloudflare' ? 'cloudflare' : null;
const secret = () => (edge() ? (process.env.WEB_PROXY_SECRET ?? '').trim() : '');
/**
 * A preview of this app talks to a preview of the API, which Vercel Authentication guards: the
 * API project's "Protection Bypass for Automation" secret lets this server through (README, Deploy
 * on Vercel, step 6). Never set in production, never sent to a browser.
 */
const BYPASS = (process.env.FF_API_BYPASS ?? '').trim();
const OURS = ['x-ff-web-secret', 'x-ff-client-ip', 'x-ff-client-country', 'x-ff-web-origin', 'x-ff-session'];
/** The API's session cookie (`SESSION_COOKIE` in festfinder-backend/src/http/session.ts). */
const SESSION = /(?:^|;\s*)ff_session=/;
/** Hop-by-hop and framing headers, which the fetch sets for itself. */
const HOP = ['host', 'connection', 'keep-alive', 'proxy-connection', 'transfer-encoding', 'te', 'trailer', 'upgrade', 'expect', 'content-length'];
/** The router's own headers, which this proxy sees (next.config.ts `skipProxyUrlNormalize`) and the API never needs. */
const ROUTER = ['rsc', 'next-router-state-tree', 'next-router-prefetch', 'next-router-segment-prefetch', 'next-hmr-refresh'];

/** This app's own paths besides its pages: Next's, the sitemap and robots, its page refresh (kd-fresh), the old landing URLs it redirects. */
const OWN = /^\/(_next\/|__next|sitemap\.xml$|robots\.txt$|kd-fresh$|(vi|en)\/)/;

/** Whether this app answers a path itself. The Markdown versions of its pages are the API's. */
function isOwn(path: string): boolean {
  return !path.endsWith('.md') && (OWN.test(path) || isCutOver(path));
}

export async function proxy(request: NextRequest) {
  // The address as the visitor asked for it: without the router's `_rsc`, which `skipProxyUrlNormalize`
  // (next.config.ts) leaves on it, taken off as Next would (the rest of the query written the same way).
  const url = request.nextUrl.clone();
  url.searchParams.delete('_rsc');
  const { pathname, search } = url;
  // A page opened in the browser at /gigs (the API's JSON board) goes to the artist studio's opportunities: the document only,
  // so fetch and JSON calls to the same address still reach the API.
  if (pathname === '/gigs' && request.method === 'GET' && (request.headers.get('accept') ?? '').includes('text/html')) {
    return NextResponse.redirect(new URL('/studio/artist/opportunities' + search, request.nextUrl), 307);
  }
  if (isOwn(pathname)) {
    // A page in the language this visitor reads (English when new, then their last choice: kd/lang-pref.ts).
    if (request.method === 'GET') {
      const move = langRedirect({ path: pathname, search, cookie: cookieLang(request.headers.get('cookie')), ua: request.headers.get('user-agent') });
      if (move) {
        // Never the router's prefetch (of a link, and of every linked path without its query): a moved
        // one is followed, fetched again and left unread, so a page load never goes quiet. No content
        // is a miss to the router (it may try again later); the click is a navigation, which moves.
        if (request.headers.has('next-router-prefetch')) return new NextResponse(null, { status: 204, headers: { 'cache-control': 'private, no-store' } });
        const res = NextResponse.redirect(new URL(move.to, request.nextUrl), 307);
        if (move.set) res.cookies.set(LANG_COOKIE, move.set, { path: '/', maxAge: 400 * 86400, sameSite: 'lax', secure: request.nextUrl.protocol === 'https:' });
        return res;
      }
    }
    return NextResponse.next();
  }
  const headers = new Headers(request.headers);
  // Only this proxy speaks these headers; Vercel's own (its OIDC token among them) stay here.
  for (const h of [...OURS, ...HOP, ...ROUTER]) headers.delete(h);
  for (const h of [...headers.keys()]) if (h.startsWith('x-vercel-') || h.startsWith('x-middleware-')) headers.delete(h);
  if (BYPASS) headers.set('x-vercel-protection-bypass', BYPASS);
  // Whether the visitor is signed in, as one yes: the API's public reads vary on this header for
  // the CDN (Vercel does not cache a response that varies on Cookie), so a signed-in visitor never
  // gets the shared copy of a list that marks what they saved.
  if (SESSION.test(request.headers.get('cookie') ?? '')) headers.set('x-ff-session', '1');
  // Unencoded, so the body passes through as it came (fetch would decode it and keep the header).
  headers.set('accept-encoding', 'identity');
  // The edge names the visitor and overwrites anything a client sent: Vercel in X-Forwarded-For,
  // Cloudflare in CF-Connecting-IP (its X-Forwarded-For keeps what the client sent, before the address).
  const onCloudflare = edge() === 'cloudflare';
  const ip = onCloudflare
    ? request.headers.get('cf-connecting-ip')
    : (request.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || request.headers.get('x-real-ip');
  for (const h of [...headers.keys()]) if (h.startsWith('cf-')) headers.delete(h);
  const SECRET = secret();
  if (SECRET.length >= 32 && ip) {
    headers.set('x-ff-web-secret', SECRET);
    headers.set('x-ff-client-ip', ip);
    const country = request.headers.get(onCloudflare ? 'cf-ipcountry' : 'x-vercel-ip-country');
    if (country) headers.set('x-ff-client-country', country);
    // The address the visitor used (Vercel's edge sets these); the API takes it only if it is one of ours.
    const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
    const proto = request.headers.get('x-forwarded-proto') ?? request.nextUrl.protocol.replace(':', '');
    if (host) headers.set('x-ff-web-origin', `${proto}://${host}`);
  }
  const method = request.method;
  let body: ArrayBuffer | undefined;
  try {
    body = method === 'GET' || method === 'HEAD' ? undefined : await request.arrayBuffer();
  } catch (e) {
    // The visitor went away while sending (a beacon cut off by leaving the page): nobody waits for an answer.
    if (request.signal.aborted || (e as { code?: string })?.code === 'ECONNRESET' || (e as Error)?.message === 'aborted') return new NextResponse(null, { status: 499 });
    throw e;
  }
  let res: Response;
  try {
    res = await fetch(new URL(pathname + search, API), { method, headers, body, redirect: 'manual', cache: 'no-store' });
  } catch {
    const message = request.headers.get('x-lang') === 'en' ? 'FeestFinder is not answering. Try again in a moment.' : 'FeestFinder chưa phản hồi. Thử lại sau giây lát.';
    return NextResponse.json({ error: { code: 'unavailable', message } }, { status: 502 });
  }
  const out = new Headers(res.headers);
  for (const h of ['content-encoding', 'content-length', 'transfer-encoding', 'connection', 'keep-alive']) out.delete(h);
  // Next reads a proxy response's Location as an absolute URL (and makes one on this site relative again).
  const location = out.get('location');
  if (location) {
    try { out.set('location', new URL(location, request.nextUrl).href); } catch { out.delete('location'); }
  }
  return new NextResponse(method === 'HEAD' ? null : res.body, { status: res.status, statusText: res.statusText, headers: out });
}

export const config = {
  // Not the files this app serves itself (public/, Google Search Console's verification file among them), nor uploads (/files/) and
  // resized pictures (/img/): those that are the API's (/ui/ files this app lacks, /files/, /img/) reach it through the fallback
  // rewrite, unsigned, which is fine because the API does not rate-limit them, and Vercel's CDN keeps what they say to keep
  // (vercel.json turns that on for /img/: a fetch from here would cost a function call per picture and never be cached).
  matcher: ['/((?!_next/static|_next/image|kd/|icons/|ui/|fonts/|files/|img/|favicon.ico|sw.js|manifest.webmanifest|google69f1c7d1cf79cd6d.html).*)'],
};
