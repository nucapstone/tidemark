import values                             from '@tidemark/kit/manifest.json' with { type: 'json' }
import { Features, type Rule, transform } from 'lightningcss'

import * as paint                  from '../../../../docs/.vitepress/lib/shared/drawing/paint.ts'
import { ContainerRule }           from './container.ts'
import { Declared }                from './declared.ts'
import { MediaRule }               from './media.ts'
import { type Matched, StyleRule } from './style.ts'

/**
 * The custom property of every value the site declares and of every slot a
 * drawing paints from, which is where each one is written out.
 */
const OWN = new Set([
  ...Object.keys(values.properties).map(name => `--tm-${name}`),
  ...[...paint.SLOTS, ...(Object.keys(paint.MIXES) as paint.Mix[])].map(paint.slotted)
])

/**
 * Every rule a list holds, at any depth of the at-rules around it, such as a
 * style rule inside `@container`, each at-rule ahead of the rules it holds.
 */
const everyRule = (rules: readonly Rule[]): Rule[] => rules.flatMap(rule => {
  const inner = 'value' in rule ? (rule.value as { rules?: unknown }).rules : undefined
  return [rule, ...Array.isArray(inner) ? everyRule(inner as Rule[]) : []]
})

/**
 * A sheet's text with its nesting flattened into plain rules, as a reader that
 * takes no nesting reads it.
 */
export const flattened = (css: string): string =>
  transform({ code: Buffer.from(css), filename: 'sheet.css', include: Features.Nesting }).code.toString()

/**
 * Whether `rule` is the block of the cascade layer `name`.
 */
const layered = (rule: Rule, name: string): rule is Extract<Rule, { type: 'layer-block' }> =>
  rule.type === 'layer-block' && rule.value.name?.join('.') === name

/**
 * A stylesheet read once, its nesting flattened, as every style rule, every
 * media rule, and every container rule it sets at any depth, each nested rule
 * read under the whole selector it resolves to.
 */
export class Sheet {
  readonly containers : ContainerRule[]
  readonly framed     : Declared[]
  readonly media      : MediaRule[]
  readonly rules      : StyleRule[]

  private readonly written : readonly Rule[]

  constructor(written: readonly Rule[]) {
    const every     = everyRule(written)
    this.containers = every.flatMap(rule => rule.type === 'container' ? [new ContainerRule(rule.value)] : [])
    this.framed     = every.flatMap(rule => rule.type === 'keyframes' ? rule.value.keyframes : [])
      .flatMap(frame => frame.declarations.declarations ?? [])
      .map(setting => new Declared(setting))
    this.media      = every.flatMap(rule => rule.type === 'media' ? [new MediaRule(rule.value)] : [])
    this.rules      = StyleRule.allIn(every)
    this.written    = written
  }

  /**
   * Parses `css` once, flattening its nesting before it reads the rules.
   */
  static read(css: string): Sheet {
    let written: readonly Rule[] = []
    transform({
      code     : Buffer.from(flattened(css)),
      filename : 'sheet.css',
      visitor  : { StyleSheet: ({ rules }) => { written = rules } }
    })
    return new Sheet(written)
  }

  /**
   * Every attribute a rule's selectors match on, beside the value each asks for.
   */
  get attributes(): Matched[] {
    return this.rules.flatMap(rule => rule.attributes)
  }

  /**
   * Every class a rule's selectors ask an element to carry.
   */
  get classes(): Set<string> {
    return new Set(this.rules.flatMap(rule => rule.classes))
  }

  /**
   * Every length, stroke width, time, curve, color, and step of a scale a
   * declaration writes out rather than reads, and every step of a scale a
   * keyframe does, beside the property writing it, leaving out the custom
   * property of each value the site declares and of each slot a drawing paints
   * from.
   */
  get literals(): string[] {
    return this.rules.flatMap(rule => rule.declared)
      .filter(declared => !OWN.has(declared.name))
      .flatMap(declared => declared.written)
      .concat(this.framed.flatMap(declared => declared.steps.map(step => `${declared.name}: ${step}`)))
  }

  /**
   * Every custom property a declaration reads.
   */
  get reads(): Set<string> {
    return new Set(this.rules.flatMap(rule => rule.reads))
  }

  /**
   * Every class a rule names inside a media query on the reader's color scheme.
   */
  get schemed(): Set<string> {
    return new Set(this.media.filter(media => media.schemed)
      .flatMap(media => media.rules)
      .flatMap(rule => rule.classes))
  }

  /**
   * Every literal time a transition, an animation, or a custom property
   * declares, beside the property that declares it, where a time read from a
   * custom property is not a literal.
   */
  get times(): string[] {
    return this.rules.flatMap(rule => rule.declared)
      .filter(declared => /^(?:animation|transition|--)/u.test(declared.name))
      .flatMap(declared => declared.times.map(time => `${declared.name}: ${time}`))
  }

  /**
   * The sheet with every media rule left out, so a reading takes what a page
   * sets under no query.
   */
  get unqueried(): Sheet {
    return new Sheet(this.written.filter(rule => rule.type !== 'media'))
  }

  /**
   * Every custom property the sheet leaves unset through `initial` inside a
   * media rule, beside the features each query the rule lists asks about.
   */
  get unset(): { names: string[], queries: string[][] }[] {
    return this.media.map(media => ({ names: media.unset, queries: media.queries }))
      .filter(({ names }) => names.length)
  }

  /**
   * Every width the media rules ask about, such as `40rem`, a range reading its
   * two ends.
   */
  get widths(): string[] {
    return this.media.flatMap(media => media.widths)
  }

  /**
   * What the rules naming every one of `names` set, by the name each
   * declaration carries, in the order the sheet sets them.
   *
   * Args:
   *   names: The classes, or element types such as `a`, a rule has to name.
   */
  declaredFor(...names: string[]): Record<string, Declared> {
    return Object.fromEntries(this.rules.filter(rule => rule.names(...names))
      .flatMap(rule => rule.declared)
      .map(declared => [declared.name, declared]))
  }

  /**
   * What each reading of the custom property `name` falls back on, as the
   * properties that fallback reads, beside each class its rule names, in the
   * order the sheet sets them.
   */
  fallbacksOf(name: string): [string, string[]][] {
    return this.rules.flatMap(rule => rule.declared.flatMap(declared => declared.fallbacksOf(name))
      .flatMap(ground => rule.classes.map((named): [string, string[]] => [named, ground])))
  }

  /**
   * Every rule but those the cascade layer `name` holds, as a sheet of their
   * own.
   */
  outside(name: string): Sheet {
    return new Sheet(this.written.filter(rule => !layered(rule, name)))
  }

  /**
   * Every class named by the rules whose declarations read the custom property
   * `name`.
   */
  readersOf(name: string): Set<string> {
    return new Set(this.rules.filter(rule => rule.reads.includes(name)).flatMap(rule => rule.classes))
  }
}
