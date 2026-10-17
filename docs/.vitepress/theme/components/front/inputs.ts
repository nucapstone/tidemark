import { withBase }      from 'vitepress'
import { type VNode, h } from 'vue'

import * as coast                             from '../../../lib/shared/gauges/coast.ts'
import { HOLDINGS, type Holding, PUBLISHERS } from '../../../lib/shared/holdings.ts'
import * as marks                             from '../../../lib/shared/drawing/marks.ts'
import type { Length }                        from '../../../lib/shared/drawing/paint.ts'
import { addressOf }                          from '../../../lib/shared/site/routes.ts'

/**
 * One input the comparison reads, as the marks it wears, what it provides, and
 * how the project reaches it, beside the page that explains it where one does.
 * An input that supplies one of the two readings the sum adds names that
 * reading as `adds`.
 */
interface Input {
  says   : string
  shows  : readonly string[]
  stamps : readonly string[]
  title  : string
  adds?  : Length
  page?  : string
}

/**
 * The marks each kind of data the project keeps wears, under its key, beside
 * the reading the sum adds where it supplies one.
 */
const WORN: Readonly<Record<string, Pick<Input, 'adds' | 'shows'>>> = {
  catalog  : { shows: [coast.keyMark('anchor'), coast.keyMark('target')] },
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
    : [...new Set(PUBLISHERS.filter(({ key }) => holding.built.includes(key)).map(({ stamp }) => stamp))]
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
const titled = ({ page, title }: Input): string | VNode => page ? h('a', { href: withBase(page) }, title) : title

const card = (input: Input): VNode => h('li', {
  class: ['tm-bubble', 'tm-input', { 'tm-input-adds': input.adds }]
}, [
  h('p', { class: 'tm-input-head' }, [
    h('span', { class: 'tm-input-marks', innerHTML: input.shows.join('') }),
    h('span', { class: 'tm-input-title' }, [titled(input)])
  ]),
  h('p', { class: 'tm-input-says' }, input.says),
  h('p', { class: 'tm-input-stamps' }, input.stamps.map(stamp => h('span', { class: 'tm-stamp' }, stamp)))
])

/**
 * The inputs the comparison reads, one card each with the marks the drawings
 * give it and a stamp for how the project reaches it, set ahead of the
 * section's own words. The two readings the sum adds are set wider.
 *
 * Args:
 *   words: The section's own words, which follow the cards.
 */
export const inputs = (words?: () => VNode[]): VNode => h('div', { class: 'tr tm-inputs' }, [
  h('ul', { class: 'tm-inputs-cards' }, INPUTS.map(card)),
  ...words?.() ?? []
])
