import { Slider, leftAt } from '@tidemark/kit/controls'
import { fixed }        from '@tidemark/kit/drawing'
import { tv }           from 'tailwind-variants/lite'
import { type PropType, type VNode, computed, defineComponent, ref } from 'vue'

import * as calendar from '../../../../lib/shared/schedule/calendar.ts'
import * as dates    from '../../../../lib/shared/common/dates.ts'
import { SCHEDULE }  from '../../../../lib/shared/schedule/schemas.ts'
import * as schedule from '../../../../lib/shared/schedule/schedule.ts'

const DATE = new Intl.DateTimeFormat('en-US', {
  day      : 'numeric',
  month    : 'short',
  timeZone : 'UTC',
  year     : 'numeric'
})
const MONTH = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: schedule.ZONE, year: 'numeric' })
/**
 * The days the calendar shows at a time, which the strip's window spans.
 */
const SHOWN = SCHEDULE.calendar.weeks * 7
/**
 * The days from the first look due to the last, which the strip spans.
 */
const TOTAL = (schedule.BOUNDS[1] - schedule.BOUNDS[0]) / dates.DAY
/**
 * Each new year the span runs into, beside how far along the strip it
 * opens.
 */
const YEARS = Array.from(
  { length: new Date(schedule.BOUNDS[1]).getUTCFullYear() - new Date(schedule.BOUNDS[0]).getUTCFullYear() },
  (_, after) => new Date(schedule.BOUNDS[0]).getUTCFullYear() + after + 1
).map(year => ({ at: calendar.along(Date.UTC(year, 0, 1)), year }))

/**
 * The parts of the strip. A tick stands for each look the fetched passes
 * hold over a rule along the strip's foot, and the year each new year opens
 * in hangs under a line where it opens. The window over the weeks the
 * calendar shows is bordered in the ink and washed faintly, gliding along
 * the strip where a press or a key sweeps it. A ring for looks the fetched
 * passes lack is dashed in Apricot, washed under the pointer or the focus,
 * reaching a little past its own edge, with the count it holds above it.
 */
const PARTS = tv({
  slots: {
    count  : 'absolute bottom-full left-1/2 -translate-x-1/2 -translate-y-1 font-numerals text-8.32/normal font-500 text-apricot-text',
    ends   : 'mt-3 flex h-14 justify-between caps text-quiet @max-480:invisible',
    named  : 'absolute top-full mt-3 -translate-x-1/2 caps text-quiet',
    span   : 'px-14 pt-2',
    tick   : 'pen-apricot-shown stroke-1 opacity-70 unscaled',
    ticks  : 'absolute top-18 left-0 h-8 w-full overflow-visible',
    track  : 'relative h-30 cursor-pointer after:absolute after:inset-x-0 after:top-26 after:border-t after:edge-ink/30',
    year   : 'absolute top-6 h-25 border-l border-rule',
    window : [
      'absolute top-2 h-28 cursor-grab rounded-3 border-1.25 border-ink wash-ink/6',
      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link'
    ],

    ring: [
      'absolute top-5 -ml-5.5 size-11 cursor-pointer rounded-pill border-1.5 border-dashed border-apricot-shown bg-raised',
      'before:absolute before:-inset-6 hover:raised-apricot-shown/30 focus-visible:raised-apricot-shown/30',
      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link',
      'motion-safe:transition-colors motion-safe:duration-hover'
    ]
  },

  variants: {
    sweeps: { true: { window: 'motion-safe:transition-all motion-safe:duration-settle' } }
  }
})()

/**
 * The dates the window spans once it opens `day` days after the first look
 * due, as a screen reader says them.
 */
function spanned(day: number): string {
  const opens = schedule.BOUNDS[0] + day * dates.DAY
  return `${DATE.format(opens)} to ${DATE.format(opens + (SHOWN - 1) * dates.DAY)}`
}

