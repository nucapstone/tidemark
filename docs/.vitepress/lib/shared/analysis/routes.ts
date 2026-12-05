import { type Point, between } from '@tidemark/kit/drawing'

import type { Edge, Laid, Seat } from './graph.ts'

/**
 * An edge once routed, as the port it leaves followed by one cubic per stretch
 * of its path, each as its two control points and its end, the last end being
 * the port it reaches, beside whether it runs from a fetch.
 */
export interface Route {
  feed   : boolean
  from   : string
  points : readonly Point[]
  to     : string
}

type Side = 'in' | 'out'

const met = (edge: Edge, side: Side): string => side === 'out' ? edge.from : edge.to

const middle = (seat: Seat): number => seat.y + seat.h / 2

/**
 * A straight stretch from `start` to `end`, as a cubic whose control points
 * stand on the line between them.
 */
const run = (start: Point, end: Point): Point[] => [between(start, end, 1 / 3), between(start, end, 2 / 3), end]

/**
 * The seats an edge passes, the box it leaves, the lane it takes through each
 * column it crosses, and the box it reaches.
 */
const passed = (plan: Laid, edge: Edge): Seat[] =>
  [plan.at.get(edge.from)!, ...plan.ways.get(edge)!, plan.at.get(edge.to)!]

/**
 * Where each edge meets a box's side, the right side for the edges leaving
 * it and the left for those reaching it, spaced down the side within
 * `route.port` of its top and `route.inset` clear of either end, in the order
 * of how high the next seat along each edge stands, a lane or the box at its
 * other end, so two edges leaving one box never cross before they part. A box
 * meeting one edge on a side meets it at the middle of that stretch.
 */
function ported(plan: Laid, all: readonly Edge[]): (edge: Edge, side: Side) => number {
  const { inset, port } = plan.graph.route
  const next            = (edge: Edge, side: Side): number => {
    const seats = passed(plan, edge)
    return middle(side === 'out' ? seats[1]! : seats.at(-2)!)
  }
  const ranked = (side: Side) => new Map([...Map.groupBy(all, edge => met(edge, side))]
    .map(([name, list]) => [name, list.toSorted((one, two) => next(one, side) - next(two, side))] as const))
  const order  = { in: ranked('in'), out: ranked('out') }

  return (edge, side) => {
    const seat = plan.at.get(met(edge, side))!
    const list = order[side].get(met(edge, side))!
    const room = Math.min(seat.h, port) - inset * 2
    return seat.y + inset + (list.indexOf(edge) + 1) * room / (list.length + 1)
  }
}

/**
 * Routes every edge and every fetch's feed from the box it leaves to the box
 * it reaches, leaving one box's right side level and reaching the other's
 * left side level. The path runs straight to the far end of its first column,
 * straight along the lane it takes through each column it crosses, and over
 * each gap between two columns as a curve bowing out a share `route.bow` of
 * that gap and never less than `route.least`, so it passes under no box it
 * does not join.
 */
export function routed(plan: Laid): Route[] {
  const all     = [...plan.feeds, ...plan.edges]
  const at      = ported(plan, all)
  const columns = Map.groupBy([...plan.at.values()], seat => seat.depth)
  const { bow, least } = plan.graph.route
  const hop = (start: Point, end: Point): Point[] => {
    const bend = Math.max(least, (end[0] - start[0]) * bow)
    return [[start[0] + bend, start[1]], [end[0] - bend, end[1]], end]
  }

  return all.map(edge => {
    const seats = passed(plan, edge)
    const from  = seats[0]!
    const head  = [from.right, at(edge, 'out')] as const
    const far   = Math.max(...columns.get(from.depth)!.map(seat => seat.right))
    const start = far > from.right ? [head, ...run(head, [far, head[1]])] : [head]
    const lanes = seats.slice(1, -1)
    const exits = [start.at(-1)!, ...lanes.map(lane => [lane.right, middle(lane)] as const)]
    return {
      feed   : plan.feeds.includes(edge),
      from   : edge.from,
      points : [
        ...start,
        ...lanes.flatMap((lane, index) => {
          const enter = [lane.left, middle(lane)] as const
          return hop(exits[index]!, enter).concat(run(enter, exits[index + 1]!))
        }),
        ...hop(exits.at(-1)!, [seats.at(-1)!.left, at(edge, 'in')])
      ],
      to     : edge.to
    }
  })
}
