import { type Route, routed } from '../../../../docs/.vitepress/lib/shared/analysis/routes.ts'
import * as analysis          from '../../../../docs/.vitepress/lib/shared/analysis/graph.ts'

export const CHAIN: analysis.Step[] = [
  { kind: 'object', name: 'source', reads: [],                   says: 'Returns the rows' },
  { kind: 'table',  name: 'left',   reads: ['source'],           says: 'Returns the left' },
  { kind: 'table',  name: 'right',  reads: ['source'],           says: 'Returns the right' },
  { kind: 'table',  name: 'joined', reads: ['left', 'right'],    says: 'Returns the join' },
  { kind: 'object', name: 'fitted', reads: ['joined', 'source'], says: 'Returns the fit' }
]
const CROWDED: analysis.Step[] = [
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
/**
 * A graph whose two entries each take a snapshot of what a fetch writes, one
 * fetch feeding both, and whose last step opens into a process split two ways.
 */
export const FETCHED: analysis.Step[] = [
  {
    kind    : 'object',
    name    : 'parts',
    process : { fetched: ['tidemark fetch swot'], operations: [], summary: 'Records the parts.' },
    reads   : [],
    says    : 'Returns the parts'
  },
  {
    kind    : 'object',
    name    : 'samples',
    process : { fetched: ['tidemark fetch coast', 'tidemark fetch swot'], operations: [], summary: 'Builds the samples.' },
    reads   : [],
    says    : 'Returns the samples'
  },
  {
    kind    : 'table',
    name    : 'heights',
    process : {
      fetched    : [],
      operations : [
        { does: 'Gather the samples near each gauge', items: [], runs: ['Samples.nearby'], settings: [{ default: 5000, name: 'radius_m' }] },
        {
          branches : [
            { name: 'Level 2', operations: [{ does: 'Keep the usable samples', items: ['Pass the flag'], runs: [], settings: [] }] },
            { name: 'Level 3', operations: [{ does: 'Keep the usable samples', items: [], runs: [], settings: [] }] }
          ],
          over : 'by level'
        },
        { does: '', items: [], runs: ['Gathered.reduced'], settings: [{ default: ['median', 'clipped'], name: 'reduction' }] }
      ],
      summary : 'Works out one height per pass at each gauge.'
    },
    reads : ['parts', 'samples'],
    says  : 'Returns the heights'
  }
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
  ['a crowded column', CROWDED],
  ['a wide column beside a narrow one', WIDE],
  ['a dangling read', DANGLING],
  ['a graph with fetches ahead of it', FETCHED]
]

/**
 * Each pair of boxes sharing a column that stand closer than the gap the
 * plate keeps between them, which a sound layout never leaves.
 */
export const crowded = (plan: analysis.Laid): string[][] =>
  plan.columns.flatMap(column => column.slice(1).flatMap((step, index) => {
    const above = plan.at.get(column[index]!.name)!
    return plan.at.get(step.name)!.y - (above.y + above.h) < plan.graph.box.gap - 1e-9
      ? [[column[index]!.name, step.name]]
      : []
  }))

/**
 * A graph of one step named `name` that reads nothing and says nothing.
 */
export const lone = (name: string): analysis.Step[] => [{ kind: 'object', name, reads: [], says: '' }]

export const seats = (steps: analysis.Step[] = CHAIN): { plan: analysis.Laid, routes: Route[] } => {
  const plan = analysis.laid(steps)
  return { plan, routes: routed(plan) }
}
