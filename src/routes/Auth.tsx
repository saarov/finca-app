import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { Button, ErrorNote, Field, Spinner, TextInput } from "../components/ui";
import { InstallHint } from "../components/InstallHint";
import { FincaMark } from "../components/FincaMark";
import { IconBack, IconMail } from "../components/Icons";

type Mode = "signin" | "signup" | "magic" | "reset";

/** What was just emailed, and to whom — the screen that replaces the form. */
type Sent = { kind: "magic" | "reset" | "confirm"; email: string };

const OFFER_MAGIC_LINK = true;

/**
 * The front door.
 *
 * It used to be a heading, a form, and then three grey lines of text under a
 * hairline — "Create an account", "Sign in with an emailed link", "Forgot your
 * password?" — set at the same size and the same weight, so the one fork that
 * matters to somebody arriving (do I have an account or not) read as an item
 * in a list of footnotes, beside a way to recover a password they may never
 * have set.
 *
 * So the page is split by what each thing is:
 *
 * - **Signing in and creating an account are two tabs** over one form. They
 *   take the same two fields and differ in one word, and a switch at the top
 *   says that plainly, before any typing, instead of after the button.
 * - **"Forgot?" sits on the password field**, the one place it applies, and
 *   only on the sign-in tab — on the sign-up form it would be suggesting a
 *   password nobody has chosen yet is lost.
 * - **The emailed link is a button**, under an "or", because it is a second
 *   way in and not a footnote. Both it and the reset are their own small
 *   screens with a way back, since each asks for one field and says one
 *   thing.
 * - **Anything sent by email ends on a screen that says so**, with the address
 *   it went to, rather than a grey note under a form that is still asking to
 *   be filled in.
 *
 * The form sits close under the name, as one block with it, and the spare
 * height of a tall screen goes below, above the privacy link.
 */
