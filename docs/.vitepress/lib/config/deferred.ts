import fs   from 'node:fs'
import path from 'node:path'

import type { Plugin, ViteDevServer } from 'vite'

/**
 * The folder the built site serves each region a page defers from, beside the
 * build's own assets.
 */
const FOLDER = 'assets/deferred'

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
      configureServer: (server: ViteDevServer) => {
        server.middlewares.use((request, response, next) => {
          const rendered = held.get(request.url?.slice(server.config.base.length) ?? '')
          if (rendered === undefined) return next()
          rendered().then(html => response.setHeader('Content-Type', 'text/html').end(html), next)
        })
      },
      name: 'tidemark-deferred',
      async writeBundle(options) {
        if (this.environment.name !== 'client') return
        fs.mkdirSync(path.join(options.dir!, FOLDER), { recursive: true })
        await Promise.all([...held].map(async ([href, rendered]) =>
          fs.promises.writeFile(path.join(options.dir!, href), await rendered())))
      }
    } satisfies Plugin
  }
}

/**
 * The regions the site's pages defer, which the renderer holds and the build
 * serves.
 */
export const DEFERRED = new Deferred()
