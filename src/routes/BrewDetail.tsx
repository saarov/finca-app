import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Screen } from '../components/Screen'
import { RatingMeter } from '../components/Rating'
import { Button, ErrorNote, Label, Loading, Photo, Row, SectionHeading } from '../components/ui'
import { IconShare, IconSuggest } from '../components/Icons'
import { coverHues } from '../components/CoverArt'
import { DialInChart, DialInPlaceholder, dialInShortfall } from '../components/DialInChart'
import { WeightChart } from '../components/WeightChart'
import { asWeightCurve, type WeightCurve } from '../lib/scale/curve'
import { deleteBrew, getBrew, listBrews, listBrewsForCoffee, listRecipes } from '../lib/db'
import { useLibrary } from '../lib/library'
import { SaveRecipeSheet } from '../components/SaveRecipeSheet'
import { previousShot } from '../lib/machine/shots'
import { grindNumber, useWritesNumbers } from '../lib/grindFormat'
import type { BrewWithBag, Grinder } from '../lib/types'
import { activeGrinders, useGrinders } from '../lib/grinders'
import { signedPhotoUrl } from '../lib/storage'
import { adviceLabel } from '../lib/grindAdvice'
import { NOTE_CHIP_CLASS, noteChipColours } from '../lib/tastingNotes'
import { useAsync } from '../lib/useAsync'
import { useBrewSession } from '../lib/brewSession'
import {
  METHODS,
  formatBrewRatio,
  formatBrewTime,
  isMethodId,
  methodLabel,
  stageWaterG,
} from '../lib/methods'
import {
  formatClock,
  formatDate,
  formatOffTarget,
  formatTimeOfDay,
  round,
} from '../lib/format'

