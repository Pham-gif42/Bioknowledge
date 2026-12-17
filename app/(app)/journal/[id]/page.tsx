import { WorkEntryView } from '@/components/journal/WorkEntryView';

export default async function WorkEntryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <WorkEntryView key={id} id={id} />;
}
