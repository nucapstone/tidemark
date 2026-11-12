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
