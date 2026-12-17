import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-bg px-6 text-center">
      <h1 className="font-serif text-3xl text-ink">Page not found</h1>
      <p className="text-muted">That address doesn’t exist in BioKnowledge.</p>
      <Link href="/" className="text-accent underline">
        Back to Home
      </Link>
    </div>
  );
}
