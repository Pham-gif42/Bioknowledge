import { Inbox } from 'lucide-react';
import { ComingSoon } from '@/components/ComingSoon';

export const metadata = { title: 'Capture Inbox' };

export default function Page() {
  return (
    <ComingSoon
      title="Capture Inbox"
      phase={2}
      icon={<Inbox className="h-6 w-6" />}
      intro="Save anything immediately and organise it later. Captured items keep their original content separately from any AI summary."
      features={[
          'Capture ChatGPT / Claude conversations by paste or file import',
          'Website content, DOIs and article links',
          'PDF, Word, PowerPoint, Excel, CSV and image uploads',
          'Meeting transcripts and daily work updates',
          'Statuses: Unprocessed, Under review, Organized, Archived',
          'Batch filter, search and move into collections',
          'Optional AI processing (Phase 5)',
          'Save without AI, always',
      ]}
    />
  );
}
