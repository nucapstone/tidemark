import * as analysis from './analysis.ts'
import * as runs     from './analysis-runs.ts'
import * as recorder from './recorder.ts'
import * as svg      from './svg.ts'

/**
 * Where along a run the color changes from the step it leaves to the step it
 * reaches. The change is held back to the last stretch, so it falls where the
 * run arrives rather than halfway along.
 */
const TURN = [0, 0.6, 0.9, 1] as const

/** Past which offset a stop takes the color of the step the run reaches. */
const ARRIVED = 0.75

/** How wide an arc a run takes at each corner it turns. */
const BEND = 7

/** The bar a run lays on the border it leaves from and lands on, wider than the run itself. */
const SILL = 9

/** How far the waterline stops short of the row it marks, on each side. */
const MARGIN = 11

/** How round the wash behind a step is, softer than the box standing in it. */
const TINT = 8

/** The two groups the lighting writes into, named here so the markup and the lighting agree. */
export const WASH = 'tm-dag-wash'
export const OVER = 'tm-dag-over'

/** Where a run leaves its step and where it lands, read by the gradient and the bars alike. */
const ends = (run: runs.Run): readonly [svg.Point, svg.Point] =>
  [run.points[0]!, run.points.at(-1)!]

/** The ground a step claims beyond its own border, which the reach and the tint share. */
const haloed = (seat: analysis.Seat): Record<string, number> => ({
  height : seat.h + analysis.HALO * 2,
  width  : seat.w + analysis.HALO * 2,
  x      : seat.left - analysis.HALO,
  y      : seat.y - analysis.HALO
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
  }, TURN.map(offset => svg.el('stop', {
    offset,
    'stop-color': analysis.ink(offset < ARRIVED ? from : to)
  })))
}

/** The gradient one run is painted from, named once so the run and its definition agree. */
const gradientOf = (index: number): string => `tm-dag-g${index}`

/** The bar a run lays where it leaves a step and where it lands on one. */
const sill = (at: Record<string, string>, x: number, y: number, mark: analysis.Mark): string =>
  svg.el('path', {
    ...at,
    class  : 'tm-dag-sill',
    d      : `M${svg.fmt(x - SILL / 2)} ${svg.fmt(y)} h${SILL}`,
    stroke : analysis.ink(mark)
  })

/** Every run drawn, as its body and the bar it lays at each end. */
const drawRuns = (drawn: readonly runs.Run[], mark: (name: string) => analysis.Mark): string[] =>
  drawn.flatMap((run, index) => {
    const at           = { 'data-from': run.from, 'data-to': run.to }
    const [head, foot] = ends(run)
    return [
      svg.el('path', {
        ...at,
        class  : 'tm-dag-run',
        d      : svg.eased(run.points, BEND),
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
        rx     : analysis.BOX.radius,
        width  : seat.w,
        x      : seat.left,
        y      : seat.y
      }),
      svg.words(step.name, {
        class       : 'tm-dag-name',
        'font-size' : analysis.BOX.text,
        x           : seat.left + analysis.BOX.pad,
        y           : seat.y + seat.h / 2
      }),
      svg.el('rect', { class: 'tm-dag-reach', ...haloed(seat) })
    ])
  })

/**
 * Draws the analysis graph, as the steps the package declares and the runs
 * between them.
 *
 * A narrower column scales the drawing down, and the cap holds a wider one from
 * scaling it past the size its own type was set at.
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
  ], plan, 'tm-dag', { style: `max-width:${svg.fmt(plan.width)}px` })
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
  const left  = Math.min(...row.map(seat => seat.left)) - MARGIN
  const right = Math.max(...row.map(seat => seat.right)) + MARGIN
  const y     = held.y + held.h / 2

  const under = [...lit]
    .map(one => plan.at.get(one)!)
    .filter(seat => seat.depth !== held.depth)
    .map(seat => svg.el('rect', {
      class : 'tm-dag-tint',
      fill  : `color-mix(in oklch, ${analysis.ink(seat.depth < held.depth ? 'from' : 'into')} `
            + '24%, var(--vp-c-bg-alt))',
      rx    : TINT,
      ...haloed(seat)
    }))
    .join('')

  const over = svg.el('path', {
    class : 'tm-dag-waterline',
    d     : `M${svg.fmt(analysis.EDGE - 4)} ${svg.fmt(y)} H${svg.fmt(left)} `
          + `M${svg.fmt(right)} ${svg.fmt(y)} H${svg.fmt(plan.width - analysis.EDGE + 4)}`
  })

  return { over, under }
}
