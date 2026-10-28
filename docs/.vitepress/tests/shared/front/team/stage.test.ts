import { describe, expect, it } from 'vitest'

import { ROLL }   from '../../../../lib/shared/front/team/schemas.ts'
import * as stage from '../../../../lib/shared/front/team/stage.ts'

/**
 * One layout the section takes, the custom properties naming it, the size of
 * its box, and the size of its badge and of each coin.
 */
interface Layout {
  badge  : number
  box    : readonly [across: number, down: number]
  coin   : number
  layout : string
}

const LAYOUTS: readonly Layout[] = [
  { badge: ROLL.wide.badge, box: ROLL.wide.box, coin: ROLL.wide.coin, layout: 'laptop' },
  { badge: ROLL.narrow.badge, box: ROLL.narrow.box, coin: ROLL.narrow.coin, layout: 'phone' }
]
const PARTIES = stage.SIDES.flatMap(stage.trioOf)
const STAGE   = new stage.Stage()
/**
 * Each trio on each layout.
 */
const TRIOS = LAYOUTS.flatMap(layout => stage.SIDES.map(side => ({ ...layout, side })))

/**
 * Each of `values` as a matcher that passes any number within a twentieth of
 * it, as near as a share written to a thousandth of a percent places a part.
 */
const near = (values: readonly number[]) => values.map(value => expect.closeTo(value, 1))

/**
 * The coin of the party at `index` once its trio is out, standing on `layout`.
 */
const out = (index: number, layout: Layout): number[] =>
  standing(STAGE.coin(index, stage.sideOf(index)), layout)

/**
 * Where a part's middle stands in its layout's own units, and the scale it
 * stands at, read back from the custom properties `styled` places it by.
 */
function standing(styled: Record<string, number | string>, { box, layout }: Layout): number[] {
  const [across, down] = box
  const read           = (name: string): number => Number(String(styled[`--tm-team-${layout}-${name}`])
    .replace('%', ''))
  const size           = read('across') / 100 * across
  return [
    (read('left') + read('across') / 2) / 100 * across + read('x') / 100 * size,
    (read('top') + read('down') / 2) / 100 * down + read('y') / 100 * size,
    read('scale')
  ]
}

describe('the two trios', () => {
  it.each(stage.SIDES)('numbers the trio of the %s in the order the section names it', side => {
    expect(stage.trioOf(side).map(stage.sideOf)).toStrictEqual([side, side, side])
  })

  it('numbers the authors first and the partners after them, each party once', () => {
    expect(PARTIES).toStrictEqual([0, 1, 2, 3, 4, 5])
  })
})

describe('where the badge stands', () => {
  it('sizes the section’s box on a laptop and on a phone, beside the widest each grows', () => {
    expect(STAGE.boxed).toStrictEqual({
      '--tm-team-laptop-box'    : ROLL.wide.box[0] / ROLL.wide.box[1],
      '--tm-team-laptop-widest' : ROLL.wide.box[0],
      '--tm-team-phone-box'     : ROLL.narrow.box[0] / ROLL.narrow.box[1],
      '--tm-team-phone-widest'  : ROLL.narrow.widest
    })
  })

  it.each(stage.STATES)('holds the badge at the middle of a laptop’s box with the section at %s', state => {
    const [across, down] = ROLL.wide.box
    expect(standing(STAGE.badge(state), LAYOUTS[0]!)).toEqual(near([across / 2, down / 2, 1]))
  })

  it('grows the badge above the middle of a phone’s box at rest', () => {
    const { box: [across, down], grown, lift } = ROLL.narrow
    expect(standing(STAGE.badge('rest'), LAYOUTS[1]!)).toEqual(near([across / 2, down / 2 - lift, grown]))
  })

  it.each(stage.SIDES)('raises the badge to the top of a phone’s box while the %s are out', side => {
    const { badge, box: [across], top } = ROLL.narrow
    expect(standing(STAGE.badge(side), LAYOUTS[1]!)).toEqual(near([across / 2, badge / 2 + top, 1]))
  })
})

describe('where each coin stands', () => {
  it.each(LAYOUTS)('stands each coin whole, at its full size, inside a $layout’s box once its trio is out',
    layout => {
      const [across, down] = layout.box
      const half           = layout.coin / 2
      const placed         = PARTIES.map(index => out(index, layout))
      const margins        = placed
        .flatMap(([x, y]) => [x! - half, across - half - x!, y! - half, down - half - y!])
      expect(Math.min(...margins)).toBeGreaterThanOrEqual(0)
      expect(new Set(placed.map(([, , scale]) => scale))).toStrictEqual(new Set([1]))
    })

  it.each(TRIOS)('keeps each coin of the $side at least a coin apart from the others on a $layout', trio => {
    const placed = stage.trioOf(trio.side).map(index => out(index, trio))
    const apart  = placed.flatMap((one, at) => placed.slice(at + 1)
      .map(other => Math.hypot(one[0]! - other[0]!, one[1]! - other[1]!)))
    expect(Math.min(...apart)).toBeGreaterThanOrEqual(trio.coin)
  })

  it.each(stage.SIDES)('stands the nearest coins of the %s clear of the badge’s edge on a laptop', side => {
    const [x, y]  = standing(STAGE.badge(side), LAYOUTS[0]!)
    const reaches = stage.trioOf(side).map(index => out(index, LAYOUTS[0]!))
      .map(([cx, cy]) => Math.hypot(cx! - x!, cy! - y!))
    expect(Math.min(...reaches)).toBeCloseTo(ROLL.wide.badge / 2 + ROLL.wide.coin / 2 + ROLL.wide.clear, 1)
  })

  it.each(stage.STATES)('holds a coin behind the badge at a share of its size while its trio is not out (%s)',
    state => {
      const behind = PARTIES.filter(index => stage.sideOf(index) !== state)
        .flatMap(index => LAYOUTS.map(layout => standing(STAGE.coin(index, state), layout)[2]))
      expect(new Set(behind)).toStrictEqual(new Set([ROLL.shut.scale]))
    })

  it.each(PARTIES)('waits coin %i behind a laptop’s badge a share of the way toward its place', index => {
    const [across, down] = ROLL.wide.box
    const [toX, toY]     = out(index, LAYOUTS[0]!)
    expect(standing(STAGE.coin(index, 'rest'), LAYOUTS[0]!)).toEqual(near([
      across / 2 + (toX! - across / 2) * ROLL.shut.share,
      down / 2 + (toY! - down / 2) * ROLL.shut.share,
      ROLL.shut.scale
    ]))
  })

  it('counts the coins of its trio that come out ahead of each, the nearest the badge first', () => {
    expect(PARTIES.map(index => STAGE.coin(index, 'rest')['--tm-team-ahead']))
      .toStrictEqual([2, 0, 1, 0, 1, 2])
  })
})

describe('the partners’ order', () => {
  it.each(LAYOUTS)('stands the institute between the two people among the partners on a $layout', layout => {
    const [first, second, third] = stage.trioOf('partners').map(index => out(index, layout)[0]!)
    expect([first! < second!, second! < third!]).toStrictEqual([true, true])
  })
})
