import fs   from 'node:fs'
import path from 'node:path'

import { FETCHED, RUNS } from '../shared/data/clone.ts'
import { PUBLISHERS }    from '../shared/data/holdings.ts'
import type { Tar }      from '../shared/data/unpack.ts'
import type { Cloned }   from '../shared/site/content-schemas.ts'
import { repoRoot }      from '../shared/site/paths.ts'
import { rendering }     from './rendering.ts'

/**
 * The record of the files the next release spans, as the package ships it
 * beside `parts.json`, keyed by each file's name.
 */
interface Packs {
  assets: Readonly<Record<string, unknown>>
}

/**
 * The name of a file of a pack's tar, the pack's own or one cycle's, whole or
 * one numbered piece, as `Pack.pattern` in `tidemark.sources.storage.releases`
 * spells it, capturing the pack and the cycle.
 */
const ASSET = /^(?<pack>.+?)(?:-(?<cycle>\d+))?\.tar\.zst(?:\.\d+)?$/u
/**
 * What the strip names each pack's tar, and the service whose data it holds,
 * which sets the row it stands in and the place on the clone it fills, none
 * for a pack no service builds.
 */
export const PACKS: Readonly<Record<string, { from: string | null, name: string }>> = {
  'catalog'            : { from: null, name: 'service answers' },
  'coast'              : { from: null, name: 'coastline' },
  'coops'              : { from: 'CO-OPS', name: 'NOAA stations' },
  'coops-predictions'  : { from: 'CO-OPS', name: 'NOAA predictions' },
  'erddap'             : { from: 'ERDDAP', name: 'ERDDAP gauges' },
  'geoid'              : { from: null, name: 'GEOID18' },
  'gnss'               : { from: null, name: 'NGL' },
  'swot-expert'        : { from: 'PO.DAAC', name: 'Level 2 Expert' },
  'swot-l3-unsmoothed' : { from: 'AVISO', name: 'Level 3 Unsmoothed' },
  'swot-unsmoothed'    : { from: 'PO.DAAC', name: 'Level 2 Unsmoothed' },
  'usgs'               : { from: 'USGS', name: 'USGS gauges' }
}

/**
 * Reads the tars of the files the package's `packs.json` pins, which the
 * next release spans.
 *
 * Args:
 *   metaUrl: Where the configuration sits, from which `packs.json` is found.
 */
function unpackedOf(metaUrl: string): Tar[] {
  const file  = path.join(repoRoot(metaUrl), 'src', 'tidemark', 'sources', 'swot', 'manifests', 'packs.json')
  const packs = JSON.parse(fs.readFileSync(file, 'utf8')) as Packs
  return tarsOf(Object.keys(packs.assets))
}

/**
 * Renders the commands a reader runs for each kind of data and each service,
 * exactly as the site renders every code block, with its highlighting, its
 * label, and its copy button, beside the tars the release unpacks into the
 * clone.
 *
 * Args:
 *   metaUrl : Where the configuration sits, from which `packs.json` is found.
 *   srcDir  : The folder the site's pages sit in.
 */
export const clonedOf = (metaUrl: string, srcDir: string): Promise<Cloned> => rendering(srcDir, async md => ({
  blocks : Object.fromEntries(await Promise.all([...RUNS].map(async ([key, runs]) =>
    [key, await md.renderAsync(`\`\`\`bash\n${runs.join('\n')}\n\`\`\`\n`)]))),
  tars   : unpackedOf(metaUrl)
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
  const bare  = [...packs.keys()].find(pack => !(pack in PACKS))
  if (bare !== undefined) throw new Error(`packs.json pins ${bare}, a pack the strip of a fresh clone has no name for`)
  const tars  = Object.entries(PACKS).flatMap(([pack, { from, name }]): Tar[] => {
    const files  = packs.get(pack) ?? []
    const place  = FETCHED.find(holding => from !== null && holding.built.includes(from))?.key ?? null
    const cycles = [...new Set(files.flatMap(file => file.cycle ?? []))].toSorted()
    const whole  = files.some(file => file.cycle === undefined)
    return [
      { asset: `${pack}.tar.zst`, from, name: cycles.length === 0 ? name : `${name} manifest`, place, tars: Number(whole) },
      { asset: `${pack}-${cycles[0]}.tar.zst`, from, name: `${name} cycles`, place, tars: cycles.length }
    ].filter(tar => tar.tars > 0)
  })
  const services = [...PUBLISHERS.map(publisher => publisher.key), null]
  return services.flatMap(service => tars.filter(tar => tar.from === service))
}

