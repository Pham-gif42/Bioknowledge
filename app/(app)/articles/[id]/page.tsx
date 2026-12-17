import { ArticleView } from '@/components/library/ArticleView';

export default async function ArticlePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ArticleView key={id} id={id} />;
}
