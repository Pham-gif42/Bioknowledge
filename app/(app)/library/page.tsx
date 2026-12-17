import { LibraryView } from '@/components/library/LibraryView';

export const metadata = { title: 'Articles & Files' };

export default async function LibraryPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  return <LibraryView initialTab={tab === 'files' ? 'files' : 'articles'} />;
}
