import { transform } from 'lightningcss'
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
  const reads = readsOf(tokensOf(setting))
  if (setting.property === 'custom') return { name: setting.value.name, percent: undefined, reads }
  if (setting.property === 'unparsed') {
    return { name: setting.value.propertyId.property, percent: undefined, reads }
  }
  const shown = (setting as { value?: { value?: { type: string, value: number } } }).value?.value

  return {
    name    : setting.property,
    percent : shown?.type === 'percentage' ? Math.round(shown.value * 10_000) / 100 : undefined,
    reads   : reads
  }
}

/**
 * Every feature a media rule's queries ask about, in the order the rule writes
 * them.
 */
const featuresIn = (rule: Queried): string[] =>
  rule.query.mediaQueries.flatMap(query => featuresOf(query.condition))

/**
 * Every feature a media condition asks about, however deep in `and`, `or`, and
 * `not` it sits.
 */
const featuresOf = (condition: MediaCondition | null | undefined): string[] => {
  if (condition?.type === 'feature') return [String(condition.value.name)]
  if (condition?.type === 'not') return featuresOf(condition.value)
  return condition?.type === 'operation' ? condition.conditions.flatMap(featuresOf) : []
}

const matchedBy = (selector: Selector): Matched[] => selector.flatMap(part =>
  part.type === 'attribute'
    ? [{ name: part.name, value: part.operation?.value }]
    : nestedIn(part).flatMap(matchedBy))

// A bare `:host` carries a null selector list where lightningcss types the field as an array.
const nestedIn = (part: SelectorComponent): Selector[] =>
  'selectors' in part ? (part.selectors as Selector[] | null) ?? [] : []

/**
 * Every style rule and every media rule a sheet sets, at any depth of nesting.
 */
function parsed(css: string): { media: Queried[], style: Styled[] } {
  const found = { media: [] as Queried[], style: [] as Styled[] }
  transform({
    code     : Buffer.from(css),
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

const readsOf = (tokens: TokenOrValue[]): string[] => varsIn(tokens).map(read => read.name.ident)

const schemed = (rule: Queried): boolean => featuresIn(rule).includes('prefers-color-scheme')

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
 * Every `var()` a token run reads, those inside another's fallback included.
 */
const varsIn = (tokens: TokenOrValue[]): Variable[] => tokens.flatMap(token => {
  if (token.type === 'var') return [token.value, ...varsIn(token.value.fallback ?? [])]
  if (token.type === 'function') return varsIn(token.value.arguments)
  return []
})

export const attributesIn = (css: string): Matched[] =>
  styled(css).flatMap(rule => rule.selectors.flatMap(matchedBy))

export const classesIn = (css: string): Set<string> => new Set(styled(css).flatMap(classesNamedBy))

/**
 * What the rules naming every one of `names` set, by the name each declaration
 * carries, in the order the sheet sets them.
 *
 * Args:
 *   css   : The sheet to read.
 *   names : The classes a rule has to name to be read.
 */
export const declaredFor = (css: string, ...names: string[]): Record<string, Declared> =>
  Object.fromEntries(styled(css)
    .filter(rule => rule.selectors.some(selector => {
      const named = classesOf(selector)
      return names.every(name => named.includes(name))
    }))
    .flatMap(settingsIn)
    .map(declaredBy)
    .map(declared => [declared.name, declared]))

/**
 * What each reading of the custom property `name` falls back on, as the
 * properties that fallback reads, one list per reading.
 */
export const fallbacksOf = (css: string, name: string): string[][] => varsIn(styled(css).flatMap(tokensIn))
  .filter(read => read.name.ident === name)
  .map(read => readsOf(read.fallback ?? []))

/**
 * Every class named by the rules whose declarations read the custom property
 * `name`.
 */
export const readersOf = (css: string, name: string): Set<string> => new Set(styled(css)
  .filter(rule => readsOf(tokensIn(rule)).includes(name))
  .flatMap(classesNamedBy))

export const readsIn = (css: string): Set<string> => new Set(readsOf(styled(css).flatMap(tokensIn)))

/**
 * Every class a rule names inside a media query on the reader's color scheme.
 */
export const schemedIn = (css: string): Set<string> => new Set(parsed(css).media.filter(schemed)
  .flatMap(stylesUnder)
  .flatMap(classesNamedBy))

/**
 * Every custom property a sheet leaves unset through `initial` inside a media
 * query, beside the features that query asks about.
 */
export const unsetIn = (css: string): { features: string[], names: string[] }[] => parsed(css).media
  .map(rule => ({
    features : featuresIn(rule),
    names    : stylesUnder(rule).flatMap(unset)
  }))
  .filter(({ names }) => names.length)
