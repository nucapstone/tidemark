import { defineRoutes } from 'vitepress'

import { buildSidebar } from '../../../.vitepress/lib/config/navigation.ts'
import { routesOf }     from '../../../.vitepress/lib/config/sandbox.ts'
import { provenance }   from '../../../.vitepress/lib/config/visuals.ts'
import { pagesDir }     from '../../../.vitepress/lib/shared/site/paths.ts'

/**
 * Builds the sandbox's page once for each visual it lists, at the address its
 * cabinet lifts that visual at, read from the same pages and module graph the
 * configuration reads.
 */
export default defineRoutes({
  paths: async () => routesOf((await provenance(import.meta.url, await buildSidebar(pagesDir(import.meta.url)))).built.visuals)
})
