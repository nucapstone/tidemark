import path              from 'node:path'
import { fileURLToPath } from 'node:url'

import { type ResvgRenderOptions, renderAsync } from '@resvg/resvg-js'

import type { Drawing }                    from '../drawing/paint.ts'
import { groundOf, rasterSheet, rastered } from '../drawing/sheet.ts'
import { FACES, MATH }                     from '../identity/faces.ts'
import { fontsDir, repoRoot }              from '../site/paths.ts'
import type { Motion }                     from './frames.ts'
import { REELING, type Reeling }           from './schemas.ts'
import { Toned }                           from './toned.ts'

/**
 * The utilities a reel's own marks are painted by beyond the drawings', as a
 * path from the drawings' sheet.
 */
export const SHEET = '../../../theme/tailwind/reel.css'

/**
 * One drawing in motion as a GIF: every frame of one loop, rasterized by resvg
 * in one scheme on that scheme's ground and set in the faces `fonts` holds,
 * then encoded by sharp as one GIF that loops for good, written under the
 * repository's `root`.
 */
export class Reel {
  readonly fonts  : readonly string[]
  readonly motion : Motion
  readonly root   : string
  readonly spec   : Reeling

  constructor(motion: Motion, fonts: readonly string[], root: string, spec: Reeling = REELING) {
    this.fonts  = fonts
    this.motion = motion
    this.root   = root
    this.spec   = spec
  }

  /**
   * The reel of `motion` set in the faces the package ships and in the face
   * KaTeX sets a formula's letters in, which every length's letter takes.
   *
   * Args:
   *   motion  : The drawing in motion.
   *   metaUrl : Where the caller sits, from which the repository is found.
   *   spec    : How the reel is written.
   */
  static of(motion: Motion, metaUrl: string, spec: Reeling = REELING): Reel {
    const katex = path.dirname(fileURLToPath(import.meta.resolve('katex')))
    const faces = Object.values(FACES).map(face => path.join(fontsDir(metaUrl), face.font))
    const math  = path.join(katex, 'fonts', `${MATH}-Italic.ttf`)
    return new Reel(motion, [...faces, math], repoRoot(metaUrl), spec)
  }

  /**
   * Every frame of one loop, in order.
   */
  get drawings(): Drawing[] {
    return this.motion(this.spec.delay)
  }

  /**
   * The file the README's reel is written to.
   */
  get file(): string {
    return path.join(this.root, this.spec.file)
  }

  /**
   * Encodes every frame as one GIF in one palette, holding the slowest tones for
   * as few frames as bring the GIF inside the reel's budget.
   *
   * Raises:
   *   Error: Where the GIF runs past the reel's budget at the longest hold.
   */
  async encoded(): Promise<Buffer> {
    return this.#fitted(await Toned.of(await this.rasterized(this.drawings)), 1)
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

  /**
   * Encodes `toned` with its slowest tones refreshed every `every` frames, and
   * every frame further apart where that runs past the reel's budget.
   */
  async #fitted(toned: Toned, every: number): Promise<Buffer> {
    const { budget, delay, hold } = this.spec
    const gif                     = await toned.held(every, hold.within).gif(delay)
    if (gif.length <= budget) return gif
    if ((every + 1) * delay > hold.longest) throw new Error(`the reel takes ${gif.length} bytes, past its ${budget}`)
    return this.#fitted(toned, every + 1)
  }

  #options(): ResvgRenderOptions {
    return {
      background : groundOf(this.spec.scheme),
      fitTo      : { mode: 'width', value: this.spec.width },
      font       : {
        defaultFontFamily : FACES.text.family,
        fontFiles         : [...this.fonts],
        loadSystemFonts   : false
      }
    }
  }
}
