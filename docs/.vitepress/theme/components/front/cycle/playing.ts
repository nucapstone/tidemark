import { type ShallowRef, shallowRef } from 'vue'

import { ticking }             from '../../../../lib/shared/drawing/frames.ts'
import { Cycle }               from '../../../../lib/shared/front/cycle/cycle.ts'
import { Frame, type Moment }  from '../../../../lib/shared/front/cycle/frame.ts'
import type { Layout }         from '../../../../lib/shared/front/cycle/layout.ts'
import { Live, type Standing } from '../../../../lib/shared/front/cycle/live.ts'
import type { Network }        from '../../../../lib/shared/front/cycle/network.ts'
import type { Named }          from '../../../../lib/shared/front/cycle/plate.ts'
import { SETTLING }            from '../../../../lib/shared/front/cycle/schemas.ts'
import type { Place }          from '../../../../lib/shared/schedule/schedule.ts'

/**
 * The network's cycle as the widget plays it, and the place a reader points at
 * or holds with the keyboard's focus. The clock starts at the cycle's close,
 * which carries off the rings the page drew settled, and runs on lap after lap
 * while the page lets it. A place pointed at or focused holds the clock, and
 * letting the place go starts the cycle again from its close wherever the page
 * lets it run, so the site's own pause, and not the focus, is what keeps it
 * still.
 */
export class Playing {
  readonly cycle   : ShallowRef<Cycle | undefined> = shallowRef()
  readonly focused : ShallowRef<boolean>           = shallowRef(false)
  readonly pointed : ShallowRef<Place | undefined> = shallowRef()

  readonly #clock = ticking(
    seconds => { this.cycle.value = this.cycle.value?.advanced(seconds) }, undefined, undefined, SETTLING.clock.fps
  )
  readonly #network : Network
  #running          = false

  constructor(network: Network) {
    this.#network = network
  }

  /**
   * What the widget shows now, the place pointed at or focused or the cycle as
   * it runs.
   */
  get moment(): Moment {
    return { cycle: this.cycle.value, focused: this.focused.value, pointed: this.pointed.value }
  }

  /**
   * What the widget draws now, the plate laid out as `layout` lays it.
   */
  framed(layout: Layout): Frame {
    return new Frame(this.#network, layout, this.moment)
  }

  /**
   * What the widget keeps on the page now, the plate laid out as `layout` lays it.
   */
  live(layout: Layout): Live {
    return new Live(this.framed(layout))
  }

  /**
   * What of the plate's drawing stands still while the clock runs, laid out as
   * `layout` lays it, under the place pointed at or focused, inside the ids
   * `names` gives the plate's drawing.
   */
  standing(layout: Layout, names: Named): Standing {
    const moment = { focused: this.focused.value, pointed: this.pointed.value }
    return new Live(new Frame(this.#network, layout, moment)).standing(names)
  }

  /**
   * Holds the place the keyboard's focus stands on, as pointing at it does, or
   * lets it go once the focus leaves the plate, where the focus is what holds
   * it.
   */
  readonly focus = (place?: Place): void => {
    if (place || this.focused.value) this.#hold(place, true)
  }

  /**
   * Points at a place, holding the clock, or lets the place pointed at go,
   * starting the cycle again from its close wherever the page lets it run.
   */
  readonly point = (place?: Place): void => {
    this.#hold(place, false)
  }

  /**
   * Runs the clock wherever no place is pointed at, from the cycle's close
   * where it has not run before and from where it stood otherwise.
   */
  readonly start = (): void => {
    this.#running = true
    if (!this.pointed.value) this.#play(this.cycle.value ?? Cycle.closing(this.#network))
  }

  /**
   * Holds the clock where it stands.
   */
  readonly stop = (): void => {
    this.#running = false
    this.#clock.stop()
  }

  #hold(place: Place | undefined, focused: boolean): void {
    if (place === this.pointed.value && focused === this.focused.value) return
    this.focused.value = Boolean(place) && focused
    this.pointed.value = place
    if (place) this.#clock.stop()
    else if (this.#running) this.#play(Cycle.closing(this.#network))
  }

  #play(cycle: Cycle): void {
    this.cycle.value = cycle
    this.#clock.start()
  }
}
