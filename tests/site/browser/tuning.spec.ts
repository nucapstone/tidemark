import { expect } from '@playwright/test'

import { opened, test } from '../common/browser/fixtures.ts'

for (const width of [390, 768, 1280, 1920] as const) {
  test(`the tuning figure keeps inside its column with no overflow at ${width} px`, async ({ page }) => {
    await opened(page, '/methods/tuning', width)
    const visual = page.locator('[data-visual="transfers"]')
    const svg    = visual.locator('svg[data-part=panels]')
    await expect(svg).toBeVisible()
    expect(await svg.locator('[data-strand]').count()).toBeGreaterThan(0)
    expect(await visual.evaluate(box => box.scrollWidth - box.clientWidth), 'the tuning figure runs past its column').toBe(0)
  })
}
