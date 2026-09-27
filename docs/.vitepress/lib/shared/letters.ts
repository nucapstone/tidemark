import * as paint       from './paint.ts'
import { TEXT, paired } from './palette.ts'

const LETTER = 'tm-length'

/**
 * The classes a length's letter carries wherever words set it rather than a
 * drawing.
 */
export const lettered = (length: paint.Length): string => `${LETTER} ${LETTER}-${length}`

/**
 * The rules a length's letter takes wherever words set it, in the italic of the
 * drawings' serif and in the text step of the color its slot is painted in.
 * That step holds the 4.5:1 WCAG asks of words, whereas the shown step a
 * drawing's marks take holds the 3:1 of a mark.
 */
export function lettersCss(): string {
  const colors = Object.entries(paint.LENGTHS)
    .map(([length, slot]) => `.${LETTER}-${length} { color: ${paired(TEXT[paint.PAINTED[slot]])}; }`)
  return [`.${LETTER} { font-family: ${paint.FONTS.serif}; font-style: italic; }`, ...colors].join('\n')
}
