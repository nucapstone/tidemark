import fs   from 'node:fs'
import path from 'node:path'

import { requireString } from './require-string.ts'

export interface ContentPage {
  slug  : string
  title : string
}

export function contentPages(directory: string): ContentPage[] {
  return fs
    .readdirSync(directory)
    .filter(isContentPage)
    .toSorted()
    .map(file => ({
      slug  : path.basename(file, '.md'),
      title : pageTitle(path.join(directory, file))
    }))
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
