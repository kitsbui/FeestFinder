import type { Ctx } from '../context.ts';
import { AppError } from '../lib/errors.ts';
import { L } from '../lib/i18n.ts';

/*
 * Meta's Graph API, read only: an organiser's public Instagram posts through Business Discovery,
 * asked by FeestFinder's own Instagram Business account (META_IG_USER_ID, META_ACCESS_TOKEN: a
 * System User token). Business Discovery reads Business and Creator accounts only.
 */

/** The Graph API version of every Meta call (Instagram here, Facebook Login in oauth.ts). Each lives about two years: https://developers.facebook.com/docs/graph-api/changelog */
export const GRAPH_VERSION = 'v26.0';
export const GRAPH = `https://graph.facebook.com/${GRAPH_VERSION}`;

/** One answer of the Graph API. The address carries the token: never log it. */
export type GraphFetcher = (url: string) => Promise<{ status: number; body: any }>;

export const fetchGraph: GraphFetcher = async (url) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  return { status: res.status, body: await res.json().catch(() => null) };
};

export interface IgPost { id: string; caption: string; permalink: string; postedAt: string; image: string | null }

interface Media { id: string; caption?: string; media_type: string; media_url?: string; thumbnail_url?: string; permalink: string; timestamp: string; children?: { data: Media[] } }

/** The picture a post shows: a reel's cover, a carousel's first picture. */
const imageOf = (m: Media): string | null =>
  m.media_type === 'VIDEO' ? m.thumbnail_url ?? null
    : m.media_type === 'CAROUSEL_ALBUM' ? (m.children?.data[0] ? imageOf(m.children.data[0]) : null)
      : m.media_url ?? null;

/** The latest 25 posts of a public Business or Creator account. */
export async function igPosts(ctx: Ctx, handle: string): Promise<IgPost[]> {
  const meta = ctx.config.meta;
  if (!meta && !ctx.config.fakeRemoteMedia) throw new AppError(503, 'meta_off', L('Instagram import is not set up', 'Chưa cài đặt nhập bài từ Instagram'));
  const fields = `business_discovery.username(${handle}){media.limit(25){id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,children{media_type,media_url,thumbnail_url}}}`;
  const url = `${GRAPH}/${meta?.igUserId ?? 'fake'}?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(meta?.token ?? 'fake')}`;
  const { status, body } = await ctx.fetchGraph(url);
  const err = body?.error;
  if (err?.code === 190) throw new AppError(502, 'meta_token', L('The Meta token has expired: make a new one', 'Token Meta hết hạn: hãy tạo token mới'));
  if (err || status !== 200 || !body?.business_discovery) {
    // Code 110 / subcode 2207013: no such account, or a personal one.
    throw new AppError(502, 'meta_account', L(`Instagram cannot read @${handle}: it must be a public Business or Creator account`, `Instagram không đọc được @${handle}: tài khoản phải là Business hoặc Creator công khai`));
  }
  return ((body.business_discovery.media?.data ?? []) as Media[]).map((m) => ({
    id: m.id, caption: m.caption ?? '', permalink: m.permalink, postedAt: m.timestamp, image: imageOf(m),
  }));
}

/**
 * The network of the tests and the offline preview (FAKE_REMOTE_MEDIA): every handle has these
 * posts, written around the prototype's Monday 14 September 2026; pictures on pics.example open.
 */
export const fakeGraph: GraphFetcher = async () => {
  const pic = (n: string) => `https://pics.example/ig/${n}.jpg?w=1080&h=1350`;
  const post = (id: string, day: string, caption: string, extra: Partial<Media>): Media =>
    ({ id, caption, media_type: 'IMAGE', permalink: `https://www.instagram.com/p/FIXTURE${id}/`, timestamp: `2026-09-${day}T12:00:00+0000`, ...extra });
  return {
    status: 200,
    body: {
      business_discovery: {
        media: {
          data: [
            post('1001', '12', 'ROADTRIP TO CINÉ #20 - BASSJACKERS - FRIDAY 18.09\nDoors 22:00. Inbox for tables.', { media_url: pic('1001') }),
            post('1002', '13', 'TECHNO SATURDAY with ADAM BEYER\nSAT 26.09 · 22h', {
              media_type: 'CAROUSEL_ALBUM', children: { data: [{ id: '10021', media_type: 'IMAGE', media_url: pic('10021') } as Media] },
            }),
            post('1003', '11', 'DEEP HOUSE SUNDAY - SUN 20.09 - 21:00', { media_type: 'VIDEO', thumbnail_url: pic('1003') }),
            post('1004', '10', 'Menu mới: cocktail signature', { media_url: pic('1004') }),
            post('1005', '12', 'HALLOWEEN AT CINÉ - THU 31.10', { media_url: pic('1005') }),
          ],
        },
      },
    },
  };
};
