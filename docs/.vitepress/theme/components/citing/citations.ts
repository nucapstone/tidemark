import { defaultDocument, useDevicePixelRatio, useEventListener, useResizeObserver } from '@vueuse/core'
import { watch }                                                                     from 'vue'

import { snapped }                from '../../../lib/shared/citing/snap.ts'
import { type Followed, wayBack } from '../../../lib/shared/citing/way.ts'

/**
 * The citation the reader followed last, which `retarget` reads at the jump it
 * starts.
 */
let followed: Followed | undefined

/**
 * Notes the citation a click follows where the router handles the click, which
 * it does by preventing the click's default, and marks the way back at once,
 * since the router dispatches no hashchange for a jump to the address already
 * shown.
 */
const follow = ({ defaultPrevented, target }: MouseEvent): void => {
  const cited = defaultPrevented && target instanceof Element
    ? target.closest<HTMLAnchorElement>('.footnote-ref a[href]')
    : null
  if (!cited) return
  followed = { anchor: cited.nextElementSibling!.id, entry: cited.hash }
  mark()
}

/**
 * Marks the back arrow in the list of sources that returns to the citation the
 * reader followed to the entry the address names, and clears the mark from
 * every other arrow on the page.
 */
const mark = (): void => {
  const way = wayBack(location.hash, followed)
  for (const arrow of document.querySelectorAll('.footnote-backref')) {
    if (arrow.getAttribute('href') === way) arrow.setAttribute('aria-current', 'location')
    else arrow.removeAttribute('aria-current')
  }
}

/**
 * Moves the document's target to the element the address names, then marks the
 * way back from the entry a followed citation leads to. VitePress's router
 * moves to a link within the page through `history.pushState`, which leaves
 * `:target` on the element the page opened at, so each move it announces is
 * replayed as a fragment navigation to the same address, which moves no history
 * entry, and the entry's state is put back as the router left it. A move to an
 * address with no fragment is not replayed, since replaying it would reload the
 * page.
 */
const retarget = (): void => {
  if (location.hash) {
    const { state } = history
    location.replace(location.href)
    history.replaceState(state, '')
  }
  mark()
  followed = undefined
}

/**
 * Every pennant a page flies a number on, in a sentence, in the list of
 * sources, beneath a drawing, and in the identity page's roles mock.
 */
const PENNANTS = '.vp-doc :is(.tm-cite-hold, .tm-caption-source, .tm-mock-pennant)'

/**
 * How far `plant` last moved each pennant, which it takes back out of where
 * the pennant stands before it works out the next move.
 */
const planted = new WeakMap<HTMLElement, [number, number]>()

/**
 * Moves every pennant on the page by the part of a device pixel its corner
 * stands off one, reading where every pennant stands before moving any, so the
 * page lays itself out once. A move takes no room, so no word moves with it.
 * Each pennant moves through the offsets of its relative position rather than
 * a translation, since WebKit sets a translated pennant's figures on the device
 * pixel they were laid out on, which leaves them a pixel above or below the
 * middle of their panel.
 */
const plant = (): void => {
  const moves = [...document.querySelectorAll<HTMLElement>(PENNANTS)].map(pennant => {
    const [x, y]        = planted.get(pennant) ?? [0, 0]
    const { left, top } = pennant.getBoundingClientRect()
    return [pennant, snapped({ left: left - x + scrollX, top: top - y + scrollY }, devicePixelRatio)] as const
  })
  for (const [pennant, [x, y]] of moves) {
    planted.set(pennant, [x, y])
    pennant.style.left = `${x}px`
    pennant.style.top  = `${y}px`
  }
}

/**
 * Wires the citations every page carries to the reader's moves, so each jump
 * within the page moves the document's target and marks the way back from the
 * entry a followed citation leads to, and each resize, each face that loads,
 * and each change of the pixel ratio lands every pennant on whole device
 * pixels again.
 */
export function useCitations(): void {
  useEventListener('hashchange', retarget)
  useEventListener('click', follow)
  useEventListener(defaultDocument?.fonts, 'loadingdone', plant)
  useResizeObserver(defaultDocument?.body, plant)
  watch(useDevicePixelRatio().pixelRatio, plant)
}
