import { MATH }         from '../identity/faces.ts'
import * as paint       from './paint.ts'
import { TEXT, swatch } from '../identity/palette.ts'

const LETTER = 'tm-length'
/**
 * Each length in the order the drawings and the pages set them out, the two
 * `h + d = z` adds and then their sum.
 */
export const LENGTH_ORDER = ['h', 'd', 'z'] as const satisfies readonly paint.Length[]
/**
 * The element a length's letter is set as, the one HTML keeps for a symbol
 * standing for a quantity.
 */
export const LETTER_TAG = 'var'

/**
 * Whether `text` is the letter of one of the lengths of `h + d = z`.
 */
export const isLength = (text: string): text is paint.Length => Object.hasOwn(paint.LENGTHS, text)

/**
 * The class that paints a length's letter in that length's color, which a
 * letter carries among words and inside a formula alike.
 */
export const tinted = (length: paint.Length): string => `${LETTER}-${length}`

/**
 * The classes a length's letter carries wherever words set it rather than a
 * drawing.
 */
export const lettered = (length: paint.Length): string => `${LETTER} ${tinted(length)}`

/**
 * The rules a length's letter takes wherever words set it, in KaTeX's math
 * italic at the size KaTeX sets a formula, so a lone letter matches the same
 * letter inside one, and in the text ramp step of the color its slot is painted
 * in. That ramp step holds the 4.5:1 WCAG asks of words, whereas the shown ramp
 * step a drawing's marks take holds the 3:1 of a mark.
 */
export function lettersCss(): string {
  const colors = Object.entries(paint.LENGTHS).map(
    ([length, slot]) => `.${tinted(length as paint.Length)} { color: ${swatch(TEXT[paint.PAINTED[slot]])}; }`
  )
  const letter = `.${LETTER} { font-family: var(--tm-font-math); font-size: var(--tm-formula); font-style: italic; }`
  return [`:root { --tm-font-math: ${MATH}; }`, letter, ...colors].join('\n')
}
