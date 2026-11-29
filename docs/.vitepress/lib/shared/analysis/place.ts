import type { Seat }  from './graph.ts'
import type { Graph } from './schemas.ts'
import type { Piece } from './sheet.ts'

/**
 * A lane an edge takes through a column it crosses, by the index of that
 * column, counting the column of the fetches as the first, and a name no box
 * takes.
 */
export interface Lane {
  at   : number
  name : string
}

/**
 * An edge between two boxes, by the names of the box it leaves and the box
 * it reaches.
 */
interface Link {
  from : string
  to   : string
}

/**
 * A box by the name it is drawn under, and the process a step declares.
 */
interface Named {
  name     : string
  process? : unknown
}

/**
 * A step by its name and the names of the steps it reads.
 */
interface Reading extends Named {
  reads: readonly string[]
}

/**
 * How many steps stand between each step and a step reading none, along the
 * longest run of reads, which is the column the step is drawn in.
 */
export function depths(steps: readonly Reading[]): Map<string, number> {
  const named = new Map(steps.map(step => [step.name, step] as const))
  const known = new Map<string, number>()
  const depth = (step: Reading): number => {
    const held = known.get(step.name)
    if (held !== undefined) return held
    const found = Math.max(-1, ...step.reads.flatMap(read => {
      const one = named.get(read)
      return one ? [depth(one)] : []
    })) + 1
    known.set(step.name, found)
    return found
  }
  steps.forEach(depth)
  return known
}

/**
 * Finds the top of every box in its column, near the boxes it reads and the
 * boxes reading it, through the barycenter method Sugiyama, Tagawa, and Toda
 * set out for a layered drawing, which no layout package the site carries
 * runs with a box held where a reader moved it. ELK's layered layout reads a
 * moved box only as its order in its layer, through `semiInteractive` or
 * `positionChoiceConstraint` crossing minimization, as its option reference at
 * https://eclipse.dev/elk/reference/options.html describes them, so the box
 * would keep its rank among its column's boxes rather than its height.
 *
 * Each box starts stacked in its column in the order given, then three sweeps
 * run, left to right, right to left, and left to right again, each giving
 * every box a target, the mean middle of the boxes it reads on the way right
 * or of the boxes reading it on the way left, or its own middle where it has
 * none, and settling each column on those targets, as `settled` sets out.
 * Each column holding a box moved by hand then settles once more, the moved
 * box its pin below the top the sweeps gave it and every other box on the
 * middle the sweeps gave it, no box rising above the highest top the sweeps
 * set, so a move shifts only its own column, follows its box as the boxes
 * around it open and close, and leaves the rest of the drawing where it stood.
 *
 * Args:
 *   columns : The boxes of each column, each in the order to start from.
 *   links   : Every edge between two boxes.
 *   height  : How tall each box stands.
 *   pins    : How far below the top the sweeps give it each box moved by
 *     hand stands, upward where negative.
 *   gap     : The room between two boxes in one column, by the names of
 *     the upper and the lower.
 *
 * Returns:
 *   The top of every box, beside the top the sweeps gave it before any pin,
 *   which a plate lifts onto its margin.
 */
