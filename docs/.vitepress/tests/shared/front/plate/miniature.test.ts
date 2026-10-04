import { describe, expect, it } from 'vitest'

import { Miniature, type RowKind } from '../../../../lib/shared/front/plate/miniature.ts'
import { type Block, SHAPE }       from '../../../../lib/shared/front/plate/schemas.ts'

/**
 * A page with a title, two sections under their headings, and the plate's
 * drawing in the second.
 */
const PAGE: readonly Block[] = [
  { anchor: 'page', kind: 'h1', size: 1, text: 'The Page' },
  { kind: 'paragraph', size: 3 },
  { anchor: 'first', kind: 'h2', size: 1, text: 'First' },
  { kind: 'list', size: 2 },
  { kind: 'table', size: 4 },
  { anchor: 'second', kind: 'h2', size: 1, text: 'Second' },
  { kind: 'paragraph', size: 9 },
  { kind: 'figure', lit: true, size: 1 },
  { kind: 'fence', size: 30 }
]
/**
 * A shorter page whose drawing stands under its title, ahead of its one other
 * heading.
 */
const SHORT: readonly Block[] = [
  { anchor: 'short', kind: 'h1', size: 1, text: 'Short' },
  { kind: 'figure', lit: true, size: 1 },
  { anchor: 'after', kind: 'h3', size: 1, text: '<code>After</code>' }
]

const page  = Miniature.of(PAGE)
const short = Miniature.of(SHORT)
const ends  = (map: Miniature): number[] => map.rows.map(row => row.y + row.h)

describe('a miniature of a page', () => {
  it.each([page, short])('lays its rows down in the page’s order between the margins', map => {
    const tops = map.rows.map(row => row.y)
    expect(tops).toStrictEqual(tops.toSorted((one, other) => one - other))
    expect(tops[0]).toBe(SHAPE.margin)
    expect(Math.max(...ends(map))).toBeLessThanOrEqual(SHAPE.height - SHAPE.margin)
  })

  it('draws each block as its kind, a heading’s bar, a run of words, a box, and the lit box', () => {
    expect(page.rows.map(row => row.kind))
      .toStrictEqual(['head', 'text', 'head', 'text', 'box', 'head', 'text', 'lit', 'box'])
  })

  it('stretches a run of words with its lines and a box with its rows, each to its widest', () => {
    const { line, boxed } = SHAPE
    expect(page.rowsOf('text').map(row => row.w))
      .toStrictEqual([line.least + 3 * line.grow, line.least + 2 * line.grow, line.most])
    expect(page.rowsOf('box').map(row => row.h).toSorted())
      .toStrictEqual([boxed.least + 4 * boxed.line, boxed.most].toSorted())
  })
})

describe('a miniature’s headings', () => {
  it('divides the miniature among its headings, each stretch running to the next', () => {
    expect(page.heads.map(head => [head.anchor, head.text])).toStrictEqual([
      ['page', 'The Page'], ['first', 'First'], ['second', 'Second']
    ])
    expect(page.heads.map(head => head.end)).toStrictEqual([
      ...page.heads.slice(1).map(head => head.y), SHAPE.height - SHAPE.margin
    ])
  })

  it.each([
    { map: page,  opening: false, under: 2 },
    { map: short, opening: true,  under: 0 }
  ])('lights the drawing’s box under the heading it sits beneath', ({ map, opening, under }) => {
    expect([map.lit.head, map.held, map.opening]).toStrictEqual([under, map.heads[under], opening])
    expect(map.lit.h).toBe(SHAPE.boxed.figure)
  })

  it.each([0, 1, 2])('gives the stretch heading %i opens as where it starts and how far it runs', head => {
    const { end, y } = page.heads[head]!
    expect(page.span(head)).toStrictEqual({ h: end - y, y })
  })

  it.each([
    { at: 'above its first heading', expected: 0, y: 0 },
    { at: 'on the second heading',   expected: 1, y: page.heads[1]!.y },
    { at: 'inside the last stretch', expected: 2, y: 96 }
  ])('finds the stretch a point falls in $at', ({ expected, y }) => {
    expect(page.headAt(y)).toBe(expected)
  })
})

describe('a miniature between two pages', () => {
  it.each<{ kind: RowKind, share: number, stands: Miniature }>([
    { kind: 'head', share: 0, stands: page  },
    { kind: 'head', share: 1, stands: short },
    { kind: 'lit',  share: 0, stands: page  },
    { kind: 'lit',  share: 1, stands: short }
  ])('stands each $kind row on one page or the other at a share of $share', ({ kind, share, stands }) => {
    const shaped = (map: Miniature) => map.rowsOf(kind).flatMap(row => [row.y, row.h, row.w])
    expect(shaped(page.toward(short, share)).slice(0, shaped(stands).length))
      .toStrictEqual(shaped(stands).map(value => expect.closeTo(value, 9)))
  })

  it('grows a row only one page holds from nothing at the foot', () => {
    const grown = short.toward(page, 0).rowsOf('text')
    expect(grown.map(row => [row.y, row.h, row.w]))
      .toStrictEqual(grown.map(() => [SHAPE.height - SHAPE.margin, 0, 0]))
  })

  it('moves each row halfway at half the share, and takes the headings of the page it moves to', () => {
    const half = page.toward(short, 0.5)
    expect(half.lit.y).toBeCloseTo((page.lit.y + short.lit.y) / 2, 9)
    expect(half.heads).toBe(short.heads)
  })
})
