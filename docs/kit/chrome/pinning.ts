import { useElementBounding, useEventListener }                 from '@vueuse/core'
import { type ComputedRef, type Ref, computed, onMounted, ref } from 'vue'

/**
 * How far below the top of the window a pinned block stands, and whether it
 * has stuck there.
 */
interface Pinned {
  stuck : ComputedRef<boolean>
  top   : Ref<number>
}

/**
 * The default theme's navigation bar, which stays at the top of the window
 * from `60rem` up, and the bar beneath it naming the page's sections, which
 * stays below `80rem`, beneath the navigation bar where that stays and at the
 * top of the window elsewhere.
 */
const BARS = ['.VPNav', '.VPLocalNav'] as const

/**
 * How far down the window the default theme's bars reach while they stay in
 * place, and nothing where neither does.
 */
function cleared(): number {
  const [nav, local] = BARS.map(selector => document.querySelector<HTMLElement>(selector))
  const beneath      = stays(nav) ? nav.getBoundingClientRect().bottom : 0
  return stays(local) ? beneath + local.offsetHeight : beneath
}

/**
 * Whether one of the default theme's bars shows and stays in place as the
 * page scrolls.
 */
function stays(bar?: HTMLElement | null): bar is HTMLElement {
  if (!bar) return false
  const { display, position } = getComputedStyle(bar)
  return display !== 'none' && (position === 'fixed' || position === 'sticky')
}

/**
 * Where a block pinned to the top of the window as the page scrolls stands, so
 * it clears the default theme's own bars, measured as the page mounts and each
 * time the window resizes, beside whether the block has stuck there, which it
 * does from the moment its own top meets that line until the element holding
 * it scrolls past.
 *
 * Args:
 *   pinned: The block that sticks.
 */
export function usePinned(pinned: Ref<HTMLElement | undefined>): Pinned {
  const top    = ref(0)
  const block  = useElementBounding(pinned)
  const holder = useElementBounding(() => pinned.value?.parentElement)
  const clear  = (): void => { top.value = cleared() }
  onMounted(clear)
  useEventListener('resize', clear, { passive: true })
  return {
    stuck : computed(() => Math.abs(block.top.value - top.value) <= 0.5 && holder.top.value < top.value),
    top   : top
  }
}