export function placed(
  columns : readonly (readonly string[])[],
  links   : readonly Link[],
  height  : (name: string) => number,
  pins    : ReadonlyMap<string, number>,
  gap     : (upper: string, lower: string) => number
): { free: Map<string, number>, top: Map<string, number> } {
  const top    = new Map<string, number>()
  const middle = (name: string): number => top.get(name)! + height(name) / 2
  const order  = new Map(columns.flatMap(column => column.map((name, index) => [name, index] as const)))

  columns.forEach(column => column.reduce((floor, name, index) => {
    top.set(name, index > 0 ? floor + gap(column[index - 1]!, name) : 0)
    return top.get(name)! + height(name)
  }, 0))

  const sweep = (rightward: boolean): void => {
    (rightward ? columns : columns.toReversed()).forEach(column => {
      const targets = new Map(column.map(name => {
        const near = links.filter(link => rightward ? link.to === name : link.from === name)
          .map(link => rightward ? link.from : link.to)
        return [name, near.length > 0 ? near.reduce((sum, one) => sum + middle(one), 0) / near.length : middle(name)] as const
      }))
      settled(column, { floor: -Infinity, gap, height, order, pins: new Map(), targets, top })
    })
  }

  sweep(true)
  sweep(false)
  sweep(true)
  const free  = new Map(top)
  const floor = Math.min(...free.values())
  columns.filter(column => column.some(name => pins.has(name))).forEach(column => {
    const targets = new Map(column.map(name => [name, free.get(name)! + (pins.get(name) ?? 0) + height(name) / 2] as const))
    settled(column, { floor, gap, height, order, pins, targets, top })
  })
  return { free, top }
}

/**
 * Settles one column on the middle each of its boxes takes as its target,
 * writing each top into `top`. A column with no pinned box sorts by each
 * box's target, packs each below the last at least `gap` apart, and shifts
 * the whole column by the mean of how far each box missed, so the column stays
 * centered on its targets. A pinned box holds the top its target sets, the
 * boxes below it pushed down and those above lifted clear, and the column
 * then pushed down wherever a box stands above `floor`.
 */
function settled(column: readonly string[], {
  floor,
  gap,
  height,
  order,
  pins,
  targets,
  top
}: {
  floor   : number
  gap     : (upper: string, lower: string) => number
  height  : (name: string) => number
  order   : ReadonlyMap<string, number>
  pins    : ReadonlyMap<string, number>
  targets : ReadonlyMap<string, number>
  top     : Map<string, number>
}): void {
  const sorted = column.toSorted((one, two) => targets.get(one)! - targets.get(two)! || order.get(one)! - order.get(two)!)
  const goal   = (name: string): number => targets.get(name)! - height(name) / 2
  const pinned = column.some(name => pins.has(name))

  sorted.reduce((bottom, name, index) => {
    const least = index > 0 ? bottom + gap(sorted[index - 1]!, name) : -Infinity
    top.set(name, pinned && pins.has(name) ? goal(name) : Math.max(goal(name), least))
    return Math.max(bottom, top.get(name)! + height(name))
  }, -Infinity)

  if (!pinned) {
    const drift = sorted.reduce((sum, name) => sum + top.get(name)! - goal(name), 0) / sorted.length
    sorted.forEach(name => top.set(name, top.get(name)! - drift))
    return
  }

  sorted.toReversed().reduce((ceiling, name, index, upward) => {
    const most = index > 0 ? ceiling - gap(name, upward[index - 1]!) : Infinity
    top.set(name, Math.min(top.get(name)!, most - height(name)))
    return top.get(name)!
  }, Infinity)
  sorted.reduce((bottom, name, index) => {
    top.set(name, Math.max(top.get(name)!, index > 0 ? bottom + gap(sorted[index - 1]!, name) : floor))
    return top.get(name)! + height(name)
  }, floor)
}

/**
 * How wide and how tall each fetch and each step stands. A closed box is as
 * wide as the longest name its column kind holds, rounded up to an even width
 * so its middle lands on a whole unit, beside the room its control takes where
 * the step declares a process, and where it tells its summary, at least
 * `told.width` wide and as tall as its head and that summary, whereas an open
 * box is `open.width` wide and as tall as its head and its process.
 */
