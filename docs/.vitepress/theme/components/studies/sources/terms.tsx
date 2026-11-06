import { type VNode } from 'vue'

import { LETTER_TAG, lettered } from '../../../../lib/shared/drawing/letters.ts'
import { type Focus, type Length } from '../../../../lib/shared/drawing/paint.ts'

/**
 * The term of h − L = (h + d) − z each source enters through, in the site's
 * meanings, where the satellite reads the water's height h, the gauge reads the
 * distance d down to it, and a survey fixes the sensor's elevation z, so the
 * gauge's level is L = z − d. Water moving between the readings enters no one
 * term, since it is the two readings standing for different water.
 */
export const TERM: Record<Focus, Length | null> = {
  gauge     : 'd',
  height    : 'z',
  satellite : 'h',
  water     : null
}

/**
 * The faces the equation sets its operators in, KaTeX's own, as the page's
 * sums are set.
 */
const OP = { fontFamily: 'KaTeX_Main' }
const ITALIC = { fontFamily: 'var(--tm-font-math)', fontStyle: 'italic' }

/**
 * One length's letter, set as the site sets it among words, in its own hue.
 */
const Letter = ({ length, quiet = false }: { length: Length, quiet?: boolean }): VNode => {
  const Tag = LETTER_TAG
  return <Tag class={[lettered(length), 'duration-settle motion-safe:transition-opacity', quiet ? 'opacity-45' : '']}>{length}</Tag>
}

/**
 * The gauge's level, which the site draws no hue for, in the math italic.
 */
const Level = ({ quiet = false }: { quiet?: boolean }): VNode => (
  <var class={['text-ink not-italic duration-settle motion-safe:transition-opacity', quiet ? 'opacity-45' : '']} style={{ ...ITALIC, fontSize: 'var(--tm-formula)' }}>L</var>
)

const op = (sign: string): VNode => <span class='px-em-0.2 text-ink' style={{ ...OP, fontSize: 'var(--tm-formula)' }}>{sign}</span>

/**
 * The letters of h − L = (h + d) − z each source moves: its own term, and L
 * wherever the gauge's level carries it, as L = z − d.
 */
export const MOVES: Record<Focus, readonly string[]> = {
  gauge     : ['d', 'L'],
  height    : ['z', 'L'],
  satellite : ['h'],
  water     : ['h', 'L']
}

/**
 * h − L = (h + d) − z, every letter outside `lit` set back while one is given,
 * centered, or from the left edge of its column with `start`.
 */
export const Equation = ({ lit, start = false }: { lit?: readonly string[], start?: boolean }): VNode => {
  const dim = (letter: string): boolean => lit !== undefined && !lit.includes(letter)
  return (
    <p aria-label='h minus L equals h plus d, minus z' class={['m-0 flex flex-wrap items-baseline', start ? 'justify-start' : 'justify-center']} role='img'>
      <Letter length='h' quiet={dim('h')} />{op('\u2212')}<Level quiet={dim('L')} />
      {op('=')}{op('(')}<Letter length='h' quiet={dim('h')} />{op('+')}<Letter length='d' quiet={dim('d')} />{op(')')}{op('\u2212')}<Letter length='z' quiet={dim('z')} />
    </p>
  )
}
