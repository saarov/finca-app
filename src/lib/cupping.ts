import { useEffect, useRef } from 'react'
import { supabase } from './supabase'
import type { WorkCoffee } from './work'

/**
 * Cupping, in Work mode: a table of coffees cupped blind, together. Built for
 * a workshop at the café on 2026-11-29 and meant to go after it; the owner
 * kept it the next day. The feature is this file, `routes/Cupping.tsx`, the
 * results screen (`routes/CuppingResults.tsx`), two routes in App.tsx, one
 * tab in BottomNav.tsx and the Cupping block of schema.sql.
 *
 * ## One table, several phones
 *
 * Everyone scores on their own phone, and the scoring needs nothing from the
 * server; only a sheet someone chooses to send leaves it (below). It was
 * built that way so it could be had on the day without a schema change, and
 * it stays that way because a cupping should not stall on café Wi-Fi. What has to agree across
 * phones is which coffee is in which bowl, since the bowls are cupped blind
 * as A, B, C. Whoever sets the table chooses the coffees from the Work
 * lineup, the phone shuffles them into letters, and the order is said as a
 * short code the others type in. The code is each coffee's place in the
 * lineup sorted by id (so the Admin's reordering of the bar does not move
 * it), plus one character of check that also counts the lineup, so a typo,
 * or a phone whose lineup is out of step, is refused rather than quietly
 * giving somebody the wrong coffees at the reveal.
 *
 * ## Two sheets
 *
 * Each person picks theirs, and can change mid-table without losing either:
 * a simple one (six things, 1 to 5) for whoever is new to it, and the SCA's
 * classic form (seven attributes 6 to 10 in quarters, three five-cup boxes,
 * defects off the top, out of 100) for whoever is not. Both are kept for
 * every bowl, so switching is only a change of view.
 *
 * ## Sending a sheet
 *
 * Added the same day as the table, for the results screen (routes/CuppingResults.tsx):
 * "Send my sheet" puts this phone's scores, under a first name typed here,
 * into `cupping_sheets` (the Cupping block of schema.sql), one row per person
 * per table code, and from then on every change is sent again a moment
 * later. Nothing is sent until someone asks; a sheet never sent is still only
 * on the phone.
 *
 * ## Kept on the phone, as its account's
 *
 * In localStorage under `cupping:table`, marked with the account, and
 * ignored by any other account that signs in on the same phone, the same
 * rule as `brew:session`. A reload or a locked phone keeps the scores and the
 * clock (which is wall-clock, like the brew timer's). Clearing the table is
 * the only way it goes.
 */

export const MAX_BOWLS = 8
export const MIN_BOWLS = 2
export const LETTERS = 'ABCDEFGH'

/** No 0/O, 1/I: the code is read off one phone and typed into another. */
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'

export type CuppingForm = 'simple' | 'sca'

/**
 * The simple sheet scores how much of each thing someone notices, not how
 * good it is, and every hint says what 1 and 5 are. Overall is the one place
 * for liking it. Reworded on 2026-12-09, before a team cupping for staff new
 * to tasting: the first hints mixed the two ("How good it feels in the mouth"
 * beside "Sugar, fruit, caramel, honey"), and someone unsure of their palate
 * scores "good" as a 4 for everything, where "how much" has no wrong answer
 * and is what tells the bowls apart.
 */
export const SIMPLE_ATTRS = [
  { id: 'aroma', label: 'Aroma', hint: 'How much it smells: 1 hardly, 5 fills your nose' },
  { id: 'acidity', label: 'Acidity', hint: 'How bright and juicy: 1 flat, 5 mouth-watering' },
  { id: 'sweetness', label: 'Sweetness', hint: 'How sweet: 1 not at all, 5 like fruit or caramel' },
  { id: 'body', label: 'Body', hint: 'How heavy in the mouth: 1 like tea, 5 like whole milk' },
  { id: 'aftertaste', label: 'Aftertaste', hint: 'How long it stays: 1 gone at once, 5 still there' },
  { id: 'overall', label: 'Overall', hint: 'How much you like it: 1 not for me, 5 put it on the bar' },
] as const
export type SimpleAttr = (typeof SIMPLE_ATTRS)[number]['id']

export const SCA_ATTRS = [
  { id: 'fragrance', label: 'Fragrance / Aroma' },
  { id: 'flavor', label: 'Flavour' },
  { id: 'aftertaste', label: 'Aftertaste' },
  { id: 'acidity', label: 'Acidity' },
  { id: 'body', label: 'Body' },
  { id: 'balance', label: 'Balance' },
  { id: 'overall', label: 'Overall' },
] as const
export type ScaAttr = (typeof SCA_ATTRS)[number]['id']

