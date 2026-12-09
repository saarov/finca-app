import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { Chip, ErrorNote, Label } from '../components/ui'
import { IconBack } from '../components/Icons'
import { useAuth } from '../lib/auth'
import { useWorksHere } from '../lib/work'
import { formatTimeOfDay } from '../lib/format'
import { NOTE_CHIP_CLASS_SM, noteChipColours } from '../lib/tastingNotes'
import {
  LETTERS,
  SCA_ATTRS,
  SIMPLE_ATTRS,
  REVEAL_POLL_MS,
  bowlProgress,
  listSheets,
  loadTable,
  readTableState,
  revealTable,
  scaScore,
  simpleAverage,
  simpleScore,
  type Bowl,
  type SheetRow,
  type TableState,
} from '../lib/cupping'

/**
 * The results of a cupping table, for the end of a session: every sheet
 * sent from the Cupping tab (lib/cupping.ts), put together on one screen to
 * be talked over. Laid out for a laptop or a television first, and still
 * readable on a phone; it reads again every few seconds, so a sheet sent or
 * corrected while the room is looking arrives on its own.
 *
 * Blind until the table's host reveals it, from their phone or from here,
 * and then for every phone and this screen at once: the reveal is the
 * table's row on the server (the second Cupping block of schema.sql), read
 * every few seconds like the sheets. Until 2026-12-09 it was this screen's
 * own button, which let anyone who had joined a table open this page and
 * see the coffees before scoring them; now the button is only shown to the
 * host, and the server refuses anyone else.
 *
 * Two scales, never mixed. The simple sheet is 1 to 5 and the SCA's is out
 * of 100; someone who scored a bowl on both counts in both, and when the
 * table used both the screen asks which to rank by rather than putting the
 * two on one axis.
 *
 * No colour per coffee: a bowl is its letter everywhere on the screen, and
 * the one hue in the charts is the accent, deeper for more, in the table of
 * attributes, and the people's dots in the strips.
 */

const POLL_MS = 5000

/**
 * What the bowls are ranked by. `simple` is the simple sheet's Overall,
 * `average` the same sheet's average of all six, offered beside it at the
 * owner's asking so the room can see the two disagree; `sca` the SCA total.
 */
type Measure = 'simple' | 'average' | 'sca'
const onSimpleSheet = (m: Measure) => m !== 'sca'

interface Person {
  key: string
  name: string
  values: (number | null)[]
}

interface BowlResult {
  index: number
  bowl: Bowl
  people: { name: string; value: number }[]
  mean: number | null
  min: number | null
  max: number | null
  spread: number | null
  /** On the simple sheet, the table's mean of the other simple measure: average when ranking by Overall, and back. */
  other: number | null
  attrs: Record<string, number | null>
  notes: { note: string; count: number }[]
  comments: { name: string; text: string }[]
}

function mean(values: number[]): number | null {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null
}

function stdev(values: number[]): number | null {
  const m = mean(values)
  if (m === null || values.length < 2) return null
  return Math.sqrt(values.reduce((acc, v) => acc + (v - m) ** 2, 0) / values.length)
}

