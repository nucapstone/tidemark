import path from 'node:path'

import { type ModuleInfo, type OutputBundle, type PluginContext, rolldown } from 'rolldown'

import { DATA, type Datum }                                  from '../shared/sandbox/schemas.ts'
import { LOADERS }                                           from './loaders.ts'
import { type Node, bindings, declaring, isNode, statements } from './syntax.ts'
import { type Table, tableOf }                                from './tabled.ts'

/**
 * The module graph of the registries every visual and its card are drawn
 * from, every module the build reaches from them under its id, beside the
 * modules the value under each key of a visual's registry reaches through its
 * module's own bindings, and those each card reaches, its frame's among them.
 */
export interface Scanned {
  carded  : Readonly<Record<string, readonly string[]>>
  graph   : ReadonlyMap<string, ModuleInfo>
  reached : Readonly<Record<string, readonly string[]>>
}

/**
 * The two registries the site draws every visual from: each opening the theme
 * draws, and each drawing a page embeds, each beside the object literal that
 * keys it by name.
 */
const REGISTRIES = [
  { file: 'theme/components/openings/openings.tsx', table: 'DRAWN' },
  { file: 'lib/config/figures.ts', table: 'FIGURES' }
] as const
/**
 * The registry the drawing on the card of each visual the sandbox lists is
 * drawn from, beside the frame every card sets its drawing in, both of which
 * the configuration draws as the site is built.
 */
const CARDS = {
  file  : 'lib/shared/visual-cards/drawings/drawn.ts',
  frame : 'lib/shared/visual-cards/frame/card.ts',
  table : 'DRAWN'
} as const
/**
 * The folder holding every file `docs:render` writes for the site, from which a
 * visual's data is read.
 */
export const RENDERED = path.join('lib', 'rendered')
/**
 * Every file a scan reads, by its id, meaning each TypeScript or TSX module and
 * JSON file a relative import names, whereas a package, a virtual module, and
 * an asset or a query Vite resolves are left for the site's own build, as is a
 * VitePress data loader, whose `data` export only the site's build writes.
 */
const SCANNED = /^[./].*\.(?:json|tsx?)$/u
/**
 * Every string `import()` a node holds, by the module it names.
 */
function dynamic(node: unknown, found: string[] = []): string[] {
  if (Array.isArray(node)) {
    for (const each of node) dynamic(each, found)
  } else if (isNode(node)) {
    const source = node.source as Node | undefined
    if (node.type === 'ImportExpression' && source?.type === 'Literal') found.push(source.value as string)
    for (const value of Object.values(node)) dynamic(value, found)
  }
  return found
}

/**
 * Every module reached from `ids` through the imports each makes, static and
 * dynamic, itself included, in a graph of modules or of the chunks a build
 * writes.
 */
export function closure(
  graph : ReadonlyMap<string, Pick<ModuleInfo, 'dynamicallyImportedIds' | 'importedIds'>>,
  ids   : readonly string[]
): Set<string> {
  const reached = new Set<string>()
  const waiting = [...ids]
  for (let id = waiting.pop(); id !== undefined; id = waiting.pop()) {
    const info = graph.get(id)
    if (!info || reached.has(id)) continue
    reached.add(id)
    waiting.push(...info.importedIds, ...info.dynamicallyImportedIds)
  }
  return reached
}

/**
 * The modules the binding `name` of the module `id` reaches: the module an
 * import binds it to, and for a declaration, every module each `import()` in
 * it names beside the modules each binding it reads reaches in turn. A member
 * of a namespace reaches what that member reaches in the namespace's module.
 */
async function reaching(context: PluginContext, id: string, name: string, seen: Set<string>): Promise<string[]> {
  if (seen.has(`${id}#${name}`)) return []
  seen.add(`${id}#${name}`)
  const resolve           = async (source: string): Promise<string[]> => {
    const resolved = await context.resolve(source, id)
    return resolved && !resolved.external ? [resolved.id] : []
  }
  const [binding, member] = name.split('.') as [string, string | undefined]
  const found             = statements(context.getModuleInfo(id)!).map(statement => declaring(statement, binding))
    .find(each => each !== undefined)
  if (found === undefined) return []
  if ('source' in found) {
    const [target] = await resolve(found.source)
    if (target === undefined) return []
    return member && found.namespace ? reaching(context, target, member, seen) : [target]
  }
  const imported = (await Promise.all(dynamic(found.value).map(resolve))).flat()
  const read     = [...bindings(found.value)].filter(each => each !== binding)
  return [...imported, ...(await Promise.all(read.map(each => reaching(context, id, each, seen)))).flat()]
}