export function Auth() {
  const {
    signInWithPassword,
    signUpWithPassword,
    sendMagicLink,
    sendPasswordReset,
    linkError,
  } = useAuth();
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  // Starts with what went wrong with an emailed link, if one was just opened
  // and could not be used, so the screen it lands on says why.
  const [error, setError] = useState<string | null>(linkError);
  const [notice, setNotice] = useState<string | null>(null);
  const [sent, setSent] = useState<Sent | null>(null);

  /*
   * Waiting on a confirmation, the account is one tap in another app away from
   * working, and the person will come back here once they have tapped it. So
   * every time the page returns to the front, it tries the password they just
   * chose, quietly. Until the link is tapped Supabase refuses with "Email not
   * confirmed" and nothing shows; once it has been, the sign-in goes through
   * and the gate opens the app, with nothing typed.
   *
   * This is what makes a confirmation work in the Home Screen app at all. On
   * an iPhone the link opens in Safari, which keeps its own storage, so
   * confirming there signs in Safari and leaves the app where it was. Safari
   * says to come back (ConfirmedElsewhere.tsx); this is the app being ready
   * when they do.
   *
   * The password stays in this component's state, as it already was for the
   * "Back to signing in" button, and goes nowhere else: not storage, not the
   * address bar. If iOS closes the app in the background it goes with it, and
   * the person signs in by hand, which is the same as before this existed.
   * Tried on return only, never on a timer: each try is a sign-in attempt, and
   * Supabase limits those.
   */
  const trying = useRef(false);
  useEffect(() => {
    if (sent?.kind !== "confirm" || password.length === 0) return;
    const address = sent.email;
    const tryNow = () => {
      if (document.visibilityState !== "visible" || trying.current) return;
      trying.current = true;
      signInWithPassword(address, password)
        .catch(() => undefined)
        .finally(() => {
          trying.current = false;
        });
    };
    document.addEventListener("visibilitychange", tryNow);
    window.addEventListener("focus", tryNow);
    window.addEventListener("pageshow", tryNow);
    return () => {
      document.removeEventListener("visibilitychange", tryNow);
      window.removeEventListener("focus", tryNow);
      window.removeEventListener("pageshow", tryNow);
    };
  }, [sent, password, signInWithPassword]);

  const switchTo = (next: Mode) => {
    setMode(next);
    setSent(null);
    setError(null);
    setNotice(null);
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    const address = email.trim();
    try {
      if (mode === "magic") {
        await sendMagicLink(address);
        setSent({ kind: "magic", email: address });
      } else if (mode === "reset") {
        await sendPasswordReset(address);
        setSent({ kind: "reset", email: address });
      } else if (mode === "signup") {
        const { needsConfirmation, alreadyRegistered } =
          await signUpWithPassword(address, password);
        if (alreadyRegistered) {
          // Put them where they need to be rather than only telling them.
          // The address is already in the field; all that is missing is the
          // password, and the way to recover it is on the field itself.
          setMode("signin");
          setPassword("");
          setNotice(
            "That address already has an account. Sign in below, or tap “Forgot?” if you cannot remember the password.",
          );
        } else if (needsConfirmation) {
          setSent({ kind: "confirm", email: address });
        }
      } else {
        await signInWithPassword(address, password);
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const tabbed = mode === "signin" || mode === "signup";

  return (
    <>
      <InstallHint />
      <div className="safe-t safe-b mx-auto flex min-h-dvh max-w-[420px] flex-col px-6">
        <header className="pt-[max(2rem,11vh)]">
          {/* The name and the mark together, the way About in Settings sets
              them: the carafe sized to the capitals and sat on the baseline. */}
          <h1 className="flex items-baseline gap-3 font-display text-hero leading-none tracking-tight">
            Finca
            <FincaMark className="h-[0.83em] shrink-0 translate-y-[0.04em]" />
          </h1>
          <p className="mt-3 max-w-[30ch] text-body leading-relaxed text-muted">
            A brewing log. What went in, how long it took, and whether it was
            any good.
          </p>
        </header>

        {/* The gap above the form is a size of the screen, and nothing else;
            whatever room is left over goes below the form, to the footer's
            auto margin.

            It has been two other things, and both moved the fields under the
            finger that had just tapped a tab, because Create account is
            shorter than Sign in (no "or", no link button). First the form
            took `mt-auto`, which anchored it by its bottom edge. Then this
            gap grew to fill the free space up to a cap — which held on a tall
            screen, where the cap was always reached, and failed in Safari
            with its toolbars showing, where it never was: a shorter form left
            more free space, the gap took it, and the form dropped 74px. A
            height that reads only the viewport cannot do that.

            And then a fixed one, because a gap that grew with the screen
            left the tabs floating a long way under the line they belong to:
            the name, the sentence and the form are one block, and read as
            one when they are set close. */}
        <div aria-hidden="true" className="h-9 shrink-0" />

        <main className="pb-5">
          {sent ? (
            <SentPanel
              key={sent.kind}
              sent={sent}
              onBack={() => switchTo("signin")}
            />
          ) : (
            <div key={tabbed ? "tabbed" : mode} className="rise">
              {tabbed ? (
                <Tabs mode={mode} onChange={switchTo} />
              ) : (
                <SubHeader mode={mode} onBack={() => switchTo("signin")} />
              )}

              <form onSubmit={onSubmit} className="mt-5 space-y-4">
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

                {tabbed && (
                  <PasswordField
                    creating={mode === "signup"}
                    value={password}
                    onChange={setPassword}
                    onForgot={() => switchTo("reset")}
                  />
                )}

                {error && <ErrorNote>{error}</ErrorNote>}
                {notice && (
                  <p className="rounded-sm bg-raised px-3.5 py-2.5 text-small text-ink">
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
                    <Spinner className="border-on-accent/40 border-t-on-accent" />
                  ) : (
                    ACTION[mode]
                  )}
                </Button>
              </form>

              {OFFER_MAGIC_LINK && mode === "signin" && (
                <>
                  <div
                    aria-hidden="true"
                    className="my-4 flex items-center gap-3 text-caption text-faint"
                  >
                    <span className="h-px flex-1 bg-hairline" />
                    or
                    <span className="h-px flex-1 bg-hairline" />
                  </div>
                  <Button full onClick={() => switchTo("magic")}>
                    <IconMail className="h-5 w-5 text-muted" />
                    Email me a sign-in link
                  </Button>
                </>
              )}
            </div>
          )}
        </main>

        {/* Offered before the account is made, not after. A notice you can
            only reach once you have already handed over the data is a record
            of the decision rather than a part of making it. */}
        {/* "What is Finca?" is a plain <a>, not a router Link: /about is a
            static page outside the app (public/about/index.html), and it is
            also how a search engine that lands here finds the page with the
            words in it. Beside the privacy link with no separator, so on a
            narrow phone the two wrap onto two centred lines rather than
            leaving a dot hanging at the end of the first. */}
        <footer className="mt-auto flex flex-wrap justify-center gap-x-5 pb-6 text-center text-caption">
          <a
            href="/about"
            className="-my-3 inline-block py-3 text-muted underline decoration-hairline underline-offset-4"
          >
            What is Finca?
          </a>
          <Link
            to="/privacy"
            className="-my-3 inline-block py-3 text-muted underline decoration-hairline underline-offset-4"
          >
            What Finca keeps about you
          </Link>
        </footer>
      </div>
    </>
  );
}

const ACTION: Record<Mode, string> = {
  signin: "Sign in",
  signup: "Create account",
  magic: "Email me a link",
  reset: "Email a reset link",
};

/**
 * Sign in / Create account.
 *
 * Tabs rather than buttons, in the accessibility tree as well as on screen:
 * the form's own submit is the button named "Sign in", and two controls with
 * that name and role would leave a screen reader (and every test script that
 * signs in) guessing which one submits.
 */
function Tabs({
  mode,
  onChange,
}: {
  mode: Mode;
  onChange: (mode: Mode) => void;
}) {
  const tabs: { id: Mode; label: string }[] = [
    { id: "signin", label: "Sign in" },
    { id: "signup", label: "Create account" },
  ];
  return (
    <div
      role="tablist"
      aria-label="Account"
      className="relative grid grid-cols-2 rounded-sm bg-raised p-1"
    >
      {/* One thumb that slides, not two backgrounds that swap: the movement
          is what says these are two positions of one switch. */}
      <span
        aria-hidden="true"
        className="absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-[0.625rem] bg-thumb shadow-sm transition-transform duration-(--duration-base) ease-(--ease-out)"
        style={{ transform: mode === "signup" ? "translateX(100%)" : "none" }}
      />
      {tabs.map((tab) => {
        const selected = tab.id === mode;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(tab.id)}
            className={`relative py-2.5 text-small font-semibold transition-colors duration-(--duration-tap) ${
              selected ? "text-ink" : "text-muted"
            }`}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}

/** The heading of a one-field detour, with the way back above it. */
function SubHeader({
  mode,
  onBack,
}: {
  mode: Mode;
  onBack: () => void;
}) {
  const copy =
    mode === "magic"
      ? {
          title: "Sign in with a link",
          body: "No password needed. We will email a link that signs you in.",
        }
      : {
          title: "Reset your password",
          body: "Enter the address you signed up with and we will email a link to set a new one.",
        };
  return (
    <div>
      <button
        type="button"
        onClick={onBack}
        className="-ml-1.5 -my-2 flex items-center gap-0.5 py-2 text-small font-medium text-accent"
      >
        <IconBack className="h-5 w-5" strokeWidth={2} />
        Sign in
      </button>
      <h2 className="mt-3 font-display text-title tracking-tight">
        {copy.title}
      </h2>
      <p className="mt-1.5 text-small leading-relaxed text-muted">
        {copy.body}
      </p>
    </div>
  );
}

/**
 * The password, with Show and — on the sign-in tab — Forgot.
 *
 * Not built on `Field`, because `Field` is a `<label>` wrapped round its
 * control, and a button inside a label becomes a candidate for what the label
 * activates: tapping the word "Password" could have sent somebody off to the
 * reset screen. Here the label points at the input by id and the button sits
 * beside it, outside.
 *
 * Show is a word, not an eye. It is the one control on the page nobody should
 * have to decode, and a password typed on a phone keyboard is exactly the
 * thing worth checking before pressing Sign in.
 */
function PasswordField({
  creating,
  value,
  onChange,
  onForgot,
}: {
  creating: boolean;
  value: string;
  onChange: (value: string) => void;
  onForgot: () => void;
}) {
  const id = useId();
  const hintId = useId();
  const [shown, setShown] = useState(false);
  return (
    <div className="min-w-0">
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="label">
          Password
        </label>
        {/* One slot, two tenants: Forgot on the sign-in tab, the length
            rule on the other, in the same size and line-height. The rule used
            to sit under the field and Forgot to vanish from over it, and
            between them the password box moved three pixels and the button
            seventeen every time the tab changed. Sharing the slot, the row
            keeps its height and nothing appears below the field. */}
        {creating ? (
          <span id={hintId} className="text-caption leading-5 text-muted">
            At least 6 characters
          </span>
        ) : (
          <button
            type="button"
            onClick={onForgot}
            aria-label="Forgot your password?"
            className="-my-2 py-2 text-caption font-medium leading-5 text-accent"
          >
            Forgot?
          </button>
        )}
      </div>
      <div className="relative">
        <TextInput
          id={id}
          type={shown ? "text" : "password"}
          required
          minLength={6}
          autoComplete={creating ? "new-password" : "current-password"}
          autoCapitalize="none"
          spellCheck={false}
          aria-describedby={creating ? hintId : undefined}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="pr-16"
        />
        <button
          type="button"
          onClick={() => setShown((s) => !s)}
          aria-pressed={shown}
          aria-controls={id}
          className="absolute inset-y-0 right-0 px-4 text-caption font-semibold text-muted"
        >
          {shown ? "Hide" : "Show"}
        </button>
      </div>
    </div>
  );
}

/**
 * The form's replacement once something is in the post.
 *
 * The reset wording keeps its "if": Supabase answers the same way whether or
 * not the address has an account, and so should this, or the form becomes a
 * way to find out who has one.
 */
function SentPanel({ sent, onBack }: { sent: Sent; onBack: () => void }) {
  const address = <span className="font-medium text-ink">{sent.email}</span>;
  const body =
    sent.kind === "magic" ? (
      <>A sign-in link is on its way to {address}.</>
    ) : sent.kind === "reset" ? (
      <>
        If {address} has an account, a link to set a new password is on its
        way.
      </>
    ) : (
      <>
        Tap the link in the email sent to {address}, then come back here and
        Finca will sign you in.
      </>
    );
  return (
    <div role="status" className="rise text-center">
      <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-accent-soft text-accent">
        <IconMail className="h-7 w-7" />
      </span>
      <h2 className="mt-4 font-display text-title tracking-tight">
        Check your email
      </h2>
      <p className="mx-auto mt-2 max-w-[32ch] text-body leading-relaxed text-muted">
        {body}
      </p>
      <Button full className="mt-7" onClick={onBack}>
        Back to signing in
      </Button>
    </div>
  );
}
