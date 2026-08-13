/**
 * Shown when `.env.local` has no Supabase credentials yet, so the app explains
 * itself instead of failing with a network error at the login screen.
 */
export function Setup() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-[520px] flex-col justify-center px-6 py-12">
      <h1 className="font-display text-3xl tracking-tight">Brew Journal</h1>
      <p className="mt-3 text-[0.9375rem] leading-relaxed text-muted">
        The app is built but not yet connected to a database. Two steps:
      </p>

      <ol className="mt-6 space-y-5 text-[0.9375rem] leading-relaxed">
        <li className="border-l-2 border-hairline pl-4">
          <span className="label block">Step one</span>
          Open your Supabase project, go to the SQL Editor, and run the contents of{' '}
          <code className="rounded-xs bg-raised px-1 py-0.5 text-[0.875em]">
            supabase/schema.sql
          </code>
          .
        </li>
        <li className="border-l-2 border-hairline pl-4">
          <span className="label block">Step two</span>
          Copy <code className="rounded-xs bg-raised px-1 py-0.5 text-[0.875em]">.env.example</code>{' '}
          to <code className="rounded-xs bg-raised px-1 py-0.5 text-[0.875em]">.env.local</code> and
          fill in the project URL and anon key from Project Settings → API. Then restart the dev
          server.
        </li>
      </ol>

      <p className="mt-8 border-t border-hairline pt-4 text-[0.8125rem] leading-relaxed text-faint">
        Both values are meant to be public. Row Level Security, defined in the same schema file, is
        what keeps each account&rsquo;s brews and bags private.
      </p>
    </div>
  )
}
