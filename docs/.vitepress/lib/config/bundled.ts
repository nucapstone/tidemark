import fs from 'node:fs'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'

import { type Plugin, type ResolvedConfig, type Rolldown, isCSSRequest } from 'vite'

import { RENDERED } from './lineage.ts'

/**
 * What one package the bundle carries is released under, as the package
 * installed states it.
 */
export interface Carried {
  copyrights: readonly string[]
  license: string
}

/**
 * Each package whose files reach the site around the module graph, meaning the
 * sheet and the faces `Formulas` writes beside the site, the face the talk's
 * sheet carries, the theme and the utilities the site's stylesheet takes from
 * Tailwind through `@import`, and the glyphs the front page's data holds. A
 * sheet an `@import` reaches names no module, so its package is listed here.
 */
const COPIED = ['@fontsource/kalam', '@iconify-json/simple-icons', 'katex', 'tailwindcss']
/**
 * Captures a path's installed package and its name, at the path's last
 * `node_modules`.
 */
const INSTALLED = /^(?:.*\/)?(node_modules\/((?:@[^/]+\/)?[^/]+))\//u
/**
 * Captures each copyright line of a license text, up to where Fontsource's
 * first line repeats it for a face's file.
 */
const LINE = /^Copyright (?:\(c\) |\d).*?(?= \S+\.ttf: |$)/gmu

/**
 * Reads what the package installed in `folder` is released under, from its
 * manifest and the license text beside it.
 */
function carried(folder: string): Carried {
  const { license } = JSON.parse(fs.readFileSync(path.join(folder, 'package.json'), 'utf8')) as { license: string }
  const text = fs.readdirSync(folder).find(name => /^licen[cs]e/iu.test(name))
  return { copyrights: text ? (fs.readFileSync(path.join(folder, text), 'utf8').match(LINE) ?? []) : [], license }
}

/**
 * Lists each path below the bundle's chunks and assets that ships in the site,
 * leaving out a module whose every line the build dropped, beside each sheet of
 * `modules`, which no chunk lists among its own.
 */
function shipping(bundle: Rolldown.OutputBundle, modules: Iterable<string>): string[] {
  return [
    ...Object.values(bundle).flatMap(output =>
      output.type === 'chunk'
        ? Object.entries(output.modules)
            .filter(([, module]) => module.renderedLength > 0)
            .map(([id]) => id)
        : output.originalFileNames
    ),
    ...[...modules].filter(isCSSRequest)
  ]
}

/**
 * Records what each package the bundle carries is released under, in the order
 * of their names.
 *
 * Args:
 *   bundle  : The client's build, as the bundle's hook reads it.
 *   modules : The id of each module in the client's module graph.
 *   root    : The folder a relative path in `bundle` starts from.
 *   docs    : The folder holding `.vitepress`, whose `node_modules` holds each of `COPIED`.
 */
export function recorded(
  bundle: Rolldown.OutputBundle,
  modules: Iterable<string>,
  root: string,
  docs: string
): Record<string, Carried> {
  const folders = new Map(COPIED.map(name => [name, path.join(docs, 'node_modules', name)]))
  for (const file of shipping(bundle, modules)) {
    const [held, folder, name] = INSTALLED.exec(file) ?? []
    if (held && folder && name) folders.set(name, path.resolve(root, file.slice(0, held.length - 1)))
  }
  return Object.fromEntries(
    [...folders].toSorted(([a], [b]) => a.localeCompare(b)).map(([name, folder]) => [name, carried(folder)])
  )
}

/**
 * Holds the record in the folder `docs` to the packages the client's modules,
 * its assets, and `COPIED` name, with their licenses and copyright lines, which
 * `repo:audit` holds to `licenses.toml`, rewriting the record and failing the
 * build where the two differ.
 *
 * Args:
 *   docs: The folder holding `.vitepress`, where the record sits, whose `node_modules` holds each of `COPIED`.
 */
export function bundled(docs: string) {
  const file = path.join(docs, '.vitepress', RENDERED, 'bundled.json')
  let root = ''
  return {
    name: 'tidemark-bundled',
    configResolved: (config: Pick<ResolvedConfig, 'root'>) => {
      root = config.root
    },
    generateBundle(_options, bundle) {
      if (this.environment.name !== 'client') return
      const carrying = recorded(bundle, this.getModuleIds(), root, docs)
      if (fs.existsSync(file) && isDeepStrictEqual(JSON.parse(fs.readFileSync(file, 'utf8')), carrying)) return
      fs.writeFileSync(file, `${JSON.stringify(carrying, null, 2)}\n`)
      this.error(
        `The packages the bundle names, with their licenses and copyright lines, differ from ${file}, so the record is rewritten. Run docs:render, commit it, and list each package in src/tidemark/site/citations/tables/licenses.toml.`
      )
    }
  } satisfies Plugin
}
