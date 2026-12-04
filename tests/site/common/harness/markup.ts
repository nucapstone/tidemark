import path from 'node:path'

import { type AttributeNode, type ElementNode, NodeTypes, parse } from '@vue/compiler-dom'

import { FIGURES } from '../../../../docs/.vitepress/lib/config/figures.ts'

/**
 * An attribute that places or sizes a part of a drawing.
 */
const COORDINATE = /^(?:cx|cy|d|fx|fy|font-size|height|points|r|rx|ry|transform|viewBox|width|x|x1|x2|y|y1|y2)$/u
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
/**
 * A number written to more decimal places than the finest a drawing rounds to,
 * which is five, on a plate stretched from a box one unit across.
 */
const OVERFINE = /\.\d{6}/u
/**
 * A property that places or sizes a box.
 */
export const PLACING = /^(?:(?:max-|min-)?(?:block-size|height|inline-size|width)|bottom|left|right|top|transform(?:-origin)?|translate)$/u

export interface Held {
  above : readonly ElementNode[]
  node  : ElementNode
}

/**
 * The text `node` holds directly, leaving out what its child elements hold.
 */
export const textOf = (node: ElementNode): string =>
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
 * Every coordinate the markup writes past the finest places a drawing rounds
 * to, as an attribute or as a property of a `style` attribute that places or
 * sizes a box, each beside the name writing it.
 */
export const overfineIn = (markup: string): string[] => ownIn(markup)
  .flatMap(({ node }) => node.props.filter(prop => COORDINATE.test(prop.name))
    .map(prop => `${prop.name}: ${attributeOf(node, prop.name)}`)
    .concat((attributeOf(node, 'style') ?? '').split(';').filter(part => PLACING.test(part.split(':')[0]!.trim()))))
  .filter(written => OVERFINE.test(written))

/**
 * The numbers `part` writes under each of `names`.
 */
export const placed = (part: ElementNode, ...names: string[]): number[] =>
  names.map(name => Number(attributeOf(part, name)))

/**
 * Every element the markup carries, leaving out each element inside one carrying
 * a class among `foreign`, by default what KaTeX and Shiki set.
 */
const ownIn = (markup: string, foreign: readonly string[] = [FORMULA, HIGHLIGHTED]): Held[] =>
  elementsIn(markup)
    .filter(one => ![one.node, ...one.above].some(node => classesOf(node).some(named => foreign.includes(named))))

/**
 * Every element `ownIn` reads, gathered into runs of the siblings that share a
 * tag, such as each line of a drawing's water.
 */
export const runsIn = (markup: string): Held[][] =>
  Map.groupBy(ownIn(markup), one => one.above.at(-1)).values()
    .flatMap(siblings => Map.groupBy(siblings, one => one.node.tag).values())
    .toArray()

/**
 * The `style` attribute of every element `ownIn` reads under `foreign`.
 */
export const styledIn = (markup: string, foreign?: readonly string[]): string[] =>
  ownIn(markup, foreign).flatMap(one => attributeOf(one.node, 'style') ?? [])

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
