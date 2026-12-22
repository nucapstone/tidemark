/**
 * Slide 13's six depth lines follow the chart ashore. A crest runs in
 * from beyond the outer line every nine seconds.
 */
import { Plate } from '../../../../.vitepress/lib/shared/front/cycle/plate.ts'
import { SETTLING } from '../../../../.vitepress/lib/shared/front/cycle/schemas.ts'
import { SHORE } from '../../../../.vitepress/lib/shared/gauges/map/coast.ts'
import type { Scene } from '../../beats/scene.ts'
import { H, W } from '../../stage/schemas.ts'
import { monoWidth } from '../../stage/type.ts'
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
const FRAME = { height: H + 80, width: W + 80, x: -40, y: -40 } as const
const INK = 'var(--tk-toronto)'
const SWELL = 0.9 + (DEPTHS.length - 1) * 1.1 + 2.5

/**
 * The shore continues far enough beyond both edges that the widest
 * stroke leaves no line along the edge of the frame.
 */
function chart(sc: Scene) {
  const view = [
    { latitude: 44, longitude: -71.1 },
    { latitude: 44, longitude: -66.5 }
  ]
  const fit = new Plate(view, { ...SETTLING.plate, height: H, pad: 0, reach: 250, width: W })
  const path = sc.el('path', { d: fit.shore, id: sc.id('shore') }, sc.defs)
  // Stroking every cove at widths up to 427 units stalls WebKit for seconds.
  // Keep the fine shoreline intact and thin only the broad halos and masks.
  const broad = sc.el('path', { d: fit.traced(SHORE, 12), id: sc.id('broad') }, sc.defs)
  return { broad: `#${broad.id}`, shore: `#${path.id}` }
}

/**
 * The chart fades under the heading and tally labels. The labels move
 * independently of the soft edge around their final positions.
 */
function cleared(sc: Scene, labels: readonly SVGTextElement[]) {
  const blur = sc.el(
    'filter',
    {
      height: '200%',
      id: sc.id('blur'),
      width: '200%',
      x: '-50%',
      y: '-50%'
    },
    sc.defs
  )
  sc.el('feGaussianBlur', { stdDeviation: 8 }, blur)
  const mask = sc.el('mask', { ...FRAME, id: sc.id('cut'), maskUnits: 'userSpaceOnUse' }, sc.defs)
  sc.el('rect', { ...FRAME, fill: 'white' }, mask)
  for (const label of labels) {
    const width = monoWidth(label.textContent ?? '', 22, 0.12)
    const x = Number(label.getAttribute('x')) - (label.classList.contains('tk-end') ? width : 0)
    sc.el(
      'rect',
      {
        fill: 'black',
        filter: `url(#${blur.id})`,
        height: 52,
        rx: 14,
        width: width + 28,
        x: x - 14,
        y: Number(label.getAttribute('y')) - 34
      },
      mask
    )
  }
  return `url(#${mask.id})`
}

/**
 * Subtract a narrower stroke and the land from a broad stroke to leave
 * one contour 1.5 units wide on the seaward side.
 */
function contour(sc: Scene, parent: Element, href: string, width: number, opacity: number) {
  const mask = sc.el('mask', { ...FRAME, id: sc.id('depth'), maskUnits: 'userSpaceOnUse' }, sc.defs)
  const line = { fill: 'none', href, 'stroke-linejoin': 'round' }
  sc.el('use', { ...line, stroke: 'white', 'stroke-width': width + 3 }, mask)
  sc.el('use', { ...line, stroke: 'black', 'stroke-width': width }, mask)
  sc.el('use', { fill: 'black', 'fill-rule': 'evenodd', href }, mask)
  return sc.el(
    'rect',
    {
      ...FRAME,
      fill: INK,
      'fill-opacity': opacity * 2.1,
      mask: `url(#${mask.id})`
    },
    parent
  )
}

/**
 * The closing chart fades in shore first. Once the outer contour has
 * appeared the crest brightens each line in turn, then lets it settle.
 */
export function coast(sc: Scene, parent: SVGGElement, labels: readonly SVGTextElement[]) {
  const { broad, shore } = chart(sc)
  parent.setAttribute('mask', cleared(sc, labels))
  for (const [width, opacity] of [
    [1.2, 0.3],
    [70, 0.035],
    [28, 0.05]
  ] as const) {
    sc.el(
      'use',
      {
        fill: 'none',
        href: width === 1.2 ? shore : broad,
        stroke: INK,
        'stroke-linejoin': 'round',
        'stroke-opacity': opacity,
        'stroke-width': width
      },
      parent
    )
  }
  const lines = DEPTHS.map(([width, opacity]) => contour(sc, parent, broad, width, opacity))
  return (now: number): void => {
    alpha(parent, run(now, 0.15, 1.8, EASE.inOut))
    const crest = lines.length + 1 - (((now - SWELL) % 9) / 6) * (lines.length + 3)
    lines.forEach((line, i) => {
      const lift =
        now < SWELL ? run(now, 0.9 + i * 1.1, 2.4, EASE.inOut) : 1 + 1.1 * Math.exp(-((i - crest) ** 2) / 0.8)
      line.setAttribute('opacity', (lift / 2.1).toFixed(3))
    })
  }
}
