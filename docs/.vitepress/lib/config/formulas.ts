import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import type { Plugin, ResolvedConfig, ViteDevServer } from 'vite'
import type { HeadConfig, TransformContext } from 'vitepress'

import { legacy } from './layer.ts'
import { virtualModules } from './virtual.ts'

/**
 * The module a page setting a formula imports, which holds the page back until
 * KaTeX's sheet applies.
 */
export const FORMULAS = 'virtual:tidemark-formulas'
/**
 * What KaTeX writes into the markup of every formula it sets, an error
 * included, which marks a page setting one.
 */
export const SET = 'class="katex'

/**
 * The folder the built site serves KaTeX's sheet and its faces from, beside
 * the build's own assets.
 */
const FOLDER = 'assets/katex'
/**
 * The module linking a sheet from a page's head, by its path on disk.
 */
const LINKING = fileURLToPath(new URL('../shared/site/sheets.ts', import.meta.url))
/**
 * KaTeX's sheet as the package ships it, which names each face from the
 * `fonts` folder beside it.
 */
const SHIPPED = 'katex/dist/katex.min.css'

/**
 * KaTeX's sheet and its faces, served only to the pages that set a formula, the
 * sheet laid in the `legacy` cascade layer as every sheet the build reads is,
 * and named for what it holds.
 *
 * Args:
 *   sheet : The sheet's text, laid in its layer.
 *   faces : The folder holding the faces the sheet names.
 */
export class Formulas {
  readonly faces: string
  /**
   * Where the built site serves the sheet, from its base.
   */
  readonly href: string
  readonly sheet: string

  constructor(sheet: string, faces: string) {
    this.faces = faces
    this.href = `${FOLDER}/katex.${createHash('sha256').update(sheet).digest('hex').slice(0, 8)}.css`
    this.sheet = sheet
  }

  /**
   * Reads KaTeX's sheet and finds its faces in the package installed beside
   * `url`.
   */
  static read(url: string | URL): Formulas {
    const shipped = createRequire(url).resolve(SHIPPED)
    return new Formulas(legacy(fs.readFileSync(shipped, 'utf8')), path.join(path.dirname(shipped), 'fonts'))
  }

  /**
   * The rule opening a sheet served at `sheet`, from the site's base, that
   * imports KaTeX's, so a drawing setting its own math letters has the faces.
   */
  importedBy(sheet: string): string {
    return `@import url('${path.posix.relative(path.posix.dirname(sheet), this.href)}');\n`
  }

  /**
   * Links the sheet from the head of a page that sets a formula, so the page's
   * first paint sets each formula in KaTeX's faces.
   *
   * Args:
   *   context: The page VitePress is rendering, as its head's transform reads it.
   */
  head({ content, siteData }: Pick<TransformContext, 'content' | 'siteData'>): HeadConfig[] {
    return content.includes(SET) ? [['link', { href: `${siteData.base}${this.href}`, rel: 'stylesheet' }]] : []
  }

  /**
   * Serves `FORMULAS`, which under the server Vite runs while a page is edited
   * imports the sheet as any other, and in the build registers each page
   * for the router to await the sheet before displaying it,
   * then writes the sheet and its faces beside the built site.
   */
  plugin() {
    const { faces, href, sheet } = this
    const built = `import { registerSheet } from ${JSON.stringify(LINKING)}\nexport default page => registerSheet(page, ${JSON.stringify(`/${href}`)})\n`
    const development = `import ${JSON.stringify(SHIPPED)}\nexport default () => {}\n`
    let serving = false
    return {
      ...virtualModules({ [FORMULAS]: () => (serving ? development : built) }, 'tidemark-formulas'),
      configResolved: (config: Pick<ResolvedConfig, 'command'>) => {
        serving = config.command === 'serve'
      },
      configureServer(server: ViteDevServer) {
        server.middlewares.use((request, response, next) => {
          const file = request.url?.slice(server.config.base.length) ?? ''
          const face = path.join(faces, path.basename(file))
          if (file === href) response.setHeader('Content-Type', 'text/css; charset=utf-8').end(sheet)
          else if (file === `${FOLDER}/fonts/${path.basename(face)}` && fs.existsSync(face))
            response.setHeader('Content-Type', `font/${path.extname(face).slice(1)}`).end(fs.readFileSync(face))
          else next()
        })
      },
      writeBundle(options) {
        if (this.environment.name !== 'client') return
        fs.mkdirSync(path.join(options.dir!, FOLDER), { recursive: true })
        fs.writeFileSync(path.join(options.dir!, href), sheet)
        fs.cpSync(faces, path.join(options.dir!, FOLDER, 'fonts'), { recursive: true })
      }
    } satisfies Plugin
  }
}

/**
 * KaTeX's sheet and its faces, which the build serves apart to the pages that
 * set a formula.
 */
export const KATEX = Formulas.read(import.meta.url)
