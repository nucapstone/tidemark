import type { Stop } from '../../../lib/shared/talk/recording/recording.ts'
import { drawings } from './drawings.ts'
import { speaker } from './speaker.ts'
import { stage } from './stage-drawing.ts'

/**
 * Tells whether a slide can be drawn now. It asks for a failed load again as
 * the talk reaches another slide, and calls `arrived` once an awaited load ends.
 */
function gate(arrived: () => void): (slide: number) => boolean {
  let awaited: number | undefined
  let reached: number | undefined
  return slide => {
    if (reached !== slide) {
      reached = slide
      drawings.retry(slide)
    }
    const pending = drawings.near(slide)
    if (pending) {
      if (awaited !== slide) void pending.finally(() => (awaited = undefined)).then(arrived)
      awaited = slide
      return false
    }
    return drawings.holds(slide)
  }
}

/**
 * The stage's drawing and the portrait in its corner. While a slide loads, or
 * after its load has failed, both stand as they were, and `arrived` is called
 * once a load ends, to place them where the player is by then. A failed load is
 * asked for again when the talk reaches another slide, and on `reconnect`.
 */
export function figure(arrived: () => void) {
  const drawable = gate(arrived)
  let showing: ReturnType<typeof stage> | undefined
  let portrait: ReturnType<typeof speaker> | undefined
  let sought = false
  return {
    dispose(): void {
      showing?.dispose()
      portrait?.dispose()
      // A slide that arrives after this finds no stage to draw on.
      showing = undefined
      portrait = undefined
    },

    mount(frame: HTMLElement): void {
      showing = stage(frame)
      portrait = speaker(frame)
    },

    place(stop: Stop, seconds: number, stepped: boolean, playing: boolean, audio?: HTMLAudioElement): void {
      if (showing && !drawable(stop.slide)) return
      if (sought) portrait?.reset()
      sought = false
      showing?.place(stop, seconds, stepped, playing)
      portrait?.place(stop.slide, seconds, playing, audio, stepped)
    },

    reconnect(): void {
      drawings.reconnect()
      arrived()
    },

    /** Lets go of what holds the old scheme's colors, ahead of the next `place`. */
    restyle(): void {
      showing?.restyle()
      portrait?.restyle()
    },

    seek(): void {
      sought = true
    }
  }
}
