/**
 * Slide 1's shore: the land, the shallows and the tide's fringe along it, the
 * clip and fade that hold the chart, and the wipe that uncovers it.
 */
import { geoPath } from 'd3-geo'

import { COASTLINE } from '../../../../.vitepress/lib/shared/gauges/map/coast.ts'
import type { Scene } from '../../beats/scene.ts'
import { recordedShore } from '../../stage/coast.ts'
import { opacityOf, ramp } from '../../stage/svg.ts'
import { type Coat, type Fade, pictured } from './opening-ground.ts'
import * as map from './opening-map.ts'
import { glide, inOut, since } from './opening-motion.ts'
import { SAID, heard } from './opening-said.ts'

/**
 * The wipe that uncovers the coast: its direction in degrees, its soft edge,
 * and how long it takes.
 */
const WIPE = { angle: -34, length: 2400, soft: 220 } as const
/**
 * The strokes of the shore's standing shallows and of the tide's fringe over
 * them, each a width and an opacity.
 */
const SHOALS = [
  [110, 0.07],
  [64, 0.08],
  [26, 0.1]
] as const
const FRINGE = [
  [260, 0.12],
  [170, 0.16],
  [96, 0.22],
  [40, 0.34]
] as const
/**
 * The most points one path under those strokes holds. WebKit leaves the whole
 * drawing blank under a wide stroke of one path holding all of the detailed
 * shore, about 7,500 points, and draws a path of 1,200.
 */
const PATH_POINTS = 1200

/**
 * The rings the path data `d` traces, as path data of at most `PATH_POINTS`
 * points each. Every ring is drawn back to its first point, and one that
 * overfills a path goes on in the next from the point it stopped on.
 */
function bundled(d: string): string[] {
  const paths = ['']
  let held = 0
  for (const ring of d.split(/[MZ]/u).filter(Boolean)) {
    const points = ring.split('L')
    points.push(points[0]!)
    for (let from = 0; from < points.length - 1;) {
      if (PATH_POINTS - held < 2) {
        paths.push('')
        held = 0
      }
      const part = points.slice(from, from + PATH_POINTS - held)
      paths[paths.length - 1] += `M${part.join('L')}`
      held += part.length
      from += part.length - 1
    }
  }
  return paths
}

/**
 * Strokes of the paths `lines`, each defined under its `href`, at each width
 * and opacity of `strokes`, each width's opacity set on its group so that where
 * two paths overlap it shows as one. Returns each width as a coat of its
 * picture.
 */
function shallows(
  sc: Scene,
  lines: readonly { d: string; href: string }[],
  parent: Element,
  strokes: readonly (readonly [number, number])[]
): Coat[] {
  return strokes.map(([width, opacity]) => {
    const group = sc.g({ opacity }, parent)
    const [like] = lines.map(({ href }) => sc.el('use', { class: 'tk-op-shallow', href, 'stroke-width': width }, group))
    return { alpha: opacity, like: like!, paths: lines.map(({ d }) => d) }
  })
}

/**
 * The clip holding the chart under the banner's strip, the mask fading it in
 * from the page over the coast's cut western edge, and the span that mask
 * fades across.
 */
export function bounds(sc: Scene): { clip: string; fade: string; span: Fade } {
  const west = Math.min(...COASTLINE.flat().map(([longitude]) => longitude))
  const from = Math.max(300, map.at(west, 44)[0] + SHOALS[0][0] / 2)
  const clip = sc.id('chart')
  sc.el(
    'rect',
    {
      height: map.AREA.foot - map.AREA.top,
      width: map.AREA.right - map.AREA.left,
      x: map.AREA.left,
      y: map.AREA.top
    },
    sc.el('clipPath', { id: clip }, sc.defs)
  )
  const span = [from, 640] as const
  const gradient = ramp(
    'linearGradient',
    { gradientUnits: 'userSpaceOnUse', id: sc.id('west'), x1: from, x2: span[1], y1: 0, y2: 0 },
    [
      [0, 1, 'tk-mask-out'],
      [1, 1, 'tk-mask-in']
    ],
    sc.defs
  )
  const fade = sc.id('fade')
  const mask = sc.el('mask', { height: 900, id: fade, maskUnits: 'userSpaceOnUse', width: 1600, x: 0, y: 0 }, sc.defs)
  sc.el('rect', { fill: `url(#${gradient.id})`, height: 900, width: 1600 }, mask)
  return { clip: `url(#${clip})`, fade: `url(#${fade})`, span }
}

