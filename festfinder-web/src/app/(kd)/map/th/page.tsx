import type { Metadata } from 'next';
import { MapPage } from '@/kd/web/list/page';
import { mapMetadata } from '@/components/seo-meta';

// /map?lang=th, rewritten here in next.config.ts.
export const revalidate = 60;

export const metadata: Metadata = mapMetadata('th');

export default function Page() {
  return <MapPage lang="th" />;
}
