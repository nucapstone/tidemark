import * as svg                 from '@tidemark/kit/drawing'
import { extent, pairs }        from 'd3-array'
import { describe, expect, it } from 'vitest'

import * as routes from '../../../../docs/.vitepress/lib/shared/findings/route.ts'
import * as tides  from '../../../../docs/.vitepress/lib/shared/findings/tides.ts'

/**
 * Where a name stands, its baseline and either end of it.
 */
interface Word {
  readonly foot  : number
  readonly left  : number
  readonly right : number
}

const WIDTHS = [270, 342, 360, 559] as const

/**
 * The turns between one leg of a line and the next, in eighths of a turn.
 */
const eighthsOf = (line: routes.Route['line']): number[] => pairs(line, ([fromX, fromY], [x, y]) =>
  Math.atan2(y - fromY, x - fromX) / (Math.PI / 4))

const overlaps = (one: Word, other: Word): boolean =>
  Math.abs(one.foot - other.foot) < 11 && one.left < other.right && other.left < one.right

const wordOf = ([name, [left, foot]]: readonly [string, svg.Point]): Word =>
  ({ foot, left, right: left + routes.townOf(name).length * 6.6 })

describe('the route across a narrow column', () => {
  it.each(WIDTHS)('stops at every station inside a column %s pixels wide, none over another', width => {
    const { stops } = routes.acrossRoute(width)
    expect(stops.map(stop => stop.name).toSorted()).toStrictEqual([...tides.STATIONS])
    const [across, down] = [0, 1].map(axis => extent(stops, stop => stop.at[axis]!) as [number, number])
    const edges          = [across![0], width - across![1], down![0], routes.ACROSS.tall - down![1]]
    expect(Math.min(...edges)).toBeGreaterThanOrEqual(15)
    const apart = stops.flatMap((one, at) => stops.slice(at + 1).map(other => svg.distance(one.at, other.at)))
    expect(Math.min(...apart)).toBeGreaterThan(15)
  })

  it('runs from its last stop up the coast to its first', () => {
    const { line, stops } = routes.acrossRoute(342)
    const ends            = [line[0]!, line.at(-1)!].map(([x]) => x)
    expect(ends).toStrictEqual([stops[0]!.at[0], stops.at(-1)!.at[0]])
  })

  it.each(WIDTHS)('names the station picked whichever it is, at %s pixels', width => {
    const { stops } = routes.acrossRoute(width)
    expect(tides.STATIONS.filter(station => !routes.labeled(station, stops, width).has(station)))
      .toStrictEqual([])
  })

  it.each(WIDTHS)('sets no name over another, at %s pixels', width => {
    const named = [...routes.labeled('Wells', routes.acrossRoute(width).stops, width)].map(wordOf)
    expect(named.flatMap((one, at) => named.slice(at + 1).filter(other => overlaps(one, other))))
      .toStrictEqual([])
  })

  it('leaves out a name no spot of its own holds', () => {
    expect(routes.labeled('Wells', [{ at: [10, 10], name: 'Wells' }], 20, 20).size).toBe(0)
  })
})

describe('the route down a wide column', () => {
  it('stops at the stations down the coast in order, at eighths of a turn', () => {
    const { line, stops } = routes.downRoute(640)
    expect(stops.map(stop => stop.name))
      .toStrictEqual(['Eastport', 'Cutler Farris Wharf', 'Bar Harbor', 'Portland', 'Wells', 'Seavey Island'])
    expect([stops[0]!.at[1], stops.at(-1)!.at[1]]).toStrictEqual([16, 624])
    expect(eighthsOf(line).filter(turn => Math.abs(turn - Math.round(turn)) >= 1e-6)).toStrictEqual([])
  })

  it.each([
    ['Cutler Farris Wharf', 'Cutler'],
    ['Seavey Island', 'Seavey'],
    ['Wells', 'Wells']
  ])('names %s %s', (name, town) => {
    expect(routes.townOf(name)).toBe(town)
  })
})
