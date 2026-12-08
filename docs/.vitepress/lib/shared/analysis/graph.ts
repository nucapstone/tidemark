import { depths, laned, placed, seated, sized, threaded } from './place.ts'
import { GRAPH, type Graph }                  from './schemas.ts'
import { type Piece, type Process, piecesOf, sheetOf, summaryOf } from './sheet.ts'
import { closure }                            from '../common/closure.ts'
import source                                 from '../../rendered/graph.json' with { type: 'json' }
import { type Slot, token }                   from '../drawing/paint.ts'
import { type RoleName, swatch }              from '../identity/palette.ts'

export interface Edge {
  from : string
  to   : string
}

/**
 * A `tidemark fetch` subcommand, drawn ahead of the graph, beside the steps
 * taking a snapshot of a directory it writes.
 */
export interface Fetch {
  feeds : readonly string[]
  name  : string
}

/**
 * The graph once laid out. `columns` holds the steps of each column from left
 * to right, each from the top down, `at` the seat of every step and every
 * fetch, `feeds` an edge from each fetch to each step it feeds, `moved` how
 * far each step stands below its top in the free layout, `sheets` the process
 * each open step draws beneath its head, `told` the summary each step sets
 * beneath its name in the expanded view, and `ways` the lane each edge
 * spanning several columns takes through each column it crosses, from left
 * to right.
 */
export interface Laid {
  at      : Map<string, Seat>
  columns : Step[][]
  edges   : readonly Edge[]
  feeds   : readonly Edge[]
  fetches : readonly Fetch[]
  graph   : Graph
  height  : number
  moved   : ReadonlyMap<string, number>
  sheets  : ReadonlyMap<string, Piece>
  steps   : readonly Step[]
  told    : ReadonlyMap<string, Piece>
  ways    : ReadonlyMap<Edge, readonly Seat[]>
  width   : number
}

export type Mark = keyof typeof SLOT

/**
 * What the check on a step's table states to a reader, meaning the schema it
 * is checked against and one sentence for each promise the check keeps, as
 * `docs:render` wrote them from that schema.
 */
export interface Promises {
  model     : string
  sentences : readonly string[]
}

/**
 * Where a step or a fetch sits once the graph has been laid out, `depth`
 * counting the step columns from the first, which a fetch stands ahead of at
 * -1. Both edges are set once beside the center, since the routing, the
 * drawing, and the tide each measure from a border.
 */
export interface Seat {
  readonly depth : number
  readonly h     : number
  readonly left  : number
  readonly right : number
  readonly w     : number
  readonly x     : number
  readonly y     : number
}

/**
 * Where a reader has set the graph, meaning the steps open into their process,
 * how far each step moved up or down its column stands below its top in the
 * free layout, and whether the graph stands expanded.
 */
export interface Seen {
  opened? : ReadonlySet<string>
  pins?   : ReadonlyMap<string, number>
  told?   : boolean
}

export interface Step {
  kind      : StepKind
  name      : string
  reads     : readonly string[]
  says      : string
  process?  : Process | null
  promises? : Promises | null
}

type StepKind = Exclude<Mark, 'entry' | 'fetch' | (typeof TIDES)[number]>

/**
 * Which slot of the drawing vocabulary paints each mark. The step kinds the
 * package declares are the members other than the entry, the fetch, and the
 * two tides, and the suite rather than the compiler holds each kind the
 * package adds to a slot.
 */
export const SLOT = {
  entry  : 'accent',
  fetch  : 'faint',
  from   : 'sand',
  into   : 'trace',
  object : 'pulse',
  table  : 'stand'
} as const satisfies Readonly<Record<string, Slot>>
export const STEPS = source as readonly Step[]
/**
 * The two marks that name a direction rather than something a step returns,
 * which the key draws as a ring and which no step ever carries.
 */
