import type { Drawing } from '../../../../classroom/presentations/2.0/cues/clock.ts'
import { SLIDES }       from '../../../../classroom/presentations/2.0/talk/slides.ts'
import { GAPS }         from '../../../../classroom/presentations/2.0/transitions/transitions.ts'
import { Scene }        from '../../../../classroom/presentations/beats/scene.ts'
import { veilIn }       from '../../../../classroom/presentations/transition/transition.ts'

/**
 * A layer carries one slide. Unlike the standalone step-through, the page
 * sends each drawing its frame from the audio playhead, so even a backward
 * seek inside a beat draws the same moment as playing through it.
 */
export function layerIn(host: HTMLElement, index: number) {
  const { recording, slide } = SLIDES[index]!
  const layer = Object.assign(document.createElement('div'), { className: 'tk-layer' })
  host.append(layer)
  const elapsed = (seconds: number, beat: number): number => Math.max(0, seconds - recording.starts[beat]!)
  const folio   = index > 0 && index < SLIDES.length - 1 ? index + 1 : null
  const scene   = new Scene(layer, slide, { elapsed, folio })
  return {
    index, layer, scene,
    dispose() {
      scene.dispose()
      layer.remove()
    }
  }
}

export type Layer = ReturnType<typeof layerIn>

/**
 * Reconstructs both sides of an incoming transition even when the reader
 * jumped straight into it. The recording already contains the sound.
 */
export function handoff(host: HTMLElement, current: Layer): Drawing {
  const take     = GAPS[current.index - 1]!
  const previous = layerIn(host, current.index - 1)
  previous.layer.setAttribute('aria-hidden', 'true')
  previous.layer.style.zIndex = '1'
  current.layer.style.zIndex  = '2'
  previous.scene.go(previous.scene.last, true, SLIDES[previous.index]!.recording.total * 1000)
  const veil = veilIn(host)
  const draw = take.draw(veil)
  return {
    dispose() {
      draw(1, current.layer, previous.layer)
      current.layer.removeAttribute('style')
      previous.dispose()
      veil.remove()
    },

    frame(ms) {
      draw(ms / take.duration, current.layer, previous.layer)
    }
  }
}
