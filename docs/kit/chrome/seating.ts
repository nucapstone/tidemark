import {
  type ComputePositionConfig,
  type Rect,
  type VirtualElement,
  computePosition,
  flip,
  limitShift,
  offset,
  shift
} from '@floating-ui/dom'

export interface Seat {
  above : boolean
  left  : number
  top   : number
}

/**
 * How far a card stands from the window's edge, and from the mark that opened
 * it.
 */
export interface Seating {
  edge : number
  gap  : number
}

/**
 * What Floating UI seats a panel by.
 */
export type Placing = Partial<ComputePositionConfig>

/**
 * A mark as Floating UI reads it, through the bounds it stands in.
 */
export type Standing = VirtualElement

export const SEATING: Seating = { edge: 12, gap: 8 }

/**
 * Builds the options Floating UI seats a panel by inside `room`: `gap` under
 * its mark, or over it where the room below runs out and the room above holds
 * it, and `edge` inside the window on both axes. A panel taller than the room
 * left is held against the mark and never let off the screen. The window only
 * ever moves a panel toward its mark, never away from it, so a panel whose
 * mark has scrolled out of the window leaves with it. A card builds them once
 * and reads `room` afresh on every seating.
 *
 * Args:
 *   room : The window, which flipping and holding the panel read as its bounds.
 */
export function seating(room: Rect, { edge, gap }: Seating = SEATING): Placing {
  const inside = { padding: edge, rootBoundary: room }
  return {
    middleware: [
      offset(gap),
      flip({ ...inside, crossAxis: false, fallbackStrategy: 'initialPlacement' }),
      shift({ ...inside, crossAxis: true, limiter: limitShift({ crossAxis: true, mainAxis: false }) })
    ],
    placement : 'bottom',
    strategy  : 'fixed'
  }
}

/**
 * Seats `panel` beside `mark` by the options `seating` builds.
 *
 * Args:
 *   mark    : Where the word or the pin sits in the window.
 *   panel   : The panel, which Floating UI measures.
 *   options : What `seating` built for the window the panel stands in.
 */
export async function seated(mark: Standing, panel: HTMLElement, options: Placing): Promise<Seat> {
  const { placement, x, y } = await computePosition(mark, panel, options)
  return { above: placement === 'top', left: x, top: y }
}
