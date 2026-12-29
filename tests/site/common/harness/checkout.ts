import fs from 'node:fs'
import { IncomingMessage } from 'node:http'
import { Socket } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import { test as base } from 'vitest'

export interface Checkout {
  metaUrl: string
  root: string
}

/**
 * Builds a typed incoming request targeting `url` for Vite middleware checks.
 */
export function incomingRequest(url: string, headers?: Record<string, string>): IncomingMessage {
  const request = new IncomingMessage(new Socket())
  request.url = url
  if (headers) request.headers = headers
  return request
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
