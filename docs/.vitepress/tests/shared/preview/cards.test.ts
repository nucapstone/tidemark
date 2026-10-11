import { createHash } from 'node:crypto'
import fs             from 'node:fs'
import path           from 'node:path'

import { ls, put }                          from 'cacache'
import { beforeEach, describe, expect, vi } from 'vitest'

import { Cards, TOUCH_ICON } from '../../../lib/shared/preview/cards.ts'
import * as preview          from '../../../lib/shared/preview/preview.ts'
import { test }              from '../../common/checkout.ts'
import { KIT, SOURCES }      from '../../common/preview.ts'

vi.mock('../../../lib/shared/preview/preview.ts', { spy: true })

const SHOWN = new Map([
  ['index.png', new preview.Previewed('Tidemark')],
  ['sources/stations.png', new preview.Previewed('Inside the Station Catalog', SOURCES)]
])

describe('the cards a build writes', () => {
  beforeEach(() => {
    vi.mocked(preview.rasterized)
      .mockImplementation(svg => Promise.resolve(createHash('sha256').update(svg).digest()))
  })

  test('draws every card beside the page naming it, and the touch icon at the root', async ({ checkout }) => {
    const { root } = checkout()
    await new Cards(path.join(root, 'cache'), KIT).write(path.join(root, 'dist'), SHOWN)
    expect(fs.globSync('**/*.png', { cwd: path.join(root, 'dist') }).toSorted())
      .toStrictEqual([TOUCH_ICON, 'index.png', 'sources/stations.png'])
  })

  test('draws again only the card whose page changed, taking every other one from the cache',
    async ({ checkout }) => {
      const { root } = checkout()
      const cards    = new Cards(path.join(root, 'cache'), KIT)
      const renamed  = new Map(SHOWN).set('sources/stations.png', new preview.Previewed('Renamed', SOURCES))
      await cards.write(path.join(root, 'first'), SHOWN)
      await cards.write(path.join(root, 'second'), renamed)
      expect(vi.mocked(preview.rasterized)).toHaveBeenCalledTimes(SHOWN.size + 1)
      expect(fs.readFileSync(path.join(root, 'second', 'index.png')))
        .toStrictEqual(fs.readFileSync(path.join(root, 'first', 'index.png')))
    })

  test('draws every card again once a renderer moves to another release', async ({ checkout }) => {
    const { root } = checkout()
    const cache    = path.join(root, 'cache')
    await new Cards(cache, KIT).write(path.join(root, 'first'), SHOWN)
    await new Cards(cache, KIT, 'satori@0.0.0').write(path.join(root, 'second'), SHOWN)
    expect(vi.mocked(preview.rasterized)).toHaveBeenCalledTimes(SHOWN.size * 2)
  })

  test('drops every card the build did not write from the cache', async ({ checkout }) => {
    const { root } = checkout()
    const cache    = path.join(root, 'cache')
    await put(cache, 'a card no page names', Buffer.from('stale'))
    await new Cards(cache, KIT).write(path.join(root, 'dist'), SHOWN)
    expect(Object.keys(await ls(cache))).not.toContain('a card no page names')
  })

  test('says whether a card stands in the built site', ({ checkout }) => {
    const { root } = checkout({ 'dist/index.png': '' })
    const cards    = new Cards(path.join(root, 'cache'), KIT)
    const dist     = path.join(root, 'dist')
    expect([cards.wrote(dist, 'index.png'), cards.wrote(dist, 'gone.png')]).toStrictEqual([true, false])
  })
})
