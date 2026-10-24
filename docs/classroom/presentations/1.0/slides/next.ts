/**
 * Slide 8, Accuracy, Then Elevation: one schematic chart, a beat for each
 * thing the speaker says. The gauge's offset stands as z's line inside the
 * survey's goal, the passes arrive one by one as estimates, their running mean
 * settles as its band narrows, the share every pass carries is bracketed, the
 * NOAA gauges take that share out so the cloud and its mean slide onto the
 * offset, and a jump at one pass lifts the mean, which points to the gauge.
 */
import reports from '../../../../.vitepress/lib/rendered/reported.json' with { type: 'json' }

import * as svg                 from '../../../../.vitepress/lib/shared/svg.ts'
import { cubicInOut }           from '../../../../.vitepress/lib/shared/timing.ts'
import type { Scene, Slide }    from '../../beats/scene.ts'
import { seeded }               from '../../stage/random.ts'
import { BOX }                  from '../../stage/schemas.ts'
import { opacityTo }            from '../../stage/svg.ts'
import { backed, heading, tag } from '../../stage/type.ts'

/**
 * The chart's left and right edges, the offset's height, and the goal's half
 * width, in the stage's units.
 */
const CHART = { band: 60, left: 200, mid: 540, right: 1180 } as const
/**
 * What the speaker says on each beat, written under the title.
 */
const CAPTIONS = [
  'A gauge’s offset from SWOT, the same pass after pass.',
  'Each pass gives one estimate of z.',
  'Their mean settles as passes add up.',
  'What every pass shares never averages away.',
  'The NOAA gauges measure SWOT’s share.',
  'If the offset jumps, the gauge has a problem.'
] as const
/**
 * The schematic's estimates of a gauge's offset, made up and seeded so they
 * fall the same way every time: `count` passes scattered about the offset plus
 * an error every pass shares, the passes from `jumpAt` on lifted by `jump` on
 * the last beat, and the running mean with and without that jump.
 */
const SETTLE = (() => {
  const random = seeded(88)
  const normal = (): number => Math.sqrt(-2 * Math.log(random() + 1e-9)) * Math.cos(svg.TAU * random())
  const count  = 120
  const shared = -32
  const jumpAt = 80
  const jump   = -76
  const raw    = Array.from({ length: count }, () => normal() * 74)
  const means  = (lift: number): number[] => {
    let sum = 0
    return raw.map((value, index) => (sum += value + shared + (index >= jumpAt ? lift : 0)) / (index + 1))
  }
  return { count, jump, jumpAt, jumped: means(jump), raw, shared, steady: means(0) }
})()

/**
 * The chart's axis, a tick at the first pass and every thirtieth, under the
 * word naming what it counts.
 */
function axis(sc: Scene): void {
  const { left, right } = CHART
  const group           = sc.g()
  sc.el('line', { class: 'tk-tick-major', x1: left, x2: right, y1: 800, y2: 800 }, group)
  for (const pass of [1, 30, 60, 90, 120]) {
    sc.el('line', { class: 'tk-tick-major', x1: xOf(pass - 1), x2: xOf(pass - 1), y1: 800, y2: 788 }, group)
    sc.text(xOf(pass - 1), 834, String(pass), 'tk-mono tk-mid text-quiet', {}, group)
  }
  sc.text(right, 868, 'Passes', 'tk-label tk-end', {}, group)
}

/**
 * The estimates, one dot a pass, and their running mean and its band, which
 * come in on the mean's beat, each line holding a point for every pass.
 */
function estimates(sc: Scene): { dots: SVGCircleElement[], lines: [DOMPoint[], DOMPoint[], DOMPoint[]] } {
  const moving = sc.g()
  const dots   = SETTLE.raw.map((_, index) => sc.el('circle', {
    class : 'tk-estimate',
    cx    : xOf(index),
    r     : 4.5
  }, moving))
  const lines = (['tk-mean', 'tk-band-line', 'tk-band-line'] as const).map(cls => {
    const line = sc.at(2, sc.el('polyline', { class: cls }, moving))
    return SETTLE.raw.map(() => line.points.appendItem(sc.svg.createSVGPoint()))
  }) as [DOMPoint[], DOMPoint[], DOMPoint[]]
  return { dots, lines }
}

/**
 * The gauge's offset as z's line inside the band of the survey's goal, named
 * at the band's right, the goal as slide 4 draws it.
 */
function goal(sc: Scene): void {
  const { band, left, mid, right } = CHART
  const group                      = sc.g()
  sc.el('rect', {
    class  : 'tk-goal-band',
    height : 2 * band,
    width  : right - left,
    x      : left,
    y      : mid - band
  }, group)
  sc.el('line', { class: 'tk-offset', x1: left, x2: right, y1: mid, y2: mid }, group)
  sc.text(left - 22, mid + 16, 'z', 'tk-math-l tk-end tm-length-z', {}, group)
  const words = sc.g({}, group)
  sc.text(right + 24, mid + band - 10, 'The survey’s goal,', 'tk-small tk-is-z', {}, words)
  sc.text(right + 24, mid + band + 20, `±${reports.goal.centimeters} cm`, 'tk-small tk-is-z', {}, words)
  backed([words], [14, 10], 'tk-label-box')
}

