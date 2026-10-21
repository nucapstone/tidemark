/**
 * The pixel grid map, a circle of radius `ring` around the gauge on a plate
 * `size` pixels square with `margin` left clear on each side, where the gauge
 * stands as a dot of radius `gauge` and a sample past the swath's outer edge
 * as a dot of radius `dot`. The scale bar beneath the circle spans `bar` meters,
 * and the key beside the circle runs `key` pixels down, its ramp reaching
 * `spread` times the samples' spread either side of the height.
 */
export interface Grid {
  bar    : number
  dot    : number
  gauge  : number
  key    : number
  margin : number
  ring   : number
  size   : number
  spread : number
}

/**
 * The height against distance, drawn on a plate `width` by `height` pixels
 * with `inset` left clear on each side, its scale reaching `reach` meters
 * either side of the pass's height and the panel beside it `zoom` meters, the
 * panel `panel` pixels wide. A sample stands as a bead of radius `bead`.
 */
export interface Scatter {
  bead   : number
  height : number
  inset  : { bottom: number, left: number, right: number, top: number }
  panel  : number
  reach  : number
  width  : number
  zoom   : number
}

/**
 * The settings a reader moves, the radius from `radius.min` meters up to the
 * radius the samples were kept within in steps of `radius.step`, the coast
 * distance from 0 up to `coast.max` in steps of `coast.step`, and the fewest
 * samples from 1 up to `fewest.max`.
 */
export interface Settings {
  coast  : { max: number, step: number }
  fewest : { max: number, step: number }
  radius : { min: number, step: number }
}

/**
 * The numbers that tune the widget of the heights page, beside the 250 meters
 * between the pixels of the Unsmoothed file that JPL D-56407 gives (§4.1.3),
 * which bounds how far a cell reaches along its line, and the seed the
 * bootstrap's draws start from.
 */
export const HEIGHTS: { grid: Grid, pixel: number, scatter: Scatter, seed: number, settings: Settings } = {
  pixel : 250,
  seed  : 0,

  grid: { bar: 1000, dot: 1.6, gauge: 6, key: 300, margin: 20, ring: 180, size: 400, spread: 3 },

  scatter: {
    bead   : 2,
    height : 285,
    inset  : { bottom: 35, left: 64, right: 40, top: 20 },
    panel  : 260,
    reach  : 0.4,
    width  : 760,
    zoom   : 0.01
  },

  settings: {
    coast  : { max: 3000, step: 250 },
    fewest : { max: 200, step: 1 },
    radius : { min: 1000, step: 250 }
  }
}
