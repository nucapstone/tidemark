import { inline }                 from '@tidemark/kit/chrome'
import { Stack }                  from '@tidemark/kit/controls'
import { tv }                     from 'tailwind-variants/lite'
import { withBase }               from 'vitepress'
import { type VNode, capitalize } from 'vue'

import { SERVICES }                    from '../../../lib/glossary/services.ts'
import { HOLDINGS, type Holding, PUBLISHERS, type Publisher } from '../../../lib/shared/data/holdings.ts'
import { CLONE, SIDED, feeds, sideOf } from '../../../lib/shared/data/clone.ts'
import { OFFSITE }                     from '../../../lib/shared/site/constants.ts'
import { addressOf }                   from '../../../lib/shared/site/routes.ts'

/**
 * The parts of the card sunk into the clone, its states standing in one
 * stack, each as tall as the tallest, which cuts straight to the place
 * reached. A card stacks its head, what it describes, and its commands, the
 * head naming what it describes in the display face beside its stamp in the
 * side's hue and its link, which leaves the head's row for one of its own on
 * a phone.
 */
const PARTS = tv({
  slots: {
    card   : 'flex min-w-0 flex-col gap-10 rounded-10 px-18 py-16 @max-600:p-14',
    code   : 'mt-auto *:m-0 *:rounded-8',
    head   : 'flex flex-wrap items-center gap-x-12 gap-y-4',
    layers : '*:grid',
    named  : 'font-title text-19 leading-26 font-400 text-balance text-ink',
    says   : 'm-0 text-16/1.6',
    stamp  : 'tm-stamp whitespace-nowrap text-hue-text',
    strip  : 'relative grid min-w-0',

    links: [
      'm-0 ml-auto flex flex-wrap gap-x-22 gap-y-4 text-16 leading-1.5 @max-600:ml-0 @max-600:basis-full',
      '*:font-500 *:wrap-anywhere *:no-underline *:hover:underline'
    ]
  }
})()

/**
 * A card's head: the name of what it describes, its stamp, and a link.
 */
const head = (name: string, stamp: string, link: VNode): VNode => (
  <div class={PARTS.head()}>
    <span class={PARTS.named()}>{name}</span>
    <span class={PARTS.stamp()}>{stamp}</span>
    <p class={PARTS.links()}>{link}</p>
  </div>
)

/**
 * The block of a card's commands, as the site renders a code block.
 */
const block = (rendered: string): VNode => <div class={PARTS.code()} data-code='' innerHTML={rendered} />

/**
 * The card sunk into the clone, every place's and every service's in one
 * stack, so the card is as tall as its tallest state and the page below never
 * moves, showing the one `shown` names.
 *
 * Args:
 *   shown  : The place or the service the card shows.
 *   blocks : Each one's commands, as the site renders a code block.
 */
export const cards = (shown: string, blocks: Readonly<Record<string, string>>): VNode => (
  <div aria-live='polite' class={PARTS.strip()}>
    <Stack class={PARTS.layers()} cut={true} shown={shown}>
      {{
        default: () => [
          ...HOLDINGS.map(holding => (
            <div class={['tm-card-well', PARTS.card()]} key={holding.key} {...SIDED[holding.side]}>
              {holdingCard(holding, blocks[holding.key]!)}
            </div>
          )),
          ...PUBLISHERS.map(publisher => (
            <div class={['tm-card-well', PARTS.card()]} key={publisher.key} {...SIDED[sideOf(publisher.key)]}>
              {publisherCard(publisher, blocks[publisher.key]!)}
            </div>
          ))
        ]
      }}
    </Stack>
  </div>
)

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
  head(holding.name, CLONE.stamped[`${holding.ships}`], (
    <a class='after:content-onward' data-link='page' href={withBase(`/${addressOf(holding.page)}`)}>{holding.title}</a>
  )),
  <p class={PARTS.says()}>{inline(`${holding.holds}. ${holding.held}.`)}</p>,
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
  const { definition, source } = SERVICES[publisher.key]!
  return [
    head(capitalize(publisher.name), publisher.stamp, (
      <a class='after:content-away' data-link='service' href={source!.url} {...OFFSITE}>{source!.said}</a>
    )),
    <p class={PARTS.says()}>{`${definition} ${feeds(publisher)}`}</p>,
    block(rendered)
  ]
}
