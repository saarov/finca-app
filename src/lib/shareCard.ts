import type { BrewWithBag } from './types'
import { formatBrewRatio, formatBrewTime, methodLabel, recipeWaterG } from './methods'
import { formatClock, formatDate, round } from './format'
import { noteHue } from './tastingNotes'

/**
 * A brew, drawn as a picture somebody can post.
 *
 * ## Why a canvas and not the DOM
 *
 * The obvious way to make a picture of a card is to build the card in HTML and
 * hand it to html2canvas. It was not chosen, and the reason is the photographs:
 * they arrive as hour-signed Supabase URLs on another origin, and a DOM-to-image
 * library either taints the canvas on them or silently drops them, depending on
 * which of its several fetch paths it took. Drawing here means the one thing
 * that can go wrong — a cross-origin image — is a single `img.crossOrigin` we
 * control, and everything else is arithmetic. It also means no dependency, no
 * second layout engine to keep in step with the real one, and a file that works
 * the same in a background tab as in the foreground.
 *
 * The cost is that every measurement in here is written out rather than
 * inferred, which is what most of the length below is.
 *
 * ## Why the colours are written down instead of read from the theme
 *
 * `theme.css` is the app's palette and it moves with the phone's appearance
 * setting. A share image must not. The picture in somebody's camera roll is a
 * fixed object: rendering it in the dark palette because the phone happened to
 * be in dark mode that evening would mean two people brewing the same coffee
 * post two different-looking things, and the same person's grid would change
 * colour halfway down. So the palette is stated here.
 *
 * That makes this the second copy of some values in `theme.css`, and a second
 * copy is a thing that drifts. `scripts/check-share.mjs` reads the tokens out
 * of the running app and fails if any of them has moved, which is the same
 * arrangement `check-round29.mjs` already uses for the chip contrasts.
 */

/* ------------------------------------------------------------------ palette */

/** The light theme, as of `theme.css`. Checked, not trusted. */
const PAPER = {
  surface: '#fffdf9',
  ink: '#1a1714',
  muted: '#6b6259',
  faint: '#857c72',
  hairline: '#ddd5c9',
  accent: '#ac4d21',
  seg: '#e8e0d3',
  segEmpty: '#f0eae0',
}

/**
 * Ink for a picture whose ground is a photograph or an unknown story.
 *
 * Not the dark theme. The dark theme is a palette for a *page*, tuned to sit on
 * `#120d0a` with a known contrast; here the ground is a photograph nobody has
 * seen yet, or whatever somebody's story happens to be. Bone at full strength
 * with the accent lifted is the only thing that holds across all of it.
 */
const BONE = {
  ink: '#fdfbf7',
  muted: 'rgba(253,251,247,0.86)',
  faint: 'rgba(253,251,247,0.66)',
  hairline: 'rgba(253,251,247,0.32)',
  accent: '#e9a077',
  seg: 'rgba(253,251,247,0.34)',
  segEmpty: 'rgba(253,251,247,0.16)',
}

/** The sixteen note hues, both ways round. Chips knock their label out. */
const HUE_LIGHT: Record<string, string> = {
  plum: '#6b3b78', crimson: '#b2314a', rose: '#b45372', amber: '#aa601d',
  gold: '#8c6f18', lime: '#667b1e', leaf: '#3f7d4e', violet: '#6a58a8',
  cream: '#807250', caramel: '#9d6827', cocoa: '#6b4426', nut: '#8a6440',
  ember: '#a84f2a', moss: '#5d6b45', wine: '#8a3a55', slate: '#6b6259',
}
const HUE_DARK: Record<string, string> = {
  plum: '#c58fdf', crimson: '#ff7795', rose: '#fe93b3', amber: '#ff9b26',
  gold: '#efc937', lime: '#c2de47', leaf: '#6dcf87', violet: '#b8a3ff',
  cream: '#f0dda9', caramel: '#f3a94b', cocoa: '#d5975c', nut: '#dbab74',
  ember: '#ff8e59', moss: '#afc283', wine: '#fb84a4', slate: '#b8aea4',
}
const RAMP_LIGHT = ['#a8412c', '#b5652b', '#b08a2c', '#7e8f3a', '#4e8a4a']
const RAMP_DARK = ['#c4574a', '#ce7a3e', '#c9a046', '#97a94f', '#6fae68']

/** Exported for the check script, which compares them against `theme.css`. */
export const SHARE_PALETTE = { PAPER, HUE_LIGHT, HUE_DARK, RAMP_LIGHT, RAMP_DARK }