/**
 * The modules the value under each key of the object literal `table` reaches,
 * in the module `id`.
 */
async function registered(context: PluginContext, id: string, table: string): Promise<Record<string, string[]>> {
  const declaration = statements(context.getModuleInfo(id)!)
    .flatMap(statement => statement.type === 'VariableDeclaration' ? statement.declarations as Node[] : [])
    .find(each => (each.id as Node).name === table)
  let literal = declaration?.init as Node | undefined
  while (literal && literal.type !== 'ObjectExpression') literal = literal.expression as Node | undefined
  if (!literal) throw new Error(`no object literal named ${table} in ${id}`)
  return Object.fromEntries(await Promise.all((literal.properties as Node[]).map(async property => {
    const key = property.key as Node
    return [(key.name ?? key.value) as string, [...new Set((await Promise.all(
      [...bindings(property.value)].map(each => reaching(context, id, each, new Set())))).flat())]]
  })))
}

/**
 * Builds the module graph of every registry the site draws a visual or its
 * card from, through the Rolldown build the site's own bundle runs on, reading
 * it in the bundle's `generateBundle` hook, where every module and its imports
 * are known, and tracing each registry's keys to the modules their values
 * reach. The build compiles each element of a TSX module away, since it links
 * no element `tsconfig.json`'s `preserve` leaves in place.
 *
 * Args:
 *   site: The folder `.vitepress` the registries sit under.
 */
export async function scanned(site: string): Promise<Scanned> {
  let found: Scanned | undefined
  const build = await rolldown({
    external : id => !SCANNED.test(id) || LOADERS.test(id),
    input    : [...REGISTRIES.map(registry => registry.file), CARDS.file, CARDS.frame].map(file => path.join(site, file)),
    logLevel : 'silent',
    plugins  : [{
      async generateBundle(this: PluginContext, _options: unknown, _bundle: OutputBundle) {
        const graph    = new Map([...this.getModuleIds()].map(id => [id, this.getModuleInfo(id)!]))
        const reached  = await Promise.all(REGISTRIES.map(registry =>
          registered(this, path.join(site, registry.file), registry.table)))
        const drawings = await registered(this, path.join(site, CARDS.file), CARDS.table)
        const framed   = (ids: readonly string[]): string[] => [...ids, path.join(site, CARDS.frame)]
        found = {
          carded  : Object.fromEntries(Object.entries(drawings).map(([key, ids]) => [key, framed(ids)])),
          graph   : graph,
          reached : Object.assign({}, ...reached)
        }
      },
      name: 'tidemark-lineage'
    }],
    transform: { jsx: 'react' }
  })
  try {
    await build.generate({ format: 'es' })
  } finally {
    await build.close()
  }
  return found!
}

/**
 * The modules the value under a registry's key reaches.
 */
export const drawn = (scan: Scanned, key: string): readonly string[] => scan.reached[key] ?? []

/**
 * The data each registry's key reads, meaning every file of `DATA` the modules
 * its value reaches import, beside where the values line those modules set
 * through `everyValue` takes its table from.
 *
 * Args:
 *   scan : The module graph of the registries.
 *   key  : The opening's or the drawing's name.
 */
export function readOf(scan: Scanned, key: string): { data: Datum[], table: Table | null } {
  const drawing = drawn(scan, key)
  return {
    data  : [...closure(scan.graph, drawing)].filter(id => path.dirname(id).endsWith(RENDERED)).map(id => path.basename(id))
      .filter((file): file is Datum => Object.hasOwn(DATA, file)).toSorted(),
    table : tableOf(scan.graph, drawing)
  }
}
