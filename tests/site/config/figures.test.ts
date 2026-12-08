import fs   from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { FIGURES }           from '../../../docs/.vitepress/lib/config/figures.ts'
import { PLACED }            from '../../../docs/.vitepress/lib/config/placements.ts'
import { pagesDir }          from '../../../docs/.vitepress/lib/shared/site/paths.ts'
import { COMMITTED }         from '../common/drawing/drawn.ts'
import { PAGES, markdownOf } from '../common/site/pages.ts'
import { renderer }          from '../common/site/renderer.ts'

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

  // The snapshot is the committed file, so `mise draw` writes what a page embeds.
  it.for(Object.entries(COMMITTED))('writes %s as the file its page embeds', async ([name, { file }]) => {
    await expect(file).toMatchFileSnapshot(`../../../docs/pages/figures/${name}.svg`)
  })
})

describe('the frame the cycle’s figure opens on', () => {
  it('credits the terrain’s grid beside the sources the network reads', () => {
    expect(FIGURES.network_cycle!.cites).toContain('ryan2009')
  })
})

describe('the drawings a widget opens on', () => {
  const resting = Object.entries(PLACED).flatMap(([page, placed]) =>
    placed.flatMap(one => one.rests ?? []).map(rests => [page, rests] as const))

  it.for(resting)('has %s embed %s, a drawing mise draw commits', ([page, rests]) => {
    const figure = path.posix.relative(path.posix.dirname(page), `figures/${rests}.svg`)
    expect([markdownOf(page).includes(`(${figure})`), Object.hasOwn(FIGURES, rests)]).toStrictEqual([true, true])
  })
})