/** Five cups each, two points a cup. */
export const SCA_CUPS = [
  { id: 'uniformity', label: 'Uniformity' },
  { id: 'clean', label: 'Clean cup' },
  { id: 'sweetness', label: 'Sweetness' },
] as const
export type ScaCups = (typeof SCA_CUPS)[number]['id']
export const CUPS_PER_BOWL = 5

/** The words on the SCA form's scale, for the figure beside each slider. */
export function scaBand(value: number): string {
  if (value >= 9) return 'Outstanding'
  if (value >= 8) return 'Excellent'
  if (value >= 7) return 'Very good'
  return 'Good'
}

export interface BowlScore {
  simple: Partial<Record<SimpleAttr, number>>
  sca: Partial<Record<ScaAttr, number>>
  /** Per box, which of the five cups passed. All pass until a cup is unticked. */
  cups: Record<ScaCups, boolean[]>
  /** Cups with a defect, and how bad: a taint is 2 a cup, a fault 4. */
  defects: { cups: number; intensity: 2 | 4 }
  notes: string[]
  comment: string
}

export interface Bowl {
  coffeeId: string
  name: string
  origin: string | null
  process: string | null
}

export interface CuppingTable {
  user: string
  code: string
  /** In letter order: bowls[0] is A. */
  bowls: Bowl[]
  scores: BowlScore[]
  form: CuppingForm
  /**
   * Whether the coffees are named. Only the host changes it; every other
   * phone takes it from the table's row on the server (`useSharedReveal`).
   */
  revealed: boolean
  /**
   * Whether this phone set the table and the server agreed it is the host
   * (`openTable`). Absent on a table from before hosts, which is then a
   * joined one: it reveals when a host does, and never by itself.
   */
  host?: boolean
  /** When the water went in, or null before. */
  startedAt: number | null
  /** The bowl's water, for the dose line. */
  bowlMl: number
  /** The first name the sheet was sent under; absent until it is sent. */
  sentAs?: string | null
}

export function emptyScore(): BowlScore {
  const all = () => Array.from({ length: CUPS_PER_BOWL }, () => true)
  return {
    simple: {},
    sca: {},
    cups: { uniformity: all(), clean: all(), sweetness: all() },
    defects: { cups: 0, intensity: 2 },
    notes: [],
    comment: '',
  }
}

/* -------------------------------------------------------------------------- */
/* The code                                                                    */
/* -------------------------------------------------------------------------- */

function sortedLineup(lineup: WorkCoffee[]): WorkCoffee[] {
  return [...lineup].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}

function checkChar(indices: number[], lineupSize: number): string {
  const sum = indices.reduce((acc, index, k) => acc + (k + 1) * (index + 1), lineupSize * 7)
  return ALPHABET[sum % ALPHABET.length]
}

function bowlOf(coffee: WorkCoffee): Bowl {
  return { coffeeId: coffee.id, name: coffee.name, origin: coffee.origin, process: coffee.process }
}

/** Shuffles the chosen coffees into bowls and says them as a code. */
export function setTable(chosen: WorkCoffee[], lineup: WorkCoffee[]): { code: string; bowls: Bowl[] } | null {
  const sorted = sortedLineup(lineup)
  if (sorted.length > ALPHABET.length) return null
  const shuffled = [...chosen]
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
  }
  const indices = shuffled.map((coffee) => sorted.findIndex((c) => c.id === coffee.id))
  if (indices.some((i) => i < 0)) return null
  const code = indices.map((i) => ALPHABET[i]).join('') + checkChar(indices, sorted.length)
  return { code, bowls: shuffled.map(bowlOf) }
}

export function normaliseCode(text: string): string {
  return text.toUpperCase().replace(/[^0-9A-Z]/g, '')
}

/** The bowls a code stands for on this phone's lineup, or null if it does not fit. */
export function readCode(text: string, lineup: WorkCoffee[]): { code: string; bowls: Bowl[] } | null {
  const code = normaliseCode(text)
  if (code.length < MIN_BOWLS + 1 || code.length > MAX_BOWLS + 1) return null
  const sorted = sortedLineup(lineup)
  const indices = [...code.slice(0, -1)].map((ch) => ALPHABET.indexOf(ch))
  if (indices.some((i) => i < 0 || i >= sorted.length)) return null
  if (new Set(indices).size !== indices.length) return null
  if (checkChar(indices, sorted.length) !== code.slice(-1)) return null
  return { code, bowls: indices.map((i) => bowlOf(sorted[i])) }
}

/* -------------------------------------------------------------------------- */
/* Totals                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * The simple sheet's score for a bowl: its Overall, or null until Overall is
 * given. The other five say how much of each thing someone noticed, not how
 * good it was (see SIMPLE_ATTRS), so they are the bowl's profile and stay out
 * of its score. Until 2026-12-09 this was the average of all six, which once
 * the five meant "how much" ranked a loud coffee above a quiet one that was
 * liked more.
 */
