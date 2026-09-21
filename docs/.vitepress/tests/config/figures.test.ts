import fs   from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { FIGURES }  from '../../lib/config/figures.ts'
import { pagesDir } from '../../lib/shared/paths.ts'

const pages = pagesDir(import.meta.url)

/** Every drawing the site's own pages embed, as the source each Markdown image names. */
const sources = fs
  .readdirSync(pages, { encoding: 'utf8', recursive: true })
  .filter(name => name.endsWith('.md'))
  .flatMap(name => [...fs.readFileSync(path.join(pages, name), 'utf8')
    .matchAll(/!\[[^\]]*\]\(([^)]+\.svg)\)/gu)].map(found => found[1]!))

describe('the drawings a page embeds', () => {
  it('names exactly the drawings the pages embed', () => {
    expect([...new Set(sources.map(source => path.basename(source, '.svg')))].toSorted())
      .toStrictEqual(Object.keys(FIGURES).toSorted())
  })

  it('names every committed drawing, so none is left for the suite to miss', () => {
    expect(Object.keys(FIGURES).toSorted()).toStrictEqual(
      fs.readdirSync(path.join(pages, 'figures')).map(file => path.basename(file, '.svg')).toSorted()
    )
  })
})
