import fs from 'node:fs'
import path from 'node:path'

import { FETCHED, RUNS } from '../shared/data/clone.ts'
import { PUBLISHERS } from '../shared/data/holdings.ts'
import type { Tar } from '../shared/data/unpack.ts'
import type { Cloned } from '../shared/site/content-schemas.ts'
import { repoRoot } from '../shared/site/paths.ts'
import { rendering } from './rendering.ts'

/**
 * The name of a file of a pack's tar, the pack's own or one cycle's, whole or
 * one numbered piece, as `Pack.pattern` in `tidemark.sources.storage.releases`
 * spells it, capturing the pack and the cycle.
 */
const ASSET = /^(?<pack>.+?)(?:-(?<cycle>calval|\d+(?:-\d+)?))?\.tar\.zst(?:\.\d+)?$/u
/**
 * What the strip names each pack's tar, and the service whose data it holds,
 * which sets the row it stands in and the place on the clone it fills, none
 * for a pack no service builds.
 */
export const PACKS: Readonly<Record<string, { from: string | null; name: string }>> = {
  catalog: { from: null, name: 'service answers' },
  coast: { from: null, name: 'coastline' },
  coops: { from: 'CO-OPS', name: 'NOAA stations' },
  'coops-predictions': { from: 'CO-OPS', name: 'NOAA predictions' },
  erddap: { from: 'ERDDAP', name: 'ERDDAP gauges' },
  geoid: { from: null, name: 'GEOID18' },
  gnss: { from: null, name: 'NGL' },
  'swot-expert': { from: 'PO.DAAC', name: 'Level 2 Expert' },
  'swot-l3-unsmoothed': { from: 'AVISO', name: 'Level 3 Unsmoothed' },
  'swot-unsmoothed': { from: 'PO.DAAC', name: 'Level 2 Unsmoothed' },
  usgs: { from: 'USGS', name: 'USGS gauges' }
}

const padded = (n: number): string => String(n).padStart(3, '0')

/**
 * Derives the segments shown in the strip from the checkout's pass names.
 * Match Pack.segment_for and Pack.settled_through without a registry read.
 */
function unpackedOf(metaUrl: string): Tar[] {
  const file = path.join(repoRoot(metaUrl), 'src', 'tidemark', 'sources', 'swot', 'manifests', 'parts.json')
  const { compare } = JSON.parse(fs.readFileSync(file, 'utf8')) as {
    compare: Record<string, { digests: Record<string, string> }>
  }
  const assets = Object.keys(PACKS).map(pack => `${pack}.tar.zst`)
  for (const [folder, record] of Object.entries(compare)) {
    if (!folder.startsWith('swot/')) continue
    const pack = folder.replace('/l2/', '/').replaceAll('/', '-')
    const cycles = Object.keys(record.digests).flatMap(name => {
      const cycle = /^SWOT_\w+?_(\d{3})_\d{3}_.*\.nc$/u.exec(name)?.[1]
      return cycle === undefined ? [] : [Number(cycle)]
    })
    const latest = Math.max(1, ...cycles.filter(cycle => cycle < 400))
    const settled = Math.floor((latest - 1) / 10) * 10
    for (const cycle of new Set(cycles)) {
      const start = Math.floor((cycle - 1) / 10) * 10 + 1
      const segment =
        cycle >= 400
          ? 'calval'
          : cycle > 0 && cycle <= settled
            ? `${padded(start)}-${padded(start + 9)}`
            : padded(cycle)
      assets.push(`${pack}-${segment}.tar.zst`)
    }
  }
  return tarsOf(assets)
}

/**
 * Renders the commands a reader runs for each kind of data and each service,
 * exactly as the site renders every code block, with its highlighting, its
 * label, and its copy button, beside the tars the release unpacks into the
 * clone.
 *
 * Args:
 *   metaUrl : Where the configuration sits, from which `parts.json` is found.
 *   srcDir  : The folder the site's pages sit in.
 */
export const clonedOf = (metaUrl: string, srcDir: string): Promise<Cloned> =>
  rendering(srcDir, async md => ({
    blocks: Object.fromEntries(
      await Promise.all(
        [...RUNS].map(async ([key, runs]) => [key, await md.renderAsync(`\`\`\`bash\n${runs.join('\n')}\n\`\`\`\n`)])
      )
    ),
    tars: unpackedOf(metaUrl)
  }))

/**
 * Reads the tars of `assets`, the files a release spans, in the order a fresh
 * clone unpacks them, which is the order the strip shows them: the tars of
 * each service, in the order the services stand, then the tars no service
 * builds, each group in the order `PACKS` names its packs. A pack's own tar,
 * where `assets` names one, comes before the run of its cycles' tars, and the
 * pieces of one tar count once.
 *
 * Raises:
 *   Error: Where a file names a pack the strip does not name.
 */
export function tarsOf(assets: readonly string[]): Tar[] {
  const found = assets.map(asset => ASSET.exec(asset)?.groups).filter(groups => groups !== undefined)
  const packs = Map.groupBy(found, groups => groups.pack!)
  const bare = [...packs.keys()].find(pack => !(pack in PACKS))
  if (bare !== undefined) throw new Error(`Unknown pack ${bare}, a pack the strip of a fresh clone has no name for`)
  const tars = Object.entries(PACKS).flatMap(([pack, { from, name }]): Tar[] => {
    const files = packs.get(pack) ?? []
    const place = FETCHED.find(holding => from !== null && holding.built.includes(from))?.key ?? null
    const cycles = [...new Set(files.flatMap(file => file.cycle ?? []))].toSorted()
    const whole = files.some(file => file.cycle === undefined)
    return [
      {
        asset: `${pack}.tar.zst`,
        from,
        name: cycles.length === 0 ? name : `${name} manifest`,
        place,
        tars: Number(whole)
      },
      { asset: `${pack}-${cycles[0]}.tar.zst`, from, name: `${name} cycles`, place, tars: cycles.length }
    ].filter(tar => tar.tars > 0)
  })
  const services = [...PUBLISHERS.map(publisher => publisher.key), null]
  return services.flatMap(service => tars.filter(tar => tar.from === service))
}
