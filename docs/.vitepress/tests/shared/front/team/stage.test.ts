import { range, sort } from 'd3-array'

import { describe, expect, it } from 'vitest'

import { ROLL }   from '../../../../lib/shared/front/team/schemas.ts'
import * as stage from '../../../../lib/shared/front/team/stage.ts'

/**
 * A box in the section's own units, as how far across and how far down it
 * runs.
 */
type Box = readonly [across: number, down: number]

/**
 * One layout the section takes, the custom properties naming it, the size of
 * its badge and of each coin, and the axis a side centers on the badge along,
 * down on a laptop and across on a phone.
 */
interface Layout {
  badge    : number
  centered : 0 | 1
  coin     : number
  layout   : 'laptop' | 'phone'
}

const LAYOUTS: readonly Layout[] = [
  { badge: ROLL.wide.badge, centered: 1, coin: ROLL.wide.coin, layout: 'laptop' },
  { badge: ROLL.narrow.badge, centered: 0, coin: ROLL.narrow.coin, layout: 'phone' }
]
/**
 * The section staged for the three authors the citation names beside each
 * count of partners from one to four, so a partner added later lays out with
 * no change to the stage.
 */
const STAGED = [1, 2, 3, 4].map(partners => ({ partners, staged: new stage.Stage({ authors: 3, partners }) }))
/**
 * Each count of partners on each layout.
 */
const LAID = STAGED.flatMap(one => LAYOUTS.map(layout => ({ ...one, ...layout })))
/**
 * Each side of each count of partners on each layout.
 */
const SIDED = LAID.flatMap(one => stage.SIDES.map(side => ({ ...one, side })))
/**
 * The section as the team section stages it, three authors and two partners.
 */
const STAGE = new stage.Stage({ authors: 3, partners: 2 })
/**
 * Every party the section stages, in the order it names them.
 */
const PARTIES = stage.SIDES.flatMap(side => STAGE.membersOf(side))

/**
 * The box `staged` lays `layout` out in, in its own units, read back from the
 * properties it sizes the section's box by, since a laptop's box grows across
 * and a phone's down to hold the longer side.
 */
function boxOf(staged: stage.Stage, { layout }: Layout): Box {
  const across = layout === 'laptop' ? staged.boxed['--tm-team-laptop-widest']! : ROLL.narrow.box[0]
  return [across, across / staged.boxed[`--tm-team-${layout}-box`]!]
}

/**
 * Each of `values` as a matcher that passes any number within a twentieth of
 * it, as near as a share written to a thousandth of a percent places a part.
 */
const near = (values: readonly number[]) => values.map(value => expect.closeTo(value, 1))

/**
 * Where each coin on `side` stands on `layout` once its side is out.
 */
const outOn = (staged: stage.Stage, layout: Layout, side: stage.Side): number[][] =>
  staged.membersOf(side).map(index => standing(staged, staged.coin(index, side), layout))

/**
 * How far apart the middles of `one` and `other` stand.
 */
const span = (one: readonly number[], other: readonly number[]): number =>
  Math.hypot(one[0]! - other[0]!, one[1]! - other[1]!)

/**
 * Where a part's middle stands in its layout's own units, and the scale it
 * stands at, read back from the custom properties `styled` places it by.
 */
function standing(staged: stage.Stage, styled: Record<string, number | string>, layout: Layout): number[] {
  const [across, down] = boxOf(staged, layout)
  const read           = (name: string): number => Number(String(styled[`--tm-team-${layout.layout}-${name}`])
    .replace('%', ''))
  const size           = read('across') / 100 * across
  return [
    (read('left') + read('across') / 2) / 100 * across + read('x') / 100 * size,
    (read('top') + read('down') / 2) / 100 * down + read('y') / 100 * size,
    read('scale')
  ]
}

describe('the two sides', () => {
  it.each(STAGED)('numbers the authors first and the $partners partners after them, each party once',
    ({ partners, staged }) => {
      expect(stage.SIDES.flatMap(side => staged.membersOf(side))).toStrictEqual(range(3 + partners))
      expect(range(3 + partners).map(index => staged.sideOf(index))).toStrictEqual([
        'authors', 'authors', 'authors', ...Array.from({ length: partners }, () => 'partners')
      ])
    })

  it.each(STAGED)('names the longer side’s count beside $partners partners', ({ partners, staged }) => {
    expect(staged.longest).toBe(Math.max(3, partners))
  })
})

