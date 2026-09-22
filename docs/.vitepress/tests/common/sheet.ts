import { type Rule, parse } from 'postcss'
import selectorParser       from 'postcss-selector-parser'

/**
 * Every rule a sheet declares, at whatever depth it sits, so one nested inside an
 * at-rule is read along with the rest rather than missed by a scan that only reaches
 * the top level.
 */
function rulesIn(css: string): Rule[] {
  const found: Rule[] = []
  parse(css).walkRules(rule => { found.push(rule) })
  return found
}

/** Every selector a sheet names, in the order it names them. */
export const selectorsIn = (css: string): string[] => rulesIn(css).map(rule => rule.selector)

/** Each class one selector names, which is the whole of what a mark is matched by. */
function classesOf(selector: string): string[] {
  const found: string[] = []
  selectorParser(parsed => { parsed.walkClasses(node => { found.push(node.value) }) })
    .processSync(selector)
  return found
}

/** Whether a selector names one class, rather than a longer name that starts with it. */
export const namesClass = (selector: string, name: string): boolean =>
  classesOf(selector).includes(name)

/** Every class any of a sheet's selectors names. */
export const classesIn = (css: string): Set<string> =>
  new Set(selectorsIn(css).flatMap(classesOf))

/** Every value a sheet declares, so a token any mark reads is found among them. */
export const valuesIn = (css: string): string[] => {
  const found: string[] = []
  parse(css).walkDecls(decl => { found.push(decl.value) })
  return found
}

/**
 * What the rules answering `wanted` declare, merged in the order the sheet sets them,
 * so a property a later rule overrides reads as the value that wins.
 *
 * Args:
 *   css    : The sheet to read.
 *   wanted : Which of its rules to gather, given the rule itself.
 */
export function declaredWhere(css: string, wanted: (rule: Rule) => boolean): Record<string, string> {
  const declared: Record<string, string> = {}
  for (const rule of rulesIn(css).filter(wanted)) {
    rule.walkDecls(decl => { declared[decl.prop] = decl.value })
  }
  return declared
}
