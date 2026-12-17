import { JournalView } from '@/components/journal/JournalView';

export const metadata = { title: 'Work Journal' };

export default async function JournalPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { view } = await searchParams;
  return <JournalView initialView={view} />;
}