export function BrewDetail() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { repeat } = useBrewSession()

  const { data: brew, loading, error, setData: setBrew } = useAsync(() => getBrew(id!), [id])
  const { data: recipes, setData: setRecipes } = useAsync(listRecipes)
  const { library } = useLibrary()
  const [keeping, setKeeping] = useState(false)
  const grinders = useGrinders()
  const [photoUrl, setPhotoUrl] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    signedPhotoUrl(brew?.photo_path).then((url) => {
      if (active) setPhotoUrl(url)
    })
    return () => {
      active = false
    }
  }, [brew?.photo_path])

  if (loading) {
    return (
      <Screen title="Brew" back="/history">
        <Loading />
      </Screen>
    )
  }

  if (!brew) {
    return (
      <Screen title="Brew" back="/history">
        <ErrorNote>{error ?? 'That brew no longer exists.'}</ErrorNote>
      </Screen>
    )
  }

  // The coffee's cover colour; for a brew with no coffee, the colour of its
  // own first tasting note, and failing that a hue picked from the method.
  const coffee = brew.bag?.coffee
  const [hue] = coverHues({
    name: coffee?.name ?? brew.method,
    roast_level: coffee?.roast_level ?? null,
    notes: coffee?.notes || brew.tasting_notes.join(', ') || null,
  })

  const overrun =
    brew.actual_time_s !== null && brew.target_time_s !== null
      ? brew.actual_time_s - brew.target_time_s
      : null

  const def = isMethodId(brew.method) ? METHODS[brew.method] : null
  // Stage water targets were fractions of the water that actually went in.
  const totalWater = brew.yield_g ?? 0
  const weightCurve = asWeightCurve(brew.weight_curve)

  // The recipe it began as, while there still is one to open.
  const recipe = brew.recipe_id
    ? (recipes?.find((r) => r.id === brew.recipe_id) ?? library?.find((r) => r.id === brew.recipe_id) ?? null)
    : null

  const remove = async () => {
    setDeleting(true)
    setDeleteError(null)
    try {
      await deleteBrew(brew.id)
      navigate('/history', { replace: true })
    } catch (e: unknown) {
      setDeleteError(e instanceof Error ? e.message : 'Could not delete that brew.')
      setDeleting(false)
    }
  }

  return (
    <Screen
      title={`${methodLabel(brew.method)}${brew.is_iced ? ' · Iced' : ''}`}
      subtitle={`${formatDate(brew.brewed_at)} · ${formatTimeOfDay(brew.brewed_at)}`}
      back="/history"
      action={
        <Link to={`/history/${brew.id}/edit`} className="block p-2 text-caption text-accent">
          Edit
        </Link>
      }
    >
      {/* The card's vertical rhythm is a progression, not one gap repeated, and
          it goes 10 · 16 · 24: the ratio sits 10 under the time because those
          two are one fact stated twice, the rating stands 16 off because it is
          a different fact, and the frame is 24, which has to be the largest
          plain gap or the contents stop looking held rather than merely
          contained. Levelling all of these up to one comfortable number is what
          had made the card taller than the four things in it.

          The hairline gets 16 on each side rather than air above and none
          below: a rule with room on one side only reads as belonging to what
          follows instead of as dividing two things. And where there is no
          rating there is no rule either, so the notes take 20 instead — with
          nothing drawn between them and the ratio, the gap is the only thing
          keeping the chips off it.

          Sharing closes the card off, so the card's bottom padding is the
          footer band rather than `py`. It is an action about *this* result —
          the time, the score, the words — and putting it inside the thing it
          is about says so in a way nothing detached can: a pill floating
          between two cards belongs to neither, and the reader has to work out
          which one it means. The rule under it runs the full width, unlike the
          inset one above, because those two rules are doing different jobs:
          one divides two facts, this one closes a card and hands over to an
          action.

          Not in the header beside Edit, which is where this started. A second
          action there costs the title 35pt, and the title was already exactly
          full: "French press · Iced" fitted with nothing to spare, and adding
          anything clipped the end off it. A header with no room is a header
          with no room, whether the new thing is a word or a glyph. */}
      {/* Tinted with the coffee's own colour — the first hue of its cover on
          the Beans shelf — so each brew looks like the coffee it was made
          from rather than like every other result. A wash, not a fill: at
          10% every ink on the card keeps its contrast. */}
      <section
        className="rise overflow-hidden rounded-lg pt-6 text-center shadow-sm"
        style={{ backgroundColor: `color-mix(in oklab, var(--note-${hue}) 10%, var(--surface))` }}
      >
        <div className="tnum font-display text-hero leading-none tracking-tight">
          {brew.actual_time_s !== null ? formatBrewTime(brew.actual_time_s, brew.method) : '—'}
        </div>
        <div className="tnum mt-2.5 text-sm text-muted">
          {formatBrewRatio(brew)}
          {overrun !== null && Math.abs(overrun) >= 0.1 && (
            <span className={overrun > 0 ? 'text-overrun' : ''}>
              {' · '}
              {formatOffTarget(overrun)}
            </span>
          )}
        </div>
        {/* The hero card has no horizontal padding of its own — everything else
            in it is centred text. The rating strip needs real width, so it brings its
            own gutter and a cap that keeps it off the edges. */}
        {brew.rating !== null && (
          <div className="mx-auto mt-4 max-w-[260px] px-5">
            <RatingMeter value={brew.rating} />
          </div>
        )}

        {/* The notes belong up here with the score rather than in a section of
            their own further down. What a brew was is the time and the ratio;
            how it went is the rating and the words, and those two were being
            read a screen apart. A hairline rather than a heading: inside a card
            this small, a second SECTION LABEL would announce them as a separate
            subject again. */}
        {brew.tasting_notes.length > 0 && (
          <div
            className={`mx-auto max-w-[300px] px-5 ${
              brew.rating !== null ? 'mt-4 border-t border-hairline pt-4' : 'mt-5'
            }`}
          >
            <div className="flex flex-wrap justify-center gap-1.5">
              {brew.tasting_notes.map((note) => (
                // The soft tint, as in History, not the solid fill. Solid is
                // for the share picture, where the chips are the design; on a
                // card already washed in the coffee's colour, a row of solid
                // chips was the loudest thing on the page.
                <span key={note} className={NOTE_CHIP_CLASS} style={noteChipColours(note, false)}>
                  {note}
                </span>
              ))}
            </div>
          </div>
        )}

        <Link
          to={`/history/${brew.id}/share`}
          className="press mt-6 flex items-center justify-center gap-2 border-t border-hairline py-3.5 text-caption font-semibold text-accent"
        >
          <IconShare className="h-4 w-4" strokeWidth={1.9} />
          Share this brew
        </Link>
      </section>

      {/* The other thing you do with a good one, up here with the result for
          the same reason sharing is: both are answers to "that was a good
          one", and an answer is only obvious while the thing it answers is
          still on the screen. At the foot of the page it was three screens
          below the score that would make anyone want to press it.

          Under the card and not in it, unlike sharing. Sharing is about the
          record — this exact time, this score, these words — so it can close
          the card off. Brewing again is about the coffee, and a filled primary
          button inside a card of numbers would turn the card into a form
          rather than a statement of what happened.

          16 above and 32 below, so it binds upward. Equal gaps would leave it
          stranded between two cards, belonging to neither. */}
      <Button
        variant="primary"
        full
        className="mt-4 py-3.5"
        onClick={() => {
          repeat(brew)
          navigate('/')
        }}
      >
        Brew this again
      </Button>
      {/* The other way to keep a good one. Plain, so the pair has one lead. */}
      <Button full className="mt-3" onClick={() => setKeeping(true)}>
        Save as recipe
      </Button>
      <SaveRecipeSheet
        brew={brew}
        open={keeping}
        onClose={() => setKeeping(false)}
        onSaved={(saved, linked) => {
          setKeeping(false)
          setRecipes((prev) => [...(prev ?? []), saved])
          if (linked) setBrew((prev) => prev && { ...prev, recipe_id: saved.id })
        }}
      />

      <section className="mt-8 rounded-lg bg-surface px-5 shadow-sm">
        {brew.bag ? (
          <Row
            label="Coffee"
            value={
              brew.bag.coffee ? (
                <Link to={`/beans/${brew.bag.coffee.id}`} className="text-accent">
                  {brew.bag.coffee.name}
                </Link>
              ) : (
                <span className="text-muted">Coffee deleted</span>
              )
            }
          />
        ) : (
          <Row label="Coffee" value={<span className="text-muted">Not attached to a coffee</span>} />
        )}
        {brew.bag?.roast_date && (
          <Row label="Bag roasted" value={formatDate(brew.bag.roast_date)} />
        )}
        {recipe && (
          <Row
            label="Brewed from"
            value={
              <Link to={`/recipes/${recipe.id}`} className="text-accent">
                {recipe.name}
              </Link>
            }
          />
        )}
        {/* What History's "Suggested" chip stands for, by name: the recipe
            as Claude called it, which is what someone remembers it by. */}
        {brew.suggested_name && (
          <Row
            label="Recipe"
            value={
              <span className="inline-flex items-center gap-1">
                <IconSuggest className="h-3.5 w-3.5 shrink-0 text-accent" strokeWidth={1.8} aria-hidden="true" />
                <span>{brew.suggested_name}, from Claude</span>
              </span>
            }
          />
        )}
        <Row label="Dose" value={brew.dose_g !== null ? `${round(brew.dose_g, 1)} g` : '—'} />
        <Row
          label={brew.is_iced ? 'Water over grounds' : (def?.yieldLabel ?? 'Yield')}
          value={brew.yield_g !== null ? `${round(brew.yield_g, 1)} g` : '—'}
        />
        {brew.is_iced && (
          <Row
            label={`Ice · ${round(brew.ice_pct ?? 0, 0)}%`}
            value={
              brew.yield_g !== null && brew.ice_pct
                ? `${Math.round((brew.yield_g * brew.ice_pct) / (100 - brew.ice_pct))} g`
                : '—'
            }
          />
        )}
        <Row
          label="Water temp"
          value={brew.water_temp_c !== null ? `${round(brew.water_temp_c, 0)} °C` : '—'}
        />
        <Row label="Grind" value={grindWithGrinder(brew.grind_setting, brew.grinder_id, grinders)} />
        {brew.grind_advice && (
          <Row label="Next time" value={adviceLabel(brew.grind_advice) ?? brew.grind_advice} />
        )}
        <Row
          label="Target time"
          value={brew.target_time_s !== null ? formatClock(brew.target_time_s) : '—'}
        />
      </section>

      {brew.bag?.coffee && <BrewDialIn brew={brew} coffeeId={brew.bag.coffee.id} />}

      {/* Only for a brew a scale watched. Above the stages, because it is
          what happened and they are what was planned; the plan is drawn
          behind the pour all the same, as it was while it was being poured. */}
      {weightCurve && (
        <section className="mt-8">
          <SectionHeading>{weightCurve.bar ? 'Shot' : 'Pour'}</SectionHeading>
          {weightCurve.bar ? (
            <ShotChart brew={brew} curve={weightCurve} />
          ) : (
            <WeightChart
              curve={weightCurve}
              stages={brew.stages}
              targetS={brew.target_time_s}
              totalWaterG={totalWater}
            />
          )}
        </section>
      )}

      {brew.stages.length > 0 && (
        <section className="mt-8">
          <SectionHeading>Stages</SectionHeading>
          <div className="rounded-lg bg-surface px-5 shadow-sm">
            {brew.stages.map((stage) => {
              const water = stageWaterG(stage, totalWater)
              return (
                <div
                  key={stage.id}
                  className="flex items-baseline justify-between gap-3 border-b border-hairline py-2.5 last:border-b-0"
                >
                  <span className="flex items-baseline gap-2.5">
                    <span className="tnum w-9 text-caption text-faint">
                      {stage.atS === null ? '—' : formatClock(stage.atS)}
                    </span>
                    <span className="text-body">{stage.label}</span>
                  </span>
                  {water !== null && (
                    <span className="tnum text-body text-muted">to {water} g</span>
                  )}
                </div>
              )
            })}
          </div>
        </section>
      )}

      {brew.notes && (
        <section className="mt-8">
          <SectionHeading>Notes</SectionHeading>
          <p className="whitespace-pre-line text-body leading-relaxed text-muted">
            {brew.notes}
          </p>
        </section>
      )}

      {/* Modest by design: a visual memory, not the subject of the page. */}
      {photoUrl && (
        <section className="mt-8">
          <SectionHeading>Photo</SectionHeading>
          <div className="mx-auto max-w-[220px] overflow-hidden rounded-lg bg-raised shadow-md">
            <Photo src={photoUrl} path={brew?.photo_path} eager className="w-full object-cover" />
          </div>
        </section>
      )}

      {/* What is left down here is record-keeping, which is the whole reason
          the two things you do with the *coffee* went up to the card. This end
          of the page is now one thing only — the destructive one — with
          nothing above it to be pressed by mistake on the way. */}
      <section className="mt-10 border-t border-hairline pt-6">
        <Label>Log entry</Label>
        <div className="mt-3">
          {confirming ? (
            <div className="rounded-lg border border-danger/30 bg-surface p-4 shadow-sm">
              <p className="text-sm leading-relaxed text-muted">
                Delete this brew? It will not be recoverable.
              </p>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <Button onClick={() => setConfirming(false)} disabled={deleting}>
                  Keep
                </Button>
                <Button variant="danger" onClick={remove} disabled={deleting}>
                  Delete
                </Button>
              </div>
            </div>
          ) : (
            <Button variant="danger" full onClick={() => setConfirming(true)}>
              Delete brew
            </Button>
          )}
        </div>
        {deleteError && (
          <div className="mt-3">
            <ErrorNote>{deleteError}</ErrorNote>
          </div>
        )}
      </section>
    </Screen>
  )
}

