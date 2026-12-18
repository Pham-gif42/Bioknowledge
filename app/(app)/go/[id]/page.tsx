import { notFound, redirect } from 'next/navigation';
import { serverSupabase } from '@/lib/supabase/server';

/** Opens any knowledge item by id, whatever its type. */
export default async function GoToItem({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await serverSupabase();
  const { data } = await supabase.from('knowledge_items').select('item_type').eq('id', id).maybeSingle();
  if (!data) notFound();
  const type = (data as { item_type: string }).item_type;
  if (type === 'article') redirect(`/articles/${id}`);
  if (type === 'file') redirect(`/files/${id}`);
  if (type === 'capture') redirect(`/inbox?item=${id}`);
  if (type === 'work_entry') redirect(`/journal/${id}`);
  if (type === 'meeting') redirect(`/meetings/${id}`);
  if (type === 'map') redirect(`/maps/${id}`);
  if (type === 'ai_conversation') redirect(`/ai?c=${id}`);
  if (type === 'highlight') redirect(`/highlights/${id}`);
  redirect(`/pages/${id}`);
}
