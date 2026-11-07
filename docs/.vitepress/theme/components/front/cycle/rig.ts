import { of }                    from '../../../../lib/shared/drawing/paint.ts'
import type { Cycle }           from '../../../../lib/shared/front/cycle/cycle.ts'
import type { Crossing, Flared } from '../../../../lib/shared/front/cycle/sky.ts'

const NAMES = ['core', 'rig', 'spike', 'thread'] as const

/**
 * Stands one paused animation on `part`, which only a seek moves.
 */
const paused = (part: HTMLElement): Animation => {
  const running = part.animate(null, { duration: 1, fill: 'both' })
  running.pause()
  return running
}

/**
 * One flare on the page, the parts it moves and the animation of each, which the
 * map's clock seeks rather than the browser's, where its crossing stood last.
 */
export class Rig {
  readonly #animations : Record<keyof Flared, Animation>
  readonly #thread     : HTMLElement

  #at = 0
  #crossing?: Crossing

  constructor(element: HTMLElement) {
    const part = (mark: 'cycle-flare-core' | 'cycle-flare-spike' | 'cycle-flare-thread'): HTMLElement =>
      element.querySelector<HTMLElement>(`.${of(mark)}`)!
    this.#thread     = part('cycle-flare-thread')
    this.#animations = {
      core   : paused(part('cycle-flare-core')),
      rig    : paused(element),
      spike  : paused(part('cycle-flare-spike')),
      thread : paused(this.#thread)
    }
  }

  /**
   * Cancels each animation as the flare leaves the page.
   */
  cancel(): void {
    for (const running of Object.values(this.#animations)) running.cancel()
  }

  /**
   * Sets the thread's length and each animation's timing and frames from `crossing`.
   */
  fit(crossing: Crossing): void {
    const { duration, frames } = crossing
    this.#crossing = crossing
    this.#thread.style.width = `${crossing.thread}px`
    for (const name of NAMES) {
      const effect = this.#animations[name].effect as KeyframeEffect
      effect.updateTiming({ duration })
      effect.setKeyframes(frames[name])
    }
  }

  /**
   * Seeks each animation to where `cycle` puts the flare, touching none where it stands there already.
   */
  seek(cycle?: Cycle): void {
    const at = this.#crossing ? this.#crossing.moment(cycle) : 0
    if (at === this.#at) return
    this.#at = at
    this.#animations.core.currentTime   = at
    this.#animations.rig.currentTime    = at
    this.#animations.spike.currentTime  = at
    this.#animations.thread.currentTime = at
  }
}
