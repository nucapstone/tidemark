import { mean } from 'd3-array'

import type { Spot }                                 from './beside.ts'
import { type Place, type Roster, TRACING, plateOf } from './plate.tsx'

/**
 * How near two gauges' marks stand before the map fans them apart, in pixels.
 */
const NEAR = 11
/**
 * The room kept clear about the coast inside the plate's edge, so a mark at
 * the coast's far ends stands whole, in pixels.
 */
export const PAD = 10

/**
 * Places the gauges `roster` holds through the plate's projection `place`,
 * inside its padding, west to east, fanning each set nearer than `NEAR` to
 * one another on a small ring about their middle, the westmost to the left,
 * so every mark stands clear.
 */
function spotsOf(place: Place, roster: Roster): readonly Spot[] {
  const spots: Spot[] = roster.gauges.map(one => {
    const [x, y] = place(one.where).map(value => value + PAD) as [number, number]
    const [head = one.name, ...rest] = one.name.split(', ')
    return { anchor: one.anchor, head, rest: rest.join(', '), station: one.station, true: [x, y] as const, x, y }
  })
  const seen = new Set<number>()
  for (let first = 0; first < spots.length; first++) {
    if (seen.has(first)) continue
    const group = [first]
    for (let held = 0; held < group.length; held++) {
      const [hx, hy] = spots[group[held]!]!.true
      for (let other = 0; other < spots.length; other++) {
        const near = Math.hypot(spots[other]!.true[0] - hx, spots[other]!.true[1] - hy) < NEAR
        if (!group.includes(other) && near) group.push(other)
      }
    }
    group.forEach(one => seen.add(one))
    if (group.length < 2) continue
    const mx   = mean(group, one => spots[one]!.true[0])!
    const my   = mean(group, one => spots[one]!.true[1])!
    const ring = group.length === 2 ? 7 : 9
    group.toSorted((a, b) => spots[a]!.true[0] - spots[b]!.true[0]).forEach((one, step) => {
      const angle = Math.PI + step * 2 * Math.PI / group.length
      spots[one]!.x = mx + ring * Math.cos(angle)
      spots[one]!.y = my + ring * Math.sin(angle)
    })
  }
  return spots
}

/**
 * Every plate a map has drawn so far, by its size and roster.
 */
const PLATED = new Map<string, { shore: string, spots: readonly Spot[] }>()

/**
 * Builds the shore and the places of the gauges `roster` holds, every gauge
 * holding a pass unless named, a map of `width` by `height` draws, once for
 * each size and roster.
 */
export function platedOf(width: number, height: number, roster = TRACING): { shore: string, spots: readonly Spot[] } {
  const key  = `${width}x${height}:${roster.key}`
  const kept = PLATED.get(key)
  if (kept) return kept
  const { place, shore } = plateOf(width - 2 * PAD, height - 2 * PAD, 'coast', '', roster)
  const made = { shore, spots: spotsOf(place, roster) }
  PLATED.set(key, made)
  return made
}
