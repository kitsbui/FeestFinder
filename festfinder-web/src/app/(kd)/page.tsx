import type { Metadata } from 'next';
import { ListPage } from '@/kd/web/list/page';
import { homeMetadata } from '@/components/seo-meta';

// The home page is the nights by day (owner, 2026-11-12); /list redirects here. It reads the address
// (the chips, the search, the cursor of "Xem thêm"), so it renders per request; the API's answers are
// cached 60 s (lib/api.ts). One city's list, /?city=<slug>, is in/[city].
export const metadata: Metadata = homeMetadata('vi');

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <ListPage lang="vi" query={await searchParams} />;
}
