import { GIFEncoder } from 'gifenc/dist/gifenc.esm.js'
import sharp          from 'sharp'

import { CHANNELS, Indexed } from './indexed.ts'

/**
 * How sharp reads a reel's sheet, with no cap on its pixels, a sheet of every
 * frame standing past sharp's default cap of 16383 by 16383.
 */
export const UNCAPPED = { limitInputPixels: false } as const

/**
 * A reel's frames standing one beneath another as one sheet of raw pixels, each
 * frame `down` rows of `width` pixels, every pixel a color of one palette the
 * whole loop shares, so a pixel changes between two frames only where its drawn
 * color crosses from one of the palette's entries to another.
 */
export class Toned {
  readonly down   : number
  readonly pixels : Buffer
  readonly width  : number

  constructor(pixels: Buffer, width: number, down: number) {
    this.down   = down
    this.pixels = pixels
    this.width  = width
  }

  /**
   * Sets the frames `pngs` in one palette sharp quantizes from all of them,
   * each pixel taking its nearest entry with no dithering.
   */
  static async of(pngs: readonly Buffer[]): Promise<Toned> {
    const { height, width } = await sharp(pngs[0]).metadata()
    const sheet             = await sharp([...pngs], { join: { across: 1 } })
      .png({ dither: 0, effort: 10, palette: true })
      .toBuffer()
    const pixels = await sharp(sheet, UNCAPPED)
      .removeAlpha()
      .raw()
      .toBuffer()
    return new Toned(pixels, width, height)
  }

  /**
   * How many bytes one frame takes in the sheet.
   */
  get frame(): number {
    return this.width * this.down * CHANNELS
  }

  /**
   * How many frames the sheet holds.
   */
  get frames(): number {
    return this.pixels.length / this.frame
  }

  /**
   * Encodes the sheet through `gifenc` as one GIF that loops for good, each
   * frame shown for `delay` milliseconds, where a frame drawn the same as the
   * one before it lengthens that one's showing. Each frame takes a palette of
   * the colors it shows, and every frame after the first leaves each pixel
   * standing as the frame before showed it wherever the two are the same color.
   *
   * Raises:
   *   Error: Where one frame shows more colors than a palette holds.
   */
  gif(delay: number): Buffer {
    const encoder = GIFEncoder()
    let before: Buffer | undefined
    for (const { at, shown } of this.#showings(delay)) {
      const pixels = this.#frameAt(at)
      const frame  = Indexed.of(pixels, before)
      // A disposal of 1 leaves each frame standing beneath the next, so its transparent pixels show it.
      encoder.writeFrame(frame.index, this.width, this.down, {
        colorDepth  : frame.depth,
        delay       : shown,
        dispose     : 1,
        palette     : frame.palette,
        transparent : frame.transparent
      })
      before = pixels
    }
    encoder.finish()
    return Buffer.from(encoder.bytesView())
  }

  /**
   * The sheet with each pixel holding its color from the frame before wherever
   * it has moved from that color by `within` or less, measured as a distance
   * across red, green, and blue, except on every `every`th frame, which stands
   * as drawn, so no pixel stands off its drawn color past that frame.
   */
  held(every: number, within: number): Toned {
    const { down, frame, pixels, width } = this
    const shown                          = Buffer.from(pixels)
    const limit                          = within ** 2
    for (let pixel = frame; pixel < shown.length; pixel += CHANNELS) {
      if (Math.floor(pixel / frame) % every === 0) continue
      const before = pixel - frame
      const red    = shown[pixel]! - shown[before]!
      const green  = shown[pixel + 1]! - shown[before + 1]!
      const blue   = shown[pixel + 2]! - shown[before + 2]!
      if (red ** 2 + green ** 2 + blue ** 2 <= limit) shown.copy(shown, pixel, before, before + CHANNELS)
    }
    return new Toned(shown, width, down)
  }

  /**
   * The raw pixels of the sheet's frame `at`.
   */
  #frameAt(at: number): Buffer {
    return this.pixels.subarray(at * this.frame, (at + 1) * this.frame)
  }

  /**
   * Each frame the GIF shows, beside how many milliseconds it shows for, where
   * a frame drawn the same as the one before it adds its `delay` to that one's.
   */
  #showings(delay: number): { at: number, shown: number }[] {
    const showings: { at: number, shown: number }[] = []
    for (let at = 0; at < this.frames; at++) {
      const last = showings.at(-1)
      if (last && this.#frameAt(at).equals(this.#frameAt(at - 1))) last.shown += delay
      else showings.push({ at: at, shown: delay })
    }
    return showings
  }
}
