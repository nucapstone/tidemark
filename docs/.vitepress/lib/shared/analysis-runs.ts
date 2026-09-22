import * as analysis from './analysis.ts'
import * as svg      from './svg.ts'

/** One run from the step it leaves to the step it reaches, as the corners it turns. */
export interface Run {
  from   : string
  points : svg.Point[]
  to     : string
}

/** How much room a run is given while a column is being found for it. */
export interface Room {
  clear   : readonly number[]
  closer  : number
  keep    : number
  least   : number
  overlap : number
  reach   : number
}

/**
 * How much room a run is given. The clearances are tried in order, so a crowded
 * plate still yields a column rather than dropping a run onto a step, and only
 * where every one of them fails does a run take the plate's own edge. A column
 * sits `closer` nearer to another column than to a step, since a column is a
 * line rather than a box.
 */
export const ROOM: Room = {
  clear   : [10, 7, 5, 3],
  closer  : 3,
  keep    : 5,
  least   : 9,
  overlap : 3,
  reach   : 4
}

/** How far above a step a run spanning more than one layer levels off. */
const LEVEL = 13

/** How far apart two runs sharing one channel stay along it. */
const APART = 18

/** A list of runs put in the order they meet a border, left to right. */
const along = (list: analysis.Edge[], reach: (run: analysis.Edge) => number): analysis.Edge[] =>
  list.toSorted((one, two) => reach(one) - reach(two))

/** Which step a run meets on each side, which is what its port is measured from. */
const met = (run: analysis.Edge, side: 'in' | 'out'): string => side === 'out' ? run.from : run.to

/**
 * Where each run meets a step's border, spaced along it so two runs never
 * arrive on the same line.
 */
function ported(
  plan : analysis.Laid,
  runs : readonly analysis.Edge[]
): (run: analysis.Edge, side: 'in' | 'out') => number {
  const seatOf = (name: string) => plan.at.get(name)!
  const order = {
    in  : new Map([...Map.groupBy(runs, run => run.to)]
      .map(([name, list]) => [name, along(list, run => seatOf(run.from).x)] as const)),
    out : new Map([...Map.groupBy(runs, run => run.from)]
      .map(([name, list]) => [name, along(list, run => seatOf(run.to).x)] as const))
  }

  return (run, side) => {
    const seat = seatOf(met(run, side))
    const list = order[side].get(met(run, side))!
    return seat.left + (list.indexOf(run) + 1) * seat.w / (list.length + 1)
  }
}

/**
 * Gives every run the channel it turns in within its own gutter.
 *
 * A channel is shared by any two runs whose horizontal reaches do not meet, so
 * a crowded gutter stays shallow rather than stacking one lane per run.
 */
function channelled(
  plan : analysis.Laid,
  runs : readonly analysis.Edge[],
  at   : ReturnType<typeof ported>
): (run: analysis.Edge) => number {
  const lane  = new Map<analysis.Edge, number>()
  const lanes = new Map<number, number>()

  Map.groupBy(runs, run => plan.at.get(run.from)!.depth).forEach((list, depth) => {
    const held: { hi: number, lo: number }[][] = []
    list
      .map(run => {
        const [one, two] = [at(run, 'out'), at(run, 'in')]
        return { hi: Math.max(one, two), lo: Math.min(one, two), run }
      })
      .toSorted((one, two) => one.lo - two.lo)
      .forEach(reach => {
        const free = held.findIndex(row =>
          row.every(other => reach.lo > other.hi + APART || reach.hi < other.lo - APART))
        const index = free < 0 ? held.push([]) - 1 : free
        held[index]!.push(reach)
        lane.set(reach.run, index)
      })
    lanes.set(depth, held.length)
  })

  return run => {
    const from = plan.at.get(run.from)!
    const room = analysis.GAP - analysis.INSET * 2
    return from.y + from.h + analysis.INSET
         + (lane.get(run)! + 1) * room / (lanes.get(from.depth)! + 1)
  }
}

