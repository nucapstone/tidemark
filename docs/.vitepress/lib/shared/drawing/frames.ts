import { type Pausable, defaultWindow }                from '@vueuse/core'
import { onScopeDispose, shallowReadonly, shallowRef } from 'vue'

import * as stripSchemas        from '../front/strip/schemas.ts'
import { type Frame, sweeping } from '../front/strip/strip.ts'
import * as schemas             from './schemas.ts'

/**
 * Drives the strip from the browser's own clock through `ticking`, handing each
 * frame to `write`, so the pulse never jumps across the plate when a tab left in
 * the background returns.
 */
export function driving(
  view   : Window,
  write  : (frame: Frame) => void,
  sea    : stripSchemas.Sea    = stripSchemas.SEA,
  spec   : schemas.Plate       = schemas.PLATE,
  strip  : stripSchemas.Strip  = stripSchemas.STRIP,
  timing : stripSchemas.Timing = stripSchemas.TIMING
): { start: () => void, stop: () => void } {
  const draw = sweeping(sea, spec, strip)
  let clock  = 0
  return ticking(seconds => {
    clock += seconds
    write(draw(clock))
  }, view, timing)
}

/**
 * The share of the spacing a rate sets that a frame may come early by and still
 * count as the next, since a browser stamps each frame a little either side of
 * the display's beat, some to the whole millisecond.
 */
const EARLY = 1 / 8

/**
 * Runs `step` on each of the browser's frames with the seconds since the frame
 * before and the frame's own time, or on at most `fps` frames a second where a
 * rate is given, a frame up to `EARLY` of the spacing early counting as on
 * time, so the steps keep an even beat. A stall, such as a tab left in the
 * background, counts as `stall` at most, so nothing a drawing moves jumps when
 * the tab returns. It says whether it is running, and the first frame after a
 * start counts no time, so a drawing stopped and started again plays on from
 * where it stood. The one callback it hands the browser is made once, so a
 * frame allocates nothing of its own.
 */
export function ticking(
  step      : (seconds: number, now: number) => void,
  view      : Window | undefined = defaultWindow,
  { stall } : stripSchemas.Timing = stripSchemas.TIMING,
  fps?      : number
): { active: Pausable['isActive'], start: () => void, stop: () => void } {
  const active  = shallowRef(false)
  const spacing = fps ? 1000 / fps * (1 - EARLY) : 0
  let handle    = 0
  let last      = 0
  const frame   = (now: number): void => {
    if (!active.value) return
    handle = view!.requestAnimationFrame(frame)
    last ||= now
    const since = now - last
    if (since < spacing) return
    last = now
    step(Math.min(stall, since / 1000), now)
  }
  const stop = (): void => {
    active.value = false
    view?.cancelAnimationFrame(handle)
  }
  onScopeDispose(stop, true)
  return {
    active : shallowReadonly(active),
    stop   : stop,
    start  : () => {
      if (active.value || !view) return
      active.value = true
      last         = 0
      handle       = view.requestAnimationFrame(frame)
    }
  }
}
