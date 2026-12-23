import path from 'node:path'

import type { Plugin, ResolvedConfig, Rolldown } from 'vite'
import type { SiteConfig } from 'vitepress'

import { RENDITIONS } from '../shared/preview/renditions.ts'
import { cardOn, liftedOn } from '../shared/sandbox/cabinet.ts'
import { DATA, type Visual } from '../shared/sandbox/schemas.ts'
import { FRONT_PAGE } from '../shared/site/constants.ts'
import { RENDERED, type Scanned, closure, drawn } from './lineage.ts'

/**
 * The files of a build each visual the site places stands in, the page it
 * stands on, the chunks drawing it, and the chunks its data is held in,
 * beside the data its card is drawn from, as the build writes them into
 * `visuals.json` beside the site.
 */
export type Weighed = Readonly<
  Record<string, { card: readonly string[]; data: readonly string[]; files: readonly string[] }>
>

/**
 * The files of a build a reader's first load of the site runs, the entry every
 * page loads, meaning the app, the parts the layout loads apart on every page,
 * and each chunk they import, beside each page's
 * own, meaning that entry, the page's chunk, its layout's where the theme loads
 * one apart, and the chunks of each visual the page draws with their data, or,
 * for a page `AT_ONCE` names, with the modules named there, each with every
 * chunk it imports, and `404.html`'s, meaning that entry and the
 * not-found page's chunks, as the build writes them into `loads.json` beside
 * the site.
 */
export interface Loads {
  entry: readonly string[]
  pages: Readonly<Record<string, readonly string[]>>
}

/**
 * For a page whose visual loads its parts in turn, the modules its first load
 * fetches apart as soon as it draws, under their paths in the site. Such a
 * page's first load leaves out the data only a later part reads.
 */
const AT_ONCE: Readonly<Record<string, readonly string[]>> = {
  'background/talk.md': [
    'theme/components/talk/talk.tsx',
    'classroom/presentations/2.0/slides/opening.ts',
    'classroom/presentations/2.0/slides/readers.ts',
    'classroom/presentations/2.0/transitions/plucks.ts'
  ]
}

/**
 * The modules the layout draws on every page, under their paths in the site,
 * which the theme loads apart from the entry.
 */
const EVERY_PAGE: readonly string[] = ['theme/components/layout/motion.tsx']

/**
 * The layout each page names in its frontmatter in place of the default
 * theme's, under the path of its module in the site, which the theme loads as
 * a chunk of its own on that page alone.
 */
const LAID_OUT: Readonly<Record<string, string>> = { [FRONT_PAGE]: 'theme/components/layout/home.tsx' }
/**
 * The page the layout draws where no page stands, under the path of its module
 * in the site, which the theme loads as a chunk of its own on `404.html` alone,
 * a page VitePress writes without a chunk of its own.
 */
const NOT_FOUND = 'theme/components/orbit/not-found.tsx'

/**
 * Names the files a reader's first load of the site runs out of a client
 * build's `chunks`, the entry being the closure of each chunk the build enters
 * on that no page faces and of each chunk holding a module `EVERY_PAGE` names,
 * and a page's own load being that entry beside the closure of its chunk, of
 * its layout's where `LAID_OUT` names one, and of the chunks `drawnOn` names
 * for it, beside `404.html`, whose load is that entry beside the closure of the
 * chunk holding `NOT_FOUND`.
 *
 * Args:
 *   chunks   : Every chunk the client's build writes.
 *   pagesDir : The folder each page's source is named against.
 *   drawnOn  : Names the chunks each visual a page draws stands in, beside the
 *     chunks of its data, from the page's source path.
 */
const loaded = (
  chunks: readonly Rolldown.OutputChunk[],
  pagesDir: string,
  drawnOn: (page: string) => string[]
): Loads => {
  const imports = new Map(
    chunks.map(chunk => [chunk.fileName, { dynamicallyImportedIds: [], importedIds: chunk.imports }])
  )
  const loading = (files: readonly string[]): string[] => [...closure(imports, files)]
  const holding = (modules: readonly string[]): string[] =>
    chunks
      .filter(chunk => chunk.moduleIds.some(id => modules.some(module => id.endsWith(`/${module}`))))
      .map(chunk => chunk.fileName)
  const pages = chunks.filter(chunk => chunk.isEntry && chunk.facadeModuleId?.endsWith('.md'))
  const entry = loading(
    chunks
      .filter(chunk => chunk.isEntry && !pages.includes(chunk))
      .map(chunk => chunk.fileName)
      .concat(holding(EVERY_PAGE))
  )
  const beside = (files: readonly string[]): string[] => [...new Set([...entry, ...files])].toSorted()
  return {
    entry: entry.toSorted(),
    pages: Object.fromEntries([
      ...pages.map(page => {
        const named = path.relative(pagesDir, page.facadeModuleId!)
        // VitePress loads a page's lean copy on a first load, which it writes beside the page's chunk under this name.
        const apart = [...(Object.hasOwn(LAID_OUT, named) ? [LAID_OUT[named]!] : []), ...(AT_ONCE[named] ?? [])]
        const lean = loading([page.fileName, ...holding(apart), ...drawnOn(named)]).map(file =>
          file === page.fileName ? file.replace(/\.js$/u, '.lean.js') : file
        )
        return [named.replace(/\.md$/u, '.html'), beside(lean)]
      }),
      ['404.html', beside(loading(holding([NOT_FOUND])))]
    ])
  }
}

