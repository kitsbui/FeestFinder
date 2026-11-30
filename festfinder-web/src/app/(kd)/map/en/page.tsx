import type { Metadata } from 'next';
import { MapPage } from '@/kd/web/list/page';
import { mapMetadata } from '@/components/seo-meta';

// /map?lang=en, rewritten here in next.config.ts.
export const revalidate = 60;

export const metadata: Metadata = mapMetadata('en');

export default function Page() {
  return <MapPage lang="en" />;
}
