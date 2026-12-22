import { SLIDES } from '../../../../docs/classroom/presentations/2.0/talk/slides.ts'
import { GAPS } from '../../../../docs/classroom/presentations/2.0/transitions/transitions.ts'
import { veilIn } from '../../../../docs/classroom/presentations/transition/transition.ts'
import { framed, staged, staging } from './stage.ts'

/**
 * A layer on `frame` holding 2.0 slide `index` drawn at its first or last beat.
 */
function layered(beat: 'first' | 'last', frame: HTMLElement, index: number): HTMLElement {
  const scene = staged(SLIDES[index]!.slide, frame, index + 1)
  scene.go(beat === 'first' ? 0 : scene.last, true)
  return scene.svg.parentElement!
}

/**
 * The veil of the 2.0 transition from slide `gap`, with `paint` drawing it at
 * a share of the way through. A share of one hides the veil and draws nothing.
 */
export function moving(gap: number) {
  const { frame, incoming, outgoing } = stacked(gap)
  const veil = veilIn(frame)
  const draw = GAPS[gap - 1]!.draw(veil)
  return {
    incoming,
    outgoing,
    veil,

    paint(share: number) {
      draw(share, incoming, outgoing)
    }
  }
}

/**
 * A stage laid out for the 2.0 transition from slide `gap` into the next.
 */
export function stacked(gap: number): { frame: HTMLElement; incoming: HTMLElement; outgoing: HTMLElement } {
  staging()
  const frame = framed()
  const outgoing = layered('last', frame, gap - 1)
  return { frame, incoming: layered('first', frame, gap), outgoing }
}
