import fs   from 'node:fs'
import path from 'node:path'

import { pagesDir } from '../../../lib/shared/site/paths.ts'

const DIRECTORY = pagesDir(import.meta.url)
/**
 * Every page the site builds, named as VitePress names it, relative to the
 * pages folder.
 */
export const PAGES = fs.globSync('**/*.md', { cwd: DIRECTORY })

/**
 * The Markdown a page renders, each file it includes read in where the page
 * names it, as VitePress reads a page a dynamic route builds from the page it
 * includes.
 */
export const markdownOf = (page: string): string => fs.readFileSync(path.join(DIRECTORY, page), 'utf8')
  .replaceAll(/<!-- @include: (\S+) -->/gu, (_, included: string) => markdownOf(path.join(path.dirname(page), included)))

