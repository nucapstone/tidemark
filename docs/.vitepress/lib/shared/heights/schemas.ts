/**
 * The drawing of a pass reduced, as wide as its plate: the pass's whole disc
 * of samples around the gauge, reaching at most `ring` pixels from it, with
 * `margin` left clear at each side, the gauge a dot of radius `gauge`, and a
 * scale bar `bar` meters long beneath, then the bins beside it or below it,
 * one for each centimeter up to `reach` centimeters either side of the
 * height, `tall` pixels high where they stand below it, each sample a bead of
 * radius at most `bead` stacked in its bin, falling `fall` pixels out of it
 * where the clipping drops it, and each row of the uncertainties beneath `row`
 * pixels tall.
 */
export interface Figure {
  bar    : number
  bead   : number
  fall   : number
  gauge  : number
  margin : number
  reach  : number
  ring   : number
  row    : number
  tall   : number
}

/**
 * The settings a reader moves, the radius from `radius.min` meters up to the
 * radius the samples were kept within in steps of `radius.step`, the coast
 * distance from 0 up to `coast.max` in steps of `coast.step`, and the fewest
 * samples from `fewest.min`, the fewest `tidemark run` accepts, up to
 * `fewest.max`.
 */
export interface Settings {
  coast  : { max: number, step: number }
  fewest : { max: number, min: number, step: number }
  radius : { min: number, step: number }
}

/**
 * The numbers that tune the widget of the heights page, beside the 250 meters
 * between the pixels of the Unsmoothed file that JPL D-56407 gives (§4.1.3),
 * which bounds how far a cell reaches along its line, and the seed the
 * bootstrap's draws start from.
 */
export const HEIGHTS: { figure: Figure, pixel: number, seed: number, settings: Settings } = {
  pixel : 250,
  seed  : 0,

  figure: { bar: 2000, bead: 3, fall: 15, gauge: 6, margin: 16, reach: 30, ring: 200, row: 22, tall: 190 },

  settings: {
    coast  : { max: 3000, step: 250 },
    fewest : { max: 200, min: 2, step: 1 },
    radius : { min: 1000, step: 250 }
  }
}
