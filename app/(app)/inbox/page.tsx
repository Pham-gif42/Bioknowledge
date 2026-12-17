import { InboxView } from '@/components/inbox/InboxView';

export const metadata = { title: 'Capture Inbox' };

export default async function InboxPage({ searchParams }: { searchParams: Promise<{ item?: string; ai?: string }> }) {
  const { item, ai } = await searchParams;
  return <InboxView openId={item} autoAi={ai === '1'} />;
}
