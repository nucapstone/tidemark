/**
 * The orbit the not-found page draws, on a square `size` across whose middle
 * every circle shares. The craft follows its ground track `track` from the
 * middle, and its two swaths cover the bands that stand `gap` either side of
 * the track and `swath` wide, over `sector` degrees under the craft, and each
 * section's station stands `halo` from its middle to its rim. The 404 stands in
 * the middle at a font size of `numeral`, and the mark standing for this
 * address, a dashed ring `mark` from its middle to its rim, stands `here` below
 * it. Left to itself, the craft goes round once every `lap` seconds and holds
 * for `dwell` seconds at the end of each lap, and once a reader steers it, it
 * holds where it was steered for `hold` seconds, or for as long as their focus
 * stays on the page. Each frame it closes a share of the way to where it is
 * headed, the frame's length in seconds times `chase` while it flies and times
 * `settle` while it holds. A frame the browser held back, such as one in a tab
 * left in the background, counts as `stall` seconds at most.
 */
export interface Orbit {
  chase   : number
  dwell   : number
  gap     : number
  halo    : number
  here    : number
  hold    : number
  lap     : number
  mark    : number
  numeral : number
  sector  : number
  settle  : number
  size    : number
  stall   : number
  swath   : number
  track   : number
}

export const ORBIT: Orbit = {
  chase   : 6,
  dwell   : 2.5,
  gap     : 20,
  halo    : 20,
  here    : 76,
  hold    : 8,
  lap     : 14,
  mark    : 14,
  numeral : 110,
  sector  : 16,
  settle  : 3.5,
  size    : 560,
  stall   : 0.05,
  swath   : 56,
  track   : 184
}
