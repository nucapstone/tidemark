import { type Color, clampRgb, converter }                                                                   from 'culori'
import { type CssColor, type Declaration, Features, type Rule, type Selector, type TokenOrValue, transform } from 'lightningcss'

import values                from '../../../rendered/values.json' with { type: 'json' }
import * as paint            from '../../drawing/paint.ts'
import { PALETTE, property } from '../../identity/palette.ts'

/**
 * The colors one group of a card's marks is painted with, by the slot each
 * names.
 */
export type Slots = Readonly<Partial<Record<paint.Slot, string>>>

/**
 * One rule of a sheet setting declarations on what its selectors match.
 */
type Styled = Extract<Rule, { type: 'style' }>

/**
 * The class `.dark` the site's sheet sets its dark scheme's variants under,
 * whose rules a card on its night ground takes.
 */
const DARK = 'dark'
/**
 * Every value the site's rules read beyond their slots, under the custom
 * property the site declares it as.
 */
const DECLARED: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(values.properties).map(([name, value]) => [property(name), value])
)
/**
 * The color each slot takes on the dark scheme, which every card stands on.
 */
const NIGHT_SLOTS: Readonly<Record<paint.Slot, string>> = Object.fromEntries(
  paint.SLOTS.map(slot => [slot, PALETTE[paint.PAINTS.dark[slot]]])
) as Record<paint.Slot, string>
/**
 * The color space culori names for each one lightningcss reads a color in.
 */
const MODES = {
  'a98-rgb'      : 'a98',
  'display-p3'   : 'p3',
  'lab'          : 'lab',
  'lch'          : 'lch',
  'oklab'        : 'oklab',
  'oklch'        : 'oklch',
  'prophoto-rgb' : 'prophoto',
  'rec2020'      : 'rec2020',
  'rgb'          : 'rgb',
  'srgb'         : 'rgb',
  'srgb-linear'  : 'lrgb',
  'xyz-d50'      : 'xyz50',
  'xyz-d65'      : 'xyz65'
} as const
/**
 * The prefix each class a card paints a group of its marks under takes.
 */
const SCOPE = 'tm-painted'
/**
 * The custom property each slot is read from, which each group of a card's
 * marks sets for itself rather than any rule of the site's sheet.
 */
const SLOTTED = new Set(paint.SLOTS.map(paint.slotted))
/**
 * The word a custom property no rule declares is read as, so each declaration
 * reading one is left out, as a browser leaves it unset.
 */
const UNSET = 'tm-unset'

/**
 * Each class `markup` names on any element.
 */
