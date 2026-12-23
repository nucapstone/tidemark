import type { Stop } from '../../../lib/shared/talk/recording/recording.ts'
import { drawings } from './drawings.ts'
import { speaker } from './speaker.ts'
import { stage } from './stage-drawing.ts'

/**
 * Asks again for the failed loads at and beside a slide, once `at` names another
 * slide than its last call or playing has started or stopped. Between `mount`
 * and `dispose`, a return of the page to view forgets that slide and calls
 * `arrived`, whose call to `at` asks again.
 */
function asking(arrived: () => void) {
  let reached: number | undefined
  let played: boolean | undefined
  const returned = (): void => {
    if (document.visibilityState !== 'visible') return
    reached = undefined
    arrived()
  }
  return {
    at(slide: number, playing: boolean): void {
      if (reached === slide && played === playing) return
      reached = slide
      played = playing
      drawings.retry(slide)
    },

    dispose(): void {
      document.removeEventListener('visibilitychange', returned)
    },

    mount(): void {
      document.addEventListener('visibilitychange', returned)
    }
  }
}

/**
 * The stage's drawing and the portrait in its corner. While a slide loads, or
 * after its load has failed, both stand as they were, and `arrived` is called
 * once a load ends, to place them where the player is by then. A failed load is
 * asked for again when the talk reaches another slide, when playing starts or
 * stops, when the page becomes visible again, and on `reconnect`.
 */
export function figure(arrived: () => void) {
  const again = asking(arrived)
  let showing: ReturnType<typeof stage> | undefined
  let portrait: ReturnType<typeof speaker> | undefined
  let awaited: number | undefined
  let sought = false
  return {
    dispose(): void {
      again.dispose()
      showing?.dispose()
      portrait?.dispose()
      // A slide that arrives after this finds no stage to draw on.
      showing = undefined
      portrait = undefined
    },

    mount(frame: HTMLElement): void {
      showing = stage(frame)
      portrait = speaker(frame)
      again.mount()
    },

    place(stop: Stop, seconds: number, stepped: boolean, playing: boolean, audio?: HTMLAudioElement): void {
      if (showing) again.at(stop.slide, playing)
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

    seek(): void {
      sought = true
    }
  }
}