const DISPLAY =
  "ui-rounded, 'SF Pro Rounded', 'Hiragino Maru Gothic ProN', 'Varela Round', 'Nunito', system-ui, sans-serif"
const SANS =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, 'Helvetica Neue', sans-serif"

/* ------------------------------------------------------------------ variants */

export type ShareFormat = 'story' | 'card'
/**
 * What is behind the drawing.
 *
 * `light` and `dark` both mean "nothing" — they are the same picture inked two
 * ways, because a transparent PNG has no ground of its own and borrows whatever
 * story it is dropped onto. One of them is unreadable on any given background,
 * which is why there are two rather than one.
 */
export type ShareGround = 'brew' | 'bag' | 'light' | 'dark'

export interface ShareVariant {
  id: string
  format: ShareFormat
  ground: ShareGround
  /** What the picker calls it. */
  label: string
  /** Whether the result has transparency, so the picker can chequer behind it. */
  transparent: boolean
  /**
   * The chequer to preview it on: a sticker shown on the ground it is *not*
   * for looks like an empty square, which is the one thing a picker may not do.
   */
  preview: 'light' | 'dark' | 'none'
}

const SIZE: Record<ShareFormat, { w: number; h: number }> = {
  story: { w: 1080, h: 1920 },
  card: { w: 1080, h: 1350 },
}

/**
 * What this brew can be shared as, in the order the sheet offers them.
 *
 * Photographs first, because a picture of the actual coffee is the better post
 * and nobody scrolls past it to find the plain one. The two stickers come last
 * and always exist; the photo variants only appear when there is a photo.
 */
export function shareVariants(has: { brewPhoto: boolean; bagPhoto: boolean }): ShareVariant[] {
  const out: ShareVariant[] = []
  const add = (format: ShareFormat, ground: ShareGround, label: string) =>
    out.push({
      id: `${format}-${ground}`,
      format,
      ground,
      label,
      transparent: ground === 'light' || ground === 'dark',
      preview: ground === 'light' ? 'light' : ground === 'dark' ? 'dark' : 'none',
    })

  if (has.brewPhoto) add('story', 'brew', 'Brew photo')
  if (has.bagPhoto) add('story', 'bag', 'Bag photo')
  add('story', 'light', 'Light story')
  add('story', 'dark', 'Dark story')

  add('card', 'light', 'No background')
  if (has.brewPhoto) add('card', 'brew', 'Brew photo')
  if (has.bagPhoto) add('card', 'bag', 'Bag photo')
  return out
}

/* -------------------------------------------------------------- drawing bits */

type Ctx = CanvasRenderingContext2D

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  roundRectPath(ctx, x, y, w, h, r)
}

/** The same shape, appended to whatever path is already open. */
function roundRectPath(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

/**
 * Text, with optional tracking.
 *
 * `ctx.letterSpacing` is recent enough that it cannot simply be used — it
 * landed in Safari 17.4, and this app is opened on phones older than that. When
 * it is missing the string is drawn a character at a time, which is slower and
 * exactly as correct; there are perhaps forty tracked characters in a picture,
 * so the cost does not matter.
 */
function text(
  ctx: Ctx,
  value: string,
  x: number,
  y: number,
  opts: { font: string; fill: string; align?: 'left' | 'right'; track?: number },
) {
  ctx.font = opts.font
  ctx.fillStyle = opts.fill
  ctx.textBaseline = 'alphabetic'
  const track = opts.track ?? 0

  if (track === 0) {
    ctx.textAlign = opts.align === 'right' ? 'right' : 'left'
    ctx.fillText(value, x, y)
    return
  }

  const tracker = ctx as Ctx & { letterSpacing?: string }
  if (typeof tracker.letterSpacing === 'string') {
    tracker.letterSpacing = `${track}px`
    ctx.textAlign = opts.align === 'right' ? 'right' : 'left'
    ctx.fillText(value, x, y)
    tracker.letterSpacing = '0px'
    return
  }

  const width = trackedWidth(ctx, value, track)
  let cursor = opts.align === 'right' ? x - width : x
  ctx.textAlign = 'left'
  for (const ch of value) {
    ctx.fillText(ch, cursor, y)
    cursor += ctx.measureText(ch).width + track
  }
}

function trackedWidth(ctx: Ctx, value: string, track: number): number {
  let w = 0
  for (const ch of value) w += ctx.measureText(ch).width + track
  return w - track
}

function widthOf(ctx: Ctx, value: string, font: string, track = 0): number {
  ctx.font = font
  return track ? trackedWidth(ctx, value, track) : ctx.measureText(value).width
}

/** Greedy wrap. Coffee names run to three or four words at most. */
function wrap(ctx: Ctx, value: string, font: string, maxWidth: number): string[] {
  ctx.font = font
  const words = value.split(/\s+/).filter(Boolean)
  if (words.length === 0) return ['']
  const lines: string[] = []
  let line = words[0]
  for (const word of words.slice(1)) {
    const candidate = `${line} ${word}`
    if (ctx.measureText(candidate).width <= maxWidth) line = candidate
    else {
      lines.push(line)
      line = word
    }
  }
  lines.push(line)
  return lines
}

/** `object-fit: cover`, which canvas has no shorthand for. */
function cover(ctx: Ctx, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight)
  const dw = img.naturalWidth * scale
  const dh = img.naturalHeight * scale
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh)
}

