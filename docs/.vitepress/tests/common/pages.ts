import fs   from 'node:fs'
import path from 'node:path'

import { globSync } from 'tinyglobby'

import { pagesDir } from '../../lib/shared/paths.ts'

const DIRECTORY = pagesDir(import.meta.url)
/**
 * Every page the site builds, named as VitePress names it, relative to the
 * pages folder.
 */
export const PAGES = globSync('**/*.md', { cwd: DIRECTORY })

export const markdownOf = (page: string): string => fs.readFileSync(path.join(DIRECTORY, page), 'utf8')
export const pageFile   = (route: string): string => `${route.slice(1)}.md`
