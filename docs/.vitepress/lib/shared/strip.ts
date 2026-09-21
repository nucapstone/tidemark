import { of }        from './paint.ts'
import * as recorder from './recorder.ts'
import * as svg      from './svg.ts'

/** How long the tape takes to roll one whole tile past the reader. */
const LOOP = 60

/** How many stops each wave is sampled at, which is what keeps a reading on the water. */
const SAMPLES = 32

/**
 * The splash page's strip. The water rolls under passes that hold their places,
 * each reading riding the wave at its own pass, and the foot holding the level
 * that pass read until the next one replaces it. One tile is drawn twice end to
 * end, so the roll meets itself and never shows a seam.
 */
export function heroStrip(strip: recorder.Strip = recorder.STRIP, foot: recorder.Foot = recorder.FOOT, spec: recorder.Plate = recorder.PLATE): string {
  const at         = (x: number) => recorder.tide(x, strip)
  const run        = recorder.spacing(strip)
  const crosses    = recorder.passesAt(strip)
  const reference  = crosses[0]!
  const held       = recorder.holdAt(reference, strip, foot)

  // Every riding mark is drawn at the first pass and carried to its own by the loop, each one
  // started a step further along, which is what lets a single pair of keyframes serve them all.
  const started = (index: number) => `animation-delay: ${svg.fmt(-LOOP * index / strip.passes)}s`

  // A tread runs from its pass to the next, and one opens off the left edge so the foot is whole.
  const treads = svg.range(-1, strip.passes - 1, 1).map(index => {
    const x = strip.offset + index * run
    return svg.el('g', {
      class : 'tr-hold',
      style : `${started(index)}; transform-origin: ${svg.fmt(x)}px ${svg.fmt(foot.base)}px`
    }, [
      svg.el('rect', { class: of('step-wash'), height: svg.fmt(held), width: svg.fmt(run), x: svg.fmt(x), y: svg.fmt(foot.base - held) }),
      svg.el('path', { class: of('step-edge'), d: `M${svg.fmt(x)} ${svg.fmt(foot.base - held)} H${svg.fmt(x + run)}` }),
      svg.el('path', { class: of('riser'), d: `M${svg.fmt(x)} ${svg.fmt(foot.base - held)} V${svg.fmt(foot.base)}` })
    ])
  })

  // A pin stands on the water rather than a stroke's width above it, so no gap opens beneath it.
  const readings = crosses.map((x, index) => svg.el('g', { class: 'tr-ride', style: started(index) }, [
    svg.el('path', { class: of('gap'), d: `M${svg.fmt(x)} ${svg.fmt(at(reference))} V${svg.fmt(at(reference) - recorder.gapAt(index, strip) + 5)}` }),
    svg.el('circle', { class: of('ring'), cx: svg.fmt(x), cy: svg.fmt(at(reference) - recorder.gapAt(index, strip)), r: 5 })
  ]))

  return recorder.plate('A tide gauge\u2019s record rolling beneath satellite passes that hold '
                      + 'their places, each reading riding the water and the foot holding the '
                      + 'level that pass read', [
    ...recorder.rails(crosses, spec),
    ...treads,
    svg.el('path', { class: of('rail'), d: `M0 ${svg.fmt(foot.base)} H${svg.fmt(spec.width)}` }),
    svg.el('g', { class: 'tr-tape' }, [
      svg.el('path', { class: of('trace'), d: svg.trail(svg.range(0, 2 * strip.span, 3).map(x => [x, at(x)] as svg.Point)) })
    ]),
    svg.el('path', { class: of('pass'), d: crosses.map(x => `M${svg.fmt(x)} ${svg.fmt(spec.inset)} V${svg.fmt(spec.height - spec.inset)}`).join(' ') }),
    ...readings
  ], spec)
}

/**
 * The strip's motion, sampled off the wave itself so nothing restates its
 * shape. The tape rolls by exactly one tile, which meets itself. Every reading
 * and every held level shares one pair of keyframes, each started a step
 * further along the loop, because the passes stand an even distance apart.
 */
export function stripMotion(strip: recorder.Strip = recorder.STRIP, foot: recorder.Foot = recorder.FOOT): string {
  const first = recorder.passesAt(strip)[0]!
  // The browser reads between one keyframe and the next in a straight line, so the wave is
  // sampled by its own turns rather than by the clock. Too few stops and a reading walks a
  // zigzag while the trace under it draws a curve, which reads at once as the two coming apart.
  const steps  = svg.range(0, 100, 100 / (strip.waves * SAMPLES))
  const along  = (step: number) => first + step / 100 * strip.span
  const frames = (name: string, at: (step: number) => string) =>
    `@keyframes tr-${name} { ${steps.map(step => `${step}% { transform: ${at(step)}; }`).join(' ')} }`

  return [
    `@keyframes tr-roll { to { transform: translateX(-${svg.fmt(strip.span)}px); } }`,
    frames('ride', step => `translateY(${svg.fmt(recorder.tide(along(step), strip) - recorder.tide(first, strip))}px)`),
    frames('hold', step => `scaleY(${svg.fmt(recorder.holdAt(along(step), strip, foot) / recorder.holdAt(first, strip, foot))})`),
    '@media (prefers-reduced-motion: no-preference) {',
    ...(['tape', 'ride', 'hold'] as const).map(name =>
      `.tr-${name} { animation: tr-${name === 'tape' ? 'roll' : name} ${LOOP}s linear infinite; }`),
    '.tr-tape { will-change: transform; }',
    '}'
  ].join('\n')
}
