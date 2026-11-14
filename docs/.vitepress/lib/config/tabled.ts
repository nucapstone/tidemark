import path from 'node:path'

import type { ModuleInfo } from 'rolldown'

import { type Node, bindings, declaring, isNode, statements } from './syntax.ts'

/**
 * Where a drawing's values line takes its table from: a table it sets
 * itself, or the region's words it takes in, or `shut` where it provides no
 * stamp to the lines it sets.
 */
export type Table = 'own' | 'region' | 'shut'

/**
 * A module of source a scan reads, rather than data.
 */
const SOURCE = /\.tsx?$/v

/**
 * Where the table of each values line `node` sets comes from: the region's
 * words the widget takes in as its default slot, which a widget holds only
 * where its placement wraps the section, or a table the widget sets itself,
 * beside `shut` where `node` provides `STAMPED` as `null`.
 */
function tables(node: unknown, found = new Set<Table>()): Set<Table> {
  if (Array.isArray(node)) {
    for (const each of node) tables(each, found)
  } else if (isNode(node)) {
    const [key, given] = (node.arguments ?? []) as Node[]
    if (node.type === 'CallExpression' && (node.callee as Node).name === 'everyValue') {
      found.add(key?.type === 'MemberExpression' && (key.object as Node).name === 'slots'
        && (key.property as Node).name === 'default' ? 'region' : 'own')
    }
    if (node.type === 'CallExpression' && (node.callee as Node).name === 'provide'
      && key?.type === 'Identifier' && key.name === 'STAMPED' && given?.type === 'Literal' && given.value === null) found.add('shut')
    for (const value of Object.values(node)) tables(value, found)
  }
  return found
}

/**
 * Where the values lines `node` of the module `id` sets take their tables
 * from, `node` setting each itself or through a binding it reads, declared in
 * the module or imported from another the graph holds, each binding read once
 * across `seen`.
 */
function tabling(graph: ReadonlyMap<string, ModuleInfo>, id: string, node: unknown, seen: Set<string>): Set<Table> {
  const found = tables(node)
  for (const name of bindings(node)) {
    const [binding, member] = name.split('.') as [string, string | undefined]
    if (seen.has(`${id}#${name}`)) continue
    seen.add(`${id}#${name}`)
    const declared = statements(graph.get(id)!).map(statement => declaring(statement, binding)).find(each => each !== undefined)
    if (declared === undefined) continue
    if ('value' in declared) {
      for (const table of tabling(graph, id, declared.value, seen)) found.add(table)
      continue
    }
    const target = path.resolve(path.dirname(id), declared.source)
    const local  = declared.namespace ? member : binding
    if (local === undefined || !SOURCE.test(target) || !graph.has(target)) continue
    const values = statements(graph.get(target)!).filter(statement => declaring(statement, local) !== undefined)
      .map(statement => 'source' in declaring(statement, local)! ? { name: local, type: 'Identifier' } : statement)
    for (const table of tabling(graph, target, values, seen)) found.add(table)
  }
  return found
}

/**
 * Where the values line the modules `ids` of `graph` set through `everyValue`
 * takes its table from, a drawing shutting the stamp out winning over a table
 * of its own, which wins over the region's words, or `null` where they set
 * none.
 */
export function tableOf(graph: ReadonlyMap<string, ModuleInfo>, ids: readonly string[]): Table | null {
  const seen  = new Set<string>()
  const found = new Set<Table>()
  for (const id of ids) {
    for (const table of tabling(graph, id, statements(graph.get(id)!), seen)) found.add(table)
  }
  return found.has('shut') ? 'shut' : found.has('own') ? 'own' : found.has('region') ? 'region' : null
}
