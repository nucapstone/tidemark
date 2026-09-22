/**
 * How the analysis graph lays out its steps, routes the runs between them, and
 * lights the step a reader reaches. `box.advance` sits just above the 0.6 em
 * advance of every monospace face a step's name can be set in. A lit step's
 * tint mixes `lit.mix` percent of its color into the page, and the waterline
 * reaches `lit.past` beyond the plate's edge on either side.
 */
export interface Graph {
  box  : { advance: number, gutter: number, height: number, pad: number, radius: number, text: number }
  lit  : { halo: number, margin: number, mix: number, past: number, tint: number }
  rows : { edge: number, gap: number, top: number }
  run  : {
    apart : number
    bend  : number
    blend : readonly [number, number]
    inset : number
    level : number
    sill  : number
  }
}

/**
 * How much room a run is given. The clearances are tried in order, so a crowded
 * plate still yields a column rather than dropping a run onto a step, and only
 * where every one of them fails does a run take the plate's own edge. A column
 * sits `closer` nearer to another column than to a step, since a column is a
 * line rather than a box.
 */
export interface Room {
  clear   : readonly number[]
  closer  : number
  keep    : number
  least   : number
  overlap : number
  reach   : number
}

export const GRAPH: Graph = {
  box  : { advance: 0.62, gutter: 18, height: 28, pad: 10, radius: 3, text: 11 },
  lit  : { halo: 7, margin: 11, mix: 24, past: 4, tint: 8 },
  rows : { edge: 10, gap: 46, top: 16 },
  run  : { apart: 18, bend: 7, blend: [0.6, 0.9], inset: 9, level: 13, sill: 9 }
}
export const ROOM: Room = {
  clear   : [10, 7, 5, 3],
  closer  : 3,
  keep    : 5,
  least   : 9,
  overlap : 3,
  reach   : 4
}
