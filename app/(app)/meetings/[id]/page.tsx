import { MeetingView } from '@/components/journal/MeetingView';

export default async function MeetingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <MeetingView key={id} id={id} />;
}
