import * as analysis        from '../../lib/shared/analysis.ts'
import { type Run, routed } from '../../lib/shared/analysis-runs.ts'

/** A graph deep enough to make a run span more than one layer, which is what needs a trunk. */
export const CHAIN: analysis.Step[] = [
  { kind: 'object', name: 'source', reads: [],                   says: 'Returns the rows' },
  { kind: 'table',  name: 'left',   reads: ['source'],           says: 'Returns the left' },
  { kind: 'table',  name: 'right',  reads: ['source'],           says: 'Returns the right' },
  { kind: 'table',  name: 'joined', reads: ['left', 'right'],    says: 'Returns the join' },
  { kind: 'object', name: 'fitted', reads: ['joined', 'source'], says: 'Returns the fit' }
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

/** A wide band under a long run, which is what makes the search for a column tighten. */
export const CROWDED: analysis.Step[] = [
  { kind: 'object', name: 'top', reads: [], says: 'Returns the rows' },
  ...['one', 'two', 'three', 'four', 'five'].map((name): analysis.Step =>
    ({ kind: 'table', name, reads: ['top'], says: `Returns the ${name}` })),
  { kind: 'object', name: 'last', reads: ['one', 'top'], says: 'Returns the fit' }
]

/** A wide first layer over a narrow one, which is what leaves a column room past the last box. */
const WIDE: analysis.Step[] = [
  { kind: 'object', name: 'one',   reads: [],             says: 'Returns the first' },
  { kind: 'object', name: 'two',   reads: [],             says: 'Returns the second' },
  { kind: 'object', name: 'three', reads: [],             says: 'Returns the third' },
  { kind: 'object', name: 'four',  reads: [],             says: 'Returns the fourth' },
  { kind: 'table',  name: 'mid',   reads: ['one'],        says: 'Returns the middle' },
  { kind: 'table',  name: 'end',   reads: ['mid', 'two'], says: 'Returns the last' }
]

/** A step naming something the graph holds no step for, which draws no run. */
export const DANGLING: analysis.Step[] = [
  { kind: 'object', name: 'here',  reads: [],          says: 'Returns what there is' },
  { kind: 'table',  name: 'after', reads: ['missing'], says: 'Returns what follows' },
  { kind: 'table',  name: 'also',  reads: ['here'],    says: 'Returns what else' }
]

/** Every graph whose routing has to hold, named for what each one is built to strain. */
export const GRAPHS: readonly [string, analysis.Step[]][] = [
  ['a chain', CHAIN],
  ['a deep graph', DEEP],
  ['a crowded plate', CROWDED],
  ['a wide layer over a narrow one', WIDE],
  ['a dangling read', DANGLING]
]

/** Where every box sits and where every run goes, which most of the checks measure against. */
export const seats = (
  steps: analysis.Step[] = CHAIN
): { plan: analysis.Laid, runs: Run[] } => {
  const plan = analysis.laid(steps)
  return { plan, runs: routed(plan) }
}

/** The one run between two named steps, which the trunk checks measure. */
export const between = (runs: readonly Run[], from: string, to: string): Run =>
  runs.filter(run => run.from === from).find(run => run.to === to)!

/** Only the runs spanning more than one layer, which are the ones needing a trunk. */
export const spanning = (plan: analysis.Laid, runs: readonly Run[]): Run[] =>
  runs.filter(run => plan.at.get(run.to)!.depth > plan.at.get(run.from)!.depth + 1)

/** Every box a column at `x` would pass through on its way between two layers. */
export const crossedBy = (
  plan : analysis.Laid,
  x    : number,
  top  : number,
  foot : number
): analysis.Seat[] =>
  [...plan.at.values()]
    .filter(seat => seat.y > top)
    .filter(seat => seat.y < foot)
    .filter(seat => x > seat.left)
    .filter(seat => x < seat.right)
