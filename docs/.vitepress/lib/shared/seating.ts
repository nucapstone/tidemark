import { SEATING, type Seating } from './schemas.ts'
import { clamp }                 from './svg.ts'

export interface Rect {
  bottom : number
  height : number
  left   : number
  top    : number
  width  : number
}

export interface Room {
  height : number
  width  : number
}

export interface Seat {
  above : boolean
  left  : number
  top   : number
}

/**
 * Seats a panel under the mark it belongs to, or over that mark where the room
 * below runs out, and holds it inside the window on both axes so nothing opens
 * off the edge of a narrow screen. A panel taller than the room it has left is
 * held against the mark rather than allowed off the screen, since a reader can
 * follow a card that covers a little of the page and can read nothing of one
 * that has left it. A word the glossary explains and a pin on the map of the
 * gauges are both seated by this one rule.
 *
 * Args:
 *   mark  : Where the word or the pin sits in the window.
 *   panel : How large the panel measured once its words were in it.
 *   room  : How large the window is.
 */
export function placement(mark: Rect, panel: Rect, room: Room, { edge, gap }: Seating = SEATING): Seat {
  const below = room.height - mark.bottom
  const above = below < panel.height + gap + edge && mark.top > panel.height + gap + edge

  return {
    above,
    left : clamp(mark.left + mark.width / 2 - panel.width / 2, edge, Math.max(edge, room.width - panel.width - edge)),
    top  : clamp(
      above ? mark.top - panel.height - gap : mark.bottom + gap,
      edge,
      Math.max(edge, room.height - panel.height - edge)
    )
  }
}
