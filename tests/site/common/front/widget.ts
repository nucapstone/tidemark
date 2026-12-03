import { type VueWrapper, mount } from '@vue/test-utils'
import { vi }                     from 'vitest'
import { nextTick }               from 'vue'

import { NetworkCycle } from '../../../../docs/.vitepress/theme/components/front/cycle/cycle.tsx'

/**
 * Where the plate's drawing stands in the widget's markup.
 */
export const PLATE = 'svg[role=group]'

/**
 * The widget on the page as it first draws.
 */
export const mounted = (): VueWrapper => mount(NetworkCycle)

/**
 * The widget on the page, its plate laid out one pixel to a unit of the plate
 * from the window's corner, since happy-dom lays out nothing, beside what runs
 * the browser's clock on for `seconds` at sixty frames a second, carrying on
 * from wherever the last run left it.
 */
export function cycled(): { run: (seconds: number) => Promise<void>, widget: VueWrapper } {
  const widget = mount(NetworkCycle, { attachTo: document.body })
  let now      = 0
  widget.get<SVGSVGElement>(PLATE).element.getScreenCTM = () => new DOMMatrix()
  return {
    run: async seconds => {
      for (let at = 0; at < seconds * 60; at += 1) {
        now += 1000 / 60
        vi.mocked(requestAnimationFrame).mock.lastCall![0](now)
      }
      await nextTick()
    },
    widget
  }
}