/**
 * Moves the chart on every frame, drawn again only once the passes shown,
 * the share taken out, or the jump has moved: each pass's estimate shown as
 * it arrives, the mean and its band through the passes shown, the share's
 * line and bracket, and its words fading as the NOAA gauges take it out.
 */
function settling(
  sc                                    : Scene,
  { dots, lines: [mean, upper, lower] } : ReturnType<typeof estimates>,
  { corners, place, settled, words }    : ReturnType<typeof sharing>
): void {
  const { mid, right }             = CHART
  let [seen, fixed, lifted, faded] = [SETTLE.count as number, Number.NaN, Number.NaN, Number.NaN]
  sc.tick(s => {
    const shown = Math.round(s.p(1, 6, 0, svg.clamp) * SETTLE.count)
    const fix   = -SETTLE.shared * s.p(4, 1.4, 0, cubicInOut)
    const lift  = s.p(5, 1.2, 0, cubicInOut)
    const fade  = 1 - s.p(4, 0.6)
    if (fade !== faded) opacityTo(words, faded = fade)
    if (shown === seen && fix === fixed && lift === lifted) return
    for (let index = seen; index < shown; index++) dots[index]!.style.opacity = '1'
    for (let index = shown; index < seen; index++) dots[index]!.style.opacity = '0'
    seen          = shown
    fixed         = fix
    lifted        = lift
    let x: number = CHART.left
    let m: number = mid
    let w         = 0
    for (let index = 0; index < SETTLE.count; index++) {
      const jumped                  = index >= SETTLE.jumpAt ? SETTLE.jump * lift : 0
      dots[index]!.cy.baseVal.value = mid + SETTLE.raw[index]! + SETTLE.shared + fix + jumped
      if (index < shown) {
        x = xOf(index)
        m = mid + svg.lerp(SETTLE.steady[index]!, SETTLE.jumped[index]!, lift) + fix
        w = 150 / Math.sqrt(index + 1)
      }
      mean[index]!.x  = upper[index]!.x = lower[index]!.x = x
      mean[index]!.y  = m
      upper[index]!.y = m - w
      lower[index]!.y = m + w
    }
    const level              = mid + SETTLE.shared + fix
    settled.y1.baseVal.value = settled.y2.baseVal.value = level
    // The bracket runs from the settled line out and down to the offset, and folds away once the two meet.
    const reach   = Math.abs(level - mid) > 1 ? 8 : 0
    corners[0]!.y = corners[1]!.y = reach ? level : mid
    corners[1]!.x = corners[2]!.x = right + 8 + reach
    place.setTranslate(0, level)
  })
}

/**
 * The share every pass carries, a dashed line where the mean settles,
 * bracketed down to the offset and named beside it, which comes in on its
 * beat, and the jump's note, which comes in on the last.
 */
function sharing(sc: Scene): {
  corners : DOMPoint[],
  place   : SVGTransform,
  settled : SVGLineElement,
  words   : SVGGElement
} {
  const { band, mid, right } = CHART
  const group   = sc.at(3, sc.g())
  const settled = sc.el('line', { class: 'tk-settled', x1: CHART.left, x2: right }, group)
  const brace   = sc.el('polyline', { class: 'tk-bracket' }, group)
  const corners = [0, 1, 2, 3].map(() => Object.assign(brace.points.appendItem(sc.svg.createSVGPoint()), {
    x : right + 8,
    y : mid
  }))
  const words = sc.g({}, group)
  sc.text(right + 24, -20, 'What passes share', 'tk-small text-apricot-text', {}, words)
  sc.text(right + 24, 8, 'never averages away', 'tk-small text-apricot-text', {}, words)
  backed([words], [14, 10], 'tk-label-box')
  const jump  = sc.at(5, sc.g())
  const jumpX = xOf(SETTLE.jumpAt)
  sc.el('path', { class: 'tk-jump-mark', d: `M${jumpX - 6} 360V${mid - band - 10}` }, jump)
  const note = sc.g({}, jump)
  sc.text(jumpX - 14, 380, `A jump at pass ${SETTLE.jumpAt}`, 'tk-small tk-end text-apricot-text', {}, note)
  sc.text(jumpX - 14, 410, 'points to the gauge', 'tk-small tk-end', {}, note)
  backed([note], [14, 10], 'tk-label-box')
  return { corners, place: words.transform.baseVal.appendItem(sc.svg.createSVGTransform()), settled, words }
}

/**
 * Where pass `index` stands along the chart.
 */
const xOf = (index: number): number => CHART.left + (CHART.right - CHART.left) * index / (SETTLE.count - 1)

/**
 * Slide 8, Accuracy, Then Elevation, in six beats, each with the line the
 * speaker says under the title.
 */
export const NEXT: Slide = {
  beats : [
    'The offset and the goal', 'Each pass', 'Their mean settles', 'What passes share', 'The NOAA gauges',
    'A drift or a jump'
  ],
  cls   : 'tk-next',
  name  : 'Accuracy, Then Elevation',

  draw(sc) {
    heading(sc, 'Current direction', 'Accuracy, then elevation')
    tag(sc, BOX.left + 700, 140, 'Schematic')
    axis(sc)
    goal(sc)
    settling(sc, estimates(sc), sharing(sc))
    CAPTIONS.forEach((caption, beat) => {
      const line = sc.at(beat, sc.text(BOX.left, 262, caption, 'tk-lede text-ink'))
      if (beat < CAPTIONS.length - 1) sc.until(beat + 1, line)
    })
  }
}
