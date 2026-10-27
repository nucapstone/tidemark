/**
 * Where a box's left and top edges stand, in CSS pixels from the document's
 * top left corner.
 */
export interface Corner {
  left : number
  top  : number
}

/**
 * Works out how far `at` stands from the nearest device pixel.
 */
const nearest = (at: number, ratio: number): number => Math.round(at * ratio) / ratio - at

/**
 * Works out how far to move a box so its left and top edges land on the
 * nearest device pixel, which also lands every edge a whole number of pixels
 * from that corner on a device pixel at a pixel ratio of 1 and of 2.
 *
 * Args:
 *   corner : Where the box's left and top edges stand as the page lays it out.
 *   ratio  : How many device pixels each CSS pixel takes.
 *
 * Returns:
 *   The move along each axis in CSS pixels, each at most half a device pixel.
 */
export const snapped = ({ left, top }: Corner, ratio: number): [number, number] =>
  [nearest(left, ratio), nearest(top, ratio)]
