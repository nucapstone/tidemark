import { type Route, routed } from '../../../../docs/.vitepress/lib/shared/analysis/routes.ts'
import * as analysis          from '../../../../docs/.vitepress/lib/shared/analysis/graph.ts'

export const CHAIN: analysis.Step[] = [
  { kind: 'object', name: 'source', reads: [],                   says: 'Returns the rows' },
  { kind: 'table',  name: 'left',   reads: ['source'],           says: 'Returns the left' },
  { kind: 'table',  name: 'right',  reads: ['source'],           says: 'Returns the right' },
  { kind: 'table',  name: 'joined', reads: ['left', 'right'],    says: 'Returns the join' },
  { kind: 'object', name: 'fitted', reads: ['joined', 'source'], says: 'Returns the fit' }
]
export const CROWDED: analysis.Step[] = [
  { kind: 'object', name: 'top', reads: [], says: 'Returns the rows' },
  ...['one', 'two', 'three', 'four', 'five'].map((name): analysis.Step =>
    ({ kind: 'table', name, reads: ['top'], says: `Returns the ${name}` })),
  { kind: 'object', name: 'last', reads: ['one', 'top'], says: 'Returns the fit' }
]
export const DANGLING: analysis.Step[] = [
  { kind: 'object', name: 'here',  reads: [],          says: 'Returns what there is' },
  { kind: 'table',  name: 'after', reads: ['missing'], says: 'Returns what follows' },
  { kind: 'table',  name: 'also',  reads: ['here'],    says: 'Returns what else' }
]
/**
 * A graph whose entry is read again several layers down, which is what puts two
 * trunks over the same stretch of plate and makes them share it out.
 */
export const DEEP: analysis.Step[] = [
  { kind: 'object', name: 'source', reads: [],                       says: 'Returns the rows' },
  { kind: 'table',  name: 'left',   reads: ['source'],               says: 'Returns the left' },
  { kind: 'table',  name: 'right',  reads: ['source'],               says: 'Returns the right' },
  { kind: 'table',  name: 'up',     reads: ['left'],                 says: 'Returns the one' },
  { kind: 'table',  name: 'down',   reads: ['right'],                says: 'Returns the two' },
  { kind: 'table',  name: 'both',   reads: ['up', 'down', 'source'], says: 'Returns the join' },
  { kind: 'object', name: 'fitted', reads: ['both', 'source', 'up'], says: 'Returns the fit' }
]
/**
 * A graph whose one entry alone feeds every step of the row beneath it, so that
 * row is the widest the graph lays and fills the plate.
 */
export const FANNED: analysis.Step[] = [
  { kind: 'object', name: 'root', reads: [], says: 'Returns the rows' },
  ...['one', 'two', 'three', 'four'].map((name): analysis.Step =>
    ({ kind: 'table', name, reads: ['root'], says: `Returns the ${name}` }))
]
const WIDE: analysis.Step[] = [
  { kind: 'object', name: 'one',   reads: [],             says: 'Returns the first' },
  { kind: 'object', name: 'two',   reads: [],             says: 'Returns the second' },
  { kind: 'object', name: 'three', reads: [],             says: 'Returns the third' },
  { kind: 'object', name: 'four',  reads: [],             says: 'Returns the fourth' },
  { kind: 'table',  name: 'mid',   reads: ['one'],        says: 'Returns the middle' },
  { kind: 'table',  name: 'end',   reads: ['mid', 'two'], says: 'Returns the last' }
]
export const GRAPHS: readonly [string, analysis.Step[]][] = [
  ['a chain', CHAIN],
  ['a deep graph', DEEP],
  ['a crowded plate', CROWDED],
  ['a wide layer over a narrow one', WIDE],
  ['a dangling read', DANGLING]
]

export const between = (routes: readonly Route[], from: string, to: string): Route =>
  routes.find(route => route.from === from && route.to === to)!

export const crossedBy = (plan: analysis.Laid, x: number, top: number, foot: number): analysis.Seat[] =>
  [...plan.at.values()].filter(seat => top < seat.y && seat.y < foot && seat.left < x && x < seat.right)

/**
 * A graph of one step named `name` that reads nothing and says nothing.
 */
export const lone = (name: string): analysis.Step[] => [{ kind: 'object', name, reads: [], says: '' }]

export const seats = (steps: analysis.Step[] = CHAIN): { plan: analysis.Laid, routes: Route[] } => {
  const plan = analysis.laid(steps)
  return { plan, routes: routed(plan) }
}

export const spanning = (plan: analysis.Laid, routes: readonly Route[]): Route[] =>
  routes.filter(route => plan.at.get(route.to)!.depth > plan.at.get(route.from)!.depth + 1)
