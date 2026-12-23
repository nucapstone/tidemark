/**
 * Slide 10's three cases drawn on the staff: Jonesport's two steps, Lindsey
 * Brook's culvert under the street, and the hairline SWOT's processing moved
 * a gauge by.
 */
import { clamp } from '@tidemark/kit/drawing'

import type { Scene } from '../../beats/scene.ts'
import { GAP, SCENE } from './casebook-data.ts'
import { HUE, dimension, filled, head, label, pivot, place, sine, stroke, tag } from './casebook-icons.ts'
import { SAID } from './casebook-said.ts'
import { sprung } from './eased.ts'
import { alpha, drawn, popped } from './motion.ts'
import { glide } from './opening-motion.ts'
import { EASE, run } from './timeline.ts'

const {
  bed,
  board: [left, right],
  cm,
  gap,
  post,
  top,
  water
} = SCENE

/**
 * A part sprung up `dy` into place from `at` while it fades in, `k` times its
 * size.
 */
function risen(part: SVGElement, now: number, at: number, dy = 10, k = 1): void {
  const p = sprung(now, at, 0.18, 0.6)
  alpha(part, p)
  place(part, 0, dy * (1 - p), k)
}

/**
 * A shaft at `x` from `y0` to `y1` ending on a slim head, as two parts.
 */
function arrow(sc: Scene, parent: Element, x: number, y0: number, y1: number, hue: string) {
  const k = Math.sign(y1 - y0)
  const shaft = stroke(sc, parent, `M${x} ${y0}V${(y1 - k * 11.2).toFixed(1)}`, `stroke:var(--${hue})`, 3, {
    pathLength: 1
  })
  return { head: filled(sc, parent, head(x, y1, k), `fill:var(--${hue})`), shaft }
}

/**
 * Jonesport: the mark's old level as a ghost, the gauge's drop and SWOT's
 * jump as arrows, each ending on the dimension's slim head.
 */
export function jonesport(sc: Scene, scene: SVGGElement) {
  const group = sc.g({}, scene)
  const dashed = 'stroke:var(--tm-apricot-shown);stroke-dasharray:4 8'
  const ghost = stroke(sc, group, `M${right + 8} ${water}H1180`, dashed, 2.5)
  const drop = arrow(sc, group, gap, water + 6, GAP.drop, 'tm-apricot-shown')
  const dropL = label(sc, gap + 20, water + 76, 'GAUGE DROPS', { halo: true, hue: HUE.apricot }, group)
  const jump = arrow(sc, group, 1000, water - 6, GAP.jonesport, 'cb-toronto')
  const jumpL = label(sc, 1020, water - 60, 'SWOT +40.2', { halo: true, hue: HUE.toronto }, group)
  pivot(dropL, jumpL)
  return {
    paint(now: number): void {
      alpha(group, 1 - run(now, SAID.lindsey, 0.36))
      alpha(ghost, now >= SAID.dropped ? 1 : 0)
      drawn(drop.shaft, run(now, SAID.dropped + 0.1, 0.7, glide))
      popped(drop.head, run(now, SAID.dropped + 0.7, 0.4), 0.4, gap, GAP.drop)
      drawn(jump.shaft, run(now, SAID.jump - 0.2, 0.8, glide))
      popped(jump.head, run(now, SAID.jump + 0.5, 0.4), 0.4, 1000, GAP.jonesport)
      const swell = 1 + 0.12 * Math.sin(Math.PI * run(now, SAID.same, 0.6, EASE.line))
      risen(dropL, now, SAID.dropped + 0.5, 10, swell)
      risen(jumpL, now, SAID.jump + 0.16, 10, swell)
    }
  }
}

/**
 * The headwall and arch the staff stands in, and the stone courses across it.
 */
function headwall(sc: Scene, parent: Element) {
  const radius = 98
  const spring = top + 172
  const edge = (y: number): number =>
    y >= spring ? radius : y > spring - radius ? Math.sqrt(radius ** 2 - (spring - y) ** 2) : 0
  const wall = sc.el(
    'path',
    {
      d: `M572 ${bed}V${top + 50}H828V${bed}H${post + radius}V${spring}A${radius} ${radius} 0 0 0 ${post - radius} ${spring}V${bed}Z`,
      pathLength: 1,
      style:
        'fill:color-mix(in srgb, var(--tm-ink) 12%, var(--tm-page));stroke:var(--tm-ink);stroke-width:3;stroke-linejoin:round'
    },
    parent
  )
  const d = [100, 150, 200, 250, 300, 350]
    .map(c => top + c)
    .map(y => `M576 ${y}H${(post - edge(y) - 4).toFixed(1)}M${(post + edge(y) + 4).toFixed(1)} ${y}H824`)
    .join('')
  return { courses: stroke(sc, parent, d, 'stroke:var(--tm-ink)', 2), radius, wall }
}