/**
 * The coffee's dial-in chart, on the page of one brew of it.
 *
 * The chart was only ever on the coffee's own page, which is the page you
 * visit to plan the next cup. A past brew is where you look back at one, and
 * the question there is "was this a good grind for this coffee, or a lucky
 * one?" — which is only answerable next to its neighbours. So the same chart,
 * pinned to this brew's method (a grind number means nothing across methods)
 * and with this brew ringed and named.
 *
 * Right under the recipe card, so it sits beside the Grind row it is about.
 * It reads through `listBrewsForCoffee`, the same cached read the coffee's
 * page uses, so it opens offline whenever that page would have, and a coffee
 * opened once seeds this one too. A read that fails outright draws nothing:
 * this section is a companion to the record above it, and an error note here
 * would shout louder than the brew.
 *
 * Nothing at all for a brew with no coffee — there is no "this coffee" to
 * chart — or when grinds are words (see CoffeeDetail's section for why).
 */
/**
 * A shot the espresso machine pulled, drawn over the shot before it: of the
 * same coffee when there is one, else the last shot pulled at all. The brews
 * are the same cached list History reads, so this costs no request of its
 * own on the way in from History.
 */
function ShotChart({ brew, curve }: { brew: BrewWithBag; curve: WeightCurve }) {
  const { data: brews } = useAsync(() => listBrews(), [])
  const previous = useMemo(() => {
    const found = brews
      ? previousShot(brews, { id: brew.id, before: brew.brewed_at, coffeeId: brew.bag?.coffee?.id })
      : null
    return found ? { curve: found.curve, when: formatDate(found.brew.brewed_at) } : null
  }, [brews, brew])
  return <WeightChart curve={curve} previous={previous} />
}

