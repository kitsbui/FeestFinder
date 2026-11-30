import type { Metadata } from 'next';
import { MapPage } from '@/kd/web/list/page';
import { mapMetadata } from '@/components/seo-meta';

// The map of every coming night (owner, 2026-11-30); the home page's dashboard without the highlight.
export const metadata: Metadata = mapMetadata('vi');

// The listing changes as events are added and approved; a minute is fresh enough.
export const revalidate = 60;

export default function Page() {
  return <MapPage lang="vi" />;
}
