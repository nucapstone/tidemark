import { at, paused } from './figure.tsx'

/**
 * When each part of the figure of one pass sets off after a new pass is
 * picked, in milliseconds, so the parts settle in sequence over about a
 * second, the staff first, then the loupe and the telescope's three panels
 * from the top, each traveling the site's settle.
 */
export const PHASE = { lens1: 300, lens2: 400, lens3: 520, loupe: 200, staff: 100 } as const

/**
 * Sets a mark at `transform`, setting off `delay` ms after a change.
 */
export const placed = (transform: string, delay: number): Record<string, string> =>
  ({ transform, transitionDelay: paused(delay) })

/**
 * Stretches a unit mark from `(x, y)` by `across` and `down`, which a stroke
 * drawn with `vector-effect: non-scaling-stroke` keeps at its weight.
 */
export const stretched = (x: number, y: number, across: number, down: number): string =>
  `${at(x, y)} scale(${across.toFixed(3)}, ${down.toFixed(3)})`
