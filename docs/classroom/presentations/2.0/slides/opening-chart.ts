/**
 * Slide 1's chart: Maine's coast on the sea's open page, a fringe of tide along
 * it, the graticule, the gauges, and pass 313 flying down over Rockland. The
 * chart is drawn from the milliseconds its slide has reached, so a moment
 * sought draws as a moment played.
 */
import { clamp, cubicOut, lerp } from '@tidemark/kit/drawing'
import { geoMercator, geoPath }        from 'd3-geo'

import { dot }                               from '../../../../.vitepress/lib/shared/front/cycle/marks.ts'
import { SETTLING }                          from '../../../../.vitepress/lib/shared/front/cycle/schemas.ts'
import { COASTLINE, SHORE, lonLat, thinning } from '../../../../.vitepress/lib/shared/gauges/map/coast.ts'
import type { Scene }                        from '../../beats/scene.ts'
import * as gauges                           from '../../stage/gauges.ts'
import { craft }                             from '../../stage/site.ts'
import { opacityOf, ramp }                   from '../../stage/svg.ts'
import { glide, inOut, since }               from './opening-motion.ts'
import { SAID }                              from './opening-said.ts'

/**
 * The chart's foot, where the floated banner leaves it, and the sides of the
 * frame's inner rule it runs between.
 */
const AREA = { foot: 864, left: 36, right: 1564, top: 148 } as const
/**
 * The wipe that uncovers the coast: its direction in degrees, its soft edge,
 * and how long it takes.
 */
const WIPE = { angle: -34, length: 2400, soft: 220 } as const
/**
 * The stage units in a degree of longitude, and where 71.1° W on 44° N falls.
 */
const DEGREE = (0.72 * 1600) / 4.6
const PIN    = { at: [-71.1, 44], x: 480, y: 560 } as const
/**
 * The pass over Rockland: how far it runs east for each unit south, where its
 * two swaths begin and end off the nadir, and the craft's flight.
 */
const PASS = { foot: 900, from: 108, inner: 24 * 0.72, outer: 150 * 0.72, slope: -0.3, to: 940 } as const
/**
 * The strokes of the shore's standing shallows and of the tide's fringe over
 * them, each a width and an opacity.
 */
const SHOALS = [[110, 0.07], [64, 0.08], [26, 0.1]] as const
const FRINGE = [[260, 0.12], [170, 0.16], [96, 0.22], [40, 0.34]] as const
/**
 * The spacing of the shore's points under those strokes. WebKit leaves the
 * whole drawing blank under a wide stroke of the fully detailed shore, about
 * 7,500 points, and draws it at this spacing, about 1,200.
 */
const SOFT_GAP = 6
/**
 * One rise and fall of the tide, as the first talk's gauge keeps it.
 */
const TIDE = 11_000

const projection = geoMercator()
  .scale((DEGREE * 180) / Math.PI)
  .center([...PIN.at])
  .translate([PIN.x, PIN.y])
const at = (longitude: number, latitude: number): [number, number] => projection([longitude, latitude])!
const shoreline = (gap: number): string => {
  const thin = thinning(gap)
  return geoPath({ stream: out => projection.stream(thin.stream(out)) }).digits(1)(SHORE)!
}

/**
 * The clip holding the chart under the banner's strip, and the mask fading it
 * in from the page over the coast's cut western edge.
 */
function bounds(sc: Scene): { clip: string; fade: string } {
  const west = Math.min(...COASTLINE.flat().map(([longitude]) => longitude))
  const from = Math.max(300, at(west, 44)[0] + SHOALS[0][0] / 2)
  const clip = sc.id('chart')
  sc.el(
    'rect',
    { height: AREA.foot - AREA.top, width: AREA.right - AREA.left, x: AREA.left, y: AREA.top },
    sc.el('clipPath', { id: clip }, sc.defs)
  )
  const gradient = ramp(
    'linearGradient',
    { gradientUnits: 'userSpaceOnUse', id: sc.id('west'), x1: from, x2: 640, y1: 0, y2: 0 },
    [
      [0, 1, 'tk-mask-out'],
      [1, 1, 'tk-mask-in']
    ],
    sc.defs
  )
  const fade = sc.id('fade')
  const mask = sc.el('mask', { height: 900, id: fade, maskUnits: 'userSpaceOnUse', width: 1600, x: 0, y: 0 }, sc.defs)
  sc.el('rect', { fill: `url(#${gradient.id})`, height: 900, width: 1600 }, mask)
  return { clip: `url(#${clip})`, fade: `url(#${fade})` }
}

/**
 * Strokes of the shoreline at each width and opacity of `strokes`.
 */
function shallows(sc: Scene, href: string, parent: Element, strokes: readonly (readonly [number, number])[]): void {
  for (const [width, opacity] of strokes) {
    sc.el('use', { class: 'tk-op-shallow', href, 'stroke-opacity': opacity, 'stroke-width': width }, parent)
  }
}

/**
 * The tide's fringe, the shallows, and the land, wiped in from the west on
 * "Tidemark" by a curtain of the page sliding off them.
 */
