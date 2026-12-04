import { expect } from '@playwright/test'

import { opened, test } from '../common/browser/fixtures.ts'

const STEPS  = [0, 1, 2, 3, 4, 5] as const
const WIDTHS = [390, 768, 1280, 1920] as const

/**
 * Whether every frame in `frames` stands as tall as the widget it holds, within a pixel, and
 * holds one drawn.
 */
const whole = (frames: Element[]): boolean => frames.every(frame => {
  const shown = frame.firstElementChild!.getBoundingClientRect().height
  return shown > 0 && Math.abs(frame.getBoundingClientRect().height - shown) <= 1
})

for (const width of WIDTHS) {
  for (const step of STEPS) {
    test(`step ${step} of the Reproduce overview draws each preview whole to its foot at ${width} px`,
      async ({ page }) => {
        await opened(page, '/reproduce/', width)
        await page.locator(`[data-visual="walkthrough"] [id$="-head-${step}"]`).click()
        const frames = page.locator(`[data-visual="walkthrough"] [id$="-panel-${step}"] .overflow-hidden:has(> .vp-doc)`)
        await expect.poll(() => frames.evaluateAll(whole), {
          message: `every preview frame of step ${step} stands as tall as its widget`
        }).toBe(true)
      })
  }
}
