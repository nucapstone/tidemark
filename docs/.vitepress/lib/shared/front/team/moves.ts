import * as svg from '@tidemark/kit/drawing'

import { declared } from '../../identity/palette.ts'

/**
 * How many parts carry each long move, the part and the two legs nested inside
 * it, each moving a share of the way a beat after the one holding it.
 */
export const LEGS = 3

/**
 * One property a part moves through, the declared duration the move takes,
 * and how many of each of the site's pauses it waits before it sets off.
 */
export type Timed = readonly [property: string, time: keyof typeof svg.DURATIONS, waits?: Waits]

/**
 * The style one part of a teammate's coin turns over by, a quarter turn about
 * its upright axis and a lift where it is held, beside the transition it
 * takes, written as the record an element's style reads.
 */
type Turned = Readonly<{ rotate: string | undefined, scale?: string, transition: string }>

/**
 * How many of each of the site's pauses a part waits before it moves.
 */
export type Waits = Partial<Readonly<Record<keyof typeof svg.PAUSES, number>>>

/**
 * Writes the transition each of `timed` runs along the site's glide, every
 * duration and delay read from the site's declared values, each pause waited
 * in the order the site declares its pauses, so a reader who prefers reduced
 * motion takes each move in the one millisecond the site's root sets every
 * duration to.
 */
export const transition = (...timed: readonly Timed[]): string => timed.map(([property, time, waits = {}]) => {
  const terms = (Object.keys(svg.PAUSES) as (keyof Waits)[]).filter(pause => waits[pause])
    .map(pause => `${waits[pause] === 1 ? '' : `${waits[pause]} * `}${declared(`pause-${pause}`)}`)
  const delay = terms.length > 0 ? ` calc(${terms.join(' + ')})` : ''
  return `${property} ${declared(`time-${time}`)} ${declared('glide')}${delay}`
}).join(', ')

/**
 * The transitions a part and the two legs nested inside it move by once it has
 * waited `waits`. Each leg sets off a beat after the one holding it and scales
 * with no beat of its own, where the moves are `carried`, and every leg sets
 * off at once where not, as a reader who prefers reduced motion takes them.
 */
export function legged(waits: Waits, carried: boolean): readonly [string, string, string] {
  const waited = carried ? waits : {}
  const beaten = (beat: number): Waits => carried ? { ...waits, beat } : {}
  return [
    transition(['translate', 'zoom', waited]),
    transition(['translate', 'zoom', beaten(1)]),
    transition(['translate', 'zoom', beaten(2)], ['scale', 'zoom', waited])
  ]
}

/**
 * How a coin lifts and turns over once it has waited `waits`.
 */
const turns = (waits: Waits): string => transition(['rotate', 'zoom', waits], ['scale', 'settle', waits])

/**
 * The styles a teammate's coin turns over by, lifting it and turning it a
 * quarter turn while `held` and turning its inner part the other quarter turn
 * a beat later where its moves are `carried`, as a long move is.
 */
export function turning(held: boolean, carried: boolean): readonly [Turned, Turned] {
  const rotate = held ? 'y 90deg' : undefined
  return [
    { rotate, scale: held ? declared('lifted') : undefined, transition: turns({}) },
    { rotate, transition: turns({ beat: carried ? 1 : 0 }) }
  ]
}
