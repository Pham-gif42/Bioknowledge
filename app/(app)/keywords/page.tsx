import { KeywordsView } from '@/components/knowledge/KeywordsView';

export const metadata = { title: 'Keywords' };

export default async function KeywordsPage({ searchParams }: { searchParams: Promise<{ k?: string }> }) {
  const { k } = await searchParams;
  return <KeywordsView initial={k ?? null} />;
}
