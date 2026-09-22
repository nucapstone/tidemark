import { useRafFn } from '@vueuse/core'

import * as schemas             from './schemas.ts'
import { type Frame, sweeping } from './strip.ts'

/** The most seconds of a stall the clock carries into one frame. */
const STALL = 0.05

/**
 * Drives the strip from the browser's own clock, handing each frame to `write`.
 * A stall, such as a tab left in the background, is carried as `STALL` at most,
 * so the pulse never jumps across the plate when the tab returns.
 *
 * Args:
 *   view  : Where the animation frames come from.
 *   write : What to do with each frame.
 *   sea   : The water the strip draws.
 *   spec  : The plate it is drawn on.
 */
export function driving(
  view  : Window,
  write : (frame: Frame) => void,
  sea   : schemas.Sea = schemas.SEA,
  spec  : schemas.Plate = schemas.PLATE
): { start: () => void, stop: () => void } {
  const draw  = sweeping(sea, spec)
  let clock   = 0
  const frame = useRafFn(({ delta }) => {
    clock += Math.min(STALL, delta / 1000)
    write(draw(clock))
  }, { immediate: false, window: view })

  return { start: frame.resume, stop: frame.pause }
}
