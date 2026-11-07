import { figures }      from '../../common/listed.ts'
import * as svg         from '@tidemark/kit/drawing'
import { PALETTE }      from '../../identity/palette.ts'
import { PREVIEW }      from '../../preview/schemas.ts'
import type { Setting } from '../../preview/type.ts'
import type { Context } from './kit.ts'
import type { Shown }   from './shown.ts'

/**
 * Where the title block stands on the right of a card: its words' middle, the
 * baseline of the part struck over the name, the name as it is set and the
 * leading between its lines, its first line's baseline, and the page beneath
 * it with that baseline, beside the box the visual's drawing takes on the left.
 */
export interface Column {
  box    : svg.Box
  brow   : number
  first  : number
  lead   : number
  middle : number
  title  : Setting
  page?  : { y: number, words: string }
}

/**
 * The gutter the drawing's box stands short of the column, the card's margin,
 * and the column's width.
 */
const GUTTER = 52
const MARGIN = 36
/**
 * The room the title block and the stamp leave: the eyebrow's baseline above
 * the name's cap height, the gap either side of each hairline between the
 * stamp's fields, the name's leading as a share of its size, the page's
 * baseline above the foot, the name's last baseline above the page's or above
 * the foot where no page is set, the stamp's words above its values, the room
 * between the struck part and the visual's place in the sandbox, the room
 * between two values under one word, the room before the stamp's disk, and the
 * room the stamp stands short of the card's right edge.
 */
export const ROOM = { bare: 40, brow: 24, disk: 16, edge: 8, field: 14, lead: 1.1, page: 34, place: 16, set: 8, title: 42, word: 19 }
export const WIDTH = 320
/**
 * The card's foot and its right edge inside the margin, and the foot the name
 * stands up from, 22 pixels over the card's to give the stamp room.
 */
export const FOOT = PREVIEW.height - MARGIN - 2
const RIGHT  = PREVIEW.width - MARGIN - 4
const STOOD  = FOOT - 22

/**
 * Lays the column out for `shown`: the name set to the column's width and stood
 * up from its foot, the page above it where the visual's page is not its part,
 * the eyebrow over the name, and the box the drawing takes beside it.
 */
export function columned(shown: Shown, context: Context): Column {
  const middle = RIGHT - WIDTH / 2
  const title  = context.letters.setting(shown.name, 'title', { max: 56, min: 34, most: 2, width: WIDTH })
  const lead   = title.size * ROOM.lead
  const page   = shown.page === undefined ? undefined : { words: shown.page, y: STOOD - ROOM.page }
  const last   = (page ? page.y - ROOM.title : STOOD - ROOM.bare) - title.size * 0.18
  const first  = last - lead * (title.lines.length - 1)
  return {
    box    : [MARGIN + 4, MARGIN + 4, RIGHT - WIDTH - GUTTER - MARGIN - 4, FOOT - 22 - MARGIN - 4],
    brow   : first - title.size * 0.86 - ROOM.brow,
    first  : first,
    lead   : lead,
    middle : middle,
    page   : page,
    title  : title
  }
}

/**
 * The title block: the part of the site struck as the site strikes a stamp, a
 * word in small capitals framed in its own ink, before the visual's place in
 * the sandbox, then the name in the title's face, and the page beneath it.
 */
export function titled(shown: Shown, column: Column, context: Context): string[] {
  const { letters: { widthOf, words } } = context
  const { brow, first, lead, middle, page, title } = column
  const size   = 15
  const grown  = size / 10.5
  const part   = shown.part.toUpperCase()
  const place  = `${figures(shown.at)} OF ${shown.of}`
  const framed = widthOf(part, 'numerals', size, 0.14) + 14 * grown
  const left   = middle - (framed + ROOM.place + widthOf(place, 'numerals', size, 0.16)) / 2
  const struck = { face: 'numerals', fill: PALETTE.apricot, size, struck: true } as const
  return [
    svg.el('rect', {
      'fill'         : 'none',
      'height'       : size * 0.72 + 9 * grown,
      'rx'           : 3 * grown,
      'stroke'       : PALETTE.apricot,
      'stroke-width' : 1.5 * grown * 0.8,
      'width'        : framed,
      'x'            : left,
      'y'            : brow - size * 0.72 - 4 * grown
    }),
    words(part, [left + 7 * grown, brow], { ...struck, spacing: 0.14 }),
    words(place, [left + framed + ROOM.place, brow], { ...struck, spacing: 0.16 }),
    ...title.lines.map((line, k) => words(line, [middle, first + lead * k], { anchor: 'middle', face: 'title', fill: PALETTE.ground, size: title.size })),
    ...page ? [words(page.words, [middle, page.y], { anchor: 'middle', face: 'text', fill: PALETTE['toronto-pale'], size: 21 })] : []
  ]
}
