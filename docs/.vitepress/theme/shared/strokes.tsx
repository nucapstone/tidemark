import type { VNode } from 'vue'

import { type Brush, type Screen, strokesOf } from '../../lib/shared/reproduce/tty.ts'

/**
 * The classes each of the 16 ANSI colors gh prints in takes, its bright form
 * drawn as its normal one, and the terminal's own ink for the rest.
 */
const ANSI: Readonly<Record<number, string>> = {
  2  : 'text-celadon-text',
  3  : 'text-apricot-text',
  6  : 'text-link',
  10 : 'text-celadon-text'
}

/**
 * The classes and the style a cell's look `look` draws its run in.
 */
function drawn(look: Brush): { class: (false | string | undefined)[], style: Record<string, string> } {
  const style: Record<string, string> = {}
  if (typeof look.fg === 'string') style.color = look.fg
  if (typeof look.bg === 'string') style.backgroundColor = look.bg
  const ansi = typeof look.fg === 'number' ? ANSI[look.fg] : undefined
  return {
    class : [ansi, look.dim && !look.fg && 'text-quiet', look.bold && 'font-700', look.line && 'underline'],
    style : style
  }
}

/**
 * The runs of one row of a screen, each in the classes and the style its
 * look draws it in.
 */
export const strokes = (cells: Screen['rows'][number]): VNode[] =>
  strokesOf(cells).map(run => <span {...drawn(run.look)}>{run.text}</span>)
