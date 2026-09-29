import { type SlotsType, type VNode, computed, defineComponent, h, ref, shallowRef } from 'vue'

import * as calendar       from '../../../../lib/shared/schedule/calendar.ts'
import * as dates          from '../../../../lib/shared/dates.ts'
import * as schedule       from '../../../../lib/shared/schedule/schedule.ts'
import { Menu }            from '../../../controls/menu.ts'
import { useSettled }      from '../../../motion.ts'
import { everyValue }      from '../../../controls/values.ts'
import { SpanStrip }       from './strip.ts'
import { SwathSpots }      from './spots.ts'
import { offered, toneOf } from '../places.ts'

/**
 * What the calendar shows at a moment and the moves that change it, meaning
 * the place picked, the Sunday its window opens on and whether the window
 * glides there, the pass lit and the pass held lit, the look a ring on the
 * strip took the calendar to, and the sentence the well reads in place of its
 * resting one.
 */
class Reading {
  readonly arrived = shallowRef<schedule.Look>()
  readonly glides  = ref(false)
  readonly lit     = ref<number>()
  readonly pinned  = ref<number>()
  readonly station = ref(calendar.START.station)
  readonly told    = ref<string>()
  readonly place   = computed(() => schedule.placeOf(this.station.value))
  readonly from    = ref(calendar.homeOf(this.place.value))

  /**
   * Lights the pass a reader points at on the axis, and tells what it gives
   * the gauge, unless a pass is held lit already.
   */
  readonly light = (pass?: number): void => {
    if (this.pinned.value !== undefined) return
    this.lit.value  = pass
    this.told.value = pass === undefined ? undefined : this.#said(pass)
  }

  /**
   * Lets a look go once the reader leaves it, unless a pass is held lit.
   */
  readonly lookOff = (): void => {
    if (this.pinned.value !== undefined) return
    this.lit.value  = undefined
    this.told.value = undefined
  }

  /**
   * Tells when a look came over the gauge or was due, and lights its pass.
   */
  readonly lookOn = (look: schedule.Look): void => {
    this.lit.value  = look.pass_number
    this.told.value = schedule.lookSaid(look)
  }

  /**
   * Picks a place, opening the window on its latest missing look and letting
   * every pass and every look go.
   */
  readonly pick = (key: string): void => {
    this.glides.value  = false
    this.station.value = key
    this.from.value    = calendar.homeOf(this.place.value)
    this.arrived.value = undefined
    this.pinned.value  = undefined
    this.lookOff()
  }

  /**
   * Holds a pass lit once pressed on the axis, or lets it go where it was the
   * one held.
   */
  readonly press = (pass: number): void => {
    this.pinned.value = this.pinned.value === pass ? undefined : pass
    this.lit.value    = this.pinned.value
    this.told.value   = this.pinned.value === undefined ? undefined : this.#said(this.pinned.value)
  }

  /**
   * Takes the calendar to a look the strip rings, marks it, and tells of it.
   */
  readonly reach = (look: schedule.Look): void => {
    this.glides.value  = true
    this.from.value    = calendar.middled(look)
    this.arrived.value = look
    this.lookOn(look)
  }

  /**
   * Moves the window to open on `from`, gliding there where the strip swept
   * it, on a press or a key, and following at once where a reader drags it.
   */
  readonly slide = (from: number, sweep: boolean): void => {
    this.glides.value = sweep
    this.from.value   = from
  }

  #said(pass: number): string {
    const place = this.place.value
    return calendar.passSaid(place, place.sides.find(side => side.pass_number === pass)!)
  }
}

/**
 * One day of the calendar, its date in its corner, the cycle's number on the
 * day a cycle opens, and a circle for each look that falls on it.
 */
function dayOf(day: calendar.Day, looks: readonly schedule.Look[], reading: Reading): VNode {
  const tinted = { 'tm-calendar-odd': day.odd, 'tm-calendar-out': day.out }
  return h('div', { class: ['tm-calendar-day', tinted] }, [
    h('span', { class: ['tm-calendar-date', { 'tm-calendar-named': day.named }] }, day.label),
    day.opens ? h('span', { class: 'tm-caps tm-calendar-opens' }, [
      'C',
      h('span', { class: 'tm-calendar-word' }, 'ycle '),
      String(day.cycle)
    ]) : null,
    ...looks.map((look, stacked) => lookOf(look, stacked, reading))
  ])
}

/**
 * One look as a circle carrying its pass's number, filled where the fetched
 * passes hold it and dashed where they lack it, which tells of itself under
 * the pointer, the focus, or a press.
 */
