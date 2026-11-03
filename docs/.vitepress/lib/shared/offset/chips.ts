import * as svg from '@tidemark/kit/drawing'

import { WIDGETS } from '../identity/schemas.ts'

import type { Hue } from './drawn.ts'

/**
 * A step of the type scale, as the utility setting it names it.
 */
type Step = 'text-12' | 'text-15'

/**
 * How far each glyph of the mono face advances, as a share of its size.
 */
const ADVANCE = WIDGETS.title.chip.glyph
/**
 * The room between a name and the value set on its line.
 */
const GAP = 7
/**
 * The mono face a value is set in, which no utility names.
 */
const MONO = 'font-family: var(--vp-font-family-mono)'
/**
 * The step a chip's name is set at.
 */
const NAMED = 'text-12'
/**
 * The room at each end of a chip, in the units of the drawing.
 */
const PAD = 9
/**
 * How far the small capitals space each glyph past its advance, as a share of
 * its size.
 */
const SPACED = 0.1
/**
 * How tall a chip stands, in the units of the drawing.
 */
export const TALL = 26
/**
 * The radius a chip's corners turn on, in the units of the drawing.
 */
const TURNED = 8
/**
 * The step a chip's value is set at.
 */
const WORTH = 'text-15'

/**
 * How wide `words` set in the small capitals at `step` stand.
 */
const capped = (words: string, step: Step): number =>
  (words.length * (ADVANCE + SPACED) - SPACED) * sized(step)

/**
 * How wide `figures` set in the mono face at `step` stand.
 */
const figured = (figures: string, step: Step): number => figures.length * ADVANCE * sized(step)

/**
 * The size the type scale's `step` sets, in the units of the drawing.
 */
const sized = (step: Step): number => Number(step.slice('text-'.length))

/**
 * The ground the kit's Menu chip takes over `box`, its corners turned as a
 * chip's are: the raised ground, `hue` tinting it, and a ring of `hue` that
 * thickens while the part it marks is shown.
 */
export const tinted = ([x, y, width, height]: svg.Box, hue: Hue): string[] => {
  const box = { height, rx: TURNED, width, x, y }
  return [
    svg.el('rect', { ...box, class: 'fill-raised' }),
    svg.el('rect', { ...box, class: `opacity-15 ${hue.fill}` }),
    svg.el('rect', { ...box, class: `fill-none stroke-1 group-data-lit:stroke-2 ${hue.stroke}` })
  ]
}

/**
 * A chip in the look of the kit's Menu chip, its name in small capitals in
 * the hue of what it names, tinted with that hue inside a ring of it, and its
 * value beside the name where it carries one, laid out once and drawn wherever
 * a drawing places it.
 */
export class Chipped {
  readonly hue   : Hue
  readonly label : string
  readonly value : string | null

  constructor(hue: Hue, label: string, value: string | null = null) {
    this.hue   = hue
    this.label = label
    this.value = value
  }

  /**
   * How wide the chip stands, its name and its value on one line between the
   * room at its ends.
   */
  get width(): number {
    const { label, value } = this
    return 2 * PAD + capped(label, NAMED) + (value ? GAP + figured(value, WORTH) : 0)
  }

  /**
   * The chip with its left edge at `x` and its middle at `y`, or its right
   * edge or its middle at `x` as `anchor` names.
   */
  at([x, y]: svg.Point, anchor: 'end' | 'middle' | 'start' = 'start'): string {
    const { hue, label, value, width } = this
    const left    = anchor === 'start' ? x : anchor === 'end' ? x - width : x - width / 2
    const central = { 'dominant-baseline': 'central' }
    return svg.el('g', {}, [
      ...tinted([left, y - TALL / 2, width, TALL], hue),
      svg.words(label, { ...central, 'class': `tm-caps ${NAMED} ${hue.text}`, 'x': left + PAD, 'y': y }),
      ...value
        ? [svg.words(value, {
          ...central,
          'class' : `fill-ink tabular-nums ${WORTH}`,
          'style' : MONO,
          'x'     : left + PAD + capped(label, NAMED) + GAP,
          'y'     : y
        })]
        : []
    ])
  }
}
