import stamp from '../../../../../docs/.vitepress/lib/rendered/stamp.svg?raw'

import measured from '../../../../../docs/.vitepress/lib/rendered/title.json' with { type: 'json' }

import * as svg                 from '@tidemark/kit/drawing'
import { describe, expect, it } from 'vitest'

import { badge, column } from '../../../../../docs/.vitepress/lib/shared/front/team/badge.ts'
import { DISK }          from '../../../../../docs/.vitepress/lib/shared/front/team/schemas.ts'
import { SIDES }         from '../../../../../docs/.vitepress/lib/shared/front/team/stage.ts'
import * as markup       from '../../../common/harness/markup.ts'

/**
 * Each column of names, as the end of each name its letters set flush to the
 * plumb line, the x every name is set at, the left edge of the column's box,
 * and the way a name runs from its flush end, back from the line or on.
 */
const COLUMNS = [
  {
    anchor : 'end',
    flush  : DISK.roll.across - DISK.roll.inset,
    left   : DISK.size / 2 - DISK.roll.within - DISK.roll.across,
    runs   : -1,
    side   : 'authors'
  },
  {
    anchor : 'start',
    flush  : DISK.roll.inset,
    left   : DISK.size / 2 + DISK.roll.within,
    runs   : 1,
    side   : 'partners'
  }
] as const
/**
 * The names each column calls in the section, three to a side.
 */
const NAMES   = ['Kaylee', 'Emma', 'James']
const PARTIES = [
  { called: 'Ada', label: 'Ada', name: 'Ada Lovelace', place: 'Roux Institute', role: 'Author' },
  { called: 'Lab', label: 'The lab', name: 'The Lab', place: 'With NERACOOS', role: 'Gauge network' }
]
/**
 * How many names a column calls beside how many the longer column calls, a
 * lone name alone and beside a longer column among them.
 */
const SPREAD = [[1, 1], [1, 3], [2, 3], [3, 3], [4, 4]]
  .map(([count, rows]) => ({ count: count!, rows: rows! }))
const STAMPING = {
  address     : 'tidemark.fyi',
  affiliation : ['Roux Institute', 'Northeastern University'] as const,
  parties     : PARTIES
}
const DRAWN = badge(STAMPING)
const HELD  = markup.elementsIn(DRAWN)

/**
 * How far a point stands from the disk's middle, and how many degrees round
 * from the top it stands, clockwise.
 */
const polar = (x: number, y: number, middle = DISK.size / 2): [radius: number, degrees: number] =>
  [Math.hypot(x - middle, y - middle), Math.atan2(x - middle, middle - y) / svg.DEGREE]

const partOf = (named: string) => markup.partOf(HELD, named)

/**
 * The lines a reading of the rim stamps over the top and along the foot, read
 * from the reading `say` names.
 */
const said = (say: string): string[] =>
  markup.wordsIn(HELD, markup.carrying(HELD, 'data-say', say).node, 'textPath')

describe('the badge’s rim', () => {
  it.each([
    { part: 'tr-disk-face',  radius: DISK.face },
    { part: 'tr-disk-lip',   radius: DISK.lip },
    { part: 'tr-disk-inner', radius: DISK.inner }
  ])('rings the $part at radius $radius about the middle of its box', ({ part, radius }) => {
    expect(markup.placed(partOf(part), 'cx', 'cy', 'r')).toStrictEqual([DISK.size / 2, DISK.size / 2, radius])
    expect(markup.attributeOf(HELD[0]!.node, 'viewBox')).toBe(`0 0 ${DISK.size} ${DISK.size}`)
  })

  // The foot's path reaches its span either side of the bottom, which is 180 less it either side of the top.
  it.each([
    { id: 'tm-disk-names', over: 1, radius: DISK.names.radius, reach: DISK.names.span },
    { id: 'tm-disk-foot',  over: 0, radius: DISK.foot.radius,  reach: 180 - DISK.foot.span }
  ])('runs $id at radius $radius, $reach degrees either side of the top', ({ id, over, radius, reach }) => {
    const arc                                  = markup.carrying(HELD, 'id', id).node
    const [x0, y0, r, , , large, turn, x1, y1] = markup.numbersOf(markup.attributeOf(arc, 'd'))
    const ends                                 = [polar(x0!, y0!), polar(x1!, y1!)]
    expect(r).toBe(radius)
    expect(ends.map(([from, degrees]) => [Math.round(from * 10) / 10, Math.round(degrees)]))
      .toStrictEqual([[radius, -reach], [radius, reach]])
    expect([large, turn]).toStrictEqual([over, over])
  })

})

