import { lerp }     from '../../svg.ts'
import * as schemas from './schemas.ts'

/**
 * One heading of a page as the miniature draws it, by its words and its anchor,
 * beside the stretch of the miniature it opens, from `y` down to `end`.
 */
export interface Head {
  anchor : string
  end    : number
  text   : string
  y      : number
}

/**
 * One bar or box of the miniature, `w` across and `h` deep at `y` down, under
 * the heading at `head` among the miniature's headings, where the box holding
 * the plate's own drawing takes the kind `lit`.
 */
export interface Row {
  h    : number
  head : number
  kind : RowKind
  w    : number
  y    : number
}

/**
 * Whether a row is a heading's bar, a paragraph's or a list's, a box, or the
 * box holding the plate's drawing.
 */
export type RowKind = (typeof ROW_KINDS)[number]

export const ROW_KINDS = ['box', 'head', 'lit', 'text'] as const

/**
 * Where a row stands at the foot of a miniature laid out at `shape`, which is
 * where a row the page lacks grows from.
 */
export const footOf = (shape: schemas.Shape): number => shape.height - shape.margin

/**
 * A miniature of one page, every block a bar or a box at its place down the
 * page, beside the headings that divide it. It is laid in a box of one size
 * whatever the page's length, so the locator holding it never changes size.
 */
export class Miniature {
  readonly heads : readonly Head[]
  readonly rows  : readonly Row[]

  constructor(rows: readonly Row[], heads: readonly Head[]) {
    this.heads = heads
    this.rows  = rows
  }

  /**
   * Lays a page's blocks down the miniature in the order the page sets them,
   * then spreads them to fill its height between its margins.
   */
  static of(blocks: readonly schemas.Block[], shape: schemas.Shape = schemas.SHAPE): Miniature {
    const { boxed, heads: level, line, margin } = shape
    const rows: Row[]                           = []
    const heads: Head[]                         = []
    let y                                       = margin
    for (const block of blocks) {
      const head = heads.length - 1
      if ('anchor' in block) {
        const { height, step, width } = level[block.kind]
        heads.push({ anchor: block.anchor, end: 0, text: block.text, y })
        rows.push({ h: height, head: head + 1, kind: 'head', w: width, y })
        y += step
      } else if (block.kind === 'paragraph' || block.kind === 'list') {
        const w = Math.min(line.most, line.least + block.size * line.grow)
        rows.push({ h: line.height, head, kind: 'text', w, y })
        y += line.step
      } else {
        const h = block.kind === 'figure'
          ? boxed.figure
          : Math.min(boxed.most, boxed.least + block.size * boxed.line)
        rows.push({ h, head, kind: block.lit ? 'lit' : 'box', w: boxed.width, y })
        y += h + boxed.gap
      }
    }
    const scale  = (shape.height - 2 * margin) / (y - margin)
    const placed = (at: number): number => margin + (at - margin) * scale
    for (const row of rows) row.y = placed(row.y)
    for (const [index, head] of heads.entries()) {
      head.end = placed(heads[index + 1]?.y ?? y)
      head.y   = placed(head.y)
    }
    return new Miniature(rows, heads)
  }

  /**
   * The heading over the stretch of the page the drawing sits in.
   */
  get held(): Head {
    return this.heads[this.lit.head]!
  }

  /**
   * The box holding the plate's drawing.
   */
  get lit(): Row {
    return this.rows.find(row => row.kind === 'lit')!
  }

  /**
   * Whether the drawing sits in the page's opening, above every heading but the
   * page's title.
   */
  get opening(): boolean {
    return this.lit.head === 0
  }

  /**
   * Which of the miniature's headings opens the stretch that `y` falls in, the
   * first wherever `y` stands above them all.
   */
  headAt(y: number): number {
    return Math.max(0, this.heads.findLastIndex(head => head.y <= y))
  }

  /**
   * Every row of `kind`, in the order the page sets them.
   */
  rowsOf(kind: RowKind): Row[] {
    return this.rows.filter(row => row.kind === kind)
  }

  /**
   * The stretch the heading at `head` opens, or the one holding the plate's
   * drawing where no `head` is given, as where it starts and how far down it
   * runs.
   */
  span(head = this.lit.head): { h: number, y: number } {
    const { end, y } = this.heads[head]!
    return { h: end - y, y }
  }

  /**
   * The miniature `share` of the way from this one to `other`, where each row
   * moves toward the row of its kind at the same place among `other`'s, and a
   * row either lacks grows from nothing at the foot of the miniature.
   */
  toward(other: Miniature, share: number, shape: schemas.Shape = schemas.SHAPE): Miniature {
    const foot: Row = { h: 0, head: 0, kind: 'text', w: 0, y: footOf(shape) }
    const rows      = ROW_KINDS.flatMap(kind => {
      const [from, to] = [this.rowsOf(kind), other.rowsOf(kind)]
      return Array.from({ length: Math.max(from.length, to.length) }, (_, index) => {
        const [was, now] = [from[index] ?? { ...foot, kind }, to[index] ?? { ...foot, kind }]
        return {
          h    : lerp(was.h, now.h, share),
          head : now.head,
          kind : kind,
          w    : lerp(was.w, now.w, share),
          y    : lerp(was.y, now.y, share)
        }
      })
    })
    return new Miniature(rows, other.heads)
  }
}
