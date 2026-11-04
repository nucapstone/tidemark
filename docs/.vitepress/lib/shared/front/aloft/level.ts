import * as svg from '@tidemark/kit/drawing'

/**
 * Whether a contour at `height` stands out among the others, as the talk marks
 * its index lines, each 500 m of height and the shelf's own depths.
 */
const indexed = (height: number): boolean => height % 500 === 0 || height === -100 || height === -200

/**
 * One level of the terrain the plate's ground can show, read off the depth and
 * height grid: a step tinting all the water deeper than `height` or all the
 * land higher than it, or a contour line along it.
 */
export class Level {
  readonly height : number
  readonly kind   : 'contour' | 'step'

  constructor(kind: Level['kind'], height: number) {
    this.height = height
    this.kind   = kind
  }

  /**
   * The name the level's path goes by, in a drawing and in the file the site
   * serves for it.
   */
  get name(): string {
    return `${this.kind}${this.height}`
  }

  /**
   * Which of the land and the sea the level stands over.
   */
  get side(): 'land' | 'sea' {
    return this.height < 0 ? 'sea' : 'land'
  }

  /**
   * The classes the level's paint goes by, by its kind and its side.
   */
  get classes(): string {
    if (this.kind === 'step') return `tm-terrain-step tm-terrain-${this.side}-step`
    const line = indexed(this.height) ? 'tm-terrain-line tm-terrain-index' : 'tm-terrain-line'
    return `${line} tm-terrain-${this.side}-line`
  }

  /**
   * The level as the plate's ground draws it, its path named after `place`, the
   * address its name follows.
   */
  used(place: string): string {
    return svg.el('use', { class: this.classes, href: `${place}${this.name}` })
  }
}
