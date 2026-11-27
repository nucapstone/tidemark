import { useRafFn } from '@vueuse/core'

import { RISE }              from '../../../lib/shared/front/plate/schemas.ts'
import { type Level, risen } from '../../../lib/shared/front/plate/tide.ts'

/**
 * One value on its way to `to`, with how quickly the spring pulls and how
 * much it is damped.
 */
interface Sprung {
  damping : number
  hertz   : number
  level   : Level
  to      : number
}

/**
 * The longest stretch of time one frame carries the springs on, in
 * milliseconds, and the longest step inside it, so a slow frame never throws
 * a spring past its mark.
 */
const FRAME = { longest: 1000 / 30, step: 4 } as const

/**
 * The springs one drawing is painted on, each under its own key.
 */
export class Springs {
  readonly #each = new Map<string, Sprung>()

  /**
   * Sends `key` toward `to`, starting it there where it is new.
   */
  aim(key: string, to: number, hertz: number, damping = 1): void {
    this.#each.set(key, { damping, hertz, level: this.#each.get(key)?.level ?? { a: 0, v: 0, y: to }, to })
  }

  /**
   * Where `key` stands, or `otherwise` where it has no spring.
   */
  at(key: string, otherwise = 0): number {
    return this.#each.get(key)?.level.y ?? otherwise
  }

  /**
   * Sets every spring of `keys`, or every one there is, at rest where it was
   * headed.
   */
  land(keys: Iterable<string> = this.#each.keys()): void {
    for (const key of keys) {
      const one = this.#each.get(key)
      if (one) one.level = { a: 0, v: 0, y: one.to }
    }
  }

  /**
   * Carries every spring `ms` on and says whether one still moves.
   */
  step(ms: number): boolean {
    const span  = Math.min(ms, FRAME.longest)
    const steps = Math.max(1, Math.ceil(span / FRAME.step))
    const each  = span / steps / 1000
    let moving = false
    for (const one of this.#each.values()) {
      for (let k = 0; k < steps && each > 0; k += 1) one.level = risen(one.level, one.to, each, { ...RISE, damping: one.damping, hertz: one.hertz })
      if (Math.abs(one.level.y - one.to) < 0.001 && Math.abs(one.level.v) < 0.004) one.level = { a: 0, v: 0, y: one.to }
      else moving = true
    }
    return moving
  }
}

/**
 * Springs run on the browser's frames while one moves, `paint` drawing each
 * frame and `steer` aiming again before it, every one landed at once where
 * `still` holds. `go` sets them off.
 */
export function useSprung(
  still : () => boolean,
  paint : (springs: Springs) => void,
  steer : (springs: Springs) => void = () => {}
): { go: () => void, springs: Springs } {
  const springs = new Springs()
  const frames  = useRafFn(({ delta }) => {
    steer(springs)
    if (!springs.step(delta)) frames.pause()
    paint(springs)
  }, { immediate: false })
  return {
    go: () => {
      if (!still()) {
        frames.resume()
        return
      }
      frames.pause()
      springs.land()
      paint(springs)
    },
    springs
  }
}
