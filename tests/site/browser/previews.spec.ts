import { expect } from '@playwright/test'

import { opened, test } from '../common/browser/fixtures.ts'

/**
 * The steps of the Reproduce overview whose preview shrinks a widget into a frame, each with how
 * many frames it holds: the Data overview's clone, each site's offsets figure, and the Sandbox's
 * glass.
 */
const FRAMED = [{ count: 1, step: 3 }, { count: 2, step: 4 }, { count: 1, step: 5 }] as const
const WIDTHS = [390, 768, 1280, 1920] as const

/**
 * Whether every frame in `frames` stands as tall and as wide as the widget it holds, within a
 * pixel, and holds one drawn.
 */
const whole = (frames: Element[]): boolean => frames.every(frame => {
  const shown = frame.firstElementChild!.getBoundingClientRect()
  const box   = frame.getBoundingClientRect()
  return shown.height > 0 && Math.abs(box.height - shown.height) <= 1 && Math.abs(box.width - shown.width) <= 1
})

for (const width of WIDTHS) {
  test(`the Reproduce overview draws every framed preview whole to its foot at ${width} px`, async ({ tab }) => {
    const nextWidth = WIDTHS[(WIDTHS.indexOf(width) + 1) % WIDTHS.length]!
    await opened(tab, '/reproduce/', width)
    await FRAMED.reduce(async (done, { count, step }) => {
      await done
      await tab.setViewportSize({ height: 900, width })
      await tab.locator(`[data-visual="walkthrough"] [id$="-head-${step}"]`).click()
      const frames = tab.locator(`[data-visual="walkthrough"] [id$="-panel-${step}"] .overflow-hidden:has(> .vp-doc)`)
      await expect(frames).toHaveCount(count)
      await expect.poll(() => frames.evaluateAll(whole), {
        message: `every preview frame of step ${step} stands as tall and as wide as its widget`
      }).toBe(true)
      await tab.setViewportSize({ height: 900, width: nextWidth })
      await expect.poll(() => frames.evaluateAll(whole), {
        message: `every preview frame of step ${step} follows the window to its new width`
      }).toBe(true)
    }, Promise.resolve())
  })
}
