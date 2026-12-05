import fs   from 'node:fs'
import path from 'node:path'

import type { Connect }         from 'vite'
import { describe, expect, vi } from 'vitest'

import type { Previews }       from '../../../docs/.vitepress/lib/config/head.ts'
import { lastReplay, serving } from '../../../docs/.vitepress/lib/config/serving.ts'
import { REPLAY }              from '../../../docs/.vitepress/lib/shared/sandbox/replay.ts'
import { type Checkout, test } from '../common/harness/checkout.ts'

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
 * `serving` builds over `checkout` and `previews`, beside each address it
 * asked the dev server to build: the status and the body it wrote, `next`
 * where it passed the request on, or the error it passed on.
 */
async function served(checkout: Checkout, url: string, previews: Partial<Previews> = {}, base = '/') {
  const built  = vi.fn<(asked: string) => Promise<{ code: string }>>(asked => Promise.resolve({ code: `/* ${asked} */` }))
  const graph  = { getModuleByUrl: () => Promise.resolve({ importedModules: new Set(IMPORTED.map(each => ({ url: each }))) }) }
  const server = {
    config       : { base },
    environments : { client: { moduleGraph: graph, transformRequest: built } },
    middlewares  : { use: vi.fn<(answer: Connect.NextHandleFunction) => void>() }
  }
  ;(serving(previews as Previews, checkout.metaUrl).configureServer as (server: unknown) => void)(server)
  const answer  = server.middlewares.use.mock.calls[0]![0]
  const headers = new Map<string, string>()
  const reply   = await new Promise<unknown>(resolve => {
    const response = {
      end        : (body?: Buffer | string) => { resolve({ body: body?.toString(), status: response.statusCode }) },
      setHeader  : (name: string, value: string) => headers.set(name.toLowerCase(), value),
      statusCode : 200,
      writeHead  : (statusCode: number) => Object.assign(response, { statusCode })
    }
    answer({ headers: {}, url } as Connect.IncomingMessage, response as never, (error?: unknown) => { resolve(error ?? 'next') })
  })
  return { asked: built.mock.calls.map(([asked]) => asked), reply, type: headers.get('content-type') }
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
    { base: '/',          files: { [foundBy('working')]: '{"tag":null}' }, reply: { body: '{"tag":null}', status: 200 }, type: 'application/json' },
    { base: '/tidemark/', files: { [foundBy('working')]: '{"tag":null}' }, reply: { body: '{"tag":null}', status: 200 }, type: 'application/json' },
    { base: '/',          files: {},                                       reply: { body: undefined, status: 404 },      type: undefined          }
  ])('answers replay.json under $base from the last replay, or with a 404 where none ran', async ({ base, files, reply, type }, { checkout }) => {
    const { reply: replied, type: typed } = await served(checkout(files), `${base}${REPLAY}`, {}, base)
    expect([replied, typed]).toStrictEqual([reply, type])
  })
})

describe('the cards the dev server serves', () => {
  test.for([
    { type: 'image/png',  url: '/reproduce/sandbox/ring.png?t=1' },
    { type: 'image/webp', url: '/reproduce/sandbox/ring.webp'    }
  ])('draws a visual’s card at $url as $type, painted by each stylesheet the theme imports', async ({ type, url }, { checkout }) => {
    const drawnAt = vi.fn<Previews['drawnAt']>(async (_card, built) => ({ image: Buffer.from(await built()), type }))
    const { asked, reply, type: typed } = await served(checkout(), url, { drawnAt })
    expect([reply, typed, drawnAt.mock.calls[0]![0], asked.slice(1)]).toStrictEqual([
      { body: '/* /theme/site.css?direct */\n/* /@id/__x00__virtual:sheet.css?direct */', status: 200 },
      type,
      url.slice(1).replace(/\?.*$/u, ''),
      ['/theme/site.css?direct', '/@id/__x00__virtual:sheet.css?direct']
    ])
  })

  test.for([
    { base: '/',          url: '/data/stations.png' },
    { base: '/',          url: '/data/stations'     },
    { base: '/tidemark/', url: '/elsewhere/x.png'   }
  ])('passes $url under $base on where no visual’s card stands there, reading no stylesheet', async ({ base, url }, { checkout }) => {
    const drawnAt = vi.fn<Previews['drawnAt']>()
    const { asked, reply } = await served(checkout(), url, { drawnAt }, base)
    expect([reply, asked]).toStrictEqual(['next', []])
  })

  test('passes on the error a card failing to draw throws', async ({ checkout }) => {
    const failed  = new Error('The card failed to draw.')
    const drawnAt = vi.fn<Previews['drawnAt']>().mockRejectedValue(failed)
    expect((await served(checkout(), '/reproduce/sandbox/ring.png', { drawnAt })).reply).toBe(failed)
  })
})