function coast(sc: Scene, clip: string, fade: string): (ms: number) => void {
  const id = sc.id('shore')
  sc.el('path', { d: shoreline(SETTLING.plate.thin), id }, sc.defs)
  const soft = sc.id('soft-shore')
  sc.el('path', { d: shoreline(SOFT_GAP), id: soft }, sc.defs)
  const held = (): SVGGElement => sc.g({ mask: fade }, sc.g({ 'clip-path': clip }))
  const fringe = held()
  shallows(sc, `#${soft}`, fringe, FRINGE)
  const still = held()
  shallows(sc, `#${soft}`, still, SHOALS)
  sc.el('use', { class: 'tk-op-land', 'fill-rule': 'evenodd', href: `#${id}` }, held())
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
  const radians = (WIPE.angle * Math.PI) / 180
  const [ux, uy] = [Math.cos(radians), Math.sin(radians)]
  const reaches = [[0, 0], [1600, 0], [0, 900], [1600, 900]].map(([x, y]) => x! * ux + y! * uy)
  const start = Math.min(...reaches) - WIPE.soft
  const travel = Math.max(...reaches) - start

  return ms => {
    const share = since(ms, SAID.tidemark * 1000 + 300, WIPE.length)
    const along = start + travel * inOut(share, 1.6)
    curtain.style.display = share < 1 ? '' : 'none'
    curtain.setAttribute('transform', `translate(${ux * along} ${uy * along}) rotate(${WIPE.angle})`)
    const low = SAID.tidemark * 1000 + 900
    const level = ms < low ? 0 : (1 - Math.cos((2 * Math.PI * (ms - low)) / TIDE)) / 2
    fringe.setAttribute('opacity', opacityOf((0.35 + 0.65 * level) * glide(since(ms, low, 1500))))
  }
}

/**
 * The meridians and parallels in the blue, and their degrees, fading in with
 * the coast.
 */
function graticule(sc: Scene, clip: string, fade: string): (ms: number) => void {
  const lines = sc.g({ class: 'tk-op-graticule', mask: fade }, sc.g({ 'clip-path': clip }))
  const degrees: SVGTextElement[] = []
  for (const longitude of [-70, -69, -68, -67]) {
    const [x] = at(longitude, 44)
    if (x < 40 || x > 1560) continue
    sc.el('path', { d: `M${x.toFixed(1)} 36V${AREA.foot}` }, lines)
    if (x < 1083) degrees.push(sc.text(x + 10, 852, `${-longitude}°W`, 'tk-label tk-halo tk-op-degree'))
  }
  for (const latitude of [44, 44.5]) {
    const [, y] = at(-69, latitude)
    sc.el('path', { d: `M36 ${y.toFixed(1)}H1564` }, lines)
    if (latitude === 44) degrees.push(sc.text(1552, y - 38, '44°N', 'tk-label tk-halo tk-op-degree tk-end'))
  }
  return ms => {
    const tidemark = SAID.tidemark * 1000
    lines.setAttribute('opacity', opacityOf(glide(since(ms, tidemark + 300, 900))))
    degrees.forEach((label, index) => {
      label.style.opacity = opacityOf(0.45 * glide(since(ms, tidemark + 360 + index * 60, 900)))
    })
  }
}

/**
 * NOAA's anchors and the lab's gauges, one mark to a pier, inside the chart.
 */
function places(): { gauge: gauges.Gauge; x: number; y: number }[] {
  const lab = gauges.ACTIVE.filter(gauge => gauge.network === 'lowcost').filter(
    (gauge, index, all) =>
      all.findIndex(other => other.longitude === gauge.longitude && other.latitude === gauge.latitude) === index
  )
  return [...gauges.NOAA, ...lab]
    .map(gauge => {
      const [x, y] = at(...lonLat(gauge))
      return { gauge, x, y }
    })
    .filter(({ x, y }) => x > 44 && x < 1556 && y > AREA.top + 10 && y < 856)
}

/**
 * The gauges, a ring at each of the lab's on every high water once they are on
 * the chart, each set on "low-cost" and the lab's pulsed on "gauges".
 */
