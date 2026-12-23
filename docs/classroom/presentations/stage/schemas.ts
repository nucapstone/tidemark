/**
 * The baselines of a slide's head: its kicker and folio on `kicker`, its title
 * on `title`.
 */
export interface Head {
  kicker: number
  title: number
}

/**
 * The head of the 2.0 talk, where its boards set it.
 */
export const BOARD_HEAD = { kicker: 88, title: 158 } as const
/**
 * The box every slide lays out in: the kicker and the folio on the baseline at
 * `head` unless a slide sets its own head, content between `left` and `right`
 * down to the footnote line at `foot`.
 */
export const BOX = { foot: 840, head: 96, left: 80, right: 1520 } as const
/**
 * Every card's corner radius `r`.
 */
export const CARD = { r: 16 } as const
export const H = 900
export const W = 1600
/**
 * The one magnification that turns the site's declared sizes into the stage's,
 * since the stage is the site seen across a room on a frame 1600 units wide.
 */
export const ZOOM = 2
/**
 * The head of a slide that sets none of its own.
 */
export const HEAD = { kicker: BOX.head, title: BOX.head + 64 } as const
/**
 * The speaker's portrait, `r` across at (`cx`, `cy`), its circle's right and
 * bottom edges on the content box's, so nothing but background sits right of
 * `clear.x` and below `clear.y`.
 */
export const SPOT = { clear: { x: 1320, y: 640 }, cx: BOX.right - 75, cy: BOX.foot - 75, r: 75 } as const
export const VIEW_BOX = `0 0 ${W} ${H}`

/**
 * How far a mark drawn in `box` stands back toward the portrait's middle while
 * behind it, two thirds of the way, and nothing for a box with no width.
 */
export function behind(box: DOMRect): readonly number[] {
  const [mx, my] = [box.x + box.width / 2, box.y + box.height / 2]
  return box.width ? [(SPOT.cx - mx) * 0.66, (SPOT.cy - my) * 0.66] : [0, 0]
}
