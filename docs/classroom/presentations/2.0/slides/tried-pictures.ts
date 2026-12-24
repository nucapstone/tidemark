/**
 * Slide 11's other pictures: the overpass crossing the open row's partner
 * gauges, the steps leveling found from orbit, and the small coast that pins
 * a row's place.
 */
import type { Scene } from '../../beats/scene.ts'
import * as gauges from '../../stage/gauges.ts'
import * as site from '../../stage/site.ts'
import { stroke } from './casebook-icons.ts'
import { COL, ROWS, mix } from './tried-data.ts'
import type { Row } from './tried-data.ts'
import { SAID } from './tried-said.ts'
import { glide, sprung } from './eased.ts'
import { alpha, drawn, fx, place, popped } from './motion.ts'
import { EASE, run, steps } from './timeline.ts'

const { map, x0, x1 } = COL
/**
 * The locator's land under its shore line, in each scheme's own tint of them.
 */
const LAND =
  'fill:light-dark(color-mix(in oklab,var(--tm-toronto-pale) 22%,var(--tm-ground-lift)),' +
  'color-mix(in oklab,var(--tm-toronto) 16%,var(--tm-dark-lift)));' +
  'stroke:light-dark(var(--tm-cashmere-ink),var(--tm-cashmere));stroke-linejoin:round;stroke-width:1.1'
const OPEN = ROWS[2]!.mid - 4
const LEVEL = ROWS[1]!.mid - 4
const VIEW = [
  { latitude: 45.0, longitude: -70.85 },
  { latitude: 43.0, longitude: -66.95 }
] as const

/**
 * One overpass, a Toronto swath crossing two partner gauges, the second of
 * them Bar Harbor, with a painter at `now`.
 */
export function overpass(sc: Scene, parent: Element) {
  const group = sc.g({}, parent)
  const swath = sc.el(
    'path',
    {
      d: `M${x0} ${OPEN + 30}L${x0 + 40} ${OPEN + 30}L${x1} ${OPEN - 34}L${x1 - 40} ${OPEN - 34}Z`,
      style: `fill:${mix(22, 'var(--tk-toronto)')}`
    },
    group
  )
  const spots = [
    [x0 + 70, OPEN + 12],
    [x0 + 150, OPEN - 18]
  ] as const
  const rings = spots.map(([cx, cy]) =>
    sc.el('circle', { cx, cy, r: 10, style: 'fill:var(--tm-page);stroke:var(--tk-toronto);stroke-width:4' }, group)
  )
  const harbor = sc.el('circle', { cx: spots[1][0], cy: spots[1][1], r: 6, style: 'fill:var(--tk-toronto)' }, group)
  return {
    paint(now: number): void {
      const at = SAID.partner
      alpha(group, run(now, at - 0.2, 0.5, glide))
      place(swath, -70 * (1 - sprung(now, at - 0.3, 0.12, 1.1)), 0)
      rings.forEach((ring, i) => popped(ring, run(now, at + i * 0.16, 0.4), 0.3, spots[i]![0], spots[i]![1]))
      popped(harbor, run(now, SAID.harbor, 0.4), 0.3, spots[1][0], spots[1][1])
    }
  }
}

/**
 * The staircase of steps found from orbit in ink, the flat reference, and the
 * gap the steps opened where the gauge's line should have closed it.
 */
export function leveling(sc: Scene, parent: Element) {
  const group = sc.g({}, parent)
  const base = LEVEL + 34
  const stair = `M${map} ${base}H${map + 44}V${LEVEL + 10}H${map + 92}V${LEVEL - 14}H${map + 140}V${LEVEL - 38}H${map + 176}`
  const gap = sc.el('path', { d: `${stair}V${base}H${map}Z`, style: `fill:${mix(30, 'var(--tk-apricot)')}` }, group)
  stroke(sc, group, `M${map} ${base}H${map + 176}`, `stroke:${mix(45, 'var(--tm-ink)')}`, 2, {
    'stroke-dasharray': '6 6'
  })
  const climb = stroke(sc, group, stair, 'stroke:var(--tm-ink)', 3.5, { pathLength: 1 })
  return {
    paint(now: number): void {
      alpha(group, run(now, SAID.jumps - 0.2, 0.4, glide))
      drawn(climb, run(now, SAID.jumps, 0.9, glide))
      alpha(gap, run(now, SAID.worse - 0.2, 0.6))
    }
  }
}

/**
 * A row's place on Maine's coast in a small tile, its pin landing at `at` with
 * a ring settling about it.
 */
export function pinned(sc: Scene, parent: Element, r: Row, at: number) {
  const tile = { height: 112, rx: 8, width: 192, x: map - 8, y: r.mid - 58 }
  const top = r.mid - 52
  const fit = site.recorded.fitOf([map, top, 176, 100], VIEW, 0)
  const group = sc.g({}, parent)
  const clip = sc.el('clipPath', { id: sc.id('loc-' + r.key) }, sc.defs)
  sc.el('rect', tile, clip)
  const chart = sc.g({ 'clip-path': `url(#${clip.id})` }, group)
  sc.el('rect', { ...tile, style: `fill:${mix(8, 'var(--tk-toronto)')}` }, chart)
  sc.el(
    'path',
    { d: fit.shore, style: LAND, transform: `translate(${map} ${top})`, 'vector-effect': 'non-scaling-stroke' },
    chart
  )
  const [left, down] = fit.at(gauges.BY_STATION.get(r.station!)!)
  const [px, py] = [map + left, top + down]
  const ring = sc.el(
    'circle',
    { cx: fx(px), cy: fx(py), fill: 'none', r: 9, stroke: 'var(--tk-toronto)', 'stroke-width': 3 },
    group
  )
  const pin = sc.el('circle', { cx: fx(px), cy: fx(py), r: 6, style: 'fill:var(--tk-toronto)' }, group)
  return {
    paint(now: number): void {
      alpha(chart, run(now, at - 0.3, 0.5))
      popped(pin, run(now, at, 0.4), 0, px, py)
      const k = 2.6 - 1.6 * sprung(now, at + 0.12, 0.3, 0.9)
      ring.setAttribute(
        'transform',
        `translate(${fx(px)} ${fx(py)}) scale(${k.toFixed(3)}) translate(${fx(-px)} ${fx(-py)})`
      )
      alpha(
        ring,
        steps(now, 0, [
          [at + 0.13, 0.2, 1, EASE.line],
          [at + 0.4, 0.25, 0.77, EASE.line],
          [at + 1.07, 0.2, 0.5, EASE.line]
        ])
      )
    }
  }
}
