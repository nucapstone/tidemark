import { type DOMWrapper, type VueWrapper, mount } from '@vue/test-utils'
import { h }                                      from 'vue'
import { renderToString }                         from 'vue/server-renderer'

import { Wall }     from '../../../theme/components/credits/wall.tsx'
import { credited } from '../front/front.ts'

/**
 * What a wrapper's `get` finds.
 */
export type Found = Omit<DOMWrapper<Element>, 'exists'>

/**
 * The badge at `at` on the wall.
 */
export const badgeAt = (widget: VueWrapper, at: number): DOMWrapper<HTMLButtonElement> =>
  widget.findAll<HTMLButtonElement>('button')[at]!

/**
 * The poster of the kind at `at` on the wall.
 */
export const posterAt = (widget: VueWrapper, at: number): Found =>
  badgeAt(widget, at).get('span')

/**
 * The wall of kinds as the Data overview sets it, on the page itself, so the
 * keyboard's focus moves through it.
 */
export const walled = (): VueWrapper =>
  mount(Wall, { attachTo: document.body, props: { kinds: credited.kinds, sources: credited.sources } })

/**
 * The wall as a page read before its script runs writes it, set inside a
 * holder the test reads back.
 */
export async function written(): Promise<Element> {
  const holder     = document.createElement('div')
  holder.innerHTML = await renderToString(h(Wall, { kinds: credited.kinds, sources: credited.sources }))
  return holder
}
