import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Ctx } from '../context.ts';
import type { Queryable } from '../db/index.ts';
import { one } from '../db/index.ts';
import { randomToken, sha256 } from '../lib/crypto.ts';

export const SESSION_COOKIE = 'ff_session';
const USER_TTL_DAYS = 60;

/** How a session was signed in. Admin rights can require 'google' (config.adminSignIn). */
export type SignInMethod = 'google' | 'fb' | 'ig' | 'tiktok' | 'password' | 'email' | 'phone' | 'guest' | 'impersonation';

export interface SessionInfo {
  tokenHash: string;
  kind: 'user';
  readOnly: boolean;
  impersonatorId: string | null;
  method: SignInMethod | null;
  /** `role` is what this session may do: an admin account signed in another way than the policy asks acts as a user. */
  user: { id: string; name: string; email: string | null; phone: string | null; phoneVerified: boolean; role: 'user' | 'admin'; locale: 'en' | 'vi'; adminNeedsGoogle: boolean } | null;
}

export async function createSession(
  q: Queryable, now: Date,
  opts: { kind: 'user'; userId: string; method: SignInMethod; readOnly?: boolean; impersonatorId?: string; ttlMs?: number },
): Promise<{ token: string; expiresAt: Date }> {
  const token = randomToken();
  const ttl = opts.ttlMs ?? USER_TTL_DAYS * 86400_000;
  const expiresAt = new Date(now.getTime() + ttl);
  await q.query(
    `insert into sessions (token_hash, kind, user_id, read_only, impersonator_id, created_at, expires_at, method)
     values ($1,'user',$2,$3,$4,$5,$6,$7)`,
    [sha256(token), opts.userId, !!opts.readOnly, opts.impersonatorId ?? null, now, expiresAt, opts.method]);
  return { token, expiresAt };
}

/** Whether a session signed in this way may use an admin account's rights. */
export function adminMethodOk(ctx: Ctx, method: string | null): boolean {
  return ctx.config.adminSignIn === 'any' || method === 'google';
}

function tokenFrom(req: FastifyRequest): string | null {
  const auth = req.headers.authorization;
  if (auth?.startsWith('Bearer ')) return auth.slice(7).trim() || null;
  return req.cookies?.[SESSION_COOKIE] ?? null;
}

export async function resolveSession(ctx: Ctx, req: FastifyRequest): Promise<SessionInfo | null> {
  const token = tokenFrom(req);
  if (!token) return null;
  const row = await one<any>(ctx.db,
    `select s.token_hash, s.kind, s.read_only, s.impersonator_id, s.expires_at, s.method,
            u.id as u_id, u.name as u_name, u.email as u_email, u.phone as u_phone, u.phone_verified_at as u_phone_verified_at, u.role as u_role, u.locale as u_locale
       from sessions s
       left join users u on u.id = s.user_id
      where s.token_hash = $1 and s.kind = 'user'`, [sha256(token)]);
  if (!row || new Date(row.expires_at) <= ctx.clock.now()) return null;
  const adminNeedsGoogle = row.u_role === 'admin' && !adminMethodOk(ctx, row.method);
  return {
    tokenHash: row.token_hash,
    kind: row.kind,
    readOnly: row.read_only,
    impersonatorId: row.impersonator_id,
    method: row.method,
    user: row.u_id ? {
      id: row.u_id, name: row.u_name, email: row.u_email, phone: row.u_phone, phoneVerified: !!row.u_phone_verified_at,
      role: adminNeedsGoogle ? 'user' : row.u_role, locale: row.u_locale, adminNeedsGoogle,
    } : null,
  };
}

/** Web clients get an httpOnly cookie; apps read `token` from the body and send it as a Bearer header. */
export function setSessionCookie(ctx: Ctx, reply: FastifyReply, token: string, expiresAt: Date) {
  // The browser reads Expires by its own clock: a clock pinned for the screen tests and the preview
  // (FF_NOW) would hand it a date already past, and the cookie would be dropped at once.
  const left = expiresAt.getTime() - ctx.clock.now().getTime();
  reply.setCookie(SESSION_COOKIE, token, {
    httpOnly: true, sameSite: 'lax', secure: ctx.config.cookieSecure, path: '/', expires: new Date(Date.now() + left),
  });
}
