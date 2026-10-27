/**
 * Where a box's left and top edges stand, in CSS pixels from the document's
 * top left corner.
 */
export interface Corner {
  left : number
  top  : number
}

/**
 * Works out how far to move a box so its left and top edges land on the
 * nearest device pixel, which also lands every edge a whole number of pixels
 * from that corner on a device pixel at a pixel ratio of 1 and of 2. A top
 * halfway between two device pixels takes the one above it, since Chromium
 * paints figures moved half a device pixel down the page a whole device pixel
 * lower and leaves figures moved half a device pixel up where they stand, so a
 * number moved this way paints on the row of the words beside it.
 *
 * Args:
 *   corner : Where the box's left and top edges stand as the page lays it out.
 *   ratio  : How many device pixels each CSS pixel takes.
 *
 * Returns:
 *   The move along each axis in CSS pixels, each at most half a device pixel.
 */
export const snapped = ({ left, top }: Corner, ratio: number): [number, number] =>
  [Math.round(left * ratio) / ratio - left, Math.ceil(top * ratio - 0.5) / ratio - top]
