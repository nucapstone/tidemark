import { tv }         from 'tailwind-variants/lite'
import { withBase }   from 'vitepress'
import { type VNode } from 'vue'

import * as coast                             from '../../../../lib/shared/gauges/map/coast.ts'
import { HOLDINGS, type Holding, servicesOf } from '../../../../lib/shared/data/holdings.ts'
import * as marks                             from '../../../../lib/shared/drawing/marks.ts'
import type { Length }                        from '../../../../lib/shared/drawing/paint.ts'
import { addressOf }                          from '../../../../lib/shared/site/routes.ts'

/**
 * One input the comparison reads, as the marks it wears, what it provides, and
 * how the project reaches it, beside the page that explains it where one does.
 * An input that supplies one of the two readings the sum adds names that
 * reading as `adds`, and one wearing the gauge map's pins is `pinned`.
 */
interface Input {
  says    : string
  shows   : readonly string[]
  stamps  : readonly string[]
  title   : string
  adds?   : Length
  page?   : string
  pinned? : boolean
}

/**
 * The parts of the inputs' cards, a grid of six columns, each card a bubble
 * spanning two of them and the two readings the sum adds spanning three, which
 * falls to two columns on a narrow page, the last card spanning both, and to one
 * on a phone. A card's head sets its marks at the size a key draws them, the
 * map's pins shrunk to the size of the marks beside them, next to its title in the display face, whose link takes the deeper link, since the
 * water tints the ground beneath it, over what it provides and a row of stamps.
 */
const PARTS = tv({
  slots: {
    cards  : 'mx-0 mt-24 mb-0 grid list-none grid-cols-6 gap-16 p-0 max-60:grid-cols-2 max-40:grid-cols-1',
    head   : 'm-0 flex min-h-32 items-center gap-12',
    marks  : 'flex flex-none gap-4',
    says   : 'mx-0 mt-8 mb-16 grow text-14 leading-24 font-500 text-quiet',
    stamps : 'm-0 flex flex-wrap gap-6',
    title  : 'font-title text-16 leading-24 font-400 text-ink',
    card   : 'tm-bubble m-0 flex min-w-0 flex-col max-60:col-auto max-60:last:col-span-full'
  },

  variants: {
    adds: {
      false : { card: 'col-span-2' },
      true  : { card: 'col-span-3' }
    },

    pinned: { true: { marks: '*:size-18' } }
  }
})

/**
 * What the link a card's title carries takes in place of the link's own
 * color, the deeper link.
 */
const DEEPER = { '--vp-c-brand-1': 'var(--tm-deep)' }

/**
 * The marks each kind of data the project keeps wears, under its key, beside
 * the reading the sum adds where it supplies one.
 */
const WORN: Readonly<Record<string, Pick<Input, 'adds' | 'pinned' | 'shows'>>> = {
  catalog  : { pinned: true, shows: [coast.keyMark('anchor'), coast.keyMark('target')] },
  passes   : { adds: 'h', shows: [marks.key('pass')] },
  schedule : { shows: [marks.key('pass'), marks.key('place')] },
  series   : { adds: 'd', shows: [marks.key('d')] }
}

/**
 * One kind of data as its card names it, as the Data overview's table does,
 * stamped as shipped with the clone or with each way a fetch reaches the
 * services it reads, once each.
 */
const inputOf = (holding: Holding): Input => ({
  ...WORN[holding.key]!,
  page   : `/${addressOf(holding.page)}`,
  says   : `${holding.holds}.`,
  title  : holding.name,
  stamps : holding.ships
    ? ['Shipped']
    : [...new Set(servicesOf(holding).map(({ stamp }) => stamp))]
})

/**
 * Whether a kind of data supplies one of the two readings the sum adds.
 */
const adding = (holding: Holding): number => Number(Boolean(WORN[holding.key]?.adds))

/**
 * Every kind of data the project keeps, the two readings the sum adds first,
 * beside what the stakeholder provides by hand.
 */
export const INPUTS: readonly Input[] = [
  ...HOLDINGS.toSorted((one, other) => adding(other) - adding(one)).map(inputOf),
  {
    says   : 'The surveyed elevation of each sensor that has one, and any series from before a gauge '
           + 'joined the ERDDAP.',
    shows  : [marks.key('bench')],
    stamps : ['By hand'],
    title  : 'The stakeholder'
  }
]

/**
 * The card's title, linked to the page that explains the input where one does.
 */
const titled = ({ page, title }: Input): string | VNode => page ? <a href={withBase(page)}>{title}</a> : title

/**
 * One input's card, its marks and its title over what it provides and how the
 * project reaches it.
 */
function card(input: Input): VNode {
  const parts = PARTS({ adds: Boolean(input.adds), pinned: Boolean(input.pinned) })
  return (
    <li class={parts.card()}>
      <p class={parts.head()}>
        <span class={parts.marks()} innerHTML={input.shows.join('')} />
        <span class={parts.title()} style={DEEPER}>{titled(input)}</span>
      </p>
      <p class={parts.says()}>{input.says}</p>
      <p class={parts.stamps()}>{input.stamps.map(stamp => <span class='tm-stamp'>{stamp}</span>)}</p>
    </li>
  )
}

/**
 * The inputs the comparison reads, one card each with the marks the drawings
 * give it and a stamp for how the project reaches it, set ahead of the
 * section's own words. The two readings the sum adds are set wider.
 *
 * Args:
 *   words: The section's own words, which follow the cards.
 */
export const inputs = (words?: () => VNode[]): VNode => (
  <div class='tr'><ul class={PARTS().cards()}>{INPUTS.map(card)}</ul>{words?.() ?? []}</div>
)
