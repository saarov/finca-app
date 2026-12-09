import { useEffect, useRef, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { Screen } from '../components/Screen'
import { Button, Chip, ErrorNote, Field, Label, Stepper, TextInput } from '../components/ui'
import { NotePicker } from '../components/NotePicker'
import { IconCheck } from '../components/Icons'
import { useAuth } from '../lib/auth'
import { useAsync } from '../lib/useAsync'
import { listWorkLineup, useWorkMode, type WorkCoffee } from '../lib/work'
import { formatClock } from '../lib/format'
import { cueStage, primeAudio } from '../lib/cue'
import {
  CUPPING_STEPS,
  CUPS_PER_BOWL,
  LETTERS,
  MAX_BOWLS,
  MIN_BOWLS,
  SCA_ATTRS,
  SCA_CUPS,
  SIMPLE_ATTRS,
  doseFor,
  emptyScore,
  bowlProgress,
  loadName,
  loadTable,
  openTable,
  revealTable,
  saveName,
  sendSheet,
  readCode,
  saveTable,
  scaBand,
  scaScore,
  scaScored,
  setTable,
  simpleAverage,
  simpleScore,
  stepAt,
  useSharedReveal,
  type BowlScore,
  type CuppingTable,
} from '../lib/cupping'

/**
 * The cupping table, Work mode's second tab. Everything it knows is in `lib/cupping.ts`, which says why it is
 * shaped this way; this file is the screen: set or join a table, the clock
 * with the protocol's steps, a sheet per bowl, and the reveal.
 */
export function Cupping() {
  const work = useWorkMode()
  const { user } = useAuth()
  const userId = user?.id ?? null
  const [table, setTableState] = useState<CuppingTable | null>(() => loadTable(userId))

  // A different account on the phone is a different table, or none.
  useEffect(() => {
    setTableState(loadTable(userId))
  }, [userId])

  if (!work) return <Navigate to="/" replace />

  const update = (next: CuppingTable | null) => {
    saveTable(next)
    setTableState(next)
  }

  return (
    <Screen title="Cupping" subtitle={table ? `Table ${table.code} · ${table.bowls.length} bowls` : 'Cup coffees blind, together'}>
      {table ? (
        <TableView table={table} onChange={update} />
      ) : (
        userId && <NoTable user={userId} onSet={update} />
      )}
    </Screen>
  )
}

/* -------------------------------------------------------------------------- */
/* Before a table                                                              */
/* -------------------------------------------------------------------------- */

function NoTable({ user, onSet }: { user: string; onSet: (table: CuppingTable) => void }) {
  const { data: lineup, error, reload } = useAsync(listWorkLineup)
  const [mode, setMode] = useState<'join' | 'set'>('join')
  const [chosen, setChosen] = useState<string[]>([])
  const [typed, setTyped] = useState('')
  const [wrong, setWrong] = useState(false)
  const [opening, setOpening] = useState<'idle' | 'opening' | 'failed'>('idle')

  const start = (code: string, bowls: CuppingTable['bowls'], host: boolean) =>
    onSet({
      user,
      code,
      bowls,
      scores: bowls.map(() => emptyScore()),
      form: 'simple',
      revealed: false,
      host,
      startedAt: null,
      bowlMl: 150,
    })

  // Setting a table needs the server, once, to make this phone its host:
  // without that nobody could reveal it. If someone else set these same
  // coffees in the same order today, theirs is the table and this phone
  // joins it.
  const open = async (code: string, bowls: CuppingTable['bowls']) => {
    setOpening('opening')
    try {
      const host = await openTable(code)
      setOpening('idle')
      start(code, bowls, host)
    } catch {
      setOpening('failed')
    }
  }

  const toggle = (coffee: WorkCoffee) =>
    setChosen((list) =>
      list.includes(coffee.id)
        ? list.filter((id) => id !== coffee.id)
        : list.length < MAX_BOWLS
          ? [...list, coffee.id]
          : list,
    )

  return (
    <div className="space-y-4">
      <Protocol />

      <div className="flex gap-2">
        <Chip choice selected={mode === 'join'} onClick={() => setMode('join')}>
          Join a table
        </Chip>
        <Chip choice selected={mode === 'set'} onClick={() => setMode('set')}>
          Set the table
        </Chip>
      </div>

      {error && !lineup && (
        <section className="rounded-lg bg-surface p-5 shadow-sm">
          <ErrorNote>Could not load the coffees.</ErrorNote>
          <button type="button" onClick={reload} className="press mt-2 min-h-11 text-caption font-medium text-accent">
            Try again
          </button>
        </section>
      )}

      {mode === 'join' ? (
        <section className="rounded-lg bg-surface p-5 shadow-sm">
          <p className="text-small text-muted">
            Type the code from the phone that set the table, so your A, B and C are the same bowls as everyone
            else's.
          </p>
          <form
            className="mt-4 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              if (!lineup) return
              const read = readCode(typed, lineup)
              if (!read) {
                setWrong(true)
                return
              }
              start(read.code, read.bowls, false)
            }}
          >
            <TextInput
              aria-label="Table code"
              value={typed}
              onChange={(e) => {
                setTyped(e.target.value)
                setWrong(false)
              }}
              placeholder="Code"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              maxLength={12}
              className="tnum font-semibold uppercase tracking-[0.2em]"
            />
            <Button type="submit" variant="primary" disabled={!lineup || typed.trim().length < MIN_BOWLS + 1}>
              Join
            </Button>
          </form>
          {wrong && (
            <div className="mt-3">
              <ErrorNote>That code does not match the coffees here. Check it, or pull to refresh the app.</ErrorNote>
            </div>
          )}
        </section>
      ) : (
        <section className="rounded-lg bg-surface p-5 shadow-sm">
          <p className="text-small text-muted">
            Choose the coffees on the table, {MIN_BOWLS} to {MAX_BOWLS}. They are shuffled into bowls A, B, C, and
            you get a code for everyone else.
          </p>
          <ul className="mt-4 space-y-2">
            {(lineup ?? []).map((coffee) => {
              const on = chosen.includes(coffee.id)
              return (
                <li key={coffee.id}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle(coffee)}
                    className={`press flex min-h-12 w-full items-center gap-3 rounded-sm border px-4 py-2.5 text-left transition-colors ${
                      on ? 'border-accent bg-accent-soft' : 'border-hairline bg-surface'
                    }`}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-body font-medium text-ink">{coffee.name}</span>
                      {(coffee.origin || coffee.process) && (
                        <span className="block truncate text-caption text-muted">
                          {[coffee.origin, coffee.process].filter(Boolean).join(' · ')}
                        </span>
                      )}
                    </span>
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${
                        on ? 'border-transparent bg-accent-fill text-on-accent' : 'border-hairline'
                      }`}
                    >
                      {on && <IconCheck className="h-4 w-4" strokeWidth={2.2} />}
                    </span>
                  </button>
                </li>
              )
            })}
            {!lineup && !error && <li className="h-24 rounded-sm bg-raised" aria-busy="true" />}
          </ul>
          <Button
            variant="primary"
            full
            className="mt-4"
            disabled={!lineup || chosen.length < MIN_BOWLS || opening === 'opening'}
            onClick={() => {
              if (!lineup) return
              const coffees = chosen.map((id) => lineup.find((c) => c.id === id)).filter((c): c is WorkCoffee => !!c)
              const set = setTable(coffees, lineup)
              if (set) void open(set.code, set.bowls)
            }}
          >
            {chosen.length < MIN_BOWLS
              ? `Choose ${MIN_BOWLS - chosen.length} more`
              : opening === 'opening'
                ? 'Setting the table…'
                : `Set ${chosen.length} bowls`}
          </Button>
          {opening === 'failed' && (
            <div className="mt-3">
              <ErrorNote>Could not reach the server to set the table. Check the Wi-Fi and try again.</ErrorNote>
            </div>
          )}
        </section>
      )}
    </div>
  )
}

/** The recipe for a bowl, and the ratio behind it. */
function Protocol({ bowlMl, onBowlMl }: { bowlMl?: number; onBowlMl?: (ml: number) => void }) {
  const ml = bowlMl ?? 150
  return (
    <section className="rounded-lg bg-surface p-5 shadow-sm">
      <Label>Each bowl</Label>
      <div className="mt-3 grid grid-cols-3 gap-3">
        <Figure value={`${doseFor(ml)} g`} label="coffee" />
        <Figure value={`${ml} ml`} label="water" />
        <Figure value="93 °C" label="off the boil" />
      </div>
      <p className="mt-3 text-caption text-muted">
        8.25 g to 150 ml, the SCA's ratio. Grind a little coarser than for the V60, each bowl just before it
        is poured, and smell the dry grounds first.
      </p>
      {onBowlMl && (
        <div className="mt-4 max-w-[220px]">
          <Field label="Bowl size">
            <Stepper value={ml} onChange={(v) => onBowlMl(Math.min(400, Math.max(100, v)))} step={10} min={100} max={400} decimals={0} suffix="ml" />
          </Field>
        </div>
      )}
    </section>
  )
}

function Figure({ value, label }: { value: string; label: string }) {
  return (
    <div>
      <div className="tnum font-display text-title font-semibold text-ink">{value}</div>
      <div className="text-caption text-muted">{label}</div>
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* At the table                                                                */
/* -------------------------------------------------------------------------- */

function TableView({ table, onChange }: { table: CuppingTable; onChange: (table: CuppingTable | null) => void }) {
  const [bowl, setBowl] = useState(0)
  const [showKey, setShowKey] = useState(false)
  const [clearing, setClearing] = useState(false)
  const sheetRef = useRef<HTMLDivElement>(null)
  useSharedReveal(table, onChange)

  const score = table.scores[bowl]
  const setScore = (next: BowlScore) =>
    onChange({ ...table, scores: table.scores.map((s, i) => (i === bowl ? next : s)) })

  const goTo = (index: number) => {
    setBowl(index)
    sheetRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <div className="space-y-4">
      <Clock
        startedAt={table.startedAt}
        onStart={() => onChange({ ...table, startedAt: Date.now() })}
        onReset={() => onChange({ ...table, startedAt: null })}
      />

      <div ref={sheetRef} className="scroll-mt-28">
        <div className="flex items-center justify-between gap-3">
          <Label>Your sheet</Label>
          <div className="flex gap-1.5">
            <Chip size="sm" choice selected={table.form === 'simple'} onClick={() => onChange({ ...table, form: 'simple' })}>
              Simple
            </Chip>
            <Chip size="sm" choice selected={table.form === 'sca'} onClick={() => onChange({ ...table, form: 'sca' })}>
              SCA
            </Chip>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-2" role="tablist" aria-label="Bowls">
          {table.bowls.map((_, i) => {
            const progress = bowlProgress(table.scores[i], table.form)
            return (
              <button
                key={i}
                type="button"
                role="tab"
                aria-selected={i === bowl}
                onClick={() => setBowl(i)}
                className={`press relative flex h-12 w-12 items-center justify-center rounded-full border font-display text-lead font-semibold transition-colors ${
                  i === bowl
                    ? 'border-transparent bg-accent-fill text-on-accent shadow-sm'
                    : 'border-hairline bg-surface text-ink shadow-xs'
                }`}
              >
                {LETTERS[i]}
                {/* Yellow while some of the sheet is still to score, green once
                    all of it is; on the bowl being scored too, so it turns
                    green under the last tap. */}
                {progress !== 'none' && (
                  <span
                    className={`absolute -right-0.5 -top-0.5 h-3.5 w-3.5 rounded-full border-2 border-ground ${
                      progress === 'done' ? 'bg-good' : 'bg-(--rating-3)'
                    }`}
                    aria-label={progress === 'done' ? 'fully scored' : 'partly scored'}
                  />
                )}
              </button>
            )
          })}
        </div>

        <section className="mt-3 rounded-lg bg-surface p-5 shadow-sm">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="font-display text-title font-semibold tracking-tight text-ink">Bowl {LETTERS[bowl]}</h2>
            <Total score={score} form={table.form} />
          </div>
          {table.revealed && (
            <p className="mt-1 text-caption text-muted">{table.bowls[bowl].name}</p>
          )}
          <div className="mt-4">
            {table.form === 'simple' ? (
              <SimpleSheet score={score} onChange={setScore} />
            ) : (
              <ScaSheet score={score} onChange={setScore} />
            )}
          </div>

          <div className="mt-6">
            <NotePicker
              question="What did you taste?"
              selected={score.notes}
              onChange={(notes) => setScore({ ...score, notes })}
            />
          </div>
          <textarea
            rows={2}
            aria-label="Anything else"
            value={score.comment}
            onChange={(e) => setScore({ ...score, comment: e.target.value })}
            placeholder="Anything else about this bowl"
            className="mt-4 block w-full resize-none rounded-sm border border-hairline bg-surface px-4 py-3 text-ink shadow-xs placeholder:text-faint"
          />

          {bowl < table.bowls.length - 1 && (
            <Button full className="mt-4" onClick={() => goTo(bowl + 1)}>
              Next: bowl {LETTERS[bowl + 1]}
            </Button>
          )}
        </section>
      </div>

      <Share table={table} onSent={(sentAs) => onChange({ ...table, sentAs })} />

      <Results table={table} onReveal={(revealed) => onChange({ ...table, revealed })} onOpen={goTo} />

      <Protocol bowlMl={table.bowlMl} onBowlMl={(bowlMl) => onChange({ ...table, bowlMl })} />

      <section className="rounded-lg bg-surface p-5 shadow-sm">
        <Label>The table</Label>
        <p className="mt-3 text-small text-muted">Anyone joining types this code:</p>
        <div className="tnum mt-1 font-display text-hero font-semibold tracking-[0.18em] text-ink">{table.code}</div>
        {/* The key is the host's, to label the bowls: on a joined phone it
            would be the answers, so there it waits for the reveal. */}
        {table.host ? (
          <button
            type="button"
            onClick={() => setShowKey((v) => !v)}
            className="press mt-3 min-h-11 text-caption font-medium text-accent"
          >
            {showKey ? 'Hide the key' : 'Show the key, to label the bowls'}
          </button>
        ) : (
          <p className="mt-3 text-caption text-muted">The coffees are named when whoever set the table reveals them.</p>
        )}
        {table.host && showKey && (
          <ul className="mt-2 space-y-1.5">
            {table.bowls.map((b, i) => (
              <li key={b.coffeeId} className="flex gap-3 text-small text-ink">
                <span className="w-5 font-semibold">{LETTERS[i]}</span>
                <span className="min-w-0 flex-1 truncate">{b.name}</span>
              </li>
            ))}
          </ul>
        )}

        <div className="mt-5 border-t border-hairline pt-4">
          {clearing ? (
            <div className="rounded-sm border border-hairline p-4">
              <p className="text-small text-ink">Clear the table? Your scores on this phone go with it. A sheet you sent stays in the table's results.</p>
              <div className="mt-3 flex gap-2">
                <Button onClick={() => setClearing(false)}>Keep</Button>
                <Button variant="danger" onClick={() => onChange(null)}>
                  Clear
                </Button>
              </div>
            </div>
          ) : (
            <Button variant="quiet" className="-ml-5" onClick={() => setClearing(true)}>
              Clear the table
            </Button>
          )}
        </div>
      </section>
    </div>
  )
}

function Total({ score, form }: { score: BowlScore; form: CuppingTable['form'] }) {
  if (form === 'simple') {
    // The bowl's score is its Overall; until that is given, say so rather
    // than show a dash that looks like nothing has been scored.
    // The average of all six beside it, smaller, at the owner's asking.
    const value = simpleScore(score)
    const average = simpleAverage(score)
    return (
      <span className="flex flex-col items-end">
        {value === null ? (
          <span className="text-caption text-muted">Overall not scored</span>
        ) : (
          <span className="tnum text-lead font-semibold text-ink">
            {value}
            <span className="text-caption font-normal text-muted"> / 5</span>
          </span>
        )}
        {average !== null && <span className="tnum text-caption text-muted">average {average.toFixed(1)}</span>}
      </span>
    )
  }
  const value = scaScore(score)
  return value === null ? (
    <span className="tnum text-caption text-muted">{scaScored(score)} of 7 scored</span>
  ) : (
    <span className="tnum text-lead font-semibold text-ink">{value.toFixed(2)}</span>
  )
}

/* -------------------------------------------------------------------------- */
/* The clock                                                                   */
/* -------------------------------------------------------------------------- */

function Clock({
  startedAt,
  onStart,
  onReset,
}: {
  startedAt: number | null
  onStart: () => void
  onReset: () => void
}) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (startedAt === null) return
    const id = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(id)
  }, [startedAt])

  const elapsedS = startedAt === null ? 0 : Math.max(0, (now - startedAt) / 1000)
  const index = startedAt === null ? -1 : stepAt(elapsedS)
  const step = index >= 0 ? CUPPING_STEPS[index] : null
  const next = CUPPING_STEPS[index + 1] ?? null

  // A cue as each step comes round, but only for one crossed while watching:
  // coming back to the tab ten minutes in should not ring for every step
  // missed on the way.
  const cued = useRef(index)
  useEffect(() => {
    if (index > cued.current && index > 0) cueStage()
    cued.current = index
  }, [index])

  return (
    <section className="rounded-lg bg-surface p-5 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <Label>Clock</Label>
        {startedAt !== null && (
          <button type="button" onClick={onReset} className="press -my-2 min-h-11 text-caption font-medium text-muted">
            Reset
          </button>
        )}
      </div>
      <div className="tnum mt-2 font-display text-hero font-semibold leading-none tracking-tight text-ink">
        {formatClock(Math.floor(elapsedS))}
      </div>
      {step ? (
        <>
          <p className="mt-3 text-lead font-semibold text-ink">{step.title}</p>
          <p className="mt-1 text-small text-muted">{step.say}</p>
          {next && (
            <p className="tnum mt-3 text-caption text-faint">
              {next.title} at {formatClock(next.at)}
            </p>
          )}
        </>
      ) : (
        <>
          <p className="mt-3 text-small text-muted">
            Grind each coffee and smell the dry grounds first. Start the clock as the water hits the first bowl.
          </p>
          <Button
            variant="primary"
            full
            className="mt-4"
            onClick={() => {
              primeAudio()
              onStart()
            }}
          >
            Start
          </Button>
        </>
      )}
    </section>
  )
}

/* -------------------------------------------------------------------------- */
/* The sheets                                                                  */
/* -------------------------------------------------------------------------- */

function SimpleSheet({ score, onChange }: { score: BowlScore; onChange: (score: BowlScore) => void }) {
  return (
    <ul className="space-y-4">
      {SIMPLE_ATTRS.map((attr) => {
        const value = score.simple[attr.id]
        return (
          <li key={attr.id}>
            <div className="text-body font-medium text-ink">{attr.label}</div>
            <div className="text-caption text-muted">{attr.hint}</div>
            <div className="mt-2 flex gap-2" role="radiogroup" aria-label={attr.label}>
              {[1, 2, 3, 4, 5].map((n) => {
                const on = value === n
                const under = typeof value === 'number' && n < value
                return (
                  <button
                    key={n}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    aria-label={`${attr.label} ${n}`}
                    onClick={() => {
                      const simple = { ...score.simple }
                      // Tapping the score already given takes it back.
                      if (on) delete simple[attr.id]
                      else simple[attr.id] = n
                      onChange({ ...score, simple })
                    }}
                    className={`press tnum flex h-11 flex-1 items-center justify-center rounded-full border text-body font-semibold transition-colors ${
                      on
                        ? 'border-transparent bg-accent-fill text-on-accent shadow-sm'
                        : under
                          ? 'border-accent bg-accent-soft text-accent'
                          : 'border-hairline bg-surface text-muted'
                    }`}
                  >
                    {n}
                  </button>
                )
              })}
            </div>
          </li>
        )
      })}
    </ul>
  )
}

function ScaSheet({ score, onChange }: { score: BowlScore; onChange: (score: BowlScore) => void }) {
  return (
    <div>
      <ul className="space-y-5">
        {SCA_ATTRS.map((attr) => {
          const value = score.sca[attr.id]
          const set = typeof value === 'number'
          return (
            <li key={attr.id}>
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-body font-medium text-ink">{attr.label}</span>
                <span className="tnum text-small">
                  {set ? (
                    <>
                      <span className="text-caption text-muted">{scaBand(value)} </span>
                      <span className="font-semibold text-ink">{value.toFixed(2)}</span>
                    </>
                  ) : (
                    <span className="text-faint">Slide to score</span>
                  )}
                </span>
              </div>
              <input
                type="range"
                min={6}
                max={10}
                step={0.25}
                value={set ? value : 7.5}
                aria-label={attr.label}
                onChange={(e) => onChange({ ...score, sca: { ...score.sca, [attr.id]: Number(e.target.value) } })}
                className={`mt-2 h-8 w-full accent-(--accent) ${set ? '' : 'opacity-40'}`}
              />
              <div className="tnum flex justify-between text-micro text-faint">
                <span>6</span>
                <span>7</span>
                <span>8</span>
                <span>9</span>
                <span>10</span>
              </div>
            </li>
          )
        })}
      </ul>

      <div className="mt-6 space-y-4">
        {SCA_CUPS.map((box) => {
          const cups = score.cups[box.id]
          return (
            <div key={box.id}>
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-body font-medium text-ink">{box.label}</span>
                <span className="tnum text-small font-semibold text-ink">{cups.filter(Boolean).length * 2}</span>
              </div>
              <div className="mt-2 flex gap-2" aria-label={`${box.label}, a box per cup`}>
                {cups.map((ok, i) => (
                  <button
                    key={i}
                    type="button"
                    role="checkbox"
                    aria-checked={ok}
                    aria-label={`${box.label}, cup ${i + 1}`}
                    onClick={() =>
                      onChange({
                        ...score,
                        cups: { ...score.cups, [box.id]: cups.map((c, j) => (j === i ? !c : c)) },
                      })
                    }
                    className={`press flex h-11 flex-1 items-center justify-center rounded-sm border transition-colors ${
                      ok ? 'border-accent bg-accent-soft text-accent' : 'border-hairline bg-surface text-faint'
                    }`}
                  >
                    {ok ? <IconCheck className="h-4 w-4" strokeWidth={2.2} /> : <span className="text-micro">✕</span>}
                  </button>
                ))}
              </div>
            </div>
          )
        })}
        <p className="text-caption text-muted">Untick a cup that tastes different from the others, isn't clean, or isn't sweet.</p>
      </div>

      <div className="mt-6">
        <div className="text-body font-medium text-ink">Defects</div>
        <div className="mt-2 flex flex-wrap items-end gap-3">
          <div className="w-[150px]">
            <Field label="Cups">
              <Stepper
                value={score.defects.cups}
                onChange={(cupsWithDefect) =>
                  onChange({ ...score, defects: { ...score.defects, cups: Math.min(CUPS_PER_BOWL, Math.max(0, Math.round(cupsWithDefect))) } })
                }
                min={0}
                max={CUPS_PER_BOWL}
                decimals={0}
              />
            </Field>
          </div>
          <div className="flex gap-1.5 pb-1.5">
            <Chip size="sm" choice selected={score.defects.intensity === 2} onClick={() => onChange({ ...score, defects: { ...score.defects, intensity: 2 } })}>
              Taint −2
            </Chip>
            <Chip size="sm" choice selected={score.defects.intensity === 4} onClick={() => onChange({ ...score, defects: { ...score.defects, intensity: 4 } })}>
              Fault −4
            </Chip>
          </div>
        </div>
      </div>
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Sending                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * "Send my sheet", for the results screen. Once sent, every change goes again
 * a moment after the last tap (`SEND_AFTER_MS`), so a sheet scored after the
 * first send still reaches the screen, and someone fixing a score while the
 * room looks at it sees it move.
 */
const SEND_AFTER_MS = 1200

function Share({ table, onSent }: { table: CuppingTable; onSent: (name: string) => void }) {
  const [name, setName] = useState(() => table.sentAs ?? loadName(table.user))
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'failed'>(table.sentAs ? 'sent' : 'idle')
  const sentAs = table.sentAs ?? null

  const send = async (as: string) => {
    setStatus('sending')
    try {
      await sendSheet(table, as)
      setStatus('sent')
      return true
    } catch (e) {
      console.warn('cupping: send failed', e)
      setStatus('failed')
      return false
    }
  }

  // Sent again as the scores, the sheet or the name change. The first send is
  // the button's; this only follows it.
  const latest = useRef(table)
  latest.current = table
  const fingerprint = JSON.stringify([table.form, table.scores])
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    if (!sentAs) return
    const id = window.setTimeout(() => void sendSheet(latest.current, sentAs).then(
      () => setStatus('sent'),
      () => setStatus('failed'),
    ), SEND_AFTER_MS)
    return () => window.clearTimeout(id)
  }, [fingerprint, sentAs])

  return (
    <section className="rounded-lg bg-surface p-5 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <Label>Share with the table</Label>
        <Link to="/cupping/results" className="press -my-2 flex min-h-11 items-center text-caption font-medium text-accent">
          Results
        </Link>
      </div>
      {sentAs ? (
        <p className="mt-3 text-small text-muted">
          {status === 'failed' ? (
            <span className="text-danger">Not sent: no connection. It goes again with your next score.</span>
          ) : status === 'sending' ? (
            'Sending…'
          ) : (
            <>
              Sent as <span className="font-medium text-ink">{sentAs}</span>. Changes go to the results as you score.
            </>
          )}
        </p>
      ) : (
        <>
          <p className="mt-3 text-small text-muted">
            Put your scores on the results screen, under your first name. Everyone at the café can see them.
          </p>
          <form
            className="mt-4 flex gap-2"
            onSubmit={async (e) => {
              e.preventDefault()
              const as = name.trim()
              if (!as) return
              saveName(table.user, as)
              if (await send(as)) onSent(as)
            }}
          >
            <TextInput
              aria-label="Your first name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your first name"
              autoComplete="given-name"
              maxLength={40}
            />
            <Button type="submit" variant="primary" disabled={!name.trim() || status === 'sending'} className="shrink-0">
              Send
            </Button>
          </form>
          {status === 'failed' && (
            <div className="mt-3">
              <ErrorNote>Could not send it. Check the connection and try again.</ErrorNote>
            </div>
          )}
        </>
      )}
    </section>
  )
}

/* -------------------------------------------------------------------------- */
/* Results                                                                     */
/* -------------------------------------------------------------------------- */

function Results({
  table,
  onReveal,
  onOpen,
}: {
  table: CuppingTable
  onReveal: (revealed: boolean) => void
  onOpen: (bowl: number) => void
}) {
  const [revealing, setRevealing] = useState<'idle' | 'busy' | 'failed'>('idle')
  // The host's button reveals for every phone, through the server, and the
  // table only turns over here once the server has taken it.
  const reveal = async (on: boolean) => {
    setRevealing('busy')
    try {
      const ok = await revealTable(table.code, on)
      setRevealing(ok ? 'idle' : 'failed')
      if (ok) onReveal(on)
    } catch {
      setRevealing('failed')
    }
  }
  const valueOf = (score: BowlScore) => (table.form === 'simple' ? simpleScore(score) : scaScore(score))
  const rows = table.bowls
    .map((bowl, i) => ({ bowl, i, score: table.scores[i], value: valueOf(table.scores[i]) }))
    .sort((a, b) => (b.value ?? -1) - (a.value ?? -1) || a.i - b.i)

  return (
    <section className="rounded-lg bg-surface p-5 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <Label>Your ranking</Label>
        {table.host && table.revealed && (
          <button
            type="button"
            disabled={revealing === 'busy'}
            onClick={() => void reveal(false)}
            className="press -my-2 min-h-11 text-caption font-medium text-muted"
          >
            Hide names for everyone
          </button>
        )}
      </div>
      <ol className="mt-3 divide-y divide-hairline">
        {rows.map(({ bowl, i, score, value }) => (
          <li key={bowl.coffeeId}>
            <button type="button" onClick={() => onOpen(i)} className="press flex w-full items-start gap-3 py-3 text-left">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-raised font-display text-body font-semibold text-ink">
                {LETTERS[i]}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-body font-medium text-ink">
                  {table.revealed ? bowl.name : `Bowl ${LETTERS[i]}`}
                </span>
                {table.revealed && (bowl.origin || bowl.process) && (
                  <span className="block truncate text-caption text-muted">
                    {[bowl.origin, bowl.process].filter(Boolean).join(' · ')}
                  </span>
                )}
                {score.notes.length > 0 && (
                  <span className="mt-0.5 block truncate text-caption text-muted">{score.notes.join(', ')}</span>
                )}
              </span>
              <span className="tnum flex shrink-0 flex-col items-end pt-0.5 text-body font-semibold text-ink">
                {value === null ? (
                  <span className="text-faint">–</span>
                ) : table.form === 'simple' ? (
                  value
                ) : (
                  value.toFixed(2)
                )}
                {table.form === 'simple' && simpleAverage(score) !== null && (
                  <span className="text-caption font-normal text-muted">avg {simpleAverage(score)!.toFixed(1)}</span>
                )}
              </span>
            </button>
          </li>
        ))}
      </ol>
      {!table.revealed &&
        (table.host ? (
          <Button variant="primary" full className="mt-3" disabled={revealing === 'busy'} onClick={() => void reveal(true)}>
            {revealing === 'busy' ? 'Revealing…' : 'Reveal the coffees for everyone'}
          </Button>
        ) : (
          <p className="mt-3 text-small text-muted">
            The names appear here when whoever set the table reveals them.
          </p>
        ))}
      {revealing === 'failed' && (
        <div className="mt-3">
          <ErrorNote>Could not reach the server. Check the Wi-Fi and try again.</ErrorNote>
        </div>
      )}
    </section>
  )
}
