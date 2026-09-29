import { Features, transform } from 'lightningcss'
import type {
  Declaration,
  MediaCondition,
  Rule,
  Selector,
  SelectorComponent,
  TokenOrValue,
  Variable
} from 'lightningcss'

export interface Declared {
  name    : string
  percent : number | undefined
  reads   : string[]
  values  : string[]
}

export interface Matched {
  name  : string
  value : string | undefined
}

type Queried = Extract<Rule, { type: 'media' }>['value']

type Styled = Extract<Rule, { type: 'style' }>['value']

/**
 * Every class a style rule's selectors ask an element to carry.
 */
const classesNamedBy = (rule: Styled): string[] => rule.selectors.flatMap(classesOf)

/**
 * Every class a selector asks an element to carry, leaving out those a `:not()`
 * asks it to lack.
 */
const classesOf = (selector: Selector): string[] => selector.flatMap(part => {
  if (part.type === 'class') return [part.name]
  return part.type === 'pseudo-class' && part.kind === 'not' ? [] : nestedIn(part).flatMap(classesOf)
})

/**
 * What one declaration sets, which the parser files under `custom` where it
 * names a custom property, under `unparsed` where the value is a token run it
 * leaves whole, and under the property's own name otherwise.
 */
function declaredBy(setting: Declaration): Declared {
  const reads  = readsOf(tokensOf(setting))
  const values = valuesIn(setting.value)
  if (setting.property === 'custom') return { name: setting.value.name, percent: undefined, reads, values }
  if (setting.property === 'unparsed') {
    return { name: setting.value.propertyId.property, percent: undefined, reads, values }
  }
  const shown = (setting as { value?: { value?: { type: string, value: number } } }).value?.value
  return {
    name    : setting.property,
    percent : shown?.type === 'percentage' ? Math.round(shown.value * 10_000) / 100 : undefined,
    reads   : reads,
    values  : values
  }
}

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
 * Every node of a parsed value, at any depth, that `pick` names, as the name it
 * gives, where a node `pick` names is not searched further.
 */
const picked = (value: unknown, pick: (node: Record<string, unknown>) => string | undefined): string[] => {
  if (Array.isArray(value)) return value.flatMap(item => picked(item, pick))
  if (typeof value !== 'object' || value === null) return []
  const named = pick(value as Record<string, unknown>)
  return named === undefined ? Object.values(value).flatMap(item => picked(item, pick)) : [named]
}

const matchedBy = (selector: Selector): Matched[] => selector.flatMap(part =>
  part.type === 'attribute'
    ? [{ name: part.name, value: part.operation?.value }]
    : nestedIn(part).flatMap(matchedBy))

// A bare `:host` carries a null selector list where lightningcss types the field as an array.
const nestedIn = (part: SelectorComponent): Selector[] =>
  'selectors' in part ? (part.selectors as Selector[] | null) ?? [] : []

/**
 * Every style rule and every media rule a sheet sets, at any depth of nesting,
 * each nested rule read under the whole selector it resolves to.
 */
function parsed(css: string): { media: Queried[], style: Styled[] } {
  const found = { media: [] as Queried[], style: [] as Styled[] }
  const flat  = transform({ code: Buffer.from(css), filename: 'sheet.css', include: Features.Nesting }).code
  transform({
    code     : flat,
    filename : 'sheet.css',
    visitor  : {
      Rule: {
        media : rule => { found.media.push(rule.value) },
        style : rule => { found.style.push(rule.value) }
      }
    }
  })
  return found
}

/**
 * Each query a media rule lists, apart from the rest, as the media type it
 * narrows to and the features it asks about, each written after the `not`
 * negating the whole query, so two queries a comma lists read apart from one
 * query joining both.
 */
const queriesIn = (rule: Queried): string[][] => rule.query.mediaQueries.map(query => {
  const asked = [...query.mediaType === 'all' ? [] : [query.mediaType], ...featuresOf(query.condition)]
  return query.qualifier === 'not' ? asked.map(feature => `not ${feature}`) : asked
})

const readsOf = (tokens: TokenOrValue[]): string[] => varsIn(tokens).map(read => read.name.ident)

/**
 * Every time a parsed value holds as a literal at any depth, in whole
 * milliseconds, as the parser types a duration or a delay, whether the
 * declaration is left as a token run or parsed into its property's own fields.
 * Flattening the nesting writes `200ms` back as `.2s`, which reads back a hair
 * off in single precision, so each time is rounded to the millisecond.
 */
const literalTimes = (value: unknown): string[] =>
  picked(value, ({ type, value: amount }) =>
    typeof amount === 'number' && (type === 'milliseconds' || type === 'seconds')
      ? `${Math.round(type === 'seconds' ? amount * 1000 : amount)}ms`
      : undefined)

const schemed = (rule: Queried): boolean =>
  queriesIn(rule).flat().some(feature => feature.includes('prefers-color-scheme'))

/**
 * Every declaration one rule makes, the parser holding the `!important` ones
 * apart from the rest.
 */
const settingsIn = (rule: Styled): Declaration[] =>
  [...rule.declarations?.declarations ?? [], ...rule.declarations?.importantDeclarations ?? []]

const styled = (css: string): Styled[] => parsed(css).style

/**
 * The style rules a media rule holds.
 */
