import fs   from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { FIGURES }           from '../../lib/config/figures.ts'
import { pagesDir }          from '../../lib/shared/site/paths.ts'
import { PAGES, markdownOf } from '../common/pages.ts'
import { renderer }          from '../common/renderer.ts'

const md = await renderer()

const drawings = (sources: readonly string[]): string[] =>
  [...new Set(sources.map(source => path.basename(source, '.svg')))].toSorted()

const embedded = PAGES.flatMap(page => md.parse(markdownOf(page), {}))
  .flatMap(token => token.children ?? [])
  .filter(token => token.type === 'image')
  .map(token => token.attrGet('src')!)
  .filter(source => source.endsWith('.svg'))

describe('the drawings a page embeds', () => {
  it('names exactly the drawings the pages embed', () => {
    expect(drawings(embedded)).toStrictEqual(Object.keys(FIGURES).toSorted())
  })

  it('names every committed drawing, so none is left for the suite to miss', () => {
    const committed = fs.globSync('*.svg', { cwd: path.join(pagesDir(import.meta.url), 'figures') })
    expect(drawings(committed)).toStrictEqual(Object.keys(FIGURES).toSorted())
  })
})
