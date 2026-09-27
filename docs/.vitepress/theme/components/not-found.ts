import { withBase }                            from 'vitepress'
import { type VNode, defineComponent, h, ref } from 'vue'

import { SECTIONS }                 from '../../lib/shared/registries.ts'
import { sectionRoute }             from '../../lib/shared/routes.ts'
import { OrbitPlate, type Reached } from './orbit.ts'

/**
 * One state of the card, its mark, what leads it, and what it says beneath.
 */
const shown = (kind: string, mark: string, lead: VNode, says: string): VNode =>
  h('div', { 'aria-live': 'polite', class: ['tm-not-found-card', kind] }, [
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
 * The page a reader meets at an address the site carries no page for, centered
 * on the orbit that reads every section's station and never the 404 in its
 * middle, which leads back to the front page and to whichever section a reader
 * chooses on the orbit.
 */
export const NotFound = defineComponent({
  name: 'NotFound',

  setup() {
    const reached = ref<Reached | null>(null)
    return (): VNode => h('div', { class: 'tm-not-found vp-doc' }, [
      h(OrbitPlate, { onRead: (at: Reached) => { reached.value = at } }),
      h('h1', {}, 'Page Not Found'),
      h('p', {}, 'This site has no page at the address you reached. If you typed it, check that it is '
               + 'spelled correctly, and if you pasted it, check that you copied all of it.'),
      h('p', { class: 'tm-not-found-note' }, 'Every page on the site but the front page sits in one of '
                                            + 'the sections on the orbit, numbered in reading order.'),
      card(reached.value),
      h('p', { class: 'tm-not-found-note' }, [
        'Or start again from ',
        h('a', { href: withBase('/') }, 'the front page'),
        '.'
      ])
    ])
  }
})
