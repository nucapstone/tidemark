import { type Route, routed } from './analysis-routes.ts'
import type { Graph }         from './analysis-schemas.ts'
import * as analysis          from './analysis.ts'
import * as recorder          from './recorder.ts'
import * as svg               from './svg.ts'

export const OVER = 'tm-dag-over'
export const WASH = 'tm-dag-wash'

function drawEdges(drawn: readonly Route[], mark: (name: string) => analysis.Mark, graph: Graph): string[] {
  return drawn.flatMap((route, index) => {
    const at = { 'data-from': route.from, 'data-to': route.to }
    return [
      svg.el('path', {
        ...at,
        class  : 'tm-dag-edge',
        d      : svg.eased(route.points, graph.route.bend),
        stroke : `url(#${gradientOf(index)})`
      }),
      ...ends(route).map((end, side) => sill(at, end, mark(side === 0 ? route.from : route.to), graph))
    ]
  })
}

/**
 * Every step drawn, as its box, its name, its own sentence, and the area a
 * reader may reach for. The box takes the focus, so a reader holding a step
 * with the keyboard lights it the way a pointer does, and the steps are drawn
 * layer by layer and left to right within each, which is the order the
 * keyboard reaches them in.
 */
const drawSteps = (plan: analysis.Laid): string[] =>
  plan.bands.flat().map(step => {
    const seat    = plan.at.get(step.name)!
    const { box } = plan.graph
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
        rx     : box.radius,
        width  : seat.w,
        x      : seat.left,
        y      : seat.y
      }),
      svg.words(step.name, {
        class       : 'tm-dag-name',
        'font-size' : box.text,
        x           : seat.left + box.pad,
        y           : seat.y + seat.h / 2
      }),
      svg.el('rect', { class: 'tm-dag-reach', ...haloed(seat, plan.graph) })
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

const haloed = (seat: analysis.Seat, { lit }: Graph): Record<string, number> => ({
  height : seat.h + lit.halo * 2,
  width  : seat.w + lit.halo * 2,
  x      : seat.left - lit.halo,
  y      : seat.y - lit.halo
})

function sill(at: Record<string, string>, end: svg.Point, mark: analysis.Mark, graph: Graph): string {
  const [x, y] = end
  const half   = graph.route.sill / 2
  return svg.el('path', {
    ...at,
    class  : 'tm-dag-sill',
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
    svg.el('g', { class: WASH }),
    svg.el('g', {}, drawEdges(drawn, mark, plan.graph)),
    svg.el('g', {}, drawSteps(plan)),
    svg.el('g', { class: OVER })
  ], { mark: 'tm-dag', spec: plan })
}

/**
 * The tide a held step raises, as the wash laid under the drawing and the
 * waterline laid over it. Each step the held one descends from is washed warm
 * and each it ends up in cool, one wash per step, and the waterline runs in the
 * margins beside the held row.
 *
 * Args:
 *   name : The step a reader is holding.
 *   plan : The laid-out graph.
 */
export function tide(name: string, plan: analysis.Laid): { over: string, under: string } {
  const { lit: { margin, mix, past, tint }, rows: { edge } } = plan.graph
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
      class : 'tm-dag-tint',
      fill  : `color-mix(in oklch, ${analysis.ink(seat.depth < held.depth ? 'from' : 'into')} `
            + `${mix}%, var(--vp-c-bg-alt))`,
      rx    : tint,
      ...haloed(seat, plan.graph)
    }))
    .join('')

  const over = svg.el('path', {
    class : 'tm-dag-waterline',
    d     : ([[edge - past, left], [right, plan.width - edge + past]] as const)
      .filter(([from, to]) => to - from > margin)
      .map(([from, to]) => svg.level(y, from, to))
      .join(' ')
  })

  return { over, under }
}