function BrewDialIn({ brew, coffeeId }: { brew: BrewWithBag; coffeeId: string }) {
  const grinders = useGrinders()
  const own = grinders?.find((g) => g.id === brew.grinder_id)
  const writesNumbers = useWritesNumbers(own ? [own] : activeGrinders(grinders))
  const { data: brews } = useAsync(() => listBrewsForCoffee(coffeeId), [coffeeId])
  const same = useMemo(
    () => (brews ?? []).filter((b) => b.method === brew.method),
    [brews, brew.method],
  )

  // Until the read lands there is nothing to say either way; a placeholder
  // flashing up and then turning into a chart would look like a change of mind.
  if (!brews) return null
  // No chart and no placeholder for grinds written by feel; see CoffeeDetail's
  // DialInSection, which draws the same line.
  if (!writesNumbers && !same.some((b) => grindNumber(b.grind_setting) !== null)) return null
  const shortfall = dialInShortfall(same)
  return (
    <section className="mt-8">
      <SectionHeading>Dial-in</SectionHeading>
      {shortfall === 0 ? (
        <DialInChart brews={same} method={brew.method} highlight={brew.id} />
      ) : (
        <DialInPlaceholder shortfall={shortfall} how={AS_METHOD[brew.method]} />
      )}
    </section>
  )
}

/** The end of "where this coffee tastes best …", per method. */
const AS_METHOD: Record<string, string> = {
  espresso: 'as espresso',
  pourover: 'as a pour-over',
  aeropress: 'in an AeroPress',
  frenchpress: 'in a French press',
}

/**
 * The setting, and which grinder it was on when there has ever been more
 * than one: "18" alone is enough for someone with one grinder, and ambiguous
 * for someone with two.
 */
function grindWithGrinder(setting: string | null, grinderId: string | null, grinders: Grinder[] | null): string {
  if (!setting) return '—'
  const grinder = grinders?.find((g) => g.id === grinderId)
  return grinder && (grinders?.length ?? 0) > 1 ? `${setting} · ${grinder.name}` : setting
}
