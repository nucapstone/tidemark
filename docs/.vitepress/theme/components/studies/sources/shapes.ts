import { type Point, trail } from '@tidemark/kit/drawing'
import { randomLcg } from 'd3-random'

import { type Focus } from '../../../../lib/shared/drawing/paint.ts'

/**
 * The passes the sketch spans and the samples it draws in each.
 */
export const PASSES   = 8
const PER_PASS = 6
export const SAMPLES  = PASSES * PER_PASS

/**
 * `count` draws between -1 and 1 from a generator seeded with `seed`, the same
 * on every load.
 */
const noise = (seed: number, count: number): number[] => {
  const next = randomLcg(seed)
  return Array.from({ length: count }, () => next() * 2 - 1)
}

const JITTER = noise(11, SAMPLES)
const BLOCKS = noise(5, PASSES)

/**
 * How each source moves the difference across the record, one number a sample.
 * Each follows the table's own words: scatter from one reading to the next, a
 * tilt and an offset that change from pass to pass, a constant offset, and a
 * difference that changes with the tide.
 */
export const SHAPES: Record<Focus, readonly number[]> = {
  gauge     : JITTER.map((one, at) => one * 0.7 + 0.35 * Math.sin(at / 13)),
  height    : Array.from({ length: SAMPLES }, () => 0.85),
  satellite : Array.from({ length: SAMPLES }, (_, at) => BLOCKS[Math.floor(at / PER_PASS)]! * 0.9),
  water     : Array.from({ length: SAMPLES }, (_, at) => Math.sin(at / SAMPLES * 18.85) * 0.85)
}

/**
 * The hues each source wears, on its knob's ring, its letter on the line, its
 * traces, its knob's letter, and its tab, each written whole so the sheet
 * builds it.
 */
export const TONES: Record<Focus, { disc: string, fill: string, pen: string, text: string, veil: string }> = {
  gauge     : { disc: 'border-celadon-shown', fill: 'fill-celadon-shown', pen: 'pen-celadon-shown', text: 'text-celadon-shown', veil: 'bg-celadon-shown/12' },
  height    : { disc: 'border-ube-shown', fill: 'fill-ube-shown', pen: 'pen-ube-shown', text: 'text-ube-shown', veil: 'bg-ube-shown/12' },
  satellite : { disc: 'border-apricot-shown', fill: 'fill-apricot-shown', pen: 'pen-apricot-shown', text: 'text-apricot-shown', veil: 'bg-apricot-shown/12' },
  water     : { disc: 'border-toronto-shown', fill: 'fill-toronto-shown', pen: 'pen-toronto-shown', text: 'text-toronto-shown', veil: 'bg-toronto-shown/12' }
}

/**
 * One line across a fader's track, swelling toward the far end, so the track
 * itself shows what turning it up does.
 */
export const wedge = (shape: readonly number[], width: number, height: number): string =>
  trail(shape.map((one, at): Point => {
    const share = at / (shape.length - 1)
    return [share * width, height / 2 - one * share * (height / 2 - 2)]
  }))
