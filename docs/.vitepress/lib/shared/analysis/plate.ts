import * as svg from '@tidemark/kit/drawing'

import { type Route, routed } from './routes.ts'
import type { Graph }         from './schemas.ts'
import { opens }              from './sheet.ts'
import * as analysis          from './graph.ts'
import { SUBCOMMANDS }        from '../command/commands.ts'
import { of }                 from '../drawing/paint.ts'
import * as recorder          from '../drawing/recorder.ts'

export const OVER = 'over'
export const WASH = 'under'

/**
 * The rectangle standing `by` clear of a box on every side.
 */
const around = (seat: analysis.Seat, by: number): Record<string, number> => ({
  height : seat.h + by * 2,
  width  : seat.w + by * 2,
  x      : seat.left - by,
  y      : seat.y - by
})

/**
 * Every box a drawing holds, each step and each fetch, beside the name it is
 * drawn under.
 */
export const boxesIn = (drawn: SVGSVGElement): [SVGElement, string][] =>
  [...drawn.querySelectorAll<SVGElement>('[data-step], [data-fetch]')].map(box => [box, box.dataset.step ?? box.dataset.fetch!])

/**
 * Every edge drawn as a path of cubics between its two ports, an edge between two
 * steps blending from the hue of the step it leaves into the hue of the step
 * it reaches and a feed from a fetch dashed in the fetch's own, each laying a
 * sill across the side of the box at either end.
 */
function drawEdges(drawn: readonly Route[], mark: (name: string) => analysis.Mark, graph: Graph): string[] {
  return drawn.flatMap((route, index) => {
    const at            = { 'data-from': route.from, 'data-to': route.to }
    const [head, ...on] = route.points
    return [
      svg.el('path', {
        ...at,
        class : of(route.feed ? 'dag-feed' : 'dag-edge'),
        d     : `M${svg.xy(head!)} C${on.map(svg.xy).join(' ')}`,
        ...route.feed ? {} : { stroke: `url(#${gradientOf(index)})` }
      }),
      ...ends(route).map((end, side) => sill(at, end, mark(side === 0 ? route.from : route.to), graph))
    ]
  })
}

/**
 * Every fetch drawn as a dashed box ahead of the graph, its subcommand named
 * inside it and its summary standing as part of its accessible name.
 */
const drawFetches = (plan: analysis.Laid): string[] =>
  plan.fetches.map(fetch => {
    const seat    = plan.at.get(fetch.name)!
    const summary = SUBCOMMANDS.find(one => one.name === fetch.name)?.summary
    return svg.el('g', {
      'aria-label' : summary ? `${fetch.name}, which ${lowered(summary)}` : fetch.name,
      class        : of('dag-step'),
      'data-fetch' : fetch.name,
      'data-near'  : '1',
      role         : 'img'
    }, [
      svg.el('rect', { class: of('dag-fetch'), height: seat.h, rx: plan.graph.box.radius, width: seat.w, x: seat.left, y: seat.y }),
      svg.words(fetch.name, {
        class       : of('dag-name'),
        'font-size' : plan.graph.box.text,
        x           : svg.fmt(seat.x),
        y           : svg.fmt(seat.y + plan.graph.box.height / 2)
      })
    ])
  })

/**
 * Every step drawn, as the ring a run lays round it, its box, its name
 * centered in its box, or set from the box's left in the expanded view over
 * the summary a closed step tells there, the process an open step draws
 * beneath a rule under its name, and the area a reader may reach for, the
 * step's name standing as its accessible name and its mark's hue set on it
 * for the ring and the run to read. The box takes the focus, so a reader
 * holding a step with the keyboard lights it the way a pointer does, and the
 * steps are drawn column by column and from the top down within each, each
 * step telling its summary in the expanded view beside the control that
 * opens it where its process `opens`, which is the order the keyboard reaches
 * them in.
 */
const drawSteps = (plan: analysis.Laid): string[] =>
  plan.columns.flat().map(step => {
    const seat    = plan.at.get(step.name)!
    const { box } = plan.graph
    const sheet   = plan.sheets.get(step.name)
    const told    = plan.told.get(step.name)
    const head    = seat.y + box.height
    const drawn   = svg.el('g', {
      'aria-label' : sheet ? `${step.name}, open` : step.name,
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
        height : svg.fmt(seat.h),
        rx     : box.radius,
        width  : seat.w,
        x      : seat.left,
        y      : svg.fmt(seat.y)
      }),
      svg.words(step.name, {
        class       : of('dag-name'),
        'font-size' : box.text,
        x           : svg.fmt(told ? seat.left + plan.graph.sheet.pad : seat.x),
        y           : svg.fmt(seat.y + box.height / 2),
        ...told ? { style: 'text-anchor: start' } : {}
      }),
      ...sheet
        ? [svg.el('path', { class: of('dag-flow'), d: svg.level(head, seat.left, seat.right) }), ...sheet.marks(seat.left, head)]
        : told?.marks(seat.left, head) ?? [],
      svg.el('rect', { class: of('dag-reach'), ...around(seat, plan.graph.lit.halo) })
    ])
    return told && opens(step.process) ? svg.el('g', {}, [drawn, toggled(plan, step)]) : drawn
  })

