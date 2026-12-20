import { expect } from 'vitest'

import { opened, test } from '../common/browser/fixtures.ts'

const WIDTHS = [390, 768, 1280, 1920] as const

test('the tuning figure keeps inside its column with no overflow at 390, 768, 1280, and 1920 px', async ({ page }) => {
  await opened(page, '/methods/tuning', WIDTHS[0])
  const visual = page.locator('[data-visual="transfers"]')
  const svg = page.locator('[data-visual="transfers"] svg[data-part=panels]')
  await expect.poll(svg.visible).toBe(true)
  expect(await page.locator('[data-visual="transfers"] svg[data-part=panels] [data-strand]').count()).toBeGreaterThan(0)
  await WIDTHS.reduce<Promise<void>>(async (done, width) => {
    await done
    await page.setViewportSize({ height: 900, width })
    expect(
      await visual.evaluate(box => box.scrollWidth - box.clientWidth),
      `the tuning figure runs past its column at ${width} px`
    ).toBe(0)
  }, Promise.resolve())
})