export function simpleScore(score: BowlScore): number | null {
  const overall = score.simple.overall
  return typeof overall === 'number' ? overall : null
}

/**
 * The average of whatever has been scored on the simple sheet, Overall
 * included: how the bowl was scored before Overall alone, kept beside it at
 * the owner's asking so both can be shown and talked about. It leans towards
 * the more intense coffee, which is what makes the two worth comparing.
 */
export function simpleAverage(score: BowlScore): number | null {
  const values = Object.values(score.simple).filter((v): v is number => typeof v === 'number')
  if (values.length === 0) return null
  return values.reduce((a, b) => a + b, 0) / values.length
}

/** The SCA total once all seven attributes have a score; null until then. */
export function scaScore(score: BowlScore): number | null {
  const values = SCA_ATTRS.map((attr) => score.sca[attr.id])
  if (values.some((v) => typeof v !== 'number')) return null
  const attrs = (values as number[]).reduce((a, b) => a + b, 0)
  const cups = SCA_CUPS.reduce((acc, box) => acc + score.cups[box.id].filter(Boolean).length * 2, 0)
  return attrs + cups - score.defects.cups * score.defects.intensity
}

export function scaScored(score: BowlScore): number {
  return SCA_ATTRS.filter((attr) => typeof score.sca[attr.id] === 'number').length
}

/**
 * How far a bowl is on the sheet in use: untouched, started, or every
 * attribute scored. The bowl's dot shows it, yellow and then green, so
 * someone moving between bowls can see which one they left half done. On the
 * SCA form the cup boxes and defects count as done from the start (every cup
 * passes until unticked), so it is the seven attributes that decide.
 */
export type BowlProgress = 'none' | 'started' | 'done'

export function bowlProgress(score: BowlScore, form: CuppingForm): BowlProgress {
  const attrs = form === 'simple' ? SIMPLE_ATTRS : SCA_ATTRS
  const values: Partial<Record<string, number>> = form === 'simple' ? score.simple : score.sca
  const scored = attrs.filter((attr) => typeof values[attr.id] === 'number').length
  return scored === 0 ? 'none' : scored === attrs.length ? 'done' : 'started'
}

/* -------------------------------------------------------------------------- */
/* The clock                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * The SCA's protocol as it goes at a table: the crust is broken at about four
 * minutes, the tasting starts as the cups come down to about 70 °C (eight to
 * ten minutes in), and sweetness, uniformity and clean cup are judged last,
 * as they near room temperature. The times past the break are the usual
 * ones, not the standard's: it sets temperatures, and the room sets the time.
 */
export const CUPPING_STEPS = [
  { at: 0, title: 'Smell the crust', say: 'Water on every bowl, to the brim. Lean in as the crust forms: wet aroma.' },
  { at: 240, title: 'Break the crust', say: 'Three pushes with the spoon, nose right over the bowl. Rinse the spoon between bowls.' },
  { at: 330, title: 'Skim', say: 'Lift the foam and the floating grounds off with two spoons.' },
  { at: 480, title: 'Taste it hot', say: 'Slurp hard. Flavour and aftertaste are clearest now.' },
  { at: 720, title: 'Taste it warm', say: 'Acidity, body and balance, as it cools.' },
  { at: 1020, title: 'Taste it cool', say: 'Sweetness, uniformity and clean cup. Then settle on overall.' },
] as const

export function stepAt(elapsedS: number): number {
  let index = 0
  CUPPING_STEPS.forEach((step, i) => {
    if (elapsedS >= step.at) index = i
  })
  return index
}

/** The SCA's ratio: 8.25 g to 150 ml. */
export function doseFor(ml: number): number {
  return Math.round((ml * 8.25) / 150 * 10) / 10
}

/* -------------------------------------------------------------------------- */
/* Storage                                                                     */
/* -------------------------------------------------------------------------- */

const KEY = 'cupping:table'

export function loadTable(user: string | null): CuppingTable | null {
  if (!user) return null
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const table = JSON.parse(raw) as CuppingTable
    if (table.user !== user || !Array.isArray(table.bowls) || table.bowls.length !== table.scores?.length) return null
    return table
  } catch {
    return null
  }
}

export function saveTable(table: CuppingTable | null): void {
  try {
    if (table) localStorage.setItem(KEY, JSON.stringify(table))
    else localStorage.removeItem(KEY)
  } catch {
    // Private mode: the table lasts as long as the screen does.
  }
}

/* -------------------------------------------------------------------------- */
/* Sending, and reading what was sent                                          */
/* -------------------------------------------------------------------------- */

/** What goes in `cupping_sheets.sheet`: enough to read the sheet on its own. */
export interface SentSheet {
  v: 1
  form: CuppingForm
  bowls: Bowl[]
  scores: BowlScore[]
}

