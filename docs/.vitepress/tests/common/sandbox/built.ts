import { provenance }  from '../../../lib/config/visuals.ts'
import { readingData } from '../../../lib/shared/sandbox/schemas.ts'
import { sidebar }     from '../front/front.ts'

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