function gradient(ctx: Ctx, x: number, y: number, w: number, h: number, stops: [number, string][]) {
  const g = ctx.createLinearGradient(0, y, 0, y + h)
  for (const [at, colour] of stops) g.addColorStop(at, colour)
  ctx.fillStyle = g
  ctx.fillRect(x, y, w, h)
}

/**
 * The Finca mark, from `public/icon.svg`.
 *
 * Path2D takes SVG path data directly, so the glyph is the same outline the
 * app icon is cut from rather than a picture of it — no image to load, no
 * second file to keep in step, and it stays crisp at any size.
 */
const MARK_PATH =
  'M13.7 9.7L42.6 9.7L43 10.6L41.7 14.7L42.2 15.8L50.7 16.2L52.2 16.9L54.6 19.8L59 35.1L59 37.5L58.1 39.9L56.4 41.6L49.6 45.1L46.7 51.2L42.8 54.1L12.4 54.3L9.8 53.4L5.7 48.6L5 44.7L13.1 20L13.1 17.8L12.2 16L8.5 13.8L7.9 12.8L11.1 10.6L13.7 9.7Z M41.9 19.3L49.6 19.3L51.6 21.3L55.9 36.8L54.6 38.8L49 41.8L47.9 40.5L41.5 21.1L41.9 19.3Z'

function mark(ctx: Ctx, x: number, y: number, size: number, fill: string) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(size / 64, size / 64)
  // The same nesting `icon.svg` uses: centre, shrink to 70%, then nudge.
  ctx.translate(32, 32)
  ctx.scale(0.7, 0.7)
  ctx.translate(-32, -32)
  ctx.translate(5, -0.95)
  ctx.fillStyle = fill
  ctx.fill(new Path2D(MARK_PATH), 'evenodd')
  ctx.restore()
}

/** The dripper, the same two paths `IconBrew` draws. */
const DRIPPER_CONE =
  'M5.47 4.84Q4.9 3.9 6 3.9L18 3.9Q19.1 3.9 18.53 4.84L14.97 10.79Q14.3 11.9 13 11.9L11 11.9Q9.7 11.9 9.03 10.79Z'
const DRIPPER_CUP = 'M7.3 15.6L16.7 15.6L16.7 17.85Q16.7 20.1 13.1 20.1L10.9 20.1Q7.3 20.1 7.3 17.85Z'

function dripper(ctx: Ctx, x: number, y: number, size: number, stroke: string) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(size / 24, size / 24)
  ctx.strokeStyle = stroke
  ctx.lineWidth = 1.9
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.stroke(new Path2D(DRIPPER_CONE))
  ctx.stroke(new Path2D(DRIPPER_CUP))
  ctx.restore()
}

/* --------------------------------------------------------------- the content */

interface Facts {
  name: string
  under: string
  method: string
  date: string
  time: string
  target: string | null
  dose: string
  water: string
  ratio: string
  temp: string
  grind: string
  rating: number | null
  ratingOf: string
  notes: string[]
  stages: { label: string; at: number }[]
  stagesEnd: number
}

/**
 * Everything the picture says, pulled out of the row once.
 *
 * A brew with no bag has no coffee to headline, so the method takes the top
 * line and the line under it carries the date instead. That is a fifth of all
 * brews, not an edge case, and it is the reason `name` and `under` are computed
 * here rather than being read off the row at the point of drawing.
 */
