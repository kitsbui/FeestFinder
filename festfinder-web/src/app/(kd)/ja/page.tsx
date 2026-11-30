import type { Metadata } from 'next';
import { ListPage } from '@/kd/web/list/page';
import { homeMetadata } from '@/components/seo-meta';

// /?lang=ja, rewritten here in next.config.ts (design v2 phase 10). It reads the address (the chips, the
// search, the cursor of "Xem thêm"), so it renders per request; the API's answers are cached 60 s.
export const metadata: Metadata = homeMetadata('ja');

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <ListPage lang="ja" query={await searchParams} />;
}
