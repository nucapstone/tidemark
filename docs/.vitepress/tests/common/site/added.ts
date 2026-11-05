import { liftedData } from '../../../lib/config/sandbox.ts'
import { pagesDir }   from '../../../lib/shared/site/paths.ts'
import { built }      from '../sandbox/built.ts'
import { SIDEBAR }    from './sidebar.ts'

/**
 * The transform the configuration hands VitePress, beside the plugin serving
 * what it adds to each page holding a visual the sandbox lists, built once from
 * the site's own pages for every suite reading them.
 */
export const { placed, transform } = await liftedData(import.meta.url, pagesDir(import.meta.url), SIDEBAR, built.visuals)
