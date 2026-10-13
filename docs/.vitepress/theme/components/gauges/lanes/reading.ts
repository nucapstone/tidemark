import { computed, shallowRef } from 'vue'

import type { Course }        from '../../../../lib/shared/gauges/lanes/course.ts'
import { type Held, PLAN }    from '../../../../lib/shared/gauges/lanes/plan.ts'
import type { Route }         from '../../../../lib/shared/gauges/lanes/route.ts'
import { Situation, askable } from '../../../../lib/shared/gauges/lanes/situation.ts'
import { Run }                from './run.ts'

/**
 * A held mark as one word, which two holds of the same mark share.
 */
const heldAs = (held?: Held): string => held ? 'lane' in held ? held.lane : `${held.seat} ${held.yes}` : ''

/**
 * What the fetch's lanes show at a moment and the moves that change it,
 * meaning what holds for the gauge and the route it takes, the mark a reader
 * holds and what it lights, and the dot's run down the route. The dot rests
 * at the route's end until the lanes are first seen, and plays each route an
 * answer taken sends the fetch down from the question that answer was taken
 * at.
 */
export class Reading {
  readonly held      = shallowRef<Held>()
  readonly run       = new Run()
  readonly situation = shallowRef(new Situation())
  /**
   * What the held mark lights, or nothing while no mark is held.
   */
  readonly lit       = computed(() => this.held.value && PLAN.lit(this.held.value, this.situation.value))
  readonly route     = computed(() => this.situation.value.route)

  #from = 'look'
  #laid : Route | undefined
  #seen = false

  /**
   * Holds a mark under the pointer or the focus, or lets it go.
   */
  readonly hold = (held?: Held): void => {
    if (heldAs(held) !== heldAs(this.held.value)) this.held.value = held
  }

  /**
   * Takes up a course measured for the route, playing it from the question an
   * answer was taken at where the route is new, keeping the dot's place where
   * the same route was measured again, and resting at its end where the lanes
   * have not been seen yet.
   */
  readonly laid = (course: Course): void => {
    const same = this.#laid === this.route.value
    this.#laid = this.route.value
    if (!this.#seen) this.run.rest(course)
    else if (same) this.run.relay(course)
    else this.run.lay(course, course.reaches(this.#from))
  }

  /**
   * Sets every answer back to the one an everyday rerun gives.
   */
  readonly reset = (): void => {
    this.#from           = 'look'
    this.situation.value = new Situation()
  }

  /**
   * Plays the route from its head once the lanes are first seen.
   */
  readonly see = (): void => {
    this.#seen = true
    this.run.play()
  }

  /**
   * Answers the question at `seat` the other way, where a reader may answer
   * it.
   */
  readonly take = (seat: string): void => {
    const step = this.route.value.stops.find(stop => stop.seat === seat)?.step
    if (!step || !askable(step)) return
    this.#from           = seat
    this.situation.value = this.situation.value.flipped(step)
  }
}
