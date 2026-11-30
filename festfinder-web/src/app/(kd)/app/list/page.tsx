import { moved } from '@/kd/app/moved';

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

// The app's map is the map page (/map).
export default async function Page({ searchParams }: Props) {
  await moved('/map', searchParams);
}
