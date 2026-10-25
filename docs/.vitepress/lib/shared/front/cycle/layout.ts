import * as svg                 from '../../drawing/svg.ts'
import type { Plate }           from './plate.ts'
import type { Ruler }           from './ruler.ts'
import { type Marks, SETTLING } from './schemas.ts'

/**
 * How a drawing's own units map into the box the fan is drawn over, a uniform
 * scale and then a shift, in pixels.
 */
interface Mapping {
  scale : number
  x     : number
  y     : number
}

/**
 * What the widget measures once the page has laid it out, meaning the box the
 * fan is drawn over, as wide and as tall as the widget, how the plate and the
 * ruler each map into it, and the size the plate's drawing takes, all in
 * pixels.
 */
export interface Measures {
  box     : readonly [across: number, down: number]
  plate   : Mapping
  ruler   : Mapping
  size    : readonly [across: number, down: number]
}

/**
 * The mapping a drawing takes where it is drawn at its own size.
 */
const MAPPED: Mapping = { scale: 1, x: 0, y: 0 }

function mapped({ scale, x, y }: Mapping, [across, down]: svg.Point): svg.Point {
  return [x + scale * across, y + scale * down]
}

/**
 * Where the widget stands on the screen, meaning how many of the plate's units
 * one pixel spans, how far the marks shrink on a narrow plate, the part of the
 * plate the drawing shows, from `top` down `height` in the plate's units, and
 * how a point of the plate or of the ruler maps into the box the fan is drawn
 * over. With no measures it is the plate drawn at its own size, as the page
 * renders it before it is laid out and as `mise draw` commits it.
 */
export class Layout {
  readonly box    : Measures['box']
  readonly shown  : { height: number, top: number }
  readonly shrink : number
  readonly unit   : number

  readonly #marks    : Marks
  readonly #measures : Measures

  constructor(plate: Plate, measures?: Measures, marks: Marks = SETTLING.marks) {
    const whole    = [plate.width, plate.height] as const
    const measured = measures ?? { box: whole, plate: MAPPED, ruler: MAPPED, size: whole }
    const height   = Math.max(plate.height, measured.size[1] / measured.plate.scale)
    this.box       = measured.box
    this.shown     = { height, top: (plate.height - height) / 2 }
    this.shrink    = svg.clamp(measured.size[0] / marks.wide, marks.small, 1)
    this.unit      = 1 / measured.plate.scale
    this.#marks    = marks
    this.#measures = measured
  }

  /**
   * The layout the page has given the widget, read off the widget's box, the
   * plate's drawing, and the ruler's drawing, which shows `ruler` whole in its
   * middle, or the plate at its own size where the page has not laid the
   * drawing out yet.
   */
  static measured(
    plate                   : Plate,
    ruler                   : Ruler,
    { box, drawing, ruled } : { box: Element, drawing: SVGSVGElement, ruled: Element }
  ): Layout {
    const matrix = drawing.getScreenCTM()
    if (!matrix?.a) return new Layout(plate)
    const frame              = box.getBoundingClientRect()
    const shown              = drawing.getBoundingClientRect()
    const held               = ruled.getBoundingClientRect()
    const [, , across, down] = ruler.box
    const scale              = Math.min(held.width / across, held.height / down)
    return new Layout(plate, {
      box   : [frame.width, frame.height],
      plate : { scale: matrix.a, x: matrix.e - frame.left, y: matrix.f - frame.top },
      size  : [shown.width, shown.height],

      ruler: {
        scale : scale,
        x     : held.left - frame.left + (held.width - across * scale) / 2,
        y     : held.top - frame.top + (held.height - down * scale) / 2
      }
    })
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
   * Where a point of the plate stands in the box the fan is drawn over.
   */
  placed(point: svg.Point): svg.Point {
    return mapped(this.#measures.plate, point)
  }

  /**
   * The radius of a place's ring for its `order`-th pass, counting the first
   * as 0, in the plate's units.
   */
  ring(order: number): number {
    return (this.#marks.ring + this.#marks.step * order) * this.unit * this.shrink
  }

  /**
   * Where a point of the ruler stands in the box the fan is drawn over.
   */
  ruled(point: svg.Point): svg.Point {
    return mapped(this.#measures.ruler, point)
  }
}