function facts(brew: BrewWithBag): Facts {
  const coffee = brew.bag?.coffee ?? null
  const water = recipeWaterG(brew)
  // Stages the brew actually reached. A plan is three or four pours long and a
  // person can stop after the second, which leaves stages timed past the end of
  // the brew: the bar divides the elapsed time between them, so one that starts
  // after the clock stopped takes more than the whole width and the segments
  // run off the side of the card. Whatever was never poured is not part of the
  // picture of what happened.
  const end = brew.actual_time_s ?? brew.target_time_s ?? 0
  const stages = brew.stages
    .filter((s) => s.atS !== null && s.atS < end)
    .map((s) => ({ label: s.label, at: s.atS as number }))

  return {
    name: coffee?.name ?? methodLabel(brew.method),
    // The date is already in the eyebrow, so this line is whatever else there
    // is to say — which for a brew with no bag is nothing, and the line is
    // simply not drawn rather than drawn empty.
    under: [coffee?.roaster ?? null, brew.is_iced ? 'Iced' : null].filter(Boolean).join(' · '),
    method: methodLabel(brew.method),
    date: formatDate(brew.brewed_at),
    time: brew.actual_time_s !== null ? formatBrewTime(brew.actual_time_s, brew.method) : '—',
    target: brew.target_time_s !== null ? formatClock(brew.target_time_s) : null,
    dose: brew.dose_g !== null ? `${round(brew.dose_g, 1)} g` : '—',
    water: water > 0 ? `${round(water, 1)} g` : '—',
    ratio: formatBrewRatio(brew),
    temp: brew.water_temp_c !== null ? `${round(brew.water_temp_c, 0)} °C` : '—',
    grind: brew.grind_setting || '—',
    rating: brew.rating,
    ratingOf: brew.rating !== null ? `${brew.rating}` : '—',
    notes: brew.tasting_notes.slice(0, 4),
    stages,
    stagesEnd: end,
  }
}

/** Ten points onto the five-step ramp, exactly as `band` in `components/Rating` does. */
function ratingColour(value: number, ramp: string[]): string {
  return ramp[Math.min(5, Math.max(1, Math.ceil(value / 2))) - 1]
}

/**
 * The note chips, laid out in as many rows as they need.
 *
 * Returns the height used, because everything under them has to move down by
 * it — four notes on a narrow card wrap onto a second line and three do not.
 */
type ChipSize = { font: number; padX: number; padY: number; gap: number }

/** How tall the chips will be, for a block that has to know before it draws. */
function chipsHeight(ctx: Ctx, notes: string[], maxWidth: number, size: ChipSize): number {
  if (notes.length === 0) return 0
  const font = `600 ${size.font}px ${SANS}`
  const height = size.font + size.padY * 2
  let cx = 0
  let rows = 1
  for (const note of notes) {
    const w = widthOf(ctx, note, font) + size.padX * 2
    if (cx > 0 && cx + w > maxWidth) {
      cx = 0
      rows += 1
    }
    cx += w + size.gap
  }
  return rows * height + (rows - 1) * size.gap
}

function chips(
  ctx: Ctx,
  notes: string[],
  x: number,
  y: number,
  maxWidth: number,
  scheme: 'light' | 'dark',
  size: ChipSize,
): number {
  const font = `600 ${size.font}px ${SANS}`
  const height = size.font + size.padY * 2
  const hues = scheme === 'dark' ? HUE_DARK : HUE_LIGHT
  const label = scheme === 'dark' ? PAPER.ink : PAPER.surface

  let cx = x
  let cy = y
  let rows = 1
  for (const note of notes) {
    const w = widthOf(ctx, note, font) + size.padX * 2
    if (cx > x && cx + w > x + maxWidth) {
      cx = x
      cy += height + size.gap
      rows += 1
    }
    ctx.fillStyle = hues[noteHue(note) ?? ''] ?? PAPER.accent
    roundRect(ctx, cx, cy, w, height, height / 2)
    ctx.fill()
    text(ctx, note, cx + size.padX, cy + size.padY + size.font * 0.76, { font, fill: label })
    cx += w + size.gap
  }
  return rows * height + (rows - 1) * size.gap
}

/**
 * The stage bar: each stage as wide as the time it took. Nothing else in the
 * world draws one, which is the reason it is worth the twenty pixels.
 *
 * Shared by the card and the story, at the same sizes on both. The story is
 * drawn at larger type than the card, but the bar is a row of ticks rather than
 * something to read at arm's length, and one drawing in two places is one
 * thing to keep right rather than two. A single stage is not drawn at all: a
 * bar with one segment says only that the brew took as long as it took.
 */
const STAGE_BAR_H = 14 + 12 + 19

function hasStageBar(f: Facts): boolean {
  return f.stages.length > 1 && f.stagesEnd > f.stages[0].at
}