function analyse(rows: SheetRow[], measure: Measure) {
  const bowls = rows[0]?.sheet.bowls ?? []
  const valueOf = (row: SheetRow, i: number) => {
    const score = row.sheet.scores[i]
    if (!score) return null
    return measure === 'simple' ? simpleScore(score) : measure === 'average' ? simpleAverage(score) : scaScore(score)
  }
  const otherOf = (row: SheetRow, i: number) => {
    const score = row.sheet.scores[i]
    if (!score) return null
    return measure === 'simple' ? simpleAverage(score) : measure === 'average' ? simpleScore(score) : null
  }

  const people: Person[] = rows
    .map((row) => ({ key: row.user_id, name: row.name, values: bowls.map((_, i) => valueOf(row, i)) }))
    .sort((a, b) => a.name.localeCompare(b.name))

  const results: BowlResult[] = bowls.map((bowl, i) => {
    const scored = rows
      .map((row) => ({ name: row.name, value: valueOf(row, i) }))
      .filter((p): p is { name: string; value: number } => p.value !== null)
    const values = scored.map((p) => p.value)

    const attrs: Record<string, number | null> = {}
    const list = onSimpleSheet(measure) ? SIMPLE_ATTRS : SCA_ATTRS
    list.forEach((attr) => {
      const vals = rows
        .map((row) => {
          const score = row.sheet.scores[i]
          const v = onSimpleSheet(measure)
            ? (score?.simple as Record<string, number | undefined>)?.[attr.id]
            : (score?.sca as Record<string, number | undefined>)?.[attr.id]
          return typeof v === 'number' ? v : null
        })
        .filter((v): v is number => v !== null)
      attrs[attr.id] = mean(vals)
    })

    const counts = new Map<string, number>()
    rows.forEach((row) => row.sheet.scores[i]?.notes?.forEach((n) => counts.set(n, (counts.get(n) ?? 0) + 1)))
    const notes = [...counts.entries()]
      .map(([note, count]) => ({ note, count }))
      .sort((a, b) => b.count - a.count || a.note.localeCompare(b.note))

    const comments = rows
      .map((row) => ({ name: row.name, text: (row.sheet.scores[i]?.comment ?? '').trim() }))
      .filter((c) => c.text)

    return {
      index: i,
      bowl,
      people: scored,
      mean: mean(values),
      min: values.length ? Math.min(...values) : null,
      max: values.length ? Math.max(...values) : null,
      spread: stdev(values),
      other: mean(rows.map((row) => otherOf(row, i)).filter((v): v is number => v !== null)),
      attrs,
      notes,
      comments,
    }
  })

  return { bowls, people, results }
}

