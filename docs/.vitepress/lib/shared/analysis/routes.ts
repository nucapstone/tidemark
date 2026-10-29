import type { Point } from '@tidemark/kit/drawing'

import type { Edge, Laid } from './graph.ts'

/**
 * An edge once routed, as the points its line passes through from the port it
 * leaves to the port it reaches.
 */
export interface Route {
  from   : string
  points : Point[]
  to     : string
}

type Side = 'in' | 'out'

/**
 * Gives every edge the channel it turns in within the gutter below its step.
 *
 * A channel is shared by any two edges whose turns do not meet, so a crowded
 * gutter stays shallow rather than stacking one lane per edge. Edges take their
 * channels in order of how far each heads from its step, furthest first, and
 * each takes the highest channel free of every turn it would meet. An edge
 * heading straight down turns nowhere and takes none.
 */
function channelled(plan: Laid, at: ReturnType<typeof ported>): (edge: Edge) => number {
  const { route: { apart, inset }, rows } = plan.graph
  const lane                              = new Map<Edge, number>()
  const lanes                             = new Map<number, number>()

  Map.groupBy(plan.edges, edge => plan.at.get(edge.from)!.depth).forEach((list, depth) => {
    const held: { hi: number, lo: number }[][] = []
    list
      .map(edge => {
        const leave  = at(edge, 'out')
        const toward = plan.columns.get(edge) ?? at(edge, 'in')
        return {
          edge : edge,
          far  : Math.abs(toward - plan.at.get(edge.from)!.x),
          hi   : Math.max(leave, toward),
          lo   : Math.min(leave, toward)
        }
      })
      .filter(reach => reach.hi > reach.lo)
      .toSorted((one, two) => two.far - one.far)
      .forEach(reach => {
        const free = held.findIndex(row =>
          row.every(other => reach.lo > other.hi + apart || reach.hi < other.lo - apart))
        const index = free < 0 ? held.push([]) - 1 : free
        held[index]!.push(reach)
        lane.set(reach.edge, index)
      })
    lanes.set(depth, held.length)
  })

  return edge => {
    const from  = plan.at.get(edge.from)!
    const room  = rows.gap - inset * 2
    const index = lane.get(edge) ?? 0
    return from.y + from.h + inset + (index + 1) * room / (lanes.get(from.depth)! + 1)
  }
}

const met = (edge: Edge, side: Side): string => side === 'out' ? edge.from : edge.to

/**
 * Where each edge meets a step's border, spaced along it so two edges never
 * arrive on the same line, in the order of where each heads from there, which
 * is its column where it has one and the step at its other end where it has
 * not.
 */
function ported(plan: Laid): (edge: Edge, side: Side) => number {
  const seatOf  = (name: string) => plan.at.get(name)!
  const heading = (edge: Edge, side: Side): number =>
    plan.columns.get(edge) ?? seatOf(met(edge, side === 'in' ? 'out' : 'in')).x
  const ranked = (side: Side) => new Map(
    [...Map.groupBy(plan.edges, edge => met(edge, side))].map(([name, list]) =>
      [name, list.toSorted((one, two) => heading(one, side) - heading(two, side))] as const))
  const order = { in: ranked('in'), out: ranked('out') }

  return (edge, side) => {
    const seat = seatOf(met(edge, side))
    const list = order[side].get(met(edge, side))!
    return seat.left + (list.indexOf(edge) + 1) * seat.w / (list.length + 1)
  }
}

/**
 * Routes every edge from the step it leaves to the step it reaches, leaving at
 * a port of its own, turning in a channel shared only with edges whose turns do
 * not meet its own, and, across more than one layer, descending the column the
 * layout stood it on.
 */
export function routed(plan: Laid): Route[] {
  const at      = ported(plan)
  const channel = channelled(plan, at)

  return plan.edges.map(edge => {
    const from           = plan.at.get(edge.from)!
    const to             = plan.at.get(edge.to)!
    const x1             = at(edge, 'out')
    const x2             = at(edge, 'in')
    const turn           = channel(edge)
    const down           = plan.columns.get(edge)
    const level          = to.y - plan.graph.route.level
    const turns: Point[] = down === undefined
      ? [[x2, turn]]
      : [[down, turn], [down, level], [x2, level]]
    return { from: edge.from, points: [[x1, from.y + from.h], [x1, turn], ...turns, [x2, to.y]], to: edge.to }
  })
}
