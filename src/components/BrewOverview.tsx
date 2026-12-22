import type { ReactNode } from 'react'
import { Sheet } from './Sheet'
import { Button } from './ui'
import { IconChevron, IconDrop, IconIce, IconSuggest } from './Icons'
import { useBrewSession, type BrewSetup } from '../lib/brewSession'
import { guideSources, liveGuide, offersOverview, overviewOf, type GuideNote, type OverviewStep } from '../lib/brewGuide'
import { formatClock, round } from '../lib/format'
import { METHODS } from '../lib/methods'

/**
 * The brew, gone over before it is poured.
 *
 * The plan is already on the Brew tab twice: as a bar to drag while setting
 * it up, and as a graph once the clock runs. Neither is for reading. The bar
 * is a control and the graph is glanced at mid-pour; what was missing is the
 * recipe as somebody would talk a friend through it at the counter: first
 * this much and let it sit, then this much more, and here is why. That is
 * this sheet. It changes nothing, and Start at its foot is the same Start as
 * the tab's.
 *
 * Read down a rail, one row a step, because a pour-over is a sequence and
 * the eye should fall through it in order. Each row leads with the two
 * things looked for with a kettle in hand, when and what the scale will say,
 * and puts the rest in a sentence under them. The thin bar is the water in
 * the brewer: what was there before in a paler blue, what this pour adds in
 * the full one, so the shape of the recipe (a small bloom, two big pours)
 * can be seen without reading a number.
 *
 * Claude's reasons sit under the step they are about, marked with the
 * suggester's own spark so they are not mistaken for instructions, and only
 * while the recipe is still the one they were written for (`liveGuide`).
 * A recipe built by hand has none, and is the same sheet without them.
 */
export function BrewOverview({
  open,
  onClose,
  onStart,
}: {
  open: boolean
  onClose: () => void
  /** Close and start the brew, the way the tab's own Start does. */
  onStart: () => void
}) {
  const { setup } = useBrewSession()

  return (
    <Sheet
      open={open}
      title="Brew overview"
      onClose={onClose}
      footer={
        <div className="flex gap-2">
          {/* Not "Close": that is the backdrop's name, and two buttons that
              answer to one name is one a screen reader cannot tell apart. */}
          <Button variant="quiet" onClick={onClose}>
            Back
          </Button>
          <Button variant="primary" full onClick={onStart} className="py-3.5">
            Start
          </Button>
        </div>
      }
    >
      <RecipePlan setup={setup} />
    </Sheet>
  )
}

/**
 * A recipe laid out to be read: its figures, the ice, and each step with
 * whatever Claude said about it. The overview's contents, and, on a recipe's
 * own page, the same thing for a recipe that is not on the tab, which can be
 * any method and need not have steps at all.
 */
export function RecipePlan({ setup }: { setup: BrewSetup }) {
  const overview = overviewOf(setup)
  const { guide, stale } = liveGuide(setup)
  const sources = guide ? guideSources(guide) : []
  const def = METHODS[setup.method]
  const pourOver = offersOverview(setup.method)
  const last = overview.steps.length - 1
  // A saved recipe can have its stages switched off and no target either, and
  // then the time left in it is not one anybody chose.
  const totalS = setup.useStages || setup.useTarget ? overview.totalS : null

  return (
    <div className="space-y-5">
      {guide && (
        <div>
          <h3 className="text-title font-semibold leading-tight text-ink">{guide.name}</h3>
          {guide.summary && <p className="mt-2 text-body leading-relaxed text-muted">{guide.summary}</p>}
        </div>
      )}

      <div>
        <dl className="grid grid-cols-4 gap-2">
          <Figure label="Coffee" value={`${round(overview.doseG, 1)} g`} />
          <Figure label={def.yieldMode === 'weight' ? 'Yield' : 'Water'} value={`${overview.brewWaterG} g`} />
          <Figure label="Temp" value={setup.tempC === null ? null : `${round(setup.tempC, 0)} °C`} />
          <Figure
            label="Time"
            value={
              totalS === null ? null : def.timeFormat === 'clock' ? formatClock(totalS) : `${totalS} s`
            }
          />
        </dl>
        {setup.grind.trim() && (
          <p className="mt-2.5 text-caption leading-relaxed text-muted">Grind: {setup.grind.trim()}</p>
        )}
        {guide && (guide.ratio || guide.temp) && (
          <div className="mt-3 space-y-2">
            {guide.ratio && <Reason lead={`1:${round(setup.ratio, 1)}`} note={guide.ratio} />}
            {guide.temp && setup.tempC !== null && <Reason lead={`${round(setup.tempC, 0)} °C`} note={guide.temp} />}
          </div>
        )}
      </div>

      {overview.iceG > 0 && <IceCard iceG={overview.iceG} brewWaterG={overview.brewWaterG} />}

      {setup.useStages && overview.steps.length > 0 && (
        <div>
          <span className="label">The steps</span>
          <ol className="mt-3">
            {overview.steps.map((step, i) => (
              <Step
                key={step.id}
                step={step}
                number={i + 1}
                // A steep and a press are not pours, so the sentence about
                // pouring and draining is wrong for them; their stages' own
                // words are used instead.
                text={
                  pourOver
                    ? instruction(step, overview.steps[i + 1] ?? null, overview.totalS)
                    : (step.how ?? setup.stages.find((stage) => stage.id === step.id)?.hint ?? null)
                }
                isLast={i === last}
                note={guide?.steps[step.id] ?? null}
              />
            ))}
          </ol>
        </div>
      )}

      {sources.length > 0 && (
        <p className="flex items-start gap-1.5 text-caption leading-relaxed text-muted">
          <Spark />
          <span>Claude’s notes draw on {listed(sources)}.</span>
        </p>
      )}
      {stale && (
        <p className="text-caption leading-relaxed text-muted">
          You’ve changed this recipe since Claude suggested it, so its notes aren’t shown.
        </p>
      )}
    </div>
  )
}

