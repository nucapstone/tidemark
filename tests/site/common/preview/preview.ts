import type { CSSProperties, JSXElement, JSXNode } from 'satori/jsx'

import { PALETTE, SERIES } from '../../../../docs/.vitepress/lib/shared/identity/palette.ts'
import type { Section }    from '../../../../docs/.vitepress/lib/shared/preview/halo.ts'
import { Kit }             from '../../../../docs/.vitepress/lib/shared/preview/kit.ts'
import { SECTIONS }        from '../../../../docs/.vitepress/lib/shared/site/registries.ts'

/**
 * An element a card is laid out from, as the card's helpers build it.
 */
export type Laid = JSXElement<{
  children ?: JSXNode
  height   ?: number
  src      ?: string
  style    ?: CSSProperties
  width    ?: number
}>

/**
 * The faces, the marks, and the edition every card is drawn from, read once
 * per suite from the repository itself.
 */
export const KIT = Kit.read(import.meta.url)
/**
 * The second section the site lists, as its section card shows it, in the
 * color the palette's series gives that place.
 */
export const SECOND: Section = {
  hue   : PALETTE[SERIES[1]!],
  label : SECTIONS[1].label,
  place : 2,
  total : SECTIONS.length
}

/**
 * The SVG an image a card sets carries in its address.
 */
export const decoded = (image: Laid): string =>
  Buffer.from(image.props.src!.replace('data:image/svg+xml;base64,', ''), 'base64').toString()

/**
 * Every element under `node`, itself first, then each child in the order the
 * card lays them out.
 */
export function* laid(node: JSXNode | Laid): Generator<Laid> {
  if (typeof node !== 'object' || node === null || !('props' in node)) return
  const element = node as Laid
  yield element
  for (const child of [element.props.children ?? []].flat() as JSXNode[]) yield* laid(child)
}

/**
 * The element under `node` setting `words` as its own first child.
 */
export const setting = (node: JSXNode | Laid, words: string): Laid =>
  [...laid(node)].find(element => [element.props.children].flat()[0] === words)!

/**
 * The words each element under `node` sets, in the order the card lays them
 * out.
 */
export const worded = (node: JSXNode | Laid): string[] => [...laid(node)].flatMap(element =>
  [element.props.children ?? []].flat().filter((child): child is string => typeof child === 'string'))
