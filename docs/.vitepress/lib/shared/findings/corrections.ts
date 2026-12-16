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
 * The corrections aimed at one target, under the words the page names
 * the group by.
 */
export interface Group {
  readonly corrections : readonly Correction[]
  readonly key         : string
  readonly name        : string
}

/**
 * The verdicts a reader can show, in the order the page lists them.
 */
export const VERDICTS: readonly Verdict[] = ['failed', 'open', 'none', 'held']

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
 * What each verdict means, as the page's **Reading a Verdict** list states it.
 */
export const MEANINGS: Readonly<Record<Verdict, string>> = shipped.meanings

/**
 * The words naming a study the way its citation does, its authors and its
 * year, or the study's key where the bibliography holds none.
 */
export function citation(key: string): string {
  const study = studies.find(each => each.key === key)
  return study ? `${study.authors} ${study.year}` : key
}

/**
 * How many corrections carry each verdict, and under `all` how many the page
 * holds.
 */
export function counts(groups: readonly Group[] = GROUPS): Readonly<Record<Verdict | 'all', number>> {
  const every = groups.flatMap(group => group.corrections)
  const by    = Map.groupBy(every, each => each.verdict)
  const of    = (verdict: Verdict): number => by.get(verdict)?.length ?? 0
  return { all: every.length, failed: of('failed'), held: of('held'), none: of('none'), open: of('open') }
}

/**
 * The groups holding a correction of the verdict `picked`, each with only
 * those corrections, or every group whole where none is picked.
 */
export function shownIn(picked: Verdict | null, groups: readonly Group[] = GROUPS): readonly Group[] {
  if (!picked) return groups
  return groups
    .map(group => ({ ...group, corrections: group.corrections.filter(each => each.verdict === picked) }))
    .filter(group => group.corrections.length > 0)
}

/**
 * The first correction in `groups` that did not hold, or the first one where
 * every correction held.
 */
export function leading(groups: readonly Group[]): Correction | undefined {
  const every = groups.flatMap(group => group.corrections)
  return every.find(each => each.verdict !== 'held') ?? every[0]
}