/**
 * The unit vector the wipe runs along, where its curtain starts on it, and how
 * far it travels to clear the stage's corners.
 */
function wiped(): { start: number; travel: number; ux: number; uy: number } {
  const radians = (WIPE.angle * Math.PI) / 180
  const [ux, uy] = [Math.cos(radians), Math.sin(radians)]
  const reaches = [
    [0, 0],
    [1600, 0],
    [0, 900],
    [1600, 900]
  ].map(([x, y]) => x! * ux + y! * uy)
  const start = Math.min(...reaches) - WIPE.soft
  return { start, travel: Math.max(...reaches) - start, ux, uy }
}

/**
 * The tide's fringe, the shallows, and the land, wiped in from the west on
 * "Tidemark" by a curtain of the page sliding off them.
 */
export function coast(sc: Scene, clip: string, fade: string, span: Fade): (ms: number) => void {
  const id = sc.id('shore')
  const d = geoPath(map.projection).digits(1)(recordedShore)!
  sc.el('path', { d, id }, sc.defs)
  const lines = bundled(d).map((part, k) => {
    const line = sc.id(`shore-${k}`)
    sc.el('path', { d: part, id: line }, sc.defs)
    return { d: part, href: `#${line}` }
  })
  const held = (parent: Element): SVGGElement => sc.g({ mask: fade }, sc.g({ 'clip-path': clip }, parent))
  const fringe = sc.g({ 'data-fringe': '' })
  pictured(sc, fringe, 'fringe', [shallows(sc, lines, held(fringe), FRINGE)], span)
  const ground = sc.g()
  const shoals = shallows(sc, lines, held(ground), SHOALS)
  const land = sc.el('use', { class: 'tk-op-land', 'fill-rule': 'evenodd', href: `#${id}` }, held(ground))
  pictured(sc, ground, 'ground', [shoals, [{ like: land, paths: [d] }]], span)
  const edge = ramp(
    'linearGradient',
    { gradientUnits: 'objectBoundingBox', id: sc.id('wipe'), x1: 0, x2: 1, y1: 0, y2: 0 },
    [
      [0, 0, 'tk-op-curtain'],
      [WIPE.soft / 4000, 1, 'tk-op-curtain'],
      [1, 1, 'tk-op-curtain']
    ],
    sc.defs
  )
  const curtain = sc.g({}, sc.g({ 'clip-path': clip }))
  sc.el('rect', { fill: `url(#${edge.id})`, height: 6000, width: 4000, x: 0, y: -3000 }, curtain)
  const { start, travel, ux, uy } = wiped()

  return ms => {
    const run = heard(ms)
    const spoken = heard(SAID.tidemark * 1000)
    const share = since(run, spoken + 300, WIPE.length)
    const along = start + travel * inOut(share, 1.6)
    curtain.style.display = share < 1 ? '' : 'none'
    curtain.setAttribute('transform', `translate(${ux * along} ${uy * along}) rotate(${WIPE.angle})`)
    const low = spoken + 900
    const level = run < low ? 0 : (1 - Math.cos((2 * Math.PI * (run - low)) / map.TIDE)) / 2
    fringe.setAttribute('opacity', opacityOf((0.35 + 0.65 * level) * glide(since(run, low, 1500))))
  }
}