function brookWater(sc: Scene, group: SVGGElement, radius: number) {
  const brook = sc.el(
    'rect',
    {
      height: 36,
      style: 'fill:color-mix(in srgb, var(--cb-toronto) 45%, transparent)',
      width: 2 * radius - 4,
      x: post - radius + 2,
      y: bed - 36
    },
    group
  )
  const brookW = sc.el(
    'path',
    { class: 'tk-cb-pen', d: sine(post - radius + 2, post + radius - 2, bed - 36, 2.5, 4, 0.12), 'stroke-width': 3 },
    group
  )
  const brookL = sc.g({}, group)
  stroke(sc, brookL, `M792 ${bed - 22}H834`, 'stroke:var(--tm-ink)', 2)
  label(sc, 844, bed - 13, 'THE BROOK', { ink: true }, brookL)
  return { brook, brookL, brookW }
}

/**
 * Lindsey Brook: the culvert's headwall and arch around the staff, Main
 * Street on top, the brook inside, and the harbor away to the right, where
 * SWOT looks.
 */
export function lindsey(sc: Scene, scene: SVGGElement) {
  const group = sc.g({}, scene)
  const { courses, radius, wall } = headwall(sc, group)
  const deck = sc.el('rect', { height: 22, rx: 4, style: 'fill:var(--tm-ink)', width: 304, x: 548, y: top + 28 }, group)
  const deckL = label(sc, 868, top + 47, 'MAIN STREET', { ink: true }, group)
  const { brook, brookL, brookW } = brookWater(sc, group, radius)
  const waves = sine(1080, 1520, 590, 4, 5, (2 * Math.PI) / 80)
  const harbor = filled(
    sc,
    group,
    `${waves}V${bed}H1080Z`,
    'fill:color-mix(in srgb, var(--cb-toronto) 30%, transparent)'
  )
  const harborW = sc.el('path', { class: 'tk-cb-pen', d: waves, pathLength: 1, 'stroke-width': 4 }, group)
  const harborL = label(sc, 1280, 536, 'THE HARBOR', { anchor: 'end', halo: true, hue: HUE.toronto }, group)
  const harborS = tag(sc, group, 1280, 568, 'WHERE SWOT LOOKS', 'swot', { halo: true, hue: HUE.toronto }, 42)
  pivot(brookL, deckL, harborL, harborS)
  deck.style.transformBox = 'fill-box'
  deck.style.transformOrigin = 'center left'
  harbor.style.transformBox = 'fill-box'
  harbor.style.transformOrigin = 'center bottom'
  return {
    paint(now: number): void {
      alpha(group, 1 - run(now, SAID.processing, 0.42))
      const set = run(now, SAID.sits, 0.6)
      drawn(wall, run(now, SAID.sits, 0.9, glide))
      alpha(wall, set)
      alpha(courses, set)
      alpha(brook, run(now, SAID.sits + 0.5, 0.5))
      alpha(brookW, run(now, SAID.sits + 0.5, 0.5))
      risen(brookL, now, SAID.sits + 0.7)
      const street = run(now, SAID.main - 0.2, 0.6)
      place(deck, 0, 0, street, 1)
      alpha(deck, 0.72 * street)
      risen(deckL, now, SAID.main + 0.015)
      const bay = run(now, SAID.harbor - 0.2, 0.6)
      place(harbor, 0, 0, 1, bay)
      alpha(harbor, bay)
      drawn(harborW, run(now, SAID.harbor - 0.1, 0.6, glide))
      risen(harborL, now, SAID.harbor)
      risen(harborS, now, SAID.sees - 0.1)
    }
  }
}

/**
 * Processing: the most any processing change moved a gauge, a hairline at
 * the water line, beside Jonesport's jump on the same staff for scale.
 */
export function processing(sc: Scene, scene: SVGGElement) {
  const group = sc.g({}, scene)
  const hair = sc.el(
    'rect',
    { height: 1.6 * cm, style: 'fill:var(--tm-ink)', width: right - left + 20, x: left - 10, y: water - 1.6 * cm - 2 },
    group
  )
  const lead = stroke(sc, group, `M${right + 12} ${water - 5}L790 ${water - 32}H812`, 'stroke:var(--tm-ink)', 2.4, {
    pathLength: 1
  })
  const named = label(sc, 820, water - 24, 'PROCESSING', { halo: true, ink: true }, group)
  const scale = dimension(1110, GAP.jonesport, water)
  const ref = sc.g({}, group)
  stroke(sc, ref, scale.line, 'stroke:var(--tm-quiet);stroke-dasharray:6 6', 2.4)
  filled(sc, ref, scale.heads, 'fill:var(--tm-quiet)')
  const refL = label(
    sc,
    1090,
    (GAP.jonesport + water) / 2 - 12,
    'JONESPORT’S JUMP',
    { anchor: 'end', halo: true, hue: HUE.quiet },
    group
  )
  pivot(named, refL)
  hair.style.transformBox = 'fill-box'
  hair.style.transformOrigin = 'center left'
  return {
    paint(now: number): void {
      alpha(group, 1 - run(now, SAID.again, 0.16))
      const bar = run(now, SAID.sixteen, 0.5)
      place(hair, 0, 0, bar, 1)
      alpha(hair, bar)
      drawn(lead, run(now, SAID.sixteen + 0.2, 0.4, glide))
      risen(named, now, SAID.sixteen + 0.3)
      alpha(ref, clamp(run(now, SAID.processing + 0.9, 0.5)))
      risen(refL, now, SAID.processing + 1.2)
    }
  }
}
