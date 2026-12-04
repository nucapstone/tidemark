import { type Held, attributeOf, runsIn } from '../harness/markup.ts'
import { ZERO, declaredIn }               from './declared.ts'

/**
 * How many opacities a run of sibling marks steps through to read as worked out
 * per line.
 */
const RAMP = 3

/**
 * The opacity one element writes out, in its `style` attribute or as an SVG
 * `opacity` attribute.
 */
const opacitiesOf = ({ node }: Held): string[] => {
  const attribute = attributeOf(node, 'opacity')
  return [attributeOf(node, 'style') ?? '', attribute === undefined ? '' : `opacity: ${attribute}`]
    .flatMap(declaredIn)
    .flatMap(one => one.opacities)
    .filter(value => !ZERO.test(value))
}

/**
 * Every opacity a page writes flat, leaving out a run of sibling marks stepping
 * through at least `RAMP` values, which a widget works out per line.
 */
export function flatOpacitiesIn(markup: string): string[] {
  return runsIn(markup).map(run => run.flatMap(opacitiesOf))
    .filter(written => new Set(written).size < RAMP)
    .flat()
}
