import { useMediaQuery, useResizeObserver }                            from '@vueuse/core'
import { type DefaultTheme, useData }                                  from 'vitepress'
import { type Ref, type VNode, defineComponent, reactive, ref, useId } from 'vue'

import { FRONT_KEY, type Front }            from '../../../../lib/shared/site/content-schemas.ts'
import { SOUNDINGS, STACKED, type Sounded } from '../../../../lib/shared/front/plate/schemas.ts'
import { openerOf }                         from '../../../../lib/shared/site/routes.ts'
import type { Held }                        from './live.tsx'
import { sounding, useRising }              from './rising.ts'
import { rungOf, staffOf }                  from './staff.tsx'
import * as windowing                       from './window.tsx'

/**
 * Where each key a rung takes moves the water from the section at `index`,
 * where the rungs stand upward from the datum, so the up arrow reaches the
 * next section and the down arrow the one before.
 */
const MOVES: Readonly<Record<string, (index: number) => number>> = {
  ArrowDown : index => Math.max(0, index - 1),
  ArrowUp   : index => Math.min(SOUNDINGS.length - 1, index + 1),
  End       : () => SOUNDINGS.length - 1,
  Home      : () => 0
}

/**
 * Tells whether a pointer is heading for the window beside the staff, from
 * its last two places, which it takes as moving rightward while moving up or
 * down by less than twice as far.
 */
function useHeading(): (event: MouseEvent) => boolean {
  let x      = 0
  let y      = 0
  let toward = false
  return event => {
    const dx = event.clientX - x
    const dy = event.clientY - y
    if (dx !== 0 || dy !== 0) toward = dx > 0 && Math.abs(dy) < dx * 2
    x = event.clientX
    y = event.clientY
    return toward
  }
}

/**
 * What each rung takes from a reader, by its index, as the handlers its link
 * carries. The lit rung alone sits in the tab order, and the arrow keys, Home,
 * and End move the water and the focus between the rungs. A pointer raises
 * the water after a rest, a longer one while it heads for the window, and on a
 * device that only touches a first press raises the water to its rung and a
 * press on the lit rung follows its link.
 *
 * Args:
 *   at     : Which section the water stands at.
 *   rising : The staff's water.
 *   staff  : The element the rungs stand in.
 *   touch  : Whether the reader's device only touches.
 */
function useReaching(
  at     : Ref<number>,
  rising : ReturnType<typeof useRising>,
  staff  : Ref<HTMLElement | undefined>,
  touch  : Ref<boolean>
): (index: number) => Record<string, unknown> {
  const heading = useHeading()
  return index => ({
    onClick      : (event: MouseEvent) => {
      if (!touch.value || index === at.value) return
      event.preventDefault()
      rising.reach(index)
    },
    onFocus      : () => { if (index !== at.value) rising.reach(index) },
    onKeydown    : (event: KeyboardEvent) => {
      const to = MOVES[event.key]?.(index)
      if (to === undefined) return
      event.preventDefault()
      rising.reach(to)
      staff.value?.querySelectorAll<HTMLElement>(sounding('rung'))[to]?.focus()
    },
    onMouseleave : rising.leave,
    onMousemove  : (event: MouseEvent) => {
      const aiming = heading(event)
      if (touch.value || index === at.value) rising.leave()
      else rising.rest(index, aiming)
    },
    tabindex     : index === at.value ? 0 : -1
  })
}

/**
 * First Soundings, a tide staff read upward from its datum with one rung per
 * section a new reader takes first, beside a browser's window open on the page
 * the lit section opens on, holding that section's own feature, which a reader
 * uses where it stands. The water behind the rungs rises to the one a reader
 * reaches. The staff spreads its rungs over the window's own height, and the
 * window stretches to the staff's, so the two stand as tall as each other. A
 * tablet sets the window under the staff, and a phone sets it aside.
 */
export const FirstSoundings = defineComponent({
  name: 'FirstSoundings',

  setup() {
    const { frontmatter, theme } = useData()
    // Read once, since following a link out of the widget changes the page data to the next page's before the widget unmounts.
    const front                  = frontmatter.value[FRONT_KEY] as Front
    const at                     = ref(0)
    const held                   = reactive<Partial<Record<Sounded['slug'], Held>>>({})
    const framed                 = ref<HTMLElement>()
    const staff                  = ref<HTMLElement>()
    const water                  = ref<SVGSVGElement>()
    const id                     = useId()
    const stacked                = useMediaQuery(STACKED)
    const touch                  = useMediaQuery('(hover: none)')
    const rising                 = useRising(staff, water, at, () =>
      stacked.value ? 0 : windowing.unstretched(framed.value!))
    const reaching               = useReaching(at, rising, staff, touch)
    useResizeObserver(framed, rising.lay)

    return (): VNode => {
      const sidebar = theme.value.sidebar as DefaultTheme.SidebarMulti
      const rungs   = SOUNDINGS.map((one, index) => rungOf(one, openerOf(sidebar, one.slug), reaching(index)))
      const staffed = { graduations: rising.graduations.value, ladder: rising.ladder.value, staff, water }
      const opened  = {
        address : front.address,
        at      : at.value,
        framed  : framed,
        held    : held[SOUNDINGS[at.value]!.slug],
        plates  : front.plates
      }
      // The staff stands in a bubble rather than laying one, since its water and ladder sit on its edge.
      return (
        <div class='tr @container mt-24 grid grid-cols-2 gap-16 *:@max-832:col-span-full'>
          <div class='tm-bubble'>{staffOf(staffed, at.value, rungs)}</div>
          {windowing.panelOf(opened, `${id}-today`, (slug, now) => { held[slug] = now }, touch.value)}
        </div>
      )
    }
  }
})
