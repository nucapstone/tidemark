import path from 'node:path'

import { type AttributeNode, type ElementNode, NodeTypes, parse } from '@vue/compiler-dom'

import { FIGURES } from '../../../lib/config/figures.ts'

/**
 * The class at the root of what KaTeX sets for a formula, whose styles size
 * its glyphs and color what a formula's `\color` names.
 */
const FORMULA = 'katex'
/**
 * The class at the root of what Shiki sets for highlighted code, whose styles
 * color its tokens.
 */
export const HIGHLIGHTED = 'shiki'

export interface Held {
  above : readonly ElementNode[]
  node  : ElementNode
}

/**
 * The text `node` holds directly, leaving out what its child elements hold.
 */
const textOf = (node: ElementNode): string =>
  node.children.map(child => child.type === NodeTypes.TEXT ? child.content : '').join('')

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

/**
 * Every entry among `held` whose element carries the class `named`.
 */
export const marked = (held: readonly Held[], named: string): Held[] =>
  held.filter(one => classesOf(one.node).includes(named))

export const marksIn = (markup: string): Set<string> =>
  new Set(elementsIn(markup).flatMap(one => classesOf(one.node)))

export const nested = (markup: string, outer: string, inner: string): boolean =>
  marked(elementsIn(markup), inner).some(one => one.above.some(above => classesOf(above).includes(outer)))

/**
 * Every number a text carries, such as each one an attribute's list or its
 * transform writes.
 */
export const numbersOf = (text = ''): number[] =>
  [...text.matchAll(/-?[\d.]+/gu)].map(([number]) => Number(number))

/**
 * The first element among `held` that carries the class `named`.
 */
export const partOf = (held: readonly Held[], named: string): ElementNode => partsOf(held, named)[0]!

/**
 * Every element among `held` that carries the class `named`.
 */
export const partsOf = (held: readonly Held[], named: string): ElementNode[] =>
  marked(held, named).map(one => one.node)

/**
 * The numbers `part` writes under each of `names`.
 */
export const placed = (part: ElementNode, ...names: string[]): number[] =>
  names.map(name => Number(attributeOf(part, name)))

/**
 * The `style` attribute of every element the markup carries, leaving out each
 * element inside one carrying a class among `foreign`, by default what KaTeX
 * and Shiki set.
 */
export const styledIn = (markup: string, foreign: readonly string[] = [FORMULA, HIGHLIGHTED]): string[] =>
  elementsIn(markup)
    .filter(one => ![one.node, ...one.above].some(node => classesOf(node).some(named => foreign.includes(named))))
    .flatMap(one => attributeOf(one.node, 'style') ?? [])

/**
 * The text of every `<style>` the markup carries, which is a sheet of its own.
 */
export const stylesIn = (markup: string): string[] => elementsIn(markup)
  .filter(one => one.node.tag === 'style')
  .map(one => textOf(one.node))

/**
 * The text each element `tag` names holds beneath `above`, in the order the
 * markup sets them, such as each line of lettering along a part of a drawing.
 */
export const wordsIn = (held: readonly Held[], above: ElementNode, tag: string): string[] =>
  held.filter(one => one.above.includes(above) && one.node.tag === tag).map(one => textOf(one.node))
