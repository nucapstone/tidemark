import { expect } from '@playwright/test'

import { opened, test } from '../common/browser/fixtures.ts'

for (const width of [390, 768] as const) {
  test(`the tuning figure’s panels keep inside their column at ${width} px`, async ({ page }) => {
    await opened(page, '/methods/tuning', width)
    const visual = page.locator('[data-visual="transfers"]')
    await expect(visual.locator('svg[data-part=panels]')).toBeVisible()
    expect(await visual.evaluate(box => box.scrollWidth - box.clientWidth), 'the panels run past their column').toBe(0)
  })
}
