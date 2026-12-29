import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, vi } from 'vitest'

import type { Previews } from '../../../docs/.vitepress/lib/config/head.ts'
import { lastReplay, serving } from '../../../docs/.vitepress/lib/config/serving.ts'
import { REPLAY } from '../../../docs/.vitepress/lib/shared/sandbox/replay.ts'
import { type Checkout, request, test } from '../common/harness/checkout.ts'

/**
 * Where a replay of `tag` writes `replay.json` under `.cache/replay/`.
 */
const foundBy = (tag: string): string => `.cache/replay/${tag}/repo/docs/.vitepress/dist/replay.json`

/**
 * Each module the theme imports, as the dev server's module graph lists them:
 * two stylesheets, a component, and a sheet read as text.
 */
const IMPORTED = ['/theme/site.css', '/theme/layout.ts', '/@id/__x00__virtual:sheet.css', '/kit/raw.css?raw']

/**
 * What the dev server answers at `url` under `base` through the plugin
 * `serving` builds over `checkout` and `drawnAt`, beside each address it
 * asked the dev server to build: the status and the body it wrote, `next`
 * where it passed the request on, or the error it passed on.
 */
async function served(checkout: Checkout, url: string, drawnAt: Previews['drawnAt'], base = '/') {
  const built = vi.fn<(asked: string) => Promise<{ code: string }>>(asked =>
    Promise.resolve({ code: `/* ${asked} */` })
  )
  const graph = {
    getModuleByUrl: () => Promise.resolve({ importedModules: new Set(IMPORTED.map(each => ({ url: each }))) })
  }
  const environments = { client: { moduleGraph: graph, transformRequest: built } }
  const { configureServer } = serving({ drawnAt }, checkout.metaUrl)
  const { body, passed, response } = await request(url, server => configureServer({ ...server, environments }), base)
  const reply =
    passed === false ? { body: body[0]?.toString(), status: response.statusCode } : passed === true ? 'next' : passed
  return { asked: built.mock.calls.map(([asked]) => asked), reply, type: response.getHeader('content-type') }
}

describe('the replay the dev server serves', () => {
  test('finds the replay.json the newest replay wrote', ({ checkout }) => {
    const { root } = checkout({ [foundBy('1.1.0')]: '{}', [foundBy('working')]: '{}' })
    fs.utimesSync(path.join(root, foundBy('working')), 1, 1)
    expect(lastReplay(path.join(root, '.cache', 'replay'))).toBe(path.join(root, foundBy('1.1.0')))
  })

  test('finds none where no replay wrote one', ({ checkout }) => {
    const { root } = checkout()
    expect(lastReplay(path.join(root, '.cache', 'replay'))).toBeUndefined()
  })

  test.for([
    {
      base: '/',
      files: { [foundBy('working')]: '{"tag":null}' },
      reply: { body: '{"tag":null}', status: 200 },
      type: 'application/json'
    },
    {
      base: '/tidemark/',
      files: { [foundBy('working')]: '{"tag":null}' },
      reply: { body: '{"tag":null}', status: 200 },
      type: 'application/json'
    },
    { base: '/', files: {}, reply: { body: undefined, status: 404 }, type: undefined }
  ])(
    'answers replay.json under $base from the last replay, or with a 404 where none ran',
    async ({ base, files, reply, type }, { checkout }) => {
      const drawnAt = vi.fn<Previews['drawnAt']>()
      const { reply: replied, type: typed } = await served(checkout(files), `${base}${REPLAY}`, drawnAt, base)
      expect([replied, typed]).toStrictEqual([reply, type])
      expect(drawnAt).not.toHaveBeenCalled()
    }
  )
})

describe('the cards the dev server serves', () => {
  test.for([
    { type: 'image/png', url: '/reproduce/sandbox/ring.png?t=1' },
    { type: 'image/webp', url: '/reproduce/sandbox/ring.webp' }
  ])(
    'draws a visual’s card at $url as $type, painted by each stylesheet the theme imports',
    async ({ type, url }, { checkout }) => {
      const drawnAt = vi.fn<Previews['drawnAt']>(async (_card, built) => ({ image: Buffer.from(await built()), type }))
      const { asked, reply, type: typed } = await served(checkout(), url, drawnAt)
      expect([reply, typed, drawnAt.mock.calls[0]![0], asked.slice(1)]).toStrictEqual([
        { body: '/* /theme/site.css?direct */\n/* /@id/__x00__virtual:sheet.css?direct */', status: 200 },
        type,
        url.slice(1).replace(/\?.*$/u, ''),
        ['/theme/site.css?direct', '/@id/__x00__virtual:sheet.css?direct']
      ])
    }
  )

  test.for([
    { base: '/', url: '/data/stations.png' },
    { base: '/', url: '/data/stations' },
    { base: '/tidemark/', url: '/elsewhere/x.png' }
  ])(
    'passes $url under $base on where no visual’s card stands there, reading no stylesheet',
    async ({ base, url }, { checkout }) => {
      const drawnAt = vi.fn<Previews['drawnAt']>()
      const { asked, reply } = await served(checkout(), url, drawnAt, base)
      expect([reply, asked]).toStrictEqual(['next', []])
    }
  )

  test('passes on the error a card failing to draw throws', async ({ checkout }) => {
    const failed = new Error('The card failed to draw.')
    const drawnAt = vi.fn<Previews['drawnAt']>().mockRejectedValue(failed)
    expect((await served(checkout(), '/reproduce/sandbox/ring.png', drawnAt)).reply).toBe(failed)
  })
})