const stylesUnder = (media: Queried): Styled[] =>
  media.rules.flatMap(inner => inner.type === 'style' ? [inner.value] : [])

/**
 * The raw token runs every declaration of a rule sets.
 */
const tokensIn = (rule: Styled): TokenOrValue[] => settingsIn(rule).flatMap(tokensOf)

/**
 * The raw token run a declaration sets, which the parser keeps whole for a
 * custom property and for a value it leaves unparsed.
 */
const tokensOf = (setting: Declaration): TokenOrValue[] =>
  setting.property === 'custom' || setting.property === 'unparsed' ? setting.value.value : []

/**
 * Every custom property a rule leaves unset through `initial`.
 */
const unset = (rule: Styled): string[] => settingsIn(rule).flatMap(setting => {
  if (setting.property !== 'custom') return []
  const [only, ...rest] = setting.value.value
  const initial = only?.type === 'token' && only.value.type === 'ident' && only.value.value === 'initial'
  return initial && rest.length === 0 ? [setting.value.name] : []
})

/**
 * Every length and keyword a parsed value holds at any depth, in order, with a
 * slice's `fill`, each length to the thousandth, since the parser holds
 * `1.4rem` a hair under it in single precision.
 */
const valuesIn = (value: unknown): string[] => picked(value, ({ fill, type, unit, value: held }) => {
  if (typeof unit === 'string' && typeof held === 'number') return `${Math.round(held * 1000) / 1000}${unit}`
  if (type === 'ident' && typeof held === 'string') return held
  return fill === true ? 'fill' : undefined
})

/**
 * Every `var()` a token run reads, those inside another's fallback included.
 */
const varsIn = (tokens: TokenOrValue[]): Variable[] => tokens.flatMap(token => {
  if (token.type === 'var') return [token.value, ...varsIn(token.value.fallback ?? [])]
  if (token.type === 'function') return varsIn(token.value.arguments)
  return []
})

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

export const attributesIn = (css: string): Matched[] =>
  styled(css).flatMap(rule => rule.selectors.flatMap(matchedBy))

export const classesIn = (css: string): Set<string> => new Set(styled(css).flatMap(classesNamedBy))

/**
 * What the rules naming every one of `names` set, by the name each declaration
 * carries, in the order the sheet sets them.
 *
 * Args:
 *   css   : The sheet to read.
 *   names : The classes, or element types such as `a`, a rule has to name.
 */
export const declaredFor = (css: string, ...names: string[]): Record<string, Declared> =>
  Object.fromEntries(styled(css)
    .filter(rule => rule.selectors.some(selector => names.every(name => classesOf(selector).includes(name)
      || selector.some(part => part.type === 'type' && part.name === name))))
    .flatMap(settingsIn)
    .map(declaredBy)
    .map(declared => [declared.name, declared]))

/**
 * What each reading of the custom property `name` falls back on, as the
 * properties that fallback reads, beside each class its rule names, in the
 * order the sheet sets them.
 */
export const fallbacksOf = (css: string, name: string): [string, string[]][] =>
  styled(css).flatMap(rule => varsIn(tokensIn(rule))
    .filter(read => read.name.ident === name)
    .map(read => readsOf(read.fallback ?? []))
    .flatMap(ground => classesNamedBy(rule).map((named): [string, string[]] => [named, ground])))

/**
 * Every class named by the rules whose declarations read the custom property
 * `name`.
 */
export const readersOf = (css: string, name: string): Set<string> => new Set(styled(css)
  .filter(rule => readsOf(tokensIn(rule)).includes(name))
  .flatMap(classesNamedBy))

export const readsIn = (css: string): Set<string> => new Set(readsOf(styled(css).flatMap(tokensIn)))

/**
 * Every literal time a transition, an animation, or a custom property
 * declares, beside the property that declares it, where a time read from a
 * custom property is not a literal.
 */
export const timesIn = (css: string): string[] => styled(css).flatMap(settingsIn)
  .filter(setting => /^(?:animation|transition|--)/u.test(declaredBy(setting).name))
  .flatMap(setting => literalTimes(setting.value).map(time => `${declaredBy(setting).name}: ${time}`))

/**
 * Every class a rule names inside a media query on the reader's color scheme.
 */
export const schemedIn = (css: string): Set<string> => new Set(parsed(css).media.filter(schemed)
  .flatMap(stylesUnder)
  .flatMap(classesNamedBy))

/**
 * The sheet with every media rule left out, so a reading takes what a page sets
 * under no query.
 */
export const unqueried = (css: string): string =>
  transform({ code: Buffer.from(css), filename: 'sheet.css', visitor: { Rule: { media: () => [] } } })
    .code.toString()

/**
 * Every custom property a sheet leaves unset through `initial` inside a media
 * rule, beside the features each query the rule lists asks about.
 */
export const unsetIn =(css: string): { names: string[], queries: string[][] }[] => parsed(css).media
  .map(rule => ({
    names   : stylesUnder(rule).flatMap(unset),
    queries : queriesIn(rule)
  }))
  .filter(({ names }) => names.length)

/**
 * Every width the media rules of a sheet ask about, such as `40rem`, a range
 * reading its two ends.
 */
export const widthsIn = (css: string): string[] => parsed(css).media
  .flatMap(rule => rule.query.mediaQueries)
  .flatMap(query => widthsOf(query.condition))
