/**
 * Slide 10's locator: Maine's coast in a small tile with the four gauges'
 * targets, NOAA's station at Bar Harbor, and a ring on the open case's gauge,
 * each target taking a check once SWOT's flag lands on its case.
 */
import type { Scene } from '../../beats/scene.ts'
import * as site from '../../stage/site.ts'
import { BAR, LOCATOR, PLACES } from './casebook-data.ts'
import { ICON, target } from './casebook-icons.ts'
import { SAID } from './casebook-said.ts'
import { alpha, fx, keyed, place, popped } from './motion.ts'
import { EASE, run, steps } from './timeline.ts'

/**
 * Where each case's gauge is checked, the second after its flag lands.
 */
const CHECKS = [SAID.matches + 0.46, SAID.matches + 0.32, SAID.same + 0.32, SAID.sees + 0.22] as const

/**
 * The ring's moves, each a second and the pin it takes the ring to, none for
 * the ring leaving.
 */
const RING = [
  [SAID.stonington, 0],
  [SAID.steady, 1],
  [SAID.jonesport, 2],
  [SAID.lindsey, 3],
  [SAID.processing, null],
  [SAID.again, 0]
] as const

type Pins = readonly (readonly [number, number])[]

/**
 * The ring's place, opacity, and size at `now`: it lands from large on the
 * first pin, glides between pins, shrinks away, and lands again.
 */
function ringAt(now: number, pins: Pins): { k: number; o: number; x: number; y: number } {
  const x: [number, number, number, ((u: number) => number)?][] = []
  const y: [number, number, number, ((u: number) => number)?][] = []
  const o: [number, number, number, ((u: number) => number)?][] = []
  const k: [number, number, number, ((u: number) => number)?][] = []
  let on = false
  for (const [at, pin] of RING) {
    if (pin === null) {
      o.push([at, 0.3, 0, EASE.in])
      k.push([at, 0.3, 0.6, EASE.in])
      on = false
      continue
    }
    const [px, py] = pins[pin]!
    if (on) {
      x.push([at + 0.06, 0.76, px, EASE.spring])
      y.push([at + 0.06, 0.76, py, EASE.spring])
    } else {
      x.push([at, 0.001, px])
      y.push([at, 0.001, py])
      o.push([at + 0.12, 0.62, 1])
      k.push([at + 0.12, 0.001, 2], [at + 0.12, 0.62, 1, EASE.spring])
    }
    on = true
  }
  return { k: steps(now, 1, k), o: steps(now, 0, o), x: steps(now, 0, x), y: steps(now, 0, y) }
}

/**
 * The tile, its coast, and a painter of both at `now`.
 */
export function locator(sc: Scene) {
  const { height, width, x, y } = LOCATOR
  const group = sc.g({})
  sc.el('rect', { class: 'tk-card', height, rx: 12, style: 'stroke-width:1.5px', width, x, y }, group)
  const clip = sc.el('clipPath', { id: sc.id('loc') }, sc.defs)
  sc.el('rect', { height, rx: 12, width, x, y }, clip)
  const ch = site.plate(sc, [x, y, width, height], 14, [...PLACES, BAR])
  group.append(ch.group)
  ch.group.setAttribute('clip-path', `url(#${clip.id})`)
  const home = ch.P(BAR)
  const station = sc.g({}, group)
  ICON.station(sc, sc.g({ transform: `translate(${fx(home[0])} ${fx(home[1])})` }, station), 0.8, true)
  const pins = PLACES.map(place0 => {
    const [px, py] = ch.P(place0)
    const pin = sc.g({}, group)
    target(sc, pin, px, py, 7)
    const check = sc.el('circle', { cx: px, cy: py, r: 4, style: 'fill:var(--cb-toronto)' }, pin)
    return { check, pin, px, py }
  })
  const ring = sc.el(
    'circle',
    { cx: 0, cy: 0, fill: 'none', r: 16, stroke: 'var(--cb-toronto)', 'stroke-width': 3 },
    group
  )
  const spots: Pins = pins.map(({ px, py }) => [px, py])
  return {
    paint(now: number): void {
      alpha(group, run(now, SAID.four + 0.3, 0.62))
      place(group, 0, 16 * (1 - run(now, SAID.four + 0.3, 0.62, EASE.spring)))
      pins.forEach(({ check, pin, px, py }, i) => {
        popped(pin, run(now, SAID.four + 0.5 + i * 0.11, 0.4), 0.3, px, py)
        const lit = run(now, CHECKS[i]!, 0.4)
        const beat = run(now, SAID.flag + i * 0.09, 0.6, EASE.line)
        const k = (0.2 + 0.8 * lit) * keyed([1, 1.8, 1], beat)
        check.setAttribute(
          'transform',
          `translate(${fx(px)} ${fx(py)}) scale(${k.toFixed(3)}) translate(${fx(-px)} ${fx(-py)})`
        )
        alpha(check, lit * 3)
      })
      popped(station, run(now, SAID.bar, 0.4), 0.3, home[0], home[1])
      const r = ringAt(now, spots)
      alpha(ring, r.o)
      place(ring, r.x, r.y, r.k)
    }
  }
}
