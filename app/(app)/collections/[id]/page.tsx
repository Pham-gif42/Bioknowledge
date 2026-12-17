import { CollectionView } from '@/components/collections/CollectionView';

export default async function CollectionPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string; folder?: string }>;
}) {
  const { id } = await params;
  const { tab, folder } = await searchParams;
  return <CollectionView id={id} tabId={tab ?? null} folderId={folder ?? null} />;
}
