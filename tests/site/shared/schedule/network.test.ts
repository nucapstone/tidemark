import * as svg                 from '@tidemark/kit/drawing'
import { describe, expect, it } from 'vitest'

import { of }          from '../../../../docs/.vitepress/lib/shared/drawing/paint.ts'
import { CHART, HALF } from '../../../../docs/.vitepress/lib/shared/drawing/schemas.ts'
import { markAt }      from '../../../../docs/.vitepress/lib/shared/gauges/map/pins.ts'
import * as network    from '../../../../docs/.vitepress/lib/shared/schedule/network.ts'
import { PLATE }       from '../../../../docs/.vitepress/lib/shared/schedule/ring.ts'
import * as schedule   from '../../../../docs/.vitepress/lib/shared/schedule/schedule.ts'
import * as markup     from '../../common/harness/markup.ts'

const RESTING = network.networkAtRest()
/**
 * Where the land lies among the parts the resting frame draws, after the
 * filter, the sea, and the half swaths, and ahead of every place.
 */
const LAND    = 3
/**
 * The steps filter's table, one share of the accent for each band of cover.
 */
const TABLE   = markup.numbersOf(markup.attributeOf(
  markup.elementsIn(network.stepsFilter()).find(one => one.node.tag === 'feFuncA')!.node, 'tableValues'
))

/**
 * The class a part takes first.
 */
const classOf = (mark: string): string => markup.classesOf(markup.elementsIn(mark)[0]!.node)[0]!

/**
 * How much of the water `count` half swaths laid over one another cover.
 */
const covered = (count: number): number => 1 - (1 - HALF) ** count

describe('the whole network at rest', () => {
  it('draws on the ring map’s plate, under the words a reader hears for the view', () => {
    expect([RESTING.box, RESTING.label])
      .toStrictEqual([[0, 0, PLATE.width, PLATE.height], network.NETWORK_SAID])
  })

  it('lays the steps filter, the sea, the half swaths drawn through it, the land, then every place', () => {
    const halves = markup.elementsIn(RESTING.marks[2]!)
    expect(RESTING.marks[0]).toBe(svg.el('defs', {}, [network.stepsFilter()]))
    expect([classOf(RESTING.marks[1]!), classOf(RESTING.marks[LAND]!)]).toStrictEqual([of('sea'), of('paper')])
    expect(markup.attributeOf(halves[0]!.node, 'filter')).toBe(`url(#${network.FILTER})`)
    expect(markup.partsOf(halves, of('half'))).toHaveLength(schedule.SWATHS.length)
  })

  it('lays the half swaths it is given over the sea in place of every pass’s', () => {
    const laid = network.halves(PLATE, network.swathBands(PLATE, schedule.SWATHS.slice(0, 2)))
    expect([network.networkAtRest(PLATE, laid).marks[2], markup.partsOf(markup.elementsIn(laid), of('half'))])
      .toStrictEqual([laid, expect.objectContaining({ length: 2 })])
  })

  it('sets each half swath’s outline on the plate point by point', () => {
    const [longitude, latitude] = schedule.SWATHS[0]![0]!
    expect(markup.attributeOf(markup.partsOf(markup.elementsIn(RESTING.marks[2]!), of('half'))[0]!, 'd'))
      .toMatch(new RegExp(`^M${svg.xy(PLATE.place({ latitude, longitude }))} L`, 'u'))
  })

  it('marks every place as the gauge map marks it in a file, where it stands', () => {
    expect(RESTING.marks.slice(LAND + 1))
      .toStrictEqual(schedule.PLACES.map(place => markAt(place.kind, PLATE.place(place), CHART, true)))
  })
})

describe('the steps the water takes', () => {
  it.each([1, 2, 3, 4])('gives the water under %i half swaths that count’s step', count => {
    expect(TABLE[Math.floor(covered(count) * TABLE.length)]).toBe(network.STEPS[count - 1])
  })

  it('leaves clear the water no half swath covers, and the faintest edge of one', () => {
    expect(TABLE.slice(0, Math.floor(covered(1) / 2 * TABLE.length))).toStrictEqual([0, 0, 0])
  })

  it('steps the water evenly from one pass to four', () => {
    const apart = network.STEPS.slice(1).map((step, at) => Number((step - network.STEPS[at]!).toFixed(2)))
    expect(new Set(apart).size).toBe(1)
  })

  it('never steps the water back as the cover deepens', () => {
    expect(TABLE.toSorted((one, other) => one - other)).toStrictEqual(TABLE)
  })
})

describe('the network beside the places', () => {
  it('goes under a key no place takes', () => {
    expect(schedule.PLACES.map(place => place.station)).not.toContain(network.NETWORK)
  })

  it('keys a half swath with two diamonds side by side, the first washed, each edged', () => {
    const marks = markup.elementsIn(network.pairMark())
    expect([markup.partsOf(marks, of('pair-cell')), markup.partsOf(marks, of('pair-edge'))].map(parts => parts.length))
      .toStrictEqual([1, 2])
  })

  it('stands each diamond taller than it is wide, the two meeting at the glyph’s middle', () => {
    const [left, right] = markup.partsOf(markup.elementsIn(network.pairMark()), of('pair-edge'))
      .map(part => markup.numbersOf(markup.attributeOf(part, 'd')))
    const [x, top, , , , bottom, side] = left!
    expect([bottom! - top! > 3 * (x! - side!), left![2], right![6]]).toStrictEqual([true, 7, 7])
  })

  it('shows one step for each count of half swaths, each laid over its own water', () => {
    const marks  = markup.elementsIn(network.stepsMark())
    const halves = markup.partsOf(marks, of('half')).map(part => markup.attributeOf(part, 'x'))
    expect([markup.partsOf(marks, of('coast-sea')).length, markup.partsOf(marks, of('steps-seam')).length])
      .toStrictEqual([4, 3])
    expect(halves).toStrictEqual(['0', '17', '17', '34', '34', '34', '51', '51', '51', '51'])
  })
})
