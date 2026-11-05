import type { Mark }                                      from '../drawing/paint.ts'
import { DATA, type Datum, type Provenance, type Visual } from './schemas.ts'

/**
 * One short field a visual's stamp opens on, its word over a value that links
 * where the value can be read on GitHub.
 */
export interface Field {
  href  : string
  label : string
  title : string
  word  : 'Commit' | 'Data' | 'Release'
}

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
 * it reads one, since a release's data feeds that file alone, and its first
 * otherwise, or nothing for a visual reading none.
 */
export const fedBy = (visual: Visual): Datum | undefined =>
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
 * The fields a visual's stamp opens on, meaning the commit the build read,
 * then the data file it reads at that commit, then the release `lineage.json`
 * records for that file, whose tars carry the parts it is rebuilt from, each
 * where the visual has one, so a visual reading no such file names its commit
 * alone.
 *
 * Args:
 *   built  : Where the site's build stands.
 *   visual : The visual the stamp stands beneath.
 */
export function fieldsOf(built: Provenance, visual: Visual): Field[] {
  const short  = built.commit.slice(0, 7)
  const commit = {
    href  : `${built.repository}/tree/${built.commit}`,
    label : short,
    title : `The repository at commit ${built.commit}`,
    word  : 'Commit'
  } as const
  const fed = fedBy(visual)
  if (fed === undefined) return [commit]
  const data = {
    href  : blobOf(built, fed),
    label : fed,
    title : `${RENDERED}/${fed} as commit ${short} holds it`,
    word  : 'Data'
  } as const
  const { release } = DATA[fed]
  return release === null ? [commit, data] : [commit, data, {
    href  : `${built.repository}/releases/tag/${release}`,
    label : release,
    title : `Release ${release}, whose tars carry the ${partsOf(fed).toLocaleString('en-US')} SWOT parts `
          + `${fed} is rebuilt from`,
    word  : 'Release'
  }]
}