/**
 * The stretches of plate left open once every blocked span has been merged
 * together, which is where a column may stand.
 *
 * Args:
 *   plan    : The laid-out graph, whose plate sets the two outer edges.
 *   blocked : Every span a column has to miss, in any order.
 *   least   : How wide a stretch has to be to hold a column at all.
 */
function freeSpans(
  plan    : analysis.Laid,
  blocked : readonly [number, number][],
  least   : number
): [number, number][] {
  const merged: [number, number][] = []
  blocked.toSorted((one, two) => one[0] - two[0]).forEach(span => {
    const last = merged.at(-1)
    if (last && span[0] <= last[1]) last[1] = Math.max(last[1], span[1])
    else merged.push([...span])
  })

  const free: [number, number][] = []
  let edge = analysis.EDGE
  merged.forEach(span => {
    if (span[0] - edge > least) free.push([edge, span[0]])
    edge = Math.max(edge, span[1])
  })
  if (plan.width - analysis.EDGE - edge > least) free.push([edge, plan.width - analysis.EDGE])

  return free
}

/**
 * Finds a column clear of every step a run would otherwise cross and of every
 * column already taken over the same stretch.
 *
 * Args:
 *   plan  : The laid-out graph, whose steps the column has to miss.
 *   taken : The columns already placed, which a new one keeps off.
 *   want  : Where the run would descend if nothing stood in the way.
 *   top   : Where the column begins.
 *   foot  : Where the column ends.
 *   room  : How much room the run is given.
 */
function clear(
  plan  : analysis.Laid,
  taken : readonly { foot: number, top: number, x: number }[],
  want  : number,
  top   : number,
  foot  : number,
  room  : Room
): number {
  const boxes = [...plan.at.values()]

  for (const pad of room.clear) {
    const blocked: [number, number][] = boxes
      .filter(seat => seat.y < foot - room.reach)
      .filter(seat => seat.y + seat.h > top + room.reach)
      .map(seat => [seat.left - pad, seat.right + pad])

    const keep = Math.max(room.keep, pad - room.closer)
    taken
      .filter(held => top < held.foot - room.overlap)
      .filter(held => held.top < foot - room.overlap)
      .forEach(held => blocked.push([held.x - keep, held.x + keep]))

    const best = freeSpans(plan, blocked, room.least)
      .map(([lo, hi]) => Math.min(Math.max(want, lo + room.reach), hi - room.reach))
      .toSorted((one, two) => Math.abs(one - want) - Math.abs(two - want))
      .at(0)

    if (best !== undefined) return Math.round(best)
  }

  return want < plan.width / 2 ? analysis.EDGE : plan.width - analysis.EDGE
}

/**
 * Routes every run from the step it leaves to the step it reaches.
 *
 * A run leaves at a port of its own along its step's foot, turns in a channel
 * shared only with runs whose horizontal reach does not meet its own, and where
 * it spans more than one layer descends a column found clear of every step it
 * would otherwise cross. Nothing is positioned from coordinates written down,
 * so a step moving moves its runs with it.
 *
 * Args:
 *   plan : The laid-out graph.
 *   room : How much room each run is given while a column is found for it.
 */
export function routed(plan: analysis.Laid, room: Room = ROOM): Run[] {
  const runs    = analysis.edges(plan.steps)
  const at      = ported(plan, runs)
  const channel = channelled(plan, runs, at)
  const taken: { foot: number, top: number, x: number }[] = []

  return runs.map(run => {
    const from = plan.at.get(run.from)!
    const to   = plan.at.get(run.to)!
    const x1   = at(run, 'out')
    const x2   = at(run, 'in')
    const turn = channel(run)
    const points: svg.Point[] = [[x1, from.y + from.h], [x1, turn]]

    if (to.depth === from.depth + 1) {
      points.push([x2, turn], [x2, to.y])
    } else {
      const level = to.y - LEVEL
      const down  = clear(plan, taken, (x1 + x2) / 2, turn, level, room)
      taken.push({ foot: level, top: turn, x: down })
      points.push([down, turn], [down, level], [x2, level], [x2, to.y])
    }

    return { from: run.from, points, to: run.to }
  })
}
