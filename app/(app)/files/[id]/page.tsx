import { FileView } from '@/components/library/FileView';

export default async function FilePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ page?: string; q?: string }> }) {
  const { id } = await params;
  const { page, q } = await searchParams;
  return <FileView key={id} id={id} initialPage={page ? Number(page) || 1 : 1} initialQuery={q ?? ''} />;
}
