/**
 * How the craft flies round the orbit. Left to itself, it goes round once every
 * `lap` seconds and holds for `dwell` seconds at the end of each lap, and once
 * a reader steers it, it holds where it was steered for `hold` seconds, or for
 * as long as the page shows their focus. Each frame it closes a share of the
 * way to where it is headed, the frame's length in seconds times `chase` while
 * it flies and times `settle` while it holds.
 */
export interface Flight {
  chase  : number
  dwell  : number
  hold   : number
  lap    : number
  settle : number
}

/**
 * The orbit the not-found page draws, on a square `size` across whose middle
 * every circle shares. The craft follows its ground track `track` from the
 * middle, and its two swaths cover the bands that stand `gap` either side of
 * the track and `swath` wide, over `sector` degrees under the craft, and each
 * section's station stands `halo` from its middle to its rim. The 404 stands in
 * the middle at a font size of `numeral`, and the mark standing for this
 * address, a dashed ring `mark` from its middle to its rim, stands `here` below
 * it.
 */
export interface Orbit {
  gap     : number
  halo    : number
  here    : number
  mark    : number
  numeral : number
  sector  : number
  size    : number
  swath   : number
  track   : number
}

export const FLIGHT: Flight = {
  chase  : 6,
  dwell  : 2.5,
  hold   : 8,
  lap    : 14,
  settle : 3.5
}

export const ORBIT: Orbit = {
  gap     : 20,
  halo    : 20,
  here    : 76,
  mark    : 14,
  numeral : 110,
  sector  : 16,
  size    : 560,
  swath   : 56,
  track   : 184
}
