import { transform } from 'lightningcss'
import type {
  Declaration,
  MediaCondition,
  Rule,
  Selector,
  SelectorComponent,
  TokenOrValue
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
  if (setting.property === 'custom') {
    return { name: setting.value.name, percent: undefined, reads: readsOf(setting.value.value) }
  }
  if (setting.property === 'unparsed') {
    const { propertyId, value } = setting.value
    return { name: propertyId.property, percent: undefined, reads: readsOf(value) }
  }
  const shown = (setting as { value?: { value?: { type: string, value: number } } }).value?.value

  return {
    name    : setting.property,
    percent : shown?.type === 'percentage' ? Math.round(shown.value * 10_000) / 100 : undefined,
    reads   : []
  }
}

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

// lightningcss parses a standard property's `light-dark()` as an unresolved color holding both schemes.
const readsOf = (tokens: TokenOrValue[]): string[] => tokens.flatMap(token => {
  if (token.type === 'var') return [token.value.name.ident, ...readsOf(token.value.fallback ?? [])]
  if (token.type === 'function') return readsOf(token.value.arguments)
  if (token.type === 'unresolved-color' && token.value.type === 'light-dark') {
    return [...readsOf(token.value.light), ...readsOf(token.value.dark)]
  }
  return []
})

const schemed = (rule: Queried): boolean =>
  rule.query.mediaQueries.some(query => featuresOf(query.condition).includes('prefers-color-scheme'))

/**
 * Every declaration one rule makes, the parser holding the `!important` ones
 * apart from the rest.
 */
const settingsIn = (rule: Styled): Declaration[] =>
  [...rule.declarations?.declarations ?? [], ...rule.declarations?.importantDeclarations ?? []]

const styled = (css: string): Styled[] => parsed(css).style

export const attributesIn = (css: string): Matched[] =>
  styled(css).flatMap(rule => rule.selectors.flatMap(matchedBy))

export const classesIn = (css: string): Set<string> =>
  new Set(styled(css).flatMap(rule => rule.selectors.flatMap(classesOf)))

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

export const readsIn = (css: string): Set<string> =>
  new Set(styled(css).flatMap(rule => settingsIn(rule).flatMap(setting => declaredBy(setting).reads)))

/**
 * Every class a rule names inside a media query on the reader's color scheme.
 */
export const schemedIn = (css: string): Set<string> => new Set(parsed(css).media.filter(schemed)
  .flatMap(rule => rule.rules)
  .flatMap(inner => inner.type === 'style' ? inner.value.selectors.flatMap(classesOf) : []))
