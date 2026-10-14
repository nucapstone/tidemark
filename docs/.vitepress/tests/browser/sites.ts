import fs   from 'node:fs'
import path from 'node:path'

import { projectFacts } from '../../lib/shared/site/manifest.ts'
import { docsDir }      from '../../lib/shared/site/paths.ts'

/**
 * One build of the site, the `docs/` folder it was built in beside the port its
 * preview answers on.
 */
export class Site {
  readonly docs : string
  readonly port : number

  constructor(docs: string, port: number) {
    this.docs = docs
    this.port = port
  }

  /**
   * Every committed drawing the build's pages embed, by the name of its file.
   */
  get drawings(): string[] {
    return fs.globSync('*.svg', { cwd: path.join(this.docs, 'pages', 'figures') }).toSorted()
  }

  /**
   * Every page the build wrote, as the path a reader's address names under the
   * base, so `methods/graph` for `methods/graph.html` and `methods/` for its
   * folder's overview.
   */
  get pages(): string[] {
    return fs.globSync('**/*.html', { cwd: path.join(this.docs, '.vitepress', 'dist') })
      .map(file => file.replace(/(?:^|(?<=\/))index\.html$|\.html$/u, ''))
      .toSorted()
  }

  /**
   * The preview Playwright starts before the suite and stops after it.
   */
  get server() {
    return {
      command             : `node_modules/.bin/vitepress preview --port ${this.port} --strictPort`,
      cwd                 : this.docs,
      reuseExistingServer : false,
      url                 : this.address('')
    }
  }

  /**
   * Where this build's preview answers.
   */
  get origin(): string {
    return `http://localhost:${this.port}`
  }

  /**
   * The address a page answers at on this build's preview.
   */
  address(page: string): string {
    return `${this.origin}${BASE_PATH}${page}`
  }

  /**
   * The path of a committed drawing on disk.
   */
  file(name: string): string {
    return path.join(this.docs, 'pages', 'figures', name)
  }
}

const { base: BASE_PATH } = projectFacts(import.meta.url)
/**
 * The site as the base commit builds it, in the checkout `site:compare` makes
 * for that commit.
 */
export const BASE         = new Site(path.join(process.env.TIDEMARK_BASE ?? '', 'docs'), 5382)
/**
 * The site as the working tree builds it.
 */
export const HEAD         = new Site(docsDir(import.meta.url), 5182)
export const SCHEMES      = ['light', 'dark'] as const
/**
 * One width inside each band a page is laid out in, where the site's sheets and
 * VitePress's split at 40, 48, 60, 80, and 90rem, from a phone to a screen as
 * wide as the layout grows.
 */
export const WIDTHS       = [390, 700, 768, 1024, 1366, 1440] as const
