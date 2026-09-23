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
 * Seats a panel `gap` under its mark, or over it where the room below runs out,
 * and holds it `edge` inside the window on both axes. A panel taller than the
 * room left is held against the mark and never let off the screen.
 *
 * Args:
 *   mark  : Where the word or the pin sits in the window.
 *   panel : How large the panel measured once its words were in it.
 *   room  : How large the window is.
 */
export function placement(mark: Rect, panel: Rect, room: Room, { edge, gap }: Seating = SEATING): Seat {
  const needs = panel.height + gap + edge
  const above = room.height - mark.bottom < needs && mark.top > needs
  const held  = (value: number, across: number, wide: number): number =>
    clamp(value, edge, Math.max(edge, across - wide - edge))

  return {
    above : above,
    left  : held(mark.left + (mark.width - panel.width) / 2, room.width, panel.width),
    top   : held(above ? mark.top - panel.height - gap : mark.bottom + gap, room.height, panel.height)
  }
}
