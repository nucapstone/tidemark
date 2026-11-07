import path   from 'node:path'
import { vi } from 'vitest'

import { closure }           from '../../../lib/config/lineage.ts'
import { provenance }        from '../../../lib/config/visuals.ts'
import { DATA, readingData } from '../../../lib/shared/sandbox/schemas.ts'
import { sidebar }           from '../front/front.ts'

/**
 * Where the site's build stands, every visual it places among it, the module
 * graph of the registries each visual and its card are drawn from, and the
 * plugin weighing each visual's chunks, read once as the configuration reads
 * them from the site's own pages and modules.
 */
export const { built, scan, weighed } = await provenance(import.meta.url, sidebar)
/**
 * The visuals the sandbox lists, those of the build's visuals that read data,
 * in the order a reader meets them.
 */
export const listed = readingData(built.visuals)
/**
 * A build at a commit whose version the release `schedule.json` records is
 * drafted under, which `gha:roll` has not yet published.
 */
export const DRAFTING = { ...built, unreleased: DATA['schedule.json'].release }
/**
 * A build `gha:roll` runs once it has published the release the commit's
 * version names.
 */
export const PUBLISHED = { ...built, unreleased: null }
/**
 * A build whose version has moved past every release a file records, as
 * `[project].version` does once the week's bump merges.
 */
export const MIDWEEK = { ...built, unreleased: '99.0.0' }
/**
 * The name of each data file the site holds, meaning those `docs:render`
 * writes and the coastline, that the module at the end of `end` reaches
 * through its static imports alone, which a build sets in the chunk loading
 * that module.
 */
export const staticData = (end: string): string[] => {
  const statically = new Map([...scan.graph].map(([id, info]) => [id, { dynamicallyImportedIds: [], importedIds: info.importedIds }]))
  return [...closure(statically, [...scan.graph.keys()].filter(id => id.endsWith(end)))]
    .filter(id => /\/lib\/(?:rendered|data)\/[^/]+\.json$/u.test(id)).map(id => path.basename(id)).toSorted()
}
/**
 * A release no file records, which a test holds the station catalog at to read
 * a visual whose two files name different releases.
 */
export const LATER = '99.1.0'
/**
 * Holds the station catalog at `release` for the one test calling it.
 */
export const stationsAt = (release: string): void => {
  const stations = { ...DATA['stations.json'], release }
  vi.spyOn(DATA, 'stations.json', 'get').mockReturnValue(stations)
}
