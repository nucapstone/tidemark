import * as runs     from './analysis-runs.ts'
import { GRAPH }     from './analysis-schemas.ts'
import * as analysis from './analysis.ts'
import * as recorder from './recorder.ts'
import * as svg      from './svg.ts'

export const OVER = 'tm-dag-over'
export const WASH = 'tm-dag-wash'

const ends = (run: runs.Run): readonly [svg.Point, svg.Point] =>
  [run.points[0]!, run.points.at(-1)!]

const haloed = (seat: analysis.Seat): Record<string, number> => ({
  height : seat.h + GRAPH.lit.halo * 2,
  width  : seat.w + GRAPH.lit.halo * 2,
  x      : seat.left - GRAPH.lit.halo,
  y      : seat.y - GRAPH.lit.halo
})

/**
 * A run's gradient, laid along the straight line between its two ends, so the
 * color at the arrival is the color of the step it reaches.
 */
const gradient = (id: string, run: runs.Run, from: analysis.Mark, to: analysis.Mark): string => {
  const [head, foot] = ends(run)
  return svg.el('linearGradient', {
    gradientUnits : 'userSpaceOnUse',
    id,
    x1: head[0], x2: foot[0], y1: head[1], y2: foot[1]
  }, ([[0, from], [GRAPH.run.blend[0], from], [GRAPH.run.blend[1], to], [1, to]] as const)
    .map(([offset, mark]) => svg.el('stop', { offset, 'stop-color': analysis.ink(mark) })))
}

const gradientOf = (index: number): string => `tm-dag-g${index}`
const sill = (at: Record<string, string>, x: number, y: number, mark: analysis.Mark): string =>
  svg.el('path', {
    ...at,
    class  : 'tm-dag-sill',
    d      : `M${svg.xy([x - GRAPH.run.sill / 2, y])} h${GRAPH.run.sill}`,
    stroke : analysis.ink(mark)
  })

const drawRuns = (drawn: readonly runs.Run[], mark: (name: string) => analysis.Mark): string[] =>
  drawn.flatMap((run, index) => {
    const at           = { 'data-from': run.from, 'data-to': run.to }
    const [head, foot] = ends(run)
    return [
      svg.el('path', {
        ...at,
        class  : 'tm-dag-run',
        d      : svg.eased(run.points, GRAPH.run.bend),
        stroke : `url(#${gradientOf(index)})`
      }),
      sill(at, head[0], head[1], mark(run.from)),
      sill(at, foot[0], foot[1], mark(run.to))
    ]
  })

/**
 * Every step drawn, as its box, its name, its own sentence, and the area a
 * reader may reach for. The box takes the focus, so a reader holding a step
 * with the keyboard lights it the way a pointer does.
 */
const drawSteps = (plan: analysis.Laid): string[] =>
  plan.steps.map(step => {
    const seat = plan.at.get(step.name)!
    return svg.el('g', {
      class       : 'tm-dag-step',
      'data-near' : '1',
      'data-step' : step.name,
      role        : 'img',
      tabindex    : 0
    }, [
      svg.el('title', {}, [svg.escape(step.says ? `${step.name}: ${step.says}` : step.name)]),
      svg.el('rect', {
        class  : 'tm-dag-box',
        height : seat.h,
        rx     : GRAPH.box.radius,
        width  : seat.w,
        x      : seat.left,
        y      : seat.y
      }),
      svg.words(step.name, {
        class       : 'tm-dag-name',
        'font-size' : GRAPH.box.text,
        x           : seat.left + GRAPH.box.pad,
        y           : seat.y + seat.h / 2
      }),
      svg.el('rect', { class: 'tm-dag-reach', ...haloed(seat) })
    ])
  })

/**
 * Draws the analysis graph, as the steps the package declares and the runs
 * between them.
 *
 * The drawing scales to the column it sits in, so a box and the name inside it
 * grow together and the whole plate reads at one size.
 *
 * Args:
 *   plan: The laid-out graph, which defaults to the steps the package declares.
 */
export function analysisGraph(plan: analysis.Laid = analysis.laid()): string {
  const drawn = runs.routed(plan)
  const mark  = (name: string) => analysis.markOf(analysis.by(plan.steps, name)!)

  return recorder.plate(analysis.label(plan), [
    svg.el('defs', {}, drawn.map((run, index) =>
      gradient(gradientOf(index), run, mark(run.from), mark(run.to)))),
    svg.el('g', { class: WASH }),
    svg.el('g', {}, drawRuns(drawn, mark)),
    svg.el('g', {}, drawSteps(plan)),
    svg.el('g', { class: OVER })
  ], plan, 'tm-dag')
}

/**
 * The tide a held step raises, as the wash laid under the drawing and the
 * waterline laid over it.
 *
 * Every step the held one descends from is washed warm and every step it ends
 * up in is washed cool, one wash per step rather than one per layer, so a step
 * standing in the same row as an ancestor is never tinted along with it. The
 * waterline runs in the margins beside the held step's own row, which keeps it
 * off the names it would otherwise cross.
 *
 * Args:
 *   name : The step a reader is holding.
 *   plan : The laid-out graph.
 */
export function tide(name: string, plan: analysis.Laid): { over: string, under: string } {
  const held  = plan.at.get(name)!
  const lit   = analysis.kin(name, plan.steps)
  const row   = plan.bands[held.depth]!.map(step => plan.at.get(step.name)!)
  const left  = Math.min(...row.map(seat => seat.left)) - GRAPH.lit.margin
  const right = Math.max(...row.map(seat => seat.right)) + GRAPH.lit.margin
  const y     = held.y + held.h / 2

  const under = [...lit]
    .map(one => plan.at.get(one)!)
    .filter(seat => seat.depth !== held.depth)
    .map(seat => svg.el('rect', {
      class : 'tm-dag-tint',
      fill  : `color-mix(in oklch, ${analysis.ink(seat.depth < held.depth ? 'from' : 'into')} `
            + '24%, var(--vp-c-bg-alt))',
      rx    : GRAPH.lit.tint,
      ...haloed(seat)
    }))
    .join('')

  const over = svg.el('path', {
    class : 'tm-dag-waterline',
    d     : [[GRAPH.rows.edge - 4, left], [right, plan.width - GRAPH.rows.edge + 4]]
      .map(([from, to]) => svg.level(y, from!, to!)).join(' ')
  })

  return { over, under }
}