export function CuppingResults() {
  const works = useWorksHere()
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const [rows, setRows] = useState<SheetRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [readAt, setReadAt] = useState<Date | null>(null)
  const [tableState, setTableState] = useState<{ code: string; state: TableState | null } | null>(null)
  const [revealFailed, setRevealFailed] = useState(false)
  const [measureChosen, setMeasureChosen] = useState<Measure | null>(null)

  useEffect(() => {
    if (works !== true) return
    let active = true
    const read = () =>
      listSheets().then(
        (list) => {
          if (!active) return
          setRows(list)
          setError(null)
          setReadAt(new Date())
        },
        (e: unknown) => {
          if (active) setError(e instanceof Error ? e.message : 'Could not read the sheets.')
        },
      )
    void read()
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') void read()
    }, POLL_MS)
    return () => {
      active = false
      window.clearInterval(id)
    }
  }, [works])

  // The tables that have sheets, newest first, and which one is on screen:
  // the one asked for in the address, else this phone's, else the newest.
  const codes = useMemo(() => [...new Set((rows ?? []).map((r) => r.table_code))], [rows])
  const own = loadTable(user?.id ?? null)?.code ?? null
  const asked = params.get('code')
  const code = asked && codes.includes(asked) ? asked : own && codes.includes(own) ? own : (codes[0] ?? asked ?? own)
  const sheets = useMemo(() => (rows ?? []).filter((r) => r.table_code === code), [rows, code])

  const hasSimple = sheets.some((r) => r.sheet.scores.some((s) => bowlProgress(s, 'simple') !== 'none'))
  const hasSca = sheets.some((r) => r.sheet.scores.some((s) => scaScore(s) !== null))
  const measure: Measure = measureChosen ?? (hasSimple || !hasSca ? 'simple' : 'sca')
  const { people, results } = useMemo(() => analyse(sheets, measure), [sheets, measure])
  const state = tableState && tableState.code === code ? tableState.state : null
  const isRevealed = state?.revealed === true
  const isHost = !!state && !!user && state.host === user.id

  useEffect(() => {
    if (works !== true || !code) return
    let active = true
    const read = () =>
      readTableState(code).then(
        (next) => {
          if (active) setTableState({ code, state: next })
        },
        () => {},
      )
    void read()
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') void read()
    }, REVEAL_POLL_MS)
    return () => {
      active = false
      window.clearInterval(id)
    }
  }, [works, code])

  const toggleReveal = async () => {
    if (!code || !state) return
    setRevealFailed(false)
    try {
      const on = !isRevealed
      if (await revealTable(code, on)) setTableState({ code, state: { ...state, revealed: on } })
      else setRevealFailed(true)
    } catch {
      setRevealFailed(true)
    }
  }

  if (works === false) return <Navigate to="/" replace />

  const ranked = [...results].sort((a, b) => (b.mean ?? -Infinity) - (a.mean ?? -Infinity) || a.index - b.index)
  const domain: [number, number] =
    onSimpleSheet(measure)
      ? [1, 5]
      : [
          Math.min(70, Math.floor(Math.min(...results.map((r) => r.min ?? 80)) - 1)),
          Math.max(90, Math.ceil(Math.max(...results.map((r) => r.max ?? 80)) + 1)),
        ]
  const fmt = (v: number | null) => (v === null ? '–' : onSimpleSheet(measure) ? v.toFixed(1) : v.toFixed(2))
  const nameOf = (r: { index: number; bowl: Bowl }) => (isRevealed ? r.bowl.name : `Bowl ${LETTERS[r.index]}`)

  return (
    <div className="mx-auto w-full max-w-[1280px] px-5 pb-[calc(var(--safe-bar-b)+6rem)] sm:px-8">
      <header className="safe-bar-t flex flex-wrap items-center gap-x-6 gap-y-3 pb-6 pt-6">
        <Link
          to="/cupping"
          aria-label="Back to the table"
          className="press -ml-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface text-ink shadow-xs"
        >
          <IconBack className="h-5 w-5" />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-title leading-tight tracking-tight text-ink sm:text-screen">Cupping results</h1>
          <p className="mt-0.5 text-caption text-muted">
            {code ? `Table ${code} · ` : ''}
            {sheets.length} {sheets.length === 1 ? 'sheet' : 'sheets'}
            {readAt && <> · live, read {formatTimeOfDay(readAt.toISOString())}</>}
          </p>
        </div>
        {sheets.length > 0 && isHost && (
          <button
            type="button"
            onClick={() => void toggleReveal()}
            className={`press min-h-11 rounded-sm border px-5 text-body font-semibold ${
              isRevealed
                ? 'border-hairline bg-surface text-ink shadow-xs'
                : 'border-transparent bg-accent-fill text-on-accent shadow-sm'
            }`}
          >
            {isRevealed ? 'Hide the coffees' : 'Reveal the coffees'}
          </button>
        )}
        {sheets.length > 0 && !isHost && !isRevealed && (
          <p className="text-caption text-muted">Blind until whoever set the table reveals it</p>
        )}
        {revealFailed && (
          <div className="w-full">
            <ErrorNote>Could not reach the server to reveal. Try again.</ErrorNote>
          </div>
        )}
      </header>

      {(codes.length > 1 || hasSimple) && (
        <div className="mb-6 flex flex-wrap items-center gap-x-6 gap-y-3">
          {codes.length > 1 && (
            <div className="flex flex-wrap items-center gap-2">
              <Label>Table</Label>
              {codes.slice(0, 6).map((c) => (
                <Chip key={c} size="sm" choice selected={c === code} onClick={() => setParams({ code: c }, { replace: true })}>
                  {c}
                </Chip>
              ))}
            </div>
          )}
          {hasSimple && (
            <div className="flex flex-wrap items-center gap-2">
              <Label>Rank by</Label>
              <Chip size="sm" choice selected={measure === 'simple'} onClick={() => setMeasureChosen('simple')}>
                Overall, 1–5
              </Chip>
              <Chip size="sm" choice selected={measure === 'average'} onClick={() => setMeasureChosen('average')}>
                Average of all six
              </Chip>
              {hasSca && (
                <Chip size="sm" choice selected={measure === 'sca'} onClick={() => setMeasureChosen('sca')}>
                  SCA, of 100
                </Chip>
              )}
            </div>
          )}
        </div>
      )}

      {error && !rows && <ErrorNote>{error}</ErrorNote>}
      {!rows && !error && <div className="h-64 rounded-lg bg-surface shadow-sm" aria-busy="true" />}

      {rows && sheets.length === 0 && (
        <section className="rounded-lg bg-surface p-8 text-center shadow-sm">
          <p className="font-display text-title text-ink">No sheets yet</p>
          <p className="mt-2 text-small text-muted">
            They arrive here as people tap Send on the Cupping tab{code ? ` at table ${code}` : ''}.
          </p>
        </section>
      )}

      {sheets.length > 0 && (
        <div className="space-y-6">
          <Headlines ranked={ranked} nameOf={nameOf} fmt={fmt} />

          <section aria-label="Ranking" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {ranked.map((r, rank) => (
              <article key={r.index} className="flex flex-col rounded-lg bg-surface p-5 shadow-sm">
                <div className="flex items-start gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-raised font-display text-title font-semibold text-ink">
                    {LETTERS[r.index]}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-caption text-muted">{r.mean === null ? 'Not scored' : `#${rank + 1}`}</div>
                    <div className="truncate text-body font-semibold text-ink" title={nameOf(r)}>
                      {nameOf(r)}
                    </div>
                    {isRevealed && (r.bowl.origin || r.bowl.process) && (
                      <div className="truncate text-caption text-muted">
                        {[r.bowl.origin, r.bowl.process].filter(Boolean).join(' · ')}
                      </div>
                    )}
                  </div>
                </div>
                <div className="mt-4 flex items-baseline gap-2">
                  <span className="tnum font-display text-hero font-semibold leading-none tracking-tight text-ink">
                    {fmt(r.mean)}
                  </span>
                  <span className="text-caption text-muted">
                    {onSimpleSheet(measure) ? 'of 5' : 'of 100'} · {r.people.length} {r.people.length === 1 ? 'score' : 'scores'}
                  </span>
                </div>
                {r.other !== null && (
                  <div className="tnum mt-1 text-small text-muted">
                    {measure === 'simple' ? 'Average of all six' : 'Overall'} {fmt(r.other)}
                  </div>
                )}
                <DotStrip people={r.people} mean={r.mean} domain={domain} fmt={fmt} />
                {r.notes.length > 0 && (
                  <div className="mt-4 flex flex-wrap gap-1.5">
                    {r.notes.slice(0, 5).map(({ note, count }) => (
                      <span key={note} className={NOTE_CHIP_CLASS_SM} style={noteChipColours(note, false)}>
                        {note}
                        {count > 1 && <span className="tnum"> ×{count}</span>}
                      </span>
                    ))}
                  </div>
                )}
              </article>
            ))}
          </section>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <AttrTable results={results} measure={measure} nameOf={nameOf} />
            <PeopleTable people={people} results={results} fmt={fmt} />
          </div>

          <Comments results={results} nameOf={nameOf} />
        </div>
      )}
    </div>
  )
}

