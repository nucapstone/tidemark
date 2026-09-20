import {
  FOOT,
  type Foot,
  PLATE,
  type Plate,
  STRIP,
  type Strip,
  gapAt,
  holdAt,
  passesAt,
  plate,
  rails,
  spacing,
  tide
} from './recorder.ts'
import { of } from './paint.ts'
import { type Point, el, fmt, range, trail } from './svg.ts'

/** How long the tape takes to roll one whole tile past the reader. */
const LOOP = 60

/** How many stops each wave is sampled at, which is what keeps a reading on the water. */
const SAMPLES = 32

/**
 * The strip's motion, sampled off the wave itself so nothing restates its
 * shape. The tape rolls by exactly one tile, which meets itself. Every reading
 * and every held level shares one pair of keyframes, each started a step
 * further along the loop, because the passes stand an even distance apart.
 */
export function stripMotion(strip: Strip = STRIP, foot: Foot = FOOT): string {
  const first = passesAt(strip)[0]!
  // The browser reads between one keyframe and the next in a straight line, so the wave is
  // sampled by its own turns rather than by the clock. Too few stops and a reading walks a
  // zigzag while the trace under it draws a curve, which reads at once as the two coming apart.
  const steps = range(0, 100, 100 / (strip.waves * SAMPLES))
  const along = (step: number) => first + step / 100 * strip.span
  const frames = (name: string, at: (step: number) => string) =>
    `@keyframes tr-${name} { ${steps.map(step => `${step}% { transform: ${at(step)}; }`).join(' ')} }`

  return [
    `@keyframes tr-roll { to { transform: translateX(-${fmt(strip.span)}px); } }`,
    frames('ride', step => `translateY(${fmt(tide(along(step), strip) - tide(first, strip))}px)`),
    frames('hold', step => `scaleY(${fmt(holdAt(along(step), strip, foot) / holdAt(first, strip, foot))})`),
    '@media (prefers-reduced-motion: no-preference) {',
    ...(['tape', 'ride', 'hold'] as const).map(name =>
      `.tr-${name} { animation: tr-${name === 'tape' ? 'roll' : name} ${LOOP}s linear infinite; }`),
    '.tr-tape { will-change: transform; }',
    '}'
  ].join('\n')
}

/**
 * The splash page's strip. The water rolls under passes that hold their places,
 * each reading riding the wave at its own pass, and the foot holding the level
 * that pass read until the next one replaces it. One tile is drawn twice end to
 * end, so the roll meets itself and never shows a seam.
 */
export function heroStrip(strip: Strip = STRIP, foot: Foot = FOOT, spec: Plate = PLATE): string {
  const at         = (x: number) => tide(x, strip)
  const run        = spacing(strip)
  const crosses    = passesAt(strip)
  const reference  = crosses[0]!
  const held       = holdAt(reference, strip, foot)

  // Every riding mark is drawn at the first pass and carried to its own by the loop, each one
  // started a step further along, which is what lets a single pair of keyframes serve them all.
  const started = (index: number) => `animation-delay: ${fmt(-60 * index / strip.passes)}s`

  // A tread runs from its pass to the next, and one opens off the left edge so the foot is whole.
  const treads = range(-1, strip.passes - 1, 1).map(index => {
    const x = strip.offset + index * run
    return el('g', {
      class : 'tr-hold',
      style : `${started(index)}; transform-origin: ${fmt(x)}px ${fmt(foot.base)}px`
    }, [
      el('rect', { class: of('step-wash'), height: fmt(held), width: fmt(run), x: fmt(x), y: fmt(foot.base - held) }),
      el('path', { class: of('step-edge'), d: `M${fmt(x)} ${fmt(foot.base - held)} H${fmt(x + run)}` }),
      el('path', { class: of('riser'), d: `M${fmt(x)} ${fmt(foot.base - held)} V${fmt(foot.base)}` })
    ])
  })

  // A pin stands on the water rather than a stroke's width above it, so no gap opens beneath it.
  const readings = crosses.map((x, index) => el('g', { class: 'tr-ride', style: started(index) }, [
    el('path', { class: of('gap'), d: `M${fmt(x)} ${fmt(at(reference))} V${fmt(at(reference) - gapAt(index, strip) + 5)}` }),
    el('circle', { class: of('ring'), cx: fmt(x), cy: fmt(at(reference) - gapAt(index, strip)), r: 5 })
  ]))

  return plate('A tide gauge\u2019s record rolling beneath satellite passes that hold their places, each reading riding the water and the foot holding the level that pass read', [
    ...rails(crosses, spec),
    ...treads,
    el('path', { class: of('rail'), d: `M0 ${fmt(foot.base)} H${fmt(spec.width)}` }),
    el('g', { class: 'tr-tape' }, [
      el('path', { class: of('trace'), d: trail(range(0, 2 * strip.span, 3).map(x => [x, at(x)] as Point)) })
    ]),
    el('path', { class: of('pass'), d: crosses.map(x => `M${fmt(x)} ${fmt(spec.inset)} V${fmt(spec.height - spec.inset)}`).join(' ') }),
    ...readings
  ], spec)
}
