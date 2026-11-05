import * as svg                            from '@tidemark/kit/drawing'
import type { Kind }                       from '../../identity/faces.ts'
import type { Typeface, Fitting, Setting } from '../../preview/type.ts'

type Anchor = 'end' | 'middle' | 'start'

/**
 * How a run of words is set: where its baseline is anchored, whether it is
 * set in capitals, its face, its color, its size in pixels, the share of that
 * size added between each letter and the next, and whether it is struck a
 * touch heavier as a stamp strikes its lettering.
 */
interface Lettered {
  fill     : string
  size     : number
  anchor?  : Anchor
  caps?    : boolean
  face?    : Kind
  spacing? : number
  struck?  : boolean
}

/**
 * Each OpenType feature a face is set with on a card, where the title's face
 * takes its lining figures, since it sets old-style figures by default.
 */
const FEATURES: Readonly<Record<Kind, readonly string[]>> = { numerals: [], text: [], title: ['lnum'] }

/**
 * The words a card sets, each run drawn as the outline of its glyphs in the
 * faces the site's cards ship, measured as satori measures them, so the card
 * renders the same wherever it is drawn. Each method is a bound function, so a
 * drawing takes the ones it sets by name.
 */
export class Lettering {
  readonly #faces : Readonly<Record<Kind, Typeface>>

  constructor(faces: Readonly<Record<Kind, Typeface>>) {
    this.#faces = faces
  }

  /**
   * Words in the numerals' small capitals, as the site labels a drawing.
   */
  readonly caps = (
    content : string,
    at      : svg.Point,
    fill    : string,
    { anchor = 'start', size = 14, spacing = 0.1 }: { anchor?: Anchor, size?: number, spacing?: number } = {}
  ): string => this.words(content, at, { anchor, caps: true, face: 'numerals', fill, size, spacing })

  /**
   * A figure in the title's face, its baseline at `at`, over its caption's
   * lines in small capitals, the first in `hue` where one is given.
   */
  readonly figure = (
    value   : string,
    caption : readonly string[],
    [x, y]  : svg.Point,
    size    : number,
    ink     : string,
    quiet   : string,
    { anchor = 'start', hue, label = 14 }: { anchor?: Anchor, hue?: string, label?: number } = {}
  ): string => this.words(value, [x, y], { anchor, face: 'title', fill: ink, size })
    + caption.map((line, at) => this.caps(line, [x + (anchor === 'start' ? 3 : 0), y + label * 1.9 + at * label * 1.45],
      at === 0 && hue ? hue : quiet, { anchor, size: label })).join('')

  /**
   * Words in `face` at `size`, the plain labels a drawing sets.
   */
  readonly said = (
    content : string,
    at      : svg.Point,
    fill    : string,
    size    : number,
    face    : Kind   = 'text',
    anchor  : Anchor = 'start'
  ): string => this.words(content, at, { anchor, face, fill, size })

  /**
   * A title set at the largest size that fits every line within `fitting`, as
   * the site's cards set a title.
   */
  readonly setting = (content: string, face: Kind, fitting: Fitting): Setting =>
    this.#faces[face].setting(content, fitting)

  /**
   * How far `content` runs at `size` in `face`, `spacing` of that size added
   * between each letter and the next.
   */
  readonly widthOf = (content: string, face: Kind, size: number, spacing = 0): number =>
    this.#faces[face].width(content, size, size * spacing, FEATURES[face])

  /**
   * Words set with their baseline anchored at `at` as `how` sets them, drawn
   * as the outline of their glyphs.
   */
  readonly words = (content: string, [x, y]: svg.Point, how: Lettered): string => {
    const { anchor = 'start', caps = false, face = 'text', fill, size, spacing = 0, struck = false } = how
    const set   = caps ? content.toUpperCase() : content
    const width = this.widthOf(set, face, size, spacing)
    const start = x - (anchor === 'middle' ? width / 2 : anchor === 'end' ? width : 0)
    return svg.el('path', {
      d    : this.#faces[face].outline(set, [start, y], size, size * spacing, FEATURES[face]),
      fill : fill,
      ...struck ? { stroke: fill, 'stroke-width': svg.fixed(size * 0.03, 2) } : {}
    })
  }
}
