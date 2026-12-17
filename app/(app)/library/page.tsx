import { FileText } from 'lucide-react';
import { ComingSoon } from '@/components/ComingSoon';

export const metadata = { title: 'Articles & Files' };

export default function Page() {
  return (
    <ComingSoon
      title="Articles & Files"
      phase={2}
      icon={<FileText className="h-6 w-6" />}
      intro="One central library for publications, online articles and uploaded documents — each stored once and visible in every collection it belongs to."
      features={[
          'Capture by URL, DOI (Crossref / OpenAlex) or PDF',
          'Manual entry when metadata cannot be fetched',
          'Reading statuses: To read, Reading, Reviewed, Important, Archived',
          'Private file storage that preserves the original',
          'Integrated PDF reader with highlights and page-linked notes',
          'Filters by collection, author, date, tags and status',
      ]}
    />
  );
}