function stageBar(ctx: Ctx, f: Facts, left: number, inner: number, y: number, t: typeof PAPER | typeof BONE) {
  const span = f.stagesEnd - f.stages[0].at
  const gap = 6
  const usable = inner - gap * (f.stages.length - 1)
  let sx = left
  for (let i = 0; i < f.stages.length; i += 1) {
    const ends = i === f.stages.length - 1 ? f.stagesEnd : f.stages[i + 1].at
    const segW = ((ends - f.stages[i].at) / span) * usable
    // The last stage of a pour-over is the drawdown, which adds no water;
    // it is drawn lighter for the same reason the app's bar draws it lighter.
    ctx.fillStyle = i === f.stages.length - 1 ? t.segEmpty : t.seg
    roundRect(ctx, sx, y, Math.max(segW, 10), 14, 7)
    ctx.fill()
    text(ctx, formatClock(f.stages[i].at), sx, y + 14 + 12 + 14, {
      font: `19px ${SANS}`,
      fill: t.faint,
    })
    const tickW = widthOf(ctx, formatClock(f.stages[i].at), `19px ${SANS}`)
    const label = f.stages[i].label.toUpperCase()
    if (tickW + 10 + widthOf(ctx, label, `600 16px ${SANS}`, 1.92) < segW) {
      text(ctx, label, sx + tickW + 10, y + 40, {
        font: `600 16px ${SANS}`,
        fill: t.faint,
        track: 1.92,
      })
    }
    sx += segW + gap
  }
}

/* ------------------------------------------------------------------ the story

   Instagram draws its own furniture over a story: progress bars, the account
   row and a close button at the top; the reply field, a heart and a send arrow
   at the bottom. Meta's guidance is 250px clear at each end of a 1920 canvas.
   The reply field is the taller of the two, so the bottom gets 320 here. The
   photograph runs into both bands on purpose — it is the only thing that can be
   half-covered without losing anything.                                       */

const SAFE_TOP = 250
const SAFE_BOTTOM = 320
const STORY_SIDE = 84

/**
 * Box heights for the story's lower block.
 *
 * The block is built from the bottom edge of the safe area upwards, because
 * that edge is the one that must not move: a two-line coffee name has to push
 * the top of the block up into the photograph, never push the footer down
 * under Instagram's reply field. Which means the height has to be known before
 * anything is drawn, so every piece states its own.
 *
 * Everything here, and every type size in `drawStory`, is about a tenth smaller
 * than it first shipped at. The story was drawn to be read as a picture of
 * numbers, and it was: the block ran so far up the frame that the photograph
 * behind it was a texture rather than a coffee. The writing is still the
 * largest thing on a phone held at arm's length, and the ninety pixels this
 * gives back at the top of the block are ninety pixels of somebody's brew.
 */
const S = {
  nameLine: 96,
  nameBaseline: 72,
  roaster: 39,
  hero: 220,
  timeBaseline: 187,
  /** From the bottom of the hero to the stage bar, when there is one. */
  gapStages: 26,
  gapRule: 46,
  gapAfterRule: 40,
  stats: 78,
  gapChips: 42,
  gapFoot: 50,
  foot: 44,
}

