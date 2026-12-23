import type { Drawing } from '../../../../classroom/presentations/2.0/cues/clock.ts'
import { CLOSING_CUE } from '../../../../classroom/presentations/2.0/cues/closing.ts'
import { OPENING_CUE } from '../../../../classroom/presentations/2.0/cues/opening.ts'
import { SLIDES } from '../../../../classroom/presentations/2.0/talk/slides.ts'
import { GAPS } from '../../../../classroom/presentations/2.0/transitions/transitions.ts'
import * as loop from '../../../../classroom/presentations/beats/loop.ts'
import { RECORDING } from '../../../lib/shared/talk/recorded.ts'
import type { Stop } from '../../../lib/shared/talk/recording.ts'
import { localTime } from './stops.ts'
import { type Layer, closingOver, firstBeatAt, handoff, layerIn } from './layers.ts'

/** A drawing laid over the slide, and how far into it the playhead stands, in milliseconds. */
interface Cue {
  readonly at: number
  readonly closing: boolean
  readonly draw: () => Drawing
}

/**
 * The frames, at 60 a second, by which the talk’s video starts each change
 * after the recording reaches the incoming slide, in the order of `GAPS`.
 */
export const HELD_FRAMES = [1, 1, 0, 0, 0, 0, 0, 2, 2, 2, 2, 0]

/**
 * Milliseconds into the change into `slide` as the video draws it, `ms` after
 * the recording reaches the slide.
 */
function changeAt(ms: number, slide: number): number {
  return ms - ((HELD_FRAMES[slide - 1] ?? 0) * 1000) / 60
}

/**
 * The cue drawn over `layer` at `seconds` into the recording: the transition
 * into its slide, the talk's opening, or, once `atEnd`, its closing.
 */
function cueOver(atEnd: boolean, host: HTMLElement, layer: Layer, seconds: number, slide: number): Cue | undefined {
  const ms = (seconds - RECORDING.slides[slide]![0]!) * 1000
  const gap = GAPS[slide - 1]
  const change = changeAt(ms, slide)
  if (gap && change < gap.duration) {
    return { at: Math.max(0, change), closing: false, draw: () => handoff(host, layer) }
  }
  if (slide === 0 && ms < OPENING_CUE.duration) {
    return { at: ms, closing: false, draw: () => OPENING_CUE.draw(layer.scene.svg) }
  }
  if (!atEnd) return undefined
  const end = (RECORDING.voices?.[slide]?.[1] ?? RECORDING.duration) + (SLIDES[slide]!.rest ?? 0)
  const at = Math.max(0, Math.min(CLOSING_CUE.duration, (seconds - end) * 1000))
  return { at, closing: true, draw: () => closingOver(host, layer) }
}

/**
 * Whether the reader sees the beat whole, not following the recording.
 */
function seenWhole(ms: number, playing: boolean, stepped: boolean): boolean {
  return stepped || loop.paused() || (!playing && ms === 0)
}

/**
 * Brings `layer` to `beat` at `now`, cutting to it where the reader sees it
 * `whole` or a clocked beat was still held.
 */
function showBeat(beat: number, layer: Layer, now: number, playing: boolean, whole: boolean): void {
  const held = layer.clocked.end()
  const scene = layer.scene
  if (beat === scene.beat && !held) scene.frame(now)
  else scene.go(beat, whole || held || !playing || scene.beat < 0, now)
}

/**
 * Owns one slide and, only during a transition, its temporary drawing.
 * Each end cue and each transition can be entered from either direction.
 */
export function stage(host: HTMLElement) {
  let current: Layer | undefined
  let overlay: Drawing | undefined
  let closing = false
  // The beat a step showed whole, which plays from its start off the recording's clock.
  let again = 0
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
        again = 0
      }
      const begins = firstBeatAt(slide)
      const now = localTime(stop, stepped ? undefined : seconds, begins) * 1000
      const ms = (seconds - RECORDING.slides[slide]![0]!) * 1000
      const whole = seenWhole(ms, playing, stepped)
      if (stepped || beat !== again) again = stepped ? beat : 0
      current.scene.landed = changeAt(ms, slide) >= (GAPS[slide - 1]?.duration ?? 0)
      if (!whole && beat === again) {
        const opens = beat === 0 ? begins : RECORDING.slides[slide]![beat]!
        current.clocked.play(beat, (seconds - opens) * 1000, now)
      } else showBeat(beat, current, now, playing, whole)
      if (whole) {
        clear()
        return
      }
      const atEnd = slide === SLIDES.length - 1 && now >= SLIDES[slide]!.recording.total * 1000
      if (closing !== atEnd) clear()
      const cue = cueOver(atEnd, host, current, seconds, slide)
      if (cue) {
        closing ||= cue.closing
        overlay ??= cue.draw()
        overlay.frame(cue.at)
      } else clear()
    }
  }
}