export const TIDES = ['from', 'into'] as const satisfies readonly Mark[]
/**
 * The role each mark's words take wherever they stand as text, such as a name
 * in the key or a label on a step's card, which reads on every ground where the
 * mark's own hue would read only as a mark. A mark missing here takes its hue.
 */
export const WORDS = {
  entry : 'apricot-text',
  from  : 'cashmere-text',
  into  : 'deep',
  table : 'celadon-text'
} as const satisfies Partial<Record<Mark, RoleName>>

/**
 * Every step the named one descends from among `steps`, itself included, where
 * a read naming a step the graph does not declare is left out.
 */
export function above(name: string, steps: readonly Step[] = STEPS): Set<string> {
  const declared = edges(steps)
  return closure(name, one => declared.filter(edge => edge.to === one).map(edge => edge.from))
}

/** Every step descending from the named one among `steps`, itself included. */
export const below = (name: string, steps: readonly Step[] = STEPS): Set<string> =>
  closure(name, one => readers(one, steps))

export const by = (steps: readonly Step[], name: string): Step | undefined =>
  steps.find(step => step.name === name)

/**
 * Every edge the graph declares, as a pair of step names, where a read naming
 * a step the graph does not declare draws no edge, since the plate holds
 * nowhere to draw it from.
 */
export const edges = (steps: readonly Step[] = STEPS): Edge[] =>
  steps.flatMap(step => step.reads
    .filter(read => by(steps, read))
    .map(read => ({ from: read, to: step.name })))

/**
 * Every `tidemark fetch` subcommand a step names as writing what it reads,
 * in name order, each beside the steps it feeds in name order.
 */
export function fetches(steps: readonly Step[] = STEPS): Fetch[] {
  const named = Map.groupBy(
    steps.flatMap(step => (step.process?.fetched ?? []).map(name => ({ name, step: step.name }))),
    one => one.name
  )
  return [...named]
    .toSorted(([one], [two]) => one.localeCompare(two))
    .map(([name, list]) => ({ feeds: list.map(one => one.step).toSorted(), name }))
}

export const ink = (mark: Mark): string => token(SLOT[mark])

export const inkOf = (step: Step): string => ink(markOf(step))

/**
 * Every step the named one touches, meaning the steps it descends from, the
 * steps that descend from it, and the step itself.
 *
 * A read naming a step the graph does not declare is left out, so every name
 * this returns has a seat on the plate.
 *
 * Args:
 *   name  : The step a reader is holding.
 *   steps : The steps to search, by default the ones the package declares.
 */
export const kin = (name: string, steps: readonly Step[] = STEPS): Set<string> =>
  above(name, steps).union(below(name, steps))

export const kinds = (steps: readonly Step[] = STEPS): Mark[] =>
  [...new Set(steps.map(markOf))].toSorted()

export const label = (plan: Laid): string =>
    `The ${plan.steps.length} steps of the analysis graph in ${plan.columns.length} columns, `
  + `with ${plan.edges.length} edges between them, `
  + 'each drawn from the step it leaves into the step it reaches'

/**
 * Gives every step and every fetch a seat, on a plate sized to hold them.
 *
 * Each step stands in the column of its depth, behind a column of the fetches
 * where any step names one, each box as wide and tall as `sized` finds it.
 * An edge spanning several columns takes a lane `route.lane` tall in each
 * column it crosses, which `placed` settles beside the boxes of that column,
 * so the edge passes between the boxes rather than under one. Two lanes stand
 * `route.lane` apart, and a lane stands `box.gap` clear of a box. Each box and
 * lane stands where `placed` finds, the plate holding every box with
 * `plate.edge` beside its outer columns and `plate.top` above and below, lifted
 * from the free layout's highest top so a moved step shifts no other column.
 *
 * Args:
 *   steps : The steps to lay out, which default to the ones the package
 *     declares.
 *   graph : How much room the boxes, the columns, and the edges are given.
 *   seen  : The steps opened and moved, and whether the graph is expanded.
 */
