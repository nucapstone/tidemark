import type { Rule, Selector, SelectorComponent } from 'lightningcss'

import { Declared } from './declared.ts'

export interface Matched {
  name  : string
  value : string | undefined
}

type Styled = Extract<Rule, { type: 'style' }>['value']

/**
 * Every class a selector asks an element to carry, leaving out those a `:not()`
 * asks it to lack.
 */
const classesOf = (selector: Selector): string[] => selector.flatMap(part => {
  if (part.type === 'class') return [part.name]
  return part.type === 'pseudo-class' && part.kind === 'not' ? [] : nestedIn(part).flatMap(classesOf)
})

const matchedBy = (selector: Selector): Matched[] => selector.flatMap(part =>
  part.type === 'attribute'
    ? [{ name: part.name, value: part.operation?.value }]
    : nestedIn(part).flatMap(matchedBy))

/**
 * Every attribute a `:not()` in a selector asks an element to lack, beside the
 * value it asks for.
 */
const negatedBy = (selector: Selector): Matched[] => selector.flatMap(part =>
  part.type === 'pseudo-class' && part.kind === 'not'
    ? nestedIn(part).flatMap(matchedBy)
    : nestedIn(part).flatMap(negatedBy))

// A bare `:host` carries a null selector list where lightningcss types the field as an array.
const nestedIn = (part: SelectorComponent): Selector[] =>
  'selectors' in part ? (part.selectors as Selector[] | null) ?? [] : []

/**
 * Each compound of a selector, the parts its combinators stand between.
 */
const compoundsOf = (selector: Selector): Selector[] => {
  const cuts = [-1, ...selector.flatMap((part, at) => part.type === 'combinator' ? [at] : []), selector.length]
  return cuts.slice(1).map((cut, at) => selector.slice(cuts[at]! + 1, cut))
}

/**
 * Every state a selector asks an element to be in, such as `hover`, reading
 * inside `:is()` and leaving out those a `:not()` asks it to lack.
 */
const statesOf = (selector: Selector): string[] => selector.flatMap(part => {
  if (part.type !== 'pseudo-class' || part.kind === 'not') return []
  return 'selectors' in part ? nestedIn(part).flatMap(statesOf) : [part.kind]
})

/**
 * One style rule, read once, as its selectors, the classes they ask an element
 * to carry, and every declaration it makes, the parser holding the
 * `!important` ones apart from the rest.
 */
export class StyleRule {
  readonly classes   : string[]
  readonly declared  : Declared[]
  readonly selectors : Selector[]

  constructor(rule: Styled) {
    const { declarations = [], importantDeclarations = [] } = rule.declarations ?? {}
    this.selectors = rule.selectors
    this.classes   = rule.selectors.flatMap(classesOf)
    this.declared  = [...declarations, ...importantDeclarations].map(setting => new Declared(setting))
  }

  /**
   * Reads every style rule `rules` holds at its own depth, each once.
   */
  static allIn(rules: readonly Rule[]): StyleRule[] {
    return rules.flatMap(rule => rule.type === 'style' ? [new StyleRule(rule.value)] : [])
  }

  /**
   * Every attribute a selector of the rule matches on, beside the value it asks
   * for.
   */
  get attributes(): Matched[] {
    return this.selectors.flatMap(matchedBy)
  }

  /**
   * Every attribute a `:not()` in a selector of the rule asks an element to
   * lack, beside the value it asks for.
   */
  get lacked(): Matched[] {
    return this.selectors.flatMap(negatedBy)
  }

  /**
   * Every custom property the rule's declarations read.
   */
  get reads(): string[] {
    return this.declared.flatMap(declared => declared.reads)
  }

  /**
   * Whether one selector of the rule names every one of `names`, each a class
   * or an element type such as `a`.
   */
  names(...names: string[]): boolean {
    return this.selectors.some(selector => names.every(name => classesOf(selector).includes(name)
      || selector.some(part => part.type === 'type' && part.name === name)))
  }

  /**
   * Every state a selector of the rule naming `on` and every one of `names`
   * asks the element carrying the class `on` to be in, where the rule sets
   * `property`.
   */
  statesSetting(property: string, on: string, ...names: string[]): string[] {
    if (!this.declared.some(one => one.name === property)) return []
    return this.selectors.filter(selector => [on, ...names].every(name => classesOf(selector).includes(name)))
      .flatMap(compoundsOf)
      .filter(compound => classesOf(compound).includes(on))
      .flatMap(statesOf)
  }
}
