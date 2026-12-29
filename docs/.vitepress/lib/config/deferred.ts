import fs from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import path from 'node:path'

import type { Connect, Plugin, ViteDevServer } from 'vite'

/** A handler for generated assets that needs only Node's HTTP request and response. */
export type Middleware = (request: IncomingMessage, response: ServerResponse, next: Connect.NextFunction) => void

/** The parts of Vite's server needed to register a handler under the site's base. */
export interface MiddlewareServer {
  config: Pick<ViteDevServer['config'], 'base'>
  middlewares: { use(handler: Middleware): void }
}

/**
 * The folder the built site serves each region a page defers from, beside the
 * build's own assets.
 */
const FOLDER = 'assets/deferred'

/** Writes a generated asset under its public path in the client bundle. */
export async function writeAsset(dir: string, file: string, text: string): Promise<void> {
  const target = path.join(dir, file)
  await fs.promises.mkdir(path.dirname(target), { recursive: true })
  await fs.promises.writeFile(target, text)
}

/**
 * The markup of each region a page leaves out of its own module, rendered once
 * it is served, under where the site serves it as a file of its own, which a
 * widget fetches once a reader reaches for what the region holds.
 */
export class Deferred {
  readonly #held = new Map<string, () => Promise<string>>()

  /**
   * Holds `rendered`, which renders the markup of the region `name`, under
   * where the site serves it from its base.
   */
  hold(name: string, rendered: () => Promise<string>): string {
    const href = `${FOLDER}/${name}.html`
    this.#held.set(href, rendered)
    return href
  }

  /**
   * Serves each region held under the server Vite runs while a page is edited,
   * and writes each beside the built site once the client's build is written.
   */
  plugin() {
    const held = this.#held
    return {
      configureServer: (server: MiddlewareServer) => {
        server.middlewares.use((request, response, next) => {
          const rendered = held.get(request.url?.slice(server.config.base.length) ?? '')
          if (rendered === undefined) return next()
          rendered().then(html => response.setHeader('Content-Type', 'text/html').end(html), next)
        })
      },
      name: 'tidemark-deferred',
      async writeBundle(this: { environment: { name: string } }, options: { dir?: string }) {
        if (this.environment.name !== 'client') return
        await Promise.all([...held].map(async ([href, rendered]) => writeAsset(options.dir!, href, await rendered())))
      }
    } satisfies Plugin
  }
}

/**
 * The regions the site's pages defer, which the renderer holds and the build
 * serves.
 */
export const DEFERRED = new Deferred()
