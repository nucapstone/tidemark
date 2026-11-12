import * as svg from '@tidemark/kit/drawing'

import { type Route, routed } from './routes.ts'
import type { Graph }         from './schemas.ts'
import * as analysis          from './graph.ts'
import { of }                 from '../drawing/paint.ts'
import * as recorder          from '../drawing/recorder.ts'

export const OVER = 'over'
export const WASH = 'under'

/**
 * The rectangle standing `by` clear of a step's box on every side.
 */
const around = (seat: analysis.Seat, by: number): Record<string, number> => ({
  height : seat.h + by * 2,
  width  : seat.w + by * 2,
  x      : seat.left - by,
  y      : seat.y - by
})

function drawEdges(drawn: readonly Route[], mark: (name: string) => analysis.Mark, graph: Graph): string[] {
  return drawn.flatMap((route, index) => {
    const at = { 'data-from': route.from, 'data-to': route.to }
    return [
      svg.el('path', {
        ...at,
        class  : of('dag-edge'),
        d      : svg.eased(route.points, graph.route.bend),
        stroke : `url(#${gradientOf(index)})`
      }),
      ...ends(route).map((end, side) => sill(at, end, mark(side === 0 ? route.from : route.to), graph))
    ]
  })
}

/**
 * Every step drawn, as the ring a run lays round it, its box, its name centered
 * in the box, and the area a reader may reach for, the step's name standing as
 * its accessible name and its mark's hue set on it for the ring and the run to
 * read. The box takes the focus, so a reader holding a step with the keyboard
 * lights it the way a pointer does, and the steps are drawn layer by layer and
 * left to right within each, which is the order the keyboard reaches them in.
 */
const drawSteps = (plan: analysis.Laid): string[] =>
  plan.bands.flat().map(step => {
    const seat    = plan.at.get(step.name)!
    const { box } = plan.graph
    return svg.el('g', {
      'aria-label' : step.name,
      class        : of('dag-step'),
      'data-near'  : '1',
      'data-step'  : step.name,
      role         : 'img',
      style        : `--tm-hue: ${analysis.inkOf(step)}`,
      tabindex     : 0
    }, [
      svg.el('rect', {
        class      : of('dag-ring'),
        pathLength : 100,
        rx         : box.radius + box.ring,
        ...around(seat, box.ring)
      }),
      svg.el('rect', {
        class  : of('dag-box'),
        height : seat.h,
        rx     : box.radius,
        width  : seat.w,
        x      : seat.left,
        y      : seat.y
      }),
      svg.words(step.name, {
        class       : of('dag-name'),
        'font-size' : box.text,
        x           : seat.left + seat.w / 2,
        y           : seat.y + seat.h / 2
      }),
      svg.el('rect', { class: of('dag-reach'), ...around(seat, plan.graph.lit.halo) })
    ])
  })

const ends = (route: Route): readonly [svg.Point, svg.Point] =>
  [route.points[0]!, route.points.at(-1)!]

/**
 * An edge's gradient, laid along the straight line between its two ends, so the
 * color at the arrival is the color of the step it reaches.
 */
function gradient(id: string, route: Route, from: analysis.Mark, to: analysis.Mark, graph: Graph): string {
  const [head, foot] = ends(route)
  const [hold, turn] = graph.route.blend
  return svg.el('linearGradient', {
    gradientUnits : 'userSpaceOnUse',
    id            : id,
    x1            : head[0],
    x2            : foot[0],
    y1            : head[1],
    y2            : foot[1]
  }, ([[0, from], [hold, from], [turn, to], [1, to]] as const)
    .map(([offset, mark]) => svg.el('stop', { offset, 'stop-color': analysis.ink(mark) })))
}

const gradientOf = (index: number): string => `tm-dag-g${index}`


function sill(at: Record<string, string>, end: svg.Point, mark: analysis.Mark, graph: Graph): string {
  const [x, y] = end
  const half   = graph.route.sill / 2
  return svg.el('path', {
    ...at,
    class  : of('dag-sill'),
    d      : svg.level(y, x - half, x + half),
    stroke : analysis.ink(mark)
  })
}

/**
 * Draws the analysis graph, as the steps the package declares and the edges
 * between them.
 *
 * The drawing scales to the column it sits in, so a box and the name inside it
 * grow together and the whole plate reads at one size.
 *
 * Args:
 *   plan: The laid-out graph, which defaults to the steps the package declares.
 */
export function analysisGraph(plan: analysis.Laid = analysis.laid()): string {
  const drawn = routed(plan)
  const mark  = (name: string) => analysis.markOf(analysis.by(plan.steps, name)!)

  return recorder.plate(analysis.label(plan), [
    svg.el('defs', {}, drawn.map((route, index) =>
      gradient(gradientOf(index), route, mark(route.from), mark(route.to), plan.graph))),
    svg.el('g', { 'data-tide': WASH }),
    svg.el('g', {}, drawEdges(drawn, mark, plan.graph)),
    svg.el('g', {}, drawSteps(plan)),
    svg.el('g', { 'data-tide': OVER })
  ], { mark: of('dag'), spec: plan })
}

/**
 * The tide a held step raises, as the wash laid under the drawing and the
 * waterline laid over it. Each step the held one descends from is washed warm
 * and each it ends up in cool, one wash per step, each naming its side for the
 * sheet to fill, and the waterline runs in the margins beside the held row.
 *
 * Args:
 *   name : The step a reader is holding.
 *   plan : The laid-out graph.
 */
export function tide(name: string, plan: analysis.Laid): { over: string, under: string } {
  const { lit: { margin, past, tint }, rows: { edge } } = plan.graph
  const held  = plan.at.get(name)!
  const lit   = analysis.kin(name, plan.steps)
  const row   = plan.bands[held.depth]!.map(step => plan.at.get(step.name)!)
  const left  = Math.min(...row.map(seat => seat.left)) - margin
  const right = Math.max(...row.map(seat => seat.right)) + margin
  const y     = held.y + held.h / 2

  const under = [...lit]
    .map(one => plan.at.get(one)!)
    .filter(seat => seat.depth !== held.depth)
    .map(seat => svg.el('rect', {
      class       : of('dag-tint'),
      'data-side' : seat.depth < held.depth ? 'from' : 'into',
      rx          : tint,
      ...around(seat, plan.graph.lit.halo)
    }))
    .join('')

  const over = svg.el('path', {
    class : of('dag-waterline'),
    d     : ([[edge - past, left], [right, plan.width - edge + past]] as const)
      .filter(([from, to]) => to - from > margin)
      .map(([from, to]) => svg.level(y, from, to))
      .join(' ')
  })

  return { over, under }
}