const classesIn = (markup: string): Set<string> =>
  new Set([...markup.matchAll(/class="([^"]*)"/gu)].flatMap(([, named]) => named!.split(' ')))


/**
 * The tokens each custom property the site's built sheet declares on its root
 * parses to, those it declares under the dark scheme over the rest.
 */
function rootedIn(rules: readonly Rule[], found = new Map<string, TokenOrValue[]>()): Map<string, TokenOrValue[]> {
  for (const rule of rules) {
    if (rule.type === 'layer-block' || rule.type === 'supports') rootedIn(rule.value.rules, found)
    else if (rule.type === 'style' && rule.value.selectors.every(rooting)) {
      const dark = rule.value.selectors.some(selector => selector.some(part => part.type === 'class'))
      for (const declared of rule.value.declarations?.declarations ?? []) {
        if (declared.property === 'custom' && (dark || !found.has(declared.value.name))) found.set(declared.value.name, declared.value.value)
      }
    }
  }
  return found
}

/**
 * Each rule of `kept` reading a custom property a mark's own classes declare
 * beyond the slots, under the chain declaring it and with the value it
 * declares read in, as a mark's custom property reaches every mark inside it.
 */
function carried(kept: readonly Styled[]): Styled[] {
  const declared  = (rule: Styled): Declaration[] => rule.value.declarations?.declarations ?? []
  const providing = kept.filter(rule => declared(rule).length > 0 && declared(rule).every(one => one.property === 'custom'))
  return kept.flatMap(rule => providing.flatMap(provider => {
    const provided = new Map(declared(provider).flatMap(one => one.property === 'custom' && !SLOTTED.has(one.value.name)
      ? [[one.value.name, one.value.value]] as const
      : []))
    const read     = [...provided.keys()].some(name => JSON.stringify(rule.value.declarations).includes(`"ident":"${name}"`))
    return read && rule !== provider ? [{
      ...rule,
      value: {
        ...rule.value,
        declarations : readIn(rule.value.declarations, provided),
        selectors    : provider.value.selectors.flatMap(declaring => rule.value.selectors.map(reading => joined(declaring, reading)))
      }
    }] : []
  }))
}

/**
 * Each chain of classes `selector` names, after the variant the dark scheme
 * sets it under, with each `:is()` read as each selector it names.
 */
function chains(selector: Selector): Selector[] {
  const [first, combinator] = selector
  const rest = first?.type === 'pseudo-class' && first.kind === 'where' && combinator?.type === 'combinator'
    ? selector.slice(2)
    : selector
  return rest.reduce<Selector[]>((made, part) => {
    const options = part.type === 'pseudo-class' && part.kind === 'is' ? part.selectors : [[part]]
    return made.flatMap(head => options.map(option => head.concat(option)))
  }, [[]])
}

/**
 * The selector for what `reading` matches inside a mark `declaring` matches,
 * or on that mark itself where `reading` opens on classes `declaring` carries.
 */
function joined(declaring: Selector, reading: Selector): Selector {
  const opening = reading.findIndex(part => part.type === 'combinator')
  const head    = reading.slice(0, opening === -1 ? reading.length : opening)
  const opens   = declaring.every(part => part.type === 'class')
    && head.every(part => part.type === 'class' && declaring.some(one => one.type === 'class' && one.name === part.name))
  return opens ? [...declaring, ...reading.slice(head.length)] : [...declaring, { type: 'combinator', value: 'descendant' }, ...reading]
}

/**
 * The rules among `rules` painting only marks carrying classes `markup`
 * names, each without the rules nested in it, read out of every layer and
 * every condition on support they sit in, followed by what `carried` adds.
 */
function paintingIn(rules: readonly Rule[], markup: string): Rule[] {
  const classes   = classesIn(markup)
  const kept      = rules.flatMap(function flat(rule): Styled[] {
    if (rule.type === 'layer-block' || rule.type === 'supports') return rule.value.rules.flatMap(flat)
    if (rule.type !== 'style') return []
    const selectors = rule.value.selectors.flatMap(chains).filter(chain => chain.length > 0 && chain.every(part =>
      part.type === 'class' ? classes.has(part.name) : part.type === 'combinator' && part.value === 'descendant'))
    return selectors.length > 0 ? [{ ...rule, value: { ...rule.value, rules: [], selectors } }] : []
  })
  return [...kept, ...carried(kept)]
}

/**
 * `value` with each custom property `values` declares read in as the tokens
 * it declares.
 */
function readIn<Value>(value: Value, provided: ReadonlyMap<string, readonly TokenOrValue[]>): Value {
  if (Array.isArray(value)) {
    return (value as unknown[]).flatMap<unknown>(item => isVariable(item) && provided.has(item.value.name.ident)
      ? provided.get(item.value.name.ident)!
      : [readIn(item, provided)]) as Value
  }
  if (typeof value !== 'object' || value === null) return value
  return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, readIn(inner, provided)])) as Value
}

/**
 * Whether `item` reads a custom property.
 */
const isVariable = (item: unknown): item is Extract<TokenOrValue, { type: 'var' }> =>
  typeof item === 'object' && item !== null && (item as { type?: unknown }).type === 'var'

/**
 * Whether `selector` names the root alone, under the dark scheme or not.
 */
const rooting = (selector: Selector): boolean => selector.every(part => part.type === 'pseudo-class' && part.kind === 'root'
  || part.type === 'class' && part.name === DARK)

/**
 * The rules `rules` as lightningcss reads them back from JavaScript. Its
 * visitor writes each field a rule leaves unset as `null`, such as the sheet a
 * custom property is read from or a fallback, which it then refuses to read
 * back, so each such field is left out, as an unset field is.
 */
const readable = (rules: readonly Rule[]): Rule[] =>
  JSON.parse(JSON.stringify(rules, function unset(this: unknown, _key, value: unknown) {
    return value === null && !Array.isArray(this) ? undefined : value
  }))

