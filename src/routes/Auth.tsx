import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { Button, ErrorNote, Field, Spinner, TextInput } from "../components/ui";
import { InstallHint } from "../components/InstallHint";

type Mode = "signin" | "signup" | "magic" | "reset";

/**
 * Magic links are hidden, not removed.
 *
 * They draw on the same email budget as everything else, and on Supabase's
 * built-in sender that budget is two messages an hour across the whole
 * project — so offering the option to twenty people means most of them press
 * it and get a 429 instead of a link. Everything behind this flag still
 * works; turn it back on once custom SMTP is wired up.
 */
const OFFER_MAGIC_LINK = true;

const COPY: Record<Mode, { action: string; alt: string; altMode: Mode }> = {
  signin: { action: "Sign in", alt: "Create an account", altMode: "signup" },
  signup: {
    action: "Create account",
    alt: "I already have an account",
    altMode: "signin",
  },
  magic: {
    action: "Email me a link",
    alt: "Use a password instead",
    altMode: "signin",
  },
  reset: {
    action: "Email a reset link",
    alt: "Back to signing in",
    altMode: "signin",
  },
};

export function Auth() {
  const {
    signInWithPassword,
    signUpWithPassword,
    sendMagicLink,
    sendPasswordReset,
  } = useAuth();
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const switchTo = (next: Mode) => {
    setMode(next);
    setError(null);
    setNotice(null);
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (mode === "magic") {
        await sendMagicLink(email.trim());
        setNotice("Check your email for a sign-in link.");
      } else if (mode === "reset") {
        await sendPasswordReset(email.trim());
        // Deliberately says "if": Supabase answers the same way whether or
        // not the address has an account, and so should this, or the form
        // becomes a way to find out who has one.
        setNotice(
          "If that address has an account, a link to set a new password is on its way.",
        );
      } else if (mode === "signup") {
        const { needsConfirmation, alreadyRegistered } =
          await signUpWithPassword(email.trim(), password);
        if (alreadyRegistered) {
          // Put them where they need to be rather than only telling them.
          // The address is already in the field; all that is missing is the
          // password, and the way to recover it is one line below.
          setMode("signin");
          setPassword("");
          setNotice(
            "That address already has an account. Sign in below — or use “Forgot your password?” if you cannot remember it.",
          );
        } else if (needsConfirmation) {
          setNotice("Check your email to confirm the account, then sign in.");
        }
      } else {
        await signInWithPassword(email.trim(), password);
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const copy = COPY[mode];

  return (
    <>
      <InstallHint />
      <div className="mx-auto flex min-h-dvh max-w-[420px] flex-col justify-center px-6 py-12">
        <header className="mb-9">
          <h1 className="font-display text-[2.75rem] leading-none tracking-tight">
            Finca
          </h1>
          <p className="mt-2.5 text-[0.9375rem] leading-relaxed text-muted">
            A brewing log. What went in, how long it took, and whether it was
            any good.
          </p>
        </header>

        <form onSubmit={onSubmit} className="space-y-4">
          <Field label="Email">
            <TextInput
              type="email"
              required
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>

          {(mode === "signin" || mode === "signup") && (
            <Field
              label="Password"
              hint={mode === "signup" ? "At least six characters." : undefined}
            >
              <TextInput
                type="password"
                required
                minLength={6}
                autoComplete={
                  mode === "signup" ? "new-password" : "current-password"
                }
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </Field>
          )}

          {error && <ErrorNote>{error}</ErrorNote>}
          {notice && (
            <p className="rounded-sm border border-hairline bg-surface px-3 py-2 text-sm text-muted">
              {notice}
            </p>
          )}

          <Button
            type="submit"
            variant="primary"
            full
            disabled={busy}
            className="mt-2"
          >
            {busy ? (
              <Spinner className="border-white/40 border-t-white" />
            ) : (
              copy.action
            )}
          </Button>
        </form>

        <div className="mt-6 flex flex-col items-center gap-3 border-t border-hairline pt-5 text-sm">
          <button
            type="button"
            className="text-accent"
            onClick={() => switchTo(copy.altMode)}
          >
            {copy.alt}
          </button>
          {OFFER_MAGIC_LINK && mode !== "magic" && mode !== "reset" && (
            <button
              type="button"
              className="text-muted"
              onClick={() => switchTo("magic")}
            >
              Sign in with an emailed link
            </button>
          )}
          {/* Only where it applies. Offering it on the sign-up form would be
              suggesting a password the user has not chosen yet is lost. */}
          {mode === "signin" && (
            <button
              type="button"
              className="text-muted"
              onClick={() => switchTo("reset")}
            >
              Forgot your password?
            </button>
          )}
        </div>

        {/* Offered before the account is made, not after. A notice you can
            only reach once you have already handed over the data is a record
            of the decision rather than a part of making it. */}
        <p className="mt-6 text-center text-[0.8125rem] text-faint">
          <Link to="/privacy" className="text-muted underline">
            What Finca keeps about you
          </Link>
        </p>
      </div>
    </>
  );
}
