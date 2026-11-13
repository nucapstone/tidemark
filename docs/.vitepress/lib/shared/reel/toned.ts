import sharp from 'sharp'

/**
 * How many bytes a pixel of a reel's sheet takes, its red, green, and blue.
 */
const CHANNELS = 3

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
   * Encodes the sheet as one GIF that loops for good, each frame shown for
   * `delay` milliseconds, where a frame drawn the same as the one before it
   * lengthens that one's showing. The encoder keeps a pixel from the frame
   * before only where the two are the same color, and each frame takes a
   * palette of its own.
   */
  gif(delay: number): Promise<Buffer> {
    const { down, frames, width } = this
    const raw                     = {
      channels   : CHANNELS,
      height     : down * frames,
      pageHeight : down,
      width      : width
    } as const
    // sharp sets a lone delay on the first frame and none on the rest, so each frame takes its own.
    return sharp(this.pixels, { ...UNCAPPED, raw })
      .gif({
        delay                : Array.from({ length: frames }, () => delay),
        interPaletteMaxError : 0,
        loop                 : 0
      })
      .toBuffer()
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
}
