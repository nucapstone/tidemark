import type { Point } from '@tidemark/kit/drawing'

import type { Edge, Laid } from './graph.ts'

/**
 * An edge once routed, as the port it leaves, the two points its curve bows
 * toward, and the port it reaches, beside whether it runs from a fetch.
 */
export interface Route {
  feed   : boolean
  from   : string
  points : readonly [Point, Point, Point, Point]
  to     : string
}

type Side = 'in' | 'out'

const met = (edge: Edge, side: Side): string => side === 'out' ? edge.from : edge.to

/**
 * Where each edge meets a box's side, the right side for the edges leaving
 * it and the left for those reaching it, spaced down the side within
 * `route.port` of its top and `route.inset` clear of either end, in the order
 * of how high the box at each edge's other end stands, so two edges leaving
 * one box never cross before they part. A box meeting one edge on a side
 * meets it at the middle of that stretch.
 */
function ported(plan: Laid, all: readonly Edge[]): (edge: Edge, side: Side) => number {
  const { inset, port } = plan.graph.route
  const middle          = (name: string): number => plan.at.get(name)!.y + plan.at.get(name)!.h / 2
  const ranked          = (side: Side) => {
    const away: Side = side === 'in' ? 'out' : 'in'
    return new Map([...Map.groupBy(all, edge => met(edge, side))].map(([name, list]) =>
      [name, list.toSorted((one, two) => middle(met(one, away)) - middle(met(two, away)))] as const))
  }
  const order = { in: ranked('in'), out: ranked('out') }

  return (edge, side) => {
    const seat = plan.at.get(met(edge, side))!
    const list = order[side].get(met(edge, side))!
    const room = Math.min(seat.h, port) - inset * 2
    return seat.y + inset + (list.indexOf(edge) + 1) * room / (list.length + 1)
  }
}

/**
 * Routes every edge and every fetch's feed from the box it leaves to the box
 * it reaches, as a curve leaving one box's right side level and reaching the
 * other's left side level, bowing out a share `route.bow` of the span between
 * its two ends and never less than `route.least`.
 */
export function routed(plan: Laid): Route[] {
  const all = [...plan.feeds, ...plan.edges]
  const at  = ported(plan, all)
  const { bow, least } = plan.graph.route

  return all.map(edge => {
    const from = plan.at.get(edge.from)!
    const to   = plan.at.get(edge.to)!
    const head = [from.right, at(edge, 'out')] as const
    const foot = [to.left, at(edge, 'in')] as const
    const bend = Math.max(least, (foot[0] - head[0]) * bow)
    return {
      feed   : plan.feeds.includes(edge),
      from   : edge.from,
      points : [head, [head[0] + bend, head[1]], [foot[0] - bend, foot[1]], foot],
      to     : edge.to
    }
  })
}
