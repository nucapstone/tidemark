/**
 * How the analysis graph lays out its steps, routes the edges between them, and
 * lights the step a reader reaches. `box.advance` sits just above the 0.6 em
 * advance of every monospace face a step's name can be set in. dagre keeps
 * `box.gutter` between two boxes in a layer, `rows.gap` between two layers, and
 * `route.apart` between two columns. A lit step's tint mixes `lit.mix` percent
 * of its color into the page, and the waterline reaches `lit.past` beyond the
 * plate's edge on either side.
 */
export interface Graph {
  box   : { advance: number, gutter: number, height: number, pad: number, radius: number, text: number }
  lit   : { halo: number, margin: number, mix: number, past: number, tint: number }
  route : {
    apart : number
    bend  : number
    blend : readonly [number, number]
    inset : number
    level : number
    sill  : number
  }
  rows  : { edge: number, gap: number, top: number }
}

export const GRAPH: Graph = {
  box   : { advance: 0.62, gutter: 18, height: 28, pad: 10, radius: 3, text: 11 },
  lit   : { halo: 7, margin: 11, mix: 24, past: 4, tint: 8 },
  route : { apart: 18, bend: 7, blend: [0.6, 0.9], inset: 9, level: 13, sill: 9 },
  rows  : { edge: 10, gap: 46, top: 16 }
}