/**
 * The control at the right end of a step's head that opens the step into its
 * process or closes it, drawn after the step so a press reaches it rather
 * than the step, named for what a press does and saying whether the step is
 * open.
 */
function toggled(plan: analysis.Laid, step: analysis.Step): string {
  const seat     = plan.at.get(step.name)!
  const { box }  = plan.graph
  const open     = plan.sheets.has(step.name)
  const [cx, cy] = [seat.right - box.toggle / 2, seat.y + box.height / 2]
  const arm      = box.toggle / 6
  return svg.el('g', {
    'aria-expanded' : String(open),
    'aria-label'    : `${open ? 'Close' : 'Open'} what ${step.name} runs`,
    class           : of('dag-toggle'),
    'data-toggle'   : step.name,
    role            : 'button',
    tabindex        : 0
  }, [
    svg.el('circle', { cx: svg.fmt(cx), cy: svg.fmt(cy), r: svg.fmt(box.toggle / 3) }),
    svg.el('path', {
      class : of('dag-sign'),
      d     : [svg.level(cy, cx - arm, cx + arm), ...open ? [] : [svg.plumb(cx, cy - arm, cy + arm)]].join(' ')
    })
  ])
}

const ends = (route: Route): readonly [svg.Point, svg.Point] => [route.points[0]!, route.points.at(-1)!]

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
    x1            : svg.fmt(head[0]),
    x2            : svg.fmt(foot[0]),
    y1            : svg.fmt(head[1]),
    y2            : svg.fmt(foot[1])
  }, ([[0, from], [hold, from], [turn, to], [1, to]] as const)
    .map(([offset, mark]) => svg.el('stop', { offset, 'stop-color': analysis.ink(mark) })))
}

const gradientOf = (index: number): string => `tm-dag-g${index}`

/**
 * A summary opening on a capital, turned to run on after `which`.
 */
const lowered = (summary: string): string => summary.charAt(0).toLowerCase() + summary.slice(1)

function sill(at: Record<string, string>, end: svg.Point, mark: analysis.Mark, graph: Graph): string {
  const [x, y] = end
  const half   = graph.route.sill / 2
  return svg.el('path', {
    ...at,
    class  : of('dag-sill'),
    d      : svg.plumb(x, y - half, y + half),
    stroke : analysis.ink(mark)
  })
}

/**
 * Draws the analysis graph, as the steps the package declares in the columns
 * of their depth, the fetches ahead of them, and the edges between them.
 *
 * Args:
 *   plan: The laid-out graph, which defaults to the steps the package declares.
 */
export function analysisGraph(plan: analysis.Laid = analysis.laid()): string {
  const drawn = routed(plan)
  const mark  = (name: string): analysis.Mark => {
    const step = analysis.by(plan.steps, name)
    return step ? analysis.markOf(step) : 'fetch'
  }

  return recorder.plate(analysis.label(plan), [
    svg.el('defs', {}, drawn.flatMap((route, index) => route.feed
      ? []
      : [gradient(gradientOf(index), route, mark(route.from), mark(route.to), plan.graph)])),
    svg.el('g', { 'data-tide': WASH }),
    svg.el('g', {}, drawEdges(drawn, mark, plan.graph)),
    svg.el('g', {}, [...drawFetches(plan), ...drawSteps(plan)]),
    svg.el('g', { 'data-tide': OVER })
  ], { mark: of('dag'), spec: plan })
}

/**
 * The tide a held step raises, as the wash laid under the drawing and the
 * waterline laid over it. Each step the held one descends from is washed warm
 * and each it ends up in cool, one wash per step, each naming its side for the
 * sheet to fill, and the waterline runs level through the middle of the held
 * step's head in the margins beside its column.
 *
 * Args:
 *   name : The step a reader is holding.
 *   plan : The laid-out graph.
 */
export function tide(name: string, plan: analysis.Laid): { over: string, under: string } {
  const { lit: { margin, past, tint }, plate: { edge } } = plan.graph
  const held   = plan.at.get(name)!
  const lit    = analysis.kin(name, plan.steps)
  const column = plan.columns[held.depth]!.map(step => plan.at.get(step.name)!)
  const left   = Math.min(...column.map(seat => seat.left)) - margin
  const right  = Math.max(...column.map(seat => seat.right)) + margin
  const y      = held.y + plan.graph.box.height / 2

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
