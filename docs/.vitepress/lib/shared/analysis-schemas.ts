/**
 * How the analysis graph is laid out, routed, and painted. A step's `box` sets
 * its identifier in the monospace face the site uses, whose advance is 0.6 em
 * in JetBrains Mono and in every face of the fallback stack, with the slack in
 * `advance` covering the widest of them. The rows stand `gap` apart with `top`
 * above the first and below the last, and `edge` keeps every box and run off
 * the plate's sides. A run leaves and reaches a step `inset` off its box, keeps
 * `apart` from another run sharing its lane, levels off `level` above a step
 * more than one row down, turns its corners at `bend`, and lays a bar `sill`
 * wide at each end. It holds the color of the step it leaves until `blend[0]`
 * of the way along and takes the color of the step it reaches by `blend[1]`. A
 * reached step is ringed `halo` wide, the steps it touches are tinted with
 * corners `tint` round, and the waterline through its row stops `margin` short
 * of the row.
 */
export interface Graph {
  apart  : number
  bend   : number
  blend  : readonly [number, number]
  box    : { advance: number, gutter: number, height: number, pad: number, radius: number, text: number }
  edge   : number
  gap    : number
  halo   : number
  inset  : number
  level  : number
  margin : number
  sill   : number
  tint   : number
  top    : number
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
  apart  : 18,
  bend   : 7,
  blend  : [0.6, 0.9],
  box    : { advance: 0.62, gutter: 18, height: 28, pad: 10, radius: 3, text: 11 },
  edge   : 10,
  gap    : 46,
  halo   : 7,
  inset  : 9,
  level  : 13,
  margin : 11,
  sill   : 9,
  tint   : 8,
  top    : 16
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