function marks(sc: Scene, clip: string) {
  const shown = places()
  const lab = shown.filter(({ gauge }) => gauge.network === 'lowcost')
  const ripples = lab
    .toSorted((one, other) => one.x - other.x)
    .map(({ x, y }) => sc.el('circle', { class: 'tk-op-ping', cx: x, cy: y, r: 8 }))
  const held = sc.g({ 'clip-path': clip })
  const drawn = shown.map(place => {
    const { gauge, x, y } = place
    const group = sc.g({ class: 'gauge' }, held)
    group.innerHTML = dot(gauge.anchor ? 'anchor' : 'target', [x, y], 7)
    return { ...place, circle: group.firstElementChild as SVGCircleElement, group }
  })
  const targets = drawn.filter(({ gauge }) => gauge.network === 'lowcost')
  const paint = (ms: number): void => {
    const net = SAID.lowcost * 1000
    drawn.forEach(({ group }, index) => {
      group.style.opacity = opacityOf(cubicOut(since(ms, net + index * 30, 400)))
    })
    targets.forEach(({ group, x, y }, index) => {
      const share = since(ms, SAID.gauges * 1000 + index * 40, 900)
      const scale = 1 + 0.8 * inOut(1 - Math.abs(2 * share - 1))
      group.setAttribute('transform', `translate(${x * (1 - scale)} ${y * (1 - scale)}) scale(${scale})`)
    })
    const first = SAID.tidemark * 1000 + 900 + TIDE / 2
    const high = first + Math.floor((ms - first) / TIDE) * TIDE
    ripples.forEach((ripple, index) => {
      const from = high + index * 30
      const share = from >= net ? (ms - from) / 1600 : -1
      ripple.setAttribute('r', (8 + 40 * glide(clamp(share))).toFixed(1))
      ripple.style.opacity = share > 0 && share < 1 ? opacityOf(0.9 * (1 - share)) : '0'
    })
  }
  return { paint, targets }
}

/**
 * The pass: its ground track faint down the chart from the coast's arrival,
 * then on "whether" SWOT flying it with its two swaths painting behind, each of
 * the lab's gauges they cross ringing and turning blue as the craft reaches it.
 */
function pass(sc: Scene, clip: string, targets: ReturnType<typeof marks>['targets']): (ms: number) => void {
  const [rx, ry] = at(-69.107, 44.1)
  const track = (y: number): number => rx + (y - ry) * PASS.slope
  const line = `M${track(AREA.top)} ${AREA.top}L${track(PASS.foot)} ${PASS.foot}`
  const faint = sc.el('path', { class: 'tk-op-track', d: line }, sc.g({ 'clip-path': clip }))
  const id = sc.id('flown')
  const flown = sc.el('rect', { height: 0, width: 1600, x: 0, y: AREA.top }, sc.el('clipPath', { id }, sc.defs))
  const swaths = sc.g({ 'clip-path': `url(#${id})` }, sc.g({ 'clip-path': clip }))
  for (const side of [-1, 1]) {
    const [near, far] = [side * PASS.inner, side * PASS.outer]
    const [head, tail] = [track(AREA.top), track(PASS.foot)]
    const d = `M${head + near} ${AREA.top}H${head + far}L${tail + far} ${PASS.foot}H${tail + near}Z`
    sc.el('path', { class: 'tk-op-swath', d }, swaths)
  }
  sc.el('path', { class: 'tk-op-track', d: line }, swaths)

  const departs = SAID.whether * 1000 - 200
  const lands = Math.max(SAID.whether * 1000 + 3000, 28_510 - 700)
  const height = (ms: number): number => lerp(PASS.from, PASS.to, glide(since(ms, departs, lands - departs)))
  const crossed = targets
    .filter(({ x, y }) => {
      const off = Math.abs(x - track(y))
      return off > PASS.inner - 4 && off < PASS.outer + 4
    })
    .map(mark => {
      let low = departs
      let high = lands
      for (let step = 0; step < 24; step++) {
        const middle = (low + high) / 2
        if (height(middle) < mark.y) low = middle
        else high = middle
      }
      const ring = sc.el('circle', { class: 'tk-op-ping', cx: mark.x, cy: mark.y, r: 8 })
      return { ...mark, reached: low, ring }
    })
  const flying = sc.g({ 'clip-path': clip })
  const swot = sc.g({}, flying)
  craft(swot, 0.9)
  const name = sc.text(0, 0, 'SWOT', 'tk-label tk-halo tk-op-swot', {}, flying)

  return ms => {
    const y = height(ms)
    faint.style.opacity = opacityOf(0.45 * glide(since(ms, SAID.tidemark * 1000 + 600, 900)))
    flown.setAttribute('height', Math.max(0, y - AREA.top).toFixed(1))
    swot.style.opacity = name.style.opacity = ms < departs ? '0' : '1'
    swot.setAttribute('transform', `translate(${track(y).toFixed(1)} ${y.toFixed(1)}) rotate(16.7)`)
    name.setAttribute('x', (track(y) + 44).toFixed(1))
    name.setAttribute('y', (y - 22).toFixed(1))
    for (const { circle, reached, ring } of crossed) {
      const share = (ms - reached) / 1000
      ring.setAttribute('r', (8 + 34 * clamp(share)).toFixed(1))
      ring.style.opacity = share > 0 && share < 1 ? opacityOf(1 - share) : '0'
      circle.classList.toggle('tk-op-crossed', share > 0)
    }
  }
}

/**
 * The chart under the banner, as a painter of it at `ms` milliseconds into the
 * slide.
 */
export function chart(sc: Scene): (ms: number) => void {
  const { clip, fade } = bounds(sc)
  const wiped = coast(sc, clip, fade)
  const ruled = graticule(sc, clip, fade)
  const gauged = marks(sc, clip)
  const flown = pass(sc, clip, gauged.targets)
  return ms => {
    wiped(ms)
    ruled(ms)
    gauged.paint(ms)
    flown(ms)
  }
}
