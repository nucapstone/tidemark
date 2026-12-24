/**
 * Marks on the transition veil use stage coordinates. The two slides and the
 * veil may be scaled together for playback in the page.
 */
import { cubicInOut } from '@tidemark/kit/drawing'

import { across, down } from '../../stage/svg.ts'
import { boxOf } from '../../transition/geometry.ts'
import { afterwards, take, type Reading } from '../../transition/take.ts'
import type { Moment, Take } from '../../transition/transition.ts'
import { fx, put } from '../slides/motion.ts'
import { TURNS } from './turns.ts'

export type { Moment } from '../../transition/transition.ts'

export const BLUE = 'var(--tm-toronto)'
export const INK = 'var(--tm-ink)'
/** How many ms ahead of the recording's clock some changes are drawn. */
export const LEAD = 10
export const PAPER = 'var(--tm-page)'

/**
 * All the movements run in milliseconds from the chapter boundary. Rewinding
 * across the last frame restores the veil the stage hid at the end.
 */
function gap(name: string, duration: number, cue: string, build: (parts: Reading) => Moment): Take {
  return take({
    cue,
    cueAt: 0,
    duration,
    name,
    build(parts) {
      const paint = build(parts)
      return (t, incoming, outgoing) => {
        parts.layer.style.display = ''
        paint(t * duration, incoming, outgoing)
      }
    }
  })
}

/**
 * Gives each slide a compositing layer of its own at every moment of a change,
 * so that moving or fading the slide draws none of it again, and takes the
 * layers back once the change has run. `next` and `last` name what moves in the
 * incoming slide and in the outgoing one.
 */
export function layered(
  { incoming, outgoing }: Pick<Reading, 'incoming' | 'outgoing'>,
  next: string,
  last: string = next
): () => void {
  const release = (): void => {
    incoming.style.willChange = ''
    outgoing.style.willChange = ''
  }
  return () => {
    afterwards(release)
    incoming.style.willChange = next
    outgoing.style.willChange = last
  }
}

/**
 * The eased share of a move between two times in milliseconds.
 */
export const move = (ms: number, start: number, stop: number): number => cubicInOut((ms - start) / (stop - start))

/**
 * The change `TURNS` lists at `index`, drawn by `build`.
 */
export function turn(index: number, build: (parts: Reading) => Moment): Take {
  const [name, duration, cue] = TURNS[index]!
  return gap(name, duration, cue, build)
}

/**
 * A slide can enter before its layer has a width. A missing shape can also
 * measure zero on a visible layer. Let the take use its ordinary fade then.
 * The horizontal and vertical rules on the page have only one dimension.
 */
export function bounds(part: Element, layer: Element) {
  const box = boxOf(part, layer)
  const { cx, cy, h, w } = box
  const drawn = part.localName === 'path' ? w > 0 || h > 0 : w > 0 && h > 0
  if (!drawn || !Number.isFinite(cx) || !Number.isFinite(cy)) {
    throw new Error('The transition has no measurable shape')
  }
  return box
}

/**
 * A dot on the veil, placed from scratch at each frame.
 */
export function dot(mark: SVGCircleElement, x: number, y: number, r: number): void {
  put(mark, 'cx', fx(x))
  put(mark, 'cy', fx(y))
  put(mark, 'r', r.toFixed(2))
}

/**
 * The point in the slide a camera turns about.
 */
export const origin = (x: number, y: number): string => `${across(x)} ${down(y)}`
