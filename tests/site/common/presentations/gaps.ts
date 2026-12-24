import { vi } from 'vitest'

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
 * Draws the 2.0 transition from slide `gap` at a `share` of the way through, its
 * first moment unless one is named, then counts the points between two style
 * reads at which a node joins the page, beside whether the take drew its veil
 * rather than falling back to a fade.
 */
export function interrupted(gap: number, share: number = 0): [points: number, drawn: boolean] {
  const { paint, veil } = moving(gap)
  const append = Element.prototype.append
  const reads = vi.spyOn(globalThis, 'getComputedStyle')
  const joins = new Set<number>()
  reads.mockClear()
  vi.spyOn(Element.prototype, 'append').mockImplementation(function joining(this: Element, ...parts) {
    if (this.isConnected) joins.add(reads.mock.calls.length)
    append.apply(this, parts)
  })
  paint(share)
  joins.delete(0)
  joins.delete(reads.mock.calls.length)
  return [joins.size, veil.querySelectorAll('path').length > 1]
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
function stacked(gap: number): { frame: HTMLElement; incoming: HTMLElement; outgoing: HTMLElement } {
  staging()
  const frame = framed()
  const outgoing = layered('last', frame, gap - 1)
  return { frame, incoming: layered('first', frame, gap), outgoing }
}
