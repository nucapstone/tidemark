import type { ContainerCondition, MediaFeatureComparison, Rule } from 'lightningcss'

import { valuesIn }  from './declared.ts'
import { StyleRule } from './style.ts'

type Contained = Extract<Rule, { type: 'container' }>['value']

/**
 * The sign a sheet writes for each comparison a range of sizes makes.
 */
const SIGNS: Readonly<Record<MediaFeatureComparison, string>> = {
  'equal'              : '=',
  'greater-than'       : '>',
  'greater-than-equal' : '>=',
  'less-than'          : '<',
  'less-than-equal'    : '<='
}

/**
 * Every size a container condition asks about, however deep in `and`, `or`,
 * and `not` it sits, a one-sided range as the parser turns it, such as
 * `height < 3lh` for `(3lh > height)`, any other feature by its name alone, and
 * each one a `not` negates written after that `not`.
 */
const sizesOf = (condition: ContainerCondition | null | undefined): string[] => {
  if (condition?.type === 'feature') {
    const { value: feature } = condition
    return [feature.type === 'range'
      ? `${String(feature.name)} ${SIGNS[feature.operator]} ${valuesIn(feature.value).join(' ')}`
      : String(feature.name)]
  }
  if (condition?.type === 'not') return sizesOf(condition.value).map(size => `not ${size}`)
  return condition?.type === 'operation' ? condition.conditions.flatMap(sizesOf) : []
}

/**
 * One container rule, read once, as each size its condition asks about and the
 * style rules it holds.
 */
export class ContainerRule {
  readonly rules : StyleRule[]
  readonly sizes : string[]

  constructor(rule: Contained) {
    this.rules = rule.rules.flatMap(inner => inner.type === 'style' ? [new StyleRule(inner.value)] : [])
    this.sizes = sizesOf(rule.condition)
  }
}
