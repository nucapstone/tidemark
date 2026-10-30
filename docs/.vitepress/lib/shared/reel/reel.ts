import path              from 'node:path'
import { fileURLToPath } from 'node:url'

import { type ResvgRenderOptions, renderAsync } from '@resvg/resvg-js'
import sharp                                    from 'sharp'

import type { Drawing }          from '../drawing/paint.ts'
import { rasterSheet, rastered } from '../drawing/sheet.ts'
import { FACES, MATH }           from '../identity/faces.ts'
import { fontsDir, repoRoot }    from '../site/paths.ts'
import type { Take }             from './frames.ts'
import { REELING, type Reeling } from './schemas.ts'

/**
 * The utilities a reel's own marks are painted by beyond the drawings', as a
 * path from the drawings' sheet.
 */
export const SHEET = '../../../theme/tailwind/reel.css'

/**
 * One take as a GIF: every frame of one loop, rasterized by resvg from its
 * drawing in one scheme and set in the faces `fonts` holds, then encoded by
 * sharp as one GIF that loops for good, written under the repository's `root`.
 */
export class Reel {
  readonly fonts : readonly string[]
  readonly root  : string
  readonly spec  : Reeling
  readonly take  : Take

  constructor(take: Take, fonts: readonly string[], root: string, spec: Reeling = REELING) {
    this.fonts = fonts
    this.root  = root
    this.spec  = spec
    this.take  = take
  }

  /**
   * The reel of `take` set in the faces the package ships and in the face
   * KaTeX sets a formula's letters in, which every length's letter takes.
   *
   * Args:
   *   take    : The drawing in motion.
   *   metaUrl : Where the caller sits, from which the repository is found.
   *   spec    : How the reel is written.
   */
  static of(take: Take, metaUrl: string, spec: Reeling = REELING): Reel {
    const katex = path.dirname(fileURLToPath(import.meta.resolve('katex')))
    const faces = Object.values(FACES).map(face => path.join(fontsDir(metaUrl), face.font))
    const math  = path.join(katex, 'fonts', `${MATH}-Italic.ttf`)
    return new Reel(take, [...faces, math], repoRoot(metaUrl), spec)
  }

  /**
   * Every frame of one loop, in order.
   */
  get drawings(): Drawing[] {
    return this.take.frames(this.spec.delay)
  }

  /**
   * The file the README's reel is written to.
   */
  get file(): string {
    return path.join(this.root, this.spec.file)
  }

  /**
   * Encodes every frame as one GIF that loops for good, each frame shown for
   * the reel's delay, where a frame drawn the same as the one before it
   * lengthens that one's showing. Each frame takes a palette of its own, with
   * no dithering, reusing the frame before's only where that palette misses
   * none of its colors by more than `interPaletteMaxError`, and keeps a pixel
   * from the frame before wherever the two differ by `interFrameMaxError` or
   * less, which leaves the ground still.
   *
   * Raises:
   *   Error: Where the GIF runs past the reel's budget.
   */
  async encoded(): Promise<Buffer> {
    const { budget, delay } = this.spec
    const frames            = await this.rasterized(this.drawings)
    // sharp sets a lone delay on the first frame it joins and none on the rest, so each takes its own.
    const gif = await sharp(frames, { join: { animated: true } }).gif({
      delay                : frames.map(() => delay),
      dither               : 0,
      effort               : 10,
      interFrameMaxError   : 8,
      interPaletteMaxError : 1,
      loop                 : 0
    }).toBuffer()
    if (gif.length > budget) throw new Error(`the reel takes ${gif.length} bytes, past its ${budget}`)
    return gif
  }

  /**
   * Rasterizes each of `drawings` to a PNG the reel's width across, every one
   * carrying the one sheet written for them all.
   */
  async rasterized(drawings: readonly Drawing[]): Promise<Buffer[]> {
    const sheet   = await rasterSheet(drawings, this.spec.scheme, [SHEET])
    const options = this.#options()
    return Promise.all(drawings.map(async drawing =>
      (await renderAsync(rastered(drawing, sheet), options)).asPng()))
  }

  #options(): ResvgRenderOptions {
    return {
      fitTo : { mode: 'width', value: this.spec.width },
      font  : {
        defaultFontFamily : FACES.text.family,
        fontFiles         : [...this.fonts],
        loadSystemFonts   : false
      }
    }
  }
}
