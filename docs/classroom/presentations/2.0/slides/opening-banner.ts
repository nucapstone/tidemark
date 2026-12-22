/**
 * Slide 1's banner: the title rising in strips, the light and rings behind it,
 * and the team's column, all floating up into a strip on the question.
 */
import { clamp, lerp } from '@tidemark/kit/drawing'

import measured from '../../../../.vitepress/lib/rendered/title.json' with { type: 'json' }
import { RECORDING as TALK } from '../../../../.vitepress/lib/shared/talk/recorded.ts'
import type { Scene } from '../../beats/scene.ts'
import { TITLE } from '../../stage/defs.ts'
import { opacityOf, ramp } from '../../stage/svg.ts'
import { OPENING_CUE } from '../cues/opening.ts'
import { glide, inOut, since, spring } from './opening-motion.ts'
import { BANNER, type Paint, inked } from './opening-parts.ts'
import { RECORDING, SAID } from './opening-said.ts'
import { team } from './opening-team.ts'

/**
 * The title's left edge and width on the banner, the strips it rises in, and
 * the height that centers its letters, without the wave under them, on the
 * banner. In the strip it shrinks to leave 10 above and below.
 */
const WORDMARK = { left: 80, strips: 7, wide: 760 } as const
const SCALE = WORDMARK.wide / measured.view[0]!
const LETTERS = ((measured.ink.y0 + measured.ink.y1) / 2) * SCALE
const STANDING = (BANNER.top + BANNER.foot) / 2 - LETTERS
const SHRUNK = (BANNER.float - BANNER.top - 20) / (measured.view[1]! * SCALE)
const RAISED = (BANNER.top + BANNER.float) / 2 - LETTERS * SHRUNK
/**
 * The rings sent out behind the title's letters: when each leaves, how far it
 * reaches, and its opacity as it leaves.
 */
const RINGS = [
  [760, 200, 0.5],
  [840, 260, 0.5],
  [920, 320, 0.5],
  [1000, 560, 0.9]
] as const
/**
 * The second of the take at each beat and at the last word, beside the seconds
 * the recorded talk has run there since its cue uncovered the slide.
 */
const HEARD = [
  [0, 0],
  ...RECORDING.starts.slice(1).map((take, i) => [take, TALK.slides[0]![i + 1]! - OPENING_CUE.reveal / 1000]),
  [RECORDING.total - 0.9, TALK.voices![0]![1]! - OPENING_CUE.reveal / 1000]
] as [number, number][]

/**
 * The milliseconds the recorded talk has run when the take stands at `ms`, so
 * the light crosses at one pace however the take's beats stretch.
 */
export function heard(ms: number): number {
  const s = ms / 1000
  const found = HEARD.findIndex(([take]) => take > s)
  const next = found < 0 ? HEARD.length : found
  const [take, run] = HEARD[next - 1]!
  const [after, later] = HEARD[next] ?? [take + 1, run + 1]
  return 1000 * (run + ((s - take) / (after - take)) * (later - run))
}

/**
 * A light crossing the banner every seven seconds and the rings sent out from
 * the title's middle, both held inside the banner, whose foot they follow.
 */
function glints(sc: Scene, parent: Element): (ms: number, height: number) => void {
  const id = sc.id('band')
  const held = sc.el(
    'rect',
    { width: BANNER.right - BANNER.left, x: BANNER.left, y: BANNER.top },
    sc.el('clipPath', { id }, sc.defs)
  )
  const group = sc.g({ 'clip-path': `url(#${id})` }, parent)
  const light = ramp(
    'linearGradient',
    { gradientUnits: 'objectBoundingBox', id: sc.id('sheen'), x1: 0, x2: 1, y1: 0, y2: 0 },
    [
      [0, 0, 'tk-op-sheen'],
      [0.5, 0.16, 'tk-op-sheen'],
      [1, 0, 'tk-op-sheen']
    ],
    sc.defs
  )
  const sheen = sc.el(
    'rect',
    { fill: `url(#${light.id})`, height: BANNER.foot + 40, transform: 'skewX(-18)', width: 360, y: 0 },
    group
  )
  const rings = RINGS.map(([from, reach, peak]) => ({
    from,
    peak,
    reach,
    ring: sc.el(
      'ellipse',
      { class: 'tk-op-ripple', cx: WORDMARK.left + WORDMARK.wide / 2, cy: (BANNER.top + BANNER.foot) / 2 },
      group
    )
  }))

  return (ms, height) => {
    held.setAttribute('height', String(height))
    sheen.setAttribute('x', (-360 + ((heard(ms) % 7000) / 7000) * 2400).toFixed(1))
    for (const { from, peak, reach, ring } of rings) {
      const v = 1 - (1 - since(ms, from, 560)) ** 3
      ring.setAttribute('rx', lerp(40, reach, v).toFixed(1))
      ring.setAttribute('ry', lerp(14, (reach * 170) / 560, v).toFixed(1))
      ring.style.strokeWidth = lerp(4, 1, v).toFixed(2)
      ring.style.opacity = v > 0 && v < 1 ? opacityOf(peak * (1 - v)) : '0'
    }
  }
}

