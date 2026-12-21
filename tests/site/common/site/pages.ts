import fs from 'node:fs'
import path from 'node:path'

import { projectFacts } from '../../../../docs/.vitepress/lib/shared/site/manifest.ts'
import { pagesDir, repoRoot } from '../../../../docs/.vitepress/lib/shared/site/paths.ts'

const DIRECTORY = pagesDir(import.meta.url)
/**
 * Every page the site builds, named as VitePress names it, relative to the
 * pages folder.
 */
export const PAGES = fs.globSync('**/*.md', { cwd: DIRECTORY })

/**
 * The README GitHub shows on the repository's front, which plays the reel under About
 * and opens a page from each pane of Where to Start.
 */
export const README = fs.readFileSync(path.join(repoRoot(import.meta.url), '.github/README.md'), 'utf8')

const { pathname } = new URL(projectFacts(import.meta.url).repository)
export const RAW = `https://raw.githubusercontent.com${pathname}/main/`

export const markdownOf = (page: string): string => fs.readFileSync(path.join(DIRECTORY, page), 'utf8')
