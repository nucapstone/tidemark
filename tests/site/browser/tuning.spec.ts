import { expect } from '@playwright/test'

import { opened, test } from '../common/browser/fixtures.ts'

const WIDTHS = [390, 768, 1280, 1920] as const

test('the tuning figure keeps inside its column with no overflow at 390, 768, 1280, and 1920 px', async ({ tab }) => {
  await opened(tab, '/methods/tuning', WIDTHS[0])
  const visual = tab.locator('[data-visual="transfers"]')
  const svg    = visual.locator('svg[data-part=panels]')
  await expect(svg).toBeVisible()
  expect(await svg.locator('[data-strand]').count()).toBeGreaterThan(0)
  await WIDTHS.reduce<Promise<void>>(async (done, width) => {
    await done
    await tab.setViewportSize({ height: 900, width })
    expect(
      await visual.evaluate(box => box.scrollWidth - box.clientWidth),
      `the tuning figure runs past its column at ${width} px`
    ).toBe(0)
  }, Promise.resolve())
})
