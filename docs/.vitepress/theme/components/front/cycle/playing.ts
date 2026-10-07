import { type ShallowRef, shallowRef } from 'vue'

import { Cycle }        from '../../../../lib/shared/front/cycle/cycle.ts'
import type { Moment }  from '../../../../lib/shared/front/cycle/frame.ts'
import type { Network } from '../../../../lib/shared/front/cycle/network.ts'
import { ticking }      from '../../../../lib/shared/front/frames.ts'
import type { Place }   from '../../../../lib/shared/schedule/schedule.ts'

/**
 * The network's cycle as the widget plays it, and the place a reader points
 * at. The clock starts at the cycle's close, which carries off the rings the
 * page drew settled, and runs on lap after lap while the page lets it. A
 * reader pointing at a place holds the clock, and letting the place go starts
 * the cycle again from its close.
 */
export class Playing {
  readonly cycle   : ShallowRef<Cycle | undefined> = shallowRef()
  readonly pointed : ShallowRef<Place | undefined> = shallowRef()

  readonly #clock = ticking(seconds => { this.cycle.value = this.cycle.value?.advanced(seconds) })
  readonly #network : Network
  #running          = false

  constructor(network: Network) {
    this.#network = network
  }

  /**
   * What the widget shows now, the place pointed at or the cycle as it runs.
   */
  get moment(): Moment {
    return { cycle: this.cycle.value, pointed: this.pointed.value }
  }

  /**
   * Points at a place, holding the clock, or lets the place pointed at go,
   * starting the cycle again from its close wherever the page lets it run.
   */
  readonly point = (place?: Place): void => {
    if (place === this.pointed.value) return
    this.pointed.value = place
    if (place) this.#clock.stop()
    else if (this.#running) this.#play(Cycle.closing(this.#network))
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

  #play(cycle: Cycle): void {
    this.cycle.value = cycle
    this.#clock.start()
  }
}
