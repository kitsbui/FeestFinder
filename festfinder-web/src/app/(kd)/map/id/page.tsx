import type { Metadata } from 'next';
import { MapPage } from '@/kd/web/list/page';
import { mapMetadata } from '@/components/seo-meta';

// /map?lang=id, rewritten here in next.config.ts.
export const revalidate = 60;

export const metadata: Metadata = mapMetadata('id');

export default function Page() {
  return <MapPage lang="id" />;
}
