import type { DefaultTheme } from 'vitepress'

import { nameOf, placeOf, titlesOf }                  from '../../sandbox/cabinet.ts'
import { type Provenance, type Stamped, readingData } from '../../sandbox/schemas.ts'
import { DRAWN }                                      from '../drawings/drawn.ts'
import { VisualCard }                                 from './card.ts'
import type { Drawing }                               from './kit.ts'

/**
 * What a visual's card says of it: where it stands among the visuals the
 * sandbox lists and how many there are, its name, the part of the site and
 * the page it stands on where the page is neither the part nor the name, the
 * visual itself, and where the build drawing it stands.
 */
export interface Shown {
  at     : number
  built  : Provenance
  name   : string
  of     : number
  part   : string
  visual : Stamped
  page?  : string
}

/**
 * Each visual the sandbox lists as its card names it, in the order its
 * cabinet holds them.
 *
 * Args:
 *   built   : Where the build stands, and every visual it places.
 *   sidebar : The sidebar the build writes, which names each page.
 */
export function shownOf(built: Provenance, sidebar: DefaultTheme.SidebarMulti): Shown[] {
  const titles = titlesOf(sidebar)
  const listed = readingData(built.visuals)
  return listed.map((visual, at) => {
    const [part, page] = placeOf(visual, titles).split(' · ') as [string, string | undefined]
    const name         = nameOf(visual, titles)
    return { at: at + 1, built, name, of: listed.length, page: page === name ? undefined : page, part, visual }
  })
}

/**
 * The drawing of a visual whose key registers none, which leaves its card to
 * the frame alone, naming the visual and where it stands.
 */
const BARE: Drawing = () => ''

/**
 * The card of each visual the sandbox lists, under the visual's key, each
 * drawn with the drawing its key registers, or with `BARE`.
 *
 * Args:
 *   built   : Where the build stands, and every visual it places.
 *   sidebar : The sidebar the build writes, which names each page.
 */
export const cardsOf = (built: Provenance, sidebar: DefaultTheme.SidebarMulti): Map<string, VisualCard> =>
  new Map(shownOf(built, sidebar).map(shown => [shown.visual.key, new VisualCard(shown, DRAWN[shown.visual.key] ?? BARE)]))
