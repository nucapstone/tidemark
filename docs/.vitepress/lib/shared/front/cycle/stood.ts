import type * as svg from '@tidemark/kit/drawing'

/**
 * Where the widget's parts stand inside its own border, in pixels, measured once the
 * page has laid it out: the box's size, how many pixels one of the plate's units
 * spans, the corners of the plate's drawing and of the ruler's, and how many
 * pixels one of the ruler's units spans.
 */
export class Stood {
  readonly fit   : number
  readonly plate : svg.Point
  readonly ruler : svg.Point
  readonly scale : number
  readonly size  : svg.Point

  constructor(size: svg.Point, scale: number, plate: svg.Point, ruler: svg.Point, fit = 1) {
    this.fit   = fit
    this.plate = plate
    this.ruler = ruler
    this.scale = scale
    this.size  = size
  }

  /**
   * Where the widget's parts stand as the page lays them out, or nothing where
   * the page has not laid the plate's drawing out yet. A ruler drawn `width` units
   * wide in a narrower element scales down to that element's width and stands
   * centered in its height.
   */
  static measured(box: Element, drawing: SVGSVGElement, ruled: Element, width: number): Stood | undefined {
    const matrix = drawing.getScreenCTM()
    if (!matrix?.a) return undefined
    const { clientLeft, clientTop } = box
    // `clientWidth` and `clientHeight` round, where the sheet of lines fills the fractional box.
    const { height, left, top, width: wide } = box.getBoundingClientRect()
    const [x, y] = [left + clientLeft, top + clientTop]
    const ruler  = ruled.getBoundingClientRect()
    const fit    = ruler.width / width
    return new Stood(
      [wide - 2 * clientLeft, height - 2 * clientTop],
      matrix.a,
      [matrix.e - x, matrix.f - y],
      [ruler.left - x, ruler.top - y + ruler.height * (1 - fit) / 2],
      fit
    )
  }

  /**
   * The box the widget's lines are drawn in, one unit to a pixel.
   */
  get viewBox(): string {
    return `0 0 ${this.size[0]} ${this.size[1]}`
  }

  /**
   * Where a point on the plate stands in the widget's box.
   */
  plated([x, y]: svg.Point): svg.Point {
    return [this.plate[0] + this.scale * x, this.plate[1] + this.scale * y]
  }

  /**
   * Where a point in the ruler's own box stands in the widget's box.
   */
  ruled([x, y]: svg.Point): svg.Point {
    return [this.ruler[0] + this.fit * x, this.ruler[1] + this.fit * y]
  }
}