/** The three lines worth starting the conversation with. */
function Headlines({
  ranked,
  nameOf,
  fmt,
}: {
  ranked: BowlResult[]
  nameOf: (r: BowlResult) => string
  fmt: (v: number | null) => string
}) {
  const scored = ranked.filter((r) => r.mean !== null)
  const spread = scored.filter((r) => r.spread !== null)
  const agreed = [...spread].sort((a, b) => (a.spread ?? 0) - (b.spread ?? 0))[0]
  const divided = [...spread].sort((a, b) => (b.spread ?? 0) - (a.spread ?? 0))[0]
  const top = scored[0]
  if (!top) return null
  const items = [
    { label: 'The table’s favourite', value: nameOf(top), detail: `${fmt(top.mean)} across the table` },
    agreed && { label: 'Most agreed on', value: nameOf(agreed), detail: `scores from ${fmt(agreed.min)} to ${fmt(agreed.max)}` },
    divided && divided !== agreed && {
      label: 'Most divided',
      value: nameOf(divided),
      detail: `scores from ${fmt(divided.min)} to ${fmt(divided.max)}`,
    },
  ].filter(Boolean) as { label: string; value: string; detail: string }[]
  return (
    <section aria-label="Headlines" className="grid grid-cols-1 gap-4 sm:grid-cols-3">
      {items.map((item) => (
        <div key={item.label} className="rounded-lg bg-surface p-5 shadow-sm">
          <Label>{item.label}</Label>
          <div className="mt-2 truncate font-display text-title font-semibold text-ink" title={item.value}>
            {item.value}
          </div>
          <div className="tnum mt-0.5 text-caption text-muted">{item.detail}</div>
        </div>
      ))}
    </section>
  )
}

