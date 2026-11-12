import { clamp } from '@tidemark/kit/drawing'
import {
  type PropType,
  type Ref,
  type SlotsType,
  type TransitionProps,
  type VNode,
  Transition,
  computed,
  defineComponent,
  ref,
  watch
} from 'vue'

import * as found        from '../../../lib/shared/findings/traces.ts'
import { declared }      from '../../../lib/shared/identity/declared.ts'
import { whole }         from './directives.ts'
import { HUES, flownOf } from './marks.tsx'
import type { Family }   from './page.ts'
import { spanStrip }     from './strip.tsx'

/**
 * A day's height and the gap between days, in pixels. Six weeks of seven
 * always stand, so a month of four weeks takes the room a month of six does
 * and the card holds its height as the months turn.
 */
const CELL  = 30
const GAP   = 2
const WEEKS = 6

/**
 * The track the weekday initials and the days share, seven columns
 * splitting the width given evenly.
 */
const TRACK = { gap: declared(`space-${GAP}`), gridTemplateColumns: 'repeat(7, minmax(0, 1fr))' }

/**
 * The classes of both months of a turn, set in one cell of the grid, the one
 * arriving from the side the reader turned toward and the one leaving toward
 * the other, so the two slide past each other along the site's settle.
 */
const SLIDE = 'motion-safe:transition duration-settle ease-glide col-start-1 row-start-1'

/**
 * Names the side a month slides in from or out to, ahead of the one shown or
 * behind it.
 */
const from = (ahead: boolean): string => `${ahead ? 'translate-x-28' : '-translate-x-28'} opacity-0`

/**
 * Finds the month a pass fell in, as its time's first seven characters.
 */
const monthOf = (time: string): string => time.slice(0, 7)

/**
 * Spans a month, `YYYY-MM`, from the instant it opens to the instant the next
 * one opens, in milliseconds.
 */
const spanOf = (month: string): readonly [number, number] => {
  const [year, mon] = month.split('-').map(Number) as [number, number]
  return [Date.UTC(year, mon - 1, 1), Date.UTC(year, mon, 1)]
}

/**
 * Names a month in full, as the calendar heads it.
 */
const monthNamed = (month: string): string =>
  new Date(spanOf(month)[0]).toLocaleString('en-US', { month: 'long', timeZone: 'UTC', year: 'numeric' })

/**
 * The place of a gauge's pass a month and its strip read and set, written
 * back to the page's pass as the pass's cycle and number.
 */
function useIndex(family: Family): { index: Ref<number>, passes: Ref<readonly found.Trace[]> } {
  const passes = computed(() => family.shown.value.passes)
  const index  = computed({
    get : () => passes.value.indexOf(family.trace.value),
    set : (value: number) => {
      const trace = passes.value[Math.round(clamp(value, 0, passes.value.length - 1))]
      if (trace) family.pass.value = found.keyOf(trace)
    }
  })
  return { index, passes }
}

/**
 * Draws one day: a quiet numeral where no pass came over the gauge, and a
 * day filled in Apricot, the site's pass calendar's hue, where one did,
 * which a press picks, the pass shown ringed in ink within its fill.
 */
function cellOf(
  day   : number,
  held  : { place: number, trace: found.Trace } | undefined,
  index : Ref<number>
): VNode {
  if (!held) {
    return (
      <span class='grid place-items-center font-numerals text-11 leading-16 text-quiet tabular-nums'
        style={{ height: `${CELL}px` }}>
        {day}
      </span>
    )
  }
  const on = held.place === index.value
  return (
    <button
      aria-label={found.passNamed(held.trace)}
      aria-pressed={on}
      class={[
        'grid cursor-pointer place-items-center rounded-4 bg-apricot-shown font-numerals text-11 leading-16 '
      + 'text-dark-sink tabular-nums outline-offset-2 focus-visible:focus-ring '
      + 'motion-safe:transition duration-hover',
        on ? 'font-700 inset-ring-3 inset-ring-ink' : 'font-500 inset-ring-ink hover:inset-ring-2'
      ]}
      data-day={found.dayOf(held.trace)}
      style={{ height: `${CELL}px` }}
      type='button'
      onClick={() => { index.value = held.place }}
    >
      {day}
    </button>
  )
}

/**
 * Draws the six weeks a month stands in, its days filled where a pass came.
 */
function weeksOf(
  month : string,
  byDay : ReadonlyMap<string, { place: number, trace: found.Trace }>,
  index : Ref<number>
): VNode {
  const [start, end] = spanOf(month)
  const days  = new Date(end - 1).getUTCDate()
  const lead  = new Date(start).getUTCDay()
  return (
    <div class={['grid', SLIDE]} key={month} style={TRACK}>
      {Array.from({ length: WEEKS * 7 }, (_, slot) => {
        const day = slot - lead + 1
        return day < 1 || day > days
          ? <span aria-hidden='true' style={{ height: `${CELL}px` }} />
          : cellOf(day, byDay.get(`${month}-${String(day).padStart(2, '0')}`), index)
      })}
    </div>
  )
}

/**
 * Draws a turn to the month before or after holding a pass, as the kit's
 * compact key, 24 px square.
 */