describe('the badge’s readings', () => {
  it('reads the affiliation over the top and along the foot while no party is held', () => {
    expect(said('rest')).toStrictEqual(STAMPING.affiliation.map(words => words.toUpperCase()))
  })

  it('marks the affiliation’s reading shown and every party’s hidden until the section shows it', () => {
    const readings = HELD.filter(one => markup.classesOf(one.node).includes('tr-disk-reading'))
    expect(readings.map(one => ['data-say', 'data-shown'].map(name => markup.attributeOf(one.node, name))))
      .toStrictEqual([['rest', ''], ...PARTIES.map((_, at) => [String(at), undefined])])
  })

  it.each(PARTIES.map((party, at) => ({ ...party, at: String(at) })))(
    'reads $role over the top and $place along the foot while party $at is held',
    ({ at, place, role }) => {
      expect(said(at)).toStrictEqual([role.toUpperCase(), place.toUpperCase()])
    })

  it('centers every reading just past halfway along its path, since trailing spacing pulls it back', () => {
    const along  = HELD.filter(one => one.node.tag === 'textPath')
    const placed = along.map(one => ['startOffset', 'text-anchor']
      .map(name => markup.attributeOf(one.node, name))
      .join(' '))
    expect(new Set(placed)).toStrictEqual(new Set([`${DISK.centered}% middle`]))
    expect(along).toHaveLength((PARTIES.length + 1) * 2)
  })

  it('stamps every line of its lettering in the rim’s letters', () => {
    const lines = HELD.filter(one => markup.classesOf(one.node).includes('tr-disk-rim'))
    const set   = lines.map(one => ['font-size', 'letter-spacing']
      .map(name => markup.attributeOf(one.node, name))
      .join(' '))
    expect(new Set(set)).toStrictEqual(new Set([`${DISK.letters.size} ${DISK.letters.spacing}em`]))
  })

  it('sets a dot either side of the top on its own radius', () => {
    const dots = markup.partsOf(HELD, 'tr-disk-dot')
      .map(dot => polar(...markup.placed(dot, 'cx', 'cy') as [number, number]))
    expect(dots.map(([radius, degrees]) => [Math.round(radius), Math.round(degrees)]))
      .toStrictEqual([[DISK.dots.radius, -DISK.dots.at], [DISK.dots.radius, DISK.dots.at]])
  })

})

