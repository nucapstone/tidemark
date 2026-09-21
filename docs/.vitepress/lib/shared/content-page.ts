import fs   from 'node:fs'
import path from 'node:path'

import { requireString } from './require-string.ts'

export interface ContentPage {
  slug  : string
  title : string
}

/**
 * Lists one section's pages, each titled by its own first heading, ordered by
 * the slugs `leading` names and then by name.
 *
 * Args:
 *   directory : The folder the section's pages sit in.
 *   leading   : The slugs that lead the section, in the order a reader meets
 *     them. A page these do not name follows them, ordered by its own name.
 */
export function contentPages(directory: string, leading: readonly string[] = []): ContentPage[] {
  const ranked = (slug: string): number => {
    const found = leading.indexOf(slug)
    return found === -1 ? leading.length : found
  }

  return fs
    .readdirSync(directory)
    .filter(isContentPage)
    .toSorted()
    .map(file => ({
      slug  : path.basename(file, '.md'),
      title : pageTitle(path.join(directory, file))
    }))
    .toSorted((one, other) => ranked(one.slug) - ranked(other.slug))
}

const isContentPage = (name: string): boolean =>
  name.endsWith('.md') && name !== 'index.md'

const markdownH1 = (content: string): string | undefined =>
  content.split('\n').find(line => line.startsWith('# '))?.slice(2).trim()

function pageTitle(file: string): string {
  return requireString(
    markdownH1(fs.readFileSync(file, 'utf8')),
    `${file} carries no first-level heading to name it by`
  )
}
