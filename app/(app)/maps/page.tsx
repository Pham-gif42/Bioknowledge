import { Share2 } from 'lucide-react';
import { ComingSoon } from '@/components/ComingSoon';

export const metadata = { title: 'Knowledge Map' };

export default function Page() {
  return (
    <ComingSoon
      title="Knowledge Map"
      phase={4}
      icon={<Share2 className="h-6 w-6" />}
      intro="Hand-picked, interactive maps of exactly the information you choose — never one giant graph of everything."
      features={[
          'Select pages, articles, PDFs, meetings and work entries from any module',
          'Drag, zoom, pan, search and filter',
          'Network, mind map, tree, cluster and workflow layouts',
          'Editable relationship types (supports, contradicts, derived from…)',
          'Manual connections, with AI suggestions clearly marked',
          'Removing a node never deletes the original information',
      ]}
    />
  );
}
