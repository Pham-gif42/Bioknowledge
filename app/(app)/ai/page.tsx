import { Bot } from 'lucide-react';
import { ComingSoon } from '@/components/ComingSoon';

export const metadata = { title: 'Ask AI' };

export default function Page() {
  return (
    <ComingSoon
      title="Ask AI"
      phase={5}
      icon={<Bot className="h-6 w-6" />}
      intro="A research assistant that only sees the context you select, cites its sources, and never edits your content without approval."
      features={[
          'My Knowledge, Web Research and Combined modes',
          'Context picker: page, tab, collections, articles, PDFs, meetings, maps',
          'Source-linked answers with PDF page numbers',
          'Save answers as pages, notes, work entries or appended sections',
          'Restricted items are never sent without explicit approval',
          'API keys kept on the server only',
      ]}
    />
  );
}