/**
 * What `visuals.json` holds for each visual of `drawing`, which names the
 * chunks each one and its data stand in.
 */
const weighedBy = (
  configured: ReadonlySet<string>,
  drawing: ReadonlyMap<Visual, { data: string[]; own: string[] }>,
  root: string,
  scan: Scanned
): Weighed =>
  Object.fromEntries(
    [...drawing].map(([visual, { data, own }]) => {
      const lifted =
        visual.data.length > 0
          ? [
              liftedOn(visual).replace(/\.md$/u, '.html'),
              ...Object.values(RENDITIONS).map(rendition => cardOn(visual, rendition))
            ]
          : []
      const card = [...closure(scan.graph, scan.carded[visual.key] ?? [])]
        .filter(id => id.endsWith('.json') && configured.has(id))
        .map(id => path.relative(root, id))
        .toSorted()
      return [
        visual.key,
        { card, data, files: [...new Set([visual.page.replace(/\.md$/u, '.html'), ...own, ...data, ...lifted])] }
      ]
    })
  )

/**
 * Sets each file of `DATA` in a chunk of its own named for it, ahead of every
 * other group the build sets, and writes `visuals.json` beside the site the
 * client's build writes, naming the files each visual stands in, the page the
 * sandbox builds for a visual reading data and the card that page names, in
 * each form it is written in, among them, which a replay reads to name the
 * visual each file that differs feeds, and the weighing reads to hold each
 * visual's data to its budget. Beside them it names the data each card is
 * drawn from, meaning each JSON file the card reaches that VitePress lists
 * among the configuration's dependencies, which the cards are drawn by, under
 * its path in the repository. It writes `loads.json` beside them, naming the
 * files a reader's first load runs, which the weighing reads to hold the entry
 * every page loads and each page's own first load to their budgets, and
 * `commit` beside them, naming the commit built from, which a check reading a
 * site another job built holds to the commit it checked out.
 *
 * Args:
 *   scan    : The module graph of the registries every visual and its card
 *     are drawn from.
 *   visuals : Every visual the site places.
 *   root    : The repository's root, against which each card's data is named.
 *   commit  : The commit the checkout holds.
 */
export function weighing(scan: Scanned, visuals: readonly Visual[], root: string, commit: string): Plugin {
  const held = new RegExp(`/${RENDERED}/(?:${Object.keys(DATA).map(RegExp.escape).join('|')})$`, 'u')
  let configured = new Set<string>()
  let pagesDir = ''
  return {
    configResolved(config) {
      // VitePress declares its field on the copy of Vite installed beside it, which types a config apart from the site's copy.
      const site = (config as ResolvedConfig & { vitepress?: SiteConfig }).vitepress
      configured = new Set(site?.configDeps)
      pagesDir = site?.srcDir ?? ''
    },
    generateBundle(_options, bundle) {
      if (this.environment.name !== 'client') return
      const chunks = Object.values(bundle).filter(output => output.type === 'chunk')
      const holding = (ids: readonly string[]): string[] =>
        chunks
          .filter(chunk => chunk.moduleIds.some(id => ids.includes(id)))
          .map(chunk => chunk.fileName)
          .toSorted()
      const drawing = new Map(
        visuals.map(visual => [
          visual,
          {
            data: holding([...closure(scan.graph, drawn(scan, visual.key))].filter(id => held.test(id))),
            own: chunks
              .filter(chunk => drawn(scan, visual.key).includes(chunk.facadeModuleId ?? ''))
              .map(chunk => chunk.fileName)
          }
        ])
      )
      const weighed = weighedBy(configured, drawing, root, scan)
      this.emitFile({ fileName: 'visuals.json', source: `${JSON.stringify(weighed)}\n`, type: 'asset' })
      const drawnOn = (page: string): string[] =>
        visuals
          .filter(visual => visual.page === page)
          .flatMap(visual =>
            Object.hasOwn(AT_ONCE, page) ? drawing.get(visual)!.own : Object.values(drawing.get(visual)!).flat()
          )
      const loads = loaded(chunks, pagesDir, drawnOn)
      this.emitFile({ fileName: 'loads.json', source: `${JSON.stringify(loads)}\n`, type: 'asset' })
      this.emitFile({ fileName: 'commit', source: `${commit}\n`, type: 'asset' })
    },
    name: 'tidemark-weighing',
    outputOptions(options) {
      const splitting = typeof options.codeSplitting === 'object' ? options.codeSplitting : {}
      const own = { name: (id: string) => path.basename(id, '.json'), priority: 20, test: held }
      return { ...options, codeSplitting: { ...splitting, groups: [own, ...(splitting.groups ?? [])] } }
    }
  }
}
