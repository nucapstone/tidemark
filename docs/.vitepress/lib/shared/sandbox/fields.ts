import type { Mark }                                      from '../drawing/paint.ts'
import { DATA, type Datum, type Provenance, type Stamped } from './schemas.ts'

/**
 * One short field a visual's stamp opens on, its word over a value that links
 * where the value can be read on GitHub.
 */
export interface Field {
  href  : string
  label : string
  title : string
  word  : 'Commit' | 'Data' | 'Release' | 'Unreleased'
}

/**
 * Joins a list as a sentence writes it, with a comma before its last `and`.
 */
export const LISTED = new Intl.ListFormat('en-US', { type: 'conjunction' })

/**
 * Writes `value` as a sentence writes a count.
 */
export const number = (value: number): string => value.toLocaleString('en-US')

/**
 * Where the rendered files sit in the repository, which a link to one of them
 * at a commit names.
 */
const RENDERED = 'docs/.vitepress/lib/rendered'

/**
 * The address of `datum` as the commit the build read holds it on GitHub.
 *
 * Args:
 *   built : Where the site's build stands.
 *   datum : The data file.
 */
export const blobOf = (built: Provenance, datum: Datum): string =>
  `${built.repository}/blob/${built.commit}/${RENDERED}/${datum}`

/**
 * The data file a visual's stamp names, the one a release's parts rebuild where
 * it reads one, and its first otherwise.
 */
export const fedBy = (visual: Stamped): Datum =>
  visual.data.find(name => Object.keys(DATA[name].parts).length > 0) ?? visual.data[0]

/**
 * The mark the drawings set for the source a file is read from, a pass's ring
 * for a file a release's parts rebuild and an anchor gauge for the station
 * catalog, each painted in its source's slot.
 */
export const markOf = (datum: Datum): Mark => partsOf(datum) > 0 ? 'pass-ring' : 'gauge-anchor'

/**
 * How many SWOT parts the release's tars carry that `datum` is rebuilt from,
 * none for a file no part rebuilds.
 */
export const partsOf = (datum: Datum): number =>
  Object.values<number>(DATA[datum].parts).reduce((sum, count) => sum + count, 0)

/**
 * The milestone the release of `version` ships from, its title the version with
 * a patch of zero left out, as `gha:roll` opens each one.
 */
export const milestoneOf = (version: string): string => version.replace(/\.0$/u, '')

/**
 * What a release's tars carry that `datum` is rebuilt from, as a sentence names
 * it.
 */
const carriedFor = (datum: Datum): string => {
  const { responses } = DATA[datum]
  const carried = responses > 0 ? `${number(responses)} service responses` : `${number(partsOf(datum))} SWOT parts`
  return `the ${carried} ${datum} is rebuilt from`
}

/**
 * The fields a visual's stamp opens on, meaning the commit the build read,
 * then the data file it reads at that commit, then each release `lineage.json`
 * records for the files it reads, one field for files sharing a release, whose
 * tars carry the parts or the service responses each is rebuilt from. A release
 * the build records as unpublished is named as unreleased and links the issues
 * of the milestone it ships from, through GitHub's `milestone:` search qualifier
 * on that milestone's title, and any other release links its tag page.
 *
 * Args:
 *   built  : Where the site's build stands.
 *   visual : The visual the stamp stands beneath.
 */
export function fieldsOf(built: Provenance, visual: Stamped): Field[] {
  const short  = built.commit.slice(0, 7)
  const commit = {
    href  : `${built.repository}/tree/${built.commit}`,
    label : short,
    title : `The repository at commit ${built.commit}`,
    word  : 'Commit'
  } as const
  const fed  = fedBy(visual)
  const data = {
    href  : blobOf(built, fed),
    label : fed,
    title : `${RENDERED}/${fed} as commit ${short} holds it`,
    word  : 'Data'
  } as const
  const releases = [...Map.groupBy(visual.data, datum => DATA[datum].release)].map(([release, files]): Field => {
    const carried   = LISTED.format(files.map(carriedFor))
    const milestone = milestoneOf(release)
    return release === built.unreleased ? {
      href  : `${built.repository}/issues?q=${encodeURIComponent(`milestone:"${milestone}"`)}`,
      label : release,
      title : `Milestone ${milestone}, whose release ${release} is not yet published and will carry ${carried}`,
      word  : 'Unreleased'
    } : {
      href  : `${built.repository}/releases/tag/${release}`,
      label : release,
      title : `Release ${release}, whose tars carry ${carried}`,
      word  : 'Release'
    }
  })
  return [commit, data, ...releases]
}

/**
 * The fields of `fieldsOf` under the word each stands under, in the order they
 * arrive, so a visual's releases read as one word over each release.
 *
 * Args:
 *   built  : Where the site's build stands.
 *   visual : The visual the stamp stands beneath.
 */
export const worded = (built: Provenance, visual: Stamped): [Field['word'], Field[]][] =>
  [...Map.groupBy(fieldsOf(built, visual), each => each.word)]
