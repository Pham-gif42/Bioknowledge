import type { ReactNode } from 'react';
import { PhaseBadge } from './ui';

/** An honest placeholder for a module that is planned but not built yet. */
export function ComingSoon({
  title,
  phase,
  icon,
  intro,
  features,
}: {
  title: string;
  phase: number;
  icon: ReactNode;
  intro: string;
  features: string[];
}) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <div className="flex items-center gap-3">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-accent">{icon}</span>
        <div>
          <h1 className="font-serif text-3xl text-ink">{title}</h1>
          <PhaseBadge phase={phase} className="mt-1" />
        </div>
      </div>
      <p className="mt-5 text-muted">{intro}</p>
      <div className="mt-6 rounded-2xl border border-line bg-surface p-5">
        <h2 className="text-sm font-semibold text-ink">Planned for Phase {phase}</h2>
        <ul className="mt-3 grid gap-2 text-sm text-muted sm:grid-cols-2">
          {features.map((f) => (
            <li key={f} className="flex gap-2">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-sage" />
              {f}
            </li>
          ))}
        </ul>
      </div>
      <p className="mt-4 text-xs text-muted">
        Nothing on this screen is clickable yet on purpose — it becomes a working module when its phase is built. Until then,
        write notes in any collection; they will connect to this module later through the shared data model.
      </p>
    </div>
  );
}
