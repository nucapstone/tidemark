import type { Rule, Selector, SelectorComponent } from 'lightningcss'

import { Declared } from './declared.ts'

export interface Matched {
  name  : string
  value : string | undefined
}

type Styled = Extract<Rule, { type: 'style' }>['value']

type Specificity = [number, number, number]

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
 * How specific a selector is, as its count of ids, of classes, attributes, and
 * states, and of element types, where a `:not()`, an `:is()`, or a `:has()`
 * counts as its most specific argument and a `:where()` counts nothing, as
 * Selectors Level 4 sets out.
 */
const specificityOf = (selector: Selector): Specificity => selector.map(part => {
  if (part.type === 'id') return [1, 0, 0] as Specificity
  if (part.type === 'class' || part.type === 'attribute') return [0, 1, 0] as Specificity
  if (part.type === 'type' || part.type === 'pseudo-element') return [0, 0, 1] as Specificity
  if (part.type !== 'pseudo-class' || part.kind === 'where') return [0, 0, 0] as Specificity
  if ('of' in part && part.of) return added([0, 1, 0], mostOf(part.of.map(specificityOf)))
  return 'selectors' in part ? mostOf(nestedIn(part).map(specificityOf)) : [0, 1, 0] as Specificity
}).reduce<Specificity>(added, [0, 0, 0])

/**
 * Two counts of specificity summed, ids to ids, classes to classes, and element
 * types to element types.
 */
const added = ([a, b, c]: Specificity, [x, y, z]: Specificity): Specificity => [a + x, b + y, c + z]

/**
 * How far `one` stands above `other` in specificity, comparing ids first,
 * then classes, then element types, below zero where it stands under it.
 */
const compared = (one: Specificity, other: Specificity): number =>
  one[0] - other[0] || one[1] - other[1] || one[2] - other[2]

/**
 * The most specific of `counts`.
 */
const mostOf = (counts: readonly Specificity[]): Specificity => counts.reduce<Specificity>((most, one) =>
  compared(one, most) > 0 ? one : most, [0, 0, 0])

/**
 * Every state a selector asks an element to be in, such as `hover`, reading
 * inside `:is()` and leaving out those a `:not()` asks it to lack.
 */
const statesOf = (selector: Selector): string[] => selector.flatMap(part => {
  if (part.type !== 'pseudo-class' || part.kind === 'not') return []
  return 'selectors' in part ? nestedIn(part).flatMap(statesOf) : [part.kind]
})

/**
 * Every state a `:not()` in a selector asks an element to lack, such as
 * `hover`.
 */
const unwantedBy = (selector: Selector): string[] => selector.flatMap(part =>
  part.type === 'pseudo-class' && part.kind === 'not'
    ? nestedIn(part).flatMap(statesOf)
    : nestedIn(part).flatMap(unwantedBy))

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
   * Every state a selector of the rule asks an element to be in, such as
   * `hover`, once for each selector asking it.
   */
  get states(): string[] {
    return this.selectors.flatMap(statesOf)
  }

  /**
   * Whether the rule's most specific selector outranks every selector of
   * `other`, so its declarations win where that selector and any of `other`'s
   * match one element.
   */
  outranks(other: StyleRule): boolean {
    const [ours, theirs] = [this, other].map(rule => mostOf(rule.selectors.map(specificityOf)))
    return compared(ours!, theirs!) > 0
  }

  /**
   * Each declaration of the rule under the name the parser files it under.
   */
  get setting(): Record<string, Declared> {
    return Object.fromEntries(this.declared.map(one => [one.name, one]))
  }

  /**
   * Every custom property the rule's declarations read.
   */
  get reads(): string[] {
    return this.declared.flatMap(declared => declared.reads)
  }

  /**
   * Whether one selector of the rule names every one of `names`, each a class,
   * an element type such as `a`, or an attribute written in its brackets, such
   * as `[data-switch-thumb]`, whatever value the selector asks of it.
   */
  names(...names: string[]): boolean {
    return this.selectors.some(selector => names.every(name => classesOf(selector).includes(name)
      || selector.some(part => part.type === 'type' && part.name === name)
      || matchedBy(selector).some(matched => `[${matched.name}]` === name)))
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

  /**
   * Every state a `:not()` in a selector of the rule asks an element to lack,
   * such as `hover`.
   */
  get unwanted(): string[] {
    return this.selectors.flatMap(unwantedBy)
  }
}
