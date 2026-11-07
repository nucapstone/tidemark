import { clamp } from '@tidemark/kit/drawing'
import { tv } from 'tailwind-variants/lite'

/**
 * Where the one grip hands the search from one read to the next, as shares of
 * its track.
 */
const TURNS = [0.45, 0.85] as const

/**
 * The drawing's parts on a quiet ground: the coast, the swath, and the reach
 * of each gauge drawn as hairlines in gray, so only what a read lays down
 * carries a hue, inside the raised frame with the share read and the foot
 * beneath.
 */
export const PARTS = tv({
  slots: {
    bar      : 'relative h-10 overflow-hidden rounded-pill bg-sunken',
    barFill  : 'absolute inset-y-0 left-0 rounded-pill bg-apricot-shown motion-safe:transition-opacity motion-safe:duration-settle',
    bytes    : 'grid gap-6 border-t border-rule px-14 py-10',
    fill     : 'veil-seacaller-shown/22 stroke-none',
    frame    : 'tr @container relative my-22 overflow-hidden rounded-12 border border-rule bg-raised',
    grip     : 'fill-raised stroke-ink stroke-2',
    land     : 'fill-page stroke-muted-shown stroke-0.75',
    lit      : 'pen-apricot-shown stroke-2',
    litKey   : 'pen-apricot-shown stroke-5',
    note     : 'm-0 border-t border-rule px-14 py-10 text-13/1.45 text-quiet',
    pin      : 'fill-raised stroke-ink stroke-1.5',
    plate    : 'block w-full select-none',
    probe    : 'pen-quiet stroke-1.25',
    probeKey : 'pen-quiet stroke-5',
    quiet    : 'text-quiet tabular-nums',
    reading  : 'flex items-baseline justify-between gap-12 text-14 text-ink @max-600:flex-col @max-600:gap-0',
    ring     : 'pen-quiet stroke-0.75 opacity-45',
    sea      : 'fill-sunken',
    swath    : 'veil-muted-shown/10 stroke-none',
    sweep    : 'cursor-ew-resize outline-none',
    window   : 'pen-ink stroke-2',
    within   : 'veil-apricot-shown/30 stroke-none'
  }
})()

/**
 * The three reads of the search, each with the mark that read lays down on
 * the map, the hue of its stretch of the grip's track, and the plain rule it
 * follows.
 */
export const READS = [
  { from: 0, mark: 'probe', rule: 'The middle pixel of every eighth line', to: TURNS[0], track: 'fill-seacaller-shown', word: 'Probes' },
  { from: TURNS[0], mark: 'run', rule: 'Every eighth pixel, only where a probe counted', to: TURNS[1], track: 'fill-apricot-shown', word: 'Run' },
  { from: TURNS[1], mark: 'window', rule: 'One stride past the last pixel within reach', to: 1, track: 'fill-ink', word: 'Window' }
] as const

/**
 * How far each read has come at `swept` along the grip's track, each from
 * none to all of it, and which read is under way.
 */
export const phasesOf = (swept: number): { first: number, now: number, second: number, third: number } => {
  const first  = clamp(swept / TURNS[0])
  const second = clamp((swept - TURNS[0]) / (TURNS[1] - TURNS[0]))
  const third  = clamp((swept - TURNS[1]) / (1 - TURNS[1]))
  return { first, now: third > 0 ? 2 : second > 0 ? 1 : 0, second, third }
}

export type Phases = ReturnType<typeof phasesOf>
