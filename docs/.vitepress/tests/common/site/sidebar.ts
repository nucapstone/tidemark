import { buildSidebar } from '../../../lib/config/navigation.ts'
import { pagesDir }     from '../../../lib/shared/site/paths.ts'

/**
 * The sidebar the configuration builds from each page's heading, kept apart
 * from the pages so the matchers every suite loads never build it.
 */
export const SIDEBAR = await buildSidebar(pagesDir(import.meta.url))
