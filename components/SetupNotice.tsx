export function SetupNotice() {
  return (
    <div className="mx-auto max-w-xl px-6 py-16">
      <h1 className="font-serif text-3xl text-ink">BioKnowledge needs its database keys</h1>
      <p className="mt-3 text-muted">
        Add <code>NEXT_PUBLIC_SUPABASE_URL</code> and <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> as environment
        variables (in <code>.env.local</code> on your computer, or in Vercel → Settings → Environment Variables),
        then redeploy. The README explains where to find both values in Supabase.
      </p>
    </div>
  );
}
