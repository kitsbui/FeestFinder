import type { Metadata } from 'next';
import { MapPage } from '@/kd/web/list/page';
import { mapMetadata } from '@/components/seo-meta';

// /map?lang=ja, rewritten here in next.config.ts.
export const revalidate = 60;

export const metadata: Metadata = mapMetadata('ja');

export default function Page() {
  return <MapPage lang="ja" />;
}
