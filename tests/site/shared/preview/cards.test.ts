import { createHash } from 'node:crypto'
import fs             from 'node:fs'
import path           from 'node:path'

import { get, ls, put, rm }                 from 'cacache'
import { beforeEach, describe, expect, vi } from 'vitest'

import manifest              from '../../../../package.json' with { type: 'json' }
import { Cards, TOUCH_ICON } from '../../../../docs/.vitepress/lib/shared/preview/cards.ts'
import * as preview          from '../../../../docs/.vitepress/lib/shared/preview/preview.ts'
import { test }              from '../../common/harness/checkout.ts'
import { KIT, SECOND }       from '../../common/preview/preview.ts'

const SHOWN = new Map([
  ['index.png', new preview.Previewed('Tidemark')],
  ['data/stations.png', new preview.Previewed('Inside the Station Catalog', SECOND)]
])
const RENAMED = new Map([['data/stations.png', new preview.Previewed('Renamed', SECOND)]])

beforeEach(() => {
  vi.spyOn(preview, 'rasterized')
    .mockImplementation(svg => Promise.resolve(createHash('sha256').update(svg).digest()))
})

describe('the cards a build writes', () => {
  test('draws every card beside the page naming it, and the touch icon at the root', async ({ checkout }) => {
    const { root } = checkout()
    await new Cards(path.join(root, 'cache'), KIT).write(path.join(root, 'dist'), SHOWN)
    expect(fs.globSync('**/*.png', { cwd: path.join(root, 'dist') }).toSorted())
      .toStrictEqual([TOUCH_ICON, 'data/stations.png', 'index.png'])
  })

  test('writes each card as the PNG drawn from its own SVG', async ({ checkout }) => {
    const { root } = checkout()
    await new Cards(path.join(root, 'cache'), KIT).write(path.join(root, 'dist'), SHOWN)
    const drawn = await Promise.all([...SHOWN.values()].map(async shown =>
      preview.rasterized(await shown.drawn(KIT))))
    expect([...SHOWN.keys()].map(card => fs.readFileSync(path.join(root, 'dist', card)))).toStrictEqual(drawn)
  })

  test('writes a card named with .webp as the WebP of its SVG drawn 680 pixels wide', async ({ checkout }) => {
    const { root } = checkout()
    const webp     = vi.spyOn(preview, 'webp').mockResolvedValue(Buffer.from('webp'))
    const shown    = SHOWN.get('index.png')!
    await new Cards(path.join(root, 'cache'), KIT).write(path.join(root, 'dist'), new Map([['reproduce/sandbox/ring.webp', shown]]))
    expect([
      vi.mocked(preview.rasterized).mock.calls[0],
      webp.mock.calls.length,
      fs.readFileSync(path.join(root, 'dist', 'reproduce/sandbox/ring.webp'), 'utf8')
    ]).toStrictEqual([[await shown.drawn(KIT), { fitTo: { mode: 'width', value: 680 } }], 1, 'webp'])
  })

  test('says whether a card stands in the built site', ({ checkout }) => {
    const { root } = checkout({ 'dist/index.png': '' })
    const cards    = new Cards(path.join(root, 'cache'), KIT)
    const dist     = path.join(root, 'dist')
    expect([cards.wrote(dist, 'index.png'), cards.wrote(dist, 'gone.png')]).toStrictEqual([true, false])
  })
})

