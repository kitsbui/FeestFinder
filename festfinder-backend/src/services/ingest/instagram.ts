import type { Ctx } from '../../context.ts';
import { json, one } from '../../db/index.ts';
import type { UserSession } from '../../http/guards.ts';
import { sha256 } from '../../lib/crypto.ts';
import { badRequest, notFound } from '../../lib/errors.ts';
import { L } from '../../lib/i18n.ts';
import { cityOf } from '../../lib/places.ts';
import { dateIn } from '../../lib/time.ts';
import { appendAudit } from '../audit.ts';
import { refreshDerived } from '../events.ts';
import { posterCover, storeImage } from '../image-store.ts';
import { igPosts } from '../meta.ts';
import { conflictsWith, createCandidate, enrich, flagRisk, matchVenue } from './candidate.ts';
import { refreshConfidence } from './confidence.ts';
import { readByRules } from './extract.ts';
import { finalize } from './normalize.ts';
import { findExact, findSimilar, MATCH_RULES } from './resolve.ts';
import { isRejection } from './types.ts';
import { captionDate, type DateMiss } from './when.ts';

/*
 * An admin imports an organiser's Instagram posts (owner, 2026-11-07; never on a schedule):
 *
 *   posts (Business Discovery, or captions pasted) → the caption read (extract.ts) and its date
 *   (when.ts) → normalize → resolve → a source on the event already listed, or a new listing of
 *   that organiser in the review queue, with the poster as its cover
 *
 * A post imported once is never read again, whatever became of its listing (event_sources keeps
 * it, rejected or not). A post that names no date, or a weekday that does not match it, is handed
 * back for a person to enter. The caption is kept as the source's evidence.
 */

export const IG_PROVIDER = 'instagram';
const RESERVED = new Set(['p', 'reel', 'reels', 'stories', 'explore', 'tv']);

/** "https://www.instagram.com/cinesaigon/?igsh=…" → "cinesaigon". */
export function igHandle(link: string | null | undefined): string | null {
  try {
    const h = new URL(link ?? '').pathname.split('/').find(Boolean);
    return h && /^[a-z0-9_.]{1,30}$/i.test(h) && !RESERVED.has(h.toLowerCase()) ? h : null;
  } catch { return null; }
}

export interface PastedPost { caption: string; url?: string; postedAt?: string }
export interface ImportResult {
  handle: string | null;
  seen: number;
  created: { id: string; slug: string; title: string; startsOn: string; possibleDuplicate: boolean }[];
  merged: { id: string; slug: string; title: string }[];
  manual: { url: string | null; reason: DateMiss | 'no_title'; excerpt: string }[];
  skipped: number;
}

/** What the Console shows above the button. */
export async function importState(ctx: Ctx, organizerId: string) {
  const org = await one<{ links: Record<string, string> }>(ctx.db, 'select links from organizers where id = $1', [organizerId]);
  if (!org) throw notFound();
  const last = await one<{ at: Date; actor_label: string; diff: { f: string; b: string }[] }>(ctx.db,
    `select at, actor_label, diff from audit_log where action = 'instagram.import' and target_id = $1 order by seq desc limit 1`, [organizerId]);
  const n = (f: string) => Number(last?.diff.find((d) => d.f === f)?.b ?? 0);
  return {
    handle: igHandle(org.links.instagram),
    graph: !!ctx.config.meta || ctx.config.fakeRemoteMedia,
    lastRun: last ? { at: last.at, by: last.actor_label, created: n('created'), merged: n('merged'), manual: n('manual'), skipped: n('skipped') } : null,
  };
}

