import type { Metadata } from 'next';
import { ListPage } from '@/kd/web/list/page';
import { homeMetadata } from '@/components/seo-meta';

// /?lang=en, rewritten here in next.config.ts. It reads the address (the chips, the
// search, the cursor of "Xem thêm"), so it renders per request; the API's answers are cached 60 s.
export const metadata: Metadata = homeMetadata('en');

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <ListPage lang="en" query={await searchParams} />;
}
