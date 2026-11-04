import { useSettled }                from '@tidemark/kit/motion'
import { computed, ref, shallowRef } from 'vue'

import * as calendar from '../../../../lib/shared/schedule/calendar.ts'
import * as schedule from '../../../../lib/shared/schedule/schedule.ts'

/**
 * What the calendar shows at a moment and the moves that change it, meaning
 * the place picked, the Sunday its window opens on and whether the window
 * glides there, the pass lit and the pass held lit, the look a ring on the
 * strip took the calendar to, the sentence the well reads in place of its
 * resting one, and the Sunday the window shows while it glides there.
 */
export class Reading {
  readonly arrived = shallowRef<schedule.Look>()
  readonly glides  = ref(false)
  readonly lit     = ref<number>()
  readonly pinned  = ref<number>()
  readonly station = ref(calendar.START.station)
  readonly told    = ref<string>()
  readonly place   = computed(() => schedule.placeOf(this.station.value))
  readonly from    = ref(calendar.homeOf(this.place.value))
  readonly said    = computed(() => this.told.value ?? calendar.resting(this.place.value))
  readonly shown   = useSettled(this.from, () => this.glides.value)

  /**
   * Whether the weeks the window shows hold a day before the first look due
   * or after the last, which fades.
   */
  readonly faded = computed(() =>
    calendar.windowAt(this.from.value).weeks.some(week => week.days.some(day => day.out)))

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