const turnOf = (by: -1 | 1, can: boolean, go: () => void): VNode => (
  <button
    aria-label={by < 0 ? 'The month before with a pass' : 'The month after with a pass'}
    class={
        'tm-button tm-button-compact grid size-24 place-items-center p-0 leading-16 '
      + 'disabled:pointer-events-none disabled:opacity-40'
    }
    disabled={!can}
    type='button'
    onClick={go}
  >
    <span aria-hidden='true'>{by < 0 ? '←' : '→'}</span>
  </button>
)

/**
 * Names the pass in the month's header: the hue of the way it flew, its
 * word, and its number and day, on one 16 px line.
 */
export function passWord(family: Family): VNode {
  const trace = family.trace.value
  return whole(
    <span class='flex min-w-0 items-center gap-6 caps leading-16 tabular-nums' data-pass=''>
      <span aria-hidden='true' class={['size-8 shrink-0 rounded-pill', HUES[flownOf(trace)].spot]} />
      {whole(<span class='raised-text-ink/72'>Pass</span>)}
      {whole(<span class='truncate text-ink'>{`${trace.pass} · ${trace.time.slice(5, 10)}`}</span>)}
    </span>
  )
}

/**
 * Writes the month's header, `width` wide: the month's name, sliding in
 * with `slide` as the month turns, the `aside` slot, and the two `turns`.
 */
const headOf = (
  width  : number,
  viewed : string,
  slide  : TransitionProps,
  aside  : VNode[] | undefined,
  turns  : readonly [VNode, VNode]
): VNode => (
  <div class='flex h-24 items-center gap-8' style={{ width: `${width}px` }}>
    <div class='grid min-w-0 flex-1 overflow-hidden'>
      <Transition {...slide}>
        <span aria-live='polite' class={['font-title text-17 leading-24 whitespace-nowrap text-ink', SLIDE]}
          key={viewed}>
          {monthNamed(viewed)}
        </span>
      </Transition>
    </div>
    <div class='flex min-w-0 shrink-0 items-center justify-end'>{aside}</div>
    <div class='flex shrink-0 gap-4'>{turns}</div>
  </div>
)

/**
 * Writes the weekday initials over the month's columns, `width` wide.
 */
const weekdaysOf = (width: number): VNode => (
  <div aria-hidden='true' class='grid' style={{ ...TRACK, width: `${width}px` }}>
    {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map(initial => (
      <span class='text-center caps leading-16 text-quiet'>{initial}</span>
    ))}
  </div>
)

/**
 * A compact month of a gauge's passes, `width` wide. The month's name, the
 * `aside` slot, and the turns to the month before and after holding a pass
 * stand on one row over the weekday initials and six weeks of days, each
 * day a pass came filled whole in Apricot and the pass shown ringed in ink,
 * with the strip of the whole span beneath. A turn slides the month and its
 * name together within one fixed cell.
 */
export const CompactMonth = defineComponent({
  name  : 'CompactMonth',
  props : {
    family : { required: true, type: Object as PropType<Family> },
    width  : { required: true, type: Number }
  },
  slots : Object as SlotsType<{ aside?: () => VNode[] }>,

  setup(props, { slots }) {
    const { index, passes } = useIndex(props.family)
    const months = computed(() => [...new Set(passes.value.map(trace => monthOf(trace.time)))])
    const byDay  = computed(
      () => new Map(passes.value.map((trace, place) => [found.dayOf(trace), { place, trace }]))
    )
    const viewed = ref(monthOf(passes.value[index.value]!.time))
    const went   = ref<-1 | 1>(1)
    const view   = (month: string | undefined): void => {
      if (!month || month === viewed.value) return
      went.value   = month > viewed.value ? 1 : -1
      viewed.value = month
    }
    watch(() => passes.value[index.value]!.time, time => { view(monthOf(time)) })
    return () => {
      const { width } = props
      const place = months.value.indexOf(viewed.value)
      const ahead = went.value > 0
      const slide = {
        enterActiveClass : SLIDE,
        enterFromClass   : from(ahead),
        leaveActiveClass : SLIDE,
        leaveToClass     : from(!ahead)
      }
      return (
        <div class='grid justify-items-center gap-6' data-month=''>
          {headOf(width, viewed.value, slide, slots.aside?.(), [
            turnOf(-1, place > 0, () => { view(months.value[place - 1]) }),
            turnOf(1, place < months.value.length - 1, () => { view(months.value[place + 1]) })
          ])}
          <div class='grid gap-4'>
            {weekdaysOf(width)}
            <div class='grid overflow-hidden'
              style={{ height: `${WEEKS * CELL + (WEEKS - 1) * GAP}px`, width: `${width}px` }}>
              <Transition {...slide}>{weeksOf(viewed.value, byDay.value, index)}</Transition>
            </div>
          </div>
          <div class='w-full'>
            {spanStrip(
              passes.value,
              index,
              width,
              spanOf(viewed.value),
              'Every pass at the gauge along the whole span; press to turn to its month'
            )}
          </div>
        </div>
      )
    }
  }
})