/**
 * The tokens each custom property `declarations` sets parses to.
 */
function tokensOf(declarations: Readonly<Record<string, string>>): Map<string, TokenOrValue[]> {
  const found = new Map<string, TokenOrValue[]>()
  const sheet = `.x{${Object.entries(declarations).map(([name, value]) => `${name}:${value}`).join(';')}}`
  transform({
    code     : Buffer.from(sheet),
    filename : 'declared.css',
    visitor  : { Declaration: { custom: declared => { found.set(declared.name, declared.value) } } }
  })
  return found
}

/**
 * The site's paint as a renderer reading no custom property draws it: each
 * group of a card's marks painted with its own slots, under a class of its
 * own, and the rules the site's built sheet paints those marks with, resolved
 * for each group to the colors and the values they read.
 */
export class Paints {
  readonly #groups = new Map<string, Slots>()
  readonly slots   : Readonly<Record<paint.Slot, string>>

  /**
   * Args:
   *   ground: The paper the card's marks stand on, which every group takes
   *     unless it names its own.
   */
  constructor(ground: string) {
    this.slots = { ...NIGHT_SLOTS, ground }
  }

  /**
   * The class a group of marks painted with `slots` over the card's own
   * carries, the same for every group naming the same slots.
   */
  group(slots: Slots = {}): string {
    const key = JSON.stringify(Object.entries(slots).toSorted())
    if (!this.#groups.has(key)) this.#groups.set(key, slots)
    return `${SCOPE}-${[...this.#groups.keys()].indexOf(key)}`
  }

  /**
   * The sheet painting `markup`: each rule of the site's built sheet `built`
   * that paints only marks `markup` carries, under each group's class with
   * every custom property it reads replaced by the group's value, the value
   * the site declares, or the value the built sheet declares on its root, each
   * color mix worked out, and every color written as sRGB a renderer reads. A
   * declaration reading a custom property none of them declares is left out,
   * as a browser leaves it unset.
   */
  sheet(markup: string, built: string): string {
    let rooted     = new Map<string, TokenOrValue[]>()
    const selected = transform({
      code     : Buffer.from(built),
      filename : 'built.css',
      visitor  : {
        StyleSheet: sheet => {
          rooted = rootedIn(sheet.rules)
          return { ...sheet, rules: readable(paintingIn(sheet.rules, markup)) }
        }
      }
    }).code.toString()
    return [...this.#groups.values()].map((slots, index) => {
      const named    = Object.fromEntries(Object.entries({ ...this.slots, ...slots }).map(([slot, color]) =>
        [paint.slotted(slot as paint.Slot), color]))
      const tokens   = new Map([...rooted, ...tokensOf({ ...DECLARED, '--vp-c-bg': named[paint.slotted('ground')]!, ...named })])
      const scoped   = `.${SCOPE}-${index}{${selected}}`
      const resolved = transform({
        code     : Buffer.from(scoped),
        filename : 'scoped.css',
        visitor  : {
          Variable: variable => tokens.get(variable.name.ident) ?? [{ type: 'token', value: { type: 'ident', value: UNSET } }]
        }
      }).code.toString()
      return transform({
        code     : Buffer.from(resolved),
        filename : 'resolved.css',
        include  : Features.Nesting,
        minify   : true,
        visitor  : {
          Color       : rgbOf,
          Declaration : declared => JSON.stringify(declared).includes(UNSET) ? [] : declared
        }
      }).code.toString()
    }).join('')
  }
}

/**
 * A color as sRGB, the dark side of a color the scheme sets, converted through
 * the color space `MODES` names for its own.
 */
function rgbOf(color: CssColor): CssColor {
  const shown = typeof color === 'object' && color.type === 'light-dark' ? color.dark : color
  if (typeof shown !== 'object' || !(shown.type in MODES)) return shown
  const named  = shown as Extract<CssColor, { type: keyof typeof MODES }>
  const scaled = named.type === 'rgb' ? { ...named, b: named.b / 255, g: named.g / 255, r: named.r / 255 } : named
  const { alpha = 1, b, g, r } = clampRgb(converter('rgb')({ ...scaled, mode: MODES[named.type] } as Color))
  return { alpha, b: Math.round(b * 255), g: Math.round(g * 255), r: Math.round(r * 255), type: 'rgb' }
}
