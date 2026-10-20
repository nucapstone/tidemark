import fs   from 'node:fs'
import path from 'node:path'

import { buildSidebar } from '../../lib/config/navigation.ts'
import { pagesDir }     from '../../lib/shared/site/paths.ts'

const DIRECTORY = pagesDir(import.meta.url)
/**
 * Every page the site builds, named as VitePress names it, relative to the
 * pages folder.
 */
export const PAGES   = fs.globSync('**/*.md', { cwd: DIRECTORY })
/**
 * The sidebar the configuration builds from each page's heading.
 */
export const SIDEBAR = await buildSidebar(DIRECTORY)

export const markdownOf = (page: string): string => fs.readFileSync(path.join(DIRECTORY, page), 'utf8')