function drawStory(ctx: Ctx, f: Facts, photo: HTMLImageElement | null, scheme: 'light' | 'dark') {
  const { w, h } = SIZE.story
  const onDark = scheme === 'dark' || !!photo
  const t = onDark ? BONE : PAPER
  const ramp = onDark ? RAMP_DARK : RAMP_LIGHT
  const chipScheme: 'light' | 'dark' = onDark ? 'dark' : 'light'
  const chipSize: ChipSize = { font: 26, padX: 28, padY: 13, gap: 13 }
  const left = STORY_SIDE
  const right = w - STORY_SIDE
  const inner = right - left

  // Measured before anything is painted, because the scrim has to know where
  // the writing starts.
  const nameFont = `600 90px ${DISPLAY}`
  const nameLines = wrap(ctx, f.name, nameFont, inner)
  const chipH = chipsHeight(ctx, f.notes, inner, chipSize)
  const stages = hasStageBar(f)

  const total =
    nameLines.length * S.nameLine +
    (f.under ? S.roaster : 0) +
    S.hero +
    (stages ? S.gapStages + STAGE_BAR_H : 0) +
    S.gapRule +
    1 +
    S.gapAfterRule +
    S.stats +
    (chipH ? S.gapChips + chipH : 0) +
    S.gapFoot +
    S.foot

  const blockTop = h - SAFE_BOTTOM - total
  let y = blockTop

  if (photo) {
    cover(ctx, photo, 0, 0, w, h)
    // The scrim is placed against the writing, not against the frame. A fixed
    // ramp is fine until a two-line coffee name pushes the block 96px further
    // up and the name lands on the brightest part of somebody's bag; anchoring
    // the dark to `blockTop` means the photograph keeps every pixel above the
    // text and none of it below, whatever the brew turns out to say.
    //
    // The band at the very top is separate and always there: Instagram draws
    // its account row and close button in white, and a photograph of a pale
    // bag on a pale table swallows both.
    //
    // It is a scrim and not a floor. It used to reach 0.97 at the bottom edge,
    // which is black: the lower third of every story was the same dark
    // rectangle whatever had been photographed, and a picture of the coffee
    // ended up showing none of it where it mattered. These stops stop short of
    // that — enough to hold bone-white type over an unknown photograph, and
    // little enough that the cup, the counter and the light in the room are
    // still there behind the numbers.
    const at = (px: number) => Math.min(1, Math.max(0, px / h))
    gradient(ctx, 0, 0, w, h, [
      [0, 'rgba(14,10,7,0.5)'],
      [at(SAFE_TOP - 60), 'rgba(14,10,7,0.12)'],
      [at(blockTop - 210), 'rgba(14,10,7,0.16)'],
      [at(blockTop + 30), 'rgba(14,10,7,0.58)'],
      [at(blockTop + 260), 'rgba(14,10,7,0.76)'],
      [1, 'rgba(14,10,7,0.82)'],
    ])
  }

  dripper(ctx, left, SAFE_TOP, 38, t.accent)
  text(ctx, `${f.method} · ${f.date}`.toUpperCase(), left + 54, SAFE_TOP + 27, {
    font: `600 23px ${SANS}`,
    fill: t.muted,
    track: 3.45,
  })

  for (let i = 0; i < nameLines.length; i += 1) {
    text(ctx, nameLines[i], left, y + S.nameBaseline, { font: nameFont, fill: t.ink })
    y += S.nameLine
  }

  if (f.under) {
    text(ctx, f.under, left, y + 28, { font: `27px ${SANS}`, fill: t.muted })
    y += S.roaster
  }

  // The time, with the ratio standing at its shoulder rather than under it —
  // side by side is the only arrangement that fits a 9:16 frame without the
  // numerals having to shrink.
  text(ctx, f.time, left, y + S.timeBaseline, { font: `600 225px ${DISPLAY}`, fill: t.ink })
  text(ctx, 'RATIO', right, y + 76, {
    font: `600 20px ${SANS}`,
    fill: t.faint,
    align: 'right',
    track: 2.8,
  })
  text(ctx, f.ratio, right, y + 134, { font: `600 58px ${DISPLAY}`, fill: t.ink, align: 'right' })
  text(ctx, `${f.dose} → ${f.water}`, right, y + 175, {
    font: `26px ${SANS}`,
    fill: t.muted,
    align: 'right',
  })
  y += S.hero

  // The pours, under the time they add up to, the same way the card has them.
  // Counted in `total` above, so a pour-over's story grows upwards into the
  // photograph by the height of the bar rather than down into the reply field.
  if (stages) {
    y += S.gapStages
    stageBar(ctx, f, left, inner, y, t)
    y += STAGE_BAR_H
  }
  y += S.gapRule

  ctx.fillStyle = t.hairline
  ctx.fillRect(left, y, inner, 1)
  y += 1 + S.gapAfterRule

  statRow(ctx, f, left, right, y, t, ramp, { k: 20, v: 44, of: 27 })
  y += S.stats

  if (chipH) {
    y += S.gapChips
    chips(ctx, f.notes, left, y, inner, chipScheme, chipSize)
    y += chipH
  }

  y += S.gapFoot
  mark(ctx, left, y, 40, t.ink)
  text(ctx, 'Finca', left + 53, y + 31, { font: `600 35px ${DISPLAY}`, fill: t.ink })
  text(ctx, 'fincacafe.casa', right, y + 30, {
    font: `24px ${SANS}`,
    fill: t.faint,
    align: 'right',
    track: 0.96,
  })
}

