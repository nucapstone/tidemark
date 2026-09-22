import { type AttributeNode, type ElementNode, NodeTypes, parse } from '@vue/compiler-dom'

export interface Held {
  above : readonly ElementNode[]
  node  : ElementNode
}

const within = (node: { children: ElementNode['children'] }, above: readonly ElementNode[]): Held[] =>
  node.children.flatMap(child => child.type === NodeTypes.ELEMENT
    ? [{ above, node: child }, ...within(child, [...above, child])]
    : [])

export const elementsIn = (markup: string): Held[] =>
  within(parse(markup, { parseMode: 'html' }), [])

export const attributeOf = (node: ElementNode, named: string): string | undefined =>
  node.props.find((prop): prop is AttributeNode =>
    prop.type === NodeTypes.ATTRIBUTE && prop.name === named)?.value?.content

export const classesOf = (node: ElementNode): string[] =>
  (attributeOf(node, 'class') ?? '').split(/\s+/u).filter(Boolean)

/** The first of `held` setting `named` to `value`, beside the elements it is drawn inside. */
export const carrying = (held: readonly Held[], named: string, value: string): Held =>
  held.find(one => attributeOf(one.node, named) === value)!

/** Whether an element under the `inner` class descends from one under the `outer` class. */
export const nested = (markup: string, outer: string, inner: string): boolean =>
  elementsIn(markup).some(one => classesOf(one.node).includes(inner)
    && one.above.some(above => classesOf(above).includes(outer)))

export const marksIn = (markup: string): Set<string> =>
  new Set(elementsIn(markup).flatMap(one => classesOf(one.node)))
