/**
 * A color as its red, green, and blue.
 */
type Color = readonly [number, number, number]

/**
 * How many bytes a pixel of a reel's sheet takes, its red, green, and blue.
 */
export const CHANNELS = 3

/**
 * How many colors one palette of a GIF holds at most.
 */
const ENTRIES = 256

/**
 * One frame of a GIF as one index per pixel into a palette of the frame's own
 * colors, where a `transparent` frame leaves each pixel holding the index 0
 * standing as the frame before it showed that pixel.
 */
export class Indexed {
  readonly index       : Uint8Array
  readonly palette     : Color[]
  readonly transparent : boolean

  constructor(index: Uint8Array, palette: Color[], transparent: boolean) {
    this.index       = index
    this.palette     = palette
    this.transparent = transparent
  }

  /**
   * Indexes the raw `pixels` of one frame, shown over the pixels `before`
   * where a frame comes before it, as a `transparent` frame wherever the
   * colors it changes fit one palette beside the index 0, and as a frame
   * showing every pixel otherwise.
   *
   * Raises:
   *   Error: Where the frame shows more colors than a palette holds.
   */
  static of(pixels: Buffer, before?: Buffer): Indexed {
    const frame = (before && Indexed.#within(pixels, before)) ?? Indexed.#within(pixels)
    if (!frame) throw new Error(`a frame of the reel shows more colors than a palette’s ${ENTRIES}`)
    return frame
  }

  /**
   * Indexes the raw `pixels` of one frame into a palette of the colors they
   * hold, where a frame shown over the pixels `before` gives the index 0 to
   * each pixel holding the same color there and stands `transparent`.
   *
   * Returns:
   *   The indexed frame, or `undefined` where its colors run past a palette's
   *   worth.
   */
  static #within(pixels: Buffer, before?: Buffer): Indexed | undefined {
    const entries          = new Map<number, number>()
    const index            = new Uint8Array(pixels.length / CHANNELS)
    const palette: Color[] = before ? [[0, 0, 0]] : []
    for (let pixel = 0; pixel < index.length; pixel++) {
      const at    = pixel * CHANNELS
      const color = pixels.readUIntBE(at, CHANNELS)
      if (before?.readUIntBE(at, CHANNELS) === color) continue
      let entry = entries.get(color)
      if (entry === undefined) {
        entry = palette.push([pixels[at]!, pixels[at + 1]!, pixels[at + 2]!]) - 1
        entries.set(color, entry)
      }
      index[pixel] = entry
    }
    if (palette.length > ENTRIES) return undefined
    return new Indexed(index, palette, before !== undefined)
  }

  /**
   * How many bits one index of the frame takes, enough to point at every color
   * of its palette and never fewer than one.
   */
  get depth(): number {
    return Math.max(1, Math.ceil(Math.log2(this.palette.length)))
  }
}
