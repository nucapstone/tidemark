import { promiseTimeout, transition } from '@vueuse/core'
import { ref }                        from 'vue'

import { WIDGETS } from '../../../../lib/shared/identity/schemas.ts'

/**
 * The pen that draws one series' line on the full chart and lifts it off,
 * where a newer move stops whatever move is still running on the same line.
 */
export class Pen {
  readonly drawn  = ref(1)
  readonly moving = ref(false)

  #run = 0

  /**
   * Lifts the whole line off at once.
   */
  clear(): void {
    this.stop()
    this.drawn.value = 0
  }

  /**
   * Draws the whole line on or lifts it off, starting `wait` milliseconds
   * from now, over the share of the pen's time that the part of the line
   * left to move takes. A reader who prefers reduced motion sees the line
   * land at once.
   *
   * Args:
   *   calm : Whether the reader prefers reduced motion.
   *   on   : Whether the pen draws the line on rather than lifting it off.
   *   wait : Milliseconds before the pen sets off.
   *   spec : How long the pen takes and the curve it moves along.
   */
  async move(calm: boolean, on: boolean, wait = 0, spec: typeof WIDGETS.series = WIDGETS.series): Promise<void> {
    this.stop()
    const run = this.#run
    const to  = on ? 1 : 0
    if (wait > 0 && !calm) await promiseTimeout(wait)
    if (run !== this.#run) return
    if (calm) {
      this.drawn.value = to
      return
    }
    this.moving.value = true
    await transition(this.drawn, this.drawn.value, to, {
      abort    : () => run !== this.#run,
      duration : Math.abs(to - this.drawn.value) * (on ? spec.draw : spec.lift),
      easing   : spec.curve
    })
    if (run === this.#run) this.moving.value = false
  }

  /**
   * Stops whatever move is running on the line, leaving the line where the
   * pen stood.
   */
  stop(): void {
    this.#run        += 1
    this.moving.value = false
  }
}
