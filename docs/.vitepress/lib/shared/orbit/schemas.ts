/**
 * How the craft flies round the orbit. Left to itself, it goes round once every
 * `lap` seconds and holds for `dwell` seconds at the end of each lap, and once
 * a reader steers it, it holds where it was steered for `hold` seconds, or for
 * as long as the page shows their focus. Each frame it closes a share of the
 * way to where it is headed, the frame's length in seconds times `ease`.
 */
export interface Flight {
  dwell : number
  ease  : number
  hold  : number
  lap   : number
}

/**
 * The orbit the not-found page draws, on a square `size` across whose middle
 * every circle shares. The craft follows its ground track `track` from the
 * middle, and its two swaths cover the bands that stand `gap` either side of
 * the track and `swath` wide, over `sector` degrees under the craft, and each
 * section's station stands `halo` from its middle to its rim. The 404 stands in
 * the middle at a font size of `numeral`, centered by its ink, which a browser
 * measures in the display face at that size as reaching `ascent` above the
 * baseline, `descent` below it, `left` back from the text's start, and `right`
 * on from it. The mark standing for this address, a dashed ring `mark` from its
 * middle to its rim, stands `here` below the middle.
 */
export interface Orbit {
  gap     : number
  halo    : number
  here    : number
  ink     : { ascent: number, descent: number, left: number, right: number }
  mark    : number
  numeral : number
  sector  : number
  size    : number
  swath   : number
  track   : number
}

export const FLIGHT: Flight = {
  dwell : 2.5,
  ease  : 6,
  hold  : 8,
  lap   : 14
}

export const ORBIT: Orbit = {
  gap     : 20,
  halo    : 20,
  here    : 76,
  ink     : { ascent: 60.94, descent: 22, left: -1.1, right: 184.47 },
  mark    : 14,
  numeral : 110,
  sector  : 16,
  size    : 560,
  swath   : 56,
  track   : 184
}
