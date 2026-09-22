import {
  type Declaration,
  type Rule,
  type Selector,
  type SelectorComponent,
  type TokenOrValue,
  transform
} from 'lightningcss'

/** One thing a rule sets, under the name it sets rather than the kind the parser filed it as. */
export interface Declared {
  name    : string
  percent : number | undefined
  reads   : string[]
}

/** One attribute a selector matches on, beside whatever it matches against. */
export interface Matched {
  name  : string
  value : string | undefined
}

type Styled = Extract<Rule, { type: 'style' }>['value']

const styled = (css: string): Styled[] => {
  const found: Styled[] = []
  transform({
    code     : Buffer.from(css),
    filename : 'sheet.css',
    visitor  : { Rule: rule => { if (rule.type === 'style') found.push(rule.value) } }
  })
  return found
}

/**
 * Every declaration one rule makes, the parser holding the `!important` ones
 * apart from the rest.
 */
const settingsIn = (rule: Styled): Declaration[] =>
  [...rule.declarations?.declarations ?? [], ...rule.declarations?.importantDeclarations ?? []]

// A bare `:host` carries a null selector list where lightningcss types the field as an
// array, so the read takes the null before walking into it.
const nestedIn = (part: SelectorComponent): Selector[] =>
  'selectors' in part ? (part.selectors as Selector[] | null) ?? [] : []

const classesOf = (selector: Selector): string[] => selector.flatMap(part =>
  part.type === 'class' ? [part.name] : nestedIn(part).flatMap(classesOf))

const matchedBy = (selector: Selector): Matched[] => selector.flatMap(part =>
  part.type === 'attribute'
    ? [{ name: part.name, value: part.operation?.value }]
    : nestedIn(part).flatMap(matchedBy))

const readsOf = (tokens: TokenOrValue[]): string[] => tokens.flatMap(token => {
  if (token.type === 'var') return [token.value.name.ident, ...readsOf(token.value.fallback ?? [])]
  if (token.type === 'function') return readsOf(token.value.arguments)
  return []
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
    percent : shown?.type === 'percentage' ? shown.value * 100 : undefined,
    reads   : []
  }
}

/** Every class any of a sheet's selectors names. */
export const classesIn = (css: string): Set<string> =>
  new Set(styled(css).flatMap(rule => rule.selectors.flatMap(classesOf)))

/** Every attribute any of a sheet's selectors matches on. */
export const attributesIn = (css: string): Matched[] =>
  styled(css).flatMap(rule => rule.selectors.flatMap(matchedBy))

/** Every custom property any of a sheet's rules reads. */
export const readsIn = (css: string): Set<string> =>
  new Set(styled(css).flatMap(rule => settingsIn(rule).flatMap(setting => declaredBy(setting).reads)))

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
    .map(setting => {
      const declared = declaredBy(setting)
      return [declared.name, declared]
    }))
