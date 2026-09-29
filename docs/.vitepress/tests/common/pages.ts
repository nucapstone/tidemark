import fs   from 'node:fs'
import path from 'node:path'

import { pagesDir } from '../../lib/shared/site/paths.ts'

const DIRECTORY = pagesDir(import.meta.url)
/**
 * Every page the site builds, named as VitePress names it, relative to the
 * pages folder.
 */
export const PAGES = fs.globSync('**/*.md', { cwd: DIRECTORY })

export const markdownOf = (page: string): string => fs.readFileSync(path.join(DIRECTORY, page), 'utf8')

/**
 * The file a route is built from, where a route ending on a slash names the
 * `index.md` of its directory.
 */
export const pageFile = (route: string): string => `${route.replace(/\/$/u, '/index').slice(1)}.md`
