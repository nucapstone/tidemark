/**
 * Slide 13's six depth lines follow the chart ashore. A crest runs in
 * from beyond the outer line every nine seconds.
 */
import { type Point, distance, lerp } from '@tidemark/kit/drawing'

import { Plate } from '../../../../.vitepress/lib/shared/front/cycle/plate.ts'
import { SETTLING } from '../../../../.vitepress/lib/shared/front/cycle/schemas.ts'
import { SHORE } from '../../../../.vitepress/lib/shared/gauges/map/coast.ts'
import type { Scene } from '../../beats/scene.ts'
import { H, W } from '../../stage/schemas.ts'
import { monoWidth } from '../../stage/type.ts'
import * as geometry from '../../transition/geometry.ts'
import { contours } from './closing-iso.ts'
import { alpha } from './motion.ts'
import { EASE, run } from './timeline.ts'

const DEPTHS = [
  [44, 0.3],
  [96, 0.25],
  [160, 0.21],
  [236, 0.17],
  [324, 0.14],
  [424, 0.11]
] as const
// How far each box of a label's soft edge grows past the label's own, and its opacity.
const EDGE = [
  [14, 0.085],
  [8, 0.18],
  [3, 0.333],
  [-3, 0.5],
  [-8, 0.66],
  [-13, 1]
] as const
const INK = 'var(--tk-toronto)'
// Past the frame by more than the farthest line stands off the shore, 212 units.
const LATTICE = { height: H + 520, step: 4, width: W + 520, x: -260, y: -260 } as const
const SWELL = 0.9 + (DEPTHS.length - 1) * 1.1 + 2.5
// The bare shore line the move from slide 12 ends on.
export const TRACE = { opacity: 0.6, width: 1.5 } as const

/**
 * The shore continues far enough beyond both edges that no contour ends
 * inside the frame.
 */
function chart(sc: Scene) {
  const view = [
    { latitude: 44, longitude: -71.1 },
    { latitude: 44, longitude: -66.5 }
  ]
  const fit = new Plate(view, { ...SETTLING.plate, height: H, pad: 0, reach: 250, width: W })
  // Stroked whole on every frame of the swell, so thinned to what the 1.2 line shows.
  const d = fit.traced(SHORE, 2.5)
  const path = sc.el('path', { d, id: sc.id('shore') }, sc.defs)
  return { d, offshore: contours(d, LATTICE), shore: `#${path.id}` }
}

/**
 * Follow the longest stretch of the mainland inside the frame. Splitting
 * the chart at each move keeps islands separate. The 600 samples are evenly
 * spaced along the shore, west to east.
 */
export function mainland(d: string): Point[] {
  const runs: Point[][] = []
  for (const path of geometry.thinned(d, 0)) {
    let run: Point[] | undefined
    for (const point of path) {
      const [x, y] = point
      if (x < 0 || y < 0 || x > W || y > H) {
        run = undefined
        continue
      }
      if (!run) {
        run = []
        runs.push(run)
      }
      run.push(point)
    }
  }
  const first = runs.toSorted((a, b) => b.length - a.length)[0]!
  const shore = first[0]![0] < first.at(-1)![0] ? first : first.toReversed()
  const at = [0]
  for (let i = 1; i < shore.length; i++) at.push(at[i - 1]! + distance(shore[i]!, shore[i - 1]!))
  let j = 1
  return Array.from({ length: 600 }, (_, i) => {
    const d0 = (at.at(-1)! * i) / 599
    while (j < shore.length - 1 && at[j]! < d0) j++
    const f = (d0 - at[j - 1]!) / (at[j]! - at[j - 1]! || 1)
    const a = shore[j - 1]!
    const b = shore[j]!
    return [lerp(a[0], b[0], f), lerp(a[1], b[1], f)]
  })
}

/**
 * The chart fades under the heading and tally labels. The labels move
 * independently of the soft edge around their final positions.
 *
 * Page-colored boxes laid over the chart, each a little smaller and denser
 * than the last, draw the edge a blurred mask would without compositing the
 * chart through one on every frame. Each path holds every label's box, so it
 * is as wide as the slide and the closing cue fades it with the chart.
 */
function cleared(sc: Scene, parent: Element, labels: readonly SVGTextElement[]) {
  const boxes = labels.map(label => {
    const width = monoWidth(label.textContent ?? '', 22, 0.12)
    const x = Number(label.getAttribute('x')) - (label.classList.contains('tk-end') ? width : 0)
    return { height: 52, width: width + 28, x: x - 14, y: Number(label.getAttribute('y')) - 34 }
  })
  for (const [grow, cover] of EDGE) {
    const d = boxes.map(({ height, width, x, y }) => {
      const r = 14 + grow
      const across = width + 2 * grow - 2 * r
      const down = height + 2 * grow - 2 * r
      return (
        `M${x + 14} ${y - grow}h${across}a${r} ${r} 0 0 1 ${r} ${r}v${down}a${r} ${r} 0 0 1 ${-r} ${r}` +
        `h${-across}a${r} ${r} 0 0 1 ${-r} ${-r}v${-down}a${r} ${r} 0 0 1 ${r} ${-r}Z`
      )
    })
    sc.el('path', { d: d.join(''), fill: 'var(--tm-page)', 'fill-opacity': cover }, parent)
  }
}

/**
 * One line 1.5 units wide on the seaward side, `width / 2` off the shore.
 */
function contour(sc: Scene, parent: Element, d: string, opacity: number) {
  return sc.el(
    'path',
    {
      d,
      'data-mark': 'depth',
      fill: 'none',
      stroke: INK,
      'stroke-linejoin': 'round',
      'stroke-opacity': opacity * 2.1,
      'stroke-width': 1.5
    },
    parent
  )
}

/**
 * The closing chart fades in shore first, as the mainland line the move from
 * slide 12 leaves fades out. Once the outer contour has appeared the crest
 * brightens each line in turn, then lets it settle.
 */
export function coast(sc: Scene, parent: SVGGElement, labels: readonly SVGTextElement[]) {
  const { d, offshore, shore } = chart(sc)
  const trace = sc.el('polyline', {
    'data-mark': 'trace',
    fill: 'none',
    points: mainland(d).join(' '),
    stroke: INK,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'stroke-opacity': TRACE.opacity,
    'stroke-width': TRACE.width
  })
  parent.after(trace)
  sc.el('use', { fill: 'none', href: shore, stroke: INK, 'stroke-opacity': 0.3, 'stroke-width': 1.2 }, parent)
  for (const [reach, opacity] of [
    [35, 0.035],
    [14, 0.05]
  ] as const) {
    const d = offshore(reach) + offshore(-reach)
    sc.el('path', { d, fill: INK, 'fill-opacity': opacity, 'fill-rule': 'evenodd' }, parent)
  }
  const lines = DEPTHS.map(([width, opacity]) => contour(sc, parent, offshore(width / 2 + 0.75), opacity))
  cleared(sc, parent, labels)
  return (now: number): void => {
    const come = run(now, 0.15, 1.8, EASE.inOut)
    alpha(parent, come)
    alpha(trace, 1 - come)
    const crest = lines.length + 1 - (((now - SWELL) % 9) / 6) * (lines.length + 3)
    lines.forEach((line, i) => {
      const lift =
        now < SWELL ? run(now, 0.9 + i * 1.1, 2.4, EASE.inOut) : 1 + 1.1 * Math.exp(-((i - crest) ** 2) / 0.8)
      line.setAttribute('opacity', (lift / 2.1).toFixed(3))
    })
  }
}