export async function importInstagram(ctx: Ctx, organizerId: string, s: UserSession, pasted?: PastedPost[]): Promise<ImportResult> {
  const org = await one<{ name: string; links: Record<string, string>; markets: string[] }>(ctx.db, 'select name, links, markets from organizers where id = $1', [organizerId]);
  if (!org) throw notFound();
  const handle = igHandle(org.links.instagram);
  const now = ctx.clock.now();
  if (!pasted && !handle) throw badRequest('no_instagram', L('Add the organiser’s Instagram link first', 'Hãy thêm link Instagram của nhà tổ chức trước'));
  const posts = pasted
    ? pasted.map((p) => ({ id: `text:${sha256(p.caption.trim()).slice(0, 24)}`, caption: p.caption, url: p.url ?? null, postedAt: p.postedAt ?? now.toISOString(), image: null }))
    : (await igPosts(ctx, handle!)).map((p) => ({ ...p, url: p.permalink as string | null }));
  // A caption that names no place is at the organiser's usual venue, in their city.
  const last = await one<{ city: string; venue_name: string; address: string | null }>(ctx.db,
    `select city, venue_name, address from events where organizer_id = $1 and venue_name is not null and city is not null
      group by city, venue_name, address order by count(*) desc, max(starts_on) desc limit 1`, [organizerId]);
  const city = cityOf(last?.city ?? org.markets[0]);

  const out: ImportResult = { handle, seen: posts.length, created: [], merged: [], manual: [], skipped: 0 };
  for (const p of posts) {
    const externalId = `ig:${p.id}`;
    if (await findExact(ctx.db, IG_PROVIDER, externalId, [p.url])) { out.skipped++; continue; }
    const read = ctx.captions ? await ctx.captions.read(p.caption).catch(() => readByRules(p.caption)) : readByRules(p.caption);
    if (read.isEvent === false) { out.skipped++; continue; }
    const excerpt = p.caption.trim().slice(0, 160);
    const when = captionDate(p.caption, dateIn(new Date(p.postedAt), city.timezone));
    if ('miss' in when) {
      // Without Claude a menu and a night look alike: a post with no date at all is not one.
      if (read.isEvent === null && when.miss === 'no_date') out.skipped++;
      else out.manual.push({ url: p.url, reason: when.miss, excerpt });
      continue;
    }
    if (!read.title) { out.manual.push({ url: p.url, reason: 'no_title', excerpt }); continue; }
    const n = finalize({
      title: read.title, description: p.caption, start: when.time ? `${when.date}T${when.time}` : when.date,
      venueName: read.venue ?? last?.venue_name, address: read.venue ? null : last?.address, lineup: read.lineup, eventUrl: p.url,
    }, { now, fallbackCity: city.slug, wallClock: true });
    if (isRejection(n)) { out.skipped++; continue; }

    const done = await ctx.db.tx(async (q) => {
      const venue = await matchVenue(q, n);
      const match = await findSimilar(q, {
        title: n.title, startsOn: n.startsOn, startTime: n.startTime, city: n.city, venueId: venue?.id ?? null,
        venueName: venue?.name ?? n.venueName, lat: venue?.lat ?? null, lng: venue?.lng ?? null, lineup: n.lineup,
      });
      const merge = !!match && match.score >= MATCH_RULES.mergeAt;
      // FeestFinder lists electronic music only: a new night of another genre is not filed.
      if (!merge && n.otherGenre) return null;
      const eventId = merge ? match!.eventId : await createCandidate(q, { name: `Instagram @${handle ?? org.name}`, url: p.url }, n, venue, match, now, 'community', organizerId);
      if (merge) await enrich(q, eventId, n, now, organizerId);
      else if (read.description) await q.query('update events set description = $2 where id = $1', [eventId, json(read.description)]);
      await q.query(
        `insert into event_sources (event_id, provider, authority, external_id, source_url, source_host, provider_confidence,
                                    match_score, match_reason, conflicts, evidence, first_seen_at, last_seen_at, added_by)
         values ($1,$2,'official',$3,$4,'instagram.com',70,$5,$6,$7,$8,$9,$9,$10)`,
        [eventId, IG_PROVIDER, externalId, p.url, merge ? match!.score : null, merge ? match!.reason : null,
          json(merge ? await conflictsWith(q, eventId, n) : []), p.caption, now, s.user.id]);
      if (!merge) {
        await refreshDerived(q, eventId, now);
        await flagRisk(q, eventId, match, now);
      }
      const ev = (await one<{ id: string; slug: string; title: string; starts_on: string }>(q, 'select id, slug, title, starts_on::text as starts_on from events where id = $1', [eventId]))!;
      return { ev, merge, possibleDuplicate: !!match && !merge };
    });
    if (!done) { out.skipped++; continue; }
    const { ev } = done;
    if (done.merge) { out.merged.push({ id: ev.id, slug: ev.slug, title: ev.title }); continue; }
    out.created.push({ id: ev.id, slug: ev.slug, title: ev.title, startsOn: ev.starts_on, possibleDuplicate: done.possibleDuplicate });
    // Meta's picture links expire: the poster becomes the listing's own cover. A poster that does not load leaves none.
    if (p.image) {
      try {
        const cover = await storeImage(ctx, await posterCover((await ctx.fetchImageFull(p.image)).bytes), 'cover', s.user.id);
        await ctx.db.query('update events set cover_url = $2 where id = $1 and cover_url is null', [ev.id, cover.url]);
      } catch (e) { ctx.log(`instagram poster ${ev.id}: ${(e as Error).message}`); }
    }
  }

  const touched = [...out.created, ...out.merged].map((e) => e.id);
  if (touched.length) await refreshConfidence(ctx.db, now, touched);
  await ctx.db.tx((q) => appendAudit(q, {
    at: now, actorType: 'admin', actorId: s.user.id, actorLabel: s.user.name || 'FeestFinder Admin', action: 'instagram.import',
    targetType: 'organizer', targetId: organizerId, targetLabel: org.name,
    diff: [['created', out.created.length], ['merged', out.merged.length], ['manual', out.manual.length], ['skipped', out.skipped]].map(([f, b]) => ({ f: String(f), a: '—', b: String(b) })),
  }));
  return out;
}
