import { HighlightView } from '@/components/knowledge/HighlightView';

export default async function HighlightPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <HighlightView key={id} id={id} />;
}
