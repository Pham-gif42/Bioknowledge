import { AiView } from '@/components/ai/AiView';

export const metadata = { title: 'Ask AI' };

export default async function AiPage({ searchParams }: { searchParams: Promise<{ c?: string; items?: string; collection?: string }> }) {
  const { c, items, collection } = await searchParams;
  const ids = (items ?? '').split(',').filter((x) => /^[0-9a-f-]{36}$/i.test(x));
  return <AiView conversationId={c} itemIds={ids.length ? ids : undefined} collectionId={collection && /^[0-9a-f-]{36}$/i.test(collection) ? collection : undefined} />;
}
