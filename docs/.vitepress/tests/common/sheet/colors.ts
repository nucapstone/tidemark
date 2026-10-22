import { type Color, formatHex8, parse } from 'culori'
import type { RGBColor }                 from 'lightningcss'

import { picked } from './parsed.ts'

/**
 * A color as `colorsIn` writes one whose alpha is nothing, which paints
 * nothing, such as `transparent`.
 */
export const CLEAR = /00$/u
/**
 * The mode `culori` reads each color space in, under the type the parser
 * gives a color written in that space.
 */
const SPACES: Readonly<Record<string, string>> = {
  'a98-rgb'      : 'a98',
  'display-p3'   : 'p3',
  'lab'          : 'lab',
  'lch'          : 'lch',
  'oklab'        : 'oklab',
  'oklch'        : 'oklch',
  'prophoto-rgb' : 'prophoto',
  'rec2020'      : 'rec2020',
  'srgb'         : 'rgb',
  'srgb-linear'  : 'lrgb',
  'xyz-d50'      : 'xyz50',
  'xyz-d65'      : 'xyz65'
}

/**
 * Every color a parsed value holds at any depth, in order, as its eight-digit
 * hex in sRGB, such as each stop of a gradient, whichever color space it is
 * written in, and a color a token run names, such as `red` beside a `var()`.
 */
export const colorsIn = (value: unknown): string[] => picked(value, node => {
  const { alpha, b, g, r, type } = node as RGBColor
  if (type === 'rgb') return formatHex8({ alpha, b: b / 255, g: g / 255, mode: 'rgb', r: r / 255 })
  if (type === 'ident' && typeof node.value === 'string' && node.value !== 'transparent') {
    return formatHex8(parse(node.value))
  }
  const mode = SPACES[type as string]
  return mode === undefined ? undefined : formatHex8({ ...node, mode } as Color)
})
