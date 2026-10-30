import path from 'node:path'

import { type ModuleInfo, type OutputBundle, type PluginContext, rolldown } from 'rolldown'
import { parseAst }                                                         from 'rolldown/parseAst'
import type { Plugin }                                                      from 'vite'

import { cardOf }                        from '../shared/preview/naming.ts'
import { liftedOn }                      from '../shared/sandbox/cabinet.ts'
import { DATA, type Datum, type Visual } from '../shared/sandbox/schemas.ts'

/**
 * A node of a module's syntax tree as Rolldown's parser writes it, read
 * through the fields each kind of node carries.
 */
type Node = Readonly<Record<string, unknown>> & { readonly type: string }

/**
 * The module graph of one registry, every module the build reaches from it
 * under its id, beside the modules the value under each key of the registry
 * reaches through its module's own bindings.
 */
export interface Scanned {
  graph   : ReadonlyMap<string, ModuleInfo>
  reached : Readonly<Record<string, readonly string[]>>
}

/**
 * The two registries the site draws every visual from: each opening the theme
 * draws, and each drawing a page embeds, each beside the object literal that
 * keys it by name.
 */
const REGISTRIES = [
  { file: 'theme/components/openings/openings.ts', table: 'DRAWN' },
  { file: 'lib/config/figures.ts', table: 'FIGURES' }
] as const
/**
 * The folder holding every file `docs:render` writes for the site, from which a
 * visual's data is read.
 */
const RENDERED = path.join('lib', 'rendered')
/**
 * The key what a spread into a registry reaches stands under, which every key
 * the spread writes takes, since the registry names none of them.
 */
const SPREAD = '...'
/**
 * Every file a scan reads, by its id, meaning each TypeScript module and JSON
 * file a relative import names, whereas a package, a virtual module, and an
 * asset or a query Vite resolves are left for the site's own build.
 */
const SCANNED = /^[./].*\.(?:json|ts)$/u
/**
 * The fields of a node holding a type the code declares rather than a value it
 * reads, which no module the build runs is reached through.
 */
const TYPED = new Set(['returnType', 'typeAnnotation', 'typeArguments', 'typeParameters'])

const isNode = (value: unknown): value is Node =>
  typeof value === 'object' && value !== null && typeof (value as Node).type === 'string'

/**
 * Whether `field` of `node` holds a name the code writes rather than a binding
 * it reads, meaning a property's key or a member's name.
 */
const named = (node: Node, field: string): boolean =>
  !node.computed && (node.type === 'Property' && field === 'key'
    || node.type === 'MemberExpression' && field === 'property')

/**
 * The bindings `node` reads, each a name or, for a member of a namespace, the
 * namespace and the member joined by a dot.
 */
function bindings(node: unknown, found = new Set<string>()): Set<string> {
  if (Array.isArray(node)) {
    for (const each of node) bindings(each, found)
  } else if (isNode(node)) {
    if (node.type === 'Identifier') found.add(node.name as string)
    else if (node.type === 'MemberExpression' && !node.computed && isNode(node.object)
      && node.object.type === 'Identifier') {
      found.add(`${node.object.name as string}.${(node.property as Node).name as string}`)
    } else {
      for (const [field, value] of Object.entries(node)) {
        if (!named(node, field) && !TYPED.has(field)) bindings(value, found)
      }
    }
  }
  return found
}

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
 * Each statement of a module's top level, an exported declaration read as
 * the declaration it exports.
 */
const statements = (info: ModuleInfo): Node[] =>
  (parseAst(info.code ?? '', { lang: 'ts' }, info.id).body as unknown as Node[])
    .map(statement => statement.type === 'ExportNamedDeclaration' && isNode(statement.declaration)
      ? statement.declaration
      : statement)

/**
 * Every module reached from `ids` through the imports each makes, static and
 * dynamic, itself included.
 */
