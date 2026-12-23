/**
 * The gauges of slide 6's map: each live one a dot sized by its passes a cycle,
 * the Kennebec's in solid ink inside a capsule, with the rings their sources'
 * names send round them.
 */
import { clamp, lerp } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import { ACTIVE, type Gauge, IN_GAP } from '../../stage/gauges.ts'
import * as site from '../../stage/site.ts'
import { swell } from './data-fall.ts'
import { SAID } from './data-said.ts'
import { sprung } from './eased.ts'
import { fx, show } from './motion.ts'
import { run } from './timeline.ts'

/**
 * The sweep that lights the gauges' dots under each pass: the seconds it takes
 * down the pass's whole track, and the bounce and length of the spring each dot
 * grows along.
 */
const DOTS = { bounce: 0.25, length: 0.43, swath: 0.9 } as const
/**
 * The second each source is named, which sends a ring round its gauges.
 */
const NAMED = { lowcost: SAID.neracoos, noaa: SAID.noaa, usgs: SAID.usgs } as const

/**
 * One live gauge as the map and the column draw it.
 */
export interface Mark {
  at: number
  gap: boolean
  gauge: Gauge
  node: SVGGElement
  x: number
  y: number
}

/**
 * The dashed capsule round the Kennebec's gauges.
 */
function capsuleOf(sc: Scene, kennebec: readonly Mark[], parent: Element): SVGRectElement {
  const xs = kennebec.map(mark => mark.x)
  const ys = kennebec.map(mark => mark.y)
  const pad = 22
  const width = Math.max(...xs) - Math.min(...xs) + 2 * pad
  return sc.el(
    'rect',
    {
      class: 'tk-dt-capsule',
      height: Math.max(...ys) - Math.min(...ys) + 2 * pad,
      opacity: 0,
      rx: width / 2,
      width,
      x: Math.min(...xs) - pad,
      y: Math.min(...ys) - pad
    },
    parent
  )
}

/**
 * The capsule closing onto the Kennebec's gauges, `share` of the way in from a
 * quarter larger.
 */
function closeOn(capsule: SVGRectElement, share: number): void {
  const [x, y, width, height] = ['x', 'y', 'width', 'height'].map(name => Number(capsule.getAttribute(name)))
  const [cx, cy] = [x! + width! / 2, y! + height! / 2]
  const scale = lerp(1.25, 1, share).toFixed(3)
  capsule.setAttribute('transform', `translate(${fx(cx)} ${fx(cy)}) scale(${scale}) translate(${fx(-cx)} ${fx(-cy)})`)
  show(capsule, share)
}

/**
 * Each live gauge's dot on the map, shown as the first of its passes' sweeps
 * reaches it, or as the gap is named where no pass does.
 */
function marksOf(sc: Scene, ch: site.Plated, starts: ReadonlyMap<number, number>): Mark[] {
  return ACTIVE.map(gauge => {
    const [x, y] = ch.P(gauge)
    const { gap, node } = dot(sc, gauge, ch.top, x, y)
    const landed = Math.min(
      ...gauge.numbers.map(number => starts.get(number)! + DOTS.swath * clamp(site.along(ch, number, gauge)))
    )
    return { at: gap ? SAID.kennebec : landed, gap, gauge, node, x, y }
  })
}

/**
 * Whether no pass reaches the `gauge`.
 */
const inGap = (gauge: Gauge): boolean => IN_GAP.some(other => other.station === gauge.station)

/**
 * Where `place` puts each live gauge's dot, and whether no pass reaches it.
 */
export const spotsOf = (place: (gauge: Gauge) => readonly [x: number, y: number]) =>
  ACTIVE.map(gauge => {
    const [x, y] = place(gauge)
    return { gap: inGap(gauge), x, y }
  })

/**
 * The radius of a gauge's dot: by the passes a cycle it holds, or the gap's
 * own where no pass reaches it.
 */
const dotRadius = (gap: boolean, gauge: Gauge): number => (gap ? 7.5 : radius(gauge.numbers.length))

