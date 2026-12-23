/**
 * Slide 9's targets as marks on the chart: the thirteen on the first axis drop
 * in with a ripple and a line out from zero to their offset, and the far four
 * fly in from their sites on the map as the axis widens.
 */
import { lerp } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import { carried, drawn, fx, ping, rise } from './motion.ts'
import { EASE, run } from './timeline.ts'
import { glide } from './targets-motion.ts'
import { REGIONS, TARGETS, type Target, type View, view } from './targets-data.ts'
import { SAID } from './targets-said.ts'
import { mark } from './targets-marks.ts'
import { CHART_PACE, FAR, SPOTS, layersOf, ranks } from './targets-states.ts'

const FIRST = view(0)
const NEAR = TARGETS.filter(target => !target.far).toSorted((a, b) => a.off - b.off)
const ORDER = NEAR.toSorted((a, b) => FIRST.sy(a.mad) - FIRST.sy(b.mad) || FIRST.sx(a.off) - FIRST.sx(b.off))
const RANKS = ranks(NEAR)

/**
 * One near target's parts: the line out from zero, its ripple, and its mark.
 */
function near(sc: Scene, parent: Element, target: Target) {
  const x = FIRST.sx(target.off)
  const y = FIRST.sy(target.mad)
  const line = sc.el(
    'path',
    { class: 'tk-tg-lead', d: `M${fx(FIRST.sx(0))} ${fx(y)}H${fx(x)}`, opacity: 0, pathLength: 1 },
    parent
  )
  const rip = sc.el('circle', { class: 'tk-tg-ripple', cx: x, cy: y, opacity: 0 }, parent)
  const at = sc.g({}, parent)
  const drop = sc.g({}, at)
  const it = mark(sc, drop, 9, target.region, REGIONS[target.region].hue)
  return { at, drop, it, line, rip, target }
}

/**
 * The marks on the chart, and a painter placing them at `now` on the view `v`,
 * the far four flying from `sites`.
 */
export function points(sc: Scene, parent: Element, sites: ReadonlyMap<Target, readonly [number, number]>) {
  const marks = NEAR.map(target => near(sc, parent, target))
  const far = FAR.map(target => {
    const at = sc.g({}, parent)
    const drop = sc.g({ opacity: 0 }, at)
    const it = mark(sc, drop, 9, target.region, REGIONS[target.region].hue)
    it.paint({ disc: 0, miss: 1, pulse: 1, wash: 0 })
    return { at, drop, target }
  })
  return {
    paint(now: number, v: View): void {
      for (const one of marks) {
        const j = ORDER.indexOf(one.target)
        const enter = SAID.seventeen + 0.15 + j * 0.07
        const out = SAID.off + 0.2 + Math.abs(one.target.off) * 0.04
        rise(one.drop, carried(run(now, enter, 0.76, EASE.spring), sc), -46)
        const spot = SPOTS[one.target.name]
        const rung = spot !== undefined && now >= spot + 0.1 ? spot + 0.1 : enter + 0.26
        ping(one.rip, now - rung, 7.2, 28.8, 0.9)
        drawn(one.line, run(now, out, 0.5, glide))
        if (now > out) one.line.setAttribute('opacity', fx(1 - run(now, SAID.off + 2.6, 0.7, glide)))
        one.at.setAttribute('transform', `translate(${fx(v.sx(one.target.off))} ${fx(v.sy(one.target.mad))})`)
        one.it.paint(layersOf(now, one.target, RANKS, CHART_PACE, 1.6))
      }
      far.forEach(({ at, drop, target }, i) => {
        const f = run(now, SAID.four + 0.3 + i * 0.16, 1, EASE.inOut)
        const [px, py] = sites.get(target)!
        at.setAttribute(
          'transform',
          `translate(${fx(lerp(px, v.sx(target.off), f))} ${fx(lerp(py, v.sy(target.mad), f) - Math.sin(Math.PI * f) * 60)})`
        )
        drop.setAttribute('opacity', f > 0 ? '1' : '0')
      })
    }
  }
}
