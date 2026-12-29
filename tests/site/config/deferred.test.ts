import fs from 'node:fs'
import path from 'node:path'

import type { Connect } from 'vite'
import { describe, expect, it, vi } from 'vitest'

import { Deferred } from '../../../docs/.vitepress/lib/config/deferred.ts'
import { incomingRequest, test } from '../common/harness/checkout.ts'

const MARKUP = '<p><code>docs/kit/chrome/card.tsx</code> holds <strong>Card</strong>.</p>'

/**
 * A store holding the region `kit-sources`, which renders as `MARKUP`, beside
 * where the site serves it.
 */
function holding(): { deferred: Deferred; href: string } {
  const deferred = new Deferred()
  return { deferred, href: deferred.hold('kit-sources', () => Promise.resolve(MARKUP)) }
}

/**
 * What the server Vite runs while a page is edited answers `url` with under
 * the base `/tidemark/`, as the markup it ends the response on and what it
 * passed on, the error where it passed one, `true` where it passed the
 * request on alone, and `false` where it passed nothing on.
 */
async function requested(deferred: Deferred, url: string): Promise<[unknown[], unknown]> {
  let handle: Connect.NextHandleFunction | undefined
  let passed: unknown = false
  const server = {
    config: { base: '/tidemark/' },
    middlewares: {
      use: (used: typeof handle) => {
        handle = used
      }
    }
  }
  deferred.plugin().configureServer(server as never)
  const ended = new Promise<unknown[]>(settle => {
    const response: { end: (...body: unknown[]) => void; setHeader: () => unknown } = {
      end: (...body) => settle(body),
      setHeader: vi.fn<() => unknown>(() => response)
    }
    handle!(incomingRequest(url), response as never, (error?: unknown) => {
      passed = error ?? true
      settle([])
    })
  })
  return [await ended, passed]
}

describe('the regions a page defers', () => {
  it('serves each region under a name of its own, beside the build’s assets', () => {
    expect(holding().href).toBe('assets/deferred/kit-sources.html')
  })

  it('serves the markup a held region renders as under the server a page is edited through', async () => {
    const { deferred, href } = holding()
    expect(await requested(deferred, `/tidemark/${href}`)).toStrictEqual([[MARKUP], false])
  })

  it('passes a held region’s failed render on to the server’s error handling', async () => {
    const deferred = new Deferred()
    const failed = new Error('no such source')
    const href = deferred.hold('kit-sources', () => Promise.reject(failed))
    expect(await requested(deferred, `/tidemark/${href}`)).toStrictEqual([[], failed])
  })

  it('passes on every request for anything but a held region', async () => {
    expect(await requested(holding().deferred, '/tidemark/identity/kit')).toStrictEqual([[], true])
  })

  test('writes each held region into the client’s build alone', async ({ checkout }) => {
    const { root } = checkout()
    const { deferred, href } = holding()
    const [client, server] = [path.join(root, 'client'), path.join(root, 'server')]
    await Promise.all(
      (
        [
          [client, 'client'],
          [server, 'ssr']
        ] as const
      ).map(([dir, name]) =>
        (
          deferred.plugin().writeBundle as (
            this: { environment: { name: string } },
            options: { dir: string }
          ) => Promise<void>
        ).call({ environment: { name } }, { dir })
      )
    )
    expect([fs.readFileSync(path.join(client, href), 'utf8'), fs.existsSync(server)]).toStrictEqual([MARKUP, false])
  })
})
