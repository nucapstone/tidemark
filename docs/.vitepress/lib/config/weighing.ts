import path from 'node:path'

import type { Plugin, ResolvedConfig } from 'vite'
import type { SiteConfig }             from 'vitepress'

import { RENDITIONS }                             from '../shared/preview/schemas.ts'
import { cardOn, liftedOn }                       from '../shared/sandbox/cabinet.ts'
import { DATA, type Visual }                      from '../shared/sandbox/schemas.ts'
import { RENDERED, type Scanned, closure, drawn } from './lineage.ts'

/**
 * The files of a build each visual the site places stands in, the page it
 * stands on, the chunks drawing it, and the chunks its data is held in,
 * beside the data its card is drawn from, as the build writes them into
 * `visuals.json` beside the site.
 */
export type Weighed = Readonly<Record<string, { card: readonly string[], data: readonly string[], files: readonly string[] }>>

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
 * its path in the repository.
 *
 * Args:
 *   scan    : The module graph of the registries every visual and its card
 *     are drawn from.
 *   visuals : Every visual the site places.
 *   root    : The repository's root, against which each card's data is named.
 */
export function weighing(scan: Scanned, visuals: readonly Visual[], root: string): Plugin {
  const held = new RegExp(`/${RENDERED}/(?:${Object.keys(DATA).map(RegExp.escape).join('|')})$`, 'u')
  let configured = new Set<string>()
  return {
    configResolved(config) {
      // VitePress declares its field on the copy of Vite installed beside it, which types a config apart from the site's copy.
      configured = new Set((config as ResolvedConfig & { vitepress?: SiteConfig }).vitepress?.configDeps)
    },
    generateBundle(_options, bundle) {
      if (this.environment.name !== 'client') return
      const chunks  = Object.values(bundle).filter(output => output.type === 'chunk')
      const holding = (ids: readonly string[]): string[] =>
        chunks.filter(chunk => chunk.moduleIds.some(id => ids.includes(id))).map(chunk => chunk.fileName).toSorted()
      const weighed: Weighed = Object.fromEntries(visuals.map(visual => {
        const data   = holding([...closure(scan.graph, drawn(scan, visual.key))].filter(id => held.test(id)))
        const own    = chunks.filter(chunk => drawn(scan, visual.key).includes(chunk.facadeModuleId ?? '')).map(chunk => chunk.fileName)
        const lifted = visual.data.length > 0 ? [liftedOn(visual).replace(/\.md$/u, '.html'), ...Object.values(RENDITIONS).map(rendition => cardOn(visual, rendition))] : []
        const card   = [...closure(scan.graph, scan.carded[visual.key] ?? [])]
          .filter(id => id.endsWith('.json') && configured.has(id)).map(id => path.relative(root, id)).toSorted()
        return [visual.key, { card, data, files: [...new Set([visual.page.replace(/\.md$/u, '.html'), ...own, ...data, ...lifted])] }]
      }))
      this.emitFile({ fileName: 'visuals.json', source: `${JSON.stringify(weighed)}\n`, type: 'asset' })
    },
    name: 'tidemark-weighing',
    outputOptions(options) {
      const splitting = typeof options.codeSplitting === 'object' ? options.codeSplitting : {}
      const own       = { name: (id: string) => path.basename(id, '.json'), priority: 20, test: held }
      return { ...options, codeSplitting: { ...splitting, groups: [own, ...splitting.groups ?? []] } }
    }
  }
}
