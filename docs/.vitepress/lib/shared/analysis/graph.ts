import { type EdgeLabel, type GraphLabel, type NodeLabel, graphlib, layout } from '@dagrejs/dagre'

import { GRAPH, type Graph } from './schemas.ts'
import { closure }           from '../closure.ts'
import source                from '../../rendered/graph.json' with { type: 'json' }
import { type Slot, token }  from '../drawing/paint.ts'
import type { Point }        from '../svg.ts'

export interface Edge {
  from : string
  to   : string
}

/**
 * The graph once laid out, where `columns` holds the column each edge spanning
 * more than one layer descends, keyed by the edge in `edges` it belongs to.
 */
export interface Laid {
  at      : Map<string, Seat>
  bands   : Step[][]
  columns : ReadonlyMap<Edge, number>
  edges   : readonly Edge[]
  graph   : Graph
  height  : number
  steps   : readonly Step[]
  width   : number
}

export type Mark = keyof typeof SLOT

/**
 * What dagre hands back, as where each step's box is centered, where each edge
 * spanning more than one layer descends, and how tall the layers stand.
 */
interface Plot {
  center : (name: string) => Point
  column : (edge: Edge) => number
  height : number
}

/**
 * Where a step sits once the graph has been laid out. Both edges are set once
 * beside the center, since the routing, the drawing, and the tide each measure
 * from a border.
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

export interface Step {
  kind  : StepKind
  name  : string
  reads : readonly string[]
  says  : string
}

type StepKind = Exclude<Mark, 'entry' | (typeof TIDES)[number]>

/**
 * Which slot of the drawing vocabulary paints each mark. The step kinds the
 * package declares are the members other than the entry and the two tides, and
 * the suite rather than the compiler holds each kind the package adds to a
 * slot.
 */
