import type { MediaCondition, MediaQuery, Rule } from 'lightningcss'

import { valuesIn }  from './declared.ts'
import { StyleRule } from './style.ts'

type Queried = Extract<Rule, { type: 'media' }>['value']

/**
 * Every feature a media condition asks about, beside the value it asks for
 * where it names one, however deep in `and`, `or`, and `not` it sits, each one
 * a `not` negates written after that `not`.
 */
const featuresOf = (condition: MediaCondition | null | undefined): string[] => {
  if (condition?.type === 'feature') {
    const { value: feature } = condition
    return [feature.type === 'plain' && feature.value.type === 'ident'
      ? `${String(feature.name)}: ${feature.value.value}`
      : String(feature.name)]
  }
  if (condition?.type === 'not') return featuresOf(condition.value).map(feature => `not ${feature}`)
  return condition?.type === 'operation' ? condition.conditions.flatMap(featuresOf) : []
}

/**
 * One query a media rule lists, as the media type it narrows to and the
 * features it asks about, each written after the `not` negating the whole
 * query, so two queries a comma lists read apart from one query joining both.
 */
const queryOf = (query: MediaQuery): string[] => {
  const asked = [...query.mediaType === 'all' ? [] : [query.mediaType], ...featuresOf(query.condition)]
  return query.qualifier === 'not' ? asked.map(feature => `not ${feature}`) : asked
}

/**
 * Every width a media condition asks about, however deep in `and`, `or`, and
 * `not` it sits.
 */
const widthsOf = (condition: MediaCondition | null | undefined): string[] => {
  if (condition?.type === 'feature') {
    return String(condition.value.name).endsWith('width') ? valuesIn(condition.value) : []
  }
  if (condition?.type === 'not') return widthsOf(condition.value)
  return condition?.type === 'operation' ? condition.conditions.flatMap(widthsOf) : []
}

/**
 * One media rule, read once, as each query it lists, the widths those queries
 * ask about, and the style rules it holds.
 */
export class MediaRule {
  readonly queries : string[][]
  readonly rules   : StyleRule[]
  readonly widths  : string[]

  constructor(rule: Queried) {
    this.queries = rule.query.mediaQueries.map(queryOf)
    this.rules   = rule.rules.flatMap(inner => inner.type === 'style' ? [new StyleRule(inner.value)] : [])
    this.widths  = rule.query.mediaQueries.flatMap(query => widthsOf(query.condition))
  }

  /**
   * Whether a query the rule lists asks about the reader's color scheme.
   */
  get schemed(): boolean {
    return this.queries.flat().some(feature => feature.includes('prefers-color-scheme'))
  }

  /**
   * Every custom property the rule leaves unset through `initial`.
   */
  get unset(): string[] {
    return this.rules.flatMap(inner => inner.declared)
      .filter(declared => declared.unset)
      .map(({ name }) => name)
  }
}
