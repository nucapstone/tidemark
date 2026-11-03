import { flag }       from '@tidemark/kit/drawing'
import { tv }         from 'tailwind-variants/lite'
import type { VNode } from 'vue'

import * as calendar    from '../../../../lib/shared/schedule/calendar.ts'
import * as dates       from '../../../../lib/shared/common/dates.ts'
import * as schedule    from '../../../../lib/shared/schedule/schedule.ts'
import type { Reading } from './reading.ts'

/**
 * The parts of the calendar's weeks, set under the year and each weekday's
 * initial on a grid that narrows with the calendar, the weeks
 * clipped to those the window shows while they slide by the share of a week
 * it has still to glide. A day takes the paper's tint, a stronger one on
 * alternate cycles, and fades outside the span of looks due. A look stands
 * as a circle on its day, filled in Apricot where the fetched passes hold it
 * and dashed where they lack it, ringed while its pass is lit, ringing out
 * three times as a ring on the strip takes the calendar to it, and fading
 * while another pass is lit. A look sharing its day stands a little up and
 * along from the one before it.
 */
const PARTS = tv({
  slots: {
    date  : 'absolute top-3 left-5 font-numerals text-9.92 leading-12',
    grid  : 'grid grid-cols-week gap-calendar-gap px-14 pb-10 @max-480:grid-cols-weekly @max-480:gap-calendar-gap-narrow @max-480:px-8',
    opens : 'tm-caps absolute top-4 right-4 text-8.96 leading-10 tracking-0.06 text-quiet',
    turn  : 'tm-caps pt-4 text-9.6 leading-12 text-ink',
    word  : '@max-480:hidden',
    year  : 'tm-caps self-end pb-5 text-9.6 leading-12 text-ink',

    day  : 'relative grid h-calendar-day items-end justify-items-center rounded-4 pb-3 @max-480:h-calendar-day-narrow',
    look : [
      'relative col-start-1 row-start-1 size-24 cursor-help rounded-pill font-numerals text-9.92 font-500',
      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link',
      'motion-safe:transition motion-safe:duration-hover @max-480:size-20 @max-480:text-8'
    ],
    weekday : 'tm-caps pb-4 text-center text-quiet',
    weeks   : [
      'col-span-full grid h-weeks grid-cols-subgrid gap-calendar-gap *:translate-y-slid',
      '@max-480:h-weeks-narrow @max-480:gap-calendar-gap-narrow @max-480:*:translate-y-slid-narrow'
    ]
  },

  variants: {
    arrived : { true: { look: 'motion-safe:after:absolute motion-safe:after:-inset-2 motion-safe:after:animate-look-rings motion-safe:after:rounded-pill motion-safe:after:border-1.5 motion-safe:after:border-apricot-shown' } },
    dim     : { true: { look: 'opacity-22' } },
    hot     : { true: { look: 'shadow-looked' } },
    named   : { false: { date: 'text-quiet' }, true: { date: 'font-500 text-ink' } },
    sliding : { true: { weeks: 'overflow-hidden' } },
    stacked : { true: { look: 'translate-x-7 -translate-y-5' } },

    seen: {
      false : { look: 'border-1.5 border-dashed border-apricot-shown bg-transparent leading-21 text-apricot-text @max-480:leading-17' },
      true  : { look: 'bg-apricot-shown leading-24 text-dark-sink @max-480:leading-20' }
    },

    tint: {
      cycle : { day: 'raised-page/70' },
      odd   : { day: 'raised-ink/5' },
      out   : { day: 'bg-transparent opacity-40' }
    }
  }
})

/**
 * One day of the calendar, its date in its corner, the cycle's number on the
 * day a cycle opens, and a circle for each look that falls on it.
 */
function dayOf(day: calendar.Day, looks: readonly schedule.Look[], reading: Reading): VNode {
  const parts = PARTS({ named: day.named, tint: day.out ? 'out' : day.odd ? 'odd' : 'cycle' })
  return (
    <div class={parts.day()} data-day={day.key} data-out={flag(day.out)}>
      <span class={parts.date()}>{day.label}</span>
      {day.opens ? <span class={parts.opens()}>C<span class={parts.word()}>{'ycle '}</span>{String(day.cycle)}</span> : null}
      {looks.map((look, stacked) => lookOf(look, stacked, reading))}
    </div>
  )
}

/**
 * One look as a circle carrying its pass's number, filled where the fetched
 * passes hold it and dashed where they lack it, which tells of itself under
 * the pointer, the focus, or a press.
 */
function lookOf(look: schedule.Look, stacked: number, reading: Reading): VNode {
  const lit     = reading.lit.value
  const hot     = lit === look.pass_number
  const arrived = reading.arrived.value === look
  const parts   = PARTS({ arrived, dim: lit !== undefined && !hot, hot, seen: look.seen, stacked: stacked > 0 })
  return (
    <button
      aria-label={schedule.lookSaid(look)}
      class={parts.look()}
      data-arrived={flag(arrived)}
      data-hot={flag(hot)}
      data-missed={flag(!look.seen)}
      data-pass={look.pass_number}
      key={look.time}
      onBlur={reading.lookOff}
      onClick={() => { reading.lookOn(look) }}
      onFocus={() => { reading.lookOn(look) }}
      onPointerenter={() => { if (reading.pinned.value === undefined) reading.lookOn(look) }}
      onPointerleave={reading.lookOff}
      type='button'
    >
      {String(look.pass_number)}
    </button>
  )
}

/**
 * The weeks the window shows, headed by the year and each weekday's initial,
 * with the year named again beside a week a new year opens in. While the
 * window glides, `shown` runs from where it stood to where it stands now, and
 * the weeks slide by the share of a week it has still to cover, with one more
 * week drawn beneath them to slide in.
 */
export function weeksOf(reading: Reading): VNode {
  const { count, slid, weeks } = calendar.windowAt(reading.from.value, reading.shown.value)
  const byDay = calendar.byDay(reading.place.value.looks)
  const year  = new Date(weeks[0]!.days[0]!.date).getUTCFullYear()
  const parts = PARTS({ sliding: slid > 0 })
  return (
    <div class={parts.grid()} data-focus={flag(reading.lit.value !== undefined)} data-weeks=''>
      <span class={parts.year()}>{String(year)}</span>
      {dates.WEEKDAYS.map(initial => <span class={parts.weekday()}>{initial}</span>)}
      <div class={parts.weeks()} data-sliding={flag(slid > 0)} style={{ '--tm-count': count, '--tm-slid': slid }}>
        {weeks.flatMap(week => [<span class={parts.turn()}>{week.turn ? String(week.turn) : ''}</span>].concat(
          week.days.map(day => dayOf(day, byDay.get(day.key) ?? [], reading))
        ))}
      </div>
    </div>
  )
}
