import type { Edge, Laid } from './analysis.ts'
import type { Point }      from './svg.ts'

export interface Run {
  from   : string
  points : Point[]
  to     : string
}

type Side = 'in' | 'out'

/**
 * Gives every run the channel it turns in within the gutter below its step.
 *
 * A channel is shared by any two runs whose turns do not meet, so a crowded
 * gutter stays shallow rather than stacking one lane per run. Runs take their
 * channels in order of how far each heads from its step, furthest first, and
 * each takes the highest channel free of every turn it would meet. A run
 * heading straight down turns nowhere and takes none.
 */
function channelled(plan: Laid, at: ReturnType<typeof ported>): (run: Edge) => number {
  const { rows, run: { apart, inset } } = plan.graph
  const lane                            = new Map<Edge, number>()
  const lanes                           = new Map<number, number>()

  Map.groupBy(plan.runs, run => plan.at.get(run.from)!.depth).forEach((list, depth) => {
    const held: { hi: number, lo: number }[][] = []
    list
      .map(run => {
        const leave  = at(run, 'out')
        const toward = plan.columns.get(run) ?? at(run, 'in')
        return {
          far : Math.abs(toward - plan.at.get(run.from)!.x),
          hi  : Math.max(leave, toward),
          lo  : Math.min(leave, toward),
          run : run
        }
      })
      .filter(reach => reach.hi > reach.lo)
      .toSorted((one, two) => two.far - one.far)
      .forEach(reach => {
        const free = held.findIndex(row =>
          row.every(other => reach.lo > other.hi + apart || reach.hi < other.lo - apart))
        const index = free < 0 ? held.push([]) - 1 : free
        held[index]!.push(reach)
        lane.set(reach.run, index)
      })
    lanes.set(depth, held.length)
  })

  return run => {
    const from  = plan.at.get(run.from)!
    const room  = rows.gap - inset * 2
    const index = lane.get(run) ?? 0
    return from.y + from.h + inset + (index + 1) * room / (lanes.get(from.depth)! + 1)
  }
}

const met = (run: Edge, side: Side): string => side === 'out' ? run.from : run.to

/**
 * Where each run meets a step's border, spaced along it so two runs never
 * arrive on the same line, in the order of where each heads from there, which
 * is its column where it has one and the step at its other end where it has
 * not.
 */
function ported(plan: Laid): (run: Edge, side: Side) => number {
  const seatOf  = (name: string) => plan.at.get(name)!
  const heading = (run: Edge, side: Side): number =>
    plan.columns.get(run) ?? seatOf(met(run, side === 'in' ? 'out' : 'in')).x
  const ranked = (side: Side) => new Map(
    [...Map.groupBy(plan.runs, run => met(run, side))].map(([name, list]) =>
      [name, list.toSorted((one, two) => heading(one, side) - heading(two, side))] as const))
  const order = { in: ranked('in'), out: ranked('out') }

  return (run, side) => {
    const seat = seatOf(met(run, side))
    const list = order[side].get(met(run, side))!
    return seat.left + (list.indexOf(run) + 1) * seat.w / (list.length + 1)
  }
}

/**
 * Routes every run from the step it leaves to the step it reaches, leaving at a
 * port of its own, turning in a channel shared only with runs whose turns do
 * not meet its own, and, across more than one layer, descending the column the
 * layout stood it on.
 */
export function routed(plan: Laid): Run[] {
  const at      = ported(plan)
  const channel = channelled(plan, at)

  return plan.runs.map(run => {
    const from           = plan.at.get(run.from)!
    const to             = plan.at.get(run.to)!
    const x1             = at(run, 'out')
    const x2             = at(run, 'in')
    const turn           = channel(run)
    const down           = plan.columns.get(run)
    const level          = to.y - plan.graph.run.level
    const turns: Point[] = down === undefined
      ? [[x2, turn]]
      : [[down, turn], [down, level], [x2, level]]
    return { from: run.from, points: [[x1, from.y + from.h], [x1, turn], ...turns, [x2, to.y]], to: run.to }
  })
}
