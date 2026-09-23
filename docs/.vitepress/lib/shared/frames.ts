import { useRafFn } from '@vueuse/core'

import * as schemas             from './schemas.ts'
import * as stripSchemas        from './strip-schemas.ts'
import { type Frame, sweeping } from './strip.ts'

/**
 * Drives the strip from the browser's own clock, handing each frame to `write`.
 * A stall, such as a tab left in the background, is carried as `stall` at most,
 * so the pulse never jumps across the plate when the tab returns.
 */
export function driving(
  view      : Window,
  write     : (frame: Frame) => void,
  sea       : stripSchemas.Sea    = stripSchemas.SEA,
  spec      : schemas.Plate       = schemas.PLATE,
  strip     : stripSchemas.Strip  = stripSchemas.STRIP,
  { stall } : stripSchemas.Timing = stripSchemas.TIMING
): { start: () => void, stop: () => void } {
  const draw  = sweeping(sea, spec, strip)
  let clock   = 0
  const frame = useRafFn(({ delta }) => {
    clock += Math.min(stall, delta / 1000)
    write(draw(clock))
  }, { immediate: false, window: view })

  return { start: frame.resume, stop: frame.pause }
}