/**
 * A ring for looks the fetched passes lack, named first by the count it shows
 * where it holds more than one and then by each look, which takes the calendar
 * to the first of them when pressed, and never starts a drag of the window
 * beneath it.
 */
function ring(ringed: calendar.Ringed, reach: (look: schedule.Look) => void): VNode {
  const count = ringed.looks.length
  const said  = ringed.looks.map(look => schedule.lookSaid(look)).join(' ')
  return (
    <button
      aria-label={count > 1
        ? `${count} looks the fetched passes lack. ${said} Show the first in the calendar.`
        : `${said} Show it in the calendar.`}
      class={PARTS.ring()}
      data-ring=''
      onClick={() => { reach(ringed.looks[0]!) }}
      onPointerdown={(event: PointerEvent) => { event.stopPropagation() }}
      style={{ left: leftAt(ringed.at) }}
      type='button'
    >
      {count > 1 ? [<span class={PARTS.count()}>{String(count)}</span>] : []}
    </button>
  )
}

/**
 * A tick for every look the fetched passes hold, each where it falls along the
 * strip, drawn on a plate stretched to the strip's size.
 */
function ticks(looks: readonly schedule.Look[]): VNode {
  const drawn = looks.filter(look => look.seen).map(look => `M${fixed(calendar.along(look.time), 5)} 0V1`)
  return (
    <svg aria-hidden='true' class={PARTS.ticks()} preserveAspectRatio='none' viewBox='0 0 1 1'>
      <path class={PARTS.tick()} d={drawn.join('')} />
    </svg>
  )
}

/**
 * The whole span as one strip beneath the calendar, a tick for every look the
 * fetched passes hold and a dashed ring for every look they lack, with a window
 * over the weeks the calendar shows, which a reader drags, presses the strip
 * to move, or steps a week at a time with the keys. Pressing a ring takes the
 * calendar to the look it stands for, written back as `reach`, and a moved
 * window is written back as `update:from`.
 */
export const SpanStrip = defineComponent({
  emits : ['reach', 'update:from'],
  name  : 'SpanStrip',
  props : {
    from  : { required: true, type: Number },
    looks : { required: true, type: Array as PropType<readonly schedule.Look[]> }
  },

  setup(props, { emit }) {
    const track = ref<HTMLElement>()
    const days  = computed({
      get : () => (props.from - schedule.BOUNDS[0]) / dates.DAY,
      set : day => { emit('update:from', schedule.BOUNDS[0] + day * dates.DAY, slider.sweeping.value) }
    })
    const pointed = (event: PointerEvent): number => {
      const box = track.value!.getBoundingClientRect()
      return (event.clientX - box.left) / (box.width || 1) * TOTAL - SHOWN / 2
    }
    const slider = new Slider(days, {
      fromPointer : pointed,
      label       : 'The weeks the calendar shows, along the whole span',
      max         : TOTAL - SHOWN + 7,
      min         : -7,
      step        : 7,
      valueText   : spanned
    })
    return () => (
      <div {...slider.root} class={PARTS.span()}>
        <div {...slider.track} class={PARTS.track()} data-track='' ref={track}>
          {ticks(props.looks)}
          {YEARS.map(year => (
            <span class={PARTS.year()} style={{ left: leftAt(year.at) }}>
              <span class={PARTS.named()}>{String(year.year)}</span>
            </span>
          ))}
          <div
            {...slider.thumb}
            class={PARTS.window({ sweeps: slider.sweeping.value })}
            style={{ left: leftAt(days.value / TOTAL), width: leftAt(SHOWN / TOTAL) }}
          />
          {calendar.ringed(props.looks).map(ringed => ring(ringed, look => { emit('reach', look) }))}
        </div>
        <div aria-hidden='true' class={PARTS.ends()}>
          <span>{MONTH.format(schedule.BOUNDS[0])}</span>
          <span>{MONTH.format(schedule.BOUNDS[1])}</span>
        </div>
      </div>
    )
  }
})
