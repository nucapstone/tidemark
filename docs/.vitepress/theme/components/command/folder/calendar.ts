import type { PropType, Ref, VNode } from 'vue'
import { computed, defineComponent, h, nextTick, onMounted, ref, withDirectives } from 'vue'

import * as dates from '../../../../lib/shared/dates.ts'
import { vFit }    from '../../../controls/fitting.ts'

/**
 * What the calendar is given, as `CommandCalendar` declares it.
 */
interface Given {
  count   : number
  label   : string
  late    : boolean
  pinned  : string | null
  span    : readonly string[]
  taskDay : string
  value   : string
}

/**
 * What the calendar tells the panel, the day a reader picks and the one they
 * point at, which is nothing once they point away.
 */
interface Told {
  pick  : (day: string) => void
  point : (day: string | null) => void
}


/**
 * The months a reader looks through and the day they have reached, which is
 * the one day that takes the keyboard's focus.
 */
class Days {
  readonly focused = ref<string | null>(null)
  readonly given   : Given
  readonly grid    = ref<HTMLElement>()
  readonly home    : Ref<dates.Month>
  readonly told    : Told

  readonly months = computed(() =>
    dates.shown(dates.dayIn(this.home.value, 1), this.given.count, this.given.late))

  /**
   * The day that takes the keyboard's focus, the one last reached or picked
   * where it is in view, and otherwise the first day of the day's own month.
   */
  readonly aim = computed(() => [this.focused.value, this.given.value]
    .find(day => day && dates.holds(this.months.value, day))
    ?? dates.dayIn(this.months.value[this.given.late ? this.months.value.length - 1 : 0]!, 1))

  constructor(given: Given, told: Told) {
    const opening = given.value || given.pinned || new Date().toISOString().slice(0, 10)
    this.given = given
    this.told  = told
    this.home  = ref<dates.Month>({
      month : Number(opening.slice(5, 7)) - 1,
      year  : Number(opening.slice(0, 4))
    })
  }

  /**
   * Moves the keyboard's focus to `day` once the page has drawn it.
   */
  async focus(day: string): Promise<void> {
    await nextTick()
    this.grid.value?.querySelector<HTMLElement>(`[data-day="${day}"]`)?.focus()
  }

  /**
   * Moves a day to either side or a week up or down on an arrow key, turning
   * the months over by one where the day it reaches is out of view.
   */
  keyed(event: KeyboardEvent): void {
    const day  = (event.target as HTMLElement).dataset.day
    const next = day ? dates.moved(day, event.key) : null
    if (!day || !next) return
    event.preventDefault()
    if (!dates.holds(this.months.value, next)) this.shift(next < day ? -1 : 1)
    void this.focus(next)
  }

  /**
   * Tells the panel the day a reader points at, and keeps the last one they
   * reached as the one the keyboard returns to.
   */
  point(day: string | null): void {
    this.focused.value = day ?? this.focused.value
    this.told.point(day)
  }

  /**
   * Turns the months over by `by`, back where it is negative.
   */
  shift(by: number): void {
    this.home.value = dates.shifted(this.home.value, by)
  }
}

/**
 * One day of a month, its number in a circle, filled where it is the day picked
 * and ringed where it is the day the task sets, on the band where the span
 * holds it.
 */
const day = (days: Days, cell: dates.Cell): VNode => h('button', {
  'aria-current'   : cell.day === days.given.value ? 'date' : undefined,
  'aria-label'     : [
    dates.said(cell.day),
    cell.in ? 'in the fetch' : '',
    cell.day === days.given.pinned ? days.given.taskDay : ''
  ].filter(Boolean).join(', '),
  'class'          : ['tm-command-calendar-day', {
    'tm-command-calendar-from' : cell.from,
    'tm-command-calendar-in'   : cell.in,
    'tm-command-calendar-task' : cell.day === days.given.pinned,
    'tm-command-calendar-to'   : cell.to
  }],
  'data-day'       : cell.day,
  'onClick'        : () => days.told.pick(cell.day),
  'onFocus'        : () => days.point(cell.day),
  'onPointerenter' : () => days.point(cell.day),
  'tabindex'       : cell.day === days.aim.value ? 0 : -1,
  'type'           : 'button'
}, [h('span', {}, Number(cell.day.slice(8)))])

