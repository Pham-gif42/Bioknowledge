import { InboxView } from '@/components/inbox/InboxView';

export const metadata = { title: 'Capture Inbox' };

export default async function InboxPage({ searchParams }: { searchParams: Promise<{ item?: string }> }) {
  const { item } = await searchParams;
  return <InboxView openId={item} />;
}
