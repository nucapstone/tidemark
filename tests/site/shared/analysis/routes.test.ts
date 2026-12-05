import { describe, expect, it } from 'vitest'

import type { Point } from '@tidemark/kit/drawing'

import { type Route, routed } from '../../../../docs/.vitepress/lib/shared/analysis/routes.ts'
import { GRAPH }              from '../../../../docs/.vitepress/lib/shared/analysis/schemas.ts'
import * as analysis          from '../../../../docs/.vitepress/lib/shared/analysis/graph.ts'
import * as graphs            from '../../common/analysis/graphs.ts'

const opening = analysis.STEPS.filter(step => step.process).map(step => step.name)

/**
 * The package's graph with no step open, with `heights` open, with every step
 * open, and with `heights` open and moved down its column, each again in the
 * expanded view, where every closed box tells its summary.
 */
const PACKAGE: readonly [string, analysis.Laid][] = ([
  ['the package with every step closed', {}],
  ['the package with heights open', { opened: new Set(['heights']) }],
  ['the package with every step open', { opened: new Set(opening) }],
  ['the package with heights open and moved', { opened: new Set(['heights']), pins: new Map([['heights', 900]]) }]
] as const satisfies readonly (readonly [string, analysis.Seen])[]).flatMap(([name, seen]): [string, analysis.Laid][] => [
  [name, analysis.laid(analysis.STEPS, GRAPH, seen)],
  [`${name}, expanded`, analysis.laid(analysis.STEPS, GRAPH, { ...seen, told: true })]
])
const PLANS: readonly [string, analysis.Laid][] = [
  ...graphs.GRAPHS.map(([name, steps]): [string, analysis.Laid] => [name, analysis.laid(steps)]),
  ...PACKAGE
]

/**
 * Whether an edge runs from `source` to `fitted`, the longest edge `DEEP`
 * declares.
 */
const longest = (one: { from: string, to: string }): boolean => `${one.from}>${one.to}` === 'source>fitted'

/**
 * Points along every cubic of a route, `count` to a cubic.
 */
const sampled = (route: Route, count = 48): Point[] =>
  Array.from({ length: (route.points.length - 1) / 3 }, (_, stretch) => stretch * 3).flatMap(index => {
    const [a, b, c, d] = route.points.slice(index, index + 4) as [Point, Point, Point, Point]
    return Array.from({ length: count + 1 }, (__, step): Point => {
      const t = step / count
      const [p, q, r, s] = [(1 - t) ** 3, 3 * (1 - t) ** 2 * t, 3 * (1 - t) * t ** 2, t ** 3]
      return [p * a[0] + q * b[0] + r * c[0] + s * d[0], p * a[1] + q * b[1] + r * c[1] + s * d[1]]
    })
  })

/**
 * Each route passing inside a box it does not join, by the edge and the box.
 */
const buried = (plan: analysis.Laid): string[] =>
  routed(plan).flatMap(route => [...plan.at]
    .filter(([name]) => name !== route.from && name !== route.to)
    .filter(([, seat]) => sampled(route).some(([x, y]) =>
      x > seat.left && x < seat.right && y > seat.y && y < seat.y + seat.h))
    .map(([name]) => `${route.from} > ${route.to} under ${name}`))

