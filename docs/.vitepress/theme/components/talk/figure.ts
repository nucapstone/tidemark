import type { Stop } from '../../../lib/shared/talk/recording/recording.ts'
import { drawings } from './drawings.ts'
import { speaker } from './speaker.ts'
import { stage } from './stage-drawing.ts'

/**
 * The stage's drawing and the portrait in its corner. While a slide loads, or
 * after its load has failed, both stand as they were, and `arrived` is called
 * once a load ends, to place them where the player is by then. A failed load is
 * asked for again when the talk reaches another slide, and on `reconnect`.
 */
export function figure(arrived: () => void) {
  let showing: ReturnType<typeof stage> | undefined
  let portrait: ReturnType<typeof speaker> | undefined
  let awaited: number | undefined
  let reached: number | undefined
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
      if (showing && reached !== stop.slide) {
        reached = stop.slide
        drawings.retry(stop.slide)
      }
      const pending = showing && drawings.near(stop.slide)
      if (pending) {
        if (awaited !== stop.slide) void pending.finally(() => (awaited = undefined)).then(arrived)
        awaited = stop.slide
        return
      }
      if (showing && !drawings.holds(stop.slide)) return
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
