import type { Ctx } from '../../context.ts';
import { many, type Queryable } from '../../db/index.ts';
import type { Lang } from '../../lib/i18n.ts';
import { cityLabel, launchedCities } from '../../lib/places.ts';
import { styleByKey } from '../../lib/styles.ts';
import { searchArtists } from '../artists.ts';
import { OG_HEIGHT, OG_WIDTH } from '../ogimage.ts';
import { baseOf, clip, crumbList, type DirectorySeo, inLang, ogFallback, PUBLIC_EVENT, ROBOTS, shortDay, siteNodes, t, text, vnIso } from './shared.ts';

/* The artist directory pages for search engines and AI assistants. Part of services/seo.ts. */

/** Which directory page a key names: '' for all artists, 'style:hard-techno', 'city:tokyo'. */
export function directoryScope(key: string): { style?: string; city?: string } | null {
  if (!key || key === 'all') return {};
  const [kind, value] = key.split(':');
  if (kind === 'style' && styleByKey(value)) return { style: value };
  if (kind === 'city' && cityLabel(value) && launchedCities().some((c) => c.slug === value)) return { city: value };
  return null;
}

/** A directory page gets indexed once it lists this many artists; thinner ones stay out of search results. */
export const DIRECTORY_INDEX_MIN = 3;

export async function buildDirectorySeo(ctx: Ctx, key: string, lang: Lang = 'vi'): Promise<DirectorySeo | null> {
  const scope = directoryScope(key);
  if (!scope) return null;
  const now = ctx.clock.now();
  const out = await searchArtists(ctx.db, { style: scope.style ? [scope.style] : undefined, city: scope.city, sort: 'next', limit: 60, offset: 0 }, now);
  const vi = lang === 'vi';
  const base = baseOf(ctx);
  const path = scope.style ? `/a/style/${scope.style}` : scope.city ? `/a/city/${scope.city}` : '/a';
  const alternates = { vi: `${base}${path}`, en: `${base}${path}?lang=en`, 'x-default': `${base}${path}` };
  const url = alternates[lang];
  const styleName = scope.style ? text(styleByKey(scope.style)!.label, lang) : '';
  const cityName = scope.city ? text(cityLabel(scope.city), lang) : '';
  const h1 = scope.style ? (vi ? `Nghệ sĩ ${styleName}` : `${styleName} artists`)
    : scope.city ? (vi ? `Nghệ sĩ ở ${cityName}` : `Artists in ${cityName}`)
    : (vi ? 'Nghệ sĩ trên FeestFinder' : 'Artists on FeestFinder');
  const withShows = out.items.filter((a) => a.upcoming > 0);
  const others = out.items.filter((a) => a.upcoming === 0);
  const names = out.items.slice(0, 5).map((a) => a.name);
  const summary = vi
    ? `${out.total} nghệ sĩ${scope.style ? ` chơi ${styleName}` : ''}${scope.city ? ` ở ${cityName}` : ''} trên FeestFinder, ${withShows.length} người có show sắp tới${names.length ? `: ${names.join(', ')}` : ''}.`
    : `${out.total} ${out.total === 1 ? 'artist' : 'artists'}${scope.style ? ` playing ${styleName}` : ''}${scope.city ? ` in ${cityName}` : ''} on FeestFinder, ${withShows.length} with shows coming up${names.length ? `: ${names.join(', ')}` : ''}.`;
  const description = clip(summary, 160);
  const title = clip(`${h1} – ${vi ? 'lịch diễn, booking' : 'shows and bookings'}`, 62);
  const image = { url: ogFallback(base), width: OG_WIDTH, height: OG_HEIGHT, type: 'image/png' };
  const crumbs = [{ name: 'FeestFinder', path: inLang('/', lang) }, { name: t('directory', lang), path: inLang('/a', lang) },
    ...(path !== '/a' ? [{ name: h1, path: inLang(path, lang) }] : [])];
  const updatedAt = out.items.map((a) => new Date(a.updatedAt)).sort((x, y) => y.getTime() - x.getTime())[0] ?? now;
  const line = (a: (typeof out.items)[number]) => [
    a.roles.map((r) => text(r.label, lang)).join(' / '),
    a.styles.slice(0, 2).map((x) => text(x.label, lang)).join(', '),
    a.nextShow ? `${t('nextShow', lang)}: ${a.nextShow.title} (${shortDay(a.nextShow.startsOn, lang)}${a.nextShow.cityLabel ? `, ${text(a.nextShow.cityLabel, lang)}` : ''})` : '',
  ].filter(Boolean).join(' · ');
  const links = (xs: typeof out.items) => xs.map((a) => ({ title: a.name, path: inLang(`/a/${a.slug}`, lang), line: line(a) }));
  const ids = { page: url, list: `${url}#list`, crumbs: `${url}#breadcrumb` };
  const graph = [
    ...siteNodes(base),
    {
      '@type': 'CollectionPage', '@id': ids.page, url, name: `${title} | FeestFinder`, description, inLanguage: lang,
      isPartOf: { '@id': `${base}/#website` }, breadcrumb: { '@id': ids.crumbs }, mainEntity: { '@id': ids.list }, dateModified: vnIso(updatedAt),
    },
    {
      '@type': 'ItemList', '@id': ids.list, name: h1, numberOfItems: out.total,
      itemListElement: out.items.slice(0, 50).map((a, i) => ({ '@type': 'ListItem', position: i + 1, url: `${base}/a/${a.slug}${vi ? '' : '?lang=en'}`, name: a.name })),
    },
    crumbList(base, ids.crumbs, crumbs),
  ];
  return {
    kind: 'directory', lang, url, canonical: url, alternates, markdown: `${path}.md${vi ? '' : '?lang=en'}`,
    title: `${title} | FeestFinder`, description,
    // Only lists worth showing are offered to search results; every filter combination is not a page.
    robots: out.total >= DIRECTORY_INDEX_MIN ? ROBOTS : 'noindex, follow',
    image: { ...image, alt: h1 },
    publishedAt: null,
    updatedAt: vnIso(updatedAt)!,
    headings: { facts: t('facts', lang), about: t('about', lang), upcoming: t('withShows', lang), past: t('others', lang), updated: t('updated', lang) },
    page: {
      crumbs, kicker: t('directory', lang), h1, summary,
      facts: [{ label: t('artistCount', lang), value: String(out.total) }, { label: t('withShows', lang), value: String(withShows.length) }],
      about: '', upcoming: links(withShows), past: links(others),
      otherLang: { label: t('otherLang', lang), path: vi ? `${path}?lang=en` : path },
    },
    jsonLd: { '@context': 'https://schema.org', '@graph': JSON.parse(JSON.stringify(graph)) },
  };
}

