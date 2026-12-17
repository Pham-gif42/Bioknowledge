'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Button, Field, Input } from '@/components/ui';
import { sb } from '@/lib/supabase/client';
import { cn } from '@/lib/utils';

type Mode = 'signin' | 'signup' | 'magic';

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const rawNext = params.get('next') ?? '/';
  // Only allow returning to a path inside this app.
  const next = rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '/';

  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(params.get('error'));
  const [info, setInfo] = useState<string | null>(null);

  const redirectTo = () => `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      if (mode === 'signin') {
        const { error } = await sb().auth.signInWithPassword({ email, password });
        if (error) throw error;
        router.replace(next);
        router.refresh();
      } else if (mode === 'signup') {
        const { data, error } = await sb().auth.signUp({ email, password, options: { emailRedirectTo: redirectTo() } });
        if (error) throw error;
        if (data.session) {
          router.replace(next);
          router.refresh();
        } else setInfo('Check your email to confirm your account, then come back and sign in.');
      } else {
        const { error } = await sb().auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo(), shouldCreateUser: false } });
        if (error) throw error;
        setInfo('If that email has an account, a sign-in link is on its way.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-bg px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <span className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-accent text-xl font-bold text-on-accent">
            B
          </span>
          <h1 className="font-serif text-3xl text-ink">BioKnowledge</h1>
          <p className="mt-1 text-sm text-muted">Your connected scientific workspace</p>
        </div>

        <div className="rounded-2xl border border-line bg-surface p-6 shadow-sm">
          <div className="mb-5 grid grid-cols-3 gap-1 rounded-lg bg-surface-2 p-1 text-sm">
            {(
              [
                ['signin', 'Sign in'],
                ['signup', 'Create account'],
                ['magic', 'Email link'],
              ] as [Mode, string][]
            ).map(([m, label]) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={cn('rounded-md py-1.5', mode === m ? 'bg-surface font-medium text-ink shadow-sm' : 'text-muted')}
              >
                {label}
              </button>
            ))}
          </div>

          <form onSubmit={submit} className="space-y-4">
            <Field label="Email">
              <Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            {mode !== 'magic' && (
              <Field label="Password" hint={mode === 'signup' ? 'At least 8 characters.' : undefined}>
                <Input
                  type="password"
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  required
                  minLength={mode === 'signup' ? 8 : undefined}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </Field>
            )}
            {error && <p className="rounded-lg bg-danger/10 p-2.5 text-sm text-danger">{error}</p>}
            {info && <p className="rounded-lg bg-accent-soft p-2.5 text-sm text-accent">{info}</p>}
            <Button type="submit" variant="primary" className="w-full" disabled={busy}>
              {mode === 'signin' ? 'Sign in' : mode === 'signup' ? 'Create account' : 'Send sign-in link'}
            </Button>
          </form>
        </div>
        <p className="mt-4 text-center text-xs text-muted">Your workspace is private to your account.</p>
      </div>
    </div>
  );
}
