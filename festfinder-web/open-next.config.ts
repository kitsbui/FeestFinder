/**
 * How the site runs on Cloudflare Workers (OpenNext, `npm run cf:build`).
 *
 * - ISR pages (`revalidate`) are kept in R2, with a per-region copy in front of it so a hot page
 *   is not read from R2 on every request.
 * - `revalidatePath` (app/kd-fresh/route.ts, after a save) writes to the D1 tag cache, so a
 *   changed page renders again on its next visit everywhere.
 * - Background regeneration goes through a Durable Object queue, one per page at a time.
 */
import { defineCloudflareConfig } from '@opennextjs/cloudflare';
import r2IncrementalCache from '@opennextjs/cloudflare/overrides/incremental-cache/r2-incremental-cache';
import { withRegionalCache } from '@opennextjs/cloudflare/overrides/incremental-cache/regional-cache';
import doQueue from '@opennextjs/cloudflare/overrides/queue/do-queue';
import d1NextTagCache from '@opennextjs/cloudflare/overrides/tag-cache/d1-next-tag-cache';

export default defineCloudflareConfig({
  incrementalCache: withRegionalCache(r2IncrementalCache, { mode: 'long-lived' }),
  queue: doQueue,
  tagCache: d1NextTagCache,
  enableCacheInterception: true,
});
