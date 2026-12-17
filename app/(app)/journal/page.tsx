import { NotebookPen } from 'lucide-react';
import { ComingSoon } from '@/components/ComingSoon';

export const metadata = { title: 'Work Journal' };

export default function Page() {
  return (
    <ComingSoon
      title="Work Journal"
      phase={3}
      icon={<NotebookPen className="h-6 w-6" />}
      intro="A lightweight professional journal for daily work, kept separate from permanent knowledge but linked to it."
      features={[
          'Today, week, month, calendar and timeline views',
          'Entries with objective, progress, findings, decisions and next steps',
          'Editable activity types and reusable templates',
          'Meeting template with transcript, decisions and action items',
          'Lightweight follow-up actions with due dates',
          'Save insights into knowledge pages with a back-reference',
      ]}
    />
  );
}
