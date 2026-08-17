import { useState, type FormEvent } from "react";
import { useAuth } from "../lib/auth";
import { Button, ErrorNote, Field, Spinner, TextInput } from "../components/ui";

/**
 * Where a reset link lands.
 *
 * The link has already signed the user in by the time this renders — that is
 * how Supabase recovery works — so this is not a gate, it is the last step of
 * something they started. Which is why there is a way out of it: someone who
 * only wanted back in has what they came for, and should not be held here.
 *
 * Confirmation is a second field rather than a reveal toggle. A password
 * being set for the first time on a phone keyboard is worth typing twice; a
 * password nobody can read back is worth nothing at all.
 */
export function NewPassword() {
  const { setPassword, signOut, user } = useAuth();
  const [password, setPw] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mismatch = again.length > 0 && password !== again;
  const canSave = password.length >= 6 && password === again && !busy;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canSave) return;
    setBusy(true);
    setError(null);
    try {
      await setPassword(password);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Could not set that password.");
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-dvh max-w-[420px] flex-col justify-center px-6 py-12">
      <header className="mb-9">
        <h1 className="font-display text-[2.75rem] leading-none tracking-tight">
          Finca
        </h1>
        <p className="mt-2.5 text-[0.9375rem] leading-relaxed text-muted">
          Set a new password{user?.email ? ` for ${user.email}` : ""}. Your
          brews are all still here.
        </p>
      </header>

      <form onSubmit={onSubmit} className="space-y-4">
        <Field label="New password" hint="At least six characters.">
          <TextInput
            type="password"
            required
            minLength={6}
            autoComplete="new-password"
            autoFocus
            value={password}
            onChange={(e) => setPw(e.target.value)}
          />
        </Field>

        <Field
          label="Type it again"
          hint={mismatch ? "These two do not match yet." : undefined}
        >
          <TextInput
            type="password"
            required
            autoComplete="new-password"
            value={again}
            onChange={(e) => setAgain(e.target.value)}
          />
        </Field>

        {error && <ErrorNote>{error}</ErrorNote>}

        <Button
          type="submit"
          variant="primary"
          full
          disabled={!canSave}
          className="mt-2"
        >
          {busy ? (
            <Spinner className="border-white/40 border-t-white" />
          ) : (
            "Save password"
          )}
        </Button>
      </form>

      <div className="mt-6 flex flex-col items-center gap-3 border-t border-hairline pt-5 text-sm">
        <button type="button" className="text-muted" onClick={signOut}>
          Cancel and sign out
        </button>
      </div>
    </div>
  );
}
