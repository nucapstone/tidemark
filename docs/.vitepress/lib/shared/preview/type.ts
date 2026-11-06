import fs   from 'node:fs'
import path from 'node:path'

import { Blob as Bytes, Buffer as Run, Face, Feature, Font, MetricsTag, shape } from 'harfbuzzjs'
import type { Font as Loaded }                                                  from 'satori'

import type { Point }            from '@tidemark/kit/drawing'
import { fixed }                 from '@tidemark/kit/drawing'
import type { Face as Declared } from '../identity/faces.ts'

/**
 * The room a title is set in, `width` across, from `max` down to `min` pixels
 * in no more than `most` lines.
 */
export interface Fitting {
  max   : number
  min   : number
  most  : number
  width : number
}

/**
 * A title as it is set, each of its lines beside the size every line takes.
 */
export interface Setting {
  lines : readonly string[]
  size  : number
}

/**
 * How far apart two sizes the fitter tries stand, in pixels.
 */
const STEP = 2

/**
 * Every way of setting `words` in no more than `most` lines, keeping their
 * order.
 */
function* breaks(words: readonly string[], most: number): Generator<string[]> {
  if (words.length === 0) return yield []
  if (most === 0) return
  for (let end = 1; end <= words.length; end++) {
    for (const rest of breaks(words.slice(end), most - 1)) yield [words.slice(0, end).join(' '), ...rest]
  }
}

/**
 * Whether a line holds one short word alone, such as an article left at the
 * end of a line or a preposition carried over to the next.
 */
const stranded = (line: string): boolean => !line.includes(' ') && line.length <= 3

/**
 * One face the cards set their words in, read from the file the package ships
 * it as, which measures a run of words as satori sets it, since both shape
 * through HarfBuzz, and hands satori the face itself.
 */
export class Typeface {
  readonly family  : string
  readonly #data   : Buffer
  readonly #font   : Font
  readonly #glyphs = new Map<number, ReturnType<Font['glyphToJson']>>()
  readonly #upem   : number

  constructor(family: string, data: Buffer) {
    this.#data  = data
    this.family = family
    this.#font  = new Font(new Face(new Bytes(data)))
    this.#upem  = this.#font.face.upem
  }

  /**
   * Reads the face `declared` names from the folder `directory` holds the
   * package's faces in.
   */
  static read(declared: Pick<Declared, 'family' | 'font'>, directory: string): Typeface {
    return new Typeface(declared.family, fs.readFileSync(path.join(directory, declared.font)))
  }

  /**
   * How far below the top of a line `size` pixels tall its baseline falls, to
   * the whole pixel, as satori sets a line at a line height of one, which
   * centers the face's ascender and descender on the line.
   */
  baseline(size: number): number {
    const { ascender, descender } = this.#font.hExtents()
    return Math.round(size * (1 + (ascender + descender) / this.#upem) / 2)
  }

  /**
   * How tall the face's capitals stand at `size` pixels.
   */
  capitals(size: number): number {
    return this.#font.getMetricPositionWithFallback(MetricsTag.CAP_HEIGHT) * size / this.#upem
  }

  /**
   * The face as satori takes it, at the one weight and style each face ships.
   */
  get loaded(): Loaded {
    return { data: this.#data, name: this.family, style: 'normal', weight: 400 }
  }

  /**
   * Draws `content` as the outline of each glyph the face sets for it, as one
   * path's data, its baseline starting at `at`, `size` pixels tall with
   * `spacing` pixels added between each letter and the next, shaped with each
   * OpenType feature `features` names turned on, so a renderer reading no face
   * draws it as satori would.
   */
  outline(content: string, at: Point, size: number, spacing = 0, features: readonly string[] = []): string {
    const scale = size / this.#upem
    let pen     = at[0]
    return this.#shaped(content, features).map(({ codepoint, xAdvance = 0, xOffset = 0, yOffset = 0 }) => {
      const [x, y] = [pen + xOffset * scale, at[1] - yOffset * scale]
      pen += xAdvance * scale + spacing
      return this.#glyph(codepoint).map(({ type, values }) =>
        type + values.map((value, k) => fixed(k % 2 ? y - value * scale : x + value * scale, 2)).join(' ')).join('')
    }).join('')
  }

  /**
   * Sets `content` at the largest size that fits every line within `fitting`,
   * in the fewest lines and then the most even, where no line holds a short
   * word alone. A line's width grows in step with its size, so each line is
   * measured once at a size of one. Where no size down to the least fits, the
   * lines setting it narrowest are scaled down until the widest fits, so no
   * line ever runs past the room it is set in.
   */
  setting(content: string, fitting: Fitting): Setting {
    const { max, min, most, width } = fitting
    const settings                  = [...breaks(content.split(' '), most)]
      .filter(lines => lines.length === 1 || !lines.some(stranded))
      .map(lines => {
        const widths = lines.map(line => this.width(line, 1))
        const widest = Math.max(...widths)
        return { lines, uneven: widest - Math.min(...widths), widest }
      })
      .toSorted((one, other) => one.lines.length - other.lines.length || one.uneven - other.uneven)

    for (let size = max; size >= min; size -= STEP) {
      const fitted = settings.find(({ widest }) => widest * size <= width)
      if (fitted) return { lines: fitted.lines, size }
    }
    const [narrowest] = settings.toSorted((one, other) => one.widest - other.widest)
    return { lines: narrowest!.lines, size: Math.floor(width / narrowest!.widest) }
  }

  /**
   * How far `content` runs across at `size` pixels, `spacing` pixels added
   * between each letter and the next, as the halo spaces the letters it sets
   * one by one, shaped with each OpenType feature `features` names turned on.
   */
  width(content: string, size: number, spacing = 0, features: readonly string[] = []): number {
    const advance = this.#shaped(content, features).reduce((sum, glyph) => sum + (glyph.xAdvance ?? 0), 0)
    return advance * size / this.#upem + spacing * Math.max(0, [...content].length - 1)
  }

  /**
   * The outline of the glyph `id`, in the face's own units with y running up,
   * read once.
   */
  #glyph(id: number): ReturnType<Font['glyphToJson']> {
    if (!this.#glyphs.has(id)) this.#glyphs.set(id, this.#font.glyphToJson(id))
    return this.#glyphs.get(id)!
  }

  /**
   * Each glyph the face sets `content` in, beside where it stands, shaped with
   * each OpenType feature `features` names turned on.
   */
  #shaped(content: string, features: readonly string[]): ReturnType<Run['getGlyphInfosAndPositions']> {
    const run = new Run()
    run.addText(content)
    run.guessSegmentProperties()
    shape(this.#font, run, features.map(tag => new Feature(tag)))
    return run.getGlyphInfosAndPositions()
  }
}