describe('where an edge leaves and where it lands', () => {
  it.each(graphs.GRAPHS)('leaves the right side of its box and meets the left side of the next, on %s', (_, steps) => {
    const { plan, routes } = graphs.seats(steps)
    expect(routes).toHaveLength(plan.edges.length + plan.feeds.length)
    expect(routes.map(route => [route.points[0]![0], route.points.at(-1)![0]]))
      .toStrictEqual(routes.map(({ from, to }) => [plan.at.get(from)!.right, plan.at.get(to)!.left]))
  })

  it.each(graphs.GRAPHS)('meets each box near its top, clear of its corners, on %s', (_, steps) => {
    const { plan, routes } = graphs.seats(steps)
    const { inset, port }  = GRAPH.route
    const clearance        = (name: string, y: number): number => {
      const seat = plan.at.get(name)!
      return Math.min(y - seat.y - inset, seat.y + Math.min(seat.h, port) - inset - y)
    }
    expect(Math.min(...routes.flatMap(route => [clearance(route.from, route.points[0]![1]), clearance(route.to, route.points.at(-1)![1])])))
      .toBeGreaterThanOrEqual(0)
  })

  it('gives two edges into one step ports of their own, so they never arrive on one line', () => {
    const { routes } = graphs.seats()
    const into       = routes.filter(route => route.to === 'joined').map(route => route.points.at(-1)![1])
    expect(new Set(into).size).toBe(into.length)
  })

  it.each(graphs.GRAPHS)('ranks the ports at each box by how high the next seat along each edge stands, on %s', (_, steps) => {
    const { plan, routes } = graphs.seats(steps)
    const all              = [...plan.feeds, ...plan.edges]
    const next             = (route: Route): number => {
      const seat = [...plan.ways.get(all[routes.indexOf(route)]!)!, plan.at.get(route.to)!][0]!
      return seat.y + seat.h / 2
    }
    const ranked = [...Map.groupBy(routes, route => route.from).values()].map(list => [
      list.toSorted((one, two) => one.points[0]![1] - two.points[0]![1]).map(route => route.to),
      list.toSorted((one, two) => next(one) - next(two)).map(route => route.to)
    ])
    expect(ranked.filter(([ports, heights]) => JSON.stringify(ports) !== JSON.stringify(heights))).toStrictEqual([])
  })

  it('marks each route from a fetch as a feed and every other as an edge', () => {
    const { routes } = graphs.seats(graphs.FETCHED)
    expect(routes.filter(route => route.feed).map(route => route.from))
      .toStrictEqual(analysis.laid(graphs.FETCHED).feeds.map(feed => feed.from))
  })
})

describe('the path an edge takes', () => {
  it.each(graphs.GRAPHS)('leaves and lands level, bowing out at least the least it bows, on %s', (_, steps) => {
    const { routes } = graphs.seats(steps)
    const ends       = routes.map(({ points }) => [points[0]!, points[1]!, points.at(-2)!, points.at(-1)!] as const)
    expect(ends.flatMap(([a, b, c, d]) => [b[1] - a[1], d[1] - c[1]])).toStrictEqual(routes.flatMap(() => [0, 0]))
    expect(Math.min(...ends.map(([, , c, d]) => d[0] - c[0]))).toBeGreaterThanOrEqual(GRAPH.route.least)
  })

  it.each(PLANS)('passes under no box it does not join, on %s', (_, plan) => {
    expect(buried(plan)).toStrictEqual([])
  })

  it.each(PLANS)('sets every lane at least a box gap clear of each box in its column, on %s', (_, plan) => {
    const lanes     = [...plan.ways.values()].flat()
    const clearance = lanes.flatMap(lane => [...plan.at.values()]
      .filter(seat => seat.depth === lane.depth)
      .map(seat => Math.max(lane.y - seat.y - seat.h, seat.y - lane.y - lane.h)))
    expect(Math.min(Infinity, ...clearance)).toBeGreaterThanOrEqual(GRAPH.box.gap - 1e-9)
  })

  it('takes a lane through each column an edge crosses, one cubic for each stretch', () => {
    const plan  = analysis.laid(graphs.DEEP)
    const edge  = plan.edges.find(longest)!
    const route = routed(plan).find(longest)!
    expect(plan.ways.get(edge)).toHaveLength(plan.at.get('fitted')!.depth - plan.at.get('source')!.depth - 1)
    expect((route.points.length - 1) % 3).toBe(0)
    expect(route.points.length).toBeGreaterThan(4)
  })
})