function closure(graph: Scanned['graph'], ids: readonly string[]): Set<string> {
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
 * What `statement` binds `binding` to, the module an import names, and
 * whether the import binds the whole of it as a namespace, or the value a
 * declaration gives it, or nothing where it binds no such name.
 */
function declaring(statement: Node, binding: string): { namespace: boolean, source: string } | { value: Node } | undefined {
  if (statement.type === 'ImportDeclaration') {
    const specifier = (statement.specifiers as Node[]).find(each => (each.local as Node).name === binding)
    return specifier && {
      namespace : specifier.type === 'ImportNamespaceSpecifier',
      source    : (statement.source as Node).value as string
    }
  }
  if (statement.type === 'FunctionDeclaration') {
    return (statement.id as Node | null)?.name === binding ? { value: statement } : undefined
  }
  const declared = statement.type === 'VariableDeclaration'
    ? (statement.declarations as Node[]).find(each => (each.id as Node).name === binding)?.init as Node | undefined
    : undefined
  return declared && { value: declared }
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
 * in the module `id`, where what a spread into the literal reaches stands under
 * `SPREAD` for every key the spread writes, which the literal names nowhere.
 */
async function registered(context: PluginContext, id: string, table: string): Promise<Record<string, string[]>> {
  const declaration = statements(context.getModuleInfo(id)!)
    .flatMap(statement => statement.type === 'VariableDeclaration' ? statement.declarations as Node[] : [])
    .find(each => (each.id as Node).name === table)
  let literal = declaration?.init as Node | undefined
  while (literal && literal.type !== 'ObjectExpression') literal = literal.expression as Node | undefined
  if (!literal) throw new Error(`no object literal named ${table} in ${id}`)
  return Object.fromEntries(await Promise.all((literal.properties as Node[]).map(async property => {
    const key   = property.key as Node | undefined
    const value = property.type === 'Property' ? property.value : property.argument
    return [property.type === 'Property' ? (key!.name ?? key!.value) as string : SPREAD, [...new Set((await Promise.all(
      [...bindings(value)].map(each => reaching(context, id, each, new Set())))).flat())]]
  })))
}

/**
 * Builds the module graph of every registry the site draws a visual from,
 * through the Rolldown build the site's own bundle runs on, reading it in the
 * bundle's `generateBundle` hook, where every module and its imports are
 * known, and tracing each registry's keys to the modules their values reach.
 *
 * Args:
 *   site: The folder `.vitepress` the registries sit under.
 */
export async function scanned(site: string): Promise<Scanned> {
  let found: Scanned | undefined
  const build = await rolldown({
    external : id => !SCANNED.test(id),
    input    : REGISTRIES.map(registry => path.join(site, registry.file)),
    logLevel : 'silent',
    plugins  : [{
      async generateBundle(this: PluginContext, _options: unknown, _bundle: OutputBundle) {
        const graph   = new Map([...this.getModuleIds()].map(id => [id, this.getModuleInfo(id)!]))
        const reached = await Promise.all(REGISTRIES.map(registry =>
          registered(this, path.join(site, registry.file), registry.table)))
        found = { graph, reached: Object.assign({}, ...reached) }
      },
      name: 'tidemark-lineage'
    }]
  })
  try {
    await build.generate({ format: 'es' })
  } finally {
    await build.close()
  }
  return found!
}

/**
 * The modules the value under a registry's key reaches, or what a spread into
 * its registry reaches where it names no such key.
 */
const drawn = (scan: Scanned, key: string): readonly string[] => scan.reached[key] ?? scan.reached[SPREAD] ?? []

/**
 * The data each registry's key reads, meaning every file of `DATA` the modules
 * its value reaches import, or a spread into its registry where it names no
 * such key, beside whether the modules drawing it set the
 * region's table beneath the visual through `everyValue`.
 *
 * Args:
 *   scan : The module graph of the registries.
 *   key  : The opening's or the drawing's name.
 */
export function readOf(scan: Scanned, key: string): { data: Datum[], valued: boolean } {
  const drawing = drawn(scan, key)
  const files   = [...closure(scan.graph, drawing)].filter(id => path.dirname(id).endsWith(RENDERED))
  return {
    data   : files.map(id => path.basename(id)).filter((file): file is Datum => Object.hasOwn(DATA, file)).toSorted(),
    valued : drawing.some(id => scan.graph.get(id)?.code?.includes('everyValue(') === true)
  }
}

/**
 * The files of a build each visual the site places stands in, the page it
 * stands on, the chunks drawing it, and the chunks its data is held in, as
 * the build writes them into `visuals.json` beside the site.
 */
export type Weighed = Readonly<Record<string, { data: readonly string[], files: readonly string[] }>>

/**
 * Sets each file of `DATA` in a chunk of its own named for it, ahead of every
 * other group the build sets, and writes `visuals.json` beside the site the
 * client's build writes, naming the files each visual stands in, the page the
 * sandbox builds for a visual reading data and the card that page names among
 * them, which a
 * replay reads to name the visual each file that differs feeds, and the
 * weighing reads to hold each visual's data to its budget.
 *
 * Args:
 *   scan    : The module graph of the registries every visual is drawn from.
 *   visuals : Every visual the site places.
 */
export function weighing(scan: Scanned, visuals: readonly Visual[]): Plugin {
  const held = new RegExp(`/${RENDERED}/(?:${Object.keys(DATA).map(RegExp.escape).join('|')})$`, 'u')
  return {
    generateBundle(_options, bundle) {
      if (this.environment.name !== 'client') return
      const chunks  = Object.values(bundle).filter(output => output.type === 'chunk')
      const holding = (ids: readonly string[]): string[] =>
        chunks.filter(chunk => chunk.moduleIds.some(id => ids.includes(id))).map(chunk => chunk.fileName).toSorted()
      const weighed: Weighed = Object.fromEntries(visuals.map(visual => {
        const data = holding([...closure(scan.graph, drawn(scan, visual.key))].filter(id => held.test(id)))
        const own  = chunks.filter(chunk => drawn(scan, visual.key).includes(chunk.facadeModuleId ?? '')).map(chunk => chunk.fileName)
        const card = visual.data.length > 0 ? [liftedOn(visual).replace(/\.md$/u, '.html'), cardOf(liftedOn(visual))] : []
        return [visual.key, { data, files: [...new Set([visual.page.replace(/\.md$/u, '.html'), ...own, ...data, ...card])] }]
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
