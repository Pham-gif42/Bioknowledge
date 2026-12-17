import { PageView } from '@/components/pages/PageView';

export default async function KnowledgePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PageView key={id} id={id} />;
}