function lookOf(look: schedule.Look, stacked: number, reading: Reading): VNode {
  const hot = reading.lit.value === look.pass_number
  return h('button', {
    'aria-label'     : schedule.lookSaid(look),
    'class'          : ['tm-calendar-look', {
      'tm-calendar-arrived' : reading.arrived.value === look,
      'tm-calendar-hot'     : hot,
      'tm-calendar-missed'  : !look.seen
    }],
    'data-pass'      : look.pass_number,
    'key'            : look.time,
    'onBlur'         : reading.lookOff,
    'onClick'        : () => { reading.lookOn(look) },
    'onFocus'        : () => { reading.lookOn(look) },
    'onPointerenter' : () => { if (reading.pinned.value === undefined) reading.lookOn(look) },
    'onPointerleave' : reading.lookOff,
    'style'          : { '--tm-calendar-stacked': stacked },
    'type'           : 'button'
  }, String(look.pass_number))
}

/**
 * The year beside a week a new year opens in, and nothing beside any other.
 */
const turnOf = (week: calendar.Week): VNode =>
  h('span', { class: 'tm-caps tm-calendar-turn' }, week.turn ? String(week.turn) : '')

/**
 * The weeks the window shows, headed by the year and each weekday's initial,
 * with the year named again beside a week a new year opens in. While the
 * window glides, `shown` runs from where it stood to where it stands now, and
 * the weeks slide by the share of a week it has still to cover, with one more
 * week drawn beneath them to slide in.
 */
function weeksOf(reading: Reading, shown: number): VNode {
  const { count, slid, weeks } = calendar.windowAt(reading.from.value, shown)
  const byDay = calendar.byDay(reading.place.value.looks)
  const year  = new Date(weeks[0]!.days[0]!.date).getUTCFullYear()
  return h('div', { class: ['tm-calendar-grid', { 'tm-calendar-focus': reading.lit.value !== undefined }] }, [
    h('span', { class: 'tm-caps tm-calendar-year' }, String(year)),
    ...dates.WEEKDAYS.map(initial => h('span', { class: 'tm-caps tm-calendar-weekday' }, initial)),
    h('div', {
      class : ['tm-calendar-weeks', { 'tm-calendar-sliding': slid > 0 }],
      style : { '--tm-calendar-shown': count, '--tm-calendar-slid': slid }
    }, weeks.flatMap(week => [turnOf(week)].concat(week.days.map(day =>
      dayOf(day, byDay.get(day.key) ?? [], reading)))))
  ])
}

/**
 * The calendar of a gauge's looks, nine weeks at a time, over a strip of the
 * whole span and a well that tells of whatever a reader reaches for, above
 * the axis across the swath each pass near the gauge takes. A circle stands on
 * each day a pass came over the gauge, dashed where the fetched passes lack
 * the look that was due, and alternate cycles take a tint. The region's table
 * stands folded shut beneath the widget.
 */
export const Calendar = defineComponent({
  name  : 'Calendar',
  slots : Object as SlotsType<{ default?: () => VNode[] }>,

  setup(_, { slots }) {
    const groups  = offered(true)
    const reading = new Reading()
    const shown   = useSettled(reading.from, () => reading.glides.value)
    return () => {
      const place = reading.place.value
      const count = place.numbers.length
      const often = `${count} ${count === 1 ? 'look' : 'looks'} every 21 days`
      const said  = reading.told.value ?? calendar.resting(place)
      const faded = calendar.windowAt(reading.from.value).weeks.some(week => week.days.some(day => day.out))
      return h('div', { class: ['tm-calendar', toneOf(place)] }, [
        h('div', { class: 'tm-calendar-frame' }, [
          h('div', { class: 'tm-calendar-head' }, [
            h(Menu, {
              'groups'          : groups,
              'label'           : 'pick another gauge',
              'onUpdate:picked' : reading.pick,
              'picked'          : place.station
            }),
            h('span', { class: 'tm-caps tm-calendar-stat' }, often)
          ]),
          weeksOf(reading, shown.value),
          h('div', { class: 'tm-caps tm-calendar-note', style: { visibility: faded ? 'visible' : 'hidden' } },
            'Faded days fall before the first look due or after the last'),
          h(SpanStrip, {
            'from'          : reading.from.value,
            'looks'         : place.looks,
            'onReach'       : reading.reach,
            'onUpdate:from' : reading.slide
          }),
          h('div', { 'aria-live': 'polite', 'class': 'tm-card-well tm-calendar-well' }, said),
          h(SwathSpots, {
            lit     : reading.lit.value,
            onLight : reading.light,
            onPress : reading.press,
            pinned  : reading.pinned.value,
            sides   : place.sides
          })
        ]),
        everyValue(slots.default)
      ])
    }
  }
})