/**
 * Each person's score for a bowl as a dot on one line, with the average as a
 * tick: how far apart the table was says as much as where it landed. Dots on
 * the same score stack upwards rather than hide each other; the name is the
 * dot's hover.
 */
function DotStrip({
  people,
  mean: avg,
  domain,
  fmt,
}: {
  people: { name: string; value: number }[]
  mean: number | null
  domain: [number, number]
  fmt: (v: number | null) => string
}) {
  const [lo, hi] = domain
  const at = (v: number) => `${((v - lo) / (hi - lo)) * 100}%`
  const stacks = new Map<string, number>()
  const dots = people.map((p) => {
    const key = p.value.toFixed(2)
    const level = stacks.get(key) ?? 0
    stacks.set(key, level + 1)
    return { ...p, level: Math.min(level, 3) }
  })
  const ticks = hi - lo <= 4 ? [1, 2, 3, 4, 5] : [lo, Math.round((lo + hi) / 2), hi]
  return (
    <div className="mt-5">
      <div className="relative h-12">
        <div className="absolute inset-x-0 bottom-[7px] h-px bg-hairline" />
        {avg !== null && (
          <div
            className="absolute bottom-0 h-10 w-0.5 -translate-x-1/2 rounded-full bg-ink"
            style={{ left: at(avg) }}
            title={`Average ${fmt(avg)}`}
          />
        )}
        {dots.map((d, i) => (
          <span
            key={i}
            title={`${d.name}: ${fmt(d.value)}`}
            className="absolute h-2.5 w-2.5 -translate-x-1/2 rounded-full bg-accent ring-2 ring-surface"
            style={{ left: at(d.value), bottom: `${2 + d.level * 11}px` }}
          />
        ))}
      </div>
      <div className="tnum relative mt-1 h-4 text-micro text-faint">
        {ticks.map((t) => (
          <span key={t} className="absolute -translate-x-1/2" style={{ left: at(t) }}>
            {t}
          </span>
        ))}
      </div>
    </div>
  )
}

