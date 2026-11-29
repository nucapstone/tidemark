import { describe, expect, it } from 'vitest'

import { GRAPH }     from '../../../lib/shared/analysis/schemas.ts'
import * as analysis from '../../../lib/shared/analysis/graph.ts'
import * as graphs   from '../../common/analysis/graphs.ts'

describe('where an edge leaves and where it lands', () => {
  it.each(graphs.GRAPHS)('leaves the right side of its box and meets the left side of the next, on %s', (_, steps) => {
    const { plan, routes } = graphs.seats(steps)
    expect(routes).toHaveLength(plan.edges.length + plan.feeds.length)
    expect(routes.map(route => [route.points[0][0], route.points[3][0]]))
      .toStrictEqual(routes.map(({ from, to }) => [plan.at.get(from)!.right, plan.at.get(to)!.left]))
  })

  it.each(graphs.GRAPHS)('meets each box near its top, clear of its corners, on %s', (_, steps) => {
    const { plan, routes } = graphs.seats(steps)
    const { inset, port }  = GRAPH.route
    const clearance        = (name: string, y: number): number => {
      const seat = plan.at.get(name)!
      return Math.min(y - seat.y - inset, seat.y + Math.min(seat.h, port) - inset - y)
    }
    expect(Math.min(...routes.flatMap(route => [clearance(route.from, route.points[0][1]), clearance(route.to, route.points[3][1])])))
      .toBeGreaterThanOrEqual(0)
  })

  it('gives two edges into one step ports of their own, so they never arrive on one line', () => {
    const { routes } = graphs.seats()
    const into       = routes.filter(route => route.to === 'joined').map(route => route.points[3][1])
    expect(new Set(into).size).toBe(into.length)
  })

  it.each(graphs.GRAPHS)('ranks the ports at each box by how high the box at each edge’s other end stands, on %s', (_, steps) => {
    const { plan, routes } = graphs.seats(steps)
    const middle           = (name: string): number => plan.at.get(name)!.y + plan.at.get(name)!.h / 2
    const ranked           = [...Map.groupBy(routes, route => route.from).values()].map(list => [
      list.toSorted((one, two) => one.points[0][1] - two.points[0][1]).map(route => route.to),
      list.toSorted((one, two) => middle(one.to) - middle(two.to)).map(route => route.to)
    ])
    expect(ranked.filter(([ports, heights]) => JSON.stringify(ports) !== JSON.stringify(heights))).toStrictEqual([])
  })

  it.each(graphs.GRAPHS)('leaves and lands level, bowing out at least the least it bows, on %s', (_, steps) => {
    const { routes } = graphs.seats(steps)
    expect(routes.flatMap(({ points: [a, b, c, d] }) => [b[1] - a[1], d[1] - c[1]])).toStrictEqual(routes.flatMap(() => [0, 0]))
    expect(Math.min(...routes.flatMap(({ points: [a, b, c, d] }) => [b[0] - a[0], d[0] - c[0]])))
      .toBeGreaterThanOrEqual(GRAPH.route.least)
  })

  it('marks each route from a fetch as a feed and every other as an edge', () => {
    const { routes } = graphs.seats(graphs.FETCHED)
    expect(routes.filter(route => route.feed).map(route => route.from))
      .toStrictEqual(analysis.laid(graphs.FETCHED).feeds.map(feed => feed.from))
  })
})
