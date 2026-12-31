import fs from 'node:fs'
import { IncomingMessage, ServerResponse } from 'node:http'
import { Socket } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import { test as base, vi } from 'vitest'

import type { MiddlewareServer } from '../../../../docs/.vitepress/lib/config/deferred.ts'

export interface Checkout {
  metaUrl: string
  root: string
}

/**
 * Runs the middleware registered by `configure` without opening a connection.
 * Capture the arguments to `end` or the error passed to `next`, leaving Node
 * to handle the response headers and status.
 */
export async function request(url: string, configure: (server: MiddlewareServer) => void, basePath = '/tidemark/') {
  const use = vi.fn<MiddlewareServer['middlewares']['use']>()
  configure({ config: { base: basePath }, middlewares: { use } })
  const handle = use.mock.calls[0]?.[0]
  if (!handle) throw new Error('The plugin registered no middleware.')
  const incoming = new IncomingMessage(new Socket())
  incoming.url = url
  const response = new ServerResponse(incoming)
  let passed: unknown = false
  const body = await new Promise<unknown[]>(resolve => {
    response.end = (...chunks: unknown[]) => {
      resolve(chunks)
      return response
    }
    handle(incoming, response, (error?: unknown) => {
      passed = error ?? true
      resolve([])
    })
  })
  return { body, passed, response }
}

type Files = Record<string, string>

/**
 * Extends `test` with a `checkout` fixture that writes `files` into a scratch
 * repository and returns its root beside the `import.meta.url` a module under
 * its `docs/.vitepress/` would carry, removing the directory once the test
 * ends.
 */
export const test = base.extend<{ checkout: (files?: Files) => Checkout }>({
  checkout: async ({ onTestFinished }, use) => {
    await use((files = {}) => {
      const scratch = fs.mkdtempDisposableSync(path.join(os.tmpdir(), 'tidemark-site-'))
      const root = scratch.path
      onTestFinished(() => {
        scratch.remove()
      })
      fs.mkdirSync(path.join(root, '.git'))
      for (const [name, content] of Object.entries(files)) {
        const at = path.join(root, name)
        fs.mkdirSync(path.dirname(at), { recursive: true })
        fs.writeFileSync(at, content)
      }
      return { metaUrl: pathToFileURL(path.join(root, 'docs', '.vitepress', 'config.ts')).href, root }
    })
  }
})