export const SLOT = {
  entry  : 'accent',
  from   : 'solve',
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
 * Lays the steps out through dagre, which sorts them into layers, orders each
 * layer to keep the edges from crossing, and stands each edge spanning more
 * than one layer on a column of its own, clear of every box it passes.
 *
 * Steps sharing a layer, the steps they read, and the steps reading them are
 * laid out alike, so they take their spots in the order the package declares
 * them, whichever order dagre left them in, and their edges trade with them.
 */
function plotted(steps: readonly Step[], declared: readonly Edge[], w: number, graph: Graph): Plot {
  const { box, route, rows } = graph
  const plot                 = new graphlib.Graph<GraphLabel, NodeLabel, EdgeLabel>()
    .setGraph({ edgesep: route.apart, nodesep: box.gutter, ranksep: rows.gap })

  steps.forEach(step => plot.setNode(step.name, { height: box.height, width: w }))
  declared.forEach(one => plot.setEdge(one.from, one.to, { labelpos: 'c' }))
  layout(plot)

  const across = (name: string): number => plot.node(name).x!
  const twin   = (step: Step): string => JSON.stringify([
    plot.node(step.name).y,
    declared.filter(one => one.to === step.name)
      .map(one => one.from)
      .toSorted(),
    declared.filter(one => one.from === step.name).map(one => one.to)
  ])
  const spots = new Map([...Map.groupBy(steps, twin).values()].flatMap(group => {
    const held = group.map(step => step.name).toSorted((one, two) => across(one) - across(two))
    return group.map((step, index) => [step.name, held[index]!] as const)
  }))
  const spot = (name: string): string => spots.get(name)!

  return {
    center : name => [across(spot(name)), plot.node(spot(name)).y!],
    column : one => plot.edge(spot(one.from), spot(one.to)).points![1]!.x,
    height : plot.graph().height!
  }
}

export const by = (steps: readonly Step[], name: string): Step | undefined =>
  steps.find(step => step.name === name)

/**
 * Every edge the graph declares, as a pair of step names.
 *
 * A read naming a step the graph does not declare draws no edge, since the
 * plate holds nowhere to draw it from.
 */
export const edges = (steps: readonly Step[] = STEPS): Edge[] =>
  steps.flatMap(step => step.reads
    .filter(read => by(steps, read))
    .map(read => ({ from: read, to: step.name })))

export const ink = (mark: Mark): string => token(SLOT[mark])

/**
 * Every step the named one touches, meaning the steps it descends from, the
 * steps that descend from it, and the step itself.
 *
 * A read naming a step the graph does not declare is left out, so every name
 * this returns has a seat on the plate.
 *
 * Args:
 *   name  : The step a reader is holding.
 *   steps : The steps to search, which default to the ones the package
 *     declares.
 */
export function kin(name: string, steps: readonly Step[] = STEPS): Set<string> {
  const declared = edges(steps)
  return closure(name, one => declared.filter(edge => edge.to === one).map(edge => edge.from))
    .union(closure(name, one => declared.filter(edge => edge.from === one).map(edge => edge.to)))
}

export const kinds = (steps: readonly Step[] = STEPS): Mark[] =>
  [...new Set(steps.map(markOf))].toSorted()

export const label = (plan: Laid): string =>
    `The ${plan.steps.length} steps of the analysis graph in ${plan.bands.length} layers, `
  + `with ${plan.edges.length} edges between them, `
  + 'each drawn from the step it leaves into the step it reaches'

/**
 * Gives every step a seat and every edge spanning more than one layer a column,
 * on a plate sized to hold them.
 *
 * Every box is as wide as the longest name the graph declares, rounded up to
 * an even width so every box's middle lands on a whole unit, and the plate
 * holds every box and every column with `rows.edge` and half a gutter to spare,
 * so a graph declaring no step lays a plate one box wide.
 *
 * Args:
 *   steps : The steps to lay out, which default to the ones the package
 *     declares.
 *   graph : How much room the boxes, the layers, and the edges are given.
 */
export function laid(steps: readonly Step[] = STEPS, graph: Graph = GRAPH): Laid {
  const { box, rows } = graph
  const longest       = Math.max(1, ...steps.map(step => step.name.length))
  const w             = 2 * Math.ceil(longest * box.text * box.advance / 2) + box.pad * 2
  const declared      = edges(steps)
  const plot          = plotted(steps, declared, w, graph)
  const bands         = [...Map.groupBy(steps, step => plot.center(step.name)[1])]
    .toSorted(([one], [two]) => one - two)
    .map(([, band]) => band.toSorted((one, two) =>
      plot.center(one.name)[0] - plot.center(two.name)[0]))
  const depth = new Map(bands.flatMap((band, index) =>
    band.map(step => [step.name, index] as const)))
  const down = new Map(declared
    .filter(one => depth.get(one.to)! > depth.get(one.from)! + 1)
    .map(one => [one, plot.column(one)]))
  const xs     = steps.map(step => plot.center(step.name)[0])
  const across = [0, w, ...xs.flatMap(x => [x - w / 2, x + w / 2]), ...down.values()]
  const reach  = rows.edge + box.gutter / 2
  const lo     = Math.min(...across) - reach
  const at     = new Map<string, Seat>()

  bands.forEach((band, index) => band.forEach(step => {
    const [x, y] = plot.center(step.name)
    const middle = Math.round(x - lo)
    at.set(step.name, {
      depth : index,
      h     : box.height,
      left  : middle - w / 2,
      right : middle + w / 2,
      w     : w,
      x     : middle,
      y     : rows.top + y - box.height / 2
    })
  }))

  return {
    at      : at,
    bands   : bands,
    columns : new Map([...down].map(([one, x]) => [one, Math.round(x - lo)])),
    edges   : declared,
    graph   : graph,
    height  : rows.top * 2 + Math.max(box.height, plot.height),
    steps   : steps,
    width   : Math.max(...across) + reach - lo
  }
}

/**
 * The mark a step is painted in, which is its kind, or `entry` where it reads
 * no other step.
 */
export const markOf = (step: Step): Mark => step.reads.length > 0 ? step.kind : 'entry'
