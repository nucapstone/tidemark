import { inline }                    from '@tidemark/kit/chrome'
import { Stack }                     from '@tidemark/kit/controls'
import { withBase }                  from 'vitepress'
import { type VNode, capitalize, h } from 'vue'

import { GLOSSARY }             from '../../../lib/glossary/entries.ts'
import { HOLDINGS, type Holding, PUBLISHERS, type Publisher } from '../../../lib/shared/data/holdings.ts'
import { CLONE, feeds, sideOf } from '../../../lib/shared/data/clone.ts'
import { INSIDE }               from '../../../lib/shared/data/drawings.ts'
import { OFFSITE }              from '../../../lib/shared/site/constants.ts'
import { addressOf }            from '../../../lib/shared/site/routes.ts'

/**
 * A card's head: the name of what it describes, its stamp, and a link.
 */
const head = (name: string, stamp: string, link: VNode): VNode => h('div', { class: 'tm-clone-head' }, [
  h('span', { class: 'tm-clone-title' }, name),
  h('span', { class: 'tm-stamp tm-clone-stamp' }, stamp),
  h('p', { class: 'tm-clone-links' }, [link])
])

/**
 * The block of a card's commands, as the site renders a code block.
 */
const block = (rendered: string): VNode => h('div', { class: 'tm-clone-code', innerHTML: rendered })

/**
 * The card sunk into the clone, every place's and every service's in one
 * stack, so the card is as tall as its tallest state and the page below never
 * moves, showing the one `shown` names.
 *
 * Args:
 *   shown  : The place or the service the card shows.
 *   blocks : Each one's commands, as the site renders a code block.
 */
export const cards = (shown: string, blocks: Readonly<Record<string, string>>): VNode => h('div', { 'aria-live': 'polite', 'class': 'tm-clone-strip' }, [
  h(Stack, { cut: true, shown }, () => [
    ...HOLDINGS.map(holding => h('div', { 'class': 'tm-card-well tm-clone-card', 'data-side': holding.side, 'key': holding.key }, holdingCard(holding, blocks[holding.key]!))),
    ...PUBLISHERS.map(publisher => h('div', { 'class': 'tm-card-well tm-clone-card', 'data-side': sideOf(publisher.key), 'key': publisher.key }, publisherCard(publisher, blocks[publisher.key]!)))
  ])
])

/**
 * The card sunk into the clone describing a kind of data: its name, its stamp,
 * and the page explaining it, what it holds and how a clone comes to hold it,
 * and the commands a reader runs for it.
 *
 * Args:
 *   holding  : The kind of data the card describes.
 *   rendered : Its commands, as the site renders a code block.
 */
const holdingCard = (holding: Holding, rendered: string): VNode[] => [
  head(holding.name, CLONE.stamped[`${holding.ships}`], h('a', { class: 'tm-clone-to', href: withBase(`/${addressOf(holding.page)}`) }, holding.title)),
  h('p', { class: 'tm-clone-says' }, inline(`${holding.holds}. ${holding.held}.`)),
  block(rendered)
]

/**
 * The card describing a service, in the same rows as a kind of data's card:
 * its name, how the project reaches it, and a link to it, what it is in the
 * glossary's words and what the project builds from it, and the commands a
 * reader runs for that.
 *
 * Args:
 *   publisher : The service the card describes.
 *   rendered  : Its commands, as the site renders a code block.
 */
function publisherCard(publisher: Publisher, rendered: string): VNode[] {
  const { definition, source } = GLOSSARY[publisher.key]!
  return [
    head(capitalize(publisher.name), publisher.stamp, h('a', { class: 'tm-clone-out', href: source!.url, ...OFFSITE }, source!.said)),
    h('p', { class: 'tm-clone-says' }, `${definition} ${feeds(publisher)}`),
    block(rendered)
  ]
}

/**
 * The tile a kind of data stands as in the clone: the drawing of what it holds
 * in a well, which a fresh clone empties out of a place a fetch fills, beside
 * its name and its stamp.
 *
 * Args:
 *   holding : The kind of data the tile stands for.
 *   empty   : Whether the clone holds none of it yet.
 */
export const tile = (holding: Holding, empty: boolean): VNode[] => [
  h('span', { class: 'tm-clone-well' }, [
    h('span', { 'aria-hidden': 'true', 'class': 'tm-clone-drawn', 'innerHTML': INSIDE[holding.key] }),
    h('span', { 'aria-hidden': String(!empty), 'class': 'tm-clone-blank' }, CLONE.blank)
  ]),
  h('span', { class: 'tm-clone-words' }, [
    h('span', { class: 'tm-clone-title' }, holding.name),
    h('span', { class: 'tm-stamp tm-clone-stamp' }, CLONE.stamped[`${holding.ships}`])
  ])
]