export function sized(
  steps   : readonly Named[],
  fetched : readonly Named[],
  sheets  : ReadonlyMap<string, Piece>,
  told    : ReadonlyMap<string, Piece>,
  graph   : Graph
): Map<string, { h: number, w: number }> {
  const { box } = graph
  const widest  = (names: readonly string[]): number =>
    2 * Math.ceil(Math.max(1, ...names.map(name => name.length)) * box.text * box.advance / 2) + box.pad * 2
  const named   = widest(steps.map(step => step.name))
  const fetch   = widest(fetched.map(one => one.name))
  const step    = ({ name, process }: Named): { h: number, w: number } => {
    const sheet  = sheets.get(name)
    const said   = told.get(name)
    const closed = named + (process ? box.toggle : 0)
    if (sheet) return { h: box.height + sheet.height, w: graph.open.width }
    return said ? { h: box.height + said.height, w: Math.max(closed, graph.told.width) } : { h: box.height, w: closed }
  }
  return new Map([
    ...fetched.map(one => [one.name, { h: box.height, w: fetch }] as const),
    ...steps.map(one => [one.name, step(one)] as const)
  ])
}

/**
 * The lane each edge takes through each column between the box it leaves and
 * the box it reaches, from left to right.
 *
 * Args:
 *   all   : Every edge between two boxes.
 *   named : The boxes of each column, the column of the fetches first.
 */
export function laned<Edge extends Link>(all: readonly Edge[], named: readonly (readonly string[])[]): Map<Edge, Lane[]> {
  const index = new Map(named.flatMap((names, at) => names.map(name => [name, at] as const)))
  return new Map(all.map(edge => [edge, Array.from(
    { length: index.get(edge.to)! - index.get(edge.from)! - 1 },
    (_, step) => ({ at: index.get(edge.from)! + step + 1, name: `${edge.from}>${edge.to}#${step}` })
  )] as const))
}

/**
 * Seats every box in its column, the columns from left to right from
 * `plate.edge` and `columns.gap` apart, each as wide as its widest box.
 *
 * Args:
 *   named : The boxes of each column, the column of the fetches first.
 *   size  : How wide and how tall each box stands.
 *   top   : The top each box stands at on the plate.
 *   graph : How much room the columns are given.
 *
 * Returns:
 *   The seat of every box, a seat for a lane spanning its column at the
 *   top given, and how wide the plate stands.
 */
export function seated(
  named : readonly (readonly string[])[],
  size  : ReadonlyMap<string, { h: number, w: number }>,
  top   : (name: string) => number,
  graph : Graph
): { at: Map<string, Seat>, lane: (lane: Lane, y: number) => Seat, width: number } {
  const { columns: { gap }, plate, route } = graph
  const at   = new Map<string, Seat>()
  const span = new Map<number, readonly [number, number]>()
  let left   = plate.edge

  named.forEach((names, depth) => {
    if (names.length === 0) return
    const wide = Math.max(...names.map(name => size.get(name)!.w))
    names.forEach(name => {
      const { h, w } = size.get(name)!
      at.set(name, { depth: depth - 1, h, left, right: left + w, w, x: left + w / 2, y: top(name) })
    })
    span.set(depth, [left, left + wide])
    left += wide + gap
  })

  return {
    at    : at,
    lane  : (lane, y) => {
      const [from, to] = span.get(lane.at)!
      return { depth: lane.at - 1, h: route.lane, left: from, right: to, w: to - from, x: (from + to) / 2, y }
    },
    width : Math.max(plate.edge, left - gap) + plate.edge
  }
}

/**
 * The boxes of each column with the lanes crossing it after them, leaving out
 * an empty column, and every edge chained through its lanes, which is what
 * `placed` settles.
 */
export function threaded(
  named : readonly (readonly string[])[],
  lanes : ReadonlyMap<Link, readonly Lane[]>
): { columns: string[][], links: Link[] } {
  const crossed = [...lanes.values()].flat()
  return {
    columns : named.map((names, at) => [...names, ...crossed.filter(lane => lane.at === at).map(lane => lane.name)])
      .filter(names => names.length > 0),
    links   : [...lanes].flatMap(([edge, list]) => {
      const chain = [edge.from, ...list.map(lane => lane.name), edge.to]
      return chain.slice(1).map((to, step) => ({ from: chain[step]!, to }))
    })
  }
}
