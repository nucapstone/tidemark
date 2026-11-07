import { type VNode } from 'vue'

import { LETTER_TAG, lettered } from '../../../../lib/shared/drawing/letters.ts'
import { type Focus, type Length } from '../../../../lib/shared/drawing/paint.ts'

/**
 * The quantities of h_S − h_g = (h_S + d) − z: the satellite's height of the
 * water h_S in h's hue, the gauge's height of it h_g in d's hue, where
 * h_g + d = z, the gauge's distance d down to the water, and the sensor's
 * elevation z a survey fixes.
 */
const QUANTITIES: Readonly<Record<'d' | 'hg' | 'hS' | 'z', { length: Length, letter: string, sub?: string }>> = {
  d  : { length: 'd', letter: 'd' },
  hg : { length: 'd', letter: 'h', sub: 'g' },
  hS : { length: 'h', letter: 'h', sub: 'S' },
  z  : { length: 'z', letter: 'z' }
}

export type Term = keyof typeof QUANTITIES

/**
 * The difference the chart draws and the equation it equals, each part a
 * quantity or an operator.
 */
export const DIFFERENCE: readonly string[] = ['hS', '−', 'hg']
const EQUATION: readonly string[] = [...DIFFERENCE, '=', '(', 'hS', '+', 'd', ')', '−', 'z']

const isTerm = (part: string): part is Term => Object.hasOwn(QUANTITIES, part)

/**
 * The share of the letter's size a subscript is set at and how far it drops,
 * in a drawing as numbers and among words as the declared steps nearest them,
 * the drop a share of the subscript's own size.
 */
const SUB = { drop: 0.3, size: 0.62 } as const
const SUB_CLASS = 'relative top-em-0.5 align-baseline text-em-0.62'

/**
 * The term each source enters through. Water moving between the readings
 * enters no one term, since it is the two readings standing for different
 * water.
 */
export const TERM: Record<Focus, Term | null> = {
  gauge     : 'd',
  height    : 'z',
  satellite : 'hS',
  water     : null
}

/**
 * The terms each source moves: its own, and h_g wherever the gauge's height
 * carries it, as h_g + d = z.
 */
export const MOVES: Record<Focus, readonly Term[]> = {
  gauge     : ['d', 'hg'],
  height    : ['z', 'hg'],
  satellite : ['hS'],
  water     : ['hS', 'hg']
}

/**
 * A quantity's letter and its subscript among words, the subscript dropped and
 * shrunk by those shares.
 */
export const quantity = (term: Term): (VNode | string)[] => {
  const { letter, sub } = QUANTITIES[term]
  return sub
    ? [letter, <sub class={SUB_CLASS}>{sub}</sub>]
    : [letter]
}

/**
 * The same quantity as the tspans of a drawing's text set at `size`, the
 * subscript dropped and the baseline restored after it.
 */
export const quantitySpans = (term: Term, size: number): VNode[] => {
  const { letter, sub } = QUANTITIES[term]
  return sub
    ? [<tspan>{letter}</tspan>, <tspan dy={size * SUB.drop} font-size={size * SUB.size}>{sub}</tspan>, <tspan dy={-size * SUB.drop} />]
    : [<tspan>{letter}</tspan>]
}

/**
 * An operator, a parenthesis, or a sign, upright in the body face and quiet.
 */
const UPRIGHT = 'font-text not-italic'

/**
 * The parts of `parts` as a drawing's tspans at `size`, each quantity in the
 * math italic and each operator upright between spaces.
 */
export const formulaSpans = (parts: readonly string[], size: number): VNode[] =>
  parts.flatMap(part => isTerm(part) ? quantitySpans(part, size) : [<tspan class={[UPRIGHT, 'fill-quiet']}>{` ${part} `}</tspan>])

/**
 * One quantity set as the site sets a length's letter among words, in its own
 * hue.
 */
const Letter = ({ quiet, term }: { quiet: boolean, term: Term }): VNode => {
  const Tag = LETTER_TAG
  return (
    <Tag class={[lettered(QUANTITIES[term].length), 'duration-settle motion-safe:transition-opacity', quiet ? 'opacity-45' : '']}>
      {quantity(term)}
    </Tag>
  )
}

const op = (sign: string): VNode => <span class={[UPRIGHT, 'px-em-0.2 text-formula text-quiet']}>{sign}</span>

/**
 * h_S − h_g = (h_S + d) − z, every quantity outside `lit` set back while one is
 * given, centered, or from the left edge of its column with `start`.
 */
export const Equation = ({ lit, start = false }: { lit?: readonly Term[], start?: boolean }): VNode => (
  <p aria-label='h sub S minus h sub g equals h sub S plus d, minus z' class={['m-0 flex flex-wrap items-baseline', start ? 'justify-start' : 'justify-center']} role='img'>
    {EQUATION.map(part => isTerm(part) ? <Letter quiet={lit !== undefined && !lit.includes(part)} term={part} /> : op(part))}
  </p>
)