/**
 * The title on the banner, cut into strips that rise one after another.
 */
function wordmark(sc: Scene, parent: Element): { mark: SVGGElement; paint: Paint } {
  const mark = sc.g({ class: 'tk-band-mark' }, parent)
  const wide = WORDMARK.wide / WORDMARK.strips
  const depth = BANNER.foot - BANNER.top
  const strips = Array.from({ length: WORDMARK.strips }, (_, index) => {
    const id = sc.id('strip')
    sc.el(
      'rect',
      { height: depth, width: wide + 2, x: WORDMARK.left + index * wide - 1, y: BANNER.top },
      sc.el('clipPath', { id }, sc.defs)
    )
    const strip = sc.g({}, sc.g({ 'clip-path': `url(#${id})` }, mark))
    sc.el(
      'use',
      {
        height: measured.view[1]!,
        href: `#${TITLE}`,
        transform: `translate(${WORDMARK.left} ${STANDING}) scale(${SCALE})`,
        width: measured.view[0]!
      },
      sc.g({}, strip)
    )
    return strip
  })
  const paint = (ms: number): void => {
    strips.forEach((strip, index) => {
      const share = spring(ms - 600 - index * 80, 0.16, 900)
      strip.setAttribute('transform', `translate(0 ${((1 - share) * depth * 0.9).toFixed(1)})`)
    })
  }
  return { mark, paint }
}

/**
 * The banner: the title and the team's column, and the float that takes them
 * up into a strip on the question.
 */
export function banner(sc: Scene): Paint {
  const group = sc.g()
  const rect = sc.el(
    'rect',
    { class: 'tk-band', width: BANNER.right - BANNER.left, x: BANNER.left, y: BANNER.top },
    group
  )
  const rule = sc.el('path', { class: 'tk-band-rule', d: `M${BANNER.left} ${BANNER.foot}H${BANNER.right}` }, group)
  const ruled = inked(rule)
  const lit = glints(sc, group)
  const title = wordmark(sc, group)
  const kicker = sc.text(WORDMARK.left, BANNER.top + 52, 'OPENING', 'tk-label tk-band-label', {}, group)
  const named = team(sc, group)
  const number = sc.text(BANNER.right - 44, BANNER.top + 52, '01', 'tk-label tk-end tk-band-label', {}, group)

  return ms => {
    const f = inOut(since(ms, SAID.question * 1000 - 700, 1300))
    const foot = lerp(BANNER.foot, BANNER.float, f)
    rect.setAttribute('height', String(foot - BANNER.top))
    rect.style.opacity = opacityOf(since(ms, 100, 500))
    ruled(glide(since(ms, 100, 1100)))
    rule.setAttribute('transform', `translate(0 ${foot - BANNER.foot})`)
    lit(ms, foot - BANNER.top)
    title.paint(ms)
    const k = lerp(1, SHRUNK, f)
    const top = lerp(STANDING, RAISED, f)
    title.mark.setAttribute('transform', `translate(${WORDMARK.left * (1 - k)} ${top - STANDING * k}) scale(${k})`)
    kicker.style.opacity = opacityOf(1 - clamp(f * 2.5))
    named(ms, f)
    number.setAttribute('transform', `translate(0 ${f * 12})`)
  }
}