export function laid(steps: readonly Step[] = STEPS, graph: Graph = GRAPH, seen: Seen = {}): Laid {
  const { box, plate, route } = graph
  const fetched = fetches(steps)
  const deep    = depths(steps)
  const sheets  = piecesOf(steps.filter(step => seen.opened?.has(step.name)), sheetOf, graph.open.width, graph)
  const told    = piecesOf(seen.told ? steps : [], summaryOf, graph.told.width, graph)
  const size    = sized(steps, fetched, sheets, told, graph)
  const columns = [...Map.groupBy(steps, step => deep.get(step.name)!)]
    .toSorted(([one], [two]) => one - two)
    .map(([, column]) => column)
  const named    = [fetched.map(fetch => fetch.name), ...columns.map(column => column.map(step => step.name))]
  const declared = edges(steps)
  const feeds    = fetched.flatMap(fetch => fetch.feeds.map(to => ({ from: fetch.name, to })))
  const lanes    = laned([...feeds, ...declared], named)
  const threads  = threaded(named, lanes)
  const tops     = placed(
    threads.columns,
    threads.links,
    name => size.get(name)?.h ?? route.lane,
    seen.pins ?? new Map(),
    (upper, lower) => size.has(upper) || size.has(lower) ? box.gap : route.lane
  )
  const lift  = plate.top - (tops.free.size > 0 ? Math.min(...tops.free.values()) : 0)
  const top   = (name: string): number => tops.top.get(name)! + lift
  const stood = seated(named, size, top, graph)
  const ways  = new Map([...lanes].map(([edge, list]) =>
    [edge, list.map(lane => stood.lane(lane, top(lane.name)))] as const))
  const at    = stood.at
  const seats = [...at.values(), ...[...ways.values()].flat()]

  return {
    at      : at,
    columns : columns.map(column => column.toSorted((one, two) => at.get(one.name)!.y - at.get(two.name)!.y)),
    edges   : declared,
    feeds   : feeds,
    fetches : fetched,
    graph   : graph,
    height  : Math.max(box.height, ...seats.map(seat => seat.y + seat.h)) + plate.top,
    moved   : new Map(steps.map(step => [step.name, tops.top.get(step.name)! - tops.free.get(step.name)!] as const)),
    sheets  : sheets,
    steps   : steps,
    told    : told,
    ways    : ways,
    width   : stood.width
  }
}

/**
 * The mark a step is painted in, which is its kind, or `entry` where it reads
 * no other step.
 */
export const markOf = (step: Step): Mark => step.reads.length > 0 ? step.kind : 'entry'

/**
 * The steps among `steps` that read the named one.
 */
export const readers = (name: string, steps: readonly Step[] = STEPS): string[] =>
  edges(steps).filter(edge => edge.from === name).map(edge => edge.to)

/**
 * The steps a run of the named one computes, that step and every step it
 * descends from, in the order the plate draws them, so each comes after every
 * step it reads. Naming no step runs each step `named` reports false for.
 *
 * Args:
 *   plan : The laid-out graph.
 *   name : The step a run names, or nothing to run them all.
 */
export function runOf(plan: Laid, name?: string): string[] {
  const wanted = name === undefined ? null : above(name, plan.steps)
  return plan.columns.flat()
    .map(step => step.name)
    .filter(one => wanted?.has(one) ?? !named(one, plan.steps))
}

/** Whether a run computes the named step only where it names it, or a step it descends from. */
export const named = (name: string, steps: readonly Step[] = STEPS): boolean =>
  [...above(name, steps)].some(one => by(steps, one)?.process?.named === true)

/**
 * The words a mark takes as text, which is its role in `WORDS` where it has one
 * and its own hue otherwise.
 */
export const word = (mark: Mark): string =>
  mark in WORDS ? swatch(WORDS[mark as keyof typeof WORDS]) : ink(mark)