/** The directory paths with at least DIRECTORY_INDEX_MIN artists: /a, /a/style/<style>, /a/city/<city>. */
export async function directoryPages(q: Queryable): Promise<string[]> {
  const rows = await many<{ styles: string[]; cities: string[] }>(q,
    `select a.styles || coalesce(array_agg(distinct s) filter (where s is not null), '{}') as styles,
            array_remove(array[a.based_city], null) || coalesce(array_agg(distinct e.city) filter (where e.city is not null), '{}') as cities
       from artists a left join event_artists ea on ea.artist_id = a.id
       left join events e on e.id = ea.event_id and ${PUBLIC_EVENT}
       left join lateral unnest(e.styles) s on true
      where a.hidden_at is null
      group by a.id having a.owner_user_id is not null or count(e.id) > 0`);
  if (rows.length < DIRECTORY_INDEX_MIN) return [];
  const count = (xs: string[]) => xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<string, number>());
  const styles = count(rows.flatMap((r) => [...new Set(r.styles)]));
  const cities = count(rows.flatMap((r) => [...new Set(r.cities)]));
  const launched = new Set(launchedCities().map((c) => c.slug));
  return [
    '/a',
    ...[...styles].filter(([k, n]) => n >= DIRECTORY_INDEX_MIN && styleByKey(k)).map(([k]) => `/a/style/${k}`).sort(),
    ...[...cities].filter(([k, n]) => n >= DIRECTORY_INDEX_MIN && launched.has(k)).map(([k]) => `/a/city/${k}`).sort(),
  ];
}
