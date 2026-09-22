import * as recorder                                   from './recorder.ts'
import * as schemas                                    from './schemas.ts'
import { type Frame, type Reading, frameAt, readings } from './strip.ts'

export interface View {
  cancelAnimationFrame  : (handle: number) => void
  requestAnimationFrame : (run: (now: number) => void) => number
}

/** The most seconds of a stall the clock carries into one frame. */
const STALL = 0.05

/**
 * Drives the strip from the browser's own clock, handing each frame to `write`.
 * The pulse's place on the frame before is carried across calls, since a
 * crossing is caught by comparing the two and nothing else records it.
 *
 * Args:
 *   view  : Where the animation frames come from.
 *   write : What to do with each frame.
 *   sea   : The water the strip draws.
 *   spec  : The plate it is drawn on.
 */
export function driving(
  view  : View,
  write : (frame: Frame) => void,
  sea   : schemas.Sea = schemas.SEA,
  spec  : schemas.Plate = schemas.PLATE
): { start: () => void, stop: () => void } {
  const held: Reading[] = readings(sea)
  let handle = 0
  let clock  = 0
  let stamp  = 0
  let was    = 0

  const turn = (now: number): void => {
    clock += stamp === 0 ? 0 : Math.min(STALL, (now - stamp) / 1000)
    stamp = now
    write(frameAt(held, clock, was, sea, spec))
    was = recorder.sweptTo(clock, sea)
    handle = view.requestAnimationFrame(turn)
  }

  return {
    start : () => { handle = view.requestAnimationFrame(turn) },
    stop  : () => view.cancelAnimationFrame(handle)
  }
}
