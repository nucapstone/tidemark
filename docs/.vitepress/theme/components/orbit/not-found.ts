import { useActiveElement }                                          from '@vueuse/core'
import { withBase }                                                  from 'vitepress'
import { type VNode, cloneVNode, computed, defineComponent, h, ref } from 'vue'

import { SECTIONS }                 from '../../../lib/shared/site/registries.ts'
import { sectionRoute }             from '../../../lib/shared/site/routes.ts'
import { OrbitPlate, type Reached } from './orbit.ts'

/**
 * One state of the card, its mark, what leads it, and what it says beneath.
 */
const shown = (kind: string, mark: string, lead: VNode, says: string): VNode =>
  h('div', { class: ['tm-card', 'tm-not-found-card', kind] }, [
    h('span', { class: 'tm-not-found-mark' }, mark),
    lead,
    h('p', {}, says)
  ])

/**
 * The card under the orbit, which names the section the pass last read and
 * leads to it, says the pass never reads this address, or asks a reader to
 * choose before the pass has read anything.
 */
function card(reached: Reached | null): VNode {
  if (reached === null) {
    return shown('tm-not-found-idle', '·', h('strong', {}, 'Choose a number'),
      'Each one is a section of the site, and the pass reads the one you choose.')
  }
  if (reached === 'here') {
    return shown('tm-not-found-miss', '', h('strong', {}, 'This address'),
      'The orbit never passes over it, so no swath ever reaches it.')
  }
  const { asks, label, slug } = SECTIONS[reached]!
  return shown('', String(reached + 1), h('a', { href: withBase(sectionRoute(slug)) }, `${label} →`), asks)
}

/**
 * Whether `focus` holds the orbit, meaning it stands on `page` and the browser
 * shows it there, as a browser does for focus a reader moved by keyboard and
 * never for the focus a click leaves on a station.
 */
const holding = (page: HTMLElement | undefined, focus: Element | null | undefined): boolean =>
  Boolean(focus?.matches(':focus-visible') && page?.contains(focus))

/**
 * The page a reader meets at an address the site carries no page for, centered
 * on the orbit that reads every section's station and never the 404 in its
 * middle, which leads back to the front page and to whichever section a reader
 * chooses on the orbit, all of it inside the page's main landmark.
 */
export const NotFound = defineComponent({
  name: 'NotFound',

  setup() {
    const page    = ref<HTMLElement>()
    const reached = ref<Reached | null>(null)
    const active  = useActiveElement()
    const held    = computed(() => holding(page.value, active.value))
    return (): VNode => h('main', { class: 'tm-not-found vp-doc', ref: page }, [
      h(OrbitPlate, { held: held.value, onRead: (at: Reached) => { reached.value = at } }),
      h('h1', {}, 'Page Not Found'),
      h('p', {}, 'This site has no page at the address you reached. If you typed it, check that it is '
               + 'spelled correctly, and if you pasted it, check that you copied all of it.'),
      h('p', { class: 'tm-not-found-note' }, 'Every page on the site but the front page sits in one of '
                                            + 'the sections on the orbit, numbered in reading order.'),
      cloneVNode(card(reached.value), { 'aria-live': held.value ? 'polite' : 'off' }),
      h('p', { class: 'tm-not-found-note' }, [
        'Or start again from ',
        h('a', { href: withBase('/') }, 'the front page'),
        '.'
      ])
    ])
  }
})
