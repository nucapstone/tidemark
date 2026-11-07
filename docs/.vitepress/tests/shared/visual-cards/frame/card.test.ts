import { describe, expect, it } from 'vitest'

import * as svg                                                from '@tidemark/kit/drawing'
import { themedCss }                                           from '../../../../lib/shared/drawing/sheet.ts'
import { PREVIEW }                                             from '../../../../lib/shared/preview/schemas.ts'
import { DRAWN }                                               from '../../../../lib/shared/visual-cards/drawings/drawn.ts'
import { cardsOf, shownOf }                                    from '../../../../lib/shared/visual-cards/frame/shown.ts'
import { KIT }                                                 from '../../../common/preview/preview.ts'
import { DRAFTING, LATER, MIDWEEK, built, listed, stationsAt } from '../../../common/sandbox/built.ts'
import { SIDEBAR }                                             from '../../../common/site/sidebar.ts'

const SHEET = await themedCss()
const SHOWN = shownOf(built, SIDEBAR)
/**
 * Each visual's card as the build draws it, drawn once for every case.
 */
const CARDS = await Promise.all([...cardsOf(built, SIDEBAR)].map(async ([key, card]) =>
  ({ card, drawn: await card.drawn(KIT, SHEET), key })))

describe('the card each visual the sandbox lists takes', () => {
  it('draws a card for each visual the sandbox lists and for no other', () => {
    expect(CARDS.map(({ key }) => key).toSorted()).toStrictEqual(listed.map(visual => visual.key).toSorted())
  })

  it('registers a drawing for each visual the sandbox lists and for no other', () => {
    expect(Object.keys(DRAWN).toSorted()).toStrictEqual(listed.map(visual => visual.key).toSorted())
  })

  it('names no page beneath a visual the page itself is named for', () => {
    expect(SHOWN.filter(({ name, page }) => name === page)).toStrictEqual([])
  })

  it('counts each visual’s place among them from one, in the order the cabinet holds them', () => {
    expect(SHOWN.map(({ at, of }) => `${at}/${of}`)).toStrictEqual(SHOWN.map((_, k) => `${k + 1}/${SHOWN.length}`))
  })

  it.each(CARDS)('lays $key out at the site’s 1200 by 630, its words drawn as outlines and its marks painted', ({ drawn }) => {
    expect([drawn.includes('viewBox="0 0 1200 630"'), drawn.includes('<text'), drawn.includes('var(')])
      .toStrictEqual([true, false, false])
  })

  it.each(CARDS)('gives every element of $key an id of its own and reaches only ids it holds', ({ drawn }) => {
    const ids     = [...drawn.matchAll(/ id="([^"]+)"/gu)].map(([, id]) => id!)
    const reached = new Set([...drawn.matchAll(/url\(#([^)]+)\)/gu)].map(([, id]) => id!))
    expect([ids.length - new Set(ids).size, [...reached].filter(id => !ids.includes(id))]).toStrictEqual([0, []])
  })

  it.each(CARDS)('says what $key shows by its name and the data it reads', ({ card, drawn }) => {
    const { name, visual } = card.shown
    expect([card.described().startsWith(name), visual.data.every(file => card.described().includes(file)),
      drawn.includes(`aria-label="${svg.escape(card.described())}"`)]).toStrictEqual([true, true, true])
  })
})

/**
 * Where the rim of the disk `drawn` closes on reaches across the card.
 */
const rimOf = (drawn: string): number => {
  const [, middle, radius] = [...drawn.matchAll(/<circle [^>]*cx="([\d.]+)"[^>]* r="([\d.]+)"\/>/gu)].at(-3)!
  return Number(middle) + Number(radius)
}

describe('the stamp a card strikes', () => {
  it.each([
    { provenance: MIDWEEK,  words: 'one word'  },
    { provenance: DRAFTING, words: 'two words' }
  ])('widens for a visual’s second release under $words and holds its disk inside the card', async ({ provenance }) => {
    stationsAt(LATER)
    const rim = rimOf(await cardsOf(provenance, SIDEBAR).get('ring')!.drawn(KIT, SHEET))
    expect([rim > rimOf(CARDS.find(({ key }) => key === 'ring')!.drawn), rim < PREVIEW.width]).toStrictEqual([true, true])
  })
})
