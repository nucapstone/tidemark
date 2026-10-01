/**
 * The ring map on the schedule page, drawn on a plate `width` wide with
 * `margin` left clear on each side, which takes in `frame` meters around every
 * place. A place stands as a dot of radius `dot`, and a pointer within `reach`
 * of one names it and picks it, or within `touch` of one where a finger
 * points. A place the pointer or the menu reaches is ringed at `halo` and
 * named by its title `named` off its dot, each letter running about `glyph`
 * across the plate, over a second line `line` beneath the title where a view
 * sets one. The ring's span is named `span` below its edge, held to the
 * plate's margin within half of `room` of a side, a track's nearest point to
 * the place is a dot of radius `foot`, and the distance to it is written
 * `leader` off the middle of the line that reaches it.
 */
export interface Ring {
  dot    : number
  foot   : number
  frame  : number
  glyph  : number
  halo   : number
  leader : number
  line   : number
  margin : number
  named  : number
  reach  : number
  room   : number
  span   : number
  touch  : number
  width  : number
}

/**
 * The calendar on the schedule page, which opens on the place `start` keys
 * and shows `weeks` weeks of the span at a time. On the strip of the whole
 * span beneath it, looks the fetched passes lack that fall within `merge` of
 * the strip's width of one another share one ring. The passes across the swath
 * stand as chips `chip` pixels wide, set on a second lane `lane` pixels down
 * where they would otherwise overlap.
 */
export interface Calendar {
  chip  : number
  lane  : number
  merge : number
  start : string
  weeks : number
}

/**
 * The numbers that tune each widget of the schedule page, under the widget's
 * name.
 */
export const SCHEDULE: { calendar: Calendar, ring: Ring } = {
  calendar: { chip: 64, lane: 26, merge: 0.016, start: 'NWLON_8418150', weeks: 9 },

  ring: {
    dot    : 3.4,
    foot   : 3,
    frame  : 10_000,
    glyph  : 6.8,
    halo   : 11.5,
    leader : 6,
    line   : 14,
    margin : 10,
    named  : 15,
    reach  : 14,
    room   : 120,
    span   : 12,
    touch  : 20,
    width  : 440
  }
}
