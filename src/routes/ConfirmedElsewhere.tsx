import { useAuth } from "../lib/auth";
import { onPhone } from "../lib/appKind";
import { Button } from "../components/ui";
import { FincaMark } from "../components/FincaMark";
import { IconCheck } from "../components/Icons";

/**
 * Where a confirmation link lands when the account was made in the app and
 * the link opened in a browser — which, on an iPhone, is every time: emailed
 * links open in Safari, and Safari is not the Home Screen app.
 *
 * The person is signed in here, but here is not where they meant to be. Before
 * this page, the tab simply became the app, and somebody could log a week of
 * brews in a Safari tab before noticing their Home Screen app was still on the
 * sign-in screen, holding none of them. Nothing a page does can open the Home
 * Screen app (iOS has no link for it), so this says where to go instead, and
 * the app does the rest: its "Check your email" screen signs itself in when it
 * comes back to the front (Auth.tsx, SentPanel).
 *
 * "If it asks" is there because it may: iOS can close an app that has been in
 * the background a while, and the password it was holding goes with it.
 *
 * The way to stay is a plain link under the main text, not a second button:
 * going back is the thing to do, and staying is for the few who want it.
 */
export function ConfirmedElsewhere() {
  const { startedIn, stayHere } = useAuth();
  const phone = onPhone();

  const where =
    startedIn === "ios-app"
      ? phone
        ? "the Finca app"
        : "the Finca app on your phone"
      : phone
        ? "Finca on your Home Screen"
        : "Finca on your phone";

  return (
    <div className="safe-t safe-b mx-auto flex min-h-dvh max-w-[420px] flex-col px-6">
      <header className="pt-[max(2rem,11vh)]">
        <h1 className="flex items-baseline gap-3 font-display text-hero leading-none tracking-tight">
          Finca
          <FincaMark className="h-[0.83em] shrink-0 translate-y-[0.04em]" />
        </h1>
      </header>

      <main role="status" className="rise mt-9 text-center">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-accent-soft text-accent">
          <IconCheck className="h-7 w-7" />
        </span>
        <h2 className="mt-4 font-display text-title tracking-tight">
          You’re confirmed
        </h2>
        <p className="mx-auto mt-2 max-w-[32ch] text-body leading-relaxed text-muted">
          Go back to <span className="font-medium text-ink">{where}</span> to
          start brewing. If it asks, sign in with the password you just chose.
        </p>
        <p className="mx-auto mt-3 max-w-[32ch] text-small leading-relaxed text-muted">
          You can close this page.
        </p>
      </main>

      <footer className="mt-auto pb-6 pt-8 text-center">
        <Button variant="quiet" onClick={stayHere}>
          Use Finca in this browser instead
        </Button>
      </footer>
    </div>
  );
}