/** Temp · Grind · Rating, the three that fit on one line at this width. */
function statRow(
  ctx: Ctx,
  f: Facts,
  left: number,
  right: number,
  top: number,
  t: typeof PAPER | typeof BONE,
  ramp: string[],
  size: { k: number; v: number; of: number },
) {
  // The middle column is nudged left of centre rather than centred on it:
  // grind settings are the longest value here ("22 clicks", "4.5 on the Ode")
  // and a true centre puts their tail into the rating.
  const mid = left + (right - left) / 2 - 60
  const kFont = `600 ${size.k}px ${SANS}`
  const vFont = `600 ${size.v}px ${DISPLAY}`
  const track = size.k * 0.14
  const kY = top + size.k
  const vY = kY + 14 + size.v * 0.76

  text(ctx, 'TEMP', left, kY, { font: kFont, fill: t.faint, track })
  text(ctx, f.temp, left, vY, { font: vFont, fill: t.ink })

  text(ctx, 'GRIND', mid, kY, { font: kFont, fill: t.faint, track })
  text(ctx, f.grind, mid, vY, { font: vFont, fill: t.ink })

  text(ctx, 'RATING', right, kY, { font: kFont, fill: t.faint, align: 'right', track })
  if (f.rating === null) {
    text(ctx, '—', right, vY, { font: vFont, fill: t.ink, align: 'right' })
  } else {
    const of = '/10'
    const ofW = widthOf(ctx, of, `600 ${size.of}px ${DISPLAY}`)
    text(ctx, of, right, vY, { font: `600 ${size.of}px ${DISPLAY}`, fill: t.faint, align: 'right' })
    text(ctx, f.ratingOf, right - ofW, vY, {
      font: vFont,
      fill: ratingColour(f.rating, ramp),
      align: 'right',
    })
  }
}

/* ------------------------------------------------------------------- the card

   A page out of the journal. The card is always Finca's own paper, whatever is
   behind it, which is what lets one artwork serve all three grounds — and why
   the transparent version of this one needs no second inking the way the story
   does. The paper is part of the drawing.                                     */

/**
 * The card's paper when there is a photograph behind it.
 *
 * `PAPER.surface` with a little taken out of it, so the brew or the bag is
 * faintly there under the writing rather than sealed off behind it. It is a
 * small number on purpose: everything on the card is inked for paper, and the
 * ink has to hold over whatever somebody photographed. At this strength the
 * photograph reads as the grain of the card — the shape of a cup, the light off
 * a counter — and the numbers are as black on it as they are on the plain one.
 *
 * Stated as a literal rather than composed from `PAPER.surface` because
 * `check-share.mjs` compares the palette against `theme.css` value for value,
 * and a colour the app has no token for does not belong in that comparison.
 */
const CARD_GLASS = 'rgba(255,253,249,0.82)'

const CARD_INSET_X = 96
const CARD_INSET_Y = 146
const CARD_PAD_X = 60
const CARD_PAD_TOP = 62
const CARD_PAD_BOTTOM = 54

