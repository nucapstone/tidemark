import type { Drawing } from '../../../../classroom/presentations/2.0/cues/clock.ts'
import { CLOSING_CUE } from '../../../../classroom/presentations/2.0/cues/closing.ts'
import { OPENING_CUE } from '../../../../classroom/presentations/2.0/cues/opening.ts'
import { OUTLINE } from '../../../../classroom/presentations/2.0/talk/outline.ts'
import { TURNS } from '../../../../classroom/presentations/2.0/transitions/turns.ts'
import * as loop from '../../../../classroom/presentations/beats/loop.ts'
import { RECORDING } from '../../../lib/shared/talk/recording/recorded.ts'
import type { Stop } from '../../../lib/shared/talk/recording/recording.ts'
import { localTime } from './stops.ts'
import type { Layer, Outgoing } from './layers.ts'
import { STILL_UNDER_CHANGE, changeHeld, closingOver, firstBeatAt, outgoing, readyNext } from './layers.ts'

/** A drawing laid over the slide, and how far into it the playhead stands, in milliseconds. */
interface Cue {
  readonly at: number
  readonly closing: boolean
  readonly draw: () => Drawing
}

/** How the reader sees a beat: playing, reached by a step, or shown whole. */
interface Seen {
  readonly playing: boolean
  readonly stepped: boolean
  readonly whole: boolean
}

/**
 * The frames, at 60 a second, that each change is held back after the
 * recording reaches the incoming slide, in the order of `TURNS`. A fraction of
 * a frame covers a slide that starts between two frames.
 */
export const HELD_FRAMES = [0, 0, 0, 0, 0, 0, 1, 1.4, 2, 2, 2, 0]

/**
 * Milliseconds into the change into `slide`, its held frames taken off, `ms`
 * after the recording reaches the slide.
 */
function changeAt(ms: number, slide: number): number {
  return ms - ((HELD_FRAMES[slide - 1] ?? 0) * 1000) / 60
}

/**
 * The cue drawn over `layer` at `seconds` into the recording: the transition
 * into its slide, the talk's opening, or, once `atEnd`, its closing.
 */
function cueOver(atEnd: boolean, before: Outgoing, layer: Layer, seconds: number, slide: number): Cue | undefined {
  const ms = (seconds - RECORDING.slides[slide]![0]!) * 1000
  const turn = TURNS[slide - 1]?.[1]
  const change = changeAt(ms, slide)
  if (turn !== undefined && change < turn && changeHeld(slide)) {
    return { at: Math.max(0, change), closing: false, draw: () => before.into(layer) }
  }
  if (slide === 0 && ms < OPENING_CUE.duration) {
    return { at: ms, closing: false, draw: () => OPENING_CUE.draw(layer.scene.svg) }
  }
  if (!atEnd) return undefined
  const end = (RECORDING.voices?.[slide]?.[1] ?? RECORDING.duration) + (OUTLINE[slide]!.rest ?? 0)
  const at = Math.max(0, Math.min(CLOSING_CUE.duration, (seconds - end) * 1000))
  return { at, closing: true, draw: () => closingOver(layer.layer.parentElement!, layer) }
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
 * Draws the slide on the stage at its beat, leaving one in `STILL_UNDER_CHANGE`
 * as it stands while its clock has not moved under its change.
 */
function drawnSlide() {
  // The beat a step showed whole, which plays from its start off the recording's clock.
  let again = 0
  // The time a slide in `STILL_UNDER_CHANGE` was last drawn at under its change.
  let stood: number | undefined
  return {
    draw(layer: Layer, now: number, seconds: number, seen: Seen, { beat, slide }: Stop): void {
      const { playing, stepped, whole } = seen
      if (stepped || beat !== again) again = stepped ? beat : 0
      const still = whole || layer.scene.landed || !STILL_UNDER_CHANGE.has(slide) ? undefined : now
      if (still === undefined || still !== stood) {
        if (!whole && beat === again) {
          const opens = beat === 0 ? firstBeatAt(slide) : RECORDING.slides[slide]![beat]!
          layer.clocked.play(beat, (seconds - opens) * 1000, now)
        } else showBeat(beat, layer, now, playing, whole)
      }
      stood = still
    },
    enter(): void {
      again = 0
      stood = undefined
    },
    restyle(): void {
      stood = undefined
    }
  }
}

/** The drawing a cue lays over the slide, kept from one frame to the next. */
function overlaid() {
  let drawing: Drawing | undefined
  let closing = false
  const clear = (): void => {
    drawing?.dispose()
    drawing = undefined
    closing = false
  }
  return {
    clear,
    show(atEnd: boolean, cue: Cue | undefined): void {
      if (closing !== atEnd || !cue) clear()
      if (!cue) return
      closing ||= cue.closing
      drawing ??= cue.draw()
      drawing.frame(cue.at)
    }
  }
}

/**
 * Owns one slide and, only during a transition, its temporary drawing, with
 * the slide before held ready wherever a transition into this one can follow.
 * Each end cue and each transition can be entered from either direction.
 */
export function stage(host: HTMLElement) {
  let current: Layer | undefined
  const before = outgoing(host)
  const over = overlaid()
  const shown = drawnSlide()
  return {
    dispose() {
      over.clear()
      before.drop()
      before.forget()
      current?.dispose()
    },

    place(stop: Stop, seconds: number, stepped: boolean, playing: boolean) {
      const { beat, slide } = stop
      if (current?.index !== slide) {
        over.clear()
        current = before.enter(slide, current)
        shown.enter()
      }
      readyNext(slide)
      const now = localTime(stop, stepped ? undefined : seconds, firstBeatAt(slide)) * 1000
      const ms = (seconds - RECORDING.slides[slide]![0]!) * 1000
      const whole = seenWhole(ms, playing, stepped)
      // A slide whose change cannot be drawn stands landed.
      current.scene.landed = !changeHeld(slide) || changeAt(ms, slide) >= (TURNS[slide - 1]?.[1] ?? 0)
      shown.draw(current, now, seconds, { playing, stepped, whole }, stop)
      if (whole) {
        over.clear()
        // At a slide's first moment, a press of Play draws the transition into it.
        before.ready(slide, !playing && !loop.paused() && beat === 0)
        return
      }
      const atEnd = slide === OUTLINE.length - 1 && now >= OUTLINE[slide]!.recording.total * 1000
      over.show(atEnd, cueOver(atEnd, before, current, seconds, slide))
      before.drop()
      if (playing) before.early(slide + 1, seconds)
    },

    restyle() {
      shown.restyle()
      over.clear()
      before.drop()
      before.forget()
    }
  }
}
