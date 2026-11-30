'use client';
/**
 * The home list's nights by day (design v2 phase 2). The first page comes from the server; the next
 * ones load as the "Xem thêm" link nears the screen, or when it is pressed. That link is an address
 * of its own (`?cursor=`), so it works without JavaScript. A feed ad goes after about every eighth
 * night, at most one to a day; it is fetched here, so no ad is in the server's HTML.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { FF } from '@/runtime/ff';
import { pick, type Lang } from '../../copy';
import { inLang, KdLink } from '../../link';
import { buttonClass } from '../../ui/actions';
import type { Card } from '../../types';
import { AdBanner, type Ad } from './ad';
import { DayGrid, eagerIdOf, groupByDay, type DayGroup } from './days';
import { LIST } from './copy';

/** A feed ad after about this many nights. */
const FEED_EVERY = 8;

/** One feed ad, fetched when its slot is drawn. */
function FeedAd({ lang }: { lang: Lang }) {
  const [ad, setAd] = useState<Ad | null>(null);
  useEffect(() => {
    let live = true;
    void (async () => {
      const out: { ad: Ad | null } = await FF.maybe(FF.get('/ads?placement=feed', { lang }), { ad: null });
      if (live) setAd(out.ad);
    })();
    return () => { live = false; };
  }, [lang]);
  return ad ? <AdBanner ad={ad} lang={lang} /> : null;
}

/** The feed ads' places: after the day that brings the count past each eighth night, at most one to a day. */
function feedSlots(groups: DayGroup[], lang: Lang): Record<string, ReactNode> {
  const slots: Record<string, ReactNode> = {};
  let count = 0, at = FEED_EVERY;
  for (const g of groups) {
    count += g.items.length;
    if (count >= at) {
      slots[g.key] = <FeedAd lang={lang} />;
      at = count + FEED_EVERY;
    }
  }
  return slots;
}

export function ListBrowser({ items: first, nextCursor, today, lang, address, api, eager, countries }: {
  items: Card[]; nextCursor: string | null; today: string | null; lang: Lang;
  /** The home address's query without its cursor: "Xem thêm" keeps the chosen list. */
  address: string;
  /** The API's query for the same list without its cursor. */
  api: string;
  /** Whether the first picture here loads eagerly (no highlight above it). */
  eager: boolean;
  /** The country's name by ISO code, shown after a night's city. */
  countries: Record<string, string | undefined>;
}) {
  const T = pick(LIST, lang);
  const [items, setItems] = useState(first);
  const [next, setNext] = useState(nextCursor);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const loading = useRef(false);
  const sentinel = useRef<HTMLDivElement>(null);

  const more = useCallback(async () => {
    if (!next || loading.current) return;
    loading.current = true;
    setBusy(true);
    setFailed(false);
    try {
      const out: { items: Card[]; nextCursor: string | null } = await FF.get(`/events?${api}&cursor=${encodeURIComponent(next)}`, { lang });
      setItems((prev) => {
        const have = new Set(prev.map((e) => e.id));
        return [...prev, ...out.items.filter((e) => !have.has(e.id))];
      });
      setNext(out.nextCursor ?? null);
    } catch {
      setFailed(true);
    } finally {
      loading.current = false;
      setBusy(false);
    }
  }, [api, lang, next]);

  // The next page loads as the link comes within 600px of the screen; a failed load waits for "Thử lại".
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !next || !('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((x) => x.isIntersecting)) void more();
    }, { rootMargin: '600px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [next, more]);

  const groups = useMemo(() => groupByDay(items, lang, today, today), [items, lang, today]);
  const eagerId = eager ? eagerIdOf(groups) : undefined;
  const after = useMemo(() => feedSlots(groups, lang), [groups, lang]);
  const href = next ? inLang('/?' + [address, 'cursor=' + encodeURIComponent(next)].filter(Boolean).join('&'), lang) : '';

  return (
    <>
      <DayGrid groups={groups} lang={lang} eagerId={eagerId} countries={countries} after={after} />
      {failed ? (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className="kd-s">{T.loadFailed}</p>
          <button type="button" className={buttonClass({ tone: 'ghost', size: 'sm' })} onClick={() => void more()}>{T.retry}</button>
        </div>
      ) : null}
      {next ? (
        <>
          <div ref={sentinel} aria-hidden="true" />
          <KdLink href={href} aria-disabled={busy || undefined} className={buttonClass({}, 'self-center')} onClick={(e) => { e.preventDefault(); void more(); }}>
            {T.seeMore}
          </KdLink>
        </>
      ) : null}
    </>
  );
}
