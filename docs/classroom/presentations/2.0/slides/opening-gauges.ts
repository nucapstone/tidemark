/**
 * The gauges on slide 1's chart: where each is marked, how the marks arrive,
 * and the rings the lab's send out on the high water.
 */
import { clamp, cubicOut } from '@tidemark/kit/drawing'

import { dot } from '../../../../.vitepress/lib/shared/front/cycle/marks.ts'
import { lonLat } from '../../../../.vitepress/lib/shared/gauges/map/coast.ts'
import type { Scene } from '../../beats/scene.ts'
import * as gauges from '../../stage/gauges.ts'
import { opacityOf } from '../../stage/svg.ts'
import { put } from './motion.ts'
import * as map from './opening-map.ts'
import { glide, inOut, since } from './opening-motion.ts'
import { SAID, heard } from './opening-said.ts'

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
      const [x, y] = map.at(...lonLat(gauge))
      return { gauge, x, y }
    })
    .filter(({ x, y }) => x > 44 && x < 1556 && y > map.AREA.top + 10 && y < 856)
}

/**
 * The gauges, a ring at each of the lab's on every high water once they are on
 * the chart, each set on "low-cost" and the lab's pulsed on "gauges".
 */
export function marks(sc: Scene, clip: string) {
  const shown = places()
  const lab = shown.filter(({ gauge }) => gauge.network === 'lowcost')
  const ripples = lab
    .toSorted((one, other) => one.x - other.x)
    .map(({ x, y }) => sc.el('circle', { class: 'tk-op-ping', cx: x, cy: y, r: 8 }))
  const held = sc.g({ 'clip-path': clip })
  const drawn = shown.map(({ gauge, x, y }) => {
    const group = sc.g({ class: 'gauge' }, held)
    group.innerHTML = dot(gauge.anchor ? 'anchor' : 'target', [x, y], 7)
    return { circle: group.firstElementChild as SVGCircleElement, gauge, group, x, y }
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
      put(group, 'transform', `translate(${x * (1 - scale)} ${y * (1 - scale)}) scale(${scale})`)
    })
    const run = heard(ms)
    const first = heard(SAID.tidemark * 1000) + 900 + map.TIDE / 2
    const high = first + Math.floor((run - first) / map.TIDE) * map.TIDE
    ripples.forEach((ripple, index) => {
      const from = high + index * 30
      const share = from >= heard(net) ? (run - from) / 1600 : -1
      put(ripple, 'r', (8 + 40 * glide(clamp(share))).toFixed(1))
      ripple.style.opacity = share > 0 && share < 1 ? opacityOf(0.9 * (1 - share)) : '0'
    })
  }
  return { paint, targets }
}
