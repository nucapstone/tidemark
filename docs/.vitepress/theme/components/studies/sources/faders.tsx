import { leftAt } from '@tidemark/kit/controls'
import { type Point, percent, trail } from '@tidemark/kit/drawing'
import type { VNode } from 'vue'

import { FOCUSES, type Focus } from '../../../../lib/shared/drawing/paint.ts'
import { MATH } from '../../../shared/drawn.tsx'
import { PLATE } from '../common/plate.tsx'
import type { Mixer } from './mixer.ts'
import { PASSES, SAMPLES, SHAPES, TONES, wedge } from './shapes.ts'
import { DIFFERENCE, TERM, formulaSpans, quantity, quantitySpans } from './terms.tsx'

const CHART = 200
const LABEL = 30
const KNOB  = 18

/** A fader's tab, its edge lit in the source's hue while the source is held. */
const TAB = '-mx-12 flex min-h-40 cursor-pointer items-center rounded-6 border-l-4 px-12 py-10 text-left font-text text-15/1.35 duration-hover focus-visible:focus-ring motion-safe:transition-colors'

const TAB_ROWS = [
  'row-start-1 @min-520:row-start-1',
  'row-start-3 @min-520:row-start-2',
  'row-start-5 @min-520:row-start-3',
  'row-start-7 @min-520:row-start-4'
] as const

const TRACK_ROWS = [
  'row-start-2 @min-520:row-start-1',
  'row-start-4 @min-520:row-start-2',
  'row-start-6 @min-520:row-start-3',
  'row-start-8 @min-520:row-start-4'
] as const

/** The height on the chart of a difference of `value`, flat at the middle. */
const yAt = (value: number): number => CHART / 2 - value / 1.6 * (CHART / 2 - 16)

/** The line a difference `value` draws pass by pass across `plot`. */
const pathOf = (value: (at: number) => number, plot: number): string =>
  trail(Array.from({ length: SAMPLES }, (_, at): Point => [at / (SAMPLES - 1) * plot, yAt(value(at))]))

/**
 * The chart of h_S − h_g across `across`: the flat line where the two agree, the
 * passes dashed, each raised source's share in its hue with its term at the
 * end, and their sum in ink.
 */
export const chartOf = ({ levels }: Mixer, across: number): VNode => {
  const plot  = across - LABEL - 8
  const share = (focus: Focus) => (at: number): number => SHAPES[focus][at]! * levels[focus]
  const total = pathOf(at => FOCUSES.reduce((sum, focus) => sum + share(focus)(at), 0), plot)
  return (
    <svg class='tr block' height={CHART} viewBox={`0 0 ${across} ${CHART}`} width={across}>
      <path class='pen-rule stroke-1' d={`M0 ${CHART / 2} H${plot}`} />
      {Array.from({ length: PASSES - 1 }, (_, at) => <path class='pen-rule stroke-1 dash-datum' d={`M${(at + 1) / PASSES * plot} 0 V${CHART}`} key={at} />)}
      {FOCUSES.filter(focus => levels[focus] >= 0.05).map(focus => (
        <g key={focus}>
          <path class={[TONES[focus].pen, 'stroke-1.5 opacity-70']} d={pathOf(share(focus), plot)} />
          {TERM[focus]
            ? <text class={[TONES[focus].fill, 'text-16']} dy='0.35em' style={MATH} x={plot + 8} y={yAt(share(focus)(SAMPLES - 1))}>{quantitySpans(TERM[focus], 16)}</text>
            : null}
        </g>
      ))}
      <path class='pen-ink stroke-2.5' d={total} style={{ strokeLinejoin: 'round' }} />
      <text class='fill-ink text-18' style={MATH} x={12} y={24}>{formulaSpans(DIFFERENCE, 18)}</text>
      <text class={PLATE.name()} text-anchor='end' x={plot - 4} y={CHART - 10}>Pass by pass</text>
    </svg>
  )
}

/**
 * The knob on a fader, the quantity its source enters, or a dot for
 * the source that enters none.
 */
const knobOf = ({ levels, sliders }: Mixer, focus: Focus): VNode => (
  <span
    {...sliders[focus].thumb}
    class={['absolute top-4 grid size-32 -translate-x-1/2 place-items-center rounded-pill border-2 bg-raised shadow-knob outline-none focus-visible:focus-ring', TONES[focus].disc]}
    style={{ left: leftAt(levels[focus]) }}
  >
    {TERM[focus]
      ? <span class={[TONES[focus].text, 'text-18/1']} style={MATH}>{quantity(TERM[focus])}</span>
      : <svg aria-hidden='true' class='size-10' viewBox='0 0 10 10'><circle class={TONES[focus].fill} cx={5} cy={5} r={4} /></svg>}
  </span>
)

/**
 * One fader's tab button, naming its source in the first column beside its
 * track on wide layouts and over it on narrow ones.
 */
export const tabOf = (mixer: Mixer, focus: Focus, name: string, at: number): VNode => {
  const on = mixer.tabs.selected(focus)
  return (
    <button
      {...mixer.tabs.trigger(focus)}
      class={[
        TAB,
        TAB_ROWS[at],
        at > 0 ? '@max-520:mt-10' : '',
        '@min-520:col-start-1',
        on ? ['font-600 text-ink', TONES[focus].disc, TONES[focus].veil] : 'border-l-transparent text-quiet hover:text-ink'
      ]}
      key={focus}
    >{name}</button>
  )
}

/**
 * One fader's slider track, drawn in the shape its source adds and lit as far
 * as the source is raised.
 */
export const faderOf = (mixer: Mixer, focus: Focus, across: number, at: number): VNode => {
  const width = Math.max(120, across - 40 - 2 * KNOB)
  const wedged = (pen: string, style?: Record<string, string>, under = false): VNode => (
    <svg aria-hidden='true' class={['block h-40 w-full', under ? '' : 'absolute inset-0']} preserveAspectRatio='none' style={style} viewBox={`0 0 ${width} 40`}>
      <path class={[TONES[focus].pen, pen]} d={wedge(SHAPES[focus], width, 40)} vector-effect='non-scaling-stroke' />
    </svg>
  )
  return (
    <div {...mixer.sliders[focus].root} class={[TRACK_ROWS[at], '@min-520:col-span-2 @min-520:col-start-2']} key={focus}>
      <div
        {...mixer.sliders[focus].track}
        class='relative mx-18 h-40 cursor-ew-resize'
      >
        {wedged('stroke-1.5 opacity-40', undefined, true)}
        {wedged('stroke-2.5', { clipPath: `inset(0 ${percent(1 - mixer.levels[focus])} 0 0)` })}
        {knobOf(mixer, focus)}
      </div>
    </div>
  )
}
