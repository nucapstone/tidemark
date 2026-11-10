import fs   from 'node:fs'
import path from 'node:path'

import { pagesDir, repoRoot } from '../../../lib/shared/site/paths.ts'

const DIRECTORY = pagesDir(import.meta.url)
/**
 * Every page the site builds, named as VitePress names it, relative to the
 * pages folder.
 */
export const PAGES = fs.globSync('**/*.md', { cwd: DIRECTORY })

/**
 * The README GitHub shows on the repository's front, which plays the reel under About
 * and opens three of the site's pages from the panes of Where to Start.
 */
export const README = fs.readFileSync(path.join(repoRoot(import.meta.url), '.github/README.md'), 'utf8')

export const markdownOf = (page: string): string => fs.readFileSync(path.join(DIRECTORY, page), 'utf8')