describe('the cache a build keeps', () => {
  test('draws again only the card whose page changed, taking every other one from the cache',
    async ({ checkout }) => {
      const { root } = checkout()
      const cards    = new Cards(path.join(root, 'cache'), KIT)
      await cards.write(path.join(root, 'first'), SHOWN)
      await cards.write(path.join(root, 'second'), new Map([...SHOWN, ...RENAMED]))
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

  test('keys every card by its SVG beside each renderer at the release the manifest pins and its form',
    async ({ checkout }) => {
      const { root } = checkout()
      const cache    = path.join(root, 'cache')
      const pinned   = (['satori', '@resvg/resvg-js', 'sharp'] as const)
        .map(name => `${name}@${manifest.devDependencies[name]}`)
        .join(' ')
      await new Cards(cache, KIT).write(path.join(root, 'dist'), SHOWN)
      const keys = await Promise.all([...SHOWN.values()].map(async shown =>
        createHash('sha256').update(await shown.drawn(KIT)).update(pinned).update(JSON.stringify({ extension: '.png', type: 'image/png', width: 1200 })).digest('hex')))
      expect(Object.keys(await ls(cache)).toSorted()).toStrictEqual([...keys, `built ${path.join(root, 'dist')}`].toSorted())
    })

  test('drops every card no build wrote from the cache', async ({ checkout }) => {
    const { root } = checkout()
    const cache    = path.join(root, 'cache')
    const stale    = await put(cache, 'a card no page names', Buffer.from('stale'))
    await new Cards(cache, KIT).write(path.join(root, 'dist'), SHOWN)
    expect([Object.keys(await ls(cache)).includes('a card no page names'), await get.hasContent(cache, stale)])
      .toStrictEqual([false, false])
  })
})

describe('the cache builds share', () => {
  test('keeps every card another build sharing the cache wrote', async ({ checkout }) => {
    const { root } = checkout()
    const cache    = path.join(root, 'cache')
    await new Cards(cache, KIT).write(path.join(root, 'checkout'), SHOWN)
    await new Cards(cache, KIT).write(path.join(root, 'replay'), RENAMED)
    await new Cards(cache, KIT).write(path.join(root, 'checkout'), SHOWN)
    expect(vi.mocked(preview.rasterized)).toHaveBeenCalledTimes(SHOWN.size + 1)
  })

  test('records a build again only once the cards it wrote change', async ({ checkout }) => {
    const { root } = checkout()
    const cache    = path.join(root, 'cache')
    const dist     = path.join(root, 'dist')
    const recorded = async () => (await get.info(cache, `built ${dist}`))?.time
    await new Cards(cache, KIT).write(dist, SHOWN)
    const first = await recorded()
    await new Cards(cache, KIT).write(dist, SHOWN)
    expect(await recorded()).toBe(first)
  })

  test('records a build again once the cards it wrote change', async ({ checkout }) => {
    const { root } = checkout()
    const cache    = path.join(root, 'cache')
    const dist     = path.join(root, 'dist')
    await new Cards(cache, KIT).write(dist, SHOWN)
    await new Cards(cache, KIT).write(dist, RENAMED)
    await new Cards(cache, KIT).write(dist, RENAMED)
    expect(vi.mocked(preview.rasterized)).toHaveBeenCalledTimes(SHOWN.size + 1)
  })

  test('drops the cards of a build whose site is gone', async ({ checkout }) => {
    const { root } = checkout()
    const cache    = path.join(root, 'cache')
    await new Cards(cache, KIT).write(path.join(root, 'replay'), RENAMED)
    fs.renameSync(path.join(root, 'replay'), path.join(root, 'gone'))
    await new Cards(cache, KIT).write(path.join(root, 'checkout'), SHOWN)
    expect(Object.keys(await ls(cache))).toHaveLength(SHOWN.size + 1)
  })
})

describe('the record a build keeps', () => {
  test('keeps one entry in the record of a build whose cards changed', async ({ checkout }) => {
    const { root } = checkout()
    const cache    = path.join(root, 'cache')
    const dist     = path.join(root, 'dist')
    await new Cards(cache, KIT).write(dist, SHOWN)
    await new Cards(cache, KIT).write(dist, RENAMED)
    await new Cards(cache, KIT).write(dist, SHOWN)
    const hashed   = createHash('sha256').update(`built ${dist}`).digest('hex')
    const bucket   = path.join(cache, 'index-v5', hashed.slice(0, 2), hashed.slice(2, 4), hashed.slice(4))
    expect(fs.readFileSync(bucket, 'utf8').split('\n').filter(Boolean)).toHaveLength(1)
  })
})

describe('the content builds sharing the cache drop', () => {
  test('lets two builds drop the same stale cards at once', async ({ checkout }) => {
    const { root } = checkout()
    const cache    = path.join(root, 'cache')
    const stale    = await Promise.all(Array.from({ length: 256 }, (_, n) => `stale ${n}`)
      .map(key => put(cache, key, Buffer.from(key))))
    await Promise.all(['checkout', 'replay']
      .map(dist => new Cards(cache, KIT).write(path.join(root, dist), SHOWN)))
    expect(await Promise.all(stale.map(integrity => get.hasContent(cache, integrity))))
      .toStrictEqual(stale.map(() => false))
  })

  test('keeps the content a dropped entry shares with an entry a build still holds', async ({ checkout }) => {
    const { root } = checkout()
    const cache    = path.join(root, 'cache')
    const dist     = path.join(root, 'checkout')
    await new Cards(cache, KIT).write(path.join(root, 'replay'), RENAMED)
    fs.renameSync(path.join(root, 'replay'), path.join(root, 'gone'))
    await new Cards(cache, KIT).write(dist, SHOWN)
    expect((await get(cache, `built ${dist}`)).metadata).toHaveLength(SHOWN.size)
  })
})

describe('the card another build removed', () => {
  test('draws a card again whose content another build sharing the cache removed', async ({ checkout }) => {
    const { root } = checkout()
    const cache    = path.join(root, 'cache')
    const dist     = path.join(root, 'dist')
    await new Cards(cache, KIT).write(dist, SHOWN)
    const cards    = Object.values(await ls(cache)).filter(({ key }) => !key.startsWith('built '))
    await Promise.all(cards.map(({ integrity }) => rm.content(cache, integrity)))
    await new Cards(cache, KIT).write(dist, SHOWN)
    await new Cards(cache, KIT).write(dist, SHOWN)
    expect(vi.mocked(preview.rasterized)).toHaveBeenCalledTimes(SHOWN.size * 2)
  })
})

describe('the card the dev server draws', () => {
  test('draws a card once for the dev server, taking it from the cache the build keeps after', async ({ checkout }) => {
    const { root } = checkout()
    const cards    = new Cards(path.join(root, 'cache'), KIT)
    const card     = SHOWN.get('index.png')!
    const [first, second] = [await cards.drawn(card, ''), await cards.drawn(card, '')]
    await cards.write(path.join(root, 'dist'), SHOWN)
    expect([second, fs.readFileSync(path.join(root, 'dist', 'index.png')).equals(first.image)]).toStrictEqual([first, true])
    expect(vi.mocked(preview.rasterized)).toHaveBeenCalledTimes(SHOWN.size)
  })
})
