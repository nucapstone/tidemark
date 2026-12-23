/**
 * Pass 313 over slide 1's chart: its ground track, SWOT flying it with its two
 * swaths, and the lab's gauges ringing as the craft reaches each.
 */
import { clamp, lerp } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import { craft } from '../../stage/site.ts'
import { opacityOf } from '../../stage/svg.ts'
import type { marks } from './opening-gauges.ts'
import * as map from './opening-map.ts'
import { glide, since } from './opening-motion.ts'
import { SAID, heard } from './opening-said.ts'

type Targets = ReturnType<typeof marks>['targets']

/**
 * The pass over Rockland: how far it runs east for each unit south, where its
 * two swaths begin and end off the nadir, and the craft's flight.
 */
const PASS = {
  flight: 10_300,
  foot: 900,
  from: 108,
  inner: 24 * 0.72,
  outer: 150 * 0.72,
  slope: -0.3,
  to: 940
} as const

/**
 * The gauges of `targets` the swaths cross, each with the millisecond the
 * craft, flying from `departs` to `lands` at `height`, comes level with it.
 */
function crossings(
  departs: number,
  height: (ms: number) => number,
  lands: number,
  sc: Scene,
  targets: Targets,
  track: (y: number) => number
) {
  return targets
    .filter(({ x, y }) => {
      const off = Math.abs(x - track(y))
      return off > PASS.inner - 4 && off < PASS.outer + 4
    })
    .map(({ circle, x, y }) => {
      let low = departs
      let high = lands
      for (let step = 0; step < 24; step++) {
        const middle = (low + high) / 2
        if (height(middle) < y) low = middle
        else high = middle
      }
      const ring = sc.el('circle', { class: 'tk-op-ping', cx: x, cy: y, r: 8 })
      return { circle, reached: low, ring }
    })
}

/**
 * The pass: its ground track faint down the chart from the coast's arrival,
 * then on "whether" SWOT flying it with its two swaths painting behind, each of
 * the lab's gauges they cross ringing and turning blue as the craft reaches it.
 */
export function pass(sc: Scene, clip: string, targets: Targets): (ms: number) => void {
  const [rx, ry] = map.at(-69.107, 44.1)
  const track = (y: number): number => rx + (y - ry) * PASS.slope
  const { top } = map.AREA
  const line = `M${track(top)} ${top}L${track(PASS.foot)} ${PASS.foot}`
  const faint = sc.el('path', { class: 'tk-op-track', d: line }, sc.g({ 'clip-path': clip }))
  const id = sc.id('flown')
  const flown = sc.el('rect', { height: 0, width: 1600, x: 0, y: top }, sc.el('clipPath', { id }, sc.defs))
  const swaths = sc.g({ 'clip-path': `url(#${id})` }, sc.g({ 'clip-path': clip }))
  for (const side of [-1, 1]) {
    const [near, far] = [side * PASS.inner, side * PASS.outer]
    const [head, tail] = [track(top), track(PASS.foot)]
    const d = `M${head + near} ${top}H${head + far}L${tail + far} ${PASS.foot}H${tail + near}Z`
    sc.el('path', { class: 'tk-op-swath', d }, swaths)
  }
  sc.el('path', { class: 'tk-op-track', d: line }, swaths)

  // The flight is timed on the recorded talk, where it runs across the take's beats at one pace
  const departs = heard(SAID.whether * 1000) - 120
  const lands = departs + PASS.flight
  const height = (run: number): number => lerp(PASS.from, PASS.to, glide(since(run, departs, PASS.flight)))
  const crossed = crossings(departs, height, lands, sc, targets, track)
  const flying = sc.g({ 'clip-path': clip })
  const swot = sc.g({}, flying)
  craft(swot, 0.9)
  const name = sc.text(0, 0, 'SWOT', 'tk-label tk-halo tk-op-swot', {}, flying)

  return ms => {
    const run = heard(ms)
    const y = height(run)
    faint.style.opacity = opacityOf(0.45 * glide(since(ms, SAID.tidemark * 1000 + 600, 900)))
    flown.setAttribute('height', Math.max(0, y - top).toFixed(1))
    swot.style.opacity = name.style.opacity = run < departs ? '0' : '1'
    swot.setAttribute('transform', `translate(${track(y).toFixed(1)} ${y.toFixed(1)}) rotate(16.7)`)
    name.setAttribute('x', (track(y) + 44).toFixed(1))
    name.setAttribute('y', (y - 22).toFixed(1))
    for (const { circle, reached, ring } of crossed) {
      const share = (run - reached) / 1000
      ring.setAttribute('r', (8 + 34 * clamp(share)).toFixed(1))
      ring.style.opacity = share > 0 && share < 1 ? opacityOf(1 - share) : '0'
      circle.classList.toggle('tk-op-crossed', share > 0)
    }
  }
}
