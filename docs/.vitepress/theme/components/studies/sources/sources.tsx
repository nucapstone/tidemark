import { Stack, leftAt } from '@tidemark/kit/controls'
import { type Point, percent, trail } from '@tidemark/kit/drawing'
import { type VNode, defineComponent } from 'vue'

import { FOCUSES, type Focus } from '../../../../lib/shared/drawing/paint.ts'
import { LOOK, MATH, useColumn } from '../../../shared/drawn.tsx'
import { PLATE, SKETCHED } from '../common/plate.tsx'
import { Mixer } from './mixer.ts'
import { PASSES, SAMPLES, SHAPES, TONES, wedge } from './shapes.ts'
import { type Row, useTable } from './table.ts'
import { DIFFERENCE, Equation, MOVES, TERM, formulaSpans, quantity, quantitySpans } from './terms.tsx'

const CHART = 200
const LABEL = 30
const KNOB  = 18
const SAID  = 'm-0 font-text text-16/1.6 text-pretty text-ink [&_a]:text-link'

/** A fader's tab, its edge lit in the source's hue while the source is held. */
const TAB = '-mx-12 flex min-h-40 cursor-pointer items-center rounded-6 border-l-4 px-12 py-10 text-left font-text text-15/1.35 duration-hover focus-visible:focus-ring motion-safe:transition-colors'

/**
 * One line of the card beneath, the table's column head in the first of the
 * three columns the faders' tabs stand in and its words in the two beside.
 */
const line = (label: string, said: VNode): VNode => (
  <div class='grid gap-6 @min-520:grid-cols-3 @min-520:items-baseline @min-520:gap-x-20'>
    <span class='caps text-quiet'>{label}</span>
    <div class='@min-520:col-span-2'>{said}</div>
  </div>
)

/**
 * What the page's table says of one source, under the table's own column
 * heads, the lit equation leading the words.
 */
const card = (row: Row, columns: { handles: string, shows: string, studies: string }): VNode => (
  <div class='grid gap-18' key={row.focus}>
    {line('', <div class='text-18 [&>p]:justify-start'><Equation lit={MOVES[row.focus]} /></div>)}
    {line(columns.shows, <p class={SAID} innerHTML={row.shows} />)}
    {line(columns.handles, <p class={SAID} innerHTML={row.handles} />)}
    {line(columns.studies, <p class='m-0 flex flex-wrap items-center gap-x-10 gap-y-6 font-text text-14/1.5' innerHTML={row.studies} />)}
  </div>
)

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
const chartOf = ({ levels }: Mixer, across: number): VNode => {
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
const knobOf = ({ grips, levels }: Mixer, focus: Focus): VNode => (
  <span
    {...grips[focus].slider}
    class={['absolute top-4 grid size-32 -translate-x-1/2 place-items-center rounded-pill border-2 bg-raised shadow-knob outline-none focus-visible:focus-ring', TONES[focus].disc]}
    style={{ left: leftAt(levels[focus]) }}
  >
    {TERM[focus]
      ? <span class={[TONES[focus].text, 'text-18/1']} style={MATH}>{quantity(TERM[focus])}</span>
      : <svg aria-hidden='true' class='size-10' viewBox='0 0 10 10'><circle class={TONES[focus].fill} cx={5} cy={5} r={4} /></svg>}
  </span>
)

/**
 * One fader, `name` on its tab, its track drawn in the shape its source adds,
 * lit as far as the source is raised.
 */
const faderOf = (mixer: Mixer, focus: Focus, name: string, across: number): VNode => {
  const width = Math.max(120, across - 40 - 2 * KNOB)
  const on    = mixer.held.value === focus
  const wedged = (pen: string, style?: Record<string, string>, under = false): VNode => (
    <svg aria-hidden='true' class={['block h-40 w-full', under ? '' : 'absolute inset-0']} preserveAspectRatio='none' style={style} viewBox={`0 0 ${width} 40`}>
      <path class={[TONES[focus].pen, pen]} d={wedge(SHAPES[focus], width, 40)} vector-effect='non-scaling-stroke' />
    </svg>
  )
  return (
    <div class='grid gap-6 @min-520:grid-cols-3 @min-520:items-center @min-520:gap-x-20' key={focus}>
      <button
        aria-pressed={on}
        class={[TAB, on ? ['font-600 text-ink', TONES[focus].disc, TONES[focus].veil] : 'border-l-transparent text-quiet hover:text-ink']}
        onClick={() => { mixer.held.value = focus }}
        type='button'
      >{name}</button>
      <div
        {...mixer.grips[focus].track}
        class='relative mx-18 h-40 cursor-ew-resize @min-520:col-span-2'
        ref={(element: unknown) => { if (element) mixer.tracks.set(focus, element as HTMLElement) }}
      >
        {wedged('stroke-1.5 opacity-40', undefined, true)}
        {wedged('stroke-2.5', { clipPath: `inset(0 ${percent(1 - mixer.levels[focus])} 0 0)` })}
        {knobOf(mixer, focus)}
      </div>
    </div>
  )
}

/**
 * The four error sources as faders on one line, the difference h_S − h_g between
 * the satellite and the gauge, flat where they agree. Each fader's tab names
 * its source, its knob is the quantity the source enters, and its
 * track is drawn in the shape it adds, each raised source's share drawn
 * beneath the line in its hue. The card beneath sets the page's table for the
 * source held, layered so the card stays as tall as its longest.
 */
export const FourSources = defineComponent({
  name: 'FourSources',

  setup() {
    const { across, box } = useColumn()
    const table = useTable()
    const mixer = new Mixer()

    return (): VNode => (
      <figure class={PLATE.base()} ref={box}>
        <div class={PLATE.frame()}>
          {chartOf(mixer, across.value)}
          <div class='grid gap-16 border-t border-t-rule px-20 pt-16 pb-20'>
            {FOCUSES.map((focus, at) => faderOf(mixer, focus, table.value.rows[at]?.name ?? '', across.value))}
          </div>
          <div class='border-t border-t-rule px-20 pt-20 pb-24'>
            <Stack aria-live='polite' shown={mixer.held.value}>
              {{ default: () => table.value.rows.map(row => card(row, table.value.columns)) }}
            </Stack>
          </div>
        </div>
        <p class={LOOK.sketch()}>{SKETCHED}</p>
      </figure>
    )
  }
})