/**
 * The row beneath the months, which sets out the span in words and, where the
 * task sets another day than the one picked, offers that day.
 */
const legend = (days: Days): VNode => h('div', { class: 'tm-command-calendar-legend' }, [
  withDirectives(
    h('span', { class: 'tm-caps tm-command-calendar-span' }),
    [[vFit, { readings: spanned(days.given.span) }]]
  ),
  days.given.pinned && days.given.pinned !== days.given.value ? h('button', {
    'aria-label' : `Use ${days.given.taskDay}, ${dates.said(days.given.pinned)}`,
    'class'      : 'tm-caps tm-command-calendar-use',
    'onClick'    : () => days.told.pick(days.given.pinned!),
    'type'       : 'button'
  }, [h('i', { 'aria-hidden': 'true', 'class': 'tm-command-calendar-ring' }), 'use the task’s day']) : null
])

/**
 * One month, its title, the days of the week, and six weeks of days.
 */
const month = (days: Days, shown: dates.Month): VNode => h('div', { class: 'tm-command-calendar-month' }, [
  h('strong', { class: 'tm-command-calendar-title' }, dates.titled(shown)),
  h('div', { 'aria-hidden': 'true', 'class': 'tm-command-calendar-weekdays' },
    dates.WEEKDAYS.map(one => h('span', {}, one))),
  h('div', { class: 'tm-command-calendar-days' }, dates.cells(shown, days.given.span).map(cell =>
    cell ? day(days, cell) : h('span', { 'aria-hidden': 'true', 'class': 'tm-command-calendar-blank' })))
])

/**
 * A move through the months, a year or a month back or on.
 */
const nav = (days: Days, label: string, glyph: string, by: number): VNode => h('button', {
  'aria-label' : label,
  'class'      : 'tm-command-calendar-nav',
  'onClick'    : () => days.shift(by),
  'type'       : 'button'
}, glyph)

/**
 * The span of the fetch in words, from its first day to its last beside how
 * many days it holds, then the count alone where the longer form does not fit.
 */
function spanned(span: readonly string[]): string[] {
  const [start, end] = span.toSorted()
  if (start === undefined || end === undefined) return []
  const count = (Date.parse(end) - Date.parse(start)) / dates.DAY + 1
  const held  = `${count.toLocaleString('en-US')} ${count === 1 ? 'day' : 'days'}`
  return [`${dates.said(start)} to ${dates.said(end)}, ${held}`, held]
}

/**
 * A calendar a reader picks one day of a span from, `count` months side by side
 * with the day's own month on the span's inside, the span's days on one band
 * running through them, and the day the task sets ringed, with a shortcut to it
 * wherever it differs from the day picked.
 */
export const CommandCalendar = defineComponent({
  name: 'CommandCalendar',

  props: {
    count   : { required: true, type: Number },
    label   : { required: true, type: String },
    late    : { required: true, type: Boolean },
    pinned  : { default: null, type: String as PropType<string | null> },
    span    : { required: true, type: Array as PropType<readonly string[]> },
    taskDay : { required: true, type: String },
    value   : { required: true, type: String }
  },

  emits: {
    pick  : (picked: string) => typeof picked === 'string',
    point : (pointed: string | null) => pointed === null || typeof pointed === 'string'
  },

  setup(props, { emit }) {
    const days = new Days(props, {
      pick  : picked => emit('pick', picked),
      point : pointed => emit('point', pointed)
    })
    onMounted(() => days.focus(days.aim.value))
    return (): VNode => h('div', { 'aria-label': props.label, 'class': 'tm-command-calendar', 'role': 'dialog' }, [
      h('div', {
        class          : 'tm-command-calendar-months',
        onKeydown      : (event: KeyboardEvent) => days.keyed(event),
        onPointerleave : () => days.point(null),
        ref            : days.grid
      }, [
        h('span', { class: 'tm-command-calendar-navs tm-command-calendar-back' }, [
          nav(days, 'Previous year', '«', -12),
          nav(days, 'Previous month', '‹', -1)
        ]),
        h('span', { class: 'tm-command-calendar-navs tm-command-calendar-on' }, [
          nav(days, 'Next month', '›', 1),
          nav(days, 'Next year', '»', 12)
        ]),
        ...days.months.value.map(shown => month(days, shown))
      ]),
      legend(days)
    ])
  }
})
