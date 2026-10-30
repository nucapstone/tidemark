import { Stack }                   from '@tidemark/kit/controls'
import { withBase }                from 'vitepress'
import { type Ref, type VNode, h } from 'vue'

import * as plateSchemas from '../../../../lib/shared/front/plate/schemas.ts'
import { lock }          from '../../identity/emblems/browser.tsx'
import type { Held }     from './live.ts'

/**
 * The minutes a page takes to read, as its stamp names them.
 */
const minutes = (page: plateSchemas.SectionPage): string => `${page.minutes} min`

/**
 * The card along the window's foot, a link to the page `opener` names whose
 * box covers the card, with the hint over the page's title until a reader
 * holds something in the window, then what the page opens on, read out as it
 * changes. The link opens the page from the first paint, and once a reader
 * holds something, opens it at what they hold.
 */
const paged = (hint: string, opener: plateSchemas.SectionPage, held?: Held): VNode =>
  h('div', { class: 'tm-soundings-card' }, [
    h(Stack, { 'aria-live': 'polite', 'class': 'tm-soundings-says', 'shown': held ? 'held' : 'idle' }, () => [
      h('p', { class: 'tm-soundings-hint', key: 'idle' }, hint),
      h('p', { class: 'tm-soundings-holding', key: 'held' }, held ? `Opens ${held.holding}` : '')
    ]),
    h('a', {
      'aria-label' : `Open ${opener.title} ${held?.holding ?? ''}`.trim(),
      'class'      : 'tm-soundings-page',
      'href'       : withBase(held?.href ?? opener.link)
    }, opener.title)
  ])

/**
 * One slot per section stacked in place, so what the window's frame says
 * keeps one height whichever section a reader reaches.
 */
const perSection = (at: number, cls: string, each: (section: plateSchemas.Sounded) => VNode): VNode =>
  h(Stack, { class: cls, shown: at }, () => plateSchemas.SOUNDINGS.map((section, index) =>
    h('div', { class: 'tm-soundings-slot', key: index }, [each(section)])))

/**
 * The page's title as a stamp names it, without the article a title opens on.
 */
const stamped = (page: plateSchemas.SectionPage): string => page.title.replace(/^The /u, '')

/**
 * What the window shows, meaning the address the site publishes at, the
 * section reached, what the page card says until a reader holds something
 * there and where what they hold leads, each section's plate, and the
 * reference the window's frame takes.
 */
export interface Opened {
  address : string
  at      : number
  framed  : Ref<HTMLElement | undefined>
  hint    : string
  plates  : plateSchemas.Plates
  held?   : Held
}

/**
 * A browser's window open on the page a section opens on, the section's own
 * feature in it. Its toolbar holds the address field, the page's minutes
 * stamped at the field's end, its bookmarks bar holds the section's other
 * pages as stamps, and a card along its foot links the page by its title, the
 * line over the title saying what to do in the window until a reader holds
 * something there, then what the page opens on. Every section's feature
 * stands in the window at once, so it keeps one height as a reader moves
 * between rungs.
 */
export const sectionWindow = ({ address, at, framed, held, hint, plates }: Opened, inside: VNode): VNode =>
  h('div', { class: 'tm-soundings-browser', ref: framed }, [
    h('div', { class: 'tm-soundings-toolbar' }, [
      h('span', { 'aria-hidden': 'true', 'class': 'tm-soundings-lights' }, [h('i'), h('i'), h('i')]),
      perSection(at, 'tm-soundings-field', ({ slug }) => {
        const { opener } = plates[slug]
        return h('p', { class: 'tm-soundings-address' }, [
          lock('tm-soundings-lock'),
          h('span', { class: 'tm-soundings-path' }, [
            h('span', { class: 'tm-soundings-host' }, address),
            opener.link
          ]),
          h('span', { class: 'tm-stamp tm-soundings-minutes' }, minutes(opener))
        ])
      })
    ]),
    perSection(at, 'tm-soundings-marks', ({ label, slug }) => {
      const { others } = plates[slug]
      const marked = others.map(page => h('a', {
        'aria-label' : `${page.title}, ${minutes(page)}`,
        'class'      : 'tm-stamp tm-soundings-mark',
        'href'       : withBase(page.link)
      }, stamped(page)))
      const named  = { 'aria-label': `The other pages of ${label}`, 'class': 'tm-soundings-marked' }
      return h('nav', named, marked.length > 0
        ? marked
        : [h('span', { class: 'tm-caps tm-soundings-alone' }, `${label} has one page`)])
    }),
    h('div', { class: 'tm-soundings-window' }, [inside]),
    paged(hint, plates[plateSchemas.SOUNDINGS[at]!.slug].opener, held)
  ])

/**
 * How tall the window's frame stands of itself, read with its stretch to the
 * staff's height let go for the one measurement, which the page never paints.
 */
export function unstretched(framed: HTMLElement): number {
  framed.style.flex = 'none'
  const height      = framed.getBoundingClientRect().height
  framed.style.flex = ''
  return height
}
