import fs   from 'node:fs'
import path from 'node:path'

import type { MarkdownRenderer } from 'vitepress'

import { buildSidebar } from '../../lib/config/navigation.ts'
import { ParsedPage }   from '../../lib/config/reading.ts'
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

/**
 * A page the site builds, named relative to the pages folder, as the plate
 * reads it through `md`.
 */
export const parsedOf = (md: MarkdownRenderer, page: string): ParsedPage =>
  ParsedPage.read(md, DIRECTORY, page)
