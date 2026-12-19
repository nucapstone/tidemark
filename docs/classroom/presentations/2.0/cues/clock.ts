/**
 * The two clocks a cue can follow. The recording supplies its position and
 * its own sound, while the step-through starts a voice on a press and draws
 * the same frames until the cue ends or the viewer steps away.
 */
import { clamp } from '@tidemark/kit/drawing'

import * as loop    from '../../beats/loop.ts'
import type { Cue } from '../../deck/deck.ts'
import * as sound   from '../../sound/sound.ts'

/**
 * The drawing over a slide takes the milliseconds since the cue began.
 * Seeking back draws the same moment without playing another note.
 */
export interface Drawing {
  dispose : () => void
  frame   : (ms: number) => void
}

interface Timed extends Cue {
  draw     : (svg: SVGSVGElement) => Drawing
  duration : number
}

/**
 * The share of the interval from `a` to `b` that has passed at `ms`.
 */
export const share = (ms: number, a: number, b: number): number => clamp((ms - a) / (b - a))

/**
 * Pairs a drawing with its voice for the step-through. The closing holds
 * its last frame over the slide until the viewer steps back.
 */
export function timed(voice: string, duration: number, draw: Timed['draw'], closing = false): Timed {
  return {
    draw,
    duration,
    voice,

    play(svg, corner) {
      const drawing = draw(svg)
      const rings   = closing && corner.svg.parentNode?.querySelector<HTMLCanvasElement>('.tk-rings')
      const parts   = closing ? (rings ? [corner.svg, rings] : [corner.svg]) : []
      const opacity = parts.map(el => el.style.opacity)
      const stop    = new AbortController()
      const ctx     = sound.play(voice, stop.signal)
      const start   = performance.now() + (ctx ? 30 : 0)
      const running: loop.Framed = {
        frame(now) {
          const ms = loop.paused() ? duration : Math.max(0, now - start)
          drawing.frame(Math.min(ms, duration))
          for (const el of parts) el.style.opacity = String(1 - share(ms, 1200, 1900))
          if (ms >= duration) loop.drop(running)
        }
      }
      loop.add(running)
      running.frame(start)
      return () => {
        stop.abort()
        loop.drop(running)
        drawing.dispose()
        parts.forEach((el, k) => { el.style.opacity = opacity[k]! })
      }
    }
  }
}