/**
 * The way in, under Start.
 *
 * It began as a line of text there, "Go over the steps first", and was easy
 * to miss: a link under the one big button reads as small print. So it is a
 * tile now, the same shape as "Suggest a recipe" at the top of the tab, but
 * in the water's blue, not the accent, so the two do not read as one thing
 * said twice and Start is still the only filled control.
 *
 * The icon is a drop of water in the same white circle the suggester's spark
 * sits in. The first try drew the plan itself there, its pours as little
 * rising bars, which was clever and looked out of place: filled blobs in a
 * rounded square, on a tab where every other icon is a thin line in a circle.
 * The owner chose the drop from four line icons set side by side.
 *
 * The second line says what is inside: the count, the water and the time,
 * or, on a recipe Claude suggested, that its notes are there, which is the
 * reason most worth opening it for.
 *
 * Under Start and not above it: above, it pushed the button down the screen
 * on a short phone, and the button is what the tab is for.
 */
/**
 * `setup` is for a tile describing a recipe that is not on the tab yet: Work
 * mode's coffees each carry the tile on their card, so it is already there as
 * a card swipes in rather than appearing once the swipe has settled and the
 * recipe gone on. Without it, the tab's own setup.
 */
export function OverviewTile({ onOpen, setup: shown }: { onOpen: () => void; setup?: BrewSetup }) {
  const session = useBrewSession()
  const setup = shown ?? session.setup
  const overview = overviewOf(setup)
  const { guide } = liveGuide(setup)
  const pours = overview.steps.filter((step) => step.pourTo !== null)

  return (
    <button
      type="button"
      onClick={onOpen}
      className="press mt-3 flex w-full items-center gap-3 rounded-lg bg-water-soft px-4 py-3 text-left"
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface text-water shadow-xs">
        <IconDrop className="h-5 w-5" strokeWidth={1.7} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-body font-semibold leading-snug text-water">Go over the steps</span>
        <span className="flex items-center gap-1 text-caption leading-snug text-muted">
          {guide ? (
            <>
              <IconSuggest className="h-3.5 w-3.5 shrink-0 text-accent" strokeWidth={1.8} aria-hidden="true" />
              <span className="truncate">With notes on each step</span>
            </>
          ) : (
            <span className="tnum truncate">
              {[
                `${pours.length} ${pours.length === 1 ? 'pour' : 'pours'}`,
                `${overview.brewWaterG} g`,
                overview.totalS !== null && formatClock(overview.totalS),
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
          )}
        </span>
      </span>
      <IconChevron className="h-4 w-4 shrink-0 text-water" strokeWidth={2} />
    </button>
  )
}

/** One of the four figures across the top; a value not set is a dash, not a guess. */
function Figure({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="rounded-sm bg-surface px-1.5 py-2.5 text-center shadow-xs">
      <dt className="label">{label}</dt>
      <dd className={`tnum mt-1 whitespace-nowrap text-lead font-medium ${value === null ? 'text-faint' : 'text-ink'}`}>
        {value ?? '–'}
      </dd>
    </div>
  )
}

function Step({
  step,
  number,
  text,
  isLast,
  note,
}: {
  step: OverviewStep
  /** Its place in the plan, shown where a time would be when the plan has none. */
  number: number
  text: string | null
  isLast: boolean
  note: GuideNote | null
}) {
  const pours = step.pourTo !== null
  return (
    <li className="grid grid-cols-[2.5rem_0.75rem_1fr] gap-x-2.5">
      <span className="tnum pt-px text-right text-small text-muted">
        {step.atS === null ? number : formatClock(step.atS)}
      </span>
      {/* The rail: a filled drop where water goes in, a ring where it only
          drains, joined down to the next. */}
      <span className="flex flex-col items-center" aria-hidden="true">
        <span
          className={`mt-[5px] h-2.5 w-2.5 shrink-0 rounded-full ${pours ? 'bg-water' : 'border-2 border-water'}`}
        />
        {!isLast && <span className="mt-1 w-px flex-1 bg-hairline" />}
      </span>
      <div className={isLast ? '' : 'pb-5'}>
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-body font-medium text-ink">{step.label}</span>
          {pours && (
            <span className="tnum shrink-0 text-body font-medium text-ink">
              <span className="font-normal text-muted">to </span>
              {step.pourTo} g
            </span>
          )}
        </div>
        {text && <p className="mt-0.5 text-caption leading-relaxed text-muted">{text}</p>}
        {pours && (
          <span className="mt-2 flex h-1.5 overflow-hidden rounded-full bg-raised" aria-hidden="true">
            <span className="bg-water/35" style={{ width: `${step.from * 100}%` }} />
            <span className="bg-water" style={{ width: `${(step.to - step.from) * 100}%` }} />
          </span>
        )}
        {note && (
          <div className="mt-2">
            <Reason note={note} />
          </div>
        )}
      </div>
    </li>
  )
}

/**
 * What to do, in a sentence. The amount is what this pour adds, since the
 * total is already beside the name; the time is when the next thing
 * happens, since that is the moment to be ready for.
 *
 * A step from a suggested recipe can say what the hands do as well ("Swirl
 * hard, then rest"), and then that stands in for the plain "let it sit" and
 * "let it drain", which it would otherwise contradict.
 */
function instruction(step: OverviewStep, next: OverviewStep | null, endS: number | null): string {
  const how = step.how ? `${step.how}.` : null
  if (step.pourTo === null) {
    const drain = how ?? 'Let it drain.'
    return endS === null ? drain : `${drain} Done at about ${formatClock(endS)}.`
  }
  const first = step.from === 0
  const pour = how
    ? `${first ? 'Pour' : 'Add'} ${step.addG} g. ${how}`
    : first
      ? `Pour ${step.addG} g and let it sit.`
      : `Add ${step.addG} g.`
  if (!next || next.atS === null) return pour
  return `${pour} ${next.pourTo === null ? 'It drains' : 'Next pour'} from ${formatClock(next.atS)}.`
}

/**
 * The ice, as a card of its own ahead of the steps, because it is the one
 * thing that has to happen before any of them. It was a clause in the small
 * print under the figures, after the grind, and on an iced brew it is the
 * line most worth not missing: forget it and the cup is hot and twice as
 * strong. The water's blue and the drop's white circle, so it reads as part
 * of the plan; the weight at the right, where the steps keep theirs.
 *
 * It says what the ice is for as well as how much, since "Water 168 g" in
 * the figures above is easy to take for a mistake on a 1:16 recipe.
 */
function IceCard({ iceG, brewWaterG }: { iceG: number; brewWaterG: number }) {
  return (
    <div className="flex items-center gap-3 rounded-sm bg-water-soft px-3.5 py-3" role="note" aria-label="Ice">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface text-water shadow-xs">
        <IconIce className="h-5 w-5" strokeWidth={1.7} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-body font-medium text-ink">Ice in the carafe</div>
        <p className="mt-0.5 text-caption leading-relaxed text-muted">
          Before you start. It melts into the {brewWaterG} g you pour, for {brewWaterG + iceG} g in all.
        </p>
      </div>
      <span className="tnum shrink-0 self-start pt-px text-body font-medium text-ink">{iceG} g</span>
    </div>
  )
}

/** A note of Claude's: the spark, an optional figure it is about, and the sentence. */
function Reason({ lead, note }: { lead?: ReactNode; note: GuideNote }) {
  return (
    <p className="flex items-start gap-1.5 text-caption leading-relaxed text-muted">
      <Spark />
      <span>
        {lead && <span className="tnum font-medium text-ink">{lead} </span>}
        {note.text}
      </span>
    </p>
  )
}

function Spark() {
  return <IconSuggest className="mt-[3px] h-3.5 w-3.5 shrink-0 text-accent" strokeWidth={1.8} aria-hidden="true" />
}

/** "A", "A and B", "A, B and C". */
function listed(names: string[]): string {
  if (names.length < 2) return names.join('')
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}
