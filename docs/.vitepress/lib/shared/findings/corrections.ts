import shipped from '../../rendered/corrections.json' with { type: 'json' }
import studies from '../../rendered/studies.json' with { type: 'json' }

/**
 * What a correction came to, as `corrections.toml` declares it, `held` for one
 * the site's other pages and its issues carry.
 */
export type Verdict = 'failed' | 'held' | 'none' | 'open'

/**
 * One correction tried, as `docs:render` writes it from `corrections.toml`,
 * each figure already set out as the sentence stating its gauge, its passes,
 * and its cycles.
 */
export interface Correction {
  readonly figures  : readonly string[]
  readonly found    : string
  readonly key      : string
  readonly link     : string | null
  readonly name     : string
  readonly question : string
  readonly studies  : readonly string[]
  readonly tried    : string
  readonly verdict  : Verdict
  readonly why      : string
}

/**
 * The corrections that went after one thing, under the words the page names
 * the group by.
 */
export interface Group {
  readonly corrections : readonly Correction[]
  readonly key         : string
  readonly name        : string
}

/**
 * Which verdicts the page shows, every one or one alone.
 */
export const SHOWN = ['all', 'failed', 'open', 'none'] as const

export type Shown = typeof SHOWN[number]

/**
 * Every group of corrections, in the order the page sets them out.
 */
export const GROUPS: readonly Group[] = shipped.order.map(key => ({
  ...(shipped.groups as Readonly<Record<string, Omit<Group, 'key'>>>)[key]!,
  key
}))
/**
 * The words each verdict is written as.
 */
export const WORDS: Readonly<Record<Verdict, string>> = shipped.verdicts

/**
 * The words naming a study the way its citation does, its authors and its
 * year, or the study's key where the bibliography holds none.
 */
export function citation(key: string): string {
  const study = studies.find(each => each.key === key)
  return study ? `${study.authors} ${study.year}` : key
}

/**
 * How many corrections carry each verdict that a reader can pick, and under
 * `all` how many the page holds.
 */
export function counts(groups: readonly Group[] = GROUPS): Readonly<Record<Shown, number>> {
  const every = groups.flatMap(group => group.corrections)
  return {
    all    : every.length,
    failed : every.filter(each => each.verdict === 'failed').length,
    none   : every.filter(each => each.verdict === 'none').length,
    open   : every.filter(each => each.verdict === 'open').length
  }
}

/**
 * The groups holding a correction of the verdict `shown` names, each with only
 * those corrections, or every group whole under `all`.
 */
export function shownIn(shown: Shown, groups: readonly Group[] = GROUPS): readonly Group[] {
  if (shown === 'all') return groups
  return groups
    .map(group => ({ ...group, corrections: group.corrections.filter(each => each.verdict === shown) }))
    .filter(group => group.corrections.length > 0)
}