/**
 * The radius a gauge's rings open to, clear of its dot.
 */
const ringOf = (mark: Mark): number => dotRadius(mark.gap, mark.gauge) + 4

/**
 * Two rings on each gauge: one for its source's name, one for a fresh clone.
 */
const ringsOf = (sc: Scene, marks: readonly Mark[], parent: Element): SVGCircleElement[][] =>
  marks.map(mark => {
    const r = ringOf(mark)
    const cls = `tk-dt-ping tk-dt-${mark.gauge.network}`
    return [0, 1].map(() => sc.el('circle', { class: cls, cx: mark.x, cy: mark.y, opacity: 0, r }, parent))
  })

/**
 * One ring at `at` seconds into it: it opens from nothing to `peak` and fades,
 * growing through the three multiples of `r` in `scales`, its stroke with it.
 */
function ripple(
  ring: SVGElement,
  at: number,
  r: number,
  peak: number,
  scales: readonly [number, number, number],
  length: number
): void {
  const q = clamp(at / length)
  const opening = q < 0.5
  const u = 1 - (1 - (opening ? 2 * q : 2 * q - 1)) ** 1.5
  const scale = opening ? lerp(scales[0], scales[1], u) : lerp(scales[1], scales[2], u)
  ring.setAttribute('r', fx(r * scale))
  ring.setAttribute('opacity', fx(peak * (opening ? u : 1 - u)))
  ring.style.strokeWidth = `${fx(2.5 * scale)}px`
}

/**
 * A gauge's radius for the passes a cycle it holds.
 */
export const radius = (passes: number): number => 5 + 1.6 * passes

/**
 * A gauge's dot: filled in its source's hue, stronger for each pass, or in ink
 * where no pass reaches it.
 */
export function dot(sc: Scene, gauge: Gauge, parent: Element, x = 0, y = 0): { node: SVGGElement; gap: boolean } {
  const gap = inGap(gauge)
  const node = sc.g({ transform: `translate(${fx(x)} ${fx(y)})` }, parent)
  sc.el(
    'circle',
    {
      class: `tk-dt-dot tk-dt-${gap ? 'gap' : gauge.network}`,
      r: dotRadius(gap, gauge),
      style: gap ? '' : `fill:color-mix(in srgb, var(--dt-hue) ${44 + 14 * gauge.numbers.length}%, var(--tm-page))`
    },
    node
  )
  return { gap, node }
}

/**
 * A dot grown into place at (`x`, `y`), `seconds` after it lights,
 * overshooting and settling, `grown` times its size.
 */
export function pop(node: SVGGElement, x: number, y: number, seconds: number, grown = 1): void {
  const p = sprung(seconds, 0, DOTS.bounce, DOTS.length)
  node.setAttribute('transform', `translate(${fx(x)} ${fx(y)}) scale(${Math.max(p * grown, 0.001).toFixed(3)})`)
  node.setAttribute('opacity', fx(p))
}

/**
 * The gauges on the plate's top, with each pass landing at its second in
 * `starts`, and their painter at `now`.
 */
export function gaugesOf(sc: Scene, ch: site.Plated, starts: ReadonlyMap<number, number>) {
  const marks = marksOf(sc, ch, starts)
  const capsule = capsuleOf(
    sc,
    marks.filter(mark => mark.gap),
    ch.top
  )
  const rings = ringsOf(sc, marks, ch.top)
  return {
    capsule,
    marks,
    paint(now: number): void {
      marks.forEach((mark, index) => {
        pop(mark.node, mark.x, mark.y, now - mark.at, mark.gap ? swell(now - SAID.covers) : 1)
        const r = ringOf(mark)
        ripple(rings[index]![0]!, now - NAMED[mark.gauge.network], r, 0.9, [1, 1.5, 2.6], 1.1)
        ripple(rings[index]![1]!, now - SAID.fresh - 0.04 * (index % 9), r, 0.7, [1, 1.4, 2.2], 1)
      })
      closeOn(capsule, run(now, SAID.gap - 0.2, 0.6))
    }
  }
}
