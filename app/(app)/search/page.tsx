import { SearchView } from '@/components/SearchView';

export const metadata = { title: 'Search' };

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  return <SearchView key={q ?? ''} initial={q ?? ''} />;
}
