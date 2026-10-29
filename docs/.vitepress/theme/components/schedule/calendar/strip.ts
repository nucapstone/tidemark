import { Grip, leftAt } from '@tidemark/kit/controls'
import { type PropType, type VNode, computed, defineComponent, h, mergeProps, ref } from 'vue'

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
  return h('button', {
    'aria-label'    : count > 1
      ? `${count} looks the fetched passes lack. ${said} Show the first in the calendar.`
      : `${said} Show it in the calendar.`,
    'class'         : 'tm-span-ring',
    'onClick'       : () => { reach(ringed.looks[0]!) },
    'onPointerdown' : (event: PointerEvent) => { event.stopPropagation() },
    'style'         : { left: leftAt(ringed.at) },
    'type'          : 'button'
  }, count > 1 ? [h('span', { class: 'tm-span-count' }, String(count))] : [])
}

/**
 * A tick for every look the fetched passes hold, each where it falls along the
 * strip, drawn on a plate stretched to the strip's size.
 */
function ticks(looks: readonly schedule.Look[]): VNode {
  const drawn = looks.filter(look => look.seen).map(look => `M${calendar.along(look.time).toFixed(5)} 0V1`)
  return h('svg', {
    'aria-hidden'         : 'true',
    'class'               : 'tm-span-ticks',
    'preserveAspectRatio' : 'none',
    'viewBox'             : '0 0 1 1'
  }, [h('path', { d: drawn.join('') })])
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
      set : day => { emit('update:from', schedule.BOUNDS[0] + day * dates.DAY, grip.sweeping.value) }
    })
    const pointed = (event: PointerEvent): number => {
      const box = track.value!.getBoundingClientRect()
      return (event.clientX - box.left) / (box.width || 1) * TOTAL - SHOWN / 2
    }
    const grip = new Grip(days, {
      fromPointer : pointed,
      label       : 'The weeks the calendar shows, along the whole span',
      max         : TOTAL - SHOWN + 7,
      min         : -7,
      step        : 7,
      valueText   : spanned
    })
    return () => h('div', { class: 'tm-span' }, [
      h('div', mergeProps(grip.track, { class: 'tm-span-track', ref: track }), [
        ticks(props.looks),
        ...YEARS.map(year => h('span', { class: 'tm-span-year', style: { left: leftAt(year.at) } }, [
          h('span', { class: 'tm-caps' }, String(year.year))
        ])),
        h('div', mergeProps(grip.slider, {
          class : ['tm-span-window', { 'tm-span-sweep': grip.sweeping.value }],
          style : { left: leftAt(days.value / TOTAL), width: leftAt(SHOWN / TOTAL) }
        })),
        ...calendar.ringed(props.looks).map(ringed => ring(ringed, look => { emit('reach', look) }))
      ]),
      h('div', { 'aria-hidden': 'true', 'class': 'tm-caps tm-span-ends' }, [
        h('span', {}, MONTH.format(schedule.BOUNDS[0])),
        h('span', {}, MONTH.format(schedule.BOUNDS[1]))
      ])
    ])
  }
})
