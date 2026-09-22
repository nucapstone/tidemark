import { type Rule, parse } from 'postcss'
import selectorParser       from 'postcss-selector-parser'

/** Everything a walk yields, since both parsers hand each node to a callback. */
const gathered = <T>(walk: (take: (found: T) => void) => void): T[] => {
  const found: T[] = []
  walk(one => { found.push(one) })
  return found
}

/** Every selector a sheet names, at whatever depth its rule sits. */
export const selectorsIn = (css: string): string[] =>
  gathered<string>(take => parse(css).walkRules(rule => take(rule.selector)))

/** Every value a sheet declares, so a token any mark reads is found among them. */
export const valuesIn = (css: string): string[] =>
  gathered<string>(take => parse(css).walkDecls(decl => take(decl.value)))

/** Each class one selector names, which is the whole of what a mark is matched by. */
const classesOf = (selector: string): string[] =>
  gathered<string>(take => selectorParser().astSync(selector).walkClasses(node => take(node.value)))

/** Whether a selector names one class, rather than a longer name that starts with it. */
export const namesClass = (selector: string, name: string): boolean =>
  classesOf(selector).includes(name)

/** Every class any of a sheet's selectors names. */
export const classesIn = (css: string): Set<string> =>
  new Set(selectorsIn(css).flatMap(classesOf))

/**
 * What the rules answering `wanted` declare, in the order the sheet sets them, so a
 * property a later rule overrides reads as the value that wins.
 *
 * Args:
 *   css    : The sheet to read.
 *   wanted : Which of its rules to gather, given the rule itself.
 */
export const declaredWhere = (
  css    : string,
  wanted : (rule: Rule) => boolean
): Record<string, string> => Object.fromEntries(gathered<[string, string]>(take =>
  parse(css).walkRules(rule => {
    if (wanted(rule)) rule.walkDecls(decl => take([decl.prop, decl.value]))
  })))