describe('where the badge stands', () => {
  it.each(STAGED.slice(0, 3))(
    'sizes the section’s box as declared beside $partners partners, the authors the longer side or as long',
    ({ staged }) => {
      expect(staged.boxed).toStrictEqual({
        '--tm-team-laptop-box'    : ROLL.wide.box[0] / ROLL.wide.box[1],
        '--tm-team-laptop-widest' : ROLL.wide.box[0],
        '--tm-team-phone-box'     : ROLL.narrow.box[0] / ROLL.narrow.box[1],
        '--tm-team-phone-widest'  : ROLL.narrow.widest
      })
    })

  it('grows a laptop’s box across and a phone’s down to hold four partners', () => {
    const [laptop, phone] = LAYOUTS.map(layout => boxOf(STAGED[3]!.staged, layout))
    expect([laptop![0] > ROLL.wide.box[0], laptop![1], phone![0], phone![1] > ROLL.narrow.box[1]])
      .toStrictEqual([true, ROLL.wide.box[1], ROLL.narrow.box[0], true])
  })

  it.each(STAGED.flatMap(one => stage.STATES.map(state => ({ ...one, state }))))(
    'holds the badge at the middle of a laptop’s box with the section at $state beside $partners partners',
    ({ staged, state }) => {
      const [across, down] = boxOf(staged, LAYOUTS[0]!)
      expect(standing(staged, staged.badge(state), LAYOUTS[0]!)).toEqual(near([across / 2, down / 2, 1]))
    })

  it('grows the badge above the middle of a phone’s box at rest', () => {
    const { box: [across, down], grown, lift } = ROLL.narrow
    expect(standing(STAGE, STAGE.badge('rest'), LAYOUTS[1]!))
      .toEqual(near([across / 2, down / 2 - lift, grown]))
  })

  it.each(stage.SIDES)('raises the badge to the top of a phone’s box while the %s are out', side => {
    const { badge, box: [across], top } = ROLL.narrow
    expect(standing(STAGE, STAGE.badge(side), LAYOUTS[1]!)).toEqual(near([across / 2, badge / 2 + top, 1]))
  })
})

describe('where each coin stands out', () => {
  it.each(LAID)('stands each coin whole, at full size, inside a $layout’s box beside $partners partners',
    ({ staged, ...layout }) => {
      const [across, down] = boxOf(staged, layout)
      const half           = layout.coin / 2
      const placed         = stage.SIDES.flatMap(side => outOn(staged, layout, side))
      const margins        = placed
        .flatMap(([x, y]) => [x! - half, across - half - x!, y! - half, down - half - y!])
      expect(Math.min(...margins)).toBeGreaterThanOrEqual(-0.05)
      expect(new Set(placed.map(([, , scale]) => scale))).toStrictEqual(new Set([1]))
    })

  it.each(SIDED)('keeps each coin of the $side a coin apart on a $layout beside $partners partners',
    ({ side, staged, ...layout }) => {
      const placed = outOn(staged, layout, side)
      const apart  = placed.flatMap((one, at) => placed.slice(at + 1).map(other => span(one, other)))
      expect(Math.min(Infinity, ...apart)).toBeGreaterThanOrEqual(layout.coin)
    })

  it.each(SIDED)('centers the $side on the badge on a $layout beside $partners partners',
    ({ side, staged, ...layout }) => {
      const reach  = outOn(staged, layout, side).map(point => point[layout.centered]!)
      const middle = boxOf(staged, layout)[layout.centered] / 2
      expect((Math.min(...reach) + Math.max(...reach)) / 2).toBeCloseTo(middle, 1)
    })

  it.each(SIDED)('reads the $side row by row from the left on a $layout beside $partners partners',
    ({ side, staged, ...layout }) => {
      const placed = outOn(staged, layout, side)
      expect(sort(placed, point => Math.round(point[1]!), point => point[0]!)).toStrictEqual(placed)
    })

  it.each(SIDED.filter(one => one.layout === 'laptop'))(
    'stands the nearest coins of the $side clear of the badge’s edge on a laptop beside $partners partners',
    ({ side, staged, ...layout }) => {
      const [x, y]  = standing(staged, staged.badge(side), layout)
      const reaches = outOn(staged, layout, side).map(([cx, cy]) => Math.hypot(cx! - x!, cy! - y!))
      expect(Math.min(...reaches)).toBeCloseTo(ROLL.wide.badge / 2 + ROLL.wide.coin / 2 + ROLL.wide.clear, 1)
    })
})

describe('where each coin waits', () => {
  it.each(stage.STATES)('holds a coin behind the badge at a share of its size while its side is not out (%s)',
    state => {
      const behind = PARTIES.filter(index => STAGE.sideOf(index) !== state)
        .flatMap(index => LAYOUTS.map(layout => standing(STAGE, STAGE.coin(index, state), layout)[2]))
      expect(new Set(behind)).toStrictEqual(new Set([ROLL.shut.scale]))
    })

  it.each(PARTIES)('waits coin %i behind a laptop’s badge a share of the way toward its place', index => {
    const [across, down] = ROLL.wide.box
    const [toX, toY]     = standing(STAGE, STAGE.coin(index, STAGE.sideOf(index)), LAYOUTS[0]!)
    expect(standing(STAGE, STAGE.coin(index, 'rest'), LAYOUTS[0]!)).toEqual(near([
      across / 2 + (toX! - across / 2) * ROLL.shut.share,
      down / 2 + (toY! - down / 2) * ROLL.shut.share,
      ROLL.shut.scale
    ]))
  })

  it('counts the coins of its side that come out ahead of and after each, the nearest first', () => {
    const counted = PARTIES.map(index => STAGE.coin(index, 'rest'))
    expect(counted.map(one => [one['--tm-team-ahead'], one['--tm-team-after']])).toStrictEqual([
      [2, 0], [0, 2], [1, 1], [1, 0], [0, 1]
    ])
  })
})
