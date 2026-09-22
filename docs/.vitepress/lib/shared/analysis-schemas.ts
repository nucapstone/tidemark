/**
 * How the analysis graph lays out its steps, routes the runs between them, and
 * lights the step a reader reaches. `box.advance` sits just above the 0.6 em
 * advance of every monospace face a step's name can be set in.
 */
export interface Graph {
  box  : { advance: number, gutter: number, height: number, pad: number, radius: number, text: number }
  lit  : { halo: number, margin: number, tint: number }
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
  lit  : { halo: 7, margin: 11, tint: 8 },
  rows : { edge: 10, gap: 46, top: 16 },
  run  : { apart: 18, bend: 7, blend: [0.6, 0.9], inset: 9, level: 13, sill: 9 }
}

/**
 * How much room a run is given. The clearances are tried in order, so a crowded
 * plate still yields a column rather than dropping a run onto a step, and only
 * where every one of them fails does a run take the plate's own edge. A column
 * sits `closer` nearer to another column than to a step, since a column is a
 * line rather than a box.
 */
export const ROOM: Room = {
  clear   : [10, 7, 5, 3],
  closer  : 3,
  keep    : 5,
  least   : 9,
  overlap : 3,
  reach   : 4
}
