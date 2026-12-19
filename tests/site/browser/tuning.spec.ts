import { expect } from '@playwright/test'

import { opened, test } from '../common/browser/fixtures.ts'

test('the tuning figure’s panels keep inside their column at 390 and 768 px', async ({ tab }) => {
  await opened(tab, '/methods/tuning', 390)
  const visual = tab.locator('[data-visual="transfers"]')
  await expect(visual.locator('svg[data-part=panels]')).toBeVisible()
  expect(await visual.evaluate(box => box.scrollWidth - box.clientWidth), 'the panels run past their column at 390 px').toBe(0)
  await tab.setViewportSize({ height: 900, width: 768 })
  expect(await visual.evaluate(box => box.scrollWidth - box.clientWidth), 'the panels run past their column at 768 px').toBe(0)
})