function drawCard(ctx: Ctx, f: Facts, photo: HTMLImageElement | null) {
  const { w, h } = SIZE.card
  const t = PAPER

  if (photo) {
    cover(ctx, photo, 0, 0, w, h)
    // Lighter than it was, because the card is no longer opaque: this scrim is
    // now half of what stands between the photograph and the ink on top of it,
    // and two heavy layers make a grey rectangle out of a coffee.
    gradient(ctx, 0, 0, w, h, [
      [0, 'rgba(14,10,7,0.42)'],
      [1, 'rgba(14,10,7,0.54)'],
    ])
  }

  const cx = CARD_INSET_X
  const cy = CARD_INSET_Y
  const cw = w - CARD_INSET_X * 2
  const ch = h - CARD_INSET_Y * 2

  // The shadow is painted through a hole cut in the shape of the card, so it
  // lands beside and beneath the paper and never underneath it. A canvas shadow
  // is the shape blurred and offset, which for the inside of a filled rectangle
  // is a solid wash: draw it the ordinary way under paper this thin and what
  // shows through the card is its own shadow rather than the photograph.
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, w, h)
  roundRectPath(ctx, cx, cy, cw, ch, 52)
  ctx.clip('evenodd')
  ctx.shadowColor = 'rgba(40,28,18,0.22)'
  ctx.shadowBlur = 90
  ctx.shadowOffsetY = 40
  ctx.fillStyle = t.surface
  roundRect(ctx, cx, cy, cw, ch, 52)
  ctx.fill()
  ctx.restore()

  ctx.fillStyle = photo ? CARD_GLASS : t.surface
  roundRect(ctx, cx, cy, cw, ch, 52)
  ctx.fill()

  const left = cx + CARD_PAD_X
  const right = cx + cw - CARD_PAD_X
  const inner = right - left
  let y = cy + CARD_PAD_TOP

  dripper(ctx, left, y, 38, t.accent)
  text(ctx, f.method.toUpperCase(), left + 53, y + 27, {
    font: `600 23px ${SANS}`,
    fill: t.muted,
    track: 3.45,
  })
  text(ctx, f.date.toUpperCase(), right, y + 27, {
    font: `600 23px ${SANS}`,
    fill: t.muted,
    align: 'right',
    track: 3.45,
  })

  y += 38 + 40
  const nameFont = `600 80px ${DISPLAY}`
  for (const line of wrap(ctx, f.name, nameFont, inner)) {
    y += 66
    text(ctx, line, left, y, { font: nameFont, fill: t.ink })
    y += 16
  }

  if (f.under) {
    y += 15 + 19
    text(ctx, f.under, left, y, { font: `25px ${SANS}`, fill: t.muted })
  }

  // The hero is centred, and it is the only centred thing on the card.
  y += 60 + 202
  const time = f.time
  const timeFont = `600 238px ${DISPLAY}`
  const timeW = widthOf(ctx, time, timeFont)
  text(ctx, time, cx + cw / 2 - timeW / 2, y, { font: timeFont, fill: t.ink })

  y += 28 + 20
  const under = [
    `${f.dose} → ${f.water}`,
    f.ratio,
    f.target ? `target ${f.target}` : null,
  ]
    .filter(Boolean)
    .join('   ·   ')
  const underFont = `26px ${SANS}`
  text(ctx, under, cx + cw / 2 - widthOf(ctx, under, underFont) / 2, y, {
    font: underFont,
    fill: t.muted,
  })

  y += 46
  if (hasStageBar(f)) {
    stageBar(ctx, f, left, inner, y, t)
    y += STAGE_BAR_H
  }

  y += 40
  const stat = { k: 20, v: 42, of: 27 }
  statRow(ctx, f, left, right, y, t, RAMP_LIGHT, stat)
  y += stat.k + 14 + stat.v

  if (f.notes.length) {
    y += 34
    chips(ctx, f.notes, left, y, inner, 'light', { font: 26, padX: 27, padY: 12, gap: 12 })
  }

  // The footer sits on the bottom of the card, not under whatever came before,
  // so a brew with no notes does not pull the mark up into the middle.
  const footY = cy + ch - CARD_PAD_BOTTOM - 42
  mark(ctx, left, footY, 42, t.ink)
  text(ctx, 'Finca', left + 56, footY + 32, { font: `600 35px ${DISPLAY}`, fill: t.ink })
  text(ctx, 'fincacafe.casa', right, footY + 30, {
    font: `24px ${SANS}`,
    fill: t.faint,
    align: 'right',
    track: 0.96,
  })
}

/* ---------------------------------------------------------------- the render */

/**
 * Load a photograph so the canvas stays untainted.
 *
 * `crossOrigin` has to be set before `src`, and Supabase's signed URLs answer
 * with real CORS headers — the same reason `<Photo>` asks for them, so the
 * service worker can cache a real response rather than an opaque one. Without
 * this the drawing would work and `toBlob` would throw a SecurityError, which
 * is the worst way for it to fail: late, and only for people with photos.
 */
function loadPhoto(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    // A picture without its photograph is still a picture worth having, so a
    // failed load falls back to the plain ground rather than to an error.
    img.onerror = () => resolve(null)
    img.src = url
  })
}

/**
 * Draw one variant.
 *
 * `scale` exists for the picker: a thumbnail is the same drawing at a fifth of
 * the size rather than a full-resolution render shrunk by the browser, which on
 * a phone is four 2-megapixel canvases nobody looks at closely.
 */
export async function renderShare(
  brew: BrewWithBag,
  variant: ShareVariant,
  photoUrl: string | null,
  scale = 1,
): Promise<Blob> {
  const { w, h } = SIZE[variant.format]
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(w * scale)
  canvas.height = Math.round(h * scale)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Could not draw the picture on this browser.')
  ctx.scale(scale, scale)

  const photo =
    (variant.ground === 'brew' || variant.ground === 'bag') && photoUrl
      ? await loadPhoto(photoUrl)
      : null

  const f = facts(brew)
  if (variant.format === 'story') {
    drawStory(ctx, f, photo, variant.ground === 'dark' ? 'dark' : 'light')
  } else if (photo) {
    drawCard(ctx, f, photo)
  } else {
    drawCard(ctx, f, null)
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Could not save the picture.'))),
      'image/png',
    )
  })
}

/** What the file is called once it leaves the app. */
export function shareFilename(brew: BrewWithBag): string {
  const name = brew.bag?.coffee?.name ?? methodLabel(brew.method)
  return `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-finca.png`
}
