import { expect } from '@playwright/test'

import { READY }       from '../../lib/shared/site/constants.ts'
import { built, test } from '../common/browser/fixtures.ts'

const WIDTHS = [390, 768] as const

for (const name of built) {
  for (const width of WIDTHS) {
    test(`${name} at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ height: 900, width })
      await page.goto(`/${name}`)
      await page.locator(`html[${READY}]`).waitFor({ state: 'attached' })
      await page.evaluate(async () => { await document.fonts.ready })
      const wide = await page.evaluate(() => document.documentElement.scrollWidth)
      expect(wide, 'the page runs no wider than the viewport').toBeLessThanOrEqual(width)
    })
  }
}