describe('the stamping inside the badge’s rim', () => {
  it('nests the stamped wordmark with its ink centered at its height, without the hero’s sheet', () => {
    const mark          = partOf('tr-disk-mark')
    const box           = /viewBox="([^"]+)"/u.exec(stamp)![1]!
    const { ink }       = measured
    const scale         = DISK.mark.width / ink.wide
    const [x, y, width] = markup.placed(mark, 'x', 'y', 'width')
    expect(markup.attributeOf(mark, 'viewBox')).toBe(box)
    expect(width).toBeCloseTo(markup.numbersOf(box)[2]! * scale, 1)
    expect([x! + (ink.x0 + ink.x1) / 2 * scale, y! + (ink.y0 + ink.y1) / 2 * scale].map(Math.round))
      .toStrictEqual([DISK.size / 2, DISK.mark.y])
    expect(DRAWN).not.toContain('<style')
  })

  it('stamps the address under the wordmark in capitals', () => {
    expect(markup.placed(partOf('tr-disk-address'), 'x', 'y')).toStrictEqual([DISK.address.x, DISK.address.y])
    expect(DRAWN).toContain('>TIDEMARK.FYI</text>')
  })

  it('hangs the plumb line down the middle above its bob', () => {
    expect(markup.numbersOf(markup.attributeOf(partOf('tr-disk-plumb'), 'd')))
      .toStrictEqual([DISK.size / 2, DISK.plumb.from, DISK.plumb.to])
    expect(markup.placed(partOf('tr-disk-bob'), 'cx', 'cy', 'r'))
      .toStrictEqual([DISK.size / 2, DISK.plumb.y, DISK.plumb.bob])
  })

  it('reads as one image named for what it stamps at rest, which says every line of its lettering', () => {
    expect(['role', 'aria-label'].map(name => markup.attributeOf(HELD[0]!.node, name))).toStrictEqual([
      'img',
      'A benchmark disk stamped with Roux Institute and Northeastern University around its rim '
      + 'and the wordmark over tidemark.fyi'
    ])
    expect(new Set(HELD.filter(one => one.node.tag === 'text')
      .map(one => markup.attributeOf(one.node, 'aria-hidden')))).toStrictEqual(new Set(['true']))
  })
})

describe('the columns of names laid over the badge', () => {
  const { across, down, size } = DISK.roll

  it.each(COLUMNS)('lays the $side column beside the plumb line, flush to it', columned => {
    const { anchor, flush, left, side } = columned
    const laid                          = column(NAMES, side)
    const placed                        = [left, DISK.roll.top, across, down]
      .map(value => svg.percent(value / DISK.size))
    expect([laid.anchor, laid.box, laid.placed]).toStrictEqual([anchor, [0, 0, across, down], placed])
    expect([laid.size, laid.spacing]).toStrictEqual([size, DISK.roll.spacing])
    expect(new Set(laid.calls.map(call => call.x))).toStrictEqual(new Set([flush]))
  })

  it.each(SIDES)('calls the first name at the top of the %s column and the last at its foot', side => {
    const [first, , last] = column(NAMES, side).calls
    const centered        = [first!, last!].map(call => call.y - size * DISK.roll.drop)
    expect(centered).toEqual([size / 2, down - size / 2].map(y => expect.closeTo(y, 6)))
  })

  it.each(SPREAD.flatMap(spread => SIDES.map(side => ({ ...spread, side }))))(
    'centers $count names down the $side column, one pitch apart as a column of $rows sets them',
    ({ count, rows, side }) => {
      const pitch    = (down - size) / Math.max(rows - 1, 1)
      const centered = column(['Ada', 'Grace', 'Hedy', 'Mary'].slice(0, count), side, rows).calls
        .map(call => call.y - size * DISK.roll.drop)
      const expected = centered.map((_, at) => down / 2 + (at - (count - 1) / 2) * pitch)
      expect(centered).toEqual(expected.map(y => expect.closeTo(y, 6)))
    })

  it.each(SIDES)('tiles the %s column in one row per name, each taking the pointer for its name', side => {
    expect(column(NAMES, side).calls.map(call => call.row))
      .toStrictEqual(NAMES.map((_, at) => [0, at * down / NAMES.length, across, down / NAMES.length]))
  })

  it.each(COLUMNS)('rules each name of the $side column as wide as its letters run, from its flush end',
    ({ flush, runs, side }) => {
      const { advance } = DISK.letters
      const { spacing } = DISK.roll
      const ends        = NAMES.map(name => size * (name.length * (advance + spacing) - spacing))
        .map(wide => [flush, flush + runs * wide]
          .toSorted((one, other) => one - other)
          .map(end => Number(svg.fmt(end))))
      expect(column(NAMES, side).calls.map(call => markup.numbersOf(String(call.rule.d)).filter((_, at) => at !== 1)))
        .toStrictEqual(ends)
    })
})
