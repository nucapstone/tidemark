import { type Pausable, useRafFn } from '@vueuse/core'

import * as schemas             from '../drawing/schemas.ts'
import * as stripSchemas        from './strip/schemas.ts'
import { type Frame, sweeping } from './strip/strip.ts'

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
 * Runs `step` on each of the browser's frames with the seconds since the frame
 * before, or on at most `fps` frames a second where a rate is given. A stall,
 * such as a tab left in the background, counts as `stall` at most, so nothing a
 * drawing moves jumps when the tab returns. It says whether it is running, and
 * the first frame after a start counts no time, so a drawing stopped and
 * started again plays on from where it stood.
 */
export function ticking(
  step      : (seconds: number) => void,
  view?     : Window,
  { stall } : stripSchemas.Timing = stripSchemas.TIMING,
  fps?      : number
): { active: Pausable['isActive'], start: () => void, stop: () => void } {
  const frame = useRafFn(({ delta }) => {
    step(Math.min(stall, delta / 1000))
  }, { fpsLimit: fps, immediate: false, window: view })
  return { active: frame.isActive, start: frame.resume, stop: frame.pause }
}
