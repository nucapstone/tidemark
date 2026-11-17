import type { ModuleInfo } from 'rolldown'
import { parseAst }        from 'rolldown/parseAst'

/**
 * A node of a module's syntax tree as Rolldown's parser writes it, read
 * through the fields each kind of node carries.
 */
export type Node = Readonly<Record<string, unknown>> & { readonly type: string }

/**
 * The fields of a node holding a type the code declares rather than a value it
 * reads, which no module the build runs is reached through.
 */
const TYPED = new Set(['returnType', 'typeAnnotation', 'typeArguments', 'typeParameters'])

export const isNode = (value: unknown): value is Node =>
  typeof value === 'object' && value !== null && typeof (value as Node).type === 'string'

/**
 * Whether `field` of `node` holds a name the code writes rather than a binding
 * it reads, meaning a property's key, a member's name, or an attribute's name.
 */
const named = (node: Node, field: string): boolean =>
  !node.computed && (node.type === 'Property' && field === 'key'
    || node.type === 'MemberExpression' && field === 'property'
    || node.type === 'JSXAttribute' && field === 'name')

/**
 * The bindings `node` reads, each a name or, for a member of a namespace, the
 * namespace and the member joined by a dot, where an element of a TSX module
 * reads the component it names as an identifier reads its binding.
 */
export function bindings(node: unknown, found = new Set<string>()): Set<string> {
  if (Array.isArray(node)) {
    for (const each of node) bindings(each, found)
  } else if (isNode(node)) {
    if (node.type === 'Identifier' || node.type === 'JSXIdentifier') found.add(node.name as string)
    else if ((node.type === 'MemberExpression' && !node.computed || node.type === 'JSXMemberExpression')
      && isNode(node.object) && (node.object.type === 'Identifier' || node.object.type === 'JSXIdentifier')) {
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
 * The statements each module's code parses to, kept while the module's
 * record stands.
 */
const PARSED = new WeakMap<ModuleInfo, Node[]>()

/**
 * Each statement of a module's top level, an exported declaration read as
 * the declaration it exports, parsed once per module.
 */
export function statements(info: ModuleInfo): Node[] {
  const parsed = PARSED.get(info) ?? (parseAst(info.code ?? '', { lang: info.id.endsWith('.tsx') ? 'tsx' : 'ts' }, info.id).body as unknown as Node[])
    .map(statement => statement.type === 'ExportNamedDeclaration' && isNode(statement.declaration)
      ? statement.declaration
      : statement)
  PARSED.set(info, parsed)
  return parsed
}

/**
 * What `statement` binds `binding` to, the module an import or a re-export
 * names, and whether the import binds the whole of it as a namespace, or the
 * value a declaration gives it, or nothing where it binds no such name.
 */
export function declaring(statement: Node, binding: string): { namespace: boolean, source: string } | { value: Node } | undefined {
  const side = statement.type === 'ImportDeclaration' ? 'local' : 'exported'
  if (statement.type === 'ImportDeclaration' || statement.type === 'ExportNamedDeclaration' && isNode(statement.source)) {
    const specifier = (statement.specifiers as Node[]).find(each => (each[side] as Node).name === binding)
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
