import * as svg from '@tidemark/kit/drawing'

import { SCHEDULE }             from '../../schedule/schemas.ts'
import type { Plate, Shown }    from './plate.ts'
import { type Marks, SETTLING } from './schemas.ts'

/**
 * What the widget measures once the page has laid it out, meaning how many
 * pixels one of the plate's units spans and the size the plate's drawing takes
 * in pixels.
 */
export interface Measures {
  scale : number
  size  : readonly [across: number, down: number]
}

/**
 * Where the widget stands on the screen, meaning how many of the plate's units
 * one pixel spans, how far the marks shrink on a narrow plate, and the part of
 * the plate the drawing shows, from `top` down `height` in the plate's units.
 * With no measures it is the plate drawn at its own size, as the page renders
 * it before it is laid out and as `mise draw` commits it.
 */
export class Layout {
  readonly shown  : Shown
  readonly shrink : number
  readonly unit   : number

  readonly #marks: Marks

  constructor(
    plate                                             : Plate,
    { scale = 1, size = [plate.width, plate.height] } : Partial<Measures> = {},
    marks                                             : Marks             = SETTLING.marks
  ) {
    const height = Math.max(plate.height, size[1] / scale)
    this.shown   = { height, top: (plate.height - height) / 2 }
    this.shrink  = svg.clamp(size[0] / marks.wide, marks.small, 1)
    this.unit    = 1 / scale
    this.#marks  = marks
  }

  /**
   * The layout the page has given the plate's drawing, or the plate at its own
   * size where the page has not laid the drawing out yet.
   */
  static measured(plate: Plate, drawing: SVGSVGElement): Layout {
    const matrix = drawing.getScreenCTM()
    if (!matrix?.a) return new Layout(plate)
    const { height, width } = drawing.getBoundingClientRect()
    return new Layout(plate, { scale: matrix.a, size: [width, height] })
  }

  /**
   * The radius of a place's dot, in the plate's units.
   */
  get dot(): number {
    return this.#marks.dot * this.unit * Math.max(this.#marks.least, this.shrink)
  }

  /**
   * The radius of the dashed halo around a place no pass covers, in the plate's
   * units.
   */
  get gap(): number {
    return this.#marks.gap * this.unit * this.shrink
  }

  /**
   * The radius of the round target the keyboard's focus stops at over a place,
   * reaching as far as a pointer does, written to the places a drawing rounds to.
   */
  get reach(): string {
    return svg.fmt(SCHEDULE.ring.reach * this.unit)
  }

  /**
   * The radius of a place's ring for its `order`-th pass, counting the first
   * as 0, in the plate's units.
   */
  ring(order: number): number {
    return (this.#marks.ring + this.#marks.step * order) * this.unit * this.shrink
  }
}
