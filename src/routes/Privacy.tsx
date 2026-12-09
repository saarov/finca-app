import { Screen } from '../components/Screen'
import { Label } from '../components/ui'
import { useAuth } from '../lib/auth'

/**
 * What the app does with what people put into it.
 *
 * Written from the schema rather than from a template, because a notice that
 * describes a different app than the one it ships with is worse than none —
 * it reads as boilerplate and nobody believes the rest of it. If the tables
 * or the processors change, this changes with them — as it did when the
 * label reader (supabase/functions/scan-bag) brought Anthropic in, and the
 * recipe suggester (suggest-brew) widened what goes to it.
 */
export function Privacy() {
  // Read before signing up as well as after, so back has two meanings.
  const { session } = useAuth()

  return (
    <Screen
      title="Privacy"
      subtitle="What Finca keeps, and how to get rid of it"
      back={session ? '/settings' : '/'}
    >
      <div className="space-y-8 pb-4">
        <p className="text-body leading-relaxed text-muted">
          Finca is a personal project, made by one person, shared with friends. It is not a
          business and there is nothing to sell — least of all your coffee notes.
        </p>

        <Section title="What it holds">
          <P>
            Your email address and a password, which is stored as a hash and cannot be read back
            by anyone, including me.
          </P>
          <P>
            Whatever you log: brews and their times, doses, ratios, temperatures, grind settings,
            ratings, tasting notes and anything you type into a notes field. Coffees and the bags
            you bought them in. Any photos you add.
          </P>
          <P>
            If you use the label reader or recipe suggestions, the time of each one, so there can
            be a daily limit on them. Not the photo, not what you wrote, and not what came back —
            only that it happened.
          </P>
          <P>
            The last time you had the app open: a single time, overwritten rather than added to,
            so there is no history of when you use it. I can see it beside your address, and it
            is how a message I send to whoever is using Finca right now reaches the right phones.
            And for each message sent to you that way, whether you have closed it.
          </P>
          <P>
            If you create your account in the app, a note saying so, until you confirm your
            address. The confirmation link opens in your browser, and the note is how that page
            knows to send you back to the app. It is deleted the first time you sign in there, or
            if you choose to carry on in the browser instead.
          </P>
          <P>That is the whole list. There is nothing else, and nothing is inferred about you.</P>
        </Section>

        <Section title="What it does not do">
          <P>
            No tracking pixels and no advertising. The one analytics tool is Vercel's, and it only
            counts visits — see below. Nothing is sold, shared or handed to anyone for marketing.
            There are no cookies beyond the one that keeps you signed in.
          </P>
          <P>
            Nobody else can read your log. Every table checks the signed-in account against the
            row before returning it, and photos are stored privately and served through links that
            expire after an hour.
          </P>
        </Section>

        <Section title="Where it lives">
          <P>
            Three services hold data on Finca's behalf: <B>Supabase</B> for the database,
            accounts and photos, <B>Vercel</B> for hosting the app itself, and <B>Resend</B> for
            sending the handful of emails the app needs — confirming an address, a sign-in link, a
            password reset.
          </P>
          <P>
            Vercel also counts visits, so I can tell whether the app is being used. Each visit
            records which screen was opened (the address, which for a brew or a coffee includes
            its random id), where the visitor came from, and the browser, device type and country.
            It sets no cookie, does not follow you from one site to another, and is not tied to
            your account or your email. It is separate from your log, and deleting your account
            does not reach it, since nothing in it says whose it is.
          </P>
          <P>
            One more is used only when you ask for it. <B>Anthropic</B>'s Claude reads bag labels
            and suggests recipes. When you scan a label, that one photo is sent, and nothing else
            with it. When you ask for a recipe, the photo or words you gave go along with a little
            of your own record so the suggestion fits your kit: your grinder's name, your recent
            brews with that method (the coffee, the figures, the grind and the rating), and the
            names of the coffees on your shelf. Never your email or your notes. Under Anthropic's
            commercial terms, what is sent this way is not used to train its models. If you never
            use either, nothing is ever sent to Anthropic.
          </P>
          <P>Nothing goes anywhere else.</P>
        </Section>

        <Section title="Getting it back, or getting rid of it">
          <P>
            <B>Deleting your account removes everything</B> — the account, every brew, coffee and
            bag, and every photo. It is immediate and it cannot be undone. The button is in
            Settings.
          </P>
          <P>
            If you would rather have a copy of your data than delete it, or you want anything
            corrected, ask me and I will sort it out.
          </P>
        </Section>

        <Section title="How long it is kept">
          <P>
            For as long as you have an account. There is no archive, no backup of deleted data,
            and nothing is retained after you delete it.
          </P>
        </Section>

        <Section title="Asking about any of this">
          <P>
            Message me. I am the only person who runs this, and my details are in Settings under
            About.
          </P>
        </Section>
      </div>
    </Screen>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <div className="mb-2 border-b border-hairline pb-2">
        <Label>{title}</Label>
      </div>
      <div className="space-y-3">{children}</div>
    </section>
  )
}

function P({ children }: { children: React.ReactNode }) {
  return <p className="text-body leading-relaxed text-muted">{children}</p>
}

function B({ children }: { children: React.ReactNode }) {
  return <span className="font-medium text-ink">{children}</span>
}