/** The average of each attribute for each bowl, deeper accent for more. */
function AttrTable({
  results,
  measure,
  nameOf,
}: {
  results: BowlResult[]
  measure: Measure
  nameOf: (r: BowlResult) => string
}) {
  const attrs = onSimpleSheet(measure) ? SIMPLE_ATTRS : SCA_ATTRS
  const [lo, hi] = onSimpleSheet(measure) ? [1, 5] : [6, 10]
  // Capped at 55% of the accent, where the ink still reads on the cell.
  const tint = (v: number) =>
    `color-mix(in oklab, var(--accent) ${Math.round(6 + ((v - lo) / (hi - lo)) * 49)}%, var(--surface))`
  return (
    <section className="min-w-0 rounded-lg bg-surface p-5 shadow-sm">
      <Label>{onSimpleSheet(measure) ? 'How much of each, the table’s average' : 'Attributes, the table’s average'}</Label>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full border-separate border-spacing-[2px] text-small">
          <thead>
            <tr>
              <th className="text-left font-normal" />
              {attrs.map((a) => (
                <th key={a.id} className="px-1 pb-1 text-center text-micro font-medium text-muted">
                  {a.label.replace(' / Aroma', '')}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {results.map((r) => (
              <tr key={r.index}>
                <th scope="row" className="max-w-[140px] truncate pr-2 text-left font-medium text-ink" title={nameOf(r)}>
                  <span className="font-display font-semibold">{LETTERS[r.index]}</span>
                  {nameOf(r).startsWith('Bowl ') ? '' : <span className="ml-1.5 font-normal text-muted">{nameOf(r)}</span>}
                </th>
                {attrs.map((a) => {
                  const v = r.attrs[a.id]
                  return (
                    <td
                      key={a.id}
                      title={`${nameOf(r)}, ${a.label}: ${v === null ? 'not scored' : v.toFixed(2)}`}
                      className="tnum h-10 min-w-12 rounded-[4px] text-center text-ink"
                      style={{ backgroundColor: v === null ? 'var(--raised)' : tint(v) }}
                    >
                      {v === null ? <span className="text-faint">–</span> : v.toFixed(onSimpleSheet(measure) ? 1 : 2)}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

/** Who gave what: each person's score for each bowl, their favourite marked. */
function PeopleTable({
  people,
  results,
  fmt,
}: {
  people: Person[]
  results: BowlResult[]
  fmt: (v: number | null) => string
}) {
  return (
    <section className="min-w-0 rounded-lg bg-surface p-5 shadow-sm">
      <Label>Who liked what</Label>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full border-separate border-spacing-[2px] text-small">
          <thead>
            <tr>
              <th className="text-left font-normal" />
              {results.map((r) => (
                <th key={r.index} className="pb-1 text-center font-display text-body font-semibold text-ink">
                  {LETTERS[r.index]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {people.map((p) => {
              const best = Math.max(...p.values.map((v) => v ?? -Infinity))
              return (
                <tr key={p.key}>
                  <th scope="row" className="max-w-[140px] truncate pr-3 text-left font-medium text-ink">
                    {p.name}
                  </th>
                  {p.values.map((v, i) => {
                    const fav = v !== null && v === best
                    return (
                      <td
                        key={i}
                        title={`${p.name}, bowl ${LETTERS[i]}: ${fmt(v)}${fav ? ' (their favourite)' : ''}`}
                        className={`tnum h-10 min-w-12 rounded-[4px] text-center ${
                          fav ? 'bg-accent-fill font-semibold text-on-accent' : 'text-ink'
                        }`}
                      >
                        {v === null ? <span className="text-faint">–</span> : fmt(v)}
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-caption text-muted">Filled: each person’s favourite.</p>
    </section>
  )
}

function Comments({ results, nameOf }: { results: BowlResult[]; nameOf: (r: BowlResult) => string }) {
  const withComments = results.filter((r) => r.comments.length > 0)
  if (withComments.length === 0) return null
  return (
    <section className="min-w-0 rounded-lg bg-surface p-5 shadow-sm">
      <Label>What people wrote</Label>
      <div className="mt-4 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {withComments.map((r) => (
          <div key={r.index}>
            <div className="text-body font-semibold text-ink">
              <span className="font-display">{LETTERS[r.index]}</span>
              {!nameOf(r).startsWith('Bowl ') && <span className="ml-1.5 font-normal text-muted">{nameOf(r)}</span>}
            </div>
            <ul className="mt-2 space-y-2">
              {r.comments.map((c, i) => (
                <li key={i} className="text-small text-ink">
                  “{c.text}” <span className="text-caption text-muted">– {c.name}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  )
}
