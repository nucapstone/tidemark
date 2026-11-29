import type { Graph } from './schemas.ts'
import type { Piece } from './sheet.ts'

/**
 * An edge between two boxes, by the names of the box it leaves and the box
 * it reaches.
 */
interface Link {
  from : string
  to   : string
}

/**
 * A box by the name it is drawn under.
 */
interface Named {
  name: string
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
 * runs with a box held where a reader moved it.
 *
 * Each box starts stacked in its column in the order given, then three sweeps
 * run, left to right, right to left, and left to right again, each giving
 * every box a target, the mean middle of the boxes it reads on the way right
 * or of the boxes reading it on the way left, or its own middle where it has
 * none, and settling each column on those targets, as `settled` sets out. A
 * pinned box takes its pin as its target.
 *
 * Args:
 *   columns : The boxes of each column, each in the order to start from.
 *   links   : Every edge between two boxes.
 *   height  : How tall each box stands.
 *   pins    : The top each box moved by hand holds.
 *   gap     : The room between two boxes in one column.
 *
 * Returns:
 *   The top of every box, which a plate lifts onto its margin.
 */
export function placed(
  columns : readonly (readonly string[])[],
  links   : readonly Link[],
  height  : (name: string) => number,
  pins    : ReadonlyMap<string, number>,
  gap     : number
): Map<string, number> {
  const top    = new Map<string, number>()
  const middle = (name: string): number => top.get(name)! + height(name) / 2
  const order  = new Map(columns.flatMap(column => column.map((name, index) => [name, index] as const)))

  columns.forEach(column => column.reduce((floor, name) => {
    top.set(name, floor)
    return floor + height(name) + gap
  }, 0))

  const sweep = (rightward: boolean): void => {
    (rightward ? columns : columns.toReversed()).forEach(column => {
      const targets = new Map(column.map(name => {
        const pin  = pins.get(name)
        const near = links.filter(link => rightward ? link.to === name : link.from === name)
          .map(link => rightward ? link.from : link.to)
        const mean = near.length > 0 ? near.reduce((sum, one) => sum + middle(one), 0) / near.length : middle(name)
        return [name, pin === undefined ? mean : pin + height(name) / 2] as const
      }))
      settled(column, { gap, height, order, pins, targets, top })
    })
  }

  sweep(true)
  sweep(false)
  sweep(true)
  return top
}

/**
 * Settles one column on the middle each of its boxes takes as its target,
 * writing each top into `top`. A column with no pinned box sorts by each
 * box's target, packs each below the last `gap` apart, and shifts the whole
 * column by the mean of how far each box missed, so the column stays
 * centered on its targets. A pinned box holds the top its target sets, the
 * boxes below it pushed down and those above lifted clear.
 */
function settled(column: readonly string[], {
  gap,
  height,
  order,
  pins,
  targets,
  top
}: {
  gap     : number
  height  : (name: string) => number
  order   : ReadonlyMap<string, number>
  pins    : ReadonlyMap<string, number>
  targets : ReadonlyMap<string, number>
  top     : Map<string, number>
}): void {
  const sorted = column.toSorted((one, two) => targets.get(one)! - targets.get(two)! || order.get(one)! - order.get(two)!)
  const goal   = (name: string): number => targets.get(name)! - height(name) / 2
  const pinned = column.some(name => pins.has(name))

  sorted.reduce((floor, name) => {
    top.set(name, pinned && pins.has(name) ? goal(name) : Math.max(goal(name), floor))
    return Math.max(floor, top.get(name)! + height(name) + gap)
  }, -Infinity)

  if (!pinned) {
    const drift = sorted.reduce((sum, name) => sum + top.get(name)! - goal(name), 0) / sorted.length
    sorted.forEach(name => top.set(name, top.get(name)! - drift))
    return
  }

  sorted.toReversed().reduce((ceiling, name) => {
    top.set(name, Math.min(top.get(name)!, ceiling - height(name) - gap))
    return top.get(name)!
  }, Infinity)
}

/**
 * How wide and how tall each fetch and each step stands. A closed box is as
 * wide as the longest name its column kind holds, rounded up to an even width
 * so its middle lands on a whole unit, beside the room its control takes,
 * whereas an open box is `open.width` wide and as tall as its head and its
 * process.
 */
export function sized(
  steps   : readonly Named[],
  fetched : readonly Named[],
  sheets  : ReadonlyMap<string, Piece>,
  graph   : Graph
): Map<string, { h: number, w: number }> {
  const { box } = graph
  const widest  = (names: readonly string[]): number =>
    2 * Math.ceil(Math.max(1, ...names.map(name => name.length)) * box.text * box.advance / 2) + box.pad * 2
  const closed  = widest(steps.map(step => step.name)) + box.toggle
  const fetch   = widest(fetched.map(one => one.name))
  return new Map([
    ...fetched.map(one => [one.name, { h: box.height, w: fetch }] as const),
    ...steps.map(step => [step.name, sheets.has(step.name)
      ? { h: box.height + sheets.get(step.name)!.height, w: graph.open.width }
      : { h: box.height, w: closed }] as const)
  ])
}
