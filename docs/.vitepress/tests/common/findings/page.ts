import { DOMWrapper, mount } from '@vue/test-utils'
import { nextTick }          from 'vue'

import { PageFilter }           from '../../../theme/components/findings/filter.tsx'
import { home }                 from '../../../theme/components/findings/page.ts'
import { test as base, facing } from '../harness/mounting.ts'

/**
 * The page's own test, every figure of the offsets page opening on the gauge
 * and the pass the page opens on, since the page holds them once for every
 * figure it draws, with the page's faces loaded, which the filter in each
 * figure's head sizes its words by.
 */
export const test = base.extend<{ opened: void }>({
  opened: [async ({ page: _page }, use) => {
    home()
    void facing()
    await use()
  }, { auto: true }]
})

/**
 * Mounts the page's filter on the page with its faces loaded, so focus can
 * land in it.
 *
 * Returns:
 *   The page's body, which holds the filter's head and the card it sets on
 *   the page.
 */
export async function mounted(): Promise<DOMWrapper<HTMLElement>> {
  void facing()
  mount(PageFilter, { attachTo: document.body })
  await nextTick()
  return new DOMWrapper(document.body)
}
