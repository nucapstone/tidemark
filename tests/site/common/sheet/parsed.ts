import type { Declaration, TokenOrValue } from 'lightningcss'

/**
 * The name the parser files a declaration under, meaning a custom property's
 * own name, the property whose value it leaves as a token run, or the property
 * it parses.
 */
export const nameOf = (setting: Declaration): string => {
  if (setting.property === 'custom') return setting.value.name
  return setting.property === 'unparsed' ? setting.value.propertyId.property : setting.property
}

/**
 * Every node of a parsed value, at any depth, that `pick` names, as the name it
 * gives, where a node `pick` names is not searched further.
 */
export const picked = <T>(value: unknown, pick: (node: Record<string, unknown>) => T | undefined): T[] => {
  if (Array.isArray(value)) return value.flatMap(item => picked(item, pick))
  if (typeof value !== 'object' || value === null) return []
  const named = pick(value as Record<string, unknown>)
  return named === undefined ? Object.values(value).flatMap(item => picked(item, pick)) : [named]
}

/**
 * A number to the thousandth, since the parser holds one a hair off in single
 * precision.
 */
export const thousandth = (held: number): number => Math.round(held * 1000) / 1000

/**
 * The raw token run a declaration sets, which the parser keeps whole for a
 * custom property and for a value it leaves unparsed.
 */
export const tokensOf = (setting: Declaration): TokenOrValue[] =>
  setting.property === 'custom' || setting.property === 'unparsed' ? setting.value.value : []
