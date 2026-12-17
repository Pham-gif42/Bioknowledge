import { Suspense } from 'react';
import { LoginForm } from './LoginForm';
import { SetupNotice } from '@/components/SetupNotice';
import { isConfigured } from '@/lib/env';

export const metadata = { title: 'Sign in' };

export default function LoginPage() {
  if (!isConfigured) return <SetupNotice />;
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
