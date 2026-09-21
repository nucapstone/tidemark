/** A rectangle as the browser measures one, carrying only what a seat is worked out from. */
export interface Rect {
  bottom : number
  height : number
  left   : number
  top    : number
  width  : number
}

/** How much room the window gives a panel. */
export interface Room {
  height : number
  width  : number
}

/** Where a panel sits against the window, and which side of its mark it opens on. */
export interface Seat {
  above : boolean
  left  : number
  top   : number
}

/** How far a panel stands off the mark it belongs to, and off the edge of the window. */
const GAP  = 8
const EDGE = 12

const held = (value: number, low: number, high: number): number =>
  Math.min(Math.max(value, low), Math.max(low, high))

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
export function placement(mark: Rect, panel: Rect, room: Room): Seat {
  const below = room.height - mark.bottom
  const above = below < panel.height + GAP + EDGE && mark.top > panel.height + GAP + EDGE

  return {
    above,
    left : held(mark.left + mark.width / 2 - panel.width / 2, EDGE, room.width - panel.width - EDGE),
    top  : held(
      above ? mark.top - panel.height - GAP : mark.bottom + GAP,
      EDGE,
      room.height - panel.height - EDGE
    )
  }
}
