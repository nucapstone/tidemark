import type { Drawing }                 from '../../../../classroom/presentations/2.0/cues/clock.ts'
import { CLOSING_CUE }                  from '../../../../classroom/presentations/2.0/cues/closing.ts'
import { OPENING_CUE }                  from '../../../../classroom/presentations/2.0/cues/opening.ts'
import { SLIDES }                       from '../../../../classroom/presentations/2.0/talk/slides.ts'
import { GAPS }                         from '../../../../classroom/presentations/2.0/transitions/transitions.ts'
import * as loop                        from '../../../../classroom/presentations/beats/loop.ts'
import { RECORDING }                    from '../../../lib/shared/talk/recorded.ts'
import type { Stop }                    from '../../../lib/shared/talk/recording.ts'
import { localTime }                    from './stops.ts'
import { type Layer, handoff, layerIn } from './layers.ts'

/**
 * Owns one slide and, only during a transition, its temporary drawing.
 * Each end cue and each transition can be entered from either direction.
 */
export function stage(host: HTMLElement) {
  let current: Layer | undefined
  let overlay: Drawing | undefined
  let closing = false
  const clear = (): void => {
    overlay?.dispose()
    overlay = undefined
    closing = false
  }
  return {
    dispose() {
      clear()
      current?.dispose()
    },

    place(stop: Stop, seconds: number, stepped: boolean, playing: boolean) {
      const { beat, slide } = stop
      if (current?.index !== slide) {
        clear()
        current?.dispose()
        current = layerIn(host, slide)
      }
      const now   = localTime(stop, stepped ? undefined : seconds) * 1000
      const scene = current.scene
      if (beat === scene.beat) scene.frame(now)
      else scene.go(beat, !playing || scene.beat < 0, now)

      const ms = (seconds - RECORDING.slides[slide]![0]!) * 1000
      if (stepped || loop.paused() || (!playing && ms === 0)) {
        clear()
        return
      }
      const gap   = GAPS[slide - 1]
      const atEnd = slide === SLIDES.length - 1 && now >= SLIDES[slide]!.recording.total * 1000
      if (closing !== atEnd) clear()
      if (gap && ms < gap.duration) {
        overlay ??= handoff(host, current)
        overlay.frame(ms)
      } else if (slide === 0 && ms < OPENING_CUE.duration) {
        overlay ??= OPENING_CUE.draw(scene.svg)
        overlay.frame(ms)
      } else if (atEnd) {
        closing = true
        const end = (RECORDING.voices?.[slide]?.[1] ?? RECORDING.duration) + (SLIDES[slide]!.rest ?? 0)
        overlay ??= CLOSING_CUE.draw(scene.svg)
        overlay.frame(Math.max(0, Math.min(CLOSING_CUE.duration, (seconds - end) * 1000)))
      } else clear()
    }
  }
}
