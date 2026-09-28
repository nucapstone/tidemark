import { type PropType, type VNode, computed, defineComponent, h, mergeProps, ref } from 'vue'

import * as calendar            from '../../lib/shared/calendar.ts'
import { SCHEDULE }             from '../../lib/shared/schedule-schemas.ts'
import * as timetable           from '../../lib/shared/timetable.ts'
import { Grip }                 from '../grip.ts'

const DATE = new Intl.DateTimeFormat('en-US', {
  day      : 'numeric',
  month    : 'short',
  timeZone : 'UTC',
  year     : 'numeric'
})
const MONTH = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: timetable.ZONE, year: 'numeric' })
/**
 * The days the calendar shows at a time, which the strip's window spans.
 */
const SHOWN = SCHEDULE.calendar.weeks * 7
/**
 * The days from the record's first look to its last, which the strip spans.
 */
const TOTAL = (timetable.RECORD[1] - timetable.RECORD[0]) / calendar.DAY
/**
 * Each new year the record runs into, beside how far along the strip it
 * opens.
 */
const YEARS = Array.from(
  { length: new Date(timetable.RECORD[1]).getUTCFullYear() - new Date(timetable.RECORD[0]).getUTCFullYear() },
  (_, after) => new Date(timetable.RECORD[0]).getUTCFullYear() + after + 1
).map(year => ({ at: calendar.along(Date.UTC(year, 0, 1)), year }))

/**
 * The dates the window spans once it opens `day` days after the record's
 * first look, as a screen reader says them.
 */
function spanned(day: number): string {
  const opens = timetable.RECORD[0] + day * calendar.DAY
  return `${DATE.format(opens)} to ${DATE.format(opens + (SHOWN - 1) * calendar.DAY)}`
}

/**
 * A share of the strip as the left edge a mark stands at.
 */
const leftAt = (share: number): string => `${(share * 100).toFixed(3)}%`

/**
 * A ring for looks the record lacks, which takes the calendar to the first of
 * them when pressed, and never starts a drag of the window beneath it.
 */
function ring(ringed: calendar.Ringed, reach: (look: timetable.Look) => void): VNode {
  const count = ringed.looks.length
  const said  = ringed.looks.map(look => timetable.lookSaid(look)).join(' ')
  return h('button', {
    'aria-label'    : `${said} Show it in the calendar.`,
    'class'         : 'tm-record-ring',
    'onClick'       : () => { reach(ringed.looks[0]!) },
    'onPointerdown' : (event: PointerEvent) => { event.stopPropagation() },
    'style'         : { left: leftAt(ringed.at) },
    'type'          : 'button'
  }, count > 1 ? [h('span', { class: 'tm-record-count' }, String(count))] : [])
}

/**
 * A tick for every look the record holds, each where it falls along the
 * strip, drawn on a plate stretched to the strip's size.
 */
function ticks(looks: readonly timetable.Look[]): VNode {
  const drawn = looks.filter(look => look.seen).map(look => `M${calendar.along(look.time).toFixed(5)} 0V1`)
  return h('svg', {
    'aria-hidden'         : 'true',
    'class'               : 'tm-record-ticks',
    'preserveAspectRatio' : 'none',
    'viewBox'             : '0 0 1 1'
  }, [h('path', { d: drawn.join('') })])
}

/**
 * The whole record as one strip beneath the calendar, a tick for every look
 * the record holds and a dashed ring for every look it lacks, with a window
 * over the weeks the calendar shows, which a reader drags, presses the strip
 * to move, or steps a week at a time with the keys. Pressing a ring takes the
 * calendar to the look it stands for, written back as `reach`, and a moved
 * window is written back as `update:from`.
 */
export const RecordStrip = defineComponent({
  emits : ['reach', 'update:from'],
  name  : 'RecordStrip',
  props : {
    from  : { required: true, type: Number },
    looks : { required: true, type: Array as PropType<readonly timetable.Look[]> }
  },

  setup(props, { emit }) {
    const track = ref<HTMLElement>()
    const days  = computed({
      get : () => (props.from - timetable.RECORD[0]) / calendar.DAY,
      set : day => { emit('update:from', timetable.RECORD[0] + day * calendar.DAY) }
    })
    const pointed = (event: PointerEvent): number => {
      const box = track.value!.getBoundingClientRect()
      return (event.clientX - box.left) / (box.width || 1) * TOTAL - SHOWN / 2
    }
    const grip = new Grip(days, {
      fromPointer : pointed,
      label       : 'The weeks the calendar shows, along the whole record',
      max         : TOTAL - SHOWN + 7,
      min         : -7,
      step        : 7,
      valueText   : spanned
    })
    return () => h('div', { class: 'tm-record' }, [
      h('div', mergeProps(grip.track, { class: 'tm-record-track', ref: track }), [
        ticks(props.looks),
        ...YEARS.map(year => h('span', { class: 'tm-record-year', style: { left: leftAt(year.at) } }, [
          h('span', { class: 'tm-caps' }, String(year.year))
        ])),
        h('div', mergeProps(grip.slider, {
          class : ['tm-record-window', { 'tm-record-sweep': grip.sweeping.value }],
          style : { left: leftAt(days.value / TOTAL), width: leftAt(SHOWN / TOTAL) }
        })),
        ...calendar.ringed(props.looks).map(ringed => ring(ringed, look => { emit('reach', look) }))
      ]),
      h('div', { 'aria-hidden': 'true', 'class': 'tm-caps tm-record-ends' }, [
        h('span', {}, MONTH.format(timetable.RECORD[0])),
        h('span', {}, MONTH.format(timetable.RECORD[1]))
      ])
    ])
  }
})