export interface SheetRow {
  table_code: string
  user_id: string
  name: string
  sheet: SentSheet
  updated_at: string
}

export async function sendSheet(table: CuppingTable, name: string): Promise<void> {
  const sheet: SentSheet = { v: 1, form: table.form, bowls: table.bowls, scores: table.scores }
  const { error } = await supabase
    .from('cupping_sheets')
    .upsert({ table_code: table.code, user_id: table.user, name: name.trim().slice(0, 40), sheet }, { onConflict: 'table_code,user_id' })
  if (error) throw error
}

/** Every sheet sent, newest first; the table is small and short-lived. */
export async function listSheets(): Promise<SheetRow[]> {
  const { data, error } = await supabase
    .from('cupping_sheets')
    .select('table_code, user_id, name, sheet, updated_at')
    .order('updated_at', { ascending: false })
    .limit(500)
  if (error) throw error
  return ((data ?? []) as SheetRow[]).filter(
    (row) => row.sheet?.v === 1 && Array.isArray(row.sheet.bowls) && row.sheet.bowls.length === row.sheet.scores?.length,
  )
}

/* -------------------------------------------------------------------------- */
/* The host, and the reveal                                                    */
/* -------------------------------------------------------------------------- */

/*
 * Whoever sets a table is its host, and only the host reveals the coffees,
 * for everyone at once (the second Cupping block of schema.sql). Until
 * 2026-12-09 the reveal was each phone's own button, and a joined phone could
 * see the bowls before scoring them. The server is the judge rather than the
 * phone, since a phone can be told anything: `reveal_cupping_table` checks
 * the host on every call.
 *
 * The other phones learn of a reveal by reading the table's row every few
 * seconds while the table is on screen, as the results screen reads the
 * sheets. Realtime would be quicker, but a reveal is a moment the host
 * announces out loud anyway, and five seconds is nothing beside it.
 */

export interface TableState {
  revealed: boolean
  host: string
}

export const REVEAL_POLL_MS = 5000

/** Registers this phone as the table's host. False when someone else set the same table first. */
export async function openTable(code: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('open_cupping_table', { p_code: code })
  if (error) throw error
  return data === true
}

/** The host's reveal, or hide. False if the server did not take it from this account. */
export async function revealTable(code: string, on: boolean): Promise<boolean> {
  const { data, error } = await supabase.rpc('reveal_cupping_table', { p_code: code, p_on: on })
  if (error) throw error
  return data === true
}

/**
 * The table's row, or null when there is none, however long ago it was set.
 *
 * Until 2026-12-22 a row more than twelve hours old was read as none, in case
 * it was an earlier table with the same code. That put a finished cupping back
 * to blind the next day, and took the Reveal button off the results screen
 * with it, while the server went on saying revealed. The guard was not needed:
 * setting a code again goes through `open_cupping_table`, which starts an old
 * row blind before anyone can be given the code. The twelve hours still decide
 * there who may take a code over.
 */
export async function readTableState(code: string): Promise<TableState | null> {
  const { data, error } = await supabase
    .from('cupping_tables')
    .select('revealed, host')
    .eq('table_code', code)
    .maybeSingle()
  if (error) throw error
  if (!data) return null
  return { revealed: data.revealed === true, host: data.host as string }
}

/**
 * Keeps a table's `revealed` in step with the server while it is on screen,
 * for a joined phone and the host's alike (the host may have revealed from
 * the results screen). A failed read changes nothing: the table stays as it
 * was, blind or not, until a read gets through.
 */
export function useSharedReveal(table: CuppingTable, onChange: (table: CuppingTable) => void): void {
  const latest = useRef({ table, onChange })
  latest.current = { table, onChange }
  useEffect(() => {
    let active = true
    const read = () =>
      readTableState(table.code).then(
        (state) => {
          const { table: now, onChange: change } = latest.current
          const revealed = state?.revealed ?? false
          if (active && now.code === table.code && now.revealed !== revealed) change({ ...now, revealed })
        },
        () => {},
      )
    void read()
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') void read()
    }, REVEAL_POLL_MS)
    const onVisible = () => {
      if (document.visibilityState === 'visible') void read()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      active = false
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [table.code])
}

const NAME_KEY = 'cupping:name'

/** The first name last sent under, for this account. */
export function loadName(user: string | null): string {
  try {
    const saved = JSON.parse(localStorage.getItem(NAME_KEY) ?? 'null') as { user?: string; name?: string } | null
    return saved && saved.user === user && typeof saved.name === 'string' ? saved.name : ''
  } catch {
    return ''
  }
}

export function saveName(user: string, name: string): void {
  try {
    localStorage.setItem(NAME_KEY, JSON.stringify({ user, name }))
  } catch {
    // Private mode: it is asked again next table.
  }
}
