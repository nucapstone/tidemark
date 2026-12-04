/**
 * How the analysis graph lays out its steps, routes the edges between them,
 * opens a step into its process, and lights the step a reader reaches.
 * `box.advance` sits just above the 0.6 em advance of every monospace face a
 * step's name can be set in, a box in the expanded view keeps `box.toggle` at
 * its right end for the control that opens it, and a run's ring stands
 * `box.ring` clear of the box it runs round. Two boxes in one column stand `box.gap` apart and two columns
 * `columns.gap`, and the plate keeps `plate.edge` beside its outer columns and
 * `plate.top` above and below its boxes. An edge leaves and reaches a box
 * within `route.port` of its top and `route.inset` clear of either corner,
 * crossing each column between its ends in a lane `route.lane` tall and
 * bowing across each gap between two columns a share `route.bow` of that gap
 * and never less than `route.least`, its gradient holding the hue it leaves
 * for the first share of `route.blend` and the hue it reaches past the
 * second. An open box is `open.width` wide, and its process sets its words
 * at `sheet.size` with `sheet.advance` for the body face and its code at
 * `sheet.code` with `sheet.mono` for the numerals' face, two operations
 * joined by a line `sheet.flow` long whose head reaches `sheet.head` either
 * side of it. In the expanded view a closed step's box is at least
 * `told.width` wide and sets the step's summary beneath its name. A lit
 * step's tint stands `lit.halo` clear of its box with corners rounded by
 * `lit.tint`, and the waterline reaches `lit.past` beyond the plate's edge on
 * either side. A key moves a step `drag.step` at a time, and a pointer drags
 * one once it has moved `drag.slack`.
 */
export interface Graph {
  box     : {
    advance : number
    gap     : number
    height  : number
    pad     : number
    radius  : number
    ring    : number
    text    : number
    toggle  : number
  }
  columns : { gap: number }
  drag    : { slack: number, step: number }
  lit     : { halo: number, margin: number, past: number, tint: number }
  open    : { width: number }
  plate   : { edge: number, top: number }
  route   : {
    blend : readonly [number, number]
    bow   : number
    inset : number
    lane  : number
    least : number
    port  : number
    sill  : number
  }
  sheet   : {
    advance : number
    code    : number
    flow    : number
    gap     : number
    head    : number
    lead    : number
    mono    : number
    pad     : number
    size    : number
  }
  told    : { width: number }
}

export const GRAPH: Graph = {
  box     : { advance: 0.62, gap: 14, height: 28, pad: 10, radius: 3, ring: 3.5, text: 11, toggle: 18 },
  columns : { gap: 64 },
  drag    : { slack: 5, step: 24 },
  lit     : { halo: 7, margin: 11, past: 4, tint: 8 },
  open    : { width: 300 },
  plate   : { edge: 10, top: 16 },
  route   : { blend: [0.6, 0.9], bow: 0.45, inset: 6, lane: 4, least: 28, port: 96, sill: 9 },
  sheet   : { advance: 0.56, code: 9.5, flow: 12, gap: 6, head: 3, lead: 1.4, mono: 0.62, pad: 8, size: 10.5 },
  told    : { width: 210 }
}
