import { stageWaterG, type Stage } from './methods'
import { formatClock } from './format'

/**
 * A timed plan, worked out as the shape the pour chart draws.
 *
 * None of this draws anything, and none of it needs the charting library:
 * the chart is a chunk of its own, fetched when a brew is about to need it,
 * and what the plan *is* has to be known before that, to say it out loud in
 * the graph's label and to decide whether there is a plan to draw at all.
 */

/**
 * One stage as a flat run at the level it pours to, from its start to the
 * next stage's. `pourTo` is the weight the stage itself asks for; a stage
 * that pours nothing (a drawdown) has none and holds the level before it.
 */
export interface PlanStep {
  i: number
  start: number
  end: number
  level: number
  pourTo: number | null
}

export function planSteps(stages: readonly Stage[], totalWaterG: number, targetS: number): PlanStep[] {
  const steps: PlanStep[] = []
  let level = 0
  stages.forEach((stage, i) => {
    const start = stage.atS ?? 0
    const end = stages[i + 1]?.atS ?? targetS
    const water = stageWaterG(stage, totalWaterG)
    if (water !== null) level = water
    steps.push({ i, start, end: Math.max(end, start), level, pourTo: water })
  })
  return steps
}

/** Whether every stage says when it starts, which is what gives a plan a time axis. */
export function planIsTimed(stages: readonly Stage[]): boolean {
  return stages.length > 0 && stages.every((stage) => stage.atS !== null)
}

/** The plan in words, for whoever cannot see the graph. */
export function planLabel(steps: readonly PlanStep[], stages: readonly Stage[]): string {
  return `Pour plan: ${steps
    .filter((st) => st.pourTo !== null)
    .map((st) => `${stages[st.i].label} to ${st.pourTo} grams at ${formatClock(st.start)}`)
    .join(', ')}`
}

/** The level the plan has reached by a given moment. */
export function planLevelAt(steps: readonly PlanStep[], s: number): number {
  let level = 0
  for (const st of steps) {
    if (st.start > s) break
    level = st.level
  }
  return level
}

/**
 * A weight down the side of the chart, the way a jug is marked: the grams,
 * the height the water reaches at that weight, and the steps that pour to it.
 */
export interface JugMark {
  grams: number
  /** Every step that pours to this weight; two pours to one weight share a mark. */
  steps: number[]
}

export function jugMarks(steps: readonly PlanStep[]): JugMark[] {
  const marks: JugMark[] = []
  for (const st of steps) {
    if (st.pourTo === null) continue
    const same = marks.find((m) => m.grams === st.pourTo)
    if (same) same.steps.push(st.i)
    else marks.push({ grams: st.pourTo, steps: [st.i] })
  }
  return marks
}

/**
 * Positions for a column of labels that must not overlap.
 *
 * Every pour's weight is shown, always, including the ones not reached yet:
 * what to pour to next is exactly what somebody glances over to find out. An
 * earlier version of the graph dropped a label that landed too close to its
 * neighbour, which on a plan with two pours close together hid the second
 * weight until the moment it was needed. So nothing is dropped here either.
 * Two weights nearer than a line apart are moved apart instead, by as little
 * as it takes, and the column is kept inside the chart.
 *
 * Takes the heights the labels want (any order) and returns the heights they
 * get, in the same order.
 */
export function spreadMarks(wanted: readonly number[], minGap: number, top: number, bottom: number): number[] {
  const order = wanted.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y)
  // Down the column, pushing each label clear of the one above it.
  for (let k = 0; k < order.length; k++) {
    const floor = k === 0 ? top : order[k - 1].y + minGap
    order[k].y = Math.max(order[k].y, floor)
  }
  // Then back up from the foot, for a column that was pushed off the bottom.
  for (let k = order.length - 1; k >= 0; k--) {
    const ceiling = k === order.length - 1 ? bottom : order[k + 1].y - minGap
    order[k].y = Math.min(order[k].y, ceiling)
  }
  const placed = new Array<number>(wanted.length)
  for (const { y, i } of order) placed[i] = y
  return placed
}
