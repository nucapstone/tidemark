/**
 * The box every slide lays out in: the kicker and the folio on the baseline at
 * `head`, content between `left` and `right` down to the footnote line at
 * `foot`.
 */

export const BOX = { foot: 840, head: 96, left: 80, right: 1520 } as const
/**
 * Every card's corner radius `r`.
 */
export const CARD = { r: 16 } as const
export const H    = 900
export const W    = 1600
/**
 * The one magnification that turns the site's declared sizes into the stage's,
 * since the stage is the site seen across a room on a frame 1600 units wide.
 */
export const ZOOM = 2
/**
 * The speaker's portrait, `r` across at (`cx`, `cy`), its circle's right and
 * bottom edges on the content box's, so nothing but background sits right of
 * `clear.x` and below `clear.y`.
 */
export const SPOT     = { clear: { x: 1320, y: 640 }, cx: BOX.right - 75, cy: BOX.foot - 75, r: 75 } as const
export const VIEW_BOX = `0 0 ${W} ${H}`
