import { type AttributeNode, type ElementNode, NodeTypes, parse } from '@vue/compiler-dom'
import path                                                        from 'node:path'

import { FIGURES } from '../../lib/config/figures.ts'

export interface Held {
  above : readonly ElementNode[]
  node  : ElementNode
}

const within = (node: { children: ElementNode['children'] }, above: readonly ElementNode[]): Held[] =>
  node.children.flatMap(child => child.type === NodeTypes.ELEMENT
    ? [{ above, node: child }, ...within(child, [...above, child])]
    : [])

export const attributeOf = (node: ElementNode, named: string): string | undefined =>
  node.props.find((prop): prop is AttributeNode =>
    prop.type === NodeTypes.ATTRIBUTE && prop.name === named)?.value?.content

export const carrying = (held: readonly Held[], named: string, value: string): Held =>
  held.find(one => attributeOf(one.node, named) === value)!

export const classesOf = (node: ElementNode): string[] =>
  (attributeOf(node, 'class') ?? '').split(/\s+/u).filter(Boolean)

export const elementsIn = (markup: string): Held[] =>
  within(parse(markup, { parseMode: 'html' }), [])

/**
 * Whether an element loads a committed drawing as an image, under the name it
 * is committed as or the hashed one a build gives the same file.
 */
export const figured = (one: Held): boolean => one.node.tag === 'img'
  && Object.hasOwn(FIGURES, path.basename(attributeOf(one.node, 'src') ?? '').split('.')[0]!)

export const marksIn = (markup: string): Set<string> =>
  new Set(elementsIn(markup).flatMap(one => classesOf(one.node)))

export const nested = (markup: string, outer: string, inner: string): boolean =>
  elementsIn(markup).some(one => classesOf(one.node).includes(inner)
    && one.above.some(above => classesOf(above).includes(outer)))

/** The text of every `<style>` the markup carries, which is a sheet of its own. */
export const stylesIn = (markup: string): string[] => elementsIn(markup)
  .filter(one => one.node.tag === 'style')
  .map(one => one.node.children.map(child => child.type === NodeTypes.TEXT ? child.content : '').join(''))
