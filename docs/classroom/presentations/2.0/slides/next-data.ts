/**
 * What slide 12 reads: the gauges that share passes and those no pass reaches,
 * the passes in order across the coast, where each part of the drawing stands
 * on the stage, and the four steps the thread carries.
 */
import * as gauges from '../../stage/gauges.ts'
import anchors from './anchors.json' with { type: 'json' }
import { put } from './motion.ts'
import { SAID } from './next-said.ts'

export const COVERED = gauges.ACTIVE.filter(g => g.passes > 0).toSorted((a, b) => a.longitude - b.longitude)
const WAITING = gauges.ACTIVE.filter(g => g.passes === 0)

const meanLon = (n: number): number => {
  const list = COVERED.filter(g => g.numbers.includes(n))
  return list.reduce((sum, g) => sum + g.longitude, 0) / list.length
}
export const PASSES = [...new Set(COVERED.flatMap(g => [...g.numbers]))].toSorted((a, b) => meanLon(a) - meanLon(b))

export const BASE = 570
export const RAIL = 290
export const BIG = { cut: 150, h: 270, w: 104, x: 80 } as const
export const ROW = { end: 1500, hub0: 780, hub1: 1380, newHub: 1470, rail: 736, start: 620, width: 18 } as const
export const LINE = { arrowTip: 1211, ends: [80, 1205], radius: 66, scale: 0.62, y: 770 } as const
export const PLAN_X = [190, 480, 770, 1060] as const

/**
 * The thread's four steps: the filed or coming issue, its line, the word it
 * is spoken on, and the picture its medallion loops.
 */
export const PLAN = [
  { filed: true, id: '#179', kind: 'frame', line: 'Held-out fit', word: SAID.leave },
  { filed: false, id: 'NEXT', kind: 'check', line: 'Check against the survey', word: SAID.compare },
  { filed: false, id: 'NEXT', kind: 'pass', line: 'Passes a new gauge needs', word: SAID.add },
  { filed: true, id: '#180', kind: 'split', line: 'Split by source', word: SAID.split }
] as const

/**
 * Where a part of the row or the rail stands for the `index`th gauge, over
 * the columns the covered gauges, one gap, and the waiting gauges take.
 */
const COLS = COVERED.length + 1 + WAITING.length
export const STEP = (ROW.end - ROW.start) / (COLS - 1)
export const SLOTS = WAITING.map((_, i) => ROW.start + (COVERED.length + 1 + i) * STEP)
export const HUB_AT = new Map(
  PASSES.map((n, i) => [n, ROW.hub0 + i * ((ROW.hub1 - ROW.hub0) / Math.max(1, PASSES.length - 1))])
)

/**
 * The heights of each covered gauge's two parts, the survey's above SWOT's.
 */
const MODULUS = 2_147_483_647
let state = 31
const random = (): number => (state = (state * 16_807) % MODULUS) / MODULUS
export const HEIGHTS = COVERED.map(() => ({ own: 24 + random() * 40, survey: 14 + random() * 30 }))

/**
 * Whether `station` is one of the anchors, whose columns carry a plate.
 */
export const anchored = (station: string): boolean => Object.hasOwn(anchors, station)

/**
 * A bar's outline from its foot `h` up, its top corners rounded by `r`.
 */
export const barD = (x: number, top: number, w: number, h: number, r: number): string =>
  `M${x.toFixed(1)} ${(top + h).toFixed(1)}V${(top + r).toFixed(1)}Q${x.toFixed(1)} ${top.toFixed(1)} ${(x + r).toFixed(1)} ${top.toFixed(1)}H${(x + w - r).toFixed(1)}Q${(x + w).toFixed(1)} ${top.toFixed(1)} ${(x + w).toFixed(1)} ${(top + r).toFixed(1)}V${(top + h).toFixed(1)}Z`

/**
 * A stroke of length one drawn between `from` and `to` along itself.
 */
export function span(part: SVGElement, from: number, to: number): void {
  /* An offset places the dash, since a leading dash of no length draws its round cap as a dot. */
  put(part, 'stroke-dasharray', `${Math.max(0, to - from).toFixed(3)} 2`)
  put(part, 'stroke-dashoffset', (-from).toFixed(3))
  put(part, 'opacity', to > from ? '1' : '0')
}
