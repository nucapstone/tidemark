import { useActiveElement }                                       from '@vueuse/core'
import { tv }                                                     from 'tailwind-variants/lite'
import { withBase }                                               from 'vitepress'
import { type VNode, cloneVNode, computed, defineComponent, ref } from 'vue'

import { SECTIONS }                 from '../../../lib/shared/site/registries.ts'
import { sectionRoute }             from '../../../lib/shared/site/routes.ts'
import { OrbitPlate, type Reached } from './orbit.tsx'

/**
 * The parts of the page a reader meets at an address the site carries no page
 * for, one centered column, the orbit and its 404 first, the notes in the
 * quiet color. The card names the section the pass last read and leads to
 * it, its mark ringed in Apricot round the section's number, quiet and
 * ringed in the words' color while the pass has read nothing, and dashed
 * where the pass ends a lap on this address.
 */
const PARTS = tv({
  slots: {
    base  : 'mx-auto grid max-w-688 justify-items-center gap-16 px-24 pt-32 pb-96 text-center',
    card  : 'tm-card grid min-h-76 w-lead grid-cols-mark items-center gap-x-13.6 gap-y-2.4 px-16 py-12.8 text-left',
    lead  : 'font-600 no-underline hover:underline',
    note  : 'm-0 max-w-544 text-15.2 text-pretty text-quiet',
    said  : 'col-start-2 m-0 text-14.4/1.45 text-quiet',
    stand : 'm-0 max-w-544 text-pretty',
    title : 'mx-0 mt-8 mb-0 border-0 p-0',
    told  : 'font-400 text-quiet italic',

    mark: 'row-span-2 grid size-36 place-items-center rounded-pill border-2 font-numerals text-14.4'
  },

  variants: {
    kind: {
      idle : { mark: 'border-current text-quiet' },
      miss : { mark: 'border-dashed border-current text-quiet' },
      read : { mark: 'border-apricot-shown' }
    }
  }
})()

/**
 * One state of the card, its mark, what leads it, and what it says beneath.
 */
const shown = (kind: 'idle' | 'miss' | 'read', mark: string, lead: VNode, says: string): VNode => (
  <div class={PARTS.card()} data-kind={kind}>
    <span class={PARTS.mark({ kind })}>{mark}</span>
    {lead}
    <p class={PARTS.said()}>{says}</p>
  </div>
)

/**
 * The card under the orbit, which names the section the pass last read and
 * leads to it, says the pass never reads this address, or asks a reader to
 * choose before the pass has read anything.
 */
function card(reached: Reached | null): VNode {
  if (reached === null) {
    return shown('idle', '·', <strong class={PARTS.told()}>Choose a number</strong>,
      'Each one is a section of the site, and the pass reads the one you choose.')
  }
  if (reached === 'here') {
    return shown('miss', '', <strong class={PARTS.told()}>This address</strong>,
      'The orbit never passes over it, so no swath ever reaches it.')
  }
  const { asks, label, slug } = SECTIONS[reached]!
  return shown('read', String(reached + 1), <a class={PARTS.lead()} data-water='' href={withBase(sectionRoute(slug))}>{`${label} →`}</a>, asks)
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
    return (): VNode => (
      <main class={['vp-doc', PARTS.base()]} ref={page}>
        <OrbitPlate held={held.value} onRead={(at: Reached) => { reached.value = at }} />
        <h1 class={PARTS.title()}>Page Not Found</h1>
        <p class={PARTS.stand()}>
          {'This site has no page at the address you reached. If you typed it, check that it is '
           + 'spelled correctly, and if you pasted it, check that you copied all of it.'}
        </p>
        <p class={PARTS.note()}>
          {'Every page on the site but the front page sits in one of the sections on the orbit, numbered in '
           + 'reading order.'}
        </p>
        {cloneVNode(card(reached.value), { 'aria-live': held.value ? 'polite' : 'off' })}
        <p class={PARTS.note()}>{'Or start again from '}<a href={withBase('/')}>the front page</a>.</p>
      </main>
    )
  }
})
