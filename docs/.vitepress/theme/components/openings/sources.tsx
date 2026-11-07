import { tv }         from 'tailwind-variants/lite'
import { withBase }   from 'vitepress'
import { type VNode } from 'vue'

import { besides } from '../../../lib/config/sources.ts'

/**
 * The parts of the rail of sources a page closes on, a card for each source
 * as many abreast as the column holds, each under a rule in the link's color
 * that turns to the apricot's as a pointer or the focus reaches it, the card
 * rising to the elevated ground, naming in small capitals its number, then
 * its title in the display face over what it covers.
 */
const SOURCES = tv({
  slots: {
    base   : 'mt-40 grid grid-cols-cards gap-12.8',
    number : 'caps text-quiet',
    says   : 'm-0 text-12.8 text-quiet',
    title  : 'font-title text-15.68/1.25',

    source: [
      'flex flex-col gap-4.8 rounded-b-5 border border-t-2 border-rule border-t-link bg-sunken px-13.6 pt-11.2',
      'pb-12.8 text-inherit no-underline motion-safe:transition-colors',
      'hover:border-t-apricot-shown hover:bg-elevated focus-visible:border-t-apricot-shown focus-visible:bg-elevated'
    ]
  }
})()

/**
 * A way into each page that takes one source in full, other than the page it is
 * drawn under, numbered in the order the faders stand and the table numbers
 * them, so a reader who has met either already knows what each stands for. The
 * ways stand in a navigation landmark of their own, since a page closes on them
 * past its main one.
 */
export function sources(at?: string): VNode {
  return (
    <nav aria-label='Error sources' class={SOURCES.base()}>
      {besides(at).map(source => (
        <a class={SOURCES.source()} href={withBase(source.page)}>
          <span class={SOURCES.number()}>{String(source.number).padStart(2, '0')}</span>
          <span class={SOURCES.title()}>{source.title}</span>
          <p class={SOURCES.says()}>{source.says}</p>
        </a>
      ))}
    </nav>
  )
}
