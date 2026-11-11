import * as svg from '@tidemark/kit/drawing'

import type { Drawing }           from '../drawing/paint.ts'
import { Cycle }                   from '../front/cycle/cycle.ts'
import { Network }                 from '../front/cycle/network.ts'
import { SETTLING, type Settling } from '../front/cycle/schemas.ts'
import { REELING }                 from './schemas.ts'

/**
 * One drawing in motion, as a reel plays it: every frame of one loop, each
 * `delay` milliseconds after the last, the last running on into the first.
 */
export type Motion = (delay: number) => Drawing[]

/**
 * The lap a reel plays, the first that opens and closes as every lap after it
 * does, so the last frame runs on into the first.
 */
const LAP = 2

/**
 * How a drawing `across` by `down` in its own units fills a reel `width`
 * pixels across: the box it fills, whole pixels down, and the scale that
 * takes it there.
 */
export class Framing {
  readonly box   : svg.Box
  readonly scale : number

  constructor(across: number, down: number, width = REELING.width) {
    this.scale = width / across
    this.box   = [0, 0, width, Math.round(down * this.scale)]
  }

  /**
   * Draws `marks` at the framing's scale, from their own units to the reel's
   * pixels.
   */
  scaled(marks: readonly string[]): string {
    return svg.el('g', { transform: `scale(${svg.fixed(this.scale, 4)})` }, marks)
  }
}

/**
 * Every moment of the lap a reel plays of `network`'s cycle, tuned as `spec`
 * sets it, `delay` milliseconds apart, as the widget's clock reaches them
 * stepping on from the page's opening one frame at a time.
 */
export function played(delay: number, network = new Network(), spec: Settling = SETTLING): Cycle[] {
  const moments: Cycle[] = []
  for (let cycle = Cycle.closing(network, spec); cycle.lap <= LAP; cycle = cycle.advanced(delay / 1000)) {
    if (cycle.lap === LAP) moments.push(cycle)
  }
  return moments
}
